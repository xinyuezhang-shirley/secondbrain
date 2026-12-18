import type {State,Recommendation,Category} from '../types';
import {categories} from '../types';
import {BrainStore} from '../storage';
import {identity} from '../reducer';
import {evidencePermitted,contextFor} from '../privacy';
import {ClaudeClient,AIUnavailable,safeProfile} from './claude';
import {Catalog} from './catalog';
import {Library} from './library';
export type Feedback='interested'|'not_interested'|'already_done'|'in_progress'|'more_like_this'|'less_like_this'|'hide';
const terminal=(r:Recommendation)=>['not_interested','finished','hidden'].includes(r.status);
export function visibleRecommendation(r:Recommendation,s:State):boolean{
 const safe=contextFor(s,new Date().toISOString(),0);
 return r.evidence.every(e=>evidencePermitted(e,s.settings))&&r.related_goals.every(id=>safe.goals.some(g=>g.id===id))&&r.related_interests.every(id=>safe.interests.some(m=>m.id===id));
}
export class DiscoveryService{
 state!:State;readOnly=true;status='';private listeners=new Set<()=>void>();private tail=Promise.resolve();private request:AbortController|null=null;private closed=false;
 constructor(readonly store:BrainStore,readonly claude:ClaudeClient,readonly catalog:Catalog,readonly library:Library){}
 onChange(cb:()=>void){this.listeners.add(cb);return()=>this.listeners.delete(cb);}
 private emit(){for(const cb of this.listeners)cb();}
 private serial<T>(fn:()=>Promise<T>):Promise<T>{const next=this.tail.then(fn,fn);this.tail=next.then(()=>{},()=>{});return next;}
 async load(){this.state=await this.store.readState();this.readOnly=!await this.store.isWriter();this.emit();}
 dispose(){this.closed=true;this.request?.abort();this.claude.clear();this.listeners.clear();}
 private async writable(){if(this.closed)throw Error('Plugin unloaded');if(!await this.store.isWriter())throw Error('This device is read-only.');}
 private item(id:string){const r=this.state.recommendations.find(r=>r.id===id);if(!r)throw Error('Recommendation not found.');return r;}
 shelf(category:Category){return (this.state?.shelves[category]??[]).map(id=>this.item(id)).filter(r=>!terminal(r)&&visibleRecommendation(r,this.state));}
 async tick(){return this.serial(async()=>{
  if(this.closed)return;this.readOnly=!await this.store.isWriter();
  if(this.readOnly){await this.load();return;}
  const result=await this.store.run();if(result.changed){this.claude.clear();await this.load();}
  // Read Library metadata locally; never add finished entries back to a shelf.
  for(const r of this.state.recommendations.filter(r=>!terminal(r)&&r.verification.media_type))if(await this.library.finished(r))await this.store.event('recommendation.feedback',r.id,{kind:'already_done'});
  const applied=await this.store.run();if(applied.changed){this.claude.clear();await this.load();}
 });}
 async configure(settings:State['settings']){
  if(settings.paused)this.request?.abort();
  return this.serial(async()=>{await this.writable();await this.store.event('settings.updated',null,{settings});await this.store.run();this.claude.clear();await this.load();});
 }
 async feedback(id:string,kind:Feedback,detail?:'shorter'){return this.serial(async()=>{
  await this.writable();const r=this.item(id);
  if(kind==='already_done')await this.library.setStatus(r,'finished');
  if(kind==='in_progress'&&r.verification.media_type)await this.library.setStatus(r,r.verification.media_type==='book'?'reading':'watching');
  await this.store.event('recommendation.feedback',id,detail?{kind,detail}:{kind});await this.store.run();this.claude.clear();await this.load();
 });}
 async pin(id:string){return this.serial(async()=>{
  await this.writable();const r=this.item(id);if(terminal(r))throw Error('Finished or hidden items cannot be pinned.');
  if(!r.pinned){
   const file=await this.library.pin(r);
   if(await this.library.finished(r)){await this.store.event('recommendation.feedback',id,{kind:'already_done'});await this.store.run();await this.load();throw Error('This Library note is already finished. It was removed from Discovery.');}
   if(file)await this.store.event('recommendation.library_linked',id,{note_path:file});
  }
  await this.store.event('recommendation.pinned',id,{pinned:!r.pinned});await this.store.run();await this.load();
 });}
 async addToGoal(id:string,goalId:string){return this.serial(async()=>{await this.writable();await this.store.event('recommendation.goal_linked',id,{goal_id:goalId});await this.store.run();this.claude.clear();await this.load();});}
 async reflect(id:string){return this.serial(async()=>{await this.writable();const file=await this.library.reflection(this.item(id));await this.store.event('recommendation.reflected',id,{note_path:file});await this.store.run();await this.load();});}
 async refresh(category:Category,onlyId?:string){return this.serial(async()=>{
  await this.writable();if(this.state.settings.paused)throw new AIUnavailable('paused','Suggestions are paused.');
  const old=this.shelf(category);if(onlyId&&this.item(onlyId).pinned)throw Error('Unpin this item before refreshing it.');
  const replace=onlyId?[onlyId]:old.filter(r=>!r.pinned).map(r=>r.id);
  const retained=old.filter(r=>r.pinned||onlyId&&r.id!==onlyId);
  const requested=onlyId?1:Math.max(0,this.state.settings.shelf_size-retained.length);
  if(!requested){this.status='This shelf is full of pinned items.';this.emit();return;}
  const ratio=Math.min(this.state.settings.interest_count,this.state.settings.shelf_size);
  const interestNeed=onlyId?(this.item(onlyId).group==='interests'?1:0):Math.max(0,ratio-retained.filter(r=>r.group==='interests').length);
  const pool=await this.propose(category,`Propose up to ${Math.min(30,requested*2+4)} candidates for ${requested} open shelf positions. Aim for ${interestNeed} interest-connected and ${Math.max(0,requested-interestNeed)} exploratory positions. Offer enough options for catalog verification.`,onlyId?this.item(onlyId):undefined);
  const interests=pool.filter(r=>r.group==='interests').slice(0,interestNeed);
  const exploring=pool.filter(r=>r.group==='exploring').slice(0,Math.max(0,requested-interestNeed));
  const selected=[...interests,...exploring];
  if(!selected.length){this.status='No new items could be verified. Your shelf is unchanged.';this.emit();return;}
  // Partial refresh replaces only as many old cards as verified replacements, preserving the rest.
  const replaceIds=replace.slice(0,selected.length);
  await this.store.event('shelf.refreshed',null,{category,replace_ids:replaceIds,items:selected});await this.store.run();await this.load();
  this.status=selected.length<requested?`Added ${selected.length} verified items; the remaining cards were kept.`:'Shelf updated.';this.emit();
 });}
 async refreshAll(){for(const c of categories)await this.refresh(c);}
 private async propose(category:Category,instruction:string,selected?:Recommendation,history:{role:'user'|'assistant';content:string}[]=[],reply?:(text:string)=>void):Promise<Recommendation[]>{
  if(selected&&!visibleRecommendation(selected,this.state))throw Error('This recommendation is excluded by your privacy settings.');
  const before=JSON.stringify(safeProfile(this.state));this.request=new AbortController();this.status='Checking recommendations…';this.emit();
  try{
   const answer=await this.claude.ask(this.state,category,instruction,selected,history,this.request.signal);
   const items:Recommendation[]=[];
   for(const candidate of answer.candidates){
    if(this.request.signal.aborted)throw new AIUnavailable('paused','Request cancelled.');
    const r=await this.catalog.prepare(candidate,this.state,this.request.signal);if(!r)continue;
    if(this.state.recommendations.some(old=>old.id===r.id||identity(old)===identity(r))||items.some(old=>identity(old)===identity(r)))continue;
    items.push(r);
   }
   await this.writable();const current=await this.store.readState();
   if(current.settings.paused||before!==JSON.stringify(safeProfile(current))||this.request.signal.aborted)throw new AIUnavailable('paused','Your preferences changed. Request again to use the current context.');
   reply?.(answer.reply);return items;
  }finally{this.request=null;}
 }
 /** Append owner events, consolidate and reload, serialized with every other write. */
 async commit(events:{type:string;ref:string|null;data:Record<string,unknown>}[]){return this.serial(async()=>{
  await this.writable();for(const e of events)await this.store.event(e.type,e.ref,e.data);await this.store.run();this.claude.clear();await this.load();
 });}
 setStatus(text:string){this.status=text;this.emit();}
 async fileNote(id:string,text:string){return this.serial(async()=>{
  await this.writable();const clean=text.trim().slice(0,4000);if(!clean)throw Error('Write on the lines first.');
  const file=await this.library.fileNote(this.item(id),clean);await this.store.event('recommendation.reflected',id,{note_path:file});await this.store.run();await this.load();return file;
 });}
 /** Local "See also" references from the same shelf. No model call. */
 seeAlso(id:string,kind:'already'|'shorter'|'different'):Recommendation[]{
  const r=this.item(id);let pool=this.shelf(r.category).filter(x=>x.id!==id);
  if(kind==='shorter')pool=pool.filter(x=>x.minutes!==null&&r.minutes!==null&&x.minutes<r.minutes).sort((a,b)=>a.minutes!-b.minutes!);
  else if(kind==='different')pool=pool.filter(x=>x.group!==r.group||!x.related_interests.some(m=>r.related_interests.includes(m)));
  else pool.sort((a,b)=>Number(b.group===r.group)-Number(a.group===r.group));
  return pool.slice(0,2);
 }

 async discuss(id:string,text:string,history:{role:'user'|'assistant';content:string}[]=[]){return this.serial(async()=>{
  await this.writable();let reply='';const r=this.item(id);
  const items=await this.propose(r.category,text,r,history,s=>reply=s);
  if(items.length){await this.store.event('recommendations.discovered',null,{items});await this.store.run();await this.load();}
  this.status='';this.emit();return {reply,items};
 });}
 async chooseAlternative(oldId:string,newId:string){return this.serial(async()=>{
  await this.writable();const old=this.item(oldId),next=this.item(newId);
  if(old.pinned)throw Error('Unpin the current item before replacing it.');
  if(terminal(next)||old.category!==next.category)throw Error('This alternative cannot replace this item.');
  await this.store.event('shelf.refreshed',null,{category:old.category,replace_ids:[oldId],items:[next]});await this.store.run();await this.load();
 });}
}

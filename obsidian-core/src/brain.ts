import type {Activity,Category,Goal,Memory,State} from './types';
import {categories} from './types';
import {contextFor,evidencePermitted} from './privacy';
import {AIUnavailable} from './discovery/claude';
import {DiscoveryService,visibleRecommendation,type Feedback} from './discovery/service';
import {learnFromNotes,memoryOps,type Change,type IndexPort,type NoteSource} from './memory/memory';
import {goalOps,currentObjective} from './goals/goals';
import {suggest,localSuggestions,projectNotes,toActivity,appendTask,type Request} from './next/next';
export type NotePort={notes:()=>Promise<(NoteSource&{mtime:number})[]>;processInbox:(fn:(text:string)=>string)=>Promise<void>};
export type BrainEvent='change'|'activities'|'shelf';
export const API_VERSION='1.1.0';

/** Everything the views and the deskpet API share. No Obsidian imports, so it runs in tests. */
export class Brain{
 private listeners=new Map<BrainEvent,Set<(payload?:unknown)=>void>>();private busy=0;
 lastSuggestions:Activity[]=[];nextStatus='';
 constructor(readonly service:DiscoveryService,readonly notes:NotePort,readonly index:IndexPort){service.onChange(()=>this.emit('change'));}
 get state():State{return this.service.state;}
 get working(){return this.busy>0;}
 on(event:BrainEvent,cb:(payload?:unknown)=>void):()=>void{const set=this.listeners.get(event)??new Set();set.add(cb);this.listeners.set(event,set);return()=>set.delete(cb);}
 private emit(event:BrainEvent,payload?:unknown){for(const cb of this.listeners.get(event)??[])try{cb(payload);}catch(e){console.error('Second Brain listener',e);}}
 private async work<T>(fn:()=>Promise<T>):Promise<T>{this.busy++;this.emit('change');try{return await fn();}finally{this.busy--;this.emit('change');}}
 commit(changes:Change[]){return this.service.commit(changes);}
 // Memory
 memory(kind?:Memory['kind']):Memory[]{return this.state.memory.filter(m=>(!kind||m.kind===kind));}
 safeMemory(kind?:Memory['kind']):Memory[]{return this.memory(kind).filter(m=>!m.sensitive&&m.evidence.every(e=>evidencePermitted(e,this.state.settings)));}
 async learn():Promise<{read:number;learned:number}>{
  return this.work(async()=>{const r=await learnFromNotes(this.state,await this.notes.notes(),this.index,this.service.claude,c=>this.commit(c));return r;});
 }
 // Goals
 goals(active?:boolean):Goal[]{return this.state.goals.filter(g=>active===undefined||(g.status==='active')===active);}
 objectives(now=new Date()){return contextFor(this.state,now.toISOString(),0).goals.flatMap(g=>{const o=currentObjective(g,now);return o?[{goal_id:g.id,goal:g.title,label:o.label,upcoming:o.upcoming,month:o.month}]:[];});}
 // Maintain a small deterministic pool locally; never call a provider during startup/ticks.
 async preparePool(){
  if(this.service.readOnly||this.state.settings.paused)return;
  const c=contextFor(this.state,new Date().toISOString(),0);if(c.what_next.length>=5)return;
  const items=localSuggestions(this.state,{minutes:15,mode:'surprise',energy:null},true);
  const existing=new Set(this.state.activities.map(a=>a.title));
  const acts=items.filter(a=>!existing.has(a.title)).slice(0,5-c.what_next.length).map(a=>toActivity(a));
  if(acts.length)await this.commit(acts.map(a=>({type:'activity.suggested',ref:a.id,data:{activity:a}})));
 }
 // What Next
 async suggest(req:Request):Promise<Activity[]>{
  return this.work(async()=>{
   if(this.state.settings.paused)throw new AIUnavailable('paused','Suggestions are paused.');
   const notes=await projectNotes(this.state,await this.notes.notes());
   const {items,offline}=await suggest(this.state,req,notes,this.service.claude);
   const at=new Date().toISOString(),acts=items.map(x=>toActivity(x,at));
   await this.commit(acts.map(a=>({type:'activity.suggested',ref:a.id,data:{activity:a}})));
   this.lastSuggestions=acts.map(a=>this.state.activities.find(x=>x.id===a.id)??a);this.nextStatus=offline??'';
   this.emit('activities',this.lastSuggestions);return this.lastSuggestions;
  });
 }
 async record(id:string,outcome:'accepted'|'dismissed'|'completed',feedback=''):Promise<void>{
  const data=outcome==='accepted'?(feedback?{feedback}:{}):{feedback:feedback||outcome};
  await this.commit([{type:`activity.${outcome}`,ref:id,data}]);
  this.lastSuggestions=this.lastSuggestions.map(a=>this.state.activities.find(x=>x.id===a.id)??a);this.emit('activities',this.lastSuggestions);
 }
 async addToToday(id:string):Promise<void>{
  const a=this.state.activities.find(x=>x.id===id);if(!a)throw Error('Activity not found.');
  await this.notes.processInbox(text=>appendTask(text,a.title));await this.record(id,'accepted','added_to_today');
 }
 // Discovery passthroughs used by the API
 shelf(category:Category){return this.service.shelf(category);}
 async refresh(category:Category){await this.work(()=>this.service.refresh(category));this.emit('shelf',category);}
 pin(id:string){return this.service.pin(id);}
 feedback(id:string,kind:Feedback){return this.service.feedback(id,kind);}
 visible(id:string){const r=this.state.recommendations.find(x=>x.id===id);return !!r&&visibleRecommendation(r,this.state);}
 counts(){return {shelved:categories.reduce((n,c)=>n+this.shelf(c).length,0)};}
 ops={memory:memoryOps,goals:goalOps};
}

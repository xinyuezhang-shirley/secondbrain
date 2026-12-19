import {planningResource} from './planning-resources';
import type {Activity,Category,Goal,Memory,State} from './types';
import {draftPlan,authoredDraft,validatePlan,latestPlan,plannedActivities,type GoalPlan} from './planning';
import {categories} from './types';
import {contextFor,evidencePermitted} from './privacy';
import {AIUnavailable} from './discovery/claude';
import {DiscoveryService,visibleRecommendation,type Feedback} from './discovery/service';
import {learnFromNotes,librarySignals,unreadCount,memoryOps,type Change,type IndexPort,type NoteSource} from './memory/memory';
import {goalOps,currentObjective} from './goals/goals';
import {suggestFirstSteps,type FirstStep} from './goals/first-steps';
import {suggest,localSuggestions,projectNotes,toActivity,appendTask,type Request} from './next/next';
export type NotePort={notes:()=>Promise<(NoteSource&{mtime:number})[]>;availableMinutes?:()=>Promise<number|null>;processInbox:(fn:(text:string)=>string)=>Promise<void>};
export type BrainEvent='change'|'activities'|'shelf';
export const API_VERSION='1.3.0';

/** Everything the views and the deskpet API share. No Obsidian imports, so it runs in tests. */
export class Brain{
 private listeners=new Map<BrainEvent,Set<(payload?:unknown)=>void>>();private busy=0;
 lastSuggestions:Activity[]=[];nextStatus='';firstSteps:FirstStep[]=[];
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
 /**
  * Explicit only. deep=true reads up to five batches of changed, permitted notes and the local library properties.
  * Everything found is a guess waiting in Memory for review.
  */
 async learn(deep=false):Promise<{read:number;learned:number;remaining:number}>{
  return this.work(async()=>{
   const notes=await this.notes.notes();let read=0,learned=0;
   if(deep&&!this.state.settings.paused){const local=await librarySignals(this.state,notes);if(local.length){await this.commit(local.map(o=>({type:'observation',ref:null,data:o})));learned+=local.length;}}
   for(let batch=0;batch<(deep?5:1);batch++){const r=await learnFromNotes(this.state,notes,this.index,this.service.claude,c=>this.commit(c));read+=r.read;learned+=r.learned;if(!r.read)break;}
   return {read,learned,remaining:await unreadCount(notes,this.index,this.state.settings)};
  });
 }
 // Goals
 goals(active?:boolean):Goal[]{return this.state.goals.filter(g=>active===undefined||(g.status==='active')===active);}
 objectives(now=new Date()){return contextFor(this.state,now.toISOString(),0).goals.flatMap(g=>{const o=currentObjective(g,now);return o?[{goal_id:g.id,goal:g.title,label:o.label,upcoming:o.upcoming,month:o.month}]:[];});}
 async findPlanResources(goalId:string){
  const g=this.state.goals.find(g=>g.id===goalId);if(!g||g.sensitive||!contextFor(this.state,new Date().toISOString(),0).goals.some(x=>x.id===goalId))throw Error('Goal is private or unavailable.');
  return this.work(async()=>{const result=await this.service.claude.ask(this.state,'courses',`Find at most 4 specific lessons, courses or interactive exercises relevant to ${g.title}. ${g.description??''}. Use known resolving provider URLs. Do not change a discovery shelf.`);const items=[];
   for(const proposal of result.candidates.slice(0,4)){const r=await this.service.catalog.prepare({...proposal,related_goals:[g.id]},this.state);if(r&&await planningResource(r))items.push({...r,planning_verified:true});}
   if(items.length)await this.commit([{type:'recommendations.discovered',ref:null,data:{items}}]);else throw new AIUnavailable('response','No resources could be verified. Existing plans and Discovery shelves were preserved.');
  });
 }
 /** Explicit only: one model call proposing a first step for every goal without one. Nothing is saved until accepted. */
 async suggestFirstSteps():Promise<FirstStep[]>{return this.work(async()=>{this.firstSteps=await suggestFirstSteps(this.state,await this.notes.notes(),this.service.claude);return this.firstSteps;});}
 async acceptFirstStep(goalId:string,step?:string){const p=this.firstSteps.find(x=>x.goal_id===goalId);const g=this.state.goals.find(g=>g.id===goalId);if(!g)throw Error('Goal not found');const text=(step??p?.step??'').trim();if(!text)throw Error('No step to save');this.firstSteps=this.firstSteps.filter(x=>x.goal_id!==goalId);await this.commit([goalOps.update(g,{next_step:text})]);}
 skipFirstStep(goalId:string){this.firstSteps=this.firstSteps.filter(x=>x.goal_id!==goalId);this.emit('change');}
 async proposePlan(goalId:string,manual=false){
  const g=this.state.goals.find(g=>g.id===goalId);if(!g)throw Error('Goal not found');
  return this.work(async()=>{const plan=manual?authoredDraft(g):await draftPlan(g,this.state,await this.notes.notes(),this.service.claude);if(JSON.stringify(this.state.goals.find(x=>x.id===g.id))!==JSON.stringify(g))throw Error('This goal changed while its plan was being drafted. Generate again to use the latest context.');await this.commit([goalOps.update(g,{draft_plan:plan,...(!latestPlan(g)?{plan_state:'awaiting_approval' as const}:{})})]);});
 }
 async saveDraft(goalId:string,plan:GoalPlan){
  const g=this.state.goals.find(g=>g.id===goalId);if(!g)throw Error('Goal not found');const next=structuredClone(plan),prior=latestPlan(g),remap=new Map<string,string>();
  const scope=(m:GoalPlan['milestones'][number])=>JSON.stringify([m.title,m.success_criteria,m.activities]);
  for(const m of next.milestones){const old=prior?.milestones.find(x=>x.id===m.id);if(old&&scope(old)!==scope(m)){const fresh='mile-'+crypto.randomUUID();remap.set(m.id,fresh);m.id=fresh;m.status='draft';}}
  for(const m of next.milestones)m.prerequisites=m.prerequisites.map(id=>remap.get(id)??id);
  await this.commit([goalOps.update(g,{draft_plan:{...next,approved_at:null}})]);
 }
 async approvePlan(goalId:string){
  const g=this.state.goals.find(g=>g.id===goalId);if(!g?.draft_plan)throw Error('No draft plan');
  const plan=structuredClone(g.draft_plan);validatePlan(plan,g,this.state);
  if(!plan.milestones.some(m=>m.status==='approved'))throw Error('Approve at least one milestone first.');
  const approved=new Set(plan.milestones.filter(m=>m.status==='approved').map(m=>m.id));
  if(plan.milestones.some(m=>m.status==='approved'&&m.prerequisites.some(id=>plan.milestones.some(x=>x.id===id)&&!approved.has(id))))throw Error('Approve the prerequisite milestones or revise the dependencies.');
  plan.approved_at=new Date().toISOString();await this.commit([goalOps.update(g,{plans:[...(g.plans??[]),plan],active_plan_id:plan.id,draft_plan:null,plan_state:'approved'})]);await this.preparePool();
 }
 // Maintain a small deterministic pool locally; never call a provider during startup/ticks.
 async preparePool(explicit=false,minutes=60,context='any'){
  if(this.service.readOnly||this.state.settings.paused)return;
  const c=contextFor(this.state,new Date().toISOString(),0);if(c.what_next.length>=5&&c.what_next.some(a=>a.plan_id))return;
  const prefs=this.state.settings.planning_preferences,hour=new Date().getHours();const inHours=!prefs||prefs.learning_start===null||prefs.learning_end===null||(prefs.learning_start<=prefs.learning_end?hour>=prefs.learning_start&&hour<prefs.learning_end:hour>=prefs.learning_start||hour<prefs.learning_end);
  const available=await this.notes.availableMinutes?.();const planned=(!explicit&&!inHours?[]:plannedActivities(this.state,Math.min(minutes,available??minutes),context)).slice(0,Math.max(0,3-c.what_next.filter(a=>a.plan_id).length));
  if(planned.length)await this.commit(planned.slice(0,3).map(a=>({type:'activity.suggested',ref:a.id,data:{activity:a}})));
  const items=localSuggestions(this.state,{minutes:15,mode:'surprise',energy:null},true,true);
  const existing=new Set(this.state.activities.map(a=>a.title));
  const acts=items.filter(a=>!existing.has(a.title)).slice(0,Math.max(0,5-contextFor(this.state,new Date().toISOString(),0).what_next.length)).map(a=>toActivity(a));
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
 async record(id:string,outcome:'accepted'|'started'|'deferred'|'dismissed'|'completed',feedback='',evidence=''):Promise<void>{
  const data=['accepted','started','deferred'].includes(outcome)?(feedback?{feedback}:{}):{feedback:feedback||outcome,...(outcome==='completed'&&evidence?{evidence}:{})};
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

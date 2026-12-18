import type {Activity,Category,Goal,Memory,Recommendation} from './types';
import {categories} from './types';
import {contextFor} from './privacy';
import {Brain,API_VERSION,type BrainEvent} from './brain';
import type {Feedback} from './discovery/service';
import type {Minutes,NextMode} from './next/next';
import {memoryOps} from './memory/memory';

/**
 * Public API at app.plugins.plugins["second-brain"].api. Version 1.0.0, semver.
 * Every read is permission-filtered like context.json; no diary text, sensitive goals or excluded evidence.
 * Writes go through the same events as the views, so the canonical files keep one writer.
 */
export type SecondBrainAPI={
 version:string;
 getContext():ReturnType<typeof contextFor>;
 getGoals(options?:{active?:boolean}):Goal[];
 getCurrentObjectives():{goal_id:string;goal:string;label:string;upcoming:boolean;month:Goal['months'][number]}[];
 getShelf(category:Category):Recommendation[];
 refreshShelf(category:Category,options?:{unpinnedOnly?:boolean}):Promise<Recommendation[]>;
 pin(recId:string):Promise<boolean>;
 sendFeedback(recId:string,kind:Feedback):Promise<void>;
 suggestActivities(options:{minutes:Minutes;mode?:NextMode;energy?:Activity['energy']}):Promise<Activity[]>;
 recordActivity(actId:string,outcome:'accepted'|'dismissed'|'completed'|'added_to_today',feedback?:string):Promise<void>;
 setNextStep(goalId:string,text:string):Promise<void>;
 completeMilestone(goalId:string,milestone:string):Promise<void>;
 getMemory(options?:{kind?:Memory['kind']}):Memory[];
 updateMemory(record:Pick<Memory,'id'>&Partial<Pick<Memory,'statement'|'status'|'profile'>>):Promise<void>;
 on(event:BrainEvent,cb:(payload?:unknown)=>void):()=>void;
};
const check=(ok:boolean,message:string)=>{if(!ok)throw new TypeError(message);};
export function createAPI(brain:Brain):SecondBrainAPI{
 const context=()=>contextFor(brain.state,new Date().toISOString(),0);
 const safeShelf=(c:Category)=>brain.shelf(c).filter(r=>brain.visible(r.id)).map(r=>structuredClone(r));
 return Object.freeze({
  version:API_VERSION,
  getContext:()=>structuredClone(context()),
  getGoals:({active}={})=>structuredClone(context().goals.concat(active?[]:brain.state.goals.filter(g=>g.status!=='active'&&!g.sensitive)).filter(g=>active===undefined||(g.status==='active')===active)),
  getCurrentObjectives:()=>structuredClone(brain.objectives()),
  getShelf:category=>{check(categories.includes(category),'Unknown category');return safeShelf(category);},
  refreshShelf:async(category,{unpinnedOnly=true}={})=>{check(categories.includes(category),'Unknown category');check(unpinnedOnly,'Only unpinned items can be refreshed');await brain.refresh(category);return safeShelf(category);},
  pin:async id=>{check(brain.visible(id),'Unknown recommendation');await brain.pin(id);return !!brain.state.recommendations.find(r=>r.id===id)?.pinned;},
  sendFeedback:async(id,kind)=>{check(brain.visible(id),'Unknown recommendation');check(['interested','not_interested','already_done','in_progress','more_like_this','less_like_this','hide'].includes(kind),'Unknown feedback');await brain.feedback(id,kind);},
  suggestActivities:async({minutes,mode='surprise',energy=null})=>{check([5,15,30,60,120].includes(minutes),'minutes must be 5, 15, 30, 60 or 120');return structuredClone(await brain.suggest({minutes,mode,energy}));},
  recordActivity:async(id,outcome,feedback='')=>{check(brain.state.activities.some(a=>a.id===id),'Unknown activity');if(outcome==='added_to_today')await brain.addToToday(id);else await brain.record(id,outcome,feedback);},
  setNextStep:async(id,text)=>{check(context().goals.some(g=>g.id===id),'Unknown goal');check(typeof text==='string'&&text.length<=500,'Next step must be at most 500 characters');await brain.commit([{type:'goal.next_step_set',ref:id,data:{next_step:text}}]);},
  completeMilestone:async(id,milestone)=>{check(context().goals.some(g=>g.id===id),'Unknown goal');await brain.commit([{type:'goal.milestone_completed',ref:id,data:{milestone}}]);},
  getMemory:({kind}={})=>structuredClone(brain.safeMemory(kind)),
  updateMemory:async patch=>{
   const m=brain.safeMemory().find(x=>x.id===patch.id);check(!!m,'Unknown memory record');
   const changes=[];
   if(patch.statement!==undefined&&patch.statement.trim()&&patch.statement!==m!.statement)changes.push(memoryOps.edit(m!,patch.statement));
   const base=changes.length?(changes[0].data.record as Memory):m!;
   if(patch.status&&patch.status!==m!.status)changes.push(memoryOps.status(base,patch.status));
   if(patch.profile&&patch.profile!==m!.profile)changes.push(memoryOps.profile(changes.length?(changes.at(-1)!.data.record as Memory):base,patch.profile));
   if(changes.length)await brain.commit([changes.at(-1)!]);
  },
  on:(event,cb)=>{check(['change','activities','shelf'].includes(event),'Unknown event');return brain.on(event,cb);},
 });
}

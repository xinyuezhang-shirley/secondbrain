import type { BrainEvent, State, Memory, Goal, Activity, Recommendation, Settings } from './types';
import { createHash } from 'node:crypto';
import {latestPlan} from './planning';
import { milestoneKey } from './goals/goals';
import { validate } from './schema';
const terminal=new Set(['not_interested','finished','hidden']);
export const statementKey=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
/** Deleted statements are remembered only as a one-way hash, so the text itself leaves every file. */
export const suppressionKey=(s:string)=>s.startsWith('sha256:')?s:'sha256:'+createHash('sha256').update(statementKey(s)).digest('hex');
export const isSuppressed=(state:Pick<State,'suppressed_statements'>,s:string)=>state.suppressed_statements.includes(suppressionKey(s));
export function consolidate(seed:State,events:BrainEvent[]):{state:State;deferred:string[];rejected:Record<string,string>} {
 const state=structuredClone(seed),deferred:string[]=[],rejected:Record<string,string>={};
 state.suppressed_statements=[...new Set(state.suppressed_statements.map(suppressionKey))];
 const ordered=[...events].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
 const unique=new Map<string,BrainEvent>();
 for(const e of ordered){validate('event',e);if(!unique.has(e.id))unique.set(e.id,e);}
 // Materialize suggestions before outcomes so an out-of-order producer timestamp cannot lose a completion.
 for(const e of unique.values())if(e.type==='activity.suggested'){
  const a=e.data.activity as Activity;
  if(e.ref!==a.id){rejected[e.id]='activity ref mismatch';continue;}
  if(!state.activities.some(x=>x.id===a.id))state.activities.push({...a,status:'suggested'});
 }
 const memory=(e:BrainEvent,statement:string,source:Memory['source'],domain:string,profile:Memory['profile']='enjoyment',confidence=1,sensitive=false)=>{
  const id='mem-'+e.id;
  if(state.deleted_ids.includes(id)||isSuppressed(state,statement))return;
  if(state.memory.some(m=>m.id===id))return;
  state.memory.push({id,created:e.at,updated:e.at,kind:source==='inferred'?'pattern':source==='feedback'?'preference':'interest',domain,statement,source,profile,confidence,status:'active',evidence:[e.id],last_confirmed:source==='explicit'?e.at.slice(0,10):null,sensitive,supersedes:null,review_state:source==='inferred'?'pending':'confirmed',privacy_scope:sensitive?'private':'shared',last_observed:e.at,temporal_scope:'',applications:[],recommendation_contexts:[]});
 };
 const complete=(e:BrainEvent,title:string,goal_id:string|null,sensitive:boolean,evidence:string[])=>{
  const id='acc-'+e.id;
  if(!state.accomplishments.some(a=>a.id===id))state.accomplishments.push({id,created:e.at,updated:e.at,title,goal_id,sensitive,evidence:[...evidence,e.id]});
 };
 for(const e of unique.values()){
  const d=e.data,rec=state.recommendations.find(r=>r.id===e.ref),act=state.activities.find(a=>a.id===e.ref),goal=state.goals.find(g=>g.id===e.ref);
  switch(e.type){
   case 'activity.suggested':break;
   case 'preference.stated':{
    const prior=state.memory.find(m=>m.id===d.supersedes);
    if(prior){prior.status='retired';prior.updated=e.at;}
    memory(e,d.statement as string,'explicit',d.domain as string,d.profile as Memory['profile'],1,d.sensitive as boolean);
    const added=state.memory.find(m=>m.id==='mem-'+e.id);if(added){added.supersedes=d.supersedes as string|null;if(d.kind)added.kind=d.kind as Memory['kind'];}
    break;
   }
   case 'observation':{if(state.settings.paused)break;memory(e,d.statement as string,'inferred',d.domain as string,'enjoyment',d.confidence as number,d.sensitive as boolean);const m=state.memory.find(m=>m.id==='mem-'+e.id);if(m&&Array.isArray(d.evidence))m.evidence.unshift(...(d.evidence as string[]));if(m&&m.created===e.at){if(['interest','preference','dislike','constraint','pattern'].includes(d.kind as string))m.kind=d.kind as Memory['kind'];if(d.profile==='awareness')m.profile='awareness';}break;}
   case 'memory.updated':{
    const incoming=structuredClone(d.record as Memory),old=state.memory.find(m=>m.id===incoming.id);
    if(e.ref!==incoming.id){rejected[e.id]='memory ref mismatch';break;}
    if(state.deleted_ids.includes(incoming.id))break;
    if(incoming.source==='explicit'&&old?.source!=='explicit'&&!d.confirmed){rejected[e.id]='confirmation required';break;}
    incoming.updated=e.at;if(old)incoming.created=old.created;
    state.memory=state.memory.filter(m=>m.id!==incoming.id);state.memory.push(incoming);break;
   }
   case 'memory.deleted':{
    if(!e.ref){rejected[e.id]='memory ref required';break;}
    const old=state.memory.find(m=>m.id===e.ref);
    if(old&&!isSuppressed(state,old.statement))state.suppressed_statements.push(suppressionKey(old.statement));
    if(!state.deleted_ids.includes(e.ref))state.deleted_ids.push(e.ref);
    state.memory=state.memory.filter(m=>m.id!==e.ref);break;
   }
   case 'goal.updated':{
    const g=structuredClone(d.record as Goal);if(e.ref!==g.id){rejected[e.id]='goal ref mismatch';break;}
    if(goal?.plans?.some(old=>!g.plans?.some(p=>p.id===old.id&&JSON.stringify(p)===JSON.stringify(old)))){rejected[e.id]='Approved plan history is immutable';break;}
    g.updated=e.at;if(goal)g.created=goal.created;state.goals=state.goals.filter(x=>x.id!==g.id);state.goals.push(g);break;
   }
   case 'goal.deleted':state.goals=state.goals.filter(g=>g.id!==e.ref);break;
   case 'goal.next_step_set':if(!goal){deferred.push(e.id);break;}goal.next_step=(d.next_step as string).trim();goal.updated=e.at;break;
   case 'goal.milestone_completed':{
    if(!goal){deferred.push(e.id);break;}
    const key=d.milestone as string,exercise=goal.months.flatMap(m=>m.exercises.map(title=>({key:milestoneKey(m.month,title),title}))).find(x=>x.key===key);
    const planned=latestPlan(goal)?.milestones.find(m=>m.id===key&&m.status==='approved');
    if(!exercise&&!planned){rejected[e.id]='Unknown milestone';break;}
    if(planned&&(!(typeof d.evidence==='string')||!d.evidence.trim())){rejected[e.id]='Completion evidence required';break;}
    if(!(goal.completed_milestones??[]).includes(key)){goal.completed_milestones=[...(goal.completed_milestones??[]),key];goal.updated=e.at;complete(e,exercise?.title??planned!.title,goal.id,goal.sensitive,goal.source_notes);if(planned)goal.learning=[...(goal.learning??[]),{id:'learn-'+e.id,at:e.at,milestone_id:key,activity_id:null,resource:null,reflection:'',questions:'',evidence:d.evidence as string,kind:'exercise'}];}break;
   }
   case 'goal.progress':if(!goal){deferred.push(e.id);break;}goal.progress=d.progress as string;goal.updated=e.at;if(d.completed&&goal.status!=='completed'){goal.status='completed';complete(e,goal.title,goal.id,goal.sensitive,goal.source_notes);}break;
   case 'hobby.status_changed':{
    const h=state.hobbies.find(h=>h.id===e.ref);if(!h){deferred.push(e.id);break;}h.status=d.status as typeof h.status;h.updated=e.at;break;
   }
   case 'shelf.refreshed':{
    if(state.settings.paused)break;
    const category=d.category as string,replace=new Set(d.replace_ids as string[]),old=state.shelves[category]??[];
    const kept=old.filter(id=>{const r=state.recommendations.find(x=>x.id===id);return r?.pinned||!replace.has(id);});
    for(const candidate of d.items as Recommendation[]){
     if(candidate.category!==category)continue;
     const known=state.recommendations.find(r=>r.id===candidate.id||identity(r)===identity(candidate));
     if(known){if(!terminal.has(known.status)&&!kept.includes(known.id))kept.push(known.id);continue;}
     state.recommendations.push(structuredClone(candidate));kept.push(candidate.id);
    }
    state.shelves[category]=kept;break;
   }
   case 'recommendations.discovered':
    for(const item of d.items as Recommendation[])if(!state.recommendations.some(r=>r.id===item.id||identity(r)===identity(item)))state.recommendations.push(structuredClone(item));
    break;
   case 'recommendation.goal_linked':{
    if(!rec){deferred.push(e.id);break;}
    const linked=state.goals.find(g=>g.id===d.goal_id);if(!linked){deferred.push(e.id);break;}
    if(!rec.related_goals.includes(linked.id))rec.related_goals.push(linked.id);rec.updated=e.at;
    memory(e,`Linked ${rec.title} to ${linked.title}`,'feedback',rec.category,'enjoyment',1,linked.sensitive);break;
   }
   case 'recommendation.reflected':if(rec){rec.reflection_notes=[...new Set([...(rec.reflection_notes??[]),d.note_path as string])];rec.updated=e.at;memory(e,`Opened a reflection for ${rec.title}`,'feedback',rec.category);const m=state.memory.find(m=>m.id==='mem-'+e.id);if(m)m.evidence.push(...rec.evidence);}else deferred.push(e.id);break;
   case 'recommendation.library_linked':if(rec){rec.library_note=d.note_path as string;rec.updated=e.at;}else deferred.push(e.id);break;
   case 'recommendation.pinned':if(!rec){deferred.push(e.id);break;}if(!terminal.has(rec.status)){rec.pinned=d.pinned as boolean;rec.updated=e.at;}break;
   case 'recommendation.feedback':{
    if(!rec){deferred.push(e.id);break;}
    const kind=d.kind as string;rec.feedback=kind;rec.updated=e.at;
    if(!terminal.has(rec.status))rec.status=({already_done:'finished',hide:'hidden',not_interested:'not_interested',interested:'interested',in_progress:'in_progress'} as Record<string,Recommendation['status']>)[kind]??rec.status;
    if(terminal.has(rec.status)){rec.pinned=false;state.shelves[rec.category]=state.shelves[rec.category].filter(id=>id!==rec.id);}
    memory(e,d.detail==='shorter'?`Wants something shorter than ${rec.title}`:`${kind.replaceAll('_',' ')}: ${rec.title}`,'feedback',rec.category);
    const m=state.memory.find(m=>m.id==='mem-'+e.id);if(m)m.evidence.push(...rec.evidence);
    // Set aside: a single, reversible choice that keeps the item listed under "Set aside".
    if((kind==='already_done'||kind==='not_interested')&&(rec.status==='finished'||rec.status==='not_interested')&&!rec.aside)rec.aside={kind:kind==='already_done'?'already':d.detail==='shorter'?'shorter':'different',at:e.at,memory_id:m?m.id:null};
    break;
   }
   case 'recommendation.restored':{
    if(!rec){deferred.push(e.id);break;}
    if(!rec.aside||rec.status==='hidden')break;
    const mem=state.memory.find(x=>x.id===rec.aside!.memory_id);if(mem){mem.status='retired';mem.updated=e.at;}
    delete rec.aside;rec.status='shown';rec.feedback='';rec.updated=e.at;
    if(!state.shelves[rec.category].includes(rec.id))state.shelves[rec.category].push(rec.id);
    break;
   }
   case 'activity.accepted':case 'activity.started':case 'activity.deferred':case 'activity.dismissed':case 'activity.completed':{
    if(!act){deferred.push(e.id);break;}
    if(act.status==='completed')break;
    act.status=e.type.split('.')[1] as Activity['status'];act.feedback=(d.feedback as string)??'';act.updated=e.at;
    if(act.status==='completed'||act.status==='dismissed'){memory(e,`${act.status==='completed'?'Completed':'Not today'}: ${act.title}`,'feedback','activities','enjoyment',1,act.sensitive);const m=state.memory.find(m=>m.id==='mem-'+e.id);if(m){m.evidence.push(...act.evidence);if(act.status==='dismissed')m.status='temporary';}}
    if(act.plan_id){act.completion_evidence=typeof d.evidence==='string'?d.evidence:'';const linked=state.goals.find(g=>act.related_goals.includes(g.id));if(linked&&act.status==='completed')linked.learning=[...(linked.learning??[]),{id:'learn-'+e.id,at:e.at,milestone_id:act.milestone_id??null,activity_id:act.id,resource:act.target,reflection:'',questions:'',evidence:act.completion_evidence,kind:act.completion_evidence?'exercise':'resource'}];}
    if(act.status==='completed'&&(!act.plan_id||act.completion_evidence))complete(e,act.title,act.related_goals[0]??null,act.sensitive,act.evidence);break;
   }
   case 'settings.updated':state.settings=structuredClone(d.settings as Settings);break;
  }
 }
 // Deletion is stronger than replay/import and removes derived outputs that mention the source.
 const removed=new Set(state.deleted_ids);
 state.memory=state.memory.filter(m=>!removed.has(m.id)&&!isSuppressed(state,m.statement));
 const removedRecs=new Set(state.recommendations.filter(r=>r.related_interests.some(id=>removed.has(id))).map(r=>r.id));
 for(const r of state.recommendations)if(r.related_interests.some(id=>removed.has(id))){
  r.title='Removed after memory deletion';r.creator='';r.description='';r.reason='Source memory deleted';r.related_interests=[];r.related_goals=[];r.evidence=[];r.cover=null;r.url=null;r.pinned=false;r.status='hidden';r.feedback='';
 }

 const surviving=new Set(state.recommendations.filter(r=>!terminal.has(r.status)).map(r=>r.id));
 for(const c of Object.keys(state.shelves))state.shelves[c]=state.shelves[c].filter(id=>surviving.has(id));
 for(const a of state.activities)if(a.evidence.some(id=>removed.has(id))||(a.related_interests??[]).some(id=>removed.has(id))||(a.recommendation_id&&removedRecs.has(a.recommendation_id))){a.headline='';a.reason='';a.cover=null;a.resource_title='';a.related_interests=[];a.title='Removed after memory deletion';a.target=null;a.evidence=[];a.related_goals=[];a.status='dismissed';a.feedback='';}
 return {state,deferred,rejected};
}
export function identity(r:Recommendation):string {return r.verification.external_id?`${r.verification.provider}:${r.verification.external_id}`:`${r.category}:${r.url??statementKey(r.title)}`;}

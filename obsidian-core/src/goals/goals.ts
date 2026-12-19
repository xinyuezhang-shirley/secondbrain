import type {Goal,Hobby,Month,State} from '../types';
import type {Change} from '../memory/memory';
export const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
export const goalTypeLabel:Record<Goal['type'],string>={learning:'Learning journeys',creative_project:'Creative projects',practice:'Practices',outcome:'Outcomes',exploration:'Explorations',experience:'Experiences',life_admin:'Life admin'};
export const hobbyStatusLabel:Record<Hobby['status'],string>={active:'Active',curious:'Curious',dormant:'Resting',paused_on_purpose:'Paused on purpose',seasonal:'Seasonal',retired:'Retired'};

/** The objective for this month, or the first month of a journey that has not begun. */
export function currentObjective(g:Goal,now:Date):{month:Month;label:string;upcoming:boolean}|null{
 if(!g.months.length)return null;
 const year=g.year??now.getFullYear();
 if(year>now.getFullYear()){const m=g.months[0];return {month:m,label:`Begins ${MONTH_NAMES[m.month-1]} ${year}`,upcoming:true};}
 if(year<now.getFullYear())return null;
 const m=g.months.find(x=>x.month===now.getMonth()+1);return m?{month:m,label:`${MONTH_NAMES[m.month-1]} ${year}`,upcoming:false}:null;
}
/** Things not touched recently. Shown neutrally; resting is allowed. */
export function notRevisited(s:State,now:Date,days=45):{id:string;title:string;since:string}[]{
 const cutoff=now.getTime()-days*86_400_000;
 return [...s.goals.filter(g=>g.status==='active'&&!g.sensitive).map(g=>({id:g.id,title:g.title,updated:g.updated})),...s.hobbies.filter(h=>h.status!=='retired'&&!h.sensitive).map(h=>({id:h.id,title:h.title,updated:h.updated}))]
  .filter(x=>Date.parse(x.updated)<cutoff).sort((a,b)=>a.updated.localeCompare(b.updated)).map(x=>({id:x.id,title:x.title,since:x.updated}));
}
export type Review={period:string;said:string[];did:string[];changed:string[]};
const within=(iso:string,start:Date,end:Date)=>{const t=Date.parse(iso);return t>=start.getTime()&&t<end.getTime();};
function compare(s:State,start:Date,end:Date,period:string,months:number[]):Review{
 const said:string[]=[],did:string[]=[],changed:string[]=[];
 for(const g of s.goals.filter(g=>!g.sensitive))for(const m of g.months)if(g.year===start.getFullYear()&&months.includes(m.month))said.push(`${g.title}, ${MONTH_NAMES[m.month-1]}: ${m.objective}`);
 for(const m of s.memory.filter(m=>!m.sensitive&&m.source==='explicit'&&within(m.created,start,end)))said.push(`You said: ${m.statement}`);
 for(const a of s.accomplishments.filter(a=>!a.sensitive&&within(a.created,start,end)))did.push(a.title);
 for(const a of s.activities.filter(a=>!a.sensitive&&a.status==='completed'&&within(a.updated,start,end)&&!s.accomplishments.some(x=>x.title===a.title&&within(x.created,start,end))))did.push(a.title);
 for(const r of s.recommendations.filter(r=>r.status==='finished'&&within(r.updated,start,end)))did.push(`Finished ${r.title}`);
 for(const g of s.goals.filter(g=>!g.sensitive))for(const m of g.months)if(g.year===start.getFullYear()&&months.includes(m.month)&&m.what_i_learned.trim())did.push(`Learned (${MONTH_NAMES[m.month-1]}): ${m.what_i_learned.trim()}`);
 for(const m of s.memory.filter(m=>!m.sensitive&&m.source==='inferred'&&within(m.created,start,end)))changed.push(`Noticed: ${m.statement}`);
 for(const m of s.memory.filter(m=>!m.sensitive&&m.status==='retired'&&within(m.updated,start,end)))changed.push(`No longer current: ${m.statement}`);
 for(const h of s.hobbies.filter(h=>!h.sensitive&&within(h.updated,start,end)&&h.updated!==h.created))changed.push(`${h.title}: ${hobbyStatusLabel[h.status].toLowerCase()}`);
 for(const g of s.goals.filter(g=>!g.sensitive&&g.status!=='active'&&within(g.updated,start,end)))changed.push(`${g.title}: ${g.status}`);
 return {period,said,did,changed};
}
export function monthlyReview(s:State,year:number,month:number):Review{return compare(s,new Date(year,month-1,1),new Date(year,month,1),`${MONTH_NAMES[month-1]} ${year}`,[month]);}
export function annualReview(s:State,year:number):Review{return compare(s,new Date(year,0,1),new Date(year+1,0,1),String(year),[1,2,3,4,5,6,7,8,9,10,11,12]);}

const noteName=(title:string)=>{const n=title.trim().replace(/[\\/:*?"<>|#^[\]]/g,' ').replace(/\s+/g,' ').slice(0,80).trim()||'Goal';return /^accomplishments$/i.test(n)?n+' goal':n;};
/** Goal edits as owner events. Accomplishments are separate records and survive goal edits and deletion. */
export const goalOps={
 update:(g:Goal,patch:Partial<Goal>):Change=>({type:'goal.updated',ref:g.id,data:{record:{...structuredClone(g),...patch,updated:new Date().toISOString()}}}),
 learned:(g:Goal,month:number,text:string):Change=>({type:'goal.updated',ref:g.id,data:{record:{...structuredClone(g),months:g.months.map(m=>m.month===month?{...m,what_i_learned:text}:m),updated:new Date().toISOString()}}}),
 progress:(g:Goal,progress:string,completed:boolean):Change=>({type:'goal.progress',ref:g.id,data:{progress,completed}}),
 remove:(g:Goal):Change=>({type:'goal.deleted',ref:g.id,data:{}}),
 create:(title:string,type:Goal['type']):Change=>{
  const at=new Date().toISOString(),slug=title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'goal';
  const id=`goal-${slug}-${Date.now().toString(36)}`;
  return {type:'goal.updated',ref:id,data:{record:{id,created:at,updated:at,title:title.trim(),type,status:'active',sensitive:false,note:`Personal System/Goals/${noteName(title)}.md`,source_notes:[],year:null,months:[],progress:''}}};
 },
 hobby:(h:Hobby,status:Hobby['status']):Change=>({type:'hobby.status_changed',ref:h.id,data:{status}}),
};

/** IDs depend on exercise content, never array position; edits do not inherit old completion. */
export function milestoneKey(month:number,text:string):string { return `${month}:${text.trim()}`; }
export function milestones(g:Goal,now=new Date()) { const o=currentObjective(g,now);return (o?.month.exercises??[]).map(title=>({id:milestoneKey(o!.month.month,title),title,done:(g.completed_milestones??[]).includes(milestoneKey(o!.month.month,title))})); }

export type NextPiece={text:string;source:'plan'|'step'|'month'|'none';minutes:number|null;milestone_id:string|null;milestone:string|null;done:number;total:number};
/** The one small next action for a goal, used by every surface (Goals view, context.json, both pets).
 * Approved plan first (first unfinished milestone whose prerequisites are done), then the user's own next step,
 * then this month's (or, for an upcoming journey, the first month's) first unfinished exercise. Never invented. */
export function nextPiece(g:Goal,now:Date=new Date()):NextPiece{
 const done=new Set(g.completed_milestones??[]);
 const plan=g.plans?.find(p=>p.id===g.active_plan_id&&p.approved_at);
 if(plan&&['approved','in_progress'].includes(g.plan_state??'')){
  const ms=plan.milestones.filter(m=>m.status==='approved');
  const m=ms.find(m=>!done.has(m.id)&&m.prerequisites.every(p=>done.has(p)));
  const count={done:ms.filter(m=>done.has(m.id)).length,total:ms.length};
  if(m){const a=m.activities[0];return {text:a?a.instruction:m.title,source:'plan',minutes:a?a.minutes:null,milestone_id:m.id,milestone:m.title,...count};}
  if(ms.length)return {text:'Every planned milestone is done. Add the next stage when you are ready.',source:'plan',minutes:null,milestone_id:null,milestone:null,...count};
 }
 if(g.next_step?.trim())return {text:g.next_step.trim(),source:'step',minutes:null,milestone_id:null,milestone:null,done:0,total:0};
 const o=currentObjective(g,now);
 if(o){
  const steps=o.month.exercises.map(x=>({x,key:`${o.month.month}:${x.trim()}`}));
  const open=steps.find(s=>!done.has(s.key));
  if(open)return {text:open.x,source:'month',minutes:null,milestone_id:open.key,milestone:o.month.objective,done:steps.filter(s=>done.has(s.key)).length,total:steps.length};
 }
 return {text:'',source:'none',minutes:null,milestone_id:null,milestone:null,done:0,total:0};
}
/** Plain-language state of a goal's plan, without workflow jargon. */
export function planLabel(g:Goal):'Plan ready to review'|'Planned'|'Ongoing practice'|'Paused'|'No plan yet'|'Monthly plan'{
 if(g.draft_plan)return 'Plan ready to review';
 if(['paused','archived'].includes(g.plan_state??''))return 'Paused';
 if(['approved','in_progress'].includes(g.plan_state??''))return 'Planned';
 if(g.type==='practice')return 'Ongoing practice';
 if(g.months.length)return 'Monthly plan';
 return 'No plan yet';
}

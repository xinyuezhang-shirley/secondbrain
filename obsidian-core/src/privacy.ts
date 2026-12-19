import {nextPiece,planLabel} from './goals/goals';
import type { Context, Settings, State } from './types';
export function normalizePath(path:string):string|null {
 const p=path.replace(/\\/g,'/').normalize('NFC');
 if(p.startsWith('/') || /^[a-z]:/i.test(p) || p.split('/').some(x=>x==='..'||x==='.'||x.startsWith('.')))return null;
 return p.toLowerCase();
}
export function permitted(path:string,settings:Settings,purpose:'external'|'snapshot'='external'):boolean {
 const p=normalizePath(path);if(!p)return false;
 if(p.startsWith('personal system/') || p.startsWith('templates/'))return false;
 if(settings.excluded_folders.some(f=>p.startsWith(f.replace(/\\/g,'/').toLowerCase().replace(/\/?$/,'/'))))return false;
 const sensitive=p.includes('becoming');
 const denied=settings.excluded_notes.some(n=>normalizePath(n)===p);
 if(sensitive||denied)return purpose==='external'&&settings.external_note_opt_ins.some(n=>normalizePath(n)===p);
 return true;
}
export function evidencePermitted(ref:string,settings:Settings):boolean {
 if(/^(user:|event:|[0-7][0-9A-HJKMNP-TV-Z]{25}$)/.test(ref))return true;
 return permitted(ref,settings,'snapshot');
}
export function excerpts(notes:{path:string;text:string}[],settings:Settings):{path:string;excerpt:string}[] {
 if(settings.paused)return [];
 return notes.filter(n=>permitted(n.path,settings)).map(n=>({path:n.path,excerpt:n.text.slice(0,2400)}));
}
export function contextFor(state:State,at:string,generation:number):Context {
 const evidence=(refs:string[])=>refs.every(r=>evidencePermitted(r,state.settings));
 const goals=state.goals.filter(g=>!g.sensitive&&g.status==='active'&&evidence(g.source_notes)).map(g=>({...g,draft_plan:null,plans:g.plans?.filter(p=>p.id===g.active_plan_id&&!!p.approved_at&&evidence(p.source_notes)),learning:[],next_piece:{...nextPiece(g,new Date(at)),label:planLabel(g)}}));
 const allowedGoals=new Set(goals.map(g=>g.id));
 const interests=state.memory.filter(m=>!m.sensitive&&m.privacy_scope!=='private'&&(!(m.applications?.length)||['obsidian-deskpet','restie-deskpet','muse'].every(app=>m.applications!.includes(app)))&&(m.review_state??(m.source==='inferred'?'pending':'confirmed'))==='confirmed'&&['active','temporary'].includes(m.status)&&evidence(m.evidence));
 const allowedMemory=new Set(interests.map(m=>m.id));
 const references=(gs:string[],ms:string[]=[])=>gs.every(id=>allowedGoals.has(id))&&ms.every(id=>allowedMemory.has(id));
 const date=new Date(at);
 return {schema_version:1,generated_at:at,generation,paused:state.settings.paused,goals,current_objectives:goals.filter(g=>g.year===date.getFullYear()).flatMap(g=>g.months.filter(m=>m.month===date.getMonth()+1).map(month=>({goal_id:g.id,month}))),hobbies:state.hobbies.filter(h=>!h.sensitive&&h.status!=='retired'),interests,pinned:state.recommendations.filter(r=>r.pinned&&evidence(r.evidence)&&references(r.related_goals,r.related_interests)&&!['hidden','finished','not_interested'].includes(r.status)),what_next:state.settings.paused?[]:state.activities.filter(a=>['suggested','accepted','started'].includes(a.status)&&(a.lane!=='goal'||!!a.plan_id)&&(!a.plan_id||goals.some(g=>g.active_plan_id===a.plan_id&&['approved','in_progress'].includes(g.plan_state??'')&&!(g.completed_milestones??[]).includes(a.milestone_id??'')))&&(!a.recommendation_id||state.recommendations.some(r=>r.id===a.recommendation_id&&!['hidden','not_interested'].includes(r.status)&&r.feedback!=='less_like_this'&&evidence(r.evidence)&&references(r.related_goals,r.related_interests)))&&!a.sensitive&&evidence(a.evidence)&&references(a.related_goals,a.related_interests)&&(!a.target||/^https:\/\//.test(a.target)||goals.some(g=>g.note===a.target)||permitted(a.target,state.settings,'snapshot'))).sort((a,b)=>Number(['accepted','started'].includes(b.status))-Number(['accepted','started'].includes(a.status))||b.created.localeCompare(a.created)).slice(0,5),accomplishments:state.accomplishments.filter(a=>!a.sensitive&&evidence(a.evidence)).slice(-12)};
}
export function shouldSuggest(explicit:boolean,settings:Settings):boolean {return explicit&&!settings.paused;}

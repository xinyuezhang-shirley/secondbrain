import {contextFor} from './privacy';
import {latestPlan} from './planning';
import { milestoneKey } from './goals/goals';
import type { State } from './types';
const safe=(s:string)=>s.replace(/[\r\n]/g,' ').replace(/</g,'&lt;');
export function renderFiles(state:State):Record<string,string>{
 const files:Record<string,string>={};
 files['Memory/About Me.md']='---\ntype: profile\nschema_version: 1\n---\n# About Me\n\nRendered from memory.json. Edit through Second Brain so changes survive rendering.\n\n'+state.memory.filter(m=>m.status!=='retired').map(m=>`- ${safe(m.statement)} — ${m.source}; ${m.profile}; ${m.status}${m.sensitive?' (sensitive)':''}`).join('\n')+'\n';
 for(const g of state.goals){
  const local=g.note.replace(/^Personal System\//,'');
  if(!/^Goals\/[^/]+\.md$/.test(local)||local==='Goals/Accomplishments.md')throw Error('Unsafe goal note path');
  files[local]=`---\ntype: plan\nschema_version: 1\ngoal_id: ${g.id}\nstatus: ${g.status}\nsensitive: ${g.sensitive}\n---\n# ${safe(g.title)}\n\nRendered from goals.json. Edit through Second Brain; this note is a readable projection.\n\n${g.next_step?`## Next step\n\n${safe(g.next_step)}\n\n`:''}${g.progress?`## Progress\n\n${safe(g.progress)}\n\n`:''}`+g.months.map(m=>`## ${new Date(2027,m.month-1,1).toLocaleString('en-US',{month:'long'})} — ${safe(m.objective)}\n\nResources to explore: ${m.resources.map(safe).join('; ')}.\n\n${m.exercises.map(x=>'- ['+((g.completed_milestones??[]).includes(milestoneKey(m.month,x))?'x':' ')+'] '+safe(x)).join('\n')}\n\nDeliverable or reflection: ${safe(m.deliverable)}\n\n### What I learned\n\n${safe(m.what_i_learned)}\n`).join('\n');
  const plan=latestPlan(g);if(plan)files[local]+='\n## Approved roadmap\n\n'+plan.milestones.filter(m=>m.status==='approved').map(m=>'### '+safe(m.title)+'\n\n'+safe(m.success_criteria)+'\n\n'+m.activities.map(a=>'- '+safe(a.instruction)+' ('+a.minutes+' min)').join('\n')).join('\n\n');
  if(g.learning?.length)files[local]+='\n## Learning record\n\n'+g.learning.map(e=>'### '+e.at.slice(0,10)+' — '+e.kind+'\n\n'+safe(e.reflection)+'\n\nEvidence: '+safe(e.evidence)+'\n\nQuestions: '+safe(e.questions)+'\n').join('\n');
 }
 files['Goals/Accomplishments.md']='---\ntype: log\nschema_version: 1\n---\n# Accomplishments\n\n'+(state.accomplishments.length?state.accomplishments.map(a=>`- ${a.created.slice(0,10)} — ${safe(a.title)} ^${a.id}`).join('\n'):'No accomplishments recorded yet. Rest is a valid choice.')+'\n';
 const c=contextFor(state,new Date().toISOString(),0);
 files['Context/Muse Briefing.md']=museBriefing(c);
 return files;
}

/** The context pack the person pastes into Muse. Confirmed, non-sensitive records only; no notes, diary or guesses. */
export function museBriefing(c:ReturnType<typeof contextFor>):string{
 const day=c.generated_at.slice(0,10),lines:string[]=[];
 const sec=(title:string,rows:string[],empty:string)=>{lines.push('','## '+title,'');lines.push(...(rows.length?rows:['- '+empty]));};
 lines.push('---','schema_version: 1','type: briefing','generated: '+day,'---','# Muse briefing','',`Context from Second Brain, ${day}. Paste everything below the line into Muse when you start a new conversation or once a week. It only contains what Shirley confirmed; diary, dreams and private goals are never included.`,'','---');
 const interests=c.interests.filter(m=>m.source==='explicit'&&m.status!=='retired');
 sec('What I enjoy',interests.filter(m=>m.profile==='enjoyment'&&!['dislike','constraint'].includes(m.kind)).map(m=>'- '+safe(m.statement)+(m.status==='paused'?' (paused for now)':m.status==='temporary'?' (for now)':'')),'Nothing confirmed yet.');
 sec('What I keep up with on purpose',interests.filter(m=>m.profile==='awareness').map(m=>'- '+safe(m.statement)),'Nothing yet.');
 const limits=interests.filter(m=>['dislike','constraint'].includes(m.kind));if(limits.length)sec('Please avoid or keep in mind',limits.map(m=>'- '+safe(m.statement)),'');
 const goals=c.goals.filter(g=>g.status==='active');
 sec('Goals and the next small piece',goals.map(g=>{const p=g.next_piece;return '- **'+safe(g.title)+'**'+(p&&p.source!=='none'?': next, '+safe(p.text)+(p.minutes?` (${p.minutes} min)`:''):g.type==='practice'?': an ongoing practice, no finish line':': no next step chosen yet');}),'No active goals.');
 const month=goals.flatMap(g=>{const m=g.months.find(m=>m.month===Number(day.slice(5,7))&&(g.year===null||g.year===Number(day.slice(0,4))));return m?['- '+safe(g.title)+': '+safe(m.objective)]:[];});
 if(month.length)sec('This month',month,'');
 sec('Hobbies',c.hobbies.map(h=>'- '+safe(h.title)+': '+h.status.replace(/_/g,' ')),'None listed.');
 sec('On my shelf',c.pinned.slice(0,10).map(r=>'- '+safe(r.title)+(r.creator?' by '+safe(r.creator):'')+' ('+r.category.replace(/_/g,' ')+')'),'Nothing pinned.');
 sec('Recently done',c.accomplishments.slice(-5).map(a=>'- '+safe(a.title)),'Nothing recorded yet.');
 lines.push('','Rest and recreation are valid choices. Do not invent facts, plans, deadlines or progress.','');
 return lines.join('\n');
}

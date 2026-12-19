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
 files['Context/Muse Briefing.md']='---\nschema_version: 1\ntype: briefing\n---\n# Muse briefing\n\nPrepared from permission-filtered Second Brain records. Share manually; no Meta connection is configured. Treat this as context, not proof of mastery.\n\n## Approved journeys\n\n'+c.goals.filter(g=>latestPlan(g)).map(g=>'- '+safe(g.title)+': '+safe(latestPlan(g)!.milestones.find(m=>m.status==='approved'&&!(g.completed_milestones??[]).includes(m.id))?.title??'No pending approved milestone')).join('\n')+'\n\n## Learning opportunities\n\n'+c.what_next.filter(a=>['goal','learn'].includes(a.mode)).map(a=>'- '+safe(a.title)+' ('+a.minutes+' min)'+(a.target?' — '+safe(a.target):'')).join('\n')+'\n\n## Recent accomplishments\n\n'+c.accomplishments.slice(-5).map(a=>'- '+safe(a.title)).join('\n')+'\n\nRest and recreation remain valid choices. Do not invent facts, plans or deadlines.\n';
 return files;
}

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
 }
 files['Goals/Accomplishments.md']='---\ntype: log\nschema_version: 1\n---\n# Accomplishments\n\n'+(state.accomplishments.length?state.accomplishments.map(a=>`- ${a.created.slice(0,10)} — ${safe(a.title)} ^${a.id}`).join('\n'):'No accomplishments recorded yet. Rest is a valid choice.')+'\n';
 return files;
}

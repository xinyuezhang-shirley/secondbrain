import {workspace} from './goal-workspace';
import {latestPlan} from '../planning';
import type {Activity,Goal,Hobby,Memory,State} from '../types';
import {el,btn,longDate,shortDate} from './dom';
import {kindLabel,memoryOps,memoryConflicts,type Change} from '../memory/memory';
import {goalOps,goalTypeLabel,hobbyStatusLabel,currentObjective,notRevisited,monthlyReview,annualReview,MONTH_NAMES,nextPiece,planLabel,type Review} from '../goals/goals';
import {modeLabel,type Minutes,type NextMode} from '../next/next';
import type {MenuItem} from './ui';

export type Field={key:string;label:string;type:'text'|'textarea'|'select';value?:string;options?:[string,string][]};
/** What the three later views need from the host. The browser harness provides a fake. */
export type ViewPort={
 findPlanResources?:(id:string)=>Promise<void>;
 firstSteps?:()=>import('../goals/first-steps').FirstStep[];suggestFirstSteps?:()=>Promise<unknown>;acceptFirstStep?:(id:string,step?:string)=>Promise<void>;skipFirstStep?:(id:string)=>void;
 proposePlan?:(id:string,manual?:boolean)=>Promise<void>;savePlan?:(id:string,plan:import('../planning').GoalPlan)=>Promise<void>;approvePlan?:(id:string)=>Promise<void>;
 state:()=>State;readOnly:()=>boolean;working:()=>boolean;
 commit:(changes:Change[])=>Promise<unknown>;
 prompt:(title:string,fields:Field[],submit:string)=>Promise<Record<string,string>|null>;
 confirm:(text:string,yes:string)=>Promise<boolean>;
 menu:(event:MouseEvent,items:MenuItem[])=>void;notice:(text:string)=>void;
 openNote:(path:string)=>void;openTarget:(target:string)=>void;settings:()=>void;
 learn:(deep?:boolean)=>Promise<{read:number;learned:number;remaining:number}>;statistics:()=>[string,number][]|null;
 annualPlans:(year:number)=>{path:string;title:string}[];
 suggest:(minutes:Minutes,mode:NextMode,energy:Activity['energy'])=>Promise<unknown>;suggestions:()=>Activity[];nextStatus:()=>string;
 record:(id:string,outcome:'accepted'|'started'|'deferred'|'dismissed'|'completed',feedback?:string,evidence?:string)=>Promise<void>;addToToday:(id:string)=>Promise<void>;
};
type Ctx={port:ViewPort;action:(fn:()=>Promise<unknown>)=>Promise<void>;render:()=>void};
const cap=(s:string)=>s?s[0].toUpperCase()+s.slice(1).replaceAll('_',' '):s;
function group(title:string,count:string|null,body:HTMLElement[]){const sec=el('section','shelf-group'),h=el('div','group-heading');h.append(el('h2','',title));if(count!==null)h.append(el('span','meta',count));sec.append(h,...body);return sec;}

// ---------- IV. Memory ----------
export function memoryView(ctx:Ctx,filter:{retired:boolean;query?:string}):HTMLElement{
 const {port}=ctx,s=port.state(),ro=port.readOnly(),wrap=el('div','sb-memory');
 const tools=el('div','sb-toolbar');
 const teach=btn('Teach a preference','label',()=>ctx.action(async()=>{
  const v=await port.prompt('Teach a preference',[{key:'statement',label:'One precise statement per line, in your words',type:'textarea'},{key:'kind',label:'Kind',type:'select',options:[['interest','Interest'],['preference','Preference'],['dislike','Dislike'],['constraint','Constraint']]},{key:'profile',label:'Profile',type:'select',options:[['enjoyment','Enjoyment: what you naturally like'],['awareness','Awareness: what you choose to stay informed about']]},{key:'domain',label:'Subject (one word)',type:'text',value:'general'}],'Remember');
  if(v?.statement?.trim())await port.commit(v.statement.split('\n').map(t=>t.trim()).filter(Boolean).map(t=>memoryOps.teach(t,v.domain,v.profile as Memory['profile'],v.kind as 'interest')));
 }));teach.disabled=ro;
 const learned=(r:{read:number;learned:number;remaining:number})=>port.notice(r.read||r.learned?`Read ${r.read} note${r.read===1?'':'s'}; ${r.learned} new guess${r.learned===1?'':'es'} to review.${r.remaining?` ${r.remaining} more can be read next time.`:''}`:'Nothing new since the last pass.');
 const learn=btn(port.working()?'Reading':'Get to know me better','label',()=>ctx.action(async()=>learned(await port.learn(true))));
 learn.disabled=ro||s.settings.paused||port.working();
 const quick=btn('Learn from recent notes','text',()=>ctx.action(async()=>learned(await port.learn(false))));quick.disabled=learn.disabled;
 const search=el('input','sb-memory-search');search.type='search';search.placeholder='Search memories';search.value=filter.query??'';search.onchange=()=>{filter.query=search.value;ctx.render();};tools.append(learn,teach,quick,search);wrap.append(tools);
 wrap.append(el('p','sb-intro','“Get to know me better” reads up to 60 changed notes you allow (Plans, School & Career, Miscellaneous and any Becoming notes you opt in; never Diary, Inner Life, Records, Archive, copilot or your fiction) and the properties of your book and film notes. Everything it finds waits here as a guess until you confirm it.'));
 const live=s.memory.filter(m=>m.status!=='retired'&&(!filter.query||[m.statement,m.domain,m.source].join(' ').toLowerCase().includes(filter.query.toLowerCase())));
 const conflicts=memoryConflicts(live);if(conflicts.length){const list=el('div');for(const [a,b] of conflicts)list.append(el('p','',`Possible conflict: “${a.statement}” / “${b.statement}”. Review their sources and edit or retire the outdated statement below.`));wrap.append(group('Conflicts to resolve',null,[list]));}
 if(!live.length)wrap.append(el('p','sb-empty','Nothing remembered yet.'));
 if(!filter.query&&live.length)wrap.append(portraitView(live));
 const guesses=live.filter(m=>m.source==='inferred'&&m.review_state!=='deferred');
 const deferred=live.filter(m=>m.review_state==='deferred');if(deferred.length)wrap.append(group('Deferred review',null,[grid(ctx,deferred)]));
 if(guesses.length)wrap.append(group('Guesses to review',String(guesses.length).padStart(2,'0'),[grid(ctx,guesses)]));
 const records=el('details','sb-fold');records.open=!!filter.query;const rs=el('summary');rs.append(el('span','','Every record, with sources and edits'),el('span','meta',String(live.filter(m=>m.source!=='inferred').length)));records.append(rs);
 for(const kind of Object.keys(kindLabel) as Memory['kind'][]){
  const items=live.filter(m=>m.kind===kind&&m.source!=='inferred');if(!items.length)continue;
  records.append(group(kindLabel[kind],String(items.length).padStart(2,'0'),[grid(ctx,items)]));
 }
 wrap.append(records);
 const retired=s.memory.filter(m=>m.status==='retired');
 if(retired.length){const t=btn(filter.retired?'Hide past records':`Show ${retired.length} past record${retired.length===1?'':'s'}`,'text',()=>{filter.retired=!filter.retired;ctx.render();});wrap.append(t);if(filter.retired)wrap.append(group('No longer current',null,[grid(ctx,retired)]));}
 const privacy=el('div','sb-privacy');
 privacy.append(el('p','','Never sent to an AI provider: '+[...s.settings.excluded_folders,...s.settings.excluded_notes.map(n=>n.replace(/\.md$/,''))].join(', ')+'.'));
 const stats=port.statistics();if(stats)privacy.append(el('p','meta','On this Mac only: '+stats.slice(0,8).map(([f,n])=>`${f} ${n}`).join(', ')));
 privacy.append(btn('Privacy settings','text',()=>port.settings()));
 wrap.append(group('Kept on this Mac',null,[privacy]));
 return wrap;
}
const LIFE_AREAS:[string,RegExp][]=[
 ['Reading and stories',/literature|\bbooks?\b|reading|fiction|film|movie|stories|novels?\b/],
 ['Making things',/writ|draw|\bart\b|creative|craft|music|design|character|fanfic|poe/],
 ['Mind and self',/psych|self|reflect|identity|memory|relation|value|journal|becoming/],
 ['Body and movement',/exercis|danc|sport|fitness|movement|walk|training/],
 ['Work, money and tech',/financ|money|invest|business|career|software|tech|ai|code|work|market/],
 ['The wider world',/geograph|histor|cultur|travel|politic|scien|knowledge|language|world/],
 ['Small skills and play',/skill|typing|flag|cube|shorthand|left-hand|game|puzzle/]];
const areaFor=(m:Memory)=>(LIFE_AREAS.find(([,re])=>re.test(m.domain.toLowerCase()))??LIFE_AREAS.find(([,re])=>re.test(m.statement.toLowerCase())))?.[0]??'Everything else';
/** A readable portrait: what is confirmed, plus how many guesses wait, grouped by life area. */
function portraitView(live:Memory[]){
 const box=el('div','sb-portrait');
 for(const area of [...LIFE_AREAS.map(a=>a[0]),'Everything else']){
  const ms=live.filter(m=>areaFor(m)===area&&m.kind!=='accomplishment');if(!ms.length)continue;
  const sure=ms.filter(m=>m.source!=='inferred'),guess=ms.filter(m=>m.source==='inferred');
  const card=el('section','paper sb-portrait-area');card.append(el('h3','',area));
  if(sure.length){const ul=el('ul','sb-plain');for(const m of sure.slice(0,8))ul.append(el('li',m.status==='paused'||m.status==='temporary'?'sb-muted':'',m.statement+(m.profile==='awareness'?' (keeping up)':'')));card.append(ul);}
  else card.append(el('p','sb-empty','Nothing confirmed yet.'));
  if(guess.length)card.append(el('p','meta',`${guess.length} guess${guess.length===1?'':'es'} to review below`));
  box.append(card);
 }
 return group('What I know about you',null,[box]);
}
function grid(ctx:Ctx,items:Memory[]){const g=el('div','memory-grid');items.forEach((m,i)=>g.append(memoryCard(ctx,m,i)));return g;}
function memoryCard(ctx:Ctx,m:Memory,i:number){
 const {port}=ctx,ro=port.readOnly(),card=el('article',`paper memory-card ${['','blue-paper','pink'][i%3]}`.trim());card.dataset.focusId=m.id;
 const source=m.source==='explicit'?'CONFIRMED':m.source==='inferred'?'GUESS':m.source==='feedback'?'FROM FEEDBACK':'IMPORTED';
 card.append(el('span','meta',`${source} / ${m.profile.toUpperCase()}`),el('h2','',cap(m.domain)),el('p','',m.statement));
 const evidence=el('div','source-line');
 const notes=m.evidence.filter(e=>/\.md$/.test(e)),other=m.evidence.length-notes.length;
 evidence.append(document.createTextNode(m.source==='inferred'?`Confidence ${Math.round(m.confidence*100)}%. `:m.last_confirmed?`Confirmed ${longDate(m.last_confirmed)}. `:''));
 for(const n of notes.slice(0,3)){const a=btn(n.split('/').pop()!.replace(/\.md$/,''),'text',()=>port.openNote(n),'sb-evidence');evidence.append(a);}
 if(other&&!notes.length)evidence.append(document.createTextNode(m.evidence.includes('user:build-prompt')?'From what you said.':`${other} event${other===1?'':'s'}.`));
 card.append(evidence);
 if(m.status!=='active')card.append(el('span','status-label',m.status.toUpperCase()));
 const bottom=el('div','card-bottom');
 if(m.source==='inferred'){bottom.append(btn('Confirm','label',()=>ctx.action(()=>port.commit([memoryOps.confirm(m)]))),btn('Edit & confirm','text',()=>ctx.action(async()=>{const v=await port.prompt('Edit and confirm',[{key:'statement',label:'What is true?',type:'textarea',value:m.statement}],'Confirm');if(v?.statement.trim())await port.commit([memoryOps.confirm({...m,statement:v.statement.trim()})]);})),btn('Reject','text',()=>ctx.action(()=>port.commit([memoryOps.review(m,'rejected')]))),btn('Defer','text',()=>ctx.action(()=>port.commit([memoryOps.review(m,'deferred')]))));}
 const edit=btn('Edit','label',()=>ctx.action(async()=>{const v=await port.prompt('Edit memory',[{key:'statement',label:'Statement',type:'textarea',value:m.statement}],'Save');if(v?.statement?.trim()&&v.statement!==m.statement)await port.commit([memoryOps.edit(m,v.statement)]);}));edit.disabled=ro;
 const more=btn('More','text',e=>port.menu(e,[
  ...(m.source!=='explicit'?[{title:'Confirm this is true',disabled:ro,action:()=>ctx.action(()=>port.commit([memoryOps.confirm(m)]))}]:[]),
  {title:'Split into precise statements',disabled:ro,action:()=>ctx.action(async()=>{const v=await port.prompt('Review atomic statements',[{key:'statements',label:'One precise statement per line. Confirm only what is true.',type:'textarea',value:m.statement}],'Confirm statements');const parts=v?.statements.split('\n').map(x=>x.trim()).filter(Boolean);if(parts&&parts.length>1)await port.commit([...parts.map(statement=>{const id='mem-'+crypto.randomUUID(),at=new Date().toISOString();return {type:'memory.updated',ref:id,data:{record:{...m,id,statement,created:at,updated:at,source:'explicit',confidence:1,status:'active',review_state:'confirmed',last_confirmed:at.slice(0,10)},confirmed:true}};}),memoryOps.status(m,'retired')]);})},
  {title:'Make private',disabled:ro||m.sensitive,action:()=>ctx.action(()=>port.commit([memoryOps.private(m)]))},
  {title:'Scope & dates',disabled:ro,action:()=>ctx.action(async()=>{const v=await port.prompt('Memory scope',[{key:'temporal',label:'When is this true? (e.g. this month, ongoing)',type:'text',value:m.temporal_scope??''},{key:'contexts',label:'Recommendation contexts, comma separated',type:'text',value:(m.recommendation_contexts??[]).join(', ')},{key:'applications',label:'Applicable apps, comma separated (blank = shared)',type:'text',value:(m.applications??[]).join(', ')}],'Save');if(v)await port.commit([{type:'memory.updated',ref:m.id,data:{record:{...m,temporal_scope:v.temporal,recommendation_contexts:v.contexts.split(',').map(x=>x.trim()).filter(Boolean),applications:v.applications.split(',').map(x=>x.trim()).filter(Boolean)},confirmed:m.source==='explicit'}}]);})},
  {title:'Mark temporary',disabled:ro||m.status==='temporary',action:()=>ctx.action(()=>port.commit([memoryOps.status(m,'temporary')]))},
  {title:'Pause',disabled:ro||m.status==='paused',action:()=>ctx.action(()=>port.commit([memoryOps.status(m,'paused')]))},
  {title:'Make current',disabled:ro||m.status==='active',action:()=>ctx.action(()=>port.commit([memoryOps.status(m,'active')]))},
  {title:m.profile==='enjoyment'?'Move to awareness':'Move to enjoyment',disabled:ro,action:()=>ctx.action(()=>port.commit([memoryOps.profile(m,m.profile==='enjoyment'?'awareness':'enjoyment')]))},
  'separator',
  {title:'Delete',disabled:ro,action:()=>ctx.action(async()=>{if(await port.confirm(`Delete “${m.statement}”? It will be removed from every output and not relearned.`,'Delete'))await port.commit([memoryOps.remove(m)]);})},
 ]));
 bottom.append(edit,more);card.append(bottom);return card;
}

// ---------- III. Goals ----------
export type GoalsTab='now'|'month'|'year';
export function goalsView(ctx:Ctx,nav:{tab:GoalsTab;year:number;month:number;goalId?:string;attempted?:string[]}):HTMLElement{
 const {port}=ctx,s=port.state(),wrap=el('div','sb-goals');
 if(nav.goalId){const g=s.goals.find(g=>g.id===nav.goalId);if(g)return workspace(ctx,g,()=>{delete nav.goalId;ctx.render();});delete nav.goalId;}
 const openGoal=(g:Goal)=>{nav.goalId=g.id;ctx.render();};
 const tabs=el('nav','category-tabs sb-subtabs');tabs.setAttribute('role','tablist');
 for(const [id,label] of [['now','Now'],['month','Monthly review'],['year','Year in review']] as [GoalsTab,string][]){const b=el('button','category-tab',label);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(nav.tab===id));b.onclick=()=>{nav.tab=id;ctx.render();};tabs.append(b);}
 wrap.append(tabs);
 if(nav.tab==='month'||nav.tab==='year'){
  const step=el('div','sb-toolbar');
  const label=nav.tab==='month'?`${MONTH_NAMES[nav.month-1]} ${nav.year}`:String(nav.year);
  step.append(btn('Earlier','text',()=>{if(nav.tab==='year')nav.year--;else if(--nav.month<1){nav.month=12;nav.year--;}ctx.render();}),el('span','sb-period',label),btn('Later','text',()=>{if(nav.tab==='year')nav.year++;else if(++nav.month>12){nav.month=1;nav.year++;}ctx.render();}));
  wrap.append(step,reviewView(nav.tab==='month'?monthlyReview(s,nav.year,nav.month):annualReview(s,nav.year)));
  if(nav.tab==='year'){const plans=port.annualPlans(nav.year);if(plans.length){const list=el('ul','sb-plain');for(const p of plans){const li=el('li');li.append(btn(p.title,'text',()=>port.openNote(p.path)));list.append(li);}wrap.append(group('What you planned',null,[list]));}}
  return wrap;
 }
 wrap.append(goalsNow(ctx,openGoal));return wrap;
}
function reviewView(r:Review){
 const cols=el('div','sb-review');
 for(const [title,items,empty] of [['What you said',r.said,'No plans or statements recorded for this period.'],['What you did',r.did,'Nothing recorded. Rest is a valid choice.'],['What changed',r.changed,'Nothing changed.']] as [string,string[],string][]){
  const col=el('section','paper sb-review-col');col.append(el('h2','',title));
  if(items.length){const ul=el('ul','sb-plain');items.forEach(t=>ul.append(el('li','',t)));col.append(ul);}else col.append(el('p','sb-empty',empty));
  cols.append(col);
 }
 return cols;
}
const AREAS:[string,Goal['type'][]][]=[['Creative work',['creative_project']],['Learning and exploring',['learning','exploration','experience']],['Life and career',['outcome','life_admin']],['Everyday practices',['practice']]];
const areaOf=(g:Goal)=>AREAS.find(([,t])=>t.includes(g.type))?.[0]??'Other';
function goalsNow(ctx:Ctx,openGoal:(g:Goal)=>void){
 const {port}=ctx,s=port.state(),ro=port.readOnly(),now=new Date(),wrap=el('div','sb-goals-now');
 const tools=el('div','sb-toolbar');
 const add=btn('Add a goal','label',()=>ctx.action(async()=>{const v=await port.prompt('Add a goal',[{key:'title',label:'Title',type:'text'},{key:'type',label:'Type',type:'select',options:Object.entries(goalTypeLabel).map(([k,l])=>[k,l.replace(/s$/,'')])}],'Add');if(v?.title?.trim())await port.commit([goalOps.create(v.title,v.type as Goal['type'])]);}));add.disabled=ro;
 tools.append(add);wrap.append(tools);
 const active=s.goals.filter(g=>g.status==='active'&&!['paused','archived'].includes(g.plan_state??'')).sort((a,b)=>(b.priority??3)-(a.priority??3));
 const piece=new Map(active.map(g=>[g.id,nextPiece(g,now)]));
 const logProgress=(g:Goal)=>ctx.action(async()=>{const v=await port.prompt(`Progress on ${g.title}`,[{key:'progress',label:'What happened? A sentence is enough.',type:'textarea',value:''}],'Save');if(v?.progress?.trim())await port.commit([goalOps.progress(g,v.progress.trim(),false)]);});
 // This week: at most three goals that have a real next piece. Approved plans and this month's objective first.
 const rank=(g:Goal)=>{const p=piece.get(g.id)!,o=currentObjective(g,now);return (p.source==='plan'?6:0)+(o&&!o.upcoming?5:0)+(p.source==='step'?3:0)+(g.priority??3);};
 const focus=active.filter(g=>!g.sensitive&&piece.get(g.id)!.source!=='none').sort((a,b)=>rank(b)-rank(a)).slice(0,3);
 const review=active.filter(g=>g.draft_plan);
 if(review.length){const p=el('p','sb-notice');p.append(document.createTextNode(`${review.length===1?'A plan is':`${review.length} plans are`} ready for you to look over: `));review.forEach((g,i)=>{if(i)p.append(document.createTextNode(', '));p.append(btn(g.title,'text',()=>openGoal(g)));});wrap.append(p);}
 if(focus.length){
  const grid=el('div','sb-focus-grid');
  for(const g of focus){
   const p=piece.get(g.id)!,o=currentObjective(g,now),card=el('article','paper sb-focus');
   const meta=[areaOf(g),o?o.label:'',p.total?`${p.done} of ${p.total} done`:''].filter(Boolean).join(' / ');
   const title=el('button','sb-focus-title');title.type='button';title.append(el('h2','',g.title));title.onclick=()=>openGoal(g);
   card.append(el('span','meta',meta),title);
   if(p.milestone&&p.source!=='step')card.append(el('p','sb-focus-stage',p.milestone));
   card.append(el('p','sb-piece-label','Next small piece'),el('p','sb-piece',p.text+(p.minutes?` (${p.minutes} min)`:'')));
   if(p.total){const bar=el('span','sb-bar');const fill=el('span');fill.style.width=`${Math.round(p.done/p.total*100)}%`;bar.append(fill);bar.setAttribute('aria-hidden','true');card.append(bar);}
   const row=el('div','card-bottom'),open=btn('Open','label',()=>openGoal(g)),log=btn('Log progress','text',()=>logProgress(g));log.disabled=ro;row.append(open,log);card.append(row);grid.append(card);
  }
  wrap.append(group('This week',null,[grid]));
 }
 // Goals with nothing concrete next: one explicit call proposes a first step for each. Nothing is saved until accepted.
 const missing=active.filter(g=>!g.sensitive&&piece.get(g.id)!.source==='none');
 const proposals=(port.firstSteps?.()??[]).filter(p=>missing.some(g=>g.id===p.goal_id));
 if(port.suggestFirstSteps&&(missing.length||proposals.length)){
  const body:HTMLElement[]=[];
  const intro=el('p','sb-intro',proposals.length?'Keep the ones that feel right. Nothing changes until you do.':`${missing.length} ${missing.length===1?'goal has':'goals have'} no next step yet. Ask for one small, concrete first step each; you choose which to keep.`);body.push(intro);
  if(proposals.length){
   const ul=el('ul','sb-steps');
   for(const p of proposals){
    const g=missing.find(g=>g.id===p.goal_id)!,li=el('li','sb-step');
    li.append(el('span','meta',areaOf(g)),el('p','sb-journey-title',p.goal),el('p','sb-piece',p.step+(p.minutes?` (${p.minutes} min)`:'')));
    if(p.why)li.append(el('p','why',p.why));
    const row=el('div','card-bottom');
    const use=btn('Use this step','label',()=>ctx.action(()=>port.acceptFirstStep!(g.id)));use.disabled=ro;
    const edit=btn('Edit first','text',()=>ctx.action(async()=>{const v=await port.prompt(p.goal,[{key:'step',label:'Next step',type:'textarea',value:p.step}],'Save');if(v?.step?.trim())await port.acceptFirstStep!(g.id,v.step.trim());}));edit.disabled=ro;
    row.append(use,edit,btn('Skip','text',()=>{port.skipFirstStep!(g.id);ctx.render();}));li.append(row);ul.append(li);
   }
   body.push(ul);
  }
  const ask=btn(port.working()?'Thinking of first steps…':proposals.length?'Suggest again':'Suggest first steps','label',()=>ctx.action(async()=>{await port.suggestFirstSteps!();}));ask.disabled=ro||port.working();
  const tb=el('div','sb-toolbar');tb.append(ask);body.push(tb);
  wrap.append(group('Ready for a first step',String(missing.length).padStart(2,'0'),body));
 }
 // Every other goal: one readable line each, grouped by area.
 const rest=active.filter(g=>!focus.includes(g));
 for(const [label,types] of AREAS){
  const gs=rest.filter(g=>types.includes(g.type));if(!gs.length)continue;
  const ul=el('ul','sb-journeys');
  for(const g of gs){
   const p=piece.get(g.id)!,li=el('li'),b=el('button','sb-journey');b.type='button';b.onclick=()=>openGoal(g);
   b.append(el('span','sb-journey-title',g.title),el('span','sb-journey-next',p.source==='none'?(g.type==='practice'?'Keep a rhythm that fits your week.':'No next step yet'):p.text),el('span','meta',planLabel(g)));
   li.append(b);ul.append(li);
  }
  wrap.append(group(label,String(gs.length).padStart(2,'0'),[ul]));
 }
 const hobbies=s.hobbies.filter(h=>!h.sensitive),hob=el('ul','sb-plain sb-hobbies');
 for(const h of hobbies){
  const li=el('li'),sel=el('select','sb-filter');sel.setAttribute('aria-label',h.title+' status');sel.disabled=ro;
  for(const [k,l] of Object.entries(hobbyStatusLabel)){const o=el('option','',l);o.value=k;o.selected=k===h.status;sel.append(o);}
  sel.onchange=()=>ctx.action(()=>port.commit([goalOps.hobby(h,sel.value as Hobby['status'])]));
  li.append(el('span','',h.title),sel);hob.append(li);
 }
 const hd=el('details','sb-fold'),hs=el('summary');hs.append(el('span','','Hobbies'),el('span','meta',hobbies.map(h=>h.title).slice(0,4).join(', ')+(hobbies.length>4?'…':'')));hd.append(hs,hob);wrap.append(hd);
 const quiet=notRevisited(s,now);
 if(quiet.length){const qd=el('details','sb-fold'),qs=el('summary');qs.append(el('span','','Resting for a while'),el('span','meta',String(quiet.length)));const ul=el('ul','sb-plain');for(const q of quiet.slice(0,12))ul.append(el('li','',`${q.title}, last touched ${shortDate(q.since)}`));qd.append(qs,ul);wrap.append(qd);}
 const acc=[...s.accomplishments].filter(a=>!a.sensitive).sort((a,b)=>b.created.localeCompare(a.created)).slice(0,8);
 const ul=el('ul','sb-plain');if(acc.length)acc.forEach(a=>ul.append(el('li','',`${shortDate(a.created)}  ${a.title}`)));else ul.append(el('li','sb-empty','Nothing recorded yet.'));
 const all=btn('All accomplishments','text',()=>port.openNote('Personal System/Goals/Accomplishments.md'));
 wrap.append(group('Recent accomplishments',null,[ul,all]));
 const paused=s.goals.filter(g=>g.status!=='active'||['paused','archived'].includes(g.plan_state??''));
 if(paused.length){const ul2=el('ul','sb-journeys');for(const g of paused){const li=el('li'),b=el('button','sb-journey');b.type='button';b.onclick=()=>openGoal(g);b.append(el('span','sb-journey-title',g.title),el('span','sb-journey-next',g.progress||''),el('span','meta',g.status==='active'?planLabel(g):g.status));li.append(b);ul2.append(li);}wrap.append(group('Paused, completed and retired',String(paused.length).padStart(2,'0'),[ul2]));}
 return wrap;
}
function journey(ctx:Ctx,g:Goal,now:Date){
 const {port}=ctx,ro=port.readOnly(),o=currentObjective(g,now),card=el('article','journey paper');
 card.append(el('span','meta',`LEARNING JOURNEY / ${g.year??now.getFullYear()}`),el('h2','',g.title));
 if(o){const cur=el('div','sb-current');cur.append(el('span','meta',o.label.toUpperCase()),el('p','sb-objective',o.month.objective));const ex=el('ul','sb-plain');o.month.exercises.forEach(x=>ex.append(el('li','',x)));cur.append(ex,el('p','source-line',`Resources: ${o.month.resources.join('; ')}. Deliverable: ${o.month.deliverable}`));card.append(cur);}
 const list=el('ol','sb-months');
 for(const m of g.months){
  const li=el('li',o?.month.month===m.month?'is-current':'');li.append(el('b','',MONTH_NAMES[m.month-1].slice(0,3).toUpperCase()),document.createTextNode(' '+m.objective));
  if(m.what_i_learned.trim())li.append(el('span','sb-learned',m.what_i_learned.trim()));
  const w=btn(m.what_i_learned.trim()?'Edit what I learned':'What I learned','text',()=>ctx.action(async()=>{const v=await port.prompt(`${MONTH_NAMES[m.month-1]}: what I learned`,[{key:'text',label:m.objective,type:'textarea',value:m.what_i_learned}],'Save');if(v)await port.commit([goalOps.learned(g,m.month,v.text.trim())]);}),'sb-learn');w.disabled=ro;li.append(w);
  list.append(li);
 }
 card.append(list);
 const open=btn('Open note','text',()=>port.openNote(g.note));card.append(open);
 return card;
}
function goalCard(ctx:Ctx,g:Goal,i:number){
 const {port}=ctx,ro=port.readOnly(),card=el('article',`paper sb-goal ${['','pink','blue-paper','ruled'][i%4]}`.trim());card.dataset.focusId=g.id;
 card.append(el('span','meta',(goalTypeLabel[g.type].replace(/s$/,'')+(g.sensitive?' / KEPT PRIVATE':'')).toUpperCase()),el('h2','',g.title));
 if(g.progress)card.append(el('p','',g.progress));
 if(g.status!=='active')card.append(el('span','status-label',g.status.toUpperCase()));
 const bottom=el('div','card-bottom');
 const log=btn('Log progress','label',()=>ctx.action(async()=>{const v=await port.prompt(`Progress on ${g.title}`,[{key:'progress',label:'Where things stand',type:'textarea',value:g.progress}],'Save');if(v?.progress?.trim())await port.commit([goalOps.progress(g,v.progress.trim(),false)]);}));log.disabled=ro||g.status!=='active';
 const set=(status:Goal['status'])=>()=>ctx.action(()=>port.commit([goalOps.update(g,{status})]));
 const more=btn('More','text',e=>port.menu(e,[
  {title:'Mark completed',disabled:ro||g.status==='completed'||g.type==='practice',action:()=>ctx.action(()=>port.commit([goalOps.progress(g,g.progress||'Completed',true)]))},
  {title:'Rename',disabled:ro,action:()=>ctx.action(async()=>{const v=await port.prompt('Rename goal',[{key:'title',label:'Title',type:'text',value:g.title}],'Save');if(v?.title?.trim()&&v.title!==g.title)await port.commit([goalOps.update(g,{title:v.title.trim()})]);})},
  g.status==='active'?{title:'Pause',disabled:ro,action:set('paused')}:{title:'Make active',disabled:ro,action:set('active')},
  {title:'Retire',disabled:ro||g.status==='retired',action:set('retired')},
  'separator',
  {title:'Delete',disabled:ro,action:()=>ctx.action(async()=>{if(await port.confirm(`Delete “${g.title}”? Its accomplishments stay in the archive.`,'Delete'))await port.commit([goalOps.remove(g)]);})},
 ]));
 bottom.append(log,more);card.append(bottom);return card;
}

// ---------- II. What next ----------
export type NextForm={minutes:Minutes;mode:NextMode;energy:Activity['energy']};
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const partOfDay=(h:number)=>h<5?'night':h<12?'morning':h<17?'afternoon':h<21?'evening':'night';
export function nextView(ctx:Ctx,form:NextForm):HTMLElement{
 const {port}=ctx,s=port.state(),ro=port.readOnly(),wrap=el('div','sb-next'),now=new Date();
 const f=el('form','activity-filters');
 const time=el('fieldset'),legend=el('legend','','Time');time.append(legend);const opts=el('div','time-options');
 for(const m of [5,15,30,60,120] as Minutes[]){const l=el('label'),r=el('input');r.type='radio';r.name='sb-minutes';r.value=String(m);r.checked=form.minutes===m;r.onchange=()=>{form.minutes=m;};l.append(r,document.createTextNode(m===120?'120m+':`${m}m`));opts.append(l);}
 time.append(opts);
 const mode=el('label','','Mode'),ms=el('select');for(const [k,l] of Object.entries(modeLabel)){const o=el('option','',l);o.value=k;o.selected=k===form.mode;ms.append(o);}ms.onchange=()=>{form.mode=ms.value as NextMode;};mode.append(ms);
 const energy=el('label','','Energy'),es=el('select');for(const [k,l] of [['','Any'],['low','Low'],['medium','Medium'],['high','High']]){const o=el('option','',l);o.value=k;o.selected=(form.energy??'')===k;es.append(o);}es.onchange=()=>{form.energy=(es.value||null) as Activity['energy'];};energy.append(es);
 const go=btn(port.working()?'Thinking':'Find ideas','tape',()=>{});go.type='submit';go.disabled=ro||s.settings.paused||port.working();
 f.append(time,mode,energy,go);
 f.onsubmit=e=>{e.preventDefault();void ctx.action(()=>port.suggest(form.minutes,form.mode,form.energy));};
 wrap.append(f,el('p','meta sb-when',`${DAYS[now.getDay()]} ${partOfDay(now.getHours())}, ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`));
 const status=port.nextStatus();if(status)wrap.append(el('p','sb-status',status));
 const items=port.suggestions().length?port.suggestions():s.activities.filter(a=>a.status==='suggested'||a.status==='accepted'||a.status==='started').slice(-5);
 if(!items.length){wrap.append(el('p','sb-empty','Choose a little time and a mood.'));return wrap;}
 const grid=el('div','activity-grid');
 items.forEach((a,i)=>grid.append(activityCard(ctx,a,i)));wrap.append(grid);
 return wrap;
}
function activityCard(ctx:Ctx,a:Activity,i:number){
 const {port}=ctx,ro=port.readOnly(),s=port.state(),card=el('article',`paper activity-card ${['ruled','blue-paper','pink','',''][i%5]}`.trim());card.dataset.focusId=a.id;
 card.append(el('span','meta',`${modeLabel[a.mode].toUpperCase()} / ${a.minutes} MIN`),el('p','sb-activity',a.title));
 const goals=a.related_goals.map(id=>s.goals.find(g=>g.id===id)?.title).filter(Boolean);if(goals.length)card.append(el('p','source-line',goals.join(', ')));
 if(a.status!=='suggested')card.append(el('span','status-label',a.status==='accepted'?(a.feedback==='added_to_today'?'ADDED TO TODAY':'STARTED'):a.status==='completed'?'DONE':a.feedback==='not_today'?'NOT TODAY':'LATER'));
 const bottom=el('div','card-bottom');
 if(a.status==='suggested'){
  const go=btn('Let’s do it','label',()=>ctx.action(async()=>{if(a.target)port.openTarget(a.target);await port.record(a.id,'started','opened');}));
  const today=btn('Add to today','label',()=>ctx.action(async()=>{await port.addToToday(a.id);port.notice('Added to your Task Inbox.');}));
  const later=btn('Maybe later','text',()=>ctx.action(()=>port.record(a.id,'deferred','later')));
  const not=btn('Not today','text',()=>ctx.action(()=>port.record(a.id,'dismissed','not_today')));
  for(const b of [go,today,later,not]){b.disabled=ro;bottom.append(b);}
 }else if(a.status==='accepted'||a.status==='started'){
  const done=btn('Done','label',()=>ctx.action(async()=>{const v=a.plan_id?await port.prompt('Completion evidence',[{key:'evidence',label:a.completion_criteria||'What did you do or learn?',type:'textarea'}],'Record'):null;if(!a.plan_id||v)await port.record(a.id,'completed','done',v?.evidence||'');}));done.disabled=ro;bottom.append(done);
  if(a.target)bottom.append(btn('Open','text',()=>port.openTarget(a.target!)));
 }
 card.append(bottom);return card;
}

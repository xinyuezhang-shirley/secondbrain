import type {Activity,Goal,Hobby,Memory,State} from '../types';
import {el,btn,longDate,shortDate} from './dom';
import {kindLabel,memoryOps,type Change} from '../memory/memory';
import {goalOps,goalTypeLabel,hobbyStatusLabel,currentObjective,notRevisited,monthlyReview,annualReview,MONTH_NAMES,type Review} from '../goals/goals';
import {modeLabel,type Minutes,type NextMode} from '../next/next';
import type {MenuItem} from './ui';

export type Field={key:string;label:string;type:'text'|'textarea'|'select';value?:string;options?:[string,string][]};
/** What the three later views need from the host. The browser harness provides a fake. */
export type ViewPort={
 state:()=>State;readOnly:()=>boolean;working:()=>boolean;
 commit:(changes:Change[])=>Promise<unknown>;
 prompt:(title:string,fields:Field[],submit:string)=>Promise<Record<string,string>|null>;
 confirm:(text:string,yes:string)=>Promise<boolean>;
 menu:(event:MouseEvent,items:MenuItem[])=>void;notice:(text:string)=>void;
 openNote:(path:string)=>void;openTarget:(target:string)=>void;settings:()=>void;
 learn:()=>Promise<{read:number;learned:number}>;statistics:()=>[string,number][]|null;
 annualPlans:(year:number)=>{path:string;title:string}[];
 suggest:(minutes:Minutes,mode:NextMode,energy:Activity['energy'])=>Promise<unknown>;suggestions:()=>Activity[];nextStatus:()=>string;
 record:(id:string,outcome:'accepted'|'dismissed'|'completed',feedback?:string)=>Promise<void>;addToToday:(id:string)=>Promise<void>;
};
type Ctx={port:ViewPort;action:(fn:()=>Promise<unknown>)=>Promise<void>;render:()=>void};
const cap=(s:string)=>s?s[0].toUpperCase()+s.slice(1).replaceAll('_',' '):s;
function group(title:string,count:string|null,body:HTMLElement[]){const sec=el('section','shelf-group'),h=el('div','group-heading');h.append(el('h2','',title));if(count!==null)h.append(el('span','meta',count));sec.append(h,...body);return sec;}

// ---------- IV. Memory ----------
export function memoryView(ctx:Ctx,filter:{retired:boolean}):HTMLElement{
 const {port}=ctx,s=port.state(),ro=port.readOnly(),wrap=el('div','sb-memory');
 const tools=el('div','sb-toolbar');
 const teach=btn('Teach a preference','label',()=>ctx.action(async()=>{
  const v=await port.prompt('Teach a preference',[{key:'statement',label:'In your words',type:'textarea'},{key:'kind',label:'Kind',type:'select',options:[['interest','Interest'],['preference','Preference'],['dislike','Dislike'],['constraint','Constraint']]},{key:'profile',label:'Profile',type:'select',options:[['enjoyment','Enjoyment: what you naturally like'],['awareness','Awareness: what you choose to stay informed about']]},{key:'domain',label:'Subject (one word)',type:'text',value:'general'}],'Remember');
  if(v?.statement?.trim())await port.commit([memoryOps.teach(v.statement,v.domain,v.profile as Memory['profile'],v.kind as 'interest')]);
 }));teach.disabled=ro;
 const learn=btn(port.working()?'Reading':'Learn from recent notes','text',()=>ctx.action(async()=>{const r=await port.learn();port.notice(r.read?`Read ${r.read} changed note${r.read===1?'':'s'}; ${r.learned} new guess${r.learned===1?'':'es'} to review.`:'No changed notes since the last pass.');}));
 learn.disabled=ro||s.settings.paused||port.working();
 tools.append(teach,learn);wrap.append(tools);
 const live=s.memory.filter(m=>m.status!=='retired');
 if(!live.length)wrap.append(el('p','sb-empty','Nothing remembered yet.'));
 const guesses=live.filter(m=>m.source==='inferred');
 if(guesses.length)wrap.append(group('Guesses to review',String(guesses.length).padStart(2,'0'),[grid(ctx,guesses)]));
 for(const kind of Object.keys(kindLabel) as Memory['kind'][]){
  const items=live.filter(m=>m.kind===kind&&m.source!=='inferred');if(!items.length)continue;
  wrap.append(group(kindLabel[kind],String(items.length).padStart(2,'0'),[grid(ctx,items)]));
 }
 const retired=s.memory.filter(m=>m.status==='retired');
 if(retired.length){const t=btn(filter.retired?'Hide past records':`Show ${retired.length} past record${retired.length===1?'':'s'}`,'text',()=>{filter.retired=!filter.retired;ctx.render();});wrap.append(t);if(filter.retired)wrap.append(group('No longer current',null,[grid(ctx,retired)]));}
 const privacy=el('div','sb-privacy');
 privacy.append(el('p','','Never sent to an AI provider: '+[...s.settings.excluded_folders,...s.settings.excluded_notes.map(n=>n.replace(/\.md$/,''))].join(', ')+'.'));
 const stats=port.statistics();if(stats)privacy.append(el('p','meta','On this Mac only: '+stats.slice(0,8).map(([f,n])=>`${f} ${n}`).join(', ')));
 privacy.append(btn('Privacy settings','text',()=>port.settings()));
 wrap.append(group('Kept on this Mac',null,[privacy]));
 return wrap;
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
 const edit=btn('Edit','label',()=>ctx.action(async()=>{const v=await port.prompt('Edit memory',[{key:'statement',label:'Statement',type:'textarea',value:m.statement}],'Save');if(v?.statement?.trim()&&v.statement!==m.statement)await port.commit([memoryOps.edit(m,v.statement)]);}));edit.disabled=ro;
 const more=btn('More','text',e=>port.menu(e,[
  ...(m.source!=='explicit'?[{title:'Confirm this is true',disabled:ro,action:()=>ctx.action(()=>port.commit([memoryOps.confirm(m)]))}]:[]),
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
export function goalsView(ctx:Ctx,nav:{tab:GoalsTab;year:number;month:number}):HTMLElement{
 const {port}=ctx,s=port.state(),wrap=el('div','sb-goals');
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
 wrap.append(goalsNow(ctx));return wrap;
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
function goalsNow(ctx:Ctx){
 const {port}=ctx,s=port.state(),ro=port.readOnly(),now=new Date(),wrap=el('div');
 const tools=el('div','sb-toolbar');
 const add=btn('Add a goal','label',()=>ctx.action(async()=>{const v=await port.prompt('Add a goal',[{key:'title',label:'Title',type:'text'},{key:'type',label:'Type',type:'select',options:Object.entries(goalTypeLabel).map(([k,l])=>[k,l.replace(/s$/,'')])}],'Add');if(v?.title?.trim())await port.commit([goalOps.create(v.title,v.type as Goal['type'])]);}));add.disabled=ro;
 tools.append(add);wrap.append(tools);
 const active=s.goals.filter(g=>g.status==='active');
 const journeys=active.filter(g=>g.months.length);
 if(journeys.length)wrap.append(group('Learning journeys',null,journeys.map(g=>journey(ctx,g,now))));
 const projects=active.filter(g=>!g.months.length);
 for(const type of Object.keys(goalTypeLabel) as Goal['type'][]){
  const items=projects.filter(g=>g.type===type);if(!items.length)continue;
  const grid=el('div','memory-grid');items.forEach((g,i)=>grid.append(goalCard(ctx,g,i)));
  wrap.append(group(type==='learning'&&journeys.length?'Also learning':goalTypeLabel[type],String(items.length).padStart(2,'0'),[grid]));
 }
 const hob=el('ul','sb-plain sb-hobbies');
 for(const h of s.hobbies.filter(h=>!h.sensitive)){
  const li=el('li'),sel=el('select','sb-filter');sel.setAttribute('aria-label',h.title+' status');sel.disabled=ro;
  for(const [k,l] of Object.entries(hobbyStatusLabel)){const o=el('option','',l);o.value=k;o.selected=k===h.status;sel.append(o);}
  sel.onchange=()=>ctx.action(()=>port.commit([goalOps.hobby(h,sel.value as Hobby['status'])]));
  li.append(el('span','',h.title),sel);hob.append(li);
 }
 wrap.append(group('Hobbies',null,[hob]));
 const quiet=notRevisited(s,now);
 if(quiet.length){const ul=el('ul','sb-plain');for(const q of quiet.slice(0,8))ul.append(el('li','',`${q.title}, last touched ${shortDate(q.since)}`));wrap.append(group('Not revisited lately',null,[ul]));}
 const acc=[...s.accomplishments].filter(a=>!a.sensitive).sort((a,b)=>b.created.localeCompare(a.created)).slice(0,8);
 const ul=el('ul','sb-plain');if(acc.length)acc.forEach(a=>ul.append(el('li','',`${shortDate(a.created)}  ${a.title}`)));else ul.append(el('li','sb-empty','Nothing recorded yet.'));
 const all=btn('All accomplishments','text',()=>port.openNote('Personal System/Goals/Accomplishments.md'));
 wrap.append(group('Recent accomplishments',null,[ul,all]));
 const paused=s.goals.filter(g=>g.status!=='active');
 if(paused.length){const grid=el('div','memory-grid');paused.forEach((g,i)=>grid.append(goalCard(ctx,g,i)));wrap.append(group('Paused, completed and retired',String(paused.length).padStart(2,'0'),[grid]));}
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
 const items=port.suggestions().length?port.suggestions():s.activities.filter(a=>a.status==='suggested'||a.status==='accepted').slice(-5);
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
  const go=btn('Let’s do it','label',()=>ctx.action(async()=>{if(a.target)port.openTarget(a.target);await port.record(a.id,'accepted','opened');}));
  const today=btn('Add to today','label',()=>ctx.action(async()=>{await port.addToToday(a.id);port.notice('Added to your Task Inbox.');}));
  const later=btn('Maybe later','text',()=>ctx.action(()=>port.record(a.id,'dismissed','later')));
  const not=btn('Not today','text',()=>ctx.action(()=>port.record(a.id,'dismissed','not_today')));
  for(const b of [go,today,later,not]){b.disabled=ro;bottom.append(b);}
 }else if(a.status==='accepted'){
  const done=btn('Done','label',()=>ctx.action(()=>port.record(a.id,'completed','done')));done.disabled=ro;bottom.append(done);
  if(a.target)bottom.append(btn('Open','text',()=>port.openTarget(a.target!)));
 }
 card.append(bottom);return card;
}

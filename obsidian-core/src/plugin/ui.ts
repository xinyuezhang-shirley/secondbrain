import type {Category,Recommendation,State} from '../types';
import {categories} from '../types';
import type {Feedback,AsideKind,TalkTurn} from '../discovery/service';
import {currentObjective,MONTH_NAMES} from '../goals/goals';
import {el,btn,longDate} from './dom';
import {memoryView,goalsView,nextView,type ViewPort,type GoalsTab,type NextForm} from './views';
export {longDate};
export type Mode='index'|'discovery'|'next'|'goals'|'memory'|'pinned';
export type MenuItem={title:string;action?:()=>unknown;disabled?:boolean;children?:MenuItem[]}|'separator';
export type UIPort=ViewPort&{
 status:()=>string;busy:()=>boolean;resource:(path:string)=>string;
 open:(mode:Mode)=>void;
 refresh:(category:Category,id?:string)=>Promise<void>;refreshAll:()=>Promise<void>;
 pin:(id:string)=>Promise<void>;feedback:(id:string,kind:Feedback,detail?:'shorter')=>Promise<void>;
 reflect:(id:string)=>Promise<void>;fileNote:(id:string,text:string)=>Promise<string>;goal:(id:string,goalId:string)=>Promise<void>;
 seeAlso:(id:string,kind:AsideKind)=>Recommendation[];
 setAside:(id:string,kind:AsideKind)=>Promise<void>;restore:(id:string)=>Promise<void>;
 talk:(id:string,text:string,history:TalkTurn[])=>Promise<{reply:string;noted:string|null}>;
 shelf:(category:Category)=>Recommendation[];allowed:(r:Recommendation)=>boolean;
 error:(error:unknown)=>void;
};
export const categoryLabel:Record<Category,string>={books:'Books',audiobooks:'Audiobooks',podcasts:'Podcasts',films:'Films',documentaries:'Documentaries',essays:'Essays',courses:'Courses',skills:'Skills',experiences:'Experiences',creative_prompts:'Prompts',tools:'Tools & gadgets',ai_workflows:'AI workflows',repos:'GitHub repos'};
const prefix:Record<Category,string>={books:'BK',audiobooks:'AB',podcasts:'PD',films:'FM',documentaries:'DC',essays:'ES',courses:'CR',skills:'SK',experiences:'EX',creative_prompts:'PR',tools:'TL',ai_workflows:'AI',repos:'GH'};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function accession(iso:string):string{const d=new Date(iso);return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getFullYear()).slice(2)}`;}
const stampDate=(iso:string)=>longDate(iso).toUpperCase();
/** Stable catalog number: position in the append-only history for that category. */
export function catalogNumber(r:Recommendation,s:State):string{const n=s.recommendations.filter(x=>x.category===r.category).findIndex(x=>x.id===r.id)+1;return `${prefix[r.category]}·${String(Math.max(n,1)).padStart(4,'0')}`;}
export function surname(name:string):string{const first=name.split(',')[0].trim(),p=first.split(/\s+/);return p.length<2?first:`${p[p.length-1]}, ${p.slice(0,-1).join(' ')}.`;}
export function tracings(r:Recommendation):string{const subjects=[...new Set((r.genres??[]).map(g=>g.trim()).filter(Boolean))].slice(0,3);return [...subjects.map((g,i)=>`${i+1}. ${g[0].toUpperCase()+g.slice(1)}.`),'I. Title.'].join(' ');}
function extent(r:Recommendation):string{return r.minutes?`${r.minutes} min.`:'Time varies.';}
type Section=readonly [Mode,string,string,string,string,string];
const SECTIONS:readonly Section[]=[['discovery','DISCOVERY','soil','cut-1','Things to read, watch and try','I'],['next','WHAT NEXT','blue','cut-2','Ideas for free time','II'],['goals','GOALS','olive','cut-3','Plans and projects','III'],['memory','MEMORY','lilac','cut-1','What it knows about you','IV'],['pinned','PINNED','wine','cut-2','Kept for later','V']];
const TITLES:Record<Mode,string>={index:'Index',discovery:'',next:'What next',goals:'Goals',memory:'Memory',pinned:'Pinned'};
const SHEET_TAB:Partial<Record<Mode,[string,string]>>={next:['Activities','blue-tab'],goals:['Projects','olive-tab'],memory:['Preferences','lilac-tab'],pinned:['Saved','wine-tab']};
export const ASIDE:Record<AsideKind,{label:string;note:string}>={already:{label:'Read it already',note:'Read'},shorter:{label:'Something shorter',note:'Wanted shorter'},different:{label:'Not for me',note:'Not for me'}};
const noun:Record<Category,string>={books:'book',audiobooks:'audiobook',podcasts:'podcast',films:'film',documentaries:'documentary',essays:'essay',courses:'course',skills:'skill',experiences:'experience',creative_prompts:'prompt',tools:'tool',ai_workflows:'workflow',repos:'repository'};
const verb=(c:Category)=>['films','documentaries'].includes(c)?['watch','watched']:['podcasts','audiobooks'].includes(c)?['listen to','heard']:['books','essays'].includes(c)?['read','read']:['tools','ai_workflows','repos'].includes(c)?['try','tried']:['do','done'];
export function asideLabel(kind:AsideKind,c:Category):string{return kind==='already'?(c==='books'||c==='essays'?'Read it already':c==='films'||c==='documentaries'?'Seen it already':'Done it already'):ASIDE[kind].label;}
export function asideStamp(r:Recommendation):string|null{
 if(r.status==='hidden')return 'WITHDRAWN';
 const k=r.aside?.kind??(r.status==='finished'?'already':r.status==='not_interested'?'different':null);
 return k==='already'?`${['books','essays','audiobooks'].includes(r.category)?'READ':'DONE'} ${accession(r.aside?.at??r.updated)}`:k==='shorter'?'SET ASIDE':k==='different'?'WITHDRAWN':null;
}
const sourceLabel=(r:Recommendation)=>({openlibrary:'Open Library record',itunes:'Apple catalog page',wikidata:'Wikidata record'} as Record<string,string>)[r.verification.provider]??'Open the page';
const short=(t:string,n=26)=>t.length>n?t.slice(0,n-1).trimEnd()+'…':t;
export class ArchiveUI{
 category:Category='books';private record:HTMLDialogElement|null=null;private toastEl:HTMLElement;private toastTimer=0;private active=false;private asideOpen=false;
 private memoryFilter={retired:false};private goalsNav:{tab:GoalsTab;year:number;month:number;goalId?:string;attempted?:string[]}={tab:'now',year:new Date().getFullYear(),month:new Date().getMonth()+1};private nextForm:NextForm={minutes:15,mode:'surprise',energy:null};
 constructor(readonly root:HTMLElement,readonly port:UIPort,public mode:Mode){
  root.classList.add('second-brain','archival');
  this.toastEl=el('div','toast');this.toastEl.setAttribute('role','status');this.toastEl.setAttribute('aria-live','polite');this.toastEl.hidden=true;
 }
 dispose(){window.clearTimeout(this.toastTimer);this.record?.close();this.record?.remove();this.root.replaceChildren();}
 private async action(fn:()=>Promise<unknown>){if(this.active)return;this.active=true;try{await fn();}catch(e){this.port.error(e);}finally{this.active=false;this.render();}}
 private pinnedItems(){return this.port.state().recommendations.filter(r=>r.pinned&&this.port.allowed(r));}
 private asideItems(c?:Category){return this.port.state().recommendations.filter(r=>r.aside&&['finished','not_interested'].includes(r.status)&&(!c||r.category===c)&&this.port.allowed(r)).sort((a,b)=>b.aside!.at.localeCompare(a.aside!.at));}
 private shelved(){return categories.reduce((n,c)=>n+this.port.shelf(c).length,0);}
 /** Live folder contents for the glued label. Never slogans: every row is a fact from the archive. */
 private contents(id:Mode):[string,string][]{
  const s=this.port.state(),now=new Date();
  switch(id){
   case 'discovery':{
    const here=this.port.shelf(this.category),others=categories.filter(c=>c!==this.category),empty=others.filter(c=>!this.port.shelf(c).length).length;
    const latest=categories.flatMap(c=>this.port.shelf(c)).map(r=>r.created).sort().at(-1);
    return [[categoryLabel[this.category],`${here.length} on shelf`],['Pinned',String(this.pinnedItems().length)],['Set aside',String(this.asideItems().length)],['Other shelves',empty===others.length?`${others.length}, empty`:`${others.length-empty} filled`],['Shelf set',latest?accession(latest):'not yet']];
   }
   case 'next':{
    const today=now.toISOString().slice(0,10),added=s.activities.filter(a=>a.feedback==='added_to_today'&&a.updated.startsWith(today)).length;
    return [['Suggests','3 to 5 at a time'],['Time','5 to 120 min'],['Runs','only when asked'],['Added today',String(added)]];
   }
   case 'goals':{
    const active=s.goals.filter(g=>g.status==='active'&&!g.sensitive),journey=active.find(g=>g.type==='learning'&&g.months.length),rows:[string,string][]=[];
    if(journey){const o=currentObjective(journey,now);rows.push([String(journey.year??now.getFullYear()),journey.title.replace(/^\d{4}\s+/,'')]);if(o)rows.push([MONTH_NAMES[o.month.month-1],short(o.month.objective.split(/,| and /)[0],24)]);}
    const creative=active.filter(g=>g.type==='creative_project').map(g=>g.title.replace(/^(Finish|Continue|Develop|Update)\s+(the\s+)?/i,''));
    if(creative.length)rows.push(['Also',creative.slice(0,2).join(', ')]);
    rows.push(['Active',String(active.length)],['Accomplished',String(s.accomplishments.filter(a=>!a.sensitive).length)]);return rows;
   }
   case 'memory':{
    const live=s.memory.filter(m=>m.status!=='retired'&&!m.sensitive),latest=live.map(m=>m.updated).sort().at(-1);
    return [['Confirmed',String(live.filter(m=>m.source==='explicit').length)],['To review',String(live.filter(m=>m.source==='inferred').length)],['Updated',latest?accession(latest):'never']];
   }
   case 'pinned':{
    const items=this.pinnedItems();if(!items.length)return [['Pinned','none yet']];
    const counts=categories.filter(c=>items.some(r=>r.category===c)).map(c=>[categoryLabel[c],String(items.filter(r=>r.category===c).length)] as [string,string]);
    const latest=[...items].sort((a,b)=>a.updated.localeCompare(b.updated)).at(-1)!;
    return [counts[0],['Latest',latest.title],...counts.slice(1)];
   }
   default:return [];
  }
 }
 toast(text:string,undo?:()=>unknown){
  window.clearTimeout(this.toastEl.dataset.timer?Number(this.toastEl.dataset.timer):this.toastTimer);
  this.toastEl.replaceChildren(document.createTextNode(text));
  if(undo)this.toastEl.append(btn('Undo','text',()=>{this.toastEl.hidden=true;void this.action(async()=>{await undo();});}));
  this.toastEl.hidden=false;this.toastTimer=window.setTimeout(()=>{this.toastEl.hidden=true;},undo?6000:4200);
 }
 render(){
  const focusId=(this.root.ownerDocument.activeElement as HTMLElement|null)?.dataset.focusId;
  // Keep an open record card and the toast in place: removing an open modal dialog would close it.
  for(const n of [...this.root.children])if(n!==this.record&&n!==this.toastEl)n.remove();
  const s=this.port.state(),parts:HTMLElement[]=[];
  const head=el('header','masthead'),brand=el('button','brand','Second Brain');brand.type='button';brand.onclick=()=>this.port.open('index');
  const end=el('div','masthead-end');end.append(btn('Settings','text',()=>this.port.settings()));head.append(brand,end);parts.push(head,this.rack());
  const file=el('div','open-file'),panel=el('section','file-panel'),sheet=el('div','file-sheet');
  if(this.mode==='discovery'){
   const tabs=el('nav','category-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Discovery categories');
   for(const c of categories){const b=el('button','category-tab',categoryLabel[c]);b.type='button';b.setAttribute('role','tab');b.dataset.focusId='cat-'+c;b.setAttribute('aria-selected',String(c===this.category));b.tabIndex=c===this.category?0:-1;b.onclick=()=>{this.category=c;this.render();};tabs.append(b);}
   tabs.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const i=categories.indexOf(this.category);this.category=categories[(i+(e.key==='ArrowRight'?1:-1)+categories.length)%categories.length];this.render();this.root.querySelector<HTMLElement>(`[data-focus-id="cat-${this.category}"]`)?.focus();};
   panel.append(tabs);
  }else if(SHEET_TAB[this.mode]){const [label,cls]=SHEET_TAB[this.mode]!;panel.append(el('span',`file-tab ${cls}`,label));}
  if(this.mode==='next')sheet.classList.add('next-sheet');
  const heading=el('header','file-heading'),h=el('div');h.append(el('h1','',this.mode==='discovery'?categoryLabel[this.category]:TITLES[this.mode]));heading.append(h);
  if(this.mode==='discovery'){
   const controls=el('div','shelf-controls'),items=this.port.shelf(this.category);
   if(items.length)controls.append(el('span','meta',`Shelf set / ${longDate(items.map(r=>r.created).sort().at(-1)!)}`));
   const disabled=this.port.readOnly()||s.settings.paused||this.active||this.port.busy();
   const row=el('div','sb-controls');
   const refresh=btn(this.port.busy()?'Checking':'Refresh unpinned','label',()=>this.action(()=>this.port.refresh(this.category)));refresh.disabled=disabled;
   const all=btn('Refresh all','text',()=>this.action(()=>this.port.refreshAll()));all.disabled=disabled;row.append(refresh,all);controls.append(row);heading.append(controls);
  }
  sheet.append(heading);
  const status=this.port.readOnly()?'This device reads the archive but does not write to it.':s.settings.paused?'Suggestions are paused.':this.port.status();
  if(status)sheet.append(el('p','sb-status',status));
  const ctx={port:this.port,action:(fn:()=>Promise<unknown>)=>this.action(fn),render:()=>this.render()};
  sheet.append(this.mode==='index'?this.index():this.mode==='pinned'?this.pinned():this.mode==='memory'?memoryView(ctx,this.memoryFilter):this.mode==='goals'?goalsView(ctx,this.goalsNav):this.mode==='next'?nextView(ctx,this.nextForm):this.shelfView());
  panel.append(sheet);file.append(panel);parts.push(file);
  if(!this.toastEl.isConnected)parts.push(this.toastEl);
  if(this.record)this.root.prepend(...parts);else this.root.prepend(...parts);
  if(!this.record&&focusId)this.root.querySelector<HTMLElement>(`[data-focus-id="${CSS.escape(focusId)}"]`)?.focus({preventScroll:true});
 }
 private rack(){
  const nav=el('nav','folder-rack');nav.setAttribute('aria-label','Sections');nav.setAttribute('role','tablist');
  SECTIONS.forEach(([id,title,color,cut,margin],i)=>{
   const n=String(i+1).padStart(2,'0'),b=el('button',`folder ${color} ${cut}`);b.type='button';b.dataset.focusId='folder-'+id;b.setAttribute('role','tab');b.setAttribute('aria-selected',String(this.mode===id));
   b.tabIndex=this.mode===id||(this.mode==='index'&&i===0)?0:-1;
   const tab=el('span','folder-tab');tab.setAttribute('aria-hidden','true');tab.append(el('span','folder-label',`File ${n}`));
   const m=el('span','folder-margin',margin);m.setAttribute('aria-hidden','true');
   const label=el('span','folder-contents');label.append(el('span','fc-head','Contents'));
   for(const [k,v] of this.contents(id)){const row=el('span','fc-row');row.append(el('span','',k),el('span','',v));label.append(row);}
   const code=el('span','folder-code');code.setAttribute('aria-hidden','true');code.append(el('span',`barcode bc-${n}`),document.createTextNode(`SB-${n}`));
   b.append(tab,el('span','folder-title',title),m,label,code);
   b.onclick=()=>this.port.open(id);nav.append(b);
  });
  nav.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const tabs=[...nav.querySelectorAll<HTMLButtonElement>('.folder')],i=tabs.indexOf((e.target as HTMLElement).closest('.folder') as HTMLButtonElement);if(i<0)return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].focus();};
  return nav;
 }
 private index(){
  const list=el('ol','sb-index');
  for(const [id,title,,,,numeral] of SECTIONS){
   const li=el('li','sb-index-entry'),label=`${numeral}. ${title[0]+title.slice(1).toLowerCase()}`,first=this.contents(id)[0];
   li.append(btn(label,'text',()=>this.port.open(id),'sb-index-link'),el('span','meta',first?`${first[0]}: ${first[1]}`:''));
   list.append(li);
  }
  return list;
 }
 private pinned(){
  const wrap=el('div'),items=this.pinnedItems();
  if(!items.length){wrap.append(el('p','sb-empty','Pin an item to keep it here.'));return wrap;}
  const filter=el('select','sb-filter');filter.setAttribute('aria-label','Category');
  for(const v of ['all',...categories.filter(c=>items.some(r=>r.category===c))]){const o=el('option','',v==='all'?'All categories':categoryLabel[v as Category]);o.value=v;filter.append(o);}
  const grid=el('div','book-grid'),draw=()=>{grid.replaceChildren(...items.filter(r=>filter.value==='all'||r.category===filter.value).map(r=>this.card(r)));};
  filter.onchange=draw;draw();wrap.append(filter,grid);return wrap;
 }
 private shelfView(){
  const wrap=el('div'),items=this.port.shelf(this.category),label=categoryLabel[this.category];
  if(!items.length)wrap.append(el('p','sb-empty','Nothing on this shelf yet. Refresh it when you want suggestions.'));
  else for(const group of ['interests','exploring'] as const){
   const records=items.filter(r=>r.group===group);
   const section=el('section','shelf-group'),head=el('div','group-heading');
   head.append(el('h2','',group==='interests'?'From your interests':'Worth exploring'),el('span','meta',`${String(records.length).padStart(2,'0')} ${label.toUpperCase()}`));
   const grid=el('div','book-grid');records.forEach(r=>grid.append(this.card(r)));section.append(head,grid);
   if(!records.length)section.append(el('p','meta','Nothing left in this group. Refresh unpinned to fill it.'));
   wrap.append(section);
  }
  wrap.append(this.asideList());
  return wrap;
 }
 private asideList(){
  const items=this.asideItems(this.category),d=el('details','set-aside');d.open=this.asideOpen;d.ontoggle=()=>{this.asideOpen=d.open;};
  const sum=el('summary');sum.append(el('span','','Set aside'),el('span','meta',String(items.length).padStart(2,'0')));d.append(sum);
  if(!items.length){d.append(el('p','meta',`${this.category==='books'?'Books':'Items'} you mark as ${verb(this.category)[1]}, too long or not for you are filed here. You can put any of them back.`));return d;}
  const ul=el('ul');
  for(const r of items){
   const li=el('li'),t=el('button','sa-title');t.type='button';t.append(el('i','',r.title),document.createTextNode(r.creator?`, ${r.creator}`:''));t.onclick=()=>this.openRecord(r.id);
   const back=btn('Put back on shelf','text',()=>this.action(async()=>{await this.port.restore(r.id);this.toast('Back on the shelf.');}));back.disabled=this.port.readOnly();
   li.append(el('span','sa-code',catalogNumber(r,this.port.state())),t,el('span',`sa-stamp sa-${r.aside!.kind}`,ASIDE[r.aside!.kind].note),back);ul.append(li);
  }
  d.append(ul);return d;
 }
 private moreItems(r:Recommendation,close?:()=>void):MenuItem[]{
  const ro=this.port.readOnly(),fb=(title:string,kind:Feedback,leaves=false):MenuItem=>({title,disabled:ro,action:()=>this.action(async()=>{await this.port.feedback(r.id,kind);if(leaves)close?.();})});
  const goals=this.port.state().goals.filter(g=>g.status==='active'&&!g.sensitive);
  return [fb('Interested','interested'),fb('In progress','in_progress'),fb('More like this','more_like_this'),fb('Less like this','less_like_this'),'separator',
   {title:'Add to a goal',disabled:ro,children:goals.map(g=>({title:g.title,action:()=>this.action(()=>this.port.goal(r.id,g.id))}))},
   {title:'Write a reflection',disabled:ro,action:()=>this.action(async()=>{close?.();await this.port.reflect(r.id);})},
   {title:'Refresh this item',disabled:ro||r.pinned||this.port.state().settings.paused,action:()=>this.action(async()=>{close?.();await this.port.refresh(r.category,r.id);})},
   'separator',fb('Hide for good','hide',true)];
 }
 private setAside(r:Recommendation,kind:AsideKind){
  return this.action(async()=>{await this.port.setAside(r.id,kind);this.toast(`${r.title} set aside.`,()=>this.port.restore(r.id));});
 }
 private closeAsking(except?:HTMLElement){
  for(const c of this.root.querySelectorAll<HTMLElement>('.book-card.is-asking'))if(c!==except){c.classList.remove('is-asking');c.querySelector<HTMLElement>('.aside-menu')!.hidden=true;c.querySelector('.aside-x')?.setAttribute('aria-expanded','false');}
 }
 private card(r:Recommendation){
  const s=this.port.state(),ro=this.port.readOnly();
  const card=el('article','book-card paper');card.tabIndex=0;card.dataset.focusId=r.id;card.dataset.id=r.id;card.setAttribute('aria-label',r.title);
  const x=el('button','aside-x','×');x.type='button';x.setAttribute('aria-expanded','false');x.setAttribute('aria-label',`Set aside ${r.title}`);x.disabled=ro;
  const menu=el('div','aside-menu');menu.setAttribute('role','group');menu.setAttribute('aria-label',`Set aside ${r.title}`);menu.hidden=true;menu.append(el('p','','Set aside because'));
  for(const kind of ['already','shorter','different'] as AsideKind[])menu.append(btn(asideLabel(kind,r.category),'label',()=>this.setAside(r,kind)));
  const keep=btn('Keep it','text',()=>{this.closeAsking();x.focus();});menu.append(keep);
  x.onclick=e=>{e.stopPropagation();const open=!card.classList.contains('is-asking');this.closeAsking(card);card.classList.toggle('is-asking',open);menu.hidden=!open;x.setAttribute('aria-expanded',String(open));if(open)menu.querySelector<HTMLElement>('.btn')?.focus();};
  card.append(x,menu);
  if(r.pinned)card.append(el('span','paperclip'));
  const code=el('div','book-code');code.append(el('span','meta',catalogNumber(r,s)),el('span','meta',r.pages?`${r.pages} pages`:r.minutes?`${r.minutes} min`:'Time varies'));card.append(code);
  const cover=el('button','cover-button');cover.type='button';cover.setAttribute('aria-label',`Open ${r.title}`);cover.onclick=()=>this.openRecord(r.id);
  if(r.cover?.startsWith('Attachments/Covers/')){const img=el('img');img.src=this.port.resource(r.cover);img.alt='';img.loading='lazy';img.onerror=()=>img.remove();cover.append(img);}
  card.append(cover);
  const copy=el('div','book-copy'),title=el('button','book-title-button');title.type='button';title.append(el('h3','',r.title));title.onclick=()=>this.openRecord(r.id);
  copy.append(title,el('p','author',r.creator),el('p','short-description',r.description));card.append(copy);
  const actions=el('div','card-actions');actions.append(btn('Open card','label',()=>this.openRecord(r.id),'open-book'));
  const pin=btn(r.pinned?'Pinned':'Pin',r.pinned?'tape':'label',()=>this.action(async()=>{await this.port.pin(r.id);this.toast(r.pinned?'Unpinned.':'Pinned.');}),'pin-button');pin.setAttribute('aria-pressed',String(r.pinned));pin.setAttribute('aria-label',`${r.pinned?'Unpin':'Pin'} ${r.title}`);pin.disabled=ro;
  actions.append(pin);card.append(actions);
  card.addEventListener('contextmenu',e=>{e.preventDefault();this.port.menu(e,this.moreItems(r));});
  card.onkeydown=e=>{
   if(e.key==='Escape'&&card.classList.contains('is-asking')){e.preventDefault();this.closeAsking();x.focus();return;}
   if(e.target!==card)return;
   const k=e.key.toLowerCase();
   if(k==='p'&&!ro){e.preventDefault();void this.action(()=>this.port.pin(r.id));}
   else if(k==='r'&&!ro&&!r.pinned&&this.mode==='discovery'){e.preventDefault();void this.action(()=>this.port.refresh(r.category,r.id));}
   else if(e.key==='Enter'){e.preventDefault();this.openRecord(r.id);}
   else if(['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)){
    const grid=card.parentElement!,cards=[...grid.querySelectorAll<HTMLElement>('.book-card')],cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length||1;
    const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowDown'?cols:-cols;e.preventDefault();cards[(cards.indexOf(card)+d+cards.length)%cards.length].focus();
   }
  };
  return card;
 }
 /** "Based on:" names the memory items and goals behind the recommendation, from live (permitted) data. */
 private basedOn(r:Recommendation):string{
  const s=this.port.state(),names=[...r.related_interests.map(id=>s.memory.find(m=>m.id===id&&!m.sensitive)).filter(Boolean).map(m=>m!.domain[0].toUpperCase()+m!.domain.slice(1).replaceAll('_',' ')),...r.related_goals.map(id=>s.goals.find(g=>g.id===id&&!g.sensitive)?.title).filter((t):t is string=>!!t)];
  return [...new Set(names)].join(' / ');
 }
 /** The record: catalog card with the two-column hierarchy and the conversation. */
 openRecord(id:string){
  const s=this.port.state(),r0=s.recommendations.find(x=>x.id===id);if(!r0)return;
  const returnFocus=this.record?null:this.root.ownerDocument.activeElement as HTMLElement|null;
  if(this.record){const old=this.record;this.record=null;old.close();old.remove();}
  const item=()=>this.port.state().recommendations.find(x=>x.id===id)??r0;
  const ro=this.port.readOnly(),c0=r0.category;
  const dialog=el('dialog','record');dialog.setAttribute('aria-labelledby','sb-rec-title');this.record=dialog;
  dialog.addEventListener('close',()=>{dialog.remove();if(this.record===dialog)this.record=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
  dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();});
  const card=el('article','rec-card');dialog.append(card);
  const top=el('header','rec-top'),put=btn('Put back','text',()=>dialog.close(),'rec-close');
  top.append(el('span','',catalogNumber(r0,s)),el('span','',`Added ${longDate(r0.created)}`),put);
  const more=btn('More','text',e=>this.port.menu(e,this.moreItems(item(),()=>dialog.close())),'rec-more');top.insertBefore(more,put);card.append(top);
  const grid=el('div','rec-main-grid'),plate=el('figure','rec-plate'),clip=el('span','rec-clip');clip.setAttribute('aria-hidden','true');plate.append(clip);
  if(r0.cover?.startsWith('Attachments/Covers/')){const img=el('img');img.src=this.port.resource(r0.cover);img.alt=`${r0.title} cover`;plate.append(img);}
  const stamp=el('span','rec-stamp');plate.append(stamp);
  const facts=el('figcaption','rec-facts'),factLines=[r0.year?String(r0.year):'',r0.pages?`${r0.pages} pages`:r0.minutes?`${r0.minutes} min`:'',(r0.genres??[]).slice(0,3).join(', ')].filter(Boolean);
  factLines.forEach((t,i)=>{if(i)facts.append(el('br'));facts.append(document.createTextNode(t));});plate.append(facts);
  const content=el('div','rec-content'),h=el('h2','',r0.title);h.id='sb-rec-title';content.append(h);
  if(r0.creator)content.append(el('p','rec-author',r0.creator));
  content.append(el('p','rec-summary',r0.summary||r0.description));
  const links=el('p','rec-links');
  const link=(text:string,href:string)=>{const a=el('a','btn btn-text',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';links.append(a);};
  if(r0.wiki_url&&/^https:\/\/en\.wikipedia\.org\/wiki\//.test(r0.wiki_url))link('Read more on Wikipedia',r0.wiki_url);
  if(r0.url&&/^https:\/\//.test(r0.url))link(sourceLabel(r0),r0.url);
  if(r0.library_note){const a=btn('Library note','text',()=>{dialog.close();this.port.openNote(r0.library_note!);});links.append(a);}
  if(links.childElementCount)content.append(links);
  const why=el('section','rec-why'),wh=el('h3','',`Why it's on your shelf`);why.append(wh,el('p','',r0.reason));
  const based=this.basedOn(r0);if(based)why.append(el('p','rec-from',`Based on: ${based}`));content.append(why);
  const row=el('div','rec-act-row'),pin=btn('Pin','tape',()=>this.action(async()=>{const was=item().pinned;await this.port.pin(id);this.toast(was?'Unpinned.':'Pinned.');sync();}));
  const checks=el('fieldset','rec-checks');checks.append(el('legend','sr-only',`Mark this ${noun[c0]}`));
  const inputs=(['already','shorter','different'] as AsideKind[]).map(kind=>{const l=el('label'),i=el('input');i.type='checkbox';i.value=kind;l.append(i,el('span','',asideLabel(kind,c0)));checks.append(l);return i;});
  row.append(pin,checks);content.append(row);
  const status=el('p','rec-status'),see=el('div','rec-see');see.setAttribute('aria-live','polite');see.hidden=true;content.append(status,see);
  grid.append(plate,content);card.append(grid);
  const showSee=(kind:AsideKind)=>{
   const picks=this.port.seeAlso(id,kind);see.replaceChildren();see.hidden=false;
   if(!picks.length){see.append(el('p','',kind==='shorter'?'Nothing shorter on this shelf yet.':'Nothing else on this shelf yet.'));return;}
   see.append(el('p','rec-see-head','See also'));
   for(const x of picks){const ref=el('button','rec-ref');ref.type='button';ref.append(el('span','',catalogNumber(x,this.port.state())),document.createTextNode(` ${x.creator?surname(x.creator)+' ':''}`),el('i','',x.title),document.createTextNode(x.pages?`, ${x.pages} p.`:x.minutes?`, ${x.minutes} min.`:'.'));ref.onclick=()=>this.openRecord(x.id);see.append(ref);}
  };
  const sync=()=>{
   const r=item(),k=r.aside?.kind??null,hidden=r.status==='hidden',st=asideStamp(r);
   clip.hidden=!r.pinned;pin.textContent=r.pinned?'Pinned':'Pin';pin.setAttribute('aria-pressed',String(r.pinned));pin.disabled=ro||!!k||hidden||r.status==='finished'||r.status==='not_interested';
   stamp.hidden=!st;stamp.textContent=st??'';
   for(const i of inputs){i.checked=i.value===k||(!k&&i.value==='already'&&r.status==='finished')||(!k&&i.value==='different'&&r.status==='not_interested');i.disabled=ro||hidden||(!k&&['finished','not_interested'].includes(r.status));}
   status.hidden=!k&&!hidden;
   status.replaceChildren();if(hidden)status.append(document.createTextNode('Hidden for good. It will not come back.'));
   else if(k){status.append(document.createTextNode('Off the shelf and filed under '),el('b','','Set aside'),document.createTextNode('. Uncheck to put it back.'));}
  };
  checks.addEventListener('change',e=>{
   const i=e.target as HTMLInputElement,kind=i.value as AsideKind,was=item().aside?.kind;
   void this.action(async()=>{
    if(was&&(!i.checked||was!==kind))await this.port.restore(id);
    if(i.checked){await this.port.setAside(id,kind);showSee(kind);}else see.hidden=true;
    sync();
   });
  });
  // Conversation
  const talk=el('section','rec-talk'),th=el('header'),[v,vp]=verb(c0);
  th.append(el('h3','',`Talk about this ${noun[c0]}`),el('p','rec-talk-sub','Ask anything. What you say here shapes what comes next on your shelf.'));
  const log=el('div','rec-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');
  const history:TalkTurn[]=[];
  const say=(role:'user'|'ai'|'note',text:string)=>{const m=el('div',`rec-msg ${role==='note'?'ai rec-note':role}`);m.append(el('span','rec-who',role==='user'?'You':role==='ai'?'Second Brain':''),el('p','',text));log.append(m);m.scrollIntoView({block:'nearest'});};
  const starters=el('div','rec-starters'),form=el('form','rec-form'),area=el('textarea'),send=el('button','btn btn-tape','Send');
  area.id='sb-chat-'+id;area.rows=2;area.maxLength=1000;area.placeholder='Write a question or a reaction';const lab=el('label','sr-only','Your message');lab.htmlFor=area.id;send.type='submit';
  let waiting=false;
  const ask=async(text:string)=>{
   if(waiting||!text.trim())return;waiting=true;send.disabled=true;say('user',text.trim());
   try{const {reply,noted}=await this.port.talk(id,text,history);history.push({role:'user',content:text.trim()},{role:'assistant',content:reply});say('ai',reply);if(noted)say('note',`Kept for Memory to review: ${noted}`);}
   catch(e){say('note',e instanceof Error?e.message:'Something went wrong. Try again.');}
   finally{waiting=false;send.disabled=false;}
  };
  for(const q of ['Where should I start?',`What is it like to ${v}?`,`How does it compare to what I've ${vp}?`])starters.append(btn(q,'label',()=>void ask(q)));
  form.onsubmit=e=>{e.preventDefault();const t=area.value;area.value='';void ask(t);area.focus({preventScroll:true});};
  area.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();form.requestSubmit();}};
  form.append(lab,area,send);talk.append(th,log,starters,form);card.append(talk);
  const hole=el('span','rec-hole');hole.setAttribute('aria-hidden','true');card.append(hole);
  sync();
  this.root.append(dialog);dialog.showModal();dialog.scrollTop=0;put.focus({preventScroll:true});
 }
}

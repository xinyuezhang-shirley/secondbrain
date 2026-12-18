import type {Category,Recommendation,State} from '../types';
import {categories} from '../types';
import type {Feedback} from '../discovery/service';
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
 seeAlso:(id:string,kind:'already'|'shorter'|'different')=>Recommendation[];
 shelf:(category:Category)=>Recommendation[];allowed:(r:Recommendation)=>boolean;
 error:(error:unknown)=>void;
};
export const categoryLabel:Record<Category,string>={books:'Books',audiobooks:'Audiobooks',podcasts:'Podcasts',films:'Films',documentaries:'Documentaries',essays:'Essays',courses:'Courses',skills:'Skills',experiences:'Experiences',creative_prompts:'Prompts'};
const prefix:Record<Category,string>={books:'BK',audiobooks:'AB',podcasts:'PD',films:'FM',documentaries:'DC',essays:'ES',courses:'CR',skills:'SK',experiences:'EX',creative_prompts:'PR'};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function accession(iso:string):string{const d=new Date(iso);return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getFullYear()).slice(2)}`;}
const stampDate=(iso:string)=>longDate(iso).toUpperCase();
/** Stable catalog number: position in the append-only history for that category. */
export function catalogNumber(r:Recommendation,s:State):string{const n=s.recommendations.filter(x=>x.category===r.category).findIndex(x=>x.id===r.id)+1;return `${prefix[r.category]}·${String(Math.max(n,1)).padStart(4,'0')}`;}
export function surname(name:string):string{const first=name.split(',')[0].trim(),p=first.split(/\s+/);return p.length<2?first:`${p[p.length-1]}, ${p.slice(0,-1).join(' ')}.`;}
export function tracings(r:Recommendation):string{const subjects=[...new Set((r.genres??[]).map(g=>g.trim()).filter(Boolean))].slice(0,3);return [...subjects.map((g,i)=>`${i+1}. ${g[0].toUpperCase()+g.slice(1)}.`),'I. Title.'].join(' ');}
function extent(r:Recommendation):string{return r.minutes?`${r.minutes} min.`:'Time varies.';}
const SECTIONS=[['discovery','DISCOVERY','soil','I'],['next','WHAT NEXT','blue','II'],['goals','GOALS','olive','III'],['memory','MEMORY','lilac','IV'],['pinned','PINNED','wine','V']] as const;
const live=(id:string):id is Mode=>true;
const TITLES:Record<Mode,string>={index:'Index',discovery:'',next:'What next',goals:'Goals',memory:'Memory',pinned:'Pinned'};
export class ArchiveUI{
 category:Category='books';private record:HTMLDialogElement|null=null;private active=false;
 private memoryFilter={retired:false};private goalsNav:{tab:GoalsTab;year:number;month:number}={tab:'now',year:new Date().getFullYear(),month:new Date().getMonth()+1};private nextForm:NextForm={minutes:15,mode:'surprise',energy:null};
 constructor(readonly root:HTMLElement,readonly port:UIPort,public mode:Mode){root.classList.add('second-brain');}
 dispose(){this.record?.close();this.record?.remove();this.root.replaceChildren();}
 private async action(fn:()=>Promise<unknown>){if(this.active)return;this.active=true;try{await fn();}catch(e){this.port.error(e);}finally{this.active=false;this.render();}}
 private pinnedItems(){return this.port.state().recommendations.filter(r=>r.pinned&&this.port.allowed(r));}
 private caption(id:string):string{
  const s=this.port.state(),n=(x:number,one:string,many:string)=>`${x} ${x===1?one:many}`;
  switch(id){
   case 'discovery':return `${this.shelved()} on the shelves`;
   case 'pinned':return `${this.pinnedItems().length} kept close`;
   case 'goals':return n(s.goals.filter(g=>g.status==='active').length,'active goal','active goals');
   case 'memory':{const g=s.memory.filter(m=>m.source==='inferred'&&m.status!=='retired').length;return g?n(g,'guess to review','guesses to review'):n(s.memory.filter(m=>m.status!=='retired').length,'record','records');}
   default:return 'Choose an activity';
  }
 }
 private shelved(){return categories.reduce((n,c)=>n+this.port.shelf(c).length,0);}
 render(){
  const focusId=(this.root.ownerDocument.activeElement as HTMLElement|null)?.dataset.focusId;
  // Keep an open record card in place: removing an open modal dialog from the document would close it.
  for(const n of [...this.root.children])if(n!==this.record)n.remove();
  const s=this.port.state(),parts:HTMLElement[]=[];
  const head=el('header','masthead'),brand=el('button','brand','Second Brain');brand.type='button';brand.onclick=()=>this.port.open('index');
  const end=el('div','masthead-end');end.append(btn('Settings','text',()=>this.port.settings()));head.append(brand,end);parts.push(head,this.rack());
  const file=el('div','open-file'),sheet=el('section','file-sheet');
  if(this.mode==='discovery'){
   const tabs=el('nav','category-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Discovery categories');
   for(const c of categories){const b=el('button','category-tab',categoryLabel[c]);b.type='button';b.setAttribute('role','tab');b.dataset.focusId='cat-'+c;b.setAttribute('aria-selected',String(c===this.category));b.tabIndex=c===this.category?0:-1;b.onclick=()=>{this.category=c;this.render();};tabs.append(b);}
   tabs.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const i=categories.indexOf(this.category);this.category=categories[(i+(e.key==='ArrowRight'?1:-1)+categories.length)%categories.length];this.render();this.root.querySelector<HTMLElement>(`[data-focus-id="cat-${this.category}"]`)?.focus();};
   file.append(tabs);
  }
  const heading=el('header','file-heading'),h=el('div');h.append(el('h1','',this.mode==='discovery'?categoryLabel[this.category]:TITLES[this.mode]));heading.append(h);
  if(this.mode==='discovery'){
   const controls=el('div','shelf-controls'),items=this.port.shelf(this.category);
   if(items.length)controls.append(el('span','meta',`Shelf set / ${longDate(items.map(r=>r.created).sort().at(-1)!)}`));
   const disabled=this.port.readOnly()||s.settings.paused||this.active||this.port.busy();
   const refresh=btn(this.port.busy()?'Checking':'Refresh unpinned','label',()=>this.action(()=>this.port.refresh(this.category)));refresh.disabled=disabled;
   const all=btn('Refresh all','text',()=>this.action(()=>this.port.refreshAll()));all.disabled=disabled;controls.append(refresh,all);heading.append(controls);
  }
  sheet.append(heading);
  const status=this.port.readOnly()?'This device reads the archive but does not write to it.':s.settings.paused?'Suggestions are paused.':this.port.status();
  if(status)sheet.append(el('p','sb-status',status));
  const ctx={port:this.port,action:(fn:()=>Promise<unknown>)=>this.action(fn),render:()=>this.render()};
  sheet.append(this.mode==='index'?this.index():this.mode==='pinned'?this.pinned():this.mode==='memory'?memoryView(ctx,this.memoryFilter):this.mode==='goals'?goalsView(ctx,this.goalsNav):this.mode==='next'?nextView(ctx,this.nextForm):this.shelfView());
  file.append(sheet);parts.push(file);
  if(this.record)this.root.prepend(...parts);else this.root.append(...parts);
  if(!this.record&&focusId)this.root.querySelector<HTMLElement>(`[data-focus-id="${CSS.escape(focusId)}"]`)?.focus({preventScroll:true});
 }
 private rack(){
  const nav=el('nav','folder-rack');nav.setAttribute('aria-label','Sections');nav.setAttribute('role','tablist');
  SECTIONS.forEach(([id,title,color],i)=>{
   const b=el('button','folder '+color);b.type='button';b.dataset.focusId='folder-'+id;b.setAttribute('role','tab');b.setAttribute('aria-selected',String(this.mode===id));
   b.tabIndex=this.mode===id||(this.mode==='index'&&i===0)?0:-1;
   b.append(el('span','folder-number',`FILE / 0${i+1}`),el('span','folder-title',title));
   const slip=el('span','folder-slip');slip.append(el('b','',this.caption(id)));b.append(slip);
   if(live(id))b.onclick=()=>this.port.open(id);else b.disabled=true;
   nav.append(b);
  });
  nav.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;const tabs=[...nav.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],i=tabs.indexOf(e.target as HTMLButtonElement);if(i<0)return;e.preventDefault();tabs[(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length].focus();};
  return nav;
 }
 private index(){
  const list=el('ol','sb-index');

  for(const [id,title,,numeral] of SECTIONS){
   const li=el('li','sb-index-entry'),label=`${numeral}. ${title[0]+title.slice(1).toLowerCase()}`;
   li.append(live(id)?btn(label,'text',()=>this.port.open(id),'sb-index-link'):el('span','sb-index-pending',label),el('span','meta',this.caption(id)));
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
  const wrap=el('div'),items=this.port.shelf(this.category);
  if(!items.length){wrap.append(el('p','sb-empty','Nothing on this shelf yet. Refresh it when you want suggestions.'));return wrap;}
  for(const group of ['interests','exploring'] as const){
   const records=items.filter(r=>r.group===group);if(!records.length)continue;
   const section=el('section','shelf-group'),label=el('div','group-heading');
   label.append(el('h2','',group==='interests'?'From your interests':'Worth exploring'),el('span','meta',`${String(records.length).padStart(2,'0')} ${categoryLabel[this.category].toUpperCase()}`));
   const grid=el('div','book-grid');records.forEach(r=>grid.append(this.card(r)));section.append(label,grid);wrap.append(section);
  }
  return wrap;
 }
 private moreItems(r:Recommendation,close?:()=>void):MenuItem[]{
  const ro=this.port.readOnly(),fb=(title:string,kind:Feedback,leaves=false):MenuItem=>({title,disabled:ro,action:()=>this.action(async()=>{await this.port.feedback(r.id,kind);if(leaves)close?.();})});
  const goals=this.port.state().goals.filter(g=>g.status==='active'&&!g.sensitive);
  return [fb('Interested','interested'),fb('In progress','in_progress'),fb('More like this','more_like_this'),fb('Less like this','less_like_this'),'separator',
   {title:'Add to a goal',disabled:ro,children:goals.map(g=>({title:g.title,action:()=>this.action(()=>this.port.goal(r.id,g.id))}))},
   {title:'Write a reflection',disabled:ro,action:()=>this.action(async()=>{close?.();await this.port.reflect(r.id);})},
   {title:'Refresh this item',disabled:ro||r.pinned||this.port.state().settings.paused,action:()=>this.action(async()=>{close?.();await this.port.refresh(r.category,r.id);})},
   'separator',fb('Hide','hide',true)];
 }
 private card(r:Recommendation){
  const s=this.port.state(),shade=parseInt(r.id.slice(-2),16)%4;
  const card=el('article',`book-card paper ${shade===2?'pink':shade===3?'blue-paper':''}`.trim());card.tabIndex=0;card.dataset.focusId=r.id;card.setAttribute('aria-label',r.title);
  if(r.pinned)card.append(el('span','paperclip'));
  const code=el('div','book-code');code.append(el('span','meta',catalogNumber(r,s)),el('span','meta',r.minutes?`${r.minutes} min`:'Time varies'));card.append(code);
  const cover=el('button','cover-button');cover.type='button';cover.setAttribute('aria-label',`Open ${r.title}`);cover.onclick=()=>this.openRecord(r.id);
  if(r.cover?.startsWith('Attachments/Covers/')){const img=el('img');img.src=this.port.resource(r.cover);img.alt='';img.loading='lazy';img.onerror=()=>img.remove();cover.append(img);}
  card.append(cover);
  const copy=el('div','book-copy'),title=el('button','book-title-button');title.type='button';title.append(el('h3','',r.title));title.onclick=()=>this.openRecord(r.id);
  copy.append(title,el('p','author',r.creator),el('p','short-description',r.description));card.append(copy);
  const actions=el('div','card-actions');actions.append(btn('Open card','label',()=>this.openRecord(r.id),'open-book'));
  const pin=btn(r.pinned?'Pinned':'Pin',r.pinned?'tape':'label',()=>this.action(()=>this.port.pin(r.id)),'pin-button');pin.setAttribute('aria-pressed',String(r.pinned));pin.setAttribute('aria-label',`${r.pinned?'Unpin':'Pin'} ${r.title}`);pin.disabled=this.port.readOnly();
  actions.append(pin);card.append(actions);
  card.addEventListener('contextmenu',e=>{e.preventDefault();this.port.menu(e,this.moreItems(r));});
  card.onkeydown=e=>{
   if(e.target!==card)return;
   const k=e.key.toLowerCase();
   if(k==='p'&&!this.port.readOnly()){e.preventDefault();void this.action(()=>this.port.pin(r.id));}
   else if(k==='r'&&!this.port.readOnly()&&!r.pinned&&this.mode==='discovery'){e.preventDefault();void this.action(()=>this.port.refresh(r.category,r.id));}
   else if(e.key==='Enter'){e.preventDefault();this.openRecord(r.id);}
   else if(['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)){
    const grid=card.parentElement!,cards=[...grid.querySelectorAll<HTMLElement>('.book-card')],cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length||1;
    const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowDown'?cols:-cols;e.preventDefault();cards[(cards.indexOf(card)+d+cards.length)%cards.length].focus();
   }
  };
  return card;
 }
 /** The record: a 3×5 catalog card pulled from the drawer. */
 openRecord(id:string){
  const s=this.port.state(),r=s.recommendations.find(x=>x.id===id);if(!r)return;
  const returnFocus=this.record?null:this.root.ownerDocument.activeElement as HTMLElement|null;
  if(this.record){const old=this.record;this.record=null;old.remove();}
  const dialog=el('dialog','record');dialog.setAttribute('aria-label',r.title);this.record=dialog;
  dialog.addEventListener('close',()=>{dialog.remove();if(this.record===dialog)this.record=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
  dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();});
  const c=el('div','rec-card');dialog.append(c);
  if(r.pinned)c.append(el('span','rec-clip'));
  const top=el('header','rec-top');top.append(el('span','',catalogNumber(r,s)),el('span','',`Added ${accession(r.created)}`));c.append(top);
  const head=el('div','rec-head');head.append(el('h2','',r.title));if(r.creator)head.append(el('p','',r.creator));c.append(head);
  const body=el('div','rec-body'),entry=el('div','rec-entry');
  if(r.creator)entry.append(el('p','rec-main',surname(r.creator)));
  entry.append(el('p','rec-ind',`${r.title}${r.creator?` / ${r.creator}`:''}.`),el('p','rec-ind',extent(r)));
  if(r.description)entry.append(el('p','rec-ind rec-gap',r.description));
  entry.append(el('p','rec-ind rec-gap',r.reason),el('p','rec-ind rec-gap',tracings(r)));
  body.append(entry);
  if(r.cover?.startsWith('Attachments/Covers/')){const img=el('img','rec-cover');img.src=this.port.resource(r.cover);img.alt='';body.append(img);}
  c.append(body);
  const stamp=el('span','rec-stamp');stamp.hidden=true;c.append(stamp);
  const showStamp=(text:string)=>{stamp.textContent=text;stamp.hidden=false;};
  if(r.status==='finished')showStamp(`READ ${stampDate(r.updated)}`);else if(['not_interested','hidden'].includes(r.status))showStamp('WITHDRAWN');
  const ro=this.port.readOnly(),closed=['finished','not_interested','hidden'].includes(r.status);
  const checks=el('fieldset','rec-checks');checks.append(el('legend','rec-label','Mark it'));
  const see=el('div','rec-see');see.setAttribute('aria-live','polite');see.hidden=true;
  const seeAlso=(kind:'already'|'shorter'|'different')=>{
   const picks=this.port.seeAlso(r.id,kind);see.replaceChildren();see.hidden=false;
   if(!picks.length){see.append(el('p','',kind==='shorter'?'Nothing shorter on this shelf yet.':'Nothing else on this shelf yet.'));return;}
   see.append(el('p','rec-see-head','See also'));
   for(const x of picks){const ref=el('button','rec-ref');ref.type='button';ref.append(el('span','',catalogNumber(x,this.port.state())),document.createTextNode(` ${x.creator?surname(x.creator)+' ':''}`),el('i','',x.title),document.createTextNode(x.minutes?`, ${x.minutes} min.`:'.'));ref.onclick=()=>this.openRecord(x.id);see.append(ref);}
  };
  const options:[string,'already'|'shorter'|'different'][]=[[['books','essays','audiobooks'].includes(r.category)?'Read it already':'Done it already','already'],['Something shorter','shorter'],['Not for me','different']];
  for(const [label,kind] of options){
   const l=el('label'),input=el('input');input.type='checkbox';input.value=kind;
   input.checked=(kind==='already'&&r.status==='finished')||(kind==='different'&&r.status==='not_interested')||(kind==='shorter'&&r.feedback==='less_like_this');
   input.disabled=ro||closed;l.append(input,el('span','',label));checks.append(l);
   input.onchange=()=>{
    if(!input.checked)return;input.disabled=true;
    void this.action(async()=>{
     if(kind==='already'){await this.port.feedback(r.id,'already_done');showStamp(`READ ${stampDate(new Date().toISOString())}`);}
     else if(kind==='different'){await this.port.feedback(r.id,'not_interested');showStamp('WITHDRAWN');}
     else await this.port.feedback(r.id,'less_like_this','shorter');
     if(kind!=='shorter'){for(const i of checks.querySelectorAll('input'))i.disabled=true;pin.disabled=true;}
     seeAlso(kind);
    });
   };
  }
  c.append(checks,see);
  const notes=el('div','rec-notes'),nid='sb-notes-'+r.id,label=el('label','rec-label','Notes');label.htmlFor=nid;
  const area=el('textarea');area.id=nid;area.rows=3;area.maxLength=4000;area.disabled=ro;
  const file=btn('File note','label',()=>{const text=area.value.trim();if(!text){this.port.notice('Write on the lines first.');return;}void this.action(async()=>{const path=await this.port.fileNote(r.id,text);area.value='';this.port.notice(`Filed in ${path.replace(/\.md$/,'')}.`);});});file.disabled=ro;
  notes.append(label,area,file);c.append(notes);
  const foot=el('footer','rec-actions');
  const pin=btn(r.pinned?'Unpin':'Pin','tape',()=>this.action(async()=>{await this.port.pin(r.id);this.openRecord(r.id);}));pin.disabled=ro||closed;foot.append(pin);
  if(r.url&&/^https:\/\//.test(r.url)){const a=el('a','btn btn-label','Catalog page');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';foot.append(a);}
  foot.append(btn('More','text',e=>this.port.menu(e,this.moreItems(r,()=>dialog.close())),'rec-more'));
  const put=btn('Put back','text',()=>dialog.close(),'rec-close');foot.append(put);c.append(foot);
  c.append(el('span','rec-hole'));
  this.root.append(dialog);dialog.showModal();dialog.scrollTop=0;put.focus({preventScroll:true});
 }
}

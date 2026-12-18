// Browser harness: renders the real plugin UI with a fake port and verified sample records. No vault access.
import {ArchiveUI,type UIPort,type Mode} from '../../src/plugin/ui';
import type {Recommendation,State} from '../../src/types';
declare const ARCHIVE_BOOKS:any[];
const at='2026-12-17T15:00:00Z';
const recs:Recommendation[]=ARCHIVE_BOOKS.map((b,i)=>({id:'rec-'+b.id,created:at,updated:at,category:'books',group:b.group,title:b.title,creator:b.creator,description:b.description,minutes:b.pages,reason:'Recommended for '+b.reason.replace(/^Your /,'your ').replace(/\.$/,'')+'.',related_goals:[],related_interests:['mem-literature'],evidence:[],url:b.source,cover:'Attachments/Covers/'+b.id+'.jpg',verification:{kind:'verified',provider:'openlibrary',external_id:b.id,verified_at:at,media_type:'book'},genres:b.label.split('·').map((x:string)=>x.trim()),pinned:i===1,status:'shown',feedback:''}));
const state={recommendations:recs,goals:[{id:'goal-finance-2027',title:'2027 Financial Literacy',status:'active',sensitive:false}],memory:[],settings:{paused:false}} as unknown as State;
const log:string[]=(window as any).sbLog=[];
const shelf=()=>state.recommendations.filter(r=>!['finished','hidden','not_interested'].includes(r.status));
let ui:ArchiveUI;
const port:UIPort={state:()=>state,readOnly:()=>false,status:()=>'',busy:()=>false,resource:p=>'covers/'+p.split('/').pop(),
 open:(m:Mode)=>{ui.mode=m;ui.render();},settings:()=>log.push('settings'),
 refresh:async()=>{log.push('refresh');},refreshAll:async()=>{log.push('refreshAll');},
 pin:async id=>{const r=recs.find(x=>x.id===id)!;r.pinned=!r.pinned;log.push('pin '+id);},
 feedback:async(id,k,d)=>{const r=recs.find(x=>x.id===id)!;log.push(`feedback ${k} ${d??''}`);if(k==='already_done'){r.status='finished';r.pinned=false;}if(k==='not_interested')r.status='not_interested';if(k==='less_like_this')r.feedback=k;},
 reflect:async()=>{log.push('reflect');},fileNote:async(id,t)=>{log.push('note '+t);return 'Library/Books/'+id+'.md';},goal:async()=>{},
 seeAlso:(id,kind)=>{const r=recs.find(x=>x.id===id)!;let p=shelf().filter(x=>x.id!==id);if(kind==='shorter')p=p.filter(x=>x.minutes!<r.minutes!).sort((a,b)=>a.minutes!-b.minutes!);return p.slice(0,2);},
 shelf:c=>c==='books'?shelf():[],allowed:()=>true,menu:()=>log.push('menu'),notice:t=>log.push('notice '+t),error:e=>log.push('error '+String(e))};
ui=new ArchiveUI(document.getElementById('root')!,port,(new URLSearchParams(location.search).get('mode') as Mode)??'discovery');
ui.render();

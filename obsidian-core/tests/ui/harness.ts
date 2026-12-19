import {authoredDraft} from '../../src/planning';
// Browser harness: renders the real plugin UI with a fake port and verified sample records. No vault access.
import {ArchiveUI,type UIPort,type Mode} from '../../src/plugin/ui';
import type {Activity,Recommendation,State} from '../../src/types';
import {seedState} from '../../src/seeds';
declare const ARCHIVE_BOOKS:any[];
const at='2026-12-17T15:00:00Z';
const recs:Recommendation[]=ARCHIVE_BOOKS.map((b,i)=>({id:'rec-'+b.id,created:at,updated:at,category:'books',group:b.group,title:b.title,creator:b.creator,description:b.description,minutes:b.pages*2,pages:b.pages,year:i===0?1972:null,summary:b.description+' '+b.reason,wiki_url:i===0?'https://en.wikipedia.org/wiki/Invisible_Cities':null,reason:b.reason,related_goals:[],related_interests:['mem-literature'],evidence:[],url:b.source,cover:'Attachments/Covers/'+b.id+'.jpg',verification:{kind:'verified',provider:'openlibrary',external_id:b.id,verified_at:at,media_type:'book'},genres:b.label.split('·').map((x:string)=>x.trim()),pinned:i===1,status:'shown',feedback:''}));
const state:State={...seedState(at),recommendations:recs};
state.memory.push({id:'mem-guess',created:at,updated:at,kind:'pattern',domain:'writing',statement:'Returns to poems about memory and houses in the evening',source:'inferred',profile:'enjoyment',confidence:.3,status:'active',evidence:['Creative/Poems/House.md'],last_confirmed:null,sensitive:false,supersedes:null});
state.accomplishments.push({id:'acc-1',created:at,updated:at,title:'Drew three cups from life',goal_id:'goal-drawing',evidence:[],sensitive:false});
const acts:Activity[]=[
 {id:'act-1',created:at,updated:at,title:'Spend 15 minutes on the difference between an ETF and a mutual fund, then write the distinction in your finance notes.',minutes:15,mode:'learn',energy:'medium',target:null,related_goals:['goal-finance-2027'],evidence:[],sensitive:false,status:'suggested',feedback:''},
 {id:'act-2',created:at,updated:at,title:'Reread the scene where Est finds William’s letter and write three lines of what she does not say aloud.',minutes:15,mode:'make',energy:'low',target:'Creative/Novel/Chapter 3.md',related_goals:['goal-novel'],evidence:['Creative/Novel/Chapter 3.md'],sensitive:false,status:'suggested',feedback:''},
 {id:'act-3',created:at,updated:at,title:'Take 15 minutes away from the screen with a drink, a window or a short walk. Rest counts.',minutes:15,mode:'relax',energy:'low',target:null,related_goals:[],evidence:[],sensitive:false,status:'suggested',feedback:''}];
const log:string[]=(window as any).sbLog=[];
const shelf=()=>state.recommendations.filter(r=>!['finished','hidden','not_interested'].includes(r.status));
let ui:ArchiveUI;
let suggestions:Activity[]=[];
let steps:{goal_id:string;goal:string;step:string;minutes:number|null;why:string}[]=[];
const answer=()=>(window as any).sbAnswer??null;
const port:UIPort={state:()=>state,readOnly:()=>false,working:()=>false,status:()=>'',busy:()=>false,resource:p=>'covers/'+p.split('/').pop(),
 open:(m:Mode)=>{ui.mode=m;ui.render();},settings:()=>log.push('settings'),
 refresh:async()=>{log.push('refresh');},refreshAll:async()=>{log.push('refreshAll');},
 pin:async id=>{const r=recs.find(x=>x.id===id)!;r.pinned=!r.pinned;log.push('pin '+id);},
 feedback:async(id,k,d)=>{const r=recs.find(x=>x.id===id)!;log.push(`feedback ${k} ${d??''}`);if(k==='already_done'){r.status='finished';r.pinned=false;}if(k==='not_interested')r.status='not_interested';if(k==='less_like_this')r.feedback=k;},
 reflect:async()=>{log.push('reflect');},fileNote:async(id,t)=>{log.push('note '+t);return 'Library/Books/'+id+'.md';},goal:async()=>{},
 setAside:async(id,kind)=>{const r=recs.find(x=>x.id===id)!;r.status=kind==='already'?'finished':'not_interested';r.pinned=false;r.aside={kind,at,memory_id:null};log.push(`aside ${id} ${kind}`);},
 restore:async id=>{const r=recs.find(x=>x.id===id)!;delete r.aside;r.status='shown';log.push('restore '+id);},
 talk:async(id,t,h)=>{log.push(`talk ${h.length} ${t}`);return {reply:'Start with the first city and read until one of them stays with you.',noted:/love/i.test(t)?'Loves books built from short pieces':null};},
 seeAlso:(id,kind)=>{const r=recs.find(x=>x.id===id)!;let p=shelf().filter(x=>x.id!==id);if(kind==='shorter')p=p.filter(x=>x.minutes!<r.minutes!).sort((a,b)=>a.minutes!-b.minutes!);return p.slice(0,2);},
 shelf:c=>c==='books'?shelf():[],allowed:()=>true,menu:()=>log.push('menu'),notice:t=>log.push('notice '+t),error:e=>log.push('error '+String(e)),
 firstSteps:()=>steps,suggestFirstSteps:async()=>{steps=state.goals.filter(g=>g.status==='active'&&!g.sensitive&&!g.next_step&&!g.months.length&&!g.plans?.length).slice(0,3).map(g=>({goal_id:g.id,goal:g.title,step:'List the three things '+g.title.toLowerCase()+' should show first, in its note.',minutes:15,why:'Builds on the goal you set.'}));log.push('first steps');},
 acceptFirstStep:async(id,step)=>{const g=state.goals.find(g=>g.id===id)!;g.next_step=step??steps.find(x=>x.goal_id===id)!.step;steps=steps.filter(x=>x.goal_id!==id);log.push('step '+id);},skipFirstStep:id=>{steps=steps.filter(x=>x.goal_id!==id);log.push('skip '+id);},
 proposePlan:async id=>{const g=state.goals.find(g=>g.id===id)!;g.draft_plan=authoredDraft(g);g.plan_state='awaiting_approval';log.push('plan draft');},savePlan:async(id,p)=>{state.goals.find(g=>g.id===id)!.draft_plan=p;},approvePlan:async id=>{const g=state.goals.find(g=>g.id===id)!;g.draft_plan!.approved_at=new Date().toISOString();g.plans=[...(g.plans??[]),g.draft_plan!];g.active_plan_id=g.draft_plan!.id;g.draft_plan=null;g.plan_state='approved';log.push('plan approved');},
 commit:async c=>{for(const x of c)if(x.type==='goal.updated'){const i=state.goals.findIndex(g=>g.id===x.ref);state.goals[i]=x.data.record as any;}log.push('commit '+c.map(x=>x.type).join(','));},prompt:async(t)=>{log.push('prompt '+t);return answer();},confirm:async()=>true,
 openNote:p=>log.push('open '+p),openTarget:t=>log.push('target '+t),learn:async(deep)=>{log.push('learn '+(deep?'deep':'quick'));return {read:2,learned:1,remaining:0};},statistics:()=>null,
 annualPlans:y=>[{path:`Plans/Annual Plans/${y}/Plan.md`,title:`${y} Plan`}],
 suggest:async()=>{suggestions=acts;log.push('suggest');},suggestions:()=>suggestions,nextStatus:()=>'',
 record:async(id,o,f)=>{const a=acts.find(x=>x.id===id)!;a.status=o;a.feedback=f??'';log.push(`record ${o} ${f??''}`);},addToToday:async id=>{const a=acts.find(x=>x.id===id)!;a.status='accepted';a.feedback='added_to_today';log.push('today '+id);}};
ui=new ArchiveUI(document.getElementById('root')!,port,(new URLSearchParams(location.search).get('mode') as Mode)??'discovery');
ui.render();

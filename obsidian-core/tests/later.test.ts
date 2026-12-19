import {describe,it,expect,beforeEach,afterEach} from 'vitest';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {BrainStore} from '../src';
import {ClaudeClient,DEFAULT_MODEL} from '../src/discovery/claude';
import {Catalog} from '../src/discovery/catalog';
import {Library} from '../src/discovery/library';
import {DiscoveryService} from '../src/discovery/service';
import type {Transport,ResponseData} from '../src/discovery/network';
import {Brain,API_VERSION,type NotePort} from '../src/brain';
import {createAPI} from '../src/api';
import {memoryOps,extractable,changedNotes,parseObservations,type ExtractionIndex} from '../src/memory/memory';
import {goalOps,currentObjective,notRevisited,monthlyReview,annualReview} from '../src/goals/goals';
import {parseActivities,appendTask,localSuggestions} from '../src/next/next';

const at='2026-12-17T20:15:00-06:00';
const ok=(text:string):ResponseData=>({status:200,headers:{'content-type':'application/json'},bytes:new TextEncoder().encode(text),text});
let replies:string[]=[];let sent:string[]=[];let online=true;
const web:Transport=async(url,options={})=>{
 if(!online)throw Object.assign(Error('getaddrinfo ENOTFOUND api.anthropic.com'),{code:'ENOTFOUND'});
 if(new URL(url).hostname!=='api.anthropic.com')return {...ok('{}'),status:404};
 sent.push(options.body??'');
 return ok(JSON.stringify({id:'msg_1',type:'message',role:'assistant',model:DEFAULT_MODEL,stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:replies.shift()??'{}'}]}));
};
const notes:Record<string,string>={
 'Creative/Novel/Est and William — Chapter 3.md':'# Chapter 3\nEst waits at the lighthouse while William burns the letters.',
 'Creative/Scene.md':'Fiction: a character named Wren studies a painted map.',
 'Diary/2026-12-01.md':'DIARY_SENTINEL I felt tired today.',
 'Inner Life/Dreams/flood.md':'DREAM_SENTINEL',
 'School & Career/Reading log.md':'Read three chapters of Borges and loved the labyrinths.',
 'Plans/Ideas.md':'Maybe learn shorthand this winter.',
};
let inbox='# Task Inbox\n\n## Capture\n<!-- Add your tasks here. -->\n';
const notePort:NotePort={notes:async()=>Object.entries(notes).map(([p,t],i)=>({path:p,mtime:1000+i,read:async()=>t})),processInbox:async fn=>{inbox=fn(inbox);}};
let index:ExtractionIndex;const indexPort={load:async()=>structuredClone(index),save:async(i:ExtractionIndex)=>{index=structuredClone(i);}};
let vault:string,store:BrainStore,service:DiscoveryService,brain:Brain,secret:string|null;
const vaultPort={exists:async()=>false,read:async()=>'',create:async()=>{},writeBinary:async()=>{},notes:async()=>[],setProperties:async()=>{},process:async()=>{},open:async()=>{}};
async function openBrain(){service=new DiscoveryService(store,new ClaudeClient(()=>({getSecret:()=>secret,setSecret:()=>{}}),()=>'',web),new Catalog(vaultPort,web),new Library(vaultPort));await service.load();brain=new Brain(service,notePort,indexPort);return brain;}
beforeEach(async()=>{
 vault=await fs.mkdtemp(path.join(os.tmpdir(),'second-brain-later-'));await fs.cp(new URL('../test-vault/',import.meta.url),vault,{recursive:true});
 store=new BrainStore(vault,randomUUID());await store.initialize(at);
 replies=[];sent=[];online=true;secret='sk-test';index={schema_version:1,notes:{}};inbox='# Task Inbox\n\n## Capture\n<!-- Add your tasks here. -->\n';
 await openBrain();
});
afterEach(async()=>{service.dispose();await fs.rm(vault,{recursive:true,force:true});});
const readJSON=async(p:string)=>JSON.parse(await fs.readFile(path.join(vault,'Personal System',p),'utf8'));

describe('memory',()=>{
 it('confirms a guess only through confirm, and an edit never promotes it',async()=>{
  await brain.commit([{type:'observation',ref:null,data:{statement:'Seems drawn to maps and labyrinths',domain:'literature',confidence:.3,sensitive:false,evidence:['School & Career/Reading log.md']}}]);
  let guess=brain.memory().find(m=>m.source==='inferred')!;expect(guess.evidence).toContain('School & Career/Reading log.md');
  await brain.commit([memoryOps.edit(guess,'Drawn to labyrinths in fiction')]);
  guess=brain.memory().find(m=>m.id===guess.id)!;expect(guess.source).toBe('inferred');expect(guess.statement).toBe('Drawn to labyrinths in fiction');
  await brain.commit([{type:'memory.updated',ref:guess.id,data:{record:{...guess,source:'explicit'},confirmed:false}}]);
  expect(brain.memory().find(m=>m.id===guess.id)!.source).toBe('inferred');
  await brain.commit([memoryOps.confirm(guess)]);
  const confirmed=brain.memory().find(m=>m.id===guess.id)!;expect(confirmed.source).toBe('explicit');expect(confirmed.confidence).toBe(1);
 });
 it('teaches a preference in plain words and deletion removes it from every output',async()=>{
  await brain.commit([memoryOps.teach('Loves long walks through old cities','travel','enjoyment','preference')]);
  const m=brain.memory().find(x=>x.statement==='Loves long walks through old cities')!;
  expect(m).toMatchObject({kind:'preference',source:'explicit',domain:'travel'});
  expect(JSON.stringify(await readJSON('Context/context.json'))).toContain('long walks');
  await brain.commit([memoryOps.remove(m)]);
  expect(brain.memory().some(x=>x.id===m.id)).toBe(false);
  for(const f of ['Context/context.json','Memory/memory.json','Discovery/history.json'])expect(JSON.stringify(await readJSON(f))).not.toContain('long walks');
  expect((await readJSON('Memory/memory.json')).suppressed_statements.every((x:string)=>x.startsWith('sha256:'))).toBe(true);
  expect(await fs.readFile(path.join(vault,'Personal System/Memory/About Me.md'),'utf8')).not.toContain('long walks');
  await brain.commit([{type:'observation',ref:null,data:{statement:'Loves long walks through old cities',domain:'travel',confidence:.3,sensitive:false}}]);
  expect(brain.memory().some(x=>x.statement==='Loves long walks through old cities')).toBe(false);
 });
 it('marks a record temporary or paused without losing it, and awareness topics stay',async()=>{
  const m=brain.memory().find(x=>x.profile==='awareness')!;
  await brain.commit([memoryOps.status(m,'paused')]);
  expect(brain.memory().find(x=>x.id===m.id)!.status).toBe('paused');
 });
});

describe('extraction',()=>{
 it('never reads excluded or fiction folders',()=>{
  const s=brain.state.settings;
  expect(extractable('Diary/2026-12-01.md',s)).toBe(false);expect(extractable('Inner Life/Dreams/flood.md',s)).toBe(false);
  expect(extractable('Creative/Scene.md',s)).toBe(false);expect(extractable('School & Career/Reading log.md',s)).toBe(true);
 });
 it('is incremental by content hash and sends excerpts of permitted notes only',async()=>{
  replies.push(JSON.stringify({observations:[{statement:'Seems to enjoy Borges and labyrinths',domain:'literature',confidence:.9,evidence:['School & Career/Reading log.md']},{statement:'Writes in a diary',domain:'x',confidence:.3,evidence:['Diary/2026-12-01.md']}]}));
  const first=await brain.learn();
  expect(first).toEqual({read:2,learned:1,remaining:0});
  expect(sent.join('')).not.toMatch(/DIARY_SENTINEL|DREAM_SENTINEL|Wren|lighthouse/);
  const guess=brain.memory().find(m=>m.statement.includes('Borges and labyrinths'))!;
  expect(guess).toMatchObject({source:'inferred',confidence:.45});
  expect(await brain.learn()).toEqual({read:0,learned:0,remaining:0});expect(sent).toHaveLength(1);
  notes['Plans/Ideas.md']='Maybe learn shorthand and Rubik’s cube this winter.';
  replies.push('{"observations":[]}');
  expect(await brain.learn()).toEqual({read:1,learned:0,remaining:0});
  expect(sent[1]).toContain('Rubik');expect(sent[1]).not.toContain('loved the labyrinths');
  notes['Plans/Ideas.md']='Maybe learn shorthand this winter.';
 });
 it('drops observations that cite unsent paths or repeat known statements',()=>{
  const out=parseObservations(JSON.stringify({observations:[{statement:'A',domain:'d',evidence:['Diary/x.md']},{statement:'Known thing',domain:'d',evidence:['a.md']},{statement:'New thing',domain:'Lit!',confidence:.2,evidence:['a.md']}]}),new Set(['a.md']),new Set(['known thing']));
  expect(out).toEqual([{statement:'New thing',domain:'lit',confidence:.2,evidence:['a.md'],sensitive:false,kind:'pattern',profile:'enjoyment'}]);
 });
 it('changedNotes skips unchanged hashes',async()=>{
  const list=[{path:'Plans/a.md',read:async()=>'x'}];const first=await changedNotes(list,{schema_version:1,notes:{}},brain.state.settings,5);
  expect(first).toHaveLength(1);expect(await changedNotes(list,{schema_version:1,notes:{'Plans/a.md':first[0].hash}},brain.state.settings,5)).toHaveLength(0);
 });
});

describe('goals',()=>{
 it('shows the 2027 journey as upcoming and the right month once it begins',()=>{
  const g=brain.goals().find(x=>x.id==='goal-finance-2027')!;
  expect(currentObjective(g,new Date(2026,11,17))!.label).toBe('Begins January 2027');
  const march=currentObjective(g,new Date(2027,2,4))!;expect(march.upcoming).toBe(false);expect(march.month.month).toBe(3);
  expect(currentObjective(g,new Date(2028,0,1))).toBeNull();
 });
 it('keeps accomplishments after the goal is edited and deleted',async()=>{
  const g=brain.goals().find(x=>x.title==='Finish the fanfiction')!;
  await brain.commit([goalOps.progress(g,'Posted the last chapter',true)]);
  expect(brain.state.accomplishments.some(a=>a.title==='Finish the fanfiction')).toBe(true);
  await brain.commit([goalOps.update(brain.goals().find(x=>x.id===g.id)!,{title:'Renamed'})]);
  await brain.commit([goalOps.remove(g)]);
  expect(brain.goals().some(x=>x.id===g.id)).toBe(false);
  expect(brain.state.accomplishments.some(a=>a.title==='Finish the fanfiction')).toBe(true);
  expect(await fs.readFile(path.join(vault,'Personal System/Goals/Accomplishments.md'),'utf8')).toContain('Finish the fanfiction');
 });
 it('creates goals and changes hobby status, and never lists sensitive goals as not revisited',async()=>{
  await brain.commit([goalOps.create('Learn watercolor','learning')]);
  expect(brain.goals().find(g=>g.title==='Learn watercolor')).toMatchObject({type:'learning',status:'active'});
  const h=brain.state.hobbies[0];await brain.commit([goalOps.hobby(h,'paused_on_purpose')]);
  expect(brain.state.hobbies[0].status).toBe('paused_on_purpose');
  const later=notRevisited(brain.state,new Date(Date.now()+90*86_400_000));
  expect(later.length).toBeGreaterThan(0);expect(later.some(x=>x.id==='goal-healthcare')).toBe(false);
 });
 it('reviews compare what was said, done and changed',async()=>{
  const g=brain.goals().find(x=>x.id==='goal-finance-2027')!;
  await brain.commit([goalOps.learned(g,1,'Where my paycheck goes')]);
  const jan=monthlyReview(brain.state,2027,1);
  expect(jan.said.some(s=>s.startsWith('2027 Financial Literacy, January'))).toBe(true);
  expect(jan.did).toContain('Learned (January): Where my paycheck goes');
  const year=annualReview(brain.state,2026);expect(year.said.some(s=>s.startsWith('You said:'))).toBe(true);
  expect(JSON.stringify(year)).not.toMatch(/health care/i);
 });
});

describe('what next',()=>{
 it('keeps concrete activities and drops invented targets and goals',()=>{
  const req={minutes:15 as const,mode:'learn' as const,energy:null};
  const out=parseActivities(JSON.stringify({activities:[
   {title:'Spend 15 minutes on the difference between an ETF and a mutual fund, then write it down.',minutes:90,mode:'learn',target:'Diary/x.md',related_goals:['goal-finance-2027','goal-fake'],evidence:['Creative/a.md']},
   {title:'Too short'}]}),req,new Set(['Creative/a.md']),new Set(),new Set(['goal-finance-2027']));
  expect(out).toEqual([{title:'Spend 15 minutes on the difference between an ETF and a mutual fund, then write it down.',minutes:15,mode:'learn',energy:null,target:null,related_goals:['goal-finance-2027'],evidence:['Creative/a.md']}]);
 });
 it('reads real project notes and never sends private ones',async()=>{
  replies.push(JSON.stringify({activities:[{title:'Spend 30 minutes rewriting the lighthouse scene where Est waits while William burns the letters.',minutes:30,mode:'make',target:'Creative/Novel/Est and William — Chapter 3.md',related_goals:['goal-novel'],evidence:['Creative/Novel/Est and William — Chapter 3.md']}]}));
  const acts=await brain.suggest({minutes:30,mode:'make',energy:'medium'});
  expect(sent[0]).toContain('lighthouse');expect(sent[0]).not.toMatch(/DIARY_SENTINEL|DREAM_SENTINEL/);
  expect(acts[0]).toMatchObject({status:'suggested',target:'Creative/Novel/Est and William — Chapter 3.md',related_goals:['goal-novel']});
  expect((await readJSON('Activities/history.json')).items.some((a:{id:string})=>a.id===acts[0].id)).toBe(true);
 });
 it('falls back to the user’s own plans offline, without guilt language',async()=>{
  online=false;
  const acts=await brain.suggest({minutes:15,mode:'surprise',energy:null});
  expect(acts.length).toBeGreaterThan(0);expect(brain.nextStatus).toMatch(/Offline/);
  for(const a of acts)expect(a.title).not.toMatch(/should|behind|finally|streak/i);
  expect(localSuggestions(brain.state,{minutes:5,mode:'relax',energy:null,now:new Date()}).every(a=>a.mode==='relax')).toBe(true);
 });
 it('adds to today in the deskpet format, once, and logs every outcome',async()=>{
  online=false;const [a,b]=await brain.suggest({minutes:15,mode:'surprise',energy:null});
  await brain.addToToday(a.id);await brain.addToToday(a.id);
  expect(inbox.split('\n').filter(l=>l==='- [ ] '+a.title)).toHaveLength(1);
  expect(inbox.indexOf('- [ ] ')).toBeGreaterThan(inbox.indexOf('<!-- Add your tasks here. -->'));
  if(b){await brain.record(b.id,'dismissed','not_today');expect(brain.state.activities.find(x=>x.id===b.id)!.status).toBe('dismissed');}
  expect(brain.state.activities.find(x=>x.id===a.id)!.status).toBe('accepted');
  expect(appendTask('no marker','Read')).toBe('no marker\n\n- [ ] Read\n');
 });
 it('respects the pause switch',async()=>{
  await brain.commit([{type:'settings.updated',ref:null,data:{settings:{...brain.state.settings,paused:true}}}]);
  await expect(brain.suggest({minutes:15,mode:'surprise',energy:null})).rejects.toThrow(/paused/);expect(sent).toHaveLength(0);
 });
});

describe('plugin API',()=>{
 it('is versioned, frozen and complete',()=>{
  const api=createAPI(brain);
  expect(api.version).toBe(API_VERSION);expect(Object.isFrozen(api)).toBe(true);
  for(const k of ['getContext','getGoals','getCurrentObjectives','getShelf','refreshShelf','pin','sendFeedback','suggestActivities','recordActivity','getMemory','updateMemory','on'])expect(typeof (api as any)[k]).toBe('function');
 });
 it('filters sensitive goals and private evidence, and returns copies',async()=>{
  await brain.commit([{type:'observation',ref:null,data:{statement:'Dreams about water',domain:'dreams',confidence:.2,sensitive:false,evidence:['Inner Life/Dreams/flood.md']}}]);
  const api=createAPI(brain);
  expect(api.getGoals().some(g=>g.id==='goal-healthcare')).toBe(false);
  expect(api.getMemory().some(m=>m.statement==='Dreams about water')).toBe(false);
  expect(JSON.stringify(api.getContext())).not.toMatch(/health care|Dreams about water/i);
  api.getGoals()[0].title='mutated';expect(brain.goals().some(g=>g.title==='mutated')).toBe(false);
  expect(api.getCurrentObjectives()[0].label).toMatch(/2027/);
 });
 it('updates memory without ever promoting an inference',async()=>{
  await brain.commit([{type:'observation',ref:null,data:{statement:'Seems to like maps',domain:'geography',confidence:.3,sensitive:false,evidence:['Plans/Ideas.md']}}]);
  const api=createAPI(brain),pending=brain.memory().find(m=>m.statement==='Seems to like maps')!;
  // Unreviewed guesses never leave the plugin, so the API can neither see nor edit them.
  expect(api.getMemory().some(m=>m.id===pending.id)).toBe(false);
  await expect(api.updateMemory({id:pending.id,statement:'x'})).rejects.toThrow(/Unknown/);
  const g=api.getMemory()[0];
  await api.updateMemory({id:g.id,statement:'Likes old maps',status:'temporary',source:'explicit'} as any);
  expect(brain.memory().find(m=>m.id===g.id)).toMatchObject({statement:'Likes old maps',status:'temporary',source:g.source});
  await expect(api.updateMemory({id:'mem-nope'})).rejects.toThrow(/Unknown/);
 });
 it('records activities and rejects bad input',async()=>{
  online=false;const api=createAPI(brain);const events:unknown[]=[];const off=api.on('activities',p=>events.push(p));
  const acts=await api.suggestActivities({minutes:15});expect(events.length).toBe(1);
  await api.recordActivity(acts[0].id,'completed','loved_it');expect(brain.state.activities.find(a=>a.id===acts[0].id)!.status).toBe('completed');
  off();await expect(api.suggestActivities({minutes:7 as any})).rejects.toThrow(TypeError);
  expect(()=>api.getShelf('cats' as any)).toThrow(TypeError);await expect(api.pin('rec-nope')).rejects.toThrow(/Unknown/);
 });
});

describe('companion prepared pool',()=>{
 it('prepares diverse concrete choices without AI, preserves them on reopen, and learns from dismissals',async()=>{
  await brain.preparePool();const first=await store.readContext();expect(sent).toHaveLength(0);expect(first.what_next.length).toBeGreaterThanOrEqual(3);
  expect(new Set(first.what_next.map(a=>a.lane))).toEqual(new Set(['curiosity','discovery']));
  expect(first.what_next.some(a=>a.lane==='goal')).toBe(false); // no unapproved goal work
  await openBrain();await brain.preparePool();expect((await store.readContext()).what_next).toEqual(first.what_next);
  const gone=first.what_next[0];await brain.record(gone.id,'dismissed');await brain.preparePool();
  expect((await store.readContext()).what_next.some(a=>a.title===gone.title)).toBe(false);
  expect(brain.memory().some(m=>m.source==='feedback'&&m.statement==='Not today: '+gone.title)).toBe(true);
  await service.configure({...service.state.settings,paused:true});await brain.preparePool();expect((await store.readContext()).what_next).toEqual([]);expect(sent).toHaveLength(0);
 });
});

import {describe,it,expect,beforeEach,afterEach} from 'vitest';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ulid} from 'ulid';
import {BrainStore,stateFiles,seedState,validate,consolidate,contextFor,excerpts,permitted,shouldSuggest,verify,verifiedCandidates,importConfirmed,confirmedLines,type BrainEvent,type Activity,type Recommendation} from '../src';
const at='2026-12-17T20:15:00-06:00';
const later='2026-12-18T20:15:00-06:00';
function event(type:string,ref:string|null,data:Record<string,unknown>={},time=at,app:BrainEvent['app']='obsidian'):BrainEvent{return {schema_version:1,id:ulid(),app,type,ref,at:time,data};}
function activity():Activity{return {id:'act-test',created:at,updated:at,title:'Draw three shapes for five minutes',minutes:5,mode:'make',energy:'low',target:'Creative/Scene.md',related_goals:[],evidence:['Creative/Scene.md'],sensitive:false,status:'suggested',feedback:''};}
function rec(id='rec-test'):Recommendation{return {id,created:at,updated:at,category:'skills',group:'interests',title:'Five-minute shape study',creator:'',description:'Draw a circle and two variations.',minutes:5,reason:'Connects to your drawing interest.',related_goals:[],related_interests:['mem-drawing'],evidence:[],url:null,cover:null,verification:{kind:'authored',provider:'Second Brain',external_id:null,verified_at:at,media_type:null},pinned:false,status:'shown',feedback:''};}
const shelf=(items:Recommendation[],replace_ids:string[]=[])=>event('shelf.refreshed',null,{category:'skills',items,replace_ids});
let vault:string,store:BrainStore,id:string;
beforeEach(async()=>{vault=await fs.mkdtemp(path.join(os.tmpdir(),'second-brain-test-'));await fs.cp(new URL('../test-vault/',import.meta.url),vault,{recursive:true});id=randomUUID();store=new BrainStore(vault,id);await store.initialize(at);});
afterEach(async()=>{await fs.rm(vault,{recursive:true,force:true});});
describe('schemas and seeds',()=>{
 it('validates every seed output and all twelve finance months',()=>{const s=seedState(at);validate('seed-file',{schema_version:1,state:s});const files=stateFiles(s,{schema_version:1,events:{},deferred:[],rejected:{},generation:0},at);expect(Object.keys(files)).toHaveLength(8);expect(s.goals[0].months).toHaveLength(12);expect(s.goals[0].months.every(m=>m.deliverable&&m.resources.length&&m.exercises.length&&m.what_i_learned==='')).toBe(true);});
 it('rejects missing version, bad id, bad dates and unknown properties',()=>{const e=event('observation',null,{statement:'A guess',domain:'art',confidence:.2,sensitive:false});for(const bad of [{...e,schema_version:undefined},{...e,id:'bad'},{...e,at:'yesterday'},{...e,secret:'no'}])expect(()=>validate('event',bad)).toThrow();});
 it('does not permit inferred observations above low confidence or internal app impersonation',()=>{expect(()=>validate('event',event('observation',null,{statement:'A guess',domain:'art',confidence:.9,sensitive:false}))).toThrow();expect(()=>validate('event',event('memory.deleted','mem-drawing',{},at,'muse'))).toThrow();});
 it('retains awareness despite negative engagement',()=>{const s=seedState(at);expect(consolidate(s,[]).state.memory.find(m=>m.id==='mem-finance')?.profile).toBe('awareness');});
});
describe('events and recovery',()=>{
 it('deduplicates completion events and remains byte-stable on a second run',async()=>{const a=activity(),s=event('activity.suggested',a.id,{activity:a}),done=event('activity.completed',a.id,{feedback:'loved_it'},later);await store.append(s);await store.append(done);await store.append(done);await store.run(later);const first=await fs.readFile(path.join(store.root,'Context/context.json'),'utf8');expect((await store.readState()).accomplishments).toHaveLength(1);expect((await store.run()).changed).toBe(false);expect(await fs.readFile(path.join(store.root,'Context/context.json'),'utf8')).toBe(first);});
 it('handles out-of-order arrival and producer clock skew for activities',async()=>{const a=activity();await store.append(event('activity.completed',a.id,{feedback:'done'},at,'restie-deskpet'));await store.run(at);await store.append(event('activity.suggested',a.id,{activity:a},later,'obsidian-deskpet'));await store.run(later);expect((await store.readState()).activities[0].status).toBe('completed');});
 it('accepts two apps writing concurrently',async()=>{await Promise.all([store.append(event('preference.stated',null,{statement:'Enjoys ink',domain:'art',profile:'enjoyment',supersedes:null,sensitive:false},at,'restie-deskpet')),store.append(event('preference.stated',null,{statement:'Enjoys maps',domain:'world',profile:'enjoyment',supersedes:null,sensitive:false},at,'obsidian-deskpet'))]);await store.run(at);expect((await store.readState()).memory).toHaveLength(16);});
 it('replays a transaction after an injected crash without duplicate effects',async()=>{await store.append(event('goal.progress','goal-finance-2027',{progress:'Finished a reflection',completed:true}));const broken=new BrainStore(vault,id,2);await expect(broken.run(at)).rejects.toThrow('Injected crash');await store.run(at);expect((await store.readState()).accomplishments).toHaveLength(1);await expect(fs.access(path.join(store.root,'System/transaction.json'))).rejects.toThrow();});
 it('preserves previous context until an interrupted transaction finishes',async()=>{const before=await store.readContext();await store.append(event('hobby.status_changed','hobby-1',{status:'paused_on_purpose'}));await expect(new BrainStore(vault,id,3).run(at)).rejects.toThrow();expect(await store.readContext()).toEqual(before);await store.run(at);expect((await store.readContext()).hobbies[0].status).toBe('paused_on_purpose');});
 it('keeps malformed events on disk without applying them',async()=>{const dir=path.join(store.root,'Events/muse/2026-12-17');await fs.mkdir(dir);await fs.writeFile(path.join(dir,'bad.json'),'{');await store.run(at);expect(await fs.readFile(path.join(dir,'bad.json'),'utf8')).toBe('{');expect(JSON.parse(await fs.readFile(path.join(store.root,'Events/processed.json'),'utf8')).rejected).toHaveProperty('Events/muse/2026-12-17/bad.json');});
 it('rejects changed immutable events and preserves committed context',async()=>{const e=event('hobby.status_changed','hobby-1',{status:'dormant'});await store.append(e);await store.run(at);const old=await store.readContext();await fs.writeFile(path.join(store.root,`Events/obsidian/2026-12-17/${e.id}.json`),JSON.stringify({...e,data:{status:'active'}}));await expect(store.run(at)).rejects.toThrow('Committed event missing or changed');expect(await store.readContext()).toEqual(old);});
 it('prevents event replacement and ignores temp publications',async()=>{const e=event('activity.dismissed','act-unknown',{feedback:'later'});await store.append(e);await expect(store.append({...e,data:{feedback:'changed'}})).rejects.toThrow('collision');await fs.writeFile(path.join(store.root,'Events/obsidian/2026-12-17/incomplete.tmp'),'{');await store.run(at);});
 it('retains accomplishments after goal deletion',async()=>{await store.append(event('goal.progress','goal-finance-2027',{progress:'Reflection complete',completed:true}));await store.append(event('goal.deleted','goal-finance-2027',{},later));await store.run(later);const s=await store.readState();expect(s.goals.some(g=>g.id==='goal-finance-2027')).toBe(false);expect(s.accomplishments).toHaveLength(1);});
});
describe('external producer files',()=>{
 it('consolidates a hand-written valid event on the next run',async()=>{
  const e=event('hobby.status_changed','hobby-1',{status:'paused_on_purpose'},at,'muse');
  const dir=path.join(store.root,'Events/muse/2026-12-17');await fs.mkdir(dir);
  await fs.writeFile(path.join(dir,e.id+'.json'),JSON.stringify(e));
  await new BrainStore(vault,id).run(at);expect((await store.readState()).hobbies[0].status).toBe('paused_on_purpose');
 });
 it('excludes conflicting ids first arriving from two apps',async()=>{
  const a=event('hobby.status_changed','hobby-1',{status:'dormant'},at,'muse');
  const b={...a,app:'restie-deskpet' as const,data:{status:'active'}};
  await Promise.all([store.append(a),store.append(b)]);await store.run(at);
  expect((await store.readState()).hobbies[0].status).toBe('curious');
  const processed=JSON.parse(await fs.readFile(path.join(store.root,'Events/processed.json'),'utf8'));
  expect(Object.keys(processed.rejected)).toHaveLength(1);expect(processed.events[a.id]).toBeUndefined();
 });
});
describe('calendar rollover',()=>{
 it('updates current objectives in a new month without refreshing shelves',async()=>{await store.run('2027-01-15T12:00:00Z');expect((await store.readContext()).current_objectives[0].month.month).toBe(1);await store.run('2027-02-15T12:00:00Z');expect((await store.readContext()).current_objectives[0].month.month).toBe(2);expect((await store.readState()).shelves.books).toEqual([]);});
});
describe('writer ownership and backups',()=>{
 it('makes another desktop read-only, but permits producer events',async()=>{const reader=new BrainStore(vault,randomUUID());expect(await reader.isWriter()).toBe(false);await expect(reader.initialize(at)).rejects.toThrow('Read-only');await expect(reader.run()).rejects.toThrow('Read-only');await expect(reader.event('memory.deleted','mem-drawing',{})).rejects.toThrow('Read-only');await reader.append(event('activity.dismissed','act-unknown',{feedback:'later'},at,'muse'));expect((await reader.readContext()).schema_version).toBe(1);});
 it('transfers ownership explicitly and invalidates the previous writer',async()=>{const next=randomUUID();await store.transferOwnership(id,next);expect(await store.isWriter()).toBe(false);expect(await new BrainStore(vault,next).isWriter()).toBe(true);});
 it('makes a complete dated backup before migrations',async()=>{const dest=await store.backupBeforeMigration(at);expect(JSON.parse(await fs.readFile(path.join(dest,'manifest.json'),'utf8')).complete).toBe(true);expect(JSON.parse(await fs.readFile(path.join(dest,'Memory/memory.json'),'utf8')).records).toHaveLength(14);});
 it('rejects a symlinked canonical target',async()=>{const target=path.join(store.root,'Context/context.json');await fs.unlink(target);await fs.symlink(path.join(vault,'Diary/private.md'),target);await expect(store.readContext()).rejects.toThrow('Symlinks');});
});
describe('privacy and explicit requests',()=>{
 it('never sends excluded note bodies into excerpts',()=>{const s=seedState(at).settings;const notes=['Diary/private.md','Inner Life/private.md','Records/private.md','Archive/private.md','copilot/private.md','Attachments/private.md','Plans/Annual Plans/2026/Becoming.md'].map(path=>({path,text:'PRIVATE_SENTINEL'}));expect(JSON.stringify(excerpts([...notes,{path:'Creative/Scene.md',text:'Fiction excerpt'}],s))).not.toContain('PRIVATE_SENTINEL');});
 it('requires Becoming per-note external opt-in and never exports it to pets',()=>{const s=seedState(at);const p='Plans/Annual Plans/2026/Becoming.md';expect(permitted(p,s.settings)).toBe(false);s.settings.external_note_opt_ins.push(p);expect(permitted(p,s.settings)).toBe(true);expect(permitted(p,s.settings,'snapshot')).toBe(false);expect(JSON.stringify(contextFor(s,at,0))).not.toContain('Becoming');});
 it('blocks excluded provenance and sensitive goals in context, including indirect recommendations',()=>{const s=seedState(at);s.memory[0].evidence=['Diary/private.md'];s.memory[0].statement='DIARY_SENTINEL';s.activities=[{...activity(),evidence:['Records/private.md'],title:'RECORD_SENTINEL'}];s.recommendations=[{...rec(),pinned:true,related_goals:['goal-becoming'],title:'BECOMING_SENTINEL'}];const text=JSON.stringify(contextFor(s,at,0));for(const term of ['DIARY_SENTINEL','RECORD_SENTINEL','BECOMING_SENTINEL','goal-healthcare'])expect(text).not.toContain(term);});
 it('rejects traversal, hidden and case-variant excluded paths',()=>{const s=seedState(at).settings;for(const p of ['../Diary/private.md','DIARY/private.md','.obsidian/config','C:\\secret.md','/absolute.md'])expect(permitted(p,s)).toBe(false);});
 it('has no unsolicited suggestions; pause suppresses prompts and the pool',()=>{const s=seedState(at);expect(shouldSuggest(false,s.settings)).toBe(false);expect(shouldSuggest(true,s.settings)).toBe(true);s.settings.paused=true;s.activities=[activity()];expect(excerpts([{path:'Creative/Scene.md',text:'ok'}],s.settings)).toEqual([]);expect(contextFor(s,at,0).what_next).toEqual([]);expect(shouldSuggest(true,s.settings)).toBe(false);});
});
describe('memory and shelf stability',()=>{
 it('imports only confirmed lines and does not edit the shared note',async()=>{const p=path.join(vault,'Home/Interests.md'),before=await fs.readFile(p,'utf8');expect(confirmedLines(before)).toEqual(['drawing']);expect(await importConfirmed(store,before,at)).toBe(1);expect(await importConfirmed(store,before,later)).toBe(0);expect(await fs.readFile(p,'utf8')).toBe(before);});
 it('deletes memory from projections and prevents resurrection by imports',async()=>{const text=await fs.readFile(path.join(vault,'Home/Interests.md'),'utf8');await importConfirmed(store,text,at);const m=(await store.readState()).memory.find(m=>m.id.startsWith('mem-import'))!;await store.event('memory.deleted',m.id,{},'obsidian',later);await store.run(later);expect(await importConfirmed(store,text,later)).toBe(0);expect(JSON.stringify(await store.readContext())).not.toContain(m.id);expect(await fs.readFile(path.join(store.root,'Memory/About Me.md'),'utf8')).not.toContain('- drawing —');});
 it('requires confirmation to promote an inference',()=>{const s=seedState(at);s.memory[0].source='inferred';const e=event('memory.updated',s.memory[0].id,{record:{...s.memory[0],source:'explicit'},confirmed:false});const r=consolidate(s,[e]);expect(r.state.memory[0].source).toBe('inferred');expect(r.rejected[e.id]).toBe('confirmation required');});
 it('retirement preserves a superseded statement',()=>{const s=seedState(at),e=event('preference.stated',null,{statement:'A new preference',domain:'art',profile:'enjoyment',supersedes:'mem-drawing',sensitive:false});const next=consolidate(s,[e]).state;expect(next.memory.find(m=>m.id==='mem-drawing')?.status).toBe('retired');expect(next.memory.find(m=>m.id==='mem-'+e.id)?.supersedes).toBe('mem-drawing');});
 it('shelves survive reopen unchanged and pinned cards survive refresh',async()=>{const r=rec();await store.append(shelf([r]));await store.append(event('recommendation.pinned',r.id,{pinned:true},later));await store.run(later);const reopened=new BrainStore(vault,id);expect((await reopened.readState()).shelves.skills).toEqual([r.id]);await reopened.run();expect((await reopened.readState()).shelves.skills).toEqual([r.id]);const second={...rec('rec-second'),title:'A different exercise'};await store.append({...shelf([second],[r.id]),at:'2026-12-20T00:00:00Z'});await store.run();expect((await store.readState()).shelves.skills).toEqual([r.id,second.id]);});
 it.each(['hide','not_interested','already_done'])('never reintroduces %s items',async(kind)=>{const r=rec();await store.append(shelf([r]));await store.append(event('recommendation.feedback',r.id,{kind},later));await store.append({...shelf([{...r,id:'rec-new-id'}]),at:'2026-12-20T00:00:00Z'});await store.run();expect((await store.readState()).shelves.skills).toEqual([]);});
 it('redacts derived cards after source-memory deletion without losing history ids',async()=>{await store.append(shelf([rec()]));await store.append(event('memory.deleted','mem-drawing',{},later));await store.run(later);const s=await store.readState();expect(s.shelves.skills).toEqual([]);expect(s.recommendations[0].id).toBe('rec-test');expect(s.recommendations[0].title).toBe('Removed after memory deletion');expect(JSON.stringify(await store.readContext())).not.toContain('mem-drawing');});
});
describe('verification',()=>{
 const mock=(body:any,status=200)=>async()=>({status,json:async()=>body});
 it('drops unverifiable books and title mismatches',async()=>{const c={category:'books' as const,title:'Invisible Cities',provider:'openlibrary',external_id:'9780156453806'};expect(await verify(c,mock({title:'Another title'}))).toBeNull();expect(await verifiedCandidates([c],mock({},404))).toEqual([]);expect(await verify(c,mock({title:'Invisible Cities'}))).toMatchObject({kind:'verified',media_type:'book'});});
 it('accepts authored categories without network or external ids',async()=>{expect(await verify({category:'creative_prompts',title:'Draw a doorway'},async()=>{throw Error('Must not fetch');})).toMatchObject({kind:'authored',external_id:null});});
 it('requires resolving known-provider course URLs and blocks arbitrary redirects',async()=>{expect(await verify({category:'courses',title:'Class',url:'https://unknown.example/class'},mock({}))).toBeNull();expect(await verify({category:'essays',title:'Essay',url:'https://aeon.co/essays/example'},mock({},404))).toBeNull();expect(await verify({category:'courses',title:'Class',url:'https://ocw.mit.edu/courses/'},mock({}))).toMatchObject({kind:'verified'});expect(await verify({category:'courses',title:'Class',url:'https://ocw.mit.edu/courses/'},async()=>({status:302,json:async()=>({}),headers:{get:()=> 'http://127.0.0.1/'}}))).toBeNull();});
 it('verifies GitHub repos: exists, public, not archived, exact name',async()=>{
  const repo={full_name:'karpathy/nanoGPT',name:'nanoGPT',private:false,archived:false,disabled:false};
  const c={category:'repos' as const,title:'nanoGPT',provider:'github',external_id:'karpathy/nanoGPT'};
  expect(await verify(c,mock(repo))).toMatchObject({kind:'verified',provider:'github',external_id:'karpathy/nanoGPT'});
  expect(await verify(c,mock(repo,404))).toBeNull();
  expect(await verify(c,mock({...repo,archived:true}))).toBeNull();
  expect(await verify({...c,title:'Invented tool'},mock(repo))).toBeNull();
  expect(await verify({...c,external_id:'../../etc'},async()=>{throw Error('Must not fetch');})).toBeNull();
 });
 it('verifies tools through Wikidata and rejects people and companies',async()=>{
  const data=(cls:string)=>({entities:{Q1:{labels:{en:{value:'Raspberry Pi'}},claims:{P31:[{mainsnak:{datavalue:{value:{id:cls}}}}]}}}});
  const c={category:'tools' as const,title:'Raspberry Pi',provider:'wikidata',external_id:'Q1'};
  expect(await verify(c,mock(data('Q5838316')))).toMatchObject({kind:'verified',provider:'wikidata'});
  expect(await verify(c,mock(data('Q5')))).toBeNull();expect(await verify(c,mock(data('Q783794')))).toBeNull();
  expect(await verify({...c,provider:'authored'},mock(data('Q5838316')))).toBeNull();
 });
 it('keeps AI workflows authored and only links official docs',async()=>{
  expect(await verify({category:'ai_workflows',title:'Ask for a rubric first'},async()=>{throw Error('Must not fetch');})).toMatchObject({kind:'authored'});
  expect(await verify({category:'ai_workflows',title:'Prompt caching',url:'https://docs.claude.com/en/docs/build-with-claude/prompt-caching'},mock({}))).toMatchObject({kind:'verified',provider:'docs.claude.com'});
  expect(await verify({category:'ai_workflows',title:'Hype',url:'https://random-blog.example/ai'},mock({}))).toBeNull();
 });
 it('sets movie/show type from Wikidata assertions',async()=>{const candidate={category:'films' as const,title:'Example',provider:'wikidata',external_id:'Q123'};const data=(id:string)=>({entities:{Q123:{labels:{en:{value:'Example'}},claims:{P31:[{mainsnak:{datavalue:{value:{id}}}}]}}}});expect(await verify(candidate,mock(data('Q5398426')))).toMatchObject({media_type:'show'});expect(await verify(candidate,mock(data('Q5')))).toBeNull();});
});

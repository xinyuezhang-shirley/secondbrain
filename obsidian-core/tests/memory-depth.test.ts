import {it,expect,vi} from 'vitest';
import {seedState} from '../src/seeds';
import {librarySignals,extractable,parseObservations,learnFromNotes} from '../src/memory/memory';
import {consolidate} from '../src/reducer';
import type {ClaudeClient} from '../src/discovery/claude';
const at='2026-12-18T18:00:00Z';
const book=(title:string,author:string,genres:string[],extra='')=>`---\ntype: book\ntitle: ${title}\nauthor: ${author}\nrating: null\ngenres:\n${genres.map(g=>'- '+g).join('\n')}\n${extra}---\nREVIEW_BODY_TEXT`;
it('derives guesses from book properties only, never from note text or private folders',async()=>{
 const s=seedState(at);
 const notes=[
  {path:'Creative/长评/On Grapes of Wrath.md',read:async()=>book('The Grapes of Wrath','John Steinbeck',['literary-fiction','historical-fiction'])},
  {path:'Creative/长评/On Pride and Prejudice.md',read:async()=>book('Pride and Prejudice','Jane Austen',['literary-fiction','romance'])},
  {path:'Creative/长评/On East of Eden.md',read:async()=>book('East of Eden','John Steinbeck',['literary-fiction'])},
  {path:'Diary/Books I hid.md',read:async()=>{throw Error('Diary must not be read');}},
  {path:'Templates/Book Template.md',read:async()=>book('Title','Author',['x','x'])}];
 const out=await librarySignals(s,notes);
 expect(out.map(o=>o.statement)).toEqual(expect.arrayContaining([expect.stringMatching(/long-form reviews/),expect.stringMatching(/literary fiction/),expect.stringMatching(/John Steinbeck/)]));
 expect(JSON.stringify(out)).not.toMatch(/REVIEW_BODY_TEXT|Template/);
 expect(out.every(o=>o.confidence<.5&&o.evidence.every(p=>p.startsWith('Creative/')))).toBe(true);
 // Recorded as guesses awaiting review, with their kind.
 const e={schema_version:1 as const,id:'01JFAKEEVENT0000000000000A',app:'obsidian' as const,at,type:'observation',ref:null,data:out[0]};
 const m=consolidate(s,[e as any]).state.memory.find(m=>m.id==='mem-'+e.id)!;
 expect(m).toMatchObject({source:'inferred',review_state:'pending',kind:out[0].kind});
 // Running again finds nothing new once they exist.
 const again=await librarySignals({...s,memory:[...s.memory,...out.map((o,i)=>({...m,id:'mem-x'+i,statement:o.statement}))]},notes.slice(0,3));
 expect(again).toEqual([]);
});
it('never extracts fiction, templates or its own output',()=>{
 for(const p of ['Becoming/fiction/Chapter.md','Becoming/themes/Home.md','Creative/Poems/A.md','Personal System/Memory/About Me.md','Templates/Book Template.md','Diary/2026.md'])expect(extractable(p,seedState(at).settings)).toBe(false);
 for(const p of ['Plans/Media Plans/2026.md','School & Career/Interviews or Academic/Notes.md'])expect(extractable(p,seedState(at).settings)).toBe(true);
});
it('keeps richer kinds and caps confidence below confirmation',()=>{
 const text=JSON.stringify({observations:[{kind:'constraint',statement:'Has evenings free on weekdays',domain:'time',confidence:.9,evidence:['Plans/A.md']},{kind:'bogus',statement:'Prefers short essays',domain:'reading',confidence:.3,evidence:['Plans/A.md']},{kind:'interest',statement:'Unsupported',domain:'x',evidence:['Diary/x.md']}]});
 const out=parseObservations(text,new Set(['Plans/A.md']),new Set());
 expect(out).toHaveLength(2);expect(out[0]).toMatchObject({kind:'constraint',confidence:.45});expect(out[1].kind).toBe('pattern');
});
it('a deep pass reads several batches of changed notes',async()=>{
 const s=seedState(at);const notes=Array.from({length:30},(_,i)=>({path:`Plans/Note ${i}.md`,read:async()=>'note '+i}));
 let index={schema_version:1 as const,notes:{} as Record<string,string>};const port={load:async()=>index,save:async(x:typeof index)=>{index=x;}};
 const complete=vi.fn(async()=>JSON.stringify({observations:[]}));
 for(let b=0;b<5;b++){const r=await learnFromNotes(s,notes,port,{complete} as unknown as ClaudeClient,async()=>{});if(!r.read)break;}
 expect(complete).toHaveBeenCalledTimes(3);expect(Object.keys(index.notes)).toHaveLength(30);
});
import {museBriefing} from '../src/render';
import {contextFor} from '../src/privacy';
it('the Muse briefing carries confirmed context only',()=>{
 const s=seedState(at);
 s.memory.push({...s.memory[0],id:'mem-guess-x',statement:'GUESS_SENTINEL',source:'inferred',review_state:'pending'});
 s.goals.find(g=>g.sensitive)!.title='SENSITIVE_SENTINEL';
 const text=museBriefing(contextFor(s,at,0));
 expect(text).toMatch(/Calvino/);expect(text).toMatch(/2027 Financial Literacy/);expect(text).toMatch(/Hobbies/);
 expect(text).not.toMatch(/GUESS_SENTINEL|SENSITIVE_SENTINEL|Diary|Inner Life/);
});

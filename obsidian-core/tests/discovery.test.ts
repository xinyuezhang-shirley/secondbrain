import {describe,it,expect,beforeEach,afterEach} from 'vitest';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {BrainStore,type Recommendation,type State} from '../src';
import {ClaudeClient,AIUnavailable,boundedFetch,DEFAULT_MODEL,type Proposal} from '../src/discovery/claude';
import {Catalog,type VaultPort} from '../src/discovery/catalog';
import {Library,insertUnderHeading,libraryContent} from '../src/discovery/library';
import {DiscoveryService} from '../src/discovery/service';
import type {Transport,ResponseData} from '../src/discovery/network';
import {catalogNumber,surname,tracings,accession} from '../src/plugin/ui';

const at='2026-12-17T20:15:00-06:00';
const ok=(body:unknown,status=200):ResponseData=>{const text=typeof body==='string'?body:JSON.stringify(body);return {status,headers:{'content-type':'application/json'},bytes:new TextEncoder().encode(text),text};};
const JPEG=new Uint8Array([255,216,255,224,0,16,74,70,73,70]);
const bookTemplate='---\ntitle: <% JSON.stringify(tp.file.title) %>\ntype: book\nauthor:\nmedia_status: want-to-read\ngenres: []\ncover:\nsource_url:\ncreated: <% tp.date.now("YYYY-MM-DD") %>\n---\n# <% tp.file.title %>\n\n## My reaction\n\n## Related\n';

/** In-memory vault port that mirrors the plugin's write restrictions. */
class MemoryVault implements VaultPort{
 files=new Map<string,string>();binary=new Map<string,Uint8Array>();opened:string[]=[];
 constructor(){this.files.set('Templates/Book Template.md',bookTemplate);}
 async exists(p:string){return this.files.has(p)||this.binary.has(p);}
 async read(p:string){const t=this.files.get(p);if(t===undefined)throw Error('missing '+p);return t;}
 async create(p:string,t:string){if(!/^(Library\/|Attachments\/Covers\/)/.test(p))throw Error('Unsupported write destination');if(this.files.has(p))throw Error('exists');this.files.set(p,t);}
 async writeBinary(p:string,b:Uint8Array){this.binary.set(p,b);}
 async notes(){return [...this.files].filter(([p])=>p.endsWith('.md')).map(([p,t])=>({path:p,properties:front(t)}));}
 async setProperties(p:string,v:Record<string,unknown>){let t=await this.read(p);for(const [k,x]of Object.entries(v))t=t.replace(new RegExp(`^${k}:.*$`,'m'),`${k}: ${x}`);this.files.set(p,t);}
 async process(p:string,fn:(t:string)=>string){this.files.set(p,fn(await this.read(p)));}
 async open(p:string){this.opened.push(p);}
}
function front(t:string):Record<string,unknown>{const m=t.match(/^---\n([\s\S]*?)\n---/);if(!m)return {};const o:Record<string,unknown>={};for(const l of m[1].split('\n')){const i=l.indexOf(':');if(i<0)continue;const raw=l.slice(i+1).trim();try{o[l.slice(0,i)]=raw?JSON.parse(raw):null;}catch{o[l.slice(0,i)]=raw;}}return o;}

/** Fake catalog web: two real books, one invented ISBN that Open Library does not know. */
const books:Record<string,{title:string;author:string}>={'9780156453806':{title:'Invisible Cities',author:'Italo Calvino'},'9780802130303':{title:'Ficciones',author:'Jorge Luis Borges'},'9780141183046':{title:'Kokoro',author:'Natsume Soseki'},'9780811204811':{title:'The Book of Disquiet',author:'Fernando Pessoa'}};
let claudeReplies:Proposal[][]=[];let talkReplies:string[]=[];let claudeRequests:{headers:Record<string,string>;body:any}[]=[];
const web:Transport=async(url,options={})=>{
 const u=new URL(url);
 if(u.hostname==='api.anthropic.com'){
  claudeRequests.push({headers:options.headers??{},body:JSON.parse(options.body??'{}')});
  if(JSON.stringify(options.body??'').includes('You talk with one person'))return ok({id:'msg_2',type:'message',role:'assistant',model:DEFAULT_MODEL,stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:talkReplies.shift()??'{}'}]});
  const candidates=claudeReplies.shift()??[];
  return ok({id:'msg_1',type:'message',role:'assistant',model:DEFAULT_MODEL,stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:JSON.stringify({reply:'',candidates})}]});
 }
 let m=u.pathname.match(/^\/isbn\/(\d+)\.json$/);if(u.hostname==='openlibrary.org'&&m){const b=books[m[1]];return b?ok({title:b.title,authors:[{key:`/authors/OL${m[1].slice(-4)}A`}],covers:[100+Number(m[1].slice(-2))],subjects:['Fiction','Memory']}):ok({error:'notfound'},404);}
 m=u.pathname.match(/^\/authors\/OL(\d+)A\.json$/);if(u.hostname==='openlibrary.org'&&m){const b=Object.entries(books).find(([k])=>k.endsWith(m![1]));return ok({name:b?.[1].author??''});}
 if(u.hostname==='en.wikipedia.org'&&u.pathname==='/api/rest_v1/page/summary/Invisible_Cities')return ok({type:'standard',description:'1972 novel by Italo Calvino',extract:'Invisible Cities is a novel by Italian writer Italo Calvino. It was published in Italy in 1972. The book explores imagination and the imaginable through descriptions of cities by Marco Polo. Each city is a short prose piece. A fifth sentence that is dropped.',content_urls:{desktop:{page:'https://en.wikipedia.org/wiki/Invisible_Cities'}}});
 if(u.hostname==='en.wikipedia.org'&&u.pathname==='/api/rest_v1/page/summary/Invisible_Planets')return ok({type:'standard',description:'2016 anthology',extract:'An anthology edited by Ken Liu.',content_urls:{desktop:{page:'https://en.wikipedia.org/wiki/Invisible_Planets'}}});
 if(u.hostname==='covers.openlibrary.org')return {status:200,headers:{},bytes:JPEG,text:''};
 return ok({},404);
};
const proposal=(isbn:string,group:'interests'|'exploring'='interests',minutes:number|null=300):Proposal=>({category:'books',title:books[isbn]?.title??'A Book That Does Not Exist',creator:books[isbn]?.author??'Nobody',description:'A short factual description.',minutes,provider:'openlibrary',external_id:isbn,url:null,group,related_goals:[],related_interests:group==='interests'?['mem-literature']:[]});

let vault:string,store:BrainStore,memory:MemoryVault,service:DiscoveryService,secret:string|null;
async function open(){const s=new DiscoveryService(store,new ClaudeClient(()=>({getSecret:()=>secret,setSecret:()=>{}}),()=>'',web),new Catalog(memory,web),new Library(memory));await s.load();return s;}
beforeEach(async()=>{
 vault=await fs.mkdtemp(path.join(os.tmpdir(),'second-brain-discovery-'));await fs.cp(new URL('../test-vault/',import.meta.url),vault,{recursive:true});
 store=new BrainStore(vault,randomUUID());await store.initialize(at);
 const s=await store.readState();await store.event('settings.updated',null,{settings:{...s.settings,shelf_size:3,interest_count:2}});await store.run();
 memory=new MemoryVault();secret='sk-test';claudeReplies=[];talkReplies=[];claudeRequests=[];service=await open();
});
afterEach(async()=>{service.dispose();await fs.rm(vault,{recursive:true,force:true});});

describe('Claude adapter',()=>{
 it('authenticates through the SDK with the default model and refusal fallbacks, and never reaches other hosts',async()=>{
  claudeReplies=[[proposal('9780156453806')]];
  const client=new ClaudeClient(()=>({getSecret:()=>'sk-test',setSecret:()=>{}}),()=>'',web);
  const answer=await client.ask(await store.readState(),'books','Fill the shelf');
  expect(answer.candidates[0].title).toBe('Invisible Cities');
  const {headers,body}=claudeRequests[0];
  expect(headers.authorization).toBe('Bearer sk-test');expect(headers['anthropic-version']).toBe('2026-10-21');
  expect(body.model).toBe(DEFAULT_MODEL);expect(body.fallbacks).toBe('default');expect(headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
  await expect(boundedFetch(web)('https://example.com/steal',{method:'POST'})).rejects.toThrow();
 });
 it('reports a missing key and pause as quiet states without calling the network',async()=>{
  const none=new ClaudeClient(()=>({getSecret:()=>null,setSecret:()=>{}}),()=>'',web);
  await expect(none.ask(await store.readState(),'books','x')).rejects.toMatchObject({kind:'setup'});
  const s=await store.readState();s.settings.paused=true;
  await expect(none.ask(s,'books','x')).rejects.toBeInstanceOf(AIUnavailable);
  expect(claudeRequests).toHaveLength(0);
 });
 it('maps an offline transport to the offline state',async()=>{
  const down:Transport=async()=>{throw new Error('ENOTFOUND');};
  const c=new ClaudeClient(()=>({getSecret:()=>'k',setSecret:()=>{}}),()=>'',down);
  await expect(c.ask(await store.readState(),'books','x')).rejects.toMatchObject({kind:'offline'});
 });
 it('never includes excluded-folder evidence in the prompt profile',async()=>{
  claudeReplies=[[]];
  const s=await store.readState();s.memory.push({...s.memory[0],id:'mem-diary',statement:'Private diary detail',evidence:['Diary/2026-12-01.md']});
  await new ClaudeClient(()=>({getSecret:()=>'k',setSecret:()=>{}}),()=>'',web).ask(s,'books','x');
  expect(JSON.stringify(claudeRequests[0].body)).not.toContain('Private diary detail');
 });
});

describe('Discovery shelves',()=>{
 it('drops unverifiable candidates, stores covers locally and gives a specific reason',async()=>{
  claudeReplies=[[proposal('9780156453806'),proposal('9999999999999'),proposal('9780802130303'),proposal('9780141183046','exploring')]];
  await service.refresh('books');
  const shelf=service.shelf('books');
  expect(shelf.map(r=>r.title)).toEqual(['Invisible Cities','Ficciones','Kokoro']);
  expect(shelf.every(r=>r.cover?.startsWith('Attachments/Covers/second-brain-rec-')&&memory.binary.has(r.cover!))).toBe(true);
  expect(shelf[0].reason).toContain('introspective');expect(shelf[2].group).toBe('exploring');
 });
 it('keeps identical shelves across close and reopen without a refresh, and makes no model call',async()=>{
  claudeReplies=[[proposal('9780156453806'),proposal('9780802130303'),proposal('9780141183046','exploring')]];
  await service.refresh('books');const before=JSON.stringify(service.shelf('books'));
  service.dispose();const calls=claudeRequests.length;
  service=await open();await service.tick();
  expect(JSON.stringify(service.shelf('books'))).toBe(before);expect(claudeRequests.length).toBe(calls);
 });
 it('refreshing unpinned items keeps pins and never brings back rejected items',async()=>{
  claudeReplies=[[proposal('9780156453806'),proposal('9780802130303'),proposal('9780141183046','exploring')]];
  await service.refresh('books');
  const [calvino,borges]=service.shelf('books');
  await service.pin(calvino.id);await service.feedback(borges.id,'not_interested');
  claudeReplies=[[proposal('9780802130303'),proposal('9780811204811'),proposal('9780141183046','exploring')]];
  await service.refresh('books');
  const titles=service.shelf('books').map(r=>r.title);
  expect(titles).toContain('Invisible Cities');expect(titles).not.toContain('Ficciones');expect(titles).toContain('The Book of Disquiet');
 });
 it('pinning a book creates a typed Library note from the existing template and reuses it',async()=>{
  claudeReplies=[[proposal('9780156453806')]];await service.refresh('books');
  const r=service.shelf('books')[0];await service.pin(r.id);
  const note=memory.files.get('Library/Books/Invisible Cities.md')!;
  expect(front(note)).toMatchObject({type:'book',media_status:'want-to-read',author:'Italo Calvino',second_brain_id:r.id,title:'Invisible Cities'});
  expect(note).not.toContain('<%');expect(String(front(note).cover)).toMatch(/^\[\[Attachments\/Covers\//);
  await service.pin(r.id);await service.pin(r.id);
  expect([...memory.files.keys()].filter(p=>p.startsWith('Library/Books/'))).toHaveLength(1);
 });
 it('finishing the Library note counts as already done on the next consolidation',async()=>{
  claudeReplies=[[proposal('9780156453806')]];await service.refresh('books');
  const r=service.shelf('books')[0];await service.pin(r.id);
  await memory.setProperties('Library/Books/Invisible Cities.md',{media_status:'finished'});
  await service.tick();
  expect(service.shelf('books')).toHaveLength(0);expect(service.state.recommendations.find(x=>x.id===r.id)?.status).toBe('finished');
 });
 it('files catalog-card notes under My reaction and records the shorter preference',async()=>{
  claudeReplies=[[proposal('9780156453806','interests',300),proposal('9780802130303','interests',120)]];await service.refresh('books');
  const [long]=service.shelf('books').sort((a,b)=>b.minutes!-a.minutes!);
  const file=await service.fileNote(long.id,'The city of memory stayed with me.');
  expect(memory.files.get(file)).toMatch(/## My reaction\n\nThe city of memory stayed with me\.\n— filed \d{4}-\d{2}-\d{2}/);
  await service.feedback(long.id,'less_like_this','shorter');
  expect(service.seeAlso(long.id,'shorter').map(r=>r.title)).toEqual(['Ficciones']);
  expect(service.state.memory.some(m=>m.statement==='Wants something shorter than Invisible Cities')).toBe(true);
 });
});

describe('Set aside and the record',()=>{
 it('adds a verified Wikipedia summary and a specific reason, and rejects a summary that does not name the creator',async()=>{
  const why='You named Calvino among the writers you love. Its short pieces about memory and place sit close to Becoming.';
  claudeReplies=[[{...proposal('9780156453806'),why,wikipedia:'Invisible Cities'},{...proposal('9780802130303'),wikipedia:'Invisible Planets'}]];
  await service.refresh('books');
  const [cities,ficciones]=service.shelf('books');
  expect(cities).toMatchObject({reason:why,wiki_url:'https://en.wikipedia.org/wiki/Invisible_Cities'});
  expect(cities.summary).toBe('Invisible Cities is a novel by Italian writer Italo Calvino. It was published in Italy in 1972. The book explores imagination and the imaginable through descriptions of cities by Marco Polo. Each city is a short prose piece.');
  expect(ficciones.wiki_url).toBeNull();expect(ficciones.summary).toBe('A short factual description.');
 });
 it('sets aside as one reversible choice that survives reopening, and puts it back',async()=>{
  claudeReplies=[[proposal('9780156453806'),proposal('9780802130303')]];await service.refresh('books');
  const [a,b]=service.shelf('books');await service.pin(a.id);
  await service.setAside(a.id,'shorter');
  let r=service.state.recommendations.find(x=>x.id===a.id)!;
  expect(r).toMatchObject({status:'not_interested',pinned:false,aside:{kind:'shorter'}});expect(service.shelf('books').map(x=>x.id)).toEqual([b.id]);
  const mem=service.state.memory.find(m=>m.id===r.aside!.memory_id)!;expect(mem.statement).toBe('Wants something shorter than Invisible Cities');
  service.dispose();service=await open();
  expect(service.state.recommendations.find(x=>x.id===a.id)!.aside?.kind).toBe('shorter');
  await service.restore(a.id);
  r=service.state.recommendations.find(x=>x.id===a.id)!;
  expect(r.aside).toBeUndefined();expect(r.status).toBe('shown');expect(service.shelf('books').map(x=>x.id)).toEqual([b.id,a.id]);
  expect(service.state.memory.find(m=>m.id===mem.id)!.status).toBe('retired');
 });
 it('read it already marks the Library note finished, and putting it back returns the note to the wish list for good',async()=>{
  claudeReplies=[[proposal('9780156453806')]];await service.refresh('books');
  const r=service.shelf('books')[0];await service.pin(r.id);
  await service.setAside(r.id,'already');
  expect(memory.files.get('Library/Books/Invisible Cities.md')).toMatch(/media_status: finished/);
  await service.restore(r.id);await service.tick();
  expect(memory.files.get('Library/Books/Invisible Cities.md')).toMatch(/media_status: want-to-read/);
  expect(service.shelf('books').map(x=>x.id)).toEqual([r.id]);
 });
 it('hidden items are never restored',async()=>{
  claudeReplies=[[proposal('9780156453806')]];await service.refresh('books');
  const r=service.shelf('books')[0];await service.feedback(r.id,'hide');await service.restore(r.id);
  expect(service.state.recommendations.find(x=>x.id===r.id)!.status).toBe('hidden');expect(service.shelf('books')).toHaveLength(0);
 });
 it('talks about an item without changing the shelf, and keeps a stated taste as a guess to review',async()=>{
  claudeReplies=[[proposal('9780156453806')]];await service.refresh('books');
  const r=service.shelf('books')[0],before=JSON.stringify(service.state.shelves);
  talkReplies=[JSON.stringify({reply:'Start with the first city.',noted:null}),JSON.stringify({reply:'Then this one should suit you.',noted:'Loves books built from short pieces'})];
  expect(await service.talk(r.id,'Where should I start?')).toEqual({reply:'Start with the first city.',noted:null});
  const second=await service.talk(r.id,'I love books made of short pieces.',[{role:'user',content:'Where should I start?'},{role:'assistant',content:'Start with the first city.'}]);
  expect(second.noted).toBe('Loves books built from short pieces');
  expect(service.state.memory.find(m=>m.statement==='Loves books built from short pieces')).toMatchObject({source:'inferred',status:'active'});
  expect(JSON.stringify(service.state.shelves)).toBe(before);
  const body=JSON.stringify(claudeRequests.at(-1)!.body);expect(body).toContain('Invisible Cities');expect(body).not.toContain('DIARY');
  secret=null;await expect(service.talk(r.id,'Hello')).rejects.toThrow();
 });
});

describe('Library and catalog helpers',()=>{
 it('refuses templates with unresolved custom expressions',()=>{
  const r={id:'rec-x',title:'T',creator:'C',cover:null,url:null,genres:[],verification:{media_type:'book'}} as unknown as Recommendation;
  expect(()=>libraryContent(bookTemplate+'<% tp.user.custom() %>',r,'2026-12-17')).toThrow();
 });
 it('inserts filed notes at the end of the heading section and adds the heading when missing',()=>{
  expect(insertUnderHeading('# A\n\n## My reaction\n\nOld.\n\n## Related\n','## My reaction','New.')).toBe('# A\n\n## My reaction\n\nOld.\n\nNew.\n\n## Related\n');
  expect(insertUnderHeading('# A\n','## My reaction','New.')).toBe('# A\n\n## My reaction\n\nNew.\n');
 });
 it('formats catalog numbers, surnames, tracings and accession dates',()=>{
  const s={recommendations:[{id:'a',category:'books'},{id:'b',category:'films'},{id:'c',category:'books'}]} as unknown as State;
  expect(catalogNumber({id:'c',category:'books'} as Recommendation,s)).toBe('BK·0002');
  expect(surname('Italo Calvino')).toBe('Calvino, Italo.');expect(surname('Plato')).toBe('Plato');
  expect(tracings({genres:['fiction','memory']} as unknown as Recommendation)).toBe('1. Fiction. 2. Memory. I. Title.');
  expect(accession('2026-12-17T12:00:00')).toBe('17.12.26');
 });
});

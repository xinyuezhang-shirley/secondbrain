import {createHash} from 'node:crypto';
import type {Recommendation,State} from '../types';
import {verify,providers} from '../verifier';
import {safeProfile,type Proposal} from './claude';
import {publicRequest,publicHosts,transport,type Transport} from './network';
import {validate} from '../schema';
export type VaultPort={exists:(path:string)=>Promise<boolean>;read:(path:string)=>Promise<string>;create:(path:string,text:string)=>Promise<void>;writeBinary:(path:string,bytes:Uint8Array)=>Promise<void>;notes:()=>Promise<{path:string;properties:Record<string,unknown>}[]>;setProperties:(path:string,values:Record<string,unknown>)=>Promise<void>;process:(path:string,fn:(text:string)=>string)=>Promise<void>;open:(path:string)=>Promise<void>};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex').slice(0,24);
const xml=(s:string)=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]!));
function imageType(bytes:Uint8Array):string|null{const b=Buffer.from(bytes);if(b[0]===255&&b[1]===216&&b[2]===255)return 'jpg';if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'webp';return null;}
export class Catalog{
 constructor(private vault:VaultPort,private http:Transport=transport){}
 async prepare(p:Proposal,state:State,signal?:AbortSignal):Promise<Recommendation|null>{
  const at=new Date().toISOString(),json=async(url:string)=>{const r=await publicRequest(url,publicHosts,this.http,2_000_000,signal);if(r.status!==200)throw Error('Catalog lookup failed');return JSON.parse(r.text);};
  try{
   const verification=await verify({...p,external_id:p.external_id??undefined,url:p.url??undefined},async url=>{const r=await publicRequest(url,[...publicHosts,...providers],this.http,2_000_000,signal);return {status:r.status,json:async()=>JSON.parse(r.text),headers:{get:(k:string)=>r.headers[k]??null}};},at);
   if(!verification)return null;
   let creator='',genres:string[]=[],coverUrl:string|null=null,url=p.url,title=p.title;
   if(verification.provider==='openlibrary'){
    const b=await json(`https://openlibrary.org/isbn/${p.external_id}.json`);title=b.title;
    url=`https://openlibrary.org/isbn/${encodeURIComponent(p.external_id!)}`;
    if(Array.isArray(b.covers)&&Number.isInteger(b.covers[0])&&b.covers[0]>0)coverUrl=`https://covers.openlibrary.org/b/id/${b.covers[0]}-M.jpg?default=false`;
    const names:string[]=[];for(const a of (b.authors??[]).slice(0,2))if(/^\/authors\/OL\d+A$/.test(a.key)){const author=await json(`https://openlibrary.org${a.key}.json`);if(typeof author.name==='string')names.push(author.name);}
    creator=names.join(', ');genres=(b.subjects??[]).filter((s:unknown)=>typeof s==='string').slice(0,5);
   }else if(verification.provider==='itunes'){
    const body=await json(`https://itunes.apple.com/lookup?id=${p.external_id}`);const a=body.results.find((x:any)=>String(x.collectionId)===p.external_id);
    creator=typeof a.artistName==='string'?a.artistName:'';title=a.collectionName;
    url=typeof a.collectionViewUrl==='string'&&new URL(a.collectionViewUrl).protocol==='https:'?a.collectionViewUrl:`https://itunes.apple.com/lookup?id=${p.external_id}`;
    coverUrl=typeof a.artworkUrl100==='string'?a.artworkUrl100:null;
    genres=Array.isArray(a.genres)?a.genres.filter((s:unknown)=>typeof s==='string').slice(0,5):[];
   }else if(verification.provider==='wikidata'){
    const b=(await json(`https://www.wikidata.org/wiki/Special:EntityData/${p.external_id}.json`)).entities[p.external_id!];
    const claims=(prop:string)=>b.claims?.[prop]?.map((x:any)=>x.mainsnak?.datavalue?.value).filter(Boolean)??[];
    const image=claims('P18')[0];if(typeof image==='string')coverUrl=`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(image)}?width=450`;
    const director=claims('P57')[0]?.id;if(/^Q\d+$/.test(director??'')){const person=(await json(`https://www.wikidata.org/wiki/Special:EntityData/${director}.json`)).entities[director];creator=person.labels?.en?.value??'';}
    url=`https://www.wikidata.org/wiki/${p.external_id}`;
   }
   const id='rec-'+digest(`${verification.provider}:${verification.external_id??p.url??p.category+':'+title.toLowerCase()}`);
   let cover:string|null=null;
   for(const ext of ['jpg','png','webp','svg']){const file=`Attachments/Covers/second-brain-${id}.${ext}`;if(await this.vault.exists(file)){cover=file;break;}}
   if(!cover&&coverUrl){
    const host=new URL(coverUrl).hostname;
    const hosts=[...publicHosts,...(/(^|\.)mzstatic\.com$/.test(host)?[host]:[])];
    const response=await publicRequest(coverUrl,hosts,this.http,6_000_000,signal);const ext=imageType(response.bytes);
    if(response.status===200&&ext){cover=`Attachments/Covers/second-brain-${id}.${ext}`;await this.vault.writeBinary(cover,response.bytes);}
   }
   const isMedia=['books','audiobooks','podcasts','films','documentaries'].includes(p.category);
   if(!cover&&isMedia)return null;
   if(!cover){
    // A clearly labeled local catalog plate, not a fabricated publisher cover.
    cover=`Attachments/Covers/second-brain-${id}.svg`;
    const caption=verification.kind==='authored'?'Authored exercise':'Verified source';
    await this.vault.create(cover,`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640"><rect width="480" height="640" fill="#dce3d7"/><path d="M40 80H440M40 540H440" stroke="#77816b"/><text x="40" y="135" font-family="serif" font-size="32" fill="#33412e">${xml(p.category.replaceAll('_',' '))}</text><text x="40" y="585" font-family="monospace" font-size="18" fill="#33412e">${caption}</text></svg>`);
   }
   const profile=safeProfile(state),memory=new Map(profile.interests.map(m=>[m.id,m])),goals=new Map(profile.goals.map(g=>[g.id,g]));
   const related_interests=p.related_interests.filter(id=>memory.has(id)),related_goals=p.related_goals.filter(id=>goals.has(id));
   if(p.group==='interests'&&!related_goals.length&&!related_interests.length)return null;
   const reason=related_goals.length?`Connects to your goal: ${goals.get(related_goals[0])!.title}.`:related_interests.length?`Connects to what you told me: ${memory.get(related_interests[0])!.statement}.`:'An exploratory suggestion outside your stated interests.';
   const record:Recommendation={id,created:at,updated:at,category:p.category,group:p.group,title,creator,description:p.description,minutes:p.minutes,reason,related_goals,related_interests,evidence:[],url,cover,verification,pinned:false,status:'shown',feedback:'',genres};
   validate('recommendation',record);return record;
  }catch{return null;}
 }
}

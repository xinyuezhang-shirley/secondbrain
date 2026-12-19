import type { Category, Recommendation } from './types';
export type Candidate={category:Category;title:string;provider?:string;external_id?:string;url?:string};
export type Verification=Recommendation['verification'];
export type Fetcher=(url:string)=>Promise<{status:number;json:()=>Promise<any>;headers?:{get:(key:string)=>string|null}}>;
const authored=new Set<Category>(['skills','experiences','creative_prompts']);
/** Documentation hosts an AI workflow may link to. Anything else is dropped; the workflow stays as an authored exercise. */
export const aiDocs=['docs.anthropic.com','docs.claude.com','www.anthropic.com','platform.openai.com','cookbook.openai.com','huggingface.co','github.com','simonwillison.net','www.deeplearning.ai','learn.deeplearning.ai'];
export const providers=['coursera.org','www.coursera.org','edx.org','www.edx.org','khanacademy.org','www.khanacademy.org','ocw.mit.edu','oyc.yale.edu','open.edu','www.open.edu','aeon.co','psyche.co','www.themarginalian.org','www.poetryfoundation.org','poetryfoundation.org','www.investor.gov','investor.gov','www.sec.gov','www.irs.gov'];
const titleKey=(s:string)=>s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,'');
export async function verify(candidate:Candidate,fetcher:Fetcher=async u=>fetch(u,{redirect:'manual',signal:AbortSignal.timeout(12000)}),at=new Date().toISOString()):Promise<Verification|null>{
 const result=(provider:string,id:string|null,media_type:Verification['media_type']=null):Verification=>({kind:'verified',provider,external_id:id,verified_at:at,media_type});
 if(authored.has(candidate.category)||(candidate.category==='ai_workflows'&&!candidate.url))return {kind:'authored',provider:'Second Brain',external_id:null,verified_at:at,media_type:null};
 try{
  if(['courses','essays','ai_workflows'].includes(candidate.category)){
   const hosts=candidate.category==='ai_workflows'?aiDocs:providers;let url=new URL(candidate.url??'');
   for(let redirects=0;redirects<4;redirects++){
    if(url.protocol!=='https:'||url.username||url.password||url.port||!hosts.includes(url.hostname))return null;
    const response=await fetcher(url.href);
    if(response.status>=200&&response.status<300)return result(url.hostname,null);
    if(![301,302,303,307,308].includes(response.status))return null;
    const target=response.headers?.get('location');if(!target)return null;url=new URL(target,url);
   }return null;
  }
  if(candidate.category==='books'&&candidate.provider==='openlibrary'&&/^978\d{10}$|^979\d{10}$|^\d{9}[\dX]$/.test(candidate.external_id??'')){
   const r=await fetcher(`https://openlibrary.org/isbn/${candidate.external_id}.json`);if(r.status!==200)return null;
   const book=await r.json();if(titleKey(book.title??'')!==titleKey(candidate.title))return null;
   return result('openlibrary',candidate.external_id!,'book');
  }
  if(['podcasts','audiobooks'].includes(candidate.category)&&candidate.provider==='itunes'&&/^\d+$/.test(candidate.external_id??'')){
   const r=await fetcher(`https://itunes.apple.com/lookup?id=${candidate.external_id}`);if(r.status!==200)return null;
   const body=await r.json();const item=body.results?.find((x:any)=>String(x.collectionId)===candidate.external_id&&titleKey(x.collectionName??'')===titleKey(candidate.title));
   if(!item || (candidate.category==='podcasts'?item.kind!=='podcast':item.wrapperType!=='audiobook'))return null;
   return result('itunes',candidate.external_id!);
  }
  if(candidate.category==='repos'&&candidate.provider==='github'&&/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(candidate.external_id??'')){
   const r=await fetcher(`https://api.github.com/repos/${candidate.external_id}`);if(r.status!==200)return null;
   const repo=await r.json(),full=String(repo.full_name??'');
   // Exists, public, maintained enough to try, and the proposed title is this repository.
   if(full.toLowerCase()!==candidate.external_id!.toLowerCase()||repo.private||repo.archived||repo.disabled)return null;
   if(![titleKey(repo.name??''),titleKey(full)].includes(titleKey(candidate.title)))return null;
   return result('github',full);
  }
  if(candidate.category==='tools'&&candidate.provider==='wikidata'&&/^Q\d+$/.test(candidate.external_id??'')){
   const r=await fetcher(`https://www.wikidata.org/wiki/Special:EntityData/${candidate.external_id}.json`);if(r.status!==200)return null;
   const entity=(await r.json()).entities?.[candidate.external_id!];if(!entity)return null;
   const names=[...Object.values(entity.labels??{}).map((x:any)=>x.value),...(Object.values(entity.aliases??{}).flat() as any[]).map(x=>x.value)];if(!names.some(n=>titleKey(n)===titleKey(candidate.title)))return null;
   const classes=entity.claims?.P31?.map((x:any)=>x.mainsnak?.datavalue?.value?.id)??[];
   // A thing, not a person, company or creative work: must have a class, and none of the excluded ones.
   if(!classes.length||classes.some((id:string)=>['Q5','Q4830453','Q783794','Q6881511','Q43229','Q11424','Q7725634','Q571'].includes(id)))return null;
   return result('wikidata',candidate.external_id!);
  }
  if(['films','documentaries'].includes(candidate.category)&&candidate.provider==='wikidata'&&/^Q\d+$/.test(candidate.external_id??'')){
   const r=await fetcher(`https://www.wikidata.org/wiki/Special:EntityData/${candidate.external_id}.json`);if(r.status!==200)return null;
   const body=await r.json(),entity=body.entities?.[candidate.external_id!];if(!entity)return null;
   const names=[...Object.values(entity.labels??{}).map((x:any)=>x.value),...(Object.values(entity.aliases??{}).flat() as any[]).map(x=>x.value)];if(!names.some(n=>titleKey(n)===titleKey(candidate.title)))return null;
   const classes=entity.claims?.P31?.map((x:any)=>x.mainsnak?.datavalue?.value?.id)??[];
   const movie=classes.some((id:string)=>['Q11424','Q93204','Q24862','Q202866'].includes(id)),show=classes.some((id:string)=>['Q5398426','Q1259759','Q506240'].includes(id));
   if(!movie&&!show)return null;if(candidate.category==='documentaries'&&!classes.some((id:string)=>['Q93204','Q24862'].includes(id)))return null;
   return result('wikidata',candidate.external_id!,show?'show':'movie');
  }
 }catch{return null;}return null;
}
export async function verifiedCandidates(candidates:Candidate[],fetcher?:Fetcher):Promise<{candidate:Candidate;verification:Verification}[]>{
 const out=[];for(const candidate of candidates){const verification=await verify(candidate,fetcher);if(verification)out.push({candidate,verification});}return out;
}

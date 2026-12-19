import type {Recommendation} from './types';
import {providers} from './verifier';
import {publicRequest,transport,type Transport} from './discovery/network';
/** Additional planning check; does not change Discovery's existing verifier or shelves. */
export async function planningResource(r:Recommendation,http:Transport=transport):Promise<boolean>{
 if(r.verification.kind!=='verified'||!r.url)return false;
 if(!['courses','essays'].includes(r.category))return ['openlibrary','itunes','wikidata'].includes(r.verification.provider);
 try{
  const page=await publicRequest(r.url,providers,http,2_000_000);
  if(page.status!==200)return false;
  const title=page.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/&[^;]+;/g,' ').toLowerCase()??'';
  if(!title||/access denied|sign in|log in|not found|captcha/i.test(title))return false;
  const tokens=r.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>3);
  return tokens.length>0&&tokens.filter(w=>title.includes(w)).length/tokens.length>=.6;
 }catch{return false;}
}

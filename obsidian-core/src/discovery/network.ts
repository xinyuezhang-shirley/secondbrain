import https from 'node:https';
export type ResponseData={status:number;headers:Record<string,string>;bytes:Uint8Array; text:string};
export type Transport=(url:string,options?:{method?:string;headers?:Record<string,string>;body?:string;maxBytes?:number;signal?:AbortSignal})=>Promise<ResponseData>;
/** Desktop transport: bounded response, TLS, cancellation and no implicit redirects. */
export const transport:Transport=(url,options={})=>new Promise((resolve,reject)=>{
 const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.port){reject(new Error('Unsupported URL'));return;}
 const req=https.request(u,{method:options.method??'GET',headers:{'User-Agent':'SecondBrain/0.2 (personal Obsidian plugin)',...options.headers},signal:options.signal},res=>{
  const chunks:Buffer[]=[];let size=0;
  res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>(options.maxBytes??2_000_000)){req.destroy(new Error('Response too large'));return;}chunks.push(chunk);});
  res.on('error',reject);res.on('end',()=>{const bytes=Buffer.concat(chunks);resolve({status:res.statusCode??0,headers:Object.fromEntries(Object.entries(res.headers).map(([k,v])=>[k,String(v??'')])),bytes,text:bytes.toString('utf8')});});
 });req.setTimeout(45_000,()=>req.destroy(new Error('Request timed out')));req.on('error',reject);if(options.body)req.write(options.body);req.end();
});
export const publicHosts=['openlibrary.org','covers.openlibrary.org','itunes.apple.com','www.wikidata.org','en.wikipedia.org','commons.wikimedia.org','upload.wikimedia.org','api.themoviedb.org','image.tmdb.org','api.github.com','avatars.githubusercontent.com'];
export function allowedURL(raw:string,hosts:string[]):boolean{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.includes(u.hostname);}catch{return false;}}
export async function publicRequest(url:string,hosts:string[],http:Transport=transport,maxBytes=2_000_000,signal?:AbortSignal):Promise<ResponseData>{
 for(let i=0;i<5;i++){
  if(!allowedURL(url,hosts))throw Error('Source URL is not allowed');
  const r=await http(url,{maxBytes,signal});
  if([301,302,303,307,308].includes(r.status)){if(!r.headers.location)throw Error('Missing redirect');url=new URL(r.headers.location,url).href;continue;}
  return r;
 }throw Error('Too many redirects');
}

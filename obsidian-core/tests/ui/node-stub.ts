// Browser stand-in for node built-ins referenced (but not called) by modules the UI harness imports.
export function createHash(){let s='';const h={update:(x:string)=>{s+=x;return h;},digest:()=>Array.from(s).reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7).toString(16).padStart(8,'0').repeat(8)};return h;}
export const promises={};export default {request:()=>{throw new Error('No network in the harness');}};

export const randomUUID=()=>crypto.randomUUID();

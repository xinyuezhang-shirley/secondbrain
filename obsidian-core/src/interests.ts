import { createHash } from 'node:crypto';
import type { BrainStore } from './storage';
import { statementKey } from './reducer';
export function confirmedLines(text:string):string[]{
 const block=text.match(/<!-- mycoto:confirmed -->([\s\S]*?)<!-- \/mycoto:confirmed -->/);
 if(!block)return [];
 return [...new Set(block[1].split('\n').map(l=>l.match(/^\s*-\s+(.+)$/)?.[1]?.split(' — ')[0]?.trim()).filter((s):s is string=>!!s))];
}
export async function importConfirmed(store:BrainStore,text:string,at:string):Promise<number>{
 const state=await store.readState();let count=0;
 for(const label of confirmedLines(text)){
  const id='mem-import-'+createHash('sha256').update(statementKey(label)).digest('hex').slice(0,20);
  if(state.deleted_ids.includes(id)||state.suppressed_statements.includes(statementKey(label))||state.memory.some(m=>m.id===id))continue;
  await store.event('memory.updated',id,{confirmed:true,record:{id,created:at,updated:at,kind:'interest',domain:'hobbies',statement:label,source:'explicit',profile:'enjoyment',confidence:1,status:'active',evidence:['Home/Interests.md'],last_confirmed:at.slice(0,10),sensitive:false,supersedes:null}},'obsidian',at);count++;
 }
 if(count)await store.run(at);return count;
}

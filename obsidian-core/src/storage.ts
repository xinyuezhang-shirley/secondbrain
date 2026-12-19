import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import type { BrainEvent, State, Context, Processed } from './types';
import { validate } from './schema';
import { consolidate } from './reducer';
import { contextFor } from './privacy';
import { seedState } from './seeds';
import { renderFiles } from './render';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const base='Personal System';
export const canonicalFiles={
 'Memory/memory.json':'memory-file','Goals/goals.json':'goals-file','Discovery/shelves.json':'shelves-file',
 'Discovery/history.json':'discovery-history-file','Activities/history.json':'activities-file','System/settings.json':'settings-file','Events/processed.json':'processed-file','Context/context.json':'context-file'
} as const;
export function stateFiles(state:State,processed:Processed,at:string):Record<string,unknown>{return {
 'Memory/memory.json':{schema_version:1,records:state.memory,deleted_ids:state.deleted_ids,suppressed_statements:state.suppressed_statements},
 'Goals/goals.json':{schema_version:1,goals:state.goals,hobbies:state.hobbies,accomplishments:state.accomplishments},
 'Discovery/shelves.json':{schema_version:1,categories:state.shelves},'Discovery/history.json':{schema_version:1,items:state.recommendations},
 'Activities/history.json':{schema_version:1,items:state.activities},'System/settings.json':{schema_version:1,settings:state.settings},
 'Events/processed.json':processed,'Context/context.json':contextFor(state,at,processed.generation)};}
export async function localDeviceId(directory=path.join(os.homedir(),'Library/Application Support/Second Brain')):Promise<string>{
 await fs.mkdir(directory,{recursive:true,mode:0o700});const file=path.join(directory,'device-id.json');
 try {await fs.writeFile(file,JSON.stringify({device_id:randomUUID()}),{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
 const {device_id}=JSON.parse(await fs.readFile(file,'utf8'));
 validate('writer-file',{schema_version:1,device_id,epoch:1,created:'2026-01-01T00:00:00Z',updated:'2026-01-01T00:00:00Z'});return device_id;
}
export class BrainStore {
 readonly root:string;
 constructor(readonly vault:string,readonly deviceId:string,readonly failAfterWrites?:number){this.root=path.join(vault,base);}
 private async safe(relative:string):Promise<string>{
  if(path.isAbsolute(relative)||relative.split(/[\\/]/).some(p=>p==='..'||p===''))throw Error('Unsafe relative path');
  let cursor=this.vault;
  for(const piece of [base,...relative.split('/')]){cursor=path.join(cursor,piece);try{if((await fs.lstat(cursor)).isSymbolicLink())throw Error('Symlinks are not allowed in Personal System');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
  return path.join(this.root,relative);
 }
 private async json(relative:string):Promise<any>{return JSON.parse(await fs.readFile(await this.safe(relative),'utf8'));}
 private async atomic(relative:string,value:unknown,raw=false):Promise<void>{
  const target=await this.safe(relative);await fs.mkdir(path.dirname(target),{recursive:true});
  const temp=target+'.'+randomUUID()+'.tmp';const handle=await fs.open(temp,'wx',0o600);
  try{await handle.writeFile(raw?String(value):JSON.stringify(value,null,2)+'\n');await handle.sync();}finally{await handle.close();}
  await fs.rename(temp,target);
 }
 async isWriter():Promise<boolean>{try{const w=await this.json('System/writer.json');validate('writer-file',w);return w.device_id===this.deviceId;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
 private async requireWriter(){if(!await this.isWriter())throw Error('Read-only device: explicit ownership transfer required');}
 private async locked<T>(work:()=>Promise<T>):Promise<T>{
  const lock=await this.safe('System/writer.lock');await fs.mkdir(path.dirname(lock),{recursive:true});
  try{await fs.writeFile(lock,JSON.stringify({pid:process.pid,device_id:this.deviceId}),{flag:'wx'});}catch(e){
   if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;
   const owner=JSON.parse(await fs.readFile(lock,'utf8'));
   if(owner.device_id!==this.deviceId)throw Error('Writer lock belongs to another device');
   try{process.kill(owner.pid,0);throw Error('Writer busy; retry later');}catch(err){if((err as NodeJS.ErrnoException).code!=='ESRCH')throw err;}
   await fs.unlink(lock);return this.locked(work);
  }
  try{return await work();}finally{await fs.unlink(lock);}
 }
 async initialize(at=new Date().toISOString()):Promise<void>{
  // A new install may claim only a new system. An existing owner is never replaced.
  const owner=await this.safe('System/writer.json');await fs.mkdir(path.dirname(owner),{recursive:true});
  const w={schema_version:1,device_id:this.deviceId,epoch:1,created:at,updated:at};validate('writer-file',w);
  try{await fs.writeFile(owner,JSON.stringify(w,null,2)+'\n',{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  await this.requireWriter();
  await this.locked(async()=>{
   await this.recover();
   try{const version=await this.json('System/schema-version.json');validate('version-file',version);return;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
   let seed:State;
   try{const saved=await this.json('System/seed.json');validate('seed-file',saved);seed=saved.state;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;seed=seedState(at);await this.atomic('System/seed.json',{schema_version:1,state:seed});}
   for(const app of ['obsidian','restie-deskpet','obsidian-deskpet','muse'])await fs.mkdir(await this.safe('Events/'+app),{recursive:true});
   await fs.mkdir(await this.safe('System/backups'),{recursive:true});
   await this.publish(seed,{schema_version:1,events:{},deferred:[],rejected:{},generation:0},at);
   await this.atomic('System/schema-version.json',{schema_version:1,created:at,updated:at});
  });
 }
 async readContext():Promise<Context>{const c=await this.json('Context/context.json');validate('context-file',c);return c;}
 async readState():Promise<State>{
  const data:Record<string,any>={};for(const [p,schema]of Object.entries(canonicalFiles)){data[p]=await this.json(p);validate(schema,data[p]);}
  return {memory:data['Memory/memory.json'].records,deleted_ids:data['Memory/memory.json'].deleted_ids,suppressed_statements:data['Memory/memory.json'].suppressed_statements,goals:data['Goals/goals.json'].goals,hobbies:data['Goals/goals.json'].hobbies,accomplishments:data['Goals/goals.json'].accomplishments,recommendations:data['Discovery/history.json'].items,shelves:data['Discovery/shelves.json'].categories,activities:data['Activities/history.json'].items,settings:data['System/settings.json'].settings};
 }
 async append(event:BrainEvent):Promise<void>{
  validate('event',event);
  // Internal events may only be emitted by the canonical owner. Public producer events are append-only on every device.
  if(['memory.updated','memory.deleted','goal.updated','goal.deleted','shelf.refreshed','settings.updated','recommendation.goal_linked','recommendation.reflected','recommendation.library_linked','recommendations.discovered'].includes(event.type))await this.requireWriter();
  const relative=`Events/${event.app}/${event.at.slice(0,10)}/${event.id}.json`,target=await this.safe(relative);
  await fs.mkdir(path.dirname(target),{recursive:true});const bytes=JSON.stringify(event,null,2)+'\n';const temp=target+'.'+randomUUID()+'.tmp';
  const handle=await fs.open(temp,'wx',0o600);try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
  try{await fs.link(temp,target);}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;if(await fs.readFile(target,'utf8')!==bytes)throw Error('Immutable event id collision');}finally{await fs.unlink(temp);}
 }
 async event(type:string,ref:string|null,data:Record<string,unknown>,app:BrainEvent['app']='obsidian',at=new Date().toISOString()):Promise<BrainEvent>{
  const e:BrainEvent={schema_version:1,id:ulid(),app,type,at,ref,data};await this.append(e);return e;
 }
 private async scan():Promise<{events:BrainEvent[];hashes:Record<string,string>;rejected:Record<string,string>}>{
  const events:BrainEvent[]=[],hashes:Record<string,string>={},rejected:Record<string,string>={},collisions=new Set<string>();
  for(const app of ['obsidian','restie-deskpet','obsidian-deskpet','muse']){
   const dir=await this.safe('Events/'+app);let days:string[]=[];try{days=await fs.readdir(dir);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
   for(const day of days.sort()){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
    const folder=await this.safe(`Events/${app}/${day}`);if(!(await fs.stat(folder)).isDirectory())continue;
    for(const name of (await fs.readdir(folder)).sort()){
     if(!name.endsWith('.json'))continue;
     const rel=`Events/${app}/${day}/${name}`;
     try{
      const text=await fs.readFile(await this.safe(rel),'utf8');const e:BrainEvent=JSON.parse(text);validate('event',e);
      if(name!==e.id+'.json'||app!==e.app||day!==e.at.slice(0,10))throw Error('Event path mismatch');
      const digest=hash(JSON.stringify(e));
      if(hashes[e.id]&&hashes[e.id]!==digest){collisions.add(e.id);throw Error('Conflicting duplicate id');}
      if(!hashes[e.id])events.push(e);hashes[e.id]=digest;
     }catch{rejected[rel]='Invalid, conflicting or unsafe event; preserved for review';}
    }
   }
  }
  return {events:events.filter(e=>!collisions.has(e.id)),hashes:Object.fromEntries(Object.entries(hashes).filter(([id])=>!collisions.has(id))),rejected};
 }
 async run(at=new Date().toISOString()):Promise<{changed:boolean;generation:number}>{
  await this.requireWriter();return this.locked(async()=>{
   await this.recover();const old:Processed=await this.json('Events/processed.json');validate('processed-file',old);
   const scan=await this.scan();
   const context=await this.readContext();
   const month=(date:string)=>{const d=new Date(date);return `${d.getFullYear()}-${d.getMonth()}`;};
   // Missing/mutated committed events indicate sync damage: preserve the last good canonical generation.
   for(const [id,digest]of Object.entries(old.events))if(scan.hashes[id]!==digest)throw Error('Committed event missing or changed; wait for sync or restore the immutable event');
   if(month(context.generated_at)===month(at)&&JSON.stringify(old.events)===JSON.stringify(scan.hashes)&&JSON.stringify(Object.fromEntries(Object.entries(old.rejected).filter(([k])=>k.startsWith('Events/'))))===JSON.stringify(scan.rejected))return {changed:false,generation:old.generation};
   const seed=await this.json('System/seed.json');validate('seed-file',seed);
   const result=consolidate(seed.state,scan.events);
   const processed:Processed={schema_version:1,events:scan.hashes,deferred:result.deferred,rejected:{...scan.rejected,...result.rejected},generation:old.generation+1};
   await this.publish(result.state,processed,at);return {changed:true,generation:processed.generation};
  });
 }
 private async publish(state:State,processed:Processed,at:string){
  const files=stateFiles(state,processed,at);for(const [p,schema]of Object.entries(canonicalFiles))validate(schema,files[p]);
  const text=renderFiles(state);const owner=await this.json('System/writer.json');
  const tx={schema_version:1,device_id:this.deviceId,epoch:owner.epoch,files,text};validate('transaction-file',tx);
  await this.atomic('System/transaction.json',tx);await this.applyTransaction(tx);
 }
 private async applyTransaction(tx:any){
  let writes=0;
  // Context is the only pet read surface and is published last, after every other output.
  for(const [p,v]of [...Object.entries(tx.files).filter(([p])=>p!=='Context/context.json'),...Object.entries(tx.text),['Context/context.json',tx.files['Context/context.json']]] as [string,unknown][]){
   await this.atomic(p,v,typeof v==='string');if(++writes===this.failAfterWrites)throw Error('Injected crash');
  }
  await fs.unlink(await this.safe('System/transaction.json'));
 }
 private async recover(){
  let tx:any;try{tx=await this.json('System/transaction.json');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e;}
  validate('transaction-file',tx);const owner=await this.json('System/writer.json');
  if(tx.device_id!==this.deviceId||tx.epoch!==owner.epoch)throw Error('Transaction belongs to another owner epoch');
  for(const [p,schema]of Object.entries(canonicalFiles))validate(schema,tx.files[p]);
  await this.applyTransaction(tx);
 }
 async transferOwnership(expectedOwner:string,newOwner:string,at=new Date().toISOString()):Promise<void>{
  // Explicit call from the current owner only; pets must be stopped and sync complete before transfer.
  await this.requireWriter();await this.locked(async()=>{await this.recover();const w=await this.json('System/writer.json');if(w.device_id!==expectedOwner)throw Error('Owner changed');const next={...w,device_id:newOwner,epoch:w.epoch+1,updated:at};validate('writer-file',next);await this.atomic('System/writer.json',next);});
 }
 /** Additive contract upgrade: preserve the pre-upgrade canonical files before new fields/events are written. */
 async upgradePlanningContract():Promise<void>{
  await this.requireWriter();const marker='System/planning-contract.json';
  try{if((await this.json(marker)).revision===1)return;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  const backup=await this.backupBeforeMigration();await this.locked(async()=>{await this.recover();const state=await this.readState(),processed:Processed=await this.json('Events/processed.json');await this.publish(state,{...processed,generation:processed.generation+1},new Date().toISOString());await this.atomic(marker,{schema_version:1,revision:1,api_version:'1.2.0',upgraded_at:new Date().toISOString(),backup:backup.split('/').pop()});});
 }
 async upgradeCompanionContract():Promise<void>{
  await this.requireWriter();
  const marker='System/companion-contract.json';
  try{if((await this.json(marker)).revision>=1)return;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  const backup=await this.backupBeforeMigration();
  await this.atomic(marker,{schema_version:1,revision:1,api_version:'1.1.0',upgraded_at:new Date().toISOString(),backup:backup.split('/').pop()});
 }
 async backupBeforeMigration(at=new Date().toISOString()):Promise<string>{
  await this.requireWriter();return this.locked(async()=>{
   await this.recover();const name=at.replaceAll(':','-')+'-'+randomUUID();const dest=await this.safe('System/backups/'+name);await fs.mkdir(dest,{recursive:true});
   for(const entry of ['Memory','Goals','Discovery','Activities','Context','Events','System']){
    const source=await this.safe(entry);
    if(entry==='System'){
     await fs.mkdir(path.join(dest,'System'));
     for(const name of await fs.readdir(source))if(name!=='backups'&&name!=='writer.lock')await fs.cp(await this.safe('System/'+name),path.join(dest,'System',name),{recursive:true,dereference:false});
    }else await fs.cp(source,path.join(dest,entry),{recursive:true,dereference:false});
   }
   await fs.writeFile(path.join(dest,'manifest.json'),JSON.stringify({schema_version:1,at,complete:true}));return dest;
  });
 }
}

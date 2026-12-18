import {it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {BrainStore} from '../src/storage';
const {SecondBrainBridge}=createRequire(import.meta.url)('../../obsidian-deskpet/plugin/second-brain.js');
it('consolidates the actual companion offline event and keeps accepted activities available across restart',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'brain-pet-integration-'));
 try{
  const store=new BrainStore(root,randomUUID()),at=new Date().toISOString();await store.initialize(at);
  const activity={id:'act-shared-fixture',created:at,updated:at,title:'Draw a leaf and compare two shapes.',minutes:15,mode:'make',energy:'low',target:null,related_goals:[],evidence:[],sensitive:false,status:'suggested',feedback:''};
  await store.event('activity.suggested',activity.id,{activity});await store.run();
  const app={plugins:{plugins:{}},vault:{adapter:{getBasePath:()=>root,read:(file:string)=>fs.readFile(path.join(root,file),'utf8')}}};
  const pet=new SecondBrainBridge(app);await pet.record(activity.id,'accepted');await store.run();
  expect((await store.readContext()).what_next.find(a=>a.id===activity.id)?.status).toBe('accepted');
  // A newly started pet only needs the shared snapshot to finish an accepted activity.
  await new SecondBrainBridge(app).record(activity.id,'completed');await store.run();
  expect((await store.readState()).activities[0].status).toBe('completed');
  expect((await store.readState()).accomplishments).toHaveLength(1);
  expect((await store.readContext()).what_next).toHaveLength(0);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

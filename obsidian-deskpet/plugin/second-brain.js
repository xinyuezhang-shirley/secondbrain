'use strict';
// Read filtered snapshots; only publish immutable producer events when the core API is offline.
const fs=require('fs').promises,path=require('path'),crypto=require('crypto');
const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid(now=Date.now()){let t=BigInt(now),head='';for(let i=0;i<10;i++){head=alphabet[Number(t%32n)]+head;t/=32n;}let bits=BigInt('0x'+crypto.randomBytes(10).toString('hex')),tail='';for(let i=0;i<16;i++){tail=alphabet[Number(bits%32n)]+tail;bits/=32n;}return head+tail;}
const id=(s,prefix)=>typeof s==='string'&&new RegExp('^'+prefix+'-[A-Za-z0-9_-]+$').test(s);
const list=x=>Array.isArray(x)?x:[];
const piece=p=>p&&typeof p.text==='string'&&['plan','step','month','none'].includes(p.source)?{text:p.text.slice(0,400),source:p.source,minutes:Number.isInteger(p.minutes)?p.minutes:null,milestone_id:typeof p.milestone_id==='string'?p.milestone_id:null,milestone:typeof p.milestone==='string'?p.milestone:null,done:Number.isInteger(p.done)?p.done:0,total:Number.isInteger(p.total)?p.total:0,label:typeof p.label==='string'?p.label:''}:null;
function snapshot(raw){
 if(!raw||raw.schema_version!==1||typeof raw.generated_at!=='string'||!Number.isFinite(Date.parse(raw.generated_at))||typeof raw.paused!=='boolean'||!Array.isArray(raw.goals)||!Array.isArray(raw.what_next))throw Error('Unsupported Second Brain snapshot');
 const goals=raw.goals.filter(g=>id(g.id,'goal')&&!g.sensitive&&typeof g.title==='string').map(g=>({id:g.id,title:g.title,status:g.status,type:g.type,note:g.note,year:g.year,progress:g.progress||'',next_step:g.next_step||'',next_piece:piece(g.next_piece),completed_milestones:list(g.completed_milestones),months:list(g.months).filter(m=>Number.isInteger(m.month)&&typeof m.objective==='string')}));
 const allowed=new Set(goals.map(g=>g.id));
 const activities=raw.paused?[]:raw.what_next.filter(a=>id(a.id,'act')&&!a.sensitive&&typeof a.title==='string'&&Number.isInteger(a.minutes)&&list(a.related_goals).every(g=>allowed.has(g))).map(a=>({id:a.id,title:a.title,minutes:a.minutes,mode:a.mode,energy:a.energy,target:typeof a.target==='string'?a.target:null,status:a.status,headline:a.headline||'',reason:a.reason||'',lane:a.lane||(list(a.related_goals).length?'goal':a.mode==='new'?'discovery':'curiosity'),resource_title:a.resource_title||'',cover:typeof a.cover==='string'&&a.cover.startsWith('Attachments/Covers/')&&!a.cover.includes('..')?a.cover:null}));
 return {schema_version:1,generated_at:raw.generated_at,paused:raw.paused,goals,activities,hobbies:list(raw.hobbies).filter(h=>!h.sensitive&&id(h.id,'hobby')).map(h=>({id:h.id,title:h.title,status:h.status})),accomplishments:list(raw.accomplishments).filter(a=>!a.sensitive&&id(a.id,'acc')).slice(-5).map(a=>({id:a.id,title:a.title,created:a.created}))};
}
function objectives(goals,now=new Date()){
 return goals.flatMap(g=>{const months=list(g.months),month=g.year===now.getFullYear()?months.find(m=>m.month===now.getMonth()+1):g.year>now.getFullYear()?months[0]:null;return month?[{goal_id:g.id,title:g.title,objective:month.objective,upcoming:g.year>now.getFullYear(),month:month.month,year:g.year}]:[];});
}
class SecondBrainBridge{
 constructor(app){this.app=app;this.last=null;this.unsub=null;this.apiObject=null;this.pending=new Map();}
 api(){const api=this.app.plugins?.plugins?.['second-brain']?.api;if(!api||!/^1\./.test(api.version||''))return null;return api;}
 watch(){const api=this.api();if(api===this.apiObject)return;this.unsub?.();this.unsub=null;this.apiObject=api;if(api?.on)this.unsub=api.on('change',()=>{this.dirty=true;});}
 dispose(){this.unsub?.();this.unsub=null;this.apiObject=null;}
 async read(){
  this.watch();const api=this.api();let cached=false;
  try{const raw=api?await api.getContext():JSON.parse(await this.app.vault.adapter.read('Personal System/Context/context.json'));this.last=snapshot(raw);}catch(e){if(!this.last)return {available:false,online:false,goals:[],activities:[],objectives:[],message:'Open Second Brain in Obsidian to create a context snapshot.'};cached=true;}
  for(const a of this.last.activities){delete a.cover_url;if(a.cover)try{const root=this.app.vault.adapter.getBasePath?.();if(!root)continue;const file=await fs.realpath(path.join(root,a.cover)),covers=await fs.realpath(path.join(root,'Attachments/Covers'));if(!file.startsWith(covers+path.sep))continue;const ext=path.extname(file).toLowerCase(),mime={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'}[ext];if(mime&&(await fs.stat(file)).size<3000000)a.cover_url='data:'+mime+';base64,'+(await fs.readFile(file)).toString('base64');}catch{}}
  return {available:true,online:!!api&&!cached,cached,...this.last,objectives:objectives(this.last.goals),message:cached?'Showing the last readable snapshot.':api?'':'Second Brain is offline. Showing saved context.'};
 }
 async suggest(options){
  if(![5,15,30,60,120].includes(options.minutes)||!['surprise','learn','make','relax','revisit','goal','move','new'].includes(options.mode)||![null,'low','medium','high'].includes(options.energy))throw Error('Choose a supported time, mode and energy.');
  const data=await this.read();if(!data.available)return data;if(data.paused)throw Error('Suggestions are paused in Second Brain.');
  const api=this.api();if(api&&data.online){await api.suggestActivities(options);return this.read();}
  return {...data,activities:data.activities.filter(a=>a.minutes<=options.minutes&&(options.mode==='surprise'||a.mode===options.mode)).slice(0,5),message:'Saved suggestions only. Open Second Brain for new choices.'};
 }
 async record(activityId,outcome){
  const data=await this.read(),a=data.activities?.find(a=>a.id===activityId);if(!a)throw Error('This activity is no longer in the snapshot.');
  if(!['accepted','dismissed','completed','added_to_today'].includes(outcome))throw Error('Unknown activity action.');
  const api=this.api();if(api&&data.online){await api.recordActivity(activityId,outcome);return {queued:false,target:a.target};}
  if(outcome==='added_to_today')throw Error('Open Second Brain to add this to today.');
  const key=activityId+':'+outcome;
  if(!this.pending.has(key))this.pending.set(key,{schema_version:1,id:ulid(),app:'obsidian-deskpet',type:'activity.'+outcome,at:new Date().toISOString(),ref:activityId,data:outcome==='accepted'?{}:{feedback:outcome==='completed'?'done':'not_today'}});
  await this.publish(this.pending.get(key));return {queued:true,target:a.target};
 }
 async publish(event){
  const root=this.app.vault.adapter.getBasePath?.();if(!root)throw Error('Offline event publishing requires a desktop vault.');
  const segments=['Personal System','Events','obsidian-deskpet',event.at.slice(0,10)];let dir=root;
  for(const s of segments){dir=path.join(dir,s);try{if((await fs.lstat(dir)).isSymbolicLink())throw Error('Unsafe event directory');}catch(e){if(e.code!=='ENOENT')throw e;await fs.mkdir(dir).catch(async err=>{if(err.code!=='EEXIST')throw err;});if((await fs.lstat(dir)).isSymbolicLink())throw Error('Unsafe event directory');}}
  const file=path.join(dir,event.id+'.json'),temp=file+'.'+crypto.randomUUID()+'.tmp',text=JSON.stringify(event,null,2)+'\n';
  const handle=await fs.open(temp,'wx',0o600);try{await handle.writeFile(text);await handle.sync();}finally{await handle.close();}
  try{await fs.link(temp,file);}catch(e){if(e.code!=='EEXIST'||await fs.readFile(file,'utf8')!==text)throw e;}finally{await fs.unlink(temp);}
 }
 async nextStep(id,text){
  const d=await this.read();if(!d.goals.some(g=>g.id===id)||typeof text!=='string'||text.length>500)throw Error('Invalid next step');
  if(d.online&&this.api()?.setNextStep){await this.api().setNextStep(id,text);return {queued:false};}
  await this.publish({schema_version:1,id:ulid(),app:'obsidian-deskpet',type:'goal.next_step_set',at:new Date().toISOString(),ref:id,data:{next_step:text}});return {queued:true};
 }
 async milestone(goalId,key){
  const data=await this.read(),g=data.goals.find(g=>g.id===goalId);
  if(!g||!g.months.some(m=>list(m.exercises).some(x=>m.month+':'+x.trim()===key)))throw Error('Unknown milestone');
  const api=this.api();if(data.online&&api?.completeMilestone){await api.completeMilestone(goalId,key);return {queued:false};}
  const pendingKey=goalId+':'+key;if(!this.pending.has(pendingKey))this.pending.set(pendingKey,{schema_version:1,id:ulid(),app:'obsidian-deskpet',type:'goal.milestone_completed',at:new Date().toISOString(),ref:goalId,data:{milestone:key}});
  await this.publish(this.pending.get(pendingKey));return {queued:true};
 }
 async openTarget(target){
  if(typeof target!=='string'||!target)return false;
  if(/^https:\/\//i.test(target)){const url=new URL(target);if(url.username||url.password)throw Error('Unsafe resource URL');require('electron').shell.openExternal(url.href);return true;}
  if(/^[a-z][a-z0-9+.-]*:/i.test(target)||target.startsWith('/')||target.split(/[\\/]/).some(x=>x==='..'||x.startsWith('.'))||/^(Diary|Inner Life|Records|Archive|copilot|Attachments)\//i.test(target))throw Error('This note is excluded from pet access.');
  const file=this.app.vault.getAbstractFileByPath(target);if(!file||file.extension!=='md')return false;await this.app.workspace.getLeaf('tab').openFile(file);return true;
 }
 async openCore(mode='index'){
  const command='second-brain:open-'+mode;
  if(this.app.commands?.commands?.[command]){this.app.commands.executeCommandById(command);return true;}
  throw Error('Enable Second Brain in Obsidian to open this view.');
 }
}
module.exports={SecondBrainBridge,snapshot,objectives,ulid};

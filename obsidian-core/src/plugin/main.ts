import {calendarMinutes} from '../planning';
import {App,FileSystemAdapter,ItemView,Menu,Modal,Notice,Plugin,PluginSettingTab,Setting,SuggestModal,TFile,WorkspaceLeaf,normalizePath} from 'obsidian';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {BrainStore,localDeviceId} from '../storage';
import {importConfirmed} from '../interests';
import {permitted} from '../privacy';
import {type Category,type State} from '../types';
import {ClaudeClient,AIUnavailable,CLAUDE_SECRET,DEFAULT_MODEL,type Secrets} from '../discovery/claude';
import {Catalog} from '../discovery/catalog';
import {Library} from '../discovery/library';
import {DiscoveryService,visibleRecommendation} from '../discovery/service';
import {Brain} from '../brain';
import {createAPI,type SecondBrainAPI} from '../api';
import {localStatistics,type ExtractionIndex,type IndexPort} from '../memory/memory';
import {ObsidianVault} from './vault';
import {ArchiveUI,type Mode,type MenuItem,type UIPort} from './ui';
import type {Field} from './views';

export const VIEW_TYPE='second-brain-archive';
type PluginData={model:string};
const DEFAULTS:PluginData={model:DEFAULT_MODEL};
const TICK_MS=3*60_000;
const MODES:Record<Mode,{name:string;icon:string}>={index:{name:'Index',icon:'library'},discovery:{name:'Discovery',icon:'book-open'},next:{name:'What next',icon:'compass'},goals:{name:'Goals',icon:'milestone'},memory:{name:'Memory',icon:'brain'},pinned:{name:'Pinned',icon:'pin'}};

class GoalPicker extends SuggestModal<{title:string;action?:()=>unknown}>{
 constructor(app:App,private items:{title:string;action?:()=>unknown}[],placeholder:string){super(app);this.setPlaceholder(placeholder);}
 getSuggestions(q:string){const k=q.toLowerCase();return this.items.filter(i=>i.title.toLowerCase().includes(k));}
 renderSuggestion(i:{title:string},el:HTMLElement){el.setText(i.title);}
 onChooseSuggestion(i:{action?:()=>unknown}){i.action?.();}
}
/** A plain form dialog for edits; resolves null when dismissed. */
class FormModal extends Modal{
 private done=false;
 constructor(app:App,private heading:string,private fields:Field[],private submit:string,private resolve:(v:Record<string,string>|null)=>void){super(app);}
 onOpen(){
  this.titleEl.setText(this.heading);const values:Record<string,string>={};
  for(const f of this.fields){
   values[f.key]=f.value??(f.options?.[0]?.[0]??'');
   const s=new Setting(this.contentEl).setName(f.label);
   if(f.type==='select')s.addDropdown(d=>{for(const [k,l] of f.options??[])d.addOption(k,l);d.setValue(values[f.key]).onChange(v=>values[f.key]=v);});
   else if(f.type==='textarea'){s.settingEl.addClass('sb-form-wide');s.addTextArea(t=>{t.setValue(values[f.key]).onChange(v=>values[f.key]=v);t.inputEl.rows=4;t.inputEl.style.width='100%';window.setTimeout(()=>t.inputEl.focus(),0);});}
   else s.addText(t=>{t.setValue(values[f.key]).onChange(v=>values[f.key]=v);t.inputEl.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();this.finish(values);}});});
  }
  new Setting(this.contentEl).addButton(b=>b.setButtonText(this.submit).setCta().onClick(()=>this.finish(values))).addButton(b=>b.setButtonText('Cancel').onClick(()=>this.close()));
 }
 private finish(v:Record<string,string>){this.done=true;this.resolve(v);this.close();}
 onClose(){this.contentEl.empty();if(!this.done)this.resolve(null);}
}
class ConfirmModal extends Modal{
 private done=false;
 constructor(app:App,private text:string,private yes:string,private resolve:(v:boolean)=>void){super(app);}
 onOpen(){this.contentEl.createEl('p',{text:this.text});new Setting(this.contentEl).addButton(b=>b.setButtonText(this.yes).setWarning().onClick(()=>{this.done=true;this.resolve(true);this.close();})).addButton(b=>b.setButtonText('Cancel').onClick(()=>this.close()));}
 onClose(){this.contentEl.empty();if(!this.done)this.resolve(false);}
}

class ArchiveView extends ItemView{
 ui:ArchiveUI|null=null;mode:Mode='index';private off:(()=>void)|null=null;
 constructor(leaf:WorkspaceLeaf,private plugin:SecondBrainPlugin){super(leaf);}
 getViewType(){return VIEW_TYPE;}
 getDisplayText(){return this.mode==='index'?'Second Brain':MODES[this.mode].name;}
 getIcon(){return MODES[this.mode].icon;}
 getState(){return {mode:this.mode};}
 async setState(state:unknown,result:Parameters<ItemView['setState']>[1]){
  const m=(state as {mode?:string})?.mode;if(m&&m in MODES)this.mode=m as Mode;
  if(this.ui){this.ui.mode=this.mode;this.ui.render();}
  await super.setState(state,result);
 }
 async onOpen(){
  const root=this.contentEl;root.empty();root.addClass('second-brain-host');
  const texture=this.plugin.asset('cotton-paper.jpg');if(texture)root.style.setProperty('--sb-paper-texture',`url("${texture}")`);
  const fiber=this.plugin.asset('paper-fiber.png');if(fiber)root.style.setProperty('--sb-paper-fiber',`url("${fiber}")`);
  if(!this.plugin.brain){root.createEl('p',{cls:'second-brain sb-empty',text:this.plugin.startupError??'Opening the archive.'});return;}
  this.ui=new ArchiveUI(root.createDiv(),this.plugin.port(this),this.mode);
  this.off=this.plugin.brain.on('change',()=>this.ui?.render());
  this.ui.render();
 }
 async onClose(){this.off?.();this.ui?.dispose();this.ui=null;}
 show(mode:Mode){this.mode=mode;if(this.ui){this.ui.mode=mode;this.ui.render();}(this.leaf as unknown as {updateHeader?:()=>void}).updateHeader?.();}
}

/** Extraction hashes live outside the vault: they describe this Mac's processing, not canonical data. */
function indexPort(vault:string):IndexPort{
 const file=path.join(os.homedir(),'Library/Application Support/Second Brain',`extraction-${createHash('sha256').update(vault).digest('hex').slice(0,12)}.json`);
 return {
  load:async()=>{try{const v=JSON.parse(await fs.readFile(file,'utf8'));if(v?.schema_version===1&&v.notes)return v as ExtractionIndex;}catch{}return {schema_version:1,notes:{}};},
  save:async v=>{await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});const t=file+'.tmp';await fs.writeFile(t,JSON.stringify(v),{mode:0o600});await fs.rename(t,file);},
 };
}

export default class SecondBrainPlugin extends Plugin{
 data:PluginData=DEFAULTS;brain:Brain|null=null;startupError:string|null=null;
 /** Public API for other plugins (the Obsidian deskpet). Null until the archive has loaded. */
 api:SecondBrainAPI|null=null;
 get service():DiscoveryService|null{return this.brain?.service??null;}
 asset(name:string){const dir=this.manifest.dir;return dir?this.app.vault.adapter.getResourcePath(normalizePath(`${dir}/assets/${name}`)):null;}
 async onload(){
  this.data={...DEFAULTS,...(await this.loadData()??{})};
  this.registerObsidianProtocolHandler('second-brain',params=>{const mode=params.view;if(mode&&Object.hasOwn(MODES,mode))void this.activate(mode as Mode);if(params.action==='today'&&params.activity&&this.api)void this.api.recordActivity(params.activity,'added_to_today').catch(e=>this.error(e));});
  this.registerView(VIEW_TYPE,leaf=>new ArchiveView(leaf,this));
  for(const [mode,{name,icon}] of Object.entries(MODES) as [Mode,{name:string;icon:string}][]){
   this.addRibbonIcon(icon,`Second Brain: ${name.toLowerCase()}`,()=>this.activate(mode));
   this.addCommand({id:`open-${mode}`,name:`Open ${name.toLowerCase()}`,callback:()=>this.activate(mode)});
  }
  this.addCommand({id:'consolidate-events',name:'Consolidate events now',callback:()=>void this.tick(true)});
  this.addCommand({id:'toggle-pause',name:'Pause or resume suggestions',callback:()=>void this.togglePause()});
  this.addCommand({id:'learn-from-notes',name:'Learn from recent notes',callback:()=>void this.learn()});
  this.addCommand({id:'exclude-current-note',name:'Exclude current note from AI',checkCallback:checking=>{const f=this.app.workspace.getActiveFile();if(!f||!this.brain)return false;if(!checking)void this.exclude(f.path);return true;}});
  this.registerEvent(this.app.workspace.on('file-menu',(menu,file)=>{if(!(file instanceof TFile)||file.extension!=='md'||!this.brain)return;const excluded=this.brain.state.settings.excluded_notes.includes(file.path);menu.addItem(i=>i.setTitle(excluded?'Include in Second Brain':'Exclude from Second Brain').setIcon('eye-off').onClick(()=>void this.exclude(file.path,excluded)));}));
  this.addSettingTab(new SecondBrainSettings(this.app,this));
  this.app.workspace.onLayoutReady(()=>void this.start());
 }
 onunload(){this.service?.dispose();this.api=null;}
 private async start(){
  try{
   const adapter=this.app.vault.adapter;if(!(adapter instanceof FileSystemAdapter))throw Error('Second Brain needs the desktop app.');
   const vault=await fs.realpath(adapter.getBasePath());
   const store=new BrainStore(vault,await localDeviceId());
   try{await fs.access(path.join(store.root,'System/schema-version.json'));}catch{await store.initialize();}
   const port=new ObsidianVault(this.app);
   const secrets=():Secrets|undefined=>(this.app as App&{secretStorage?:Secrets}).secretStorage;
   const service=new DiscoveryService(store,new ClaudeClient(secrets,()=>this.data.model),new Catalog(port),new Library(port));
   await service.load();
   if(!service.readOnly){await store.upgradeCompanionContract();await store.upgradePlanningContract();}
   this.brain=new Brain(service,{notes:async()=>this.app.vault.getMarkdownFiles().map(f=>({path:f.path,mtime:f.stat.mtime,read:()=>this.app.vault.cachedRead(f)})),availableMinutes:async()=>{try{return calendarMinutes(JSON.parse(await fs.readFile(path.join(os.homedir(),'Library/Application Support/Mycoto/google-calendar.json'),'utf8')));}catch{return null;}},processInbox:fn=>port.processInbox(fn)},indexPort(vault));
   this.api=createAPI(this.brain);
   await this.importInterests();
   this.registerEvent(this.app.vault.on('modify',f=>{if(f.path==='Home/Interests.md')void this.importInterests();}));
   await this.tick();
   this.registerInterval(window.setInterval(()=>void this.tick(),TICK_MS));
  }catch(e){this.startupError=e instanceof Error?e.message:String(e);console.error('Second Brain',e);}
  for(const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE))await (leaf.view as ArchiveView).onOpen();
 }
 /** Read-only import of the confirmed block. Restie owns Home/Interests.md; nothing is written back. */
 private async importInterests(){
  const svc=this.service;if(!svc||svc.readOnly)return;
  const f=this.app.vault.getFileByPath('Home/Interests.md');if(!f)return;
  try{if(await importConfirmed(svc.store,await this.app.vault.cachedRead(f),new Date().toISOString()))await svc.load();}catch(e){console.warn('Second Brain interests import',e);}
 }
 async tick(loud=false){
  if(!this.service)return;
  try{await this.service.tick();await this.brain?.preparePool();if(loud)new Notice('Events consolidated.');}
  catch(e){console.warn('Second Brain consolidation',e);if(loud)this.error(e);}
 }
 private async togglePause(){
  if(!this.service)return;const s=this.service.state.settings;
  try{await this.service.configure({...s,paused:!s.paused});new Notice(s.paused?'Suggestions resumed.':'Suggestions paused.');}catch(e){this.error(e);}
 }
 private async learn(){
  if(!this.brain)return;
  try{const r=await this.brain.learn();new Notice(r.read?`Read ${r.read} changed notes; ${r.learned} new guesses to review in Memory.`:'No changed notes since the last pass.');}catch(e){this.error(e);}
 }
 private async exclude(file:string,include=false){
  const svc=this.service;if(!svc)return;const s=svc.state.settings;
  const excluded_notes=include?s.excluded_notes.filter(n=>n!==file):[...new Set([...s.excluded_notes,file])];
  try{await svc.configure({...s,excluded_notes});new Notice(include?'Included in Second Brain.':'Excluded from Second Brain. It will not be sent to an AI provider.');}catch(e){this.error(e);}
 }
 async activate(mode:Mode){
  const existing=this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
  const leaf=existing??this.app.workspace.getLeaf('tab');
  if(!existing)await leaf.setViewState({type:VIEW_TYPE,active:true,state:{mode}});
  else (leaf.view as ArchiveView).show(mode);
  await this.app.workspace.revealLeaf(leaf);
 }
 error(e:unknown){
  const text=e instanceof AIUnavailable||e instanceof Error?e.message:'Something went wrong. Nothing was changed.';
  new Notice(text,6000);
 }
 private menu(event:MouseEvent,items:MenuItem[]){
  const m=new Menu();
  for(const item of items){
   if(item==='separator'){m.addSeparator();continue;}
   m.addItem(i=>{i.setTitle(item.children?item.title+'…':item.title).setDisabled(!!item.disabled);
    i.onClick(()=>{if(item.children)new GoalPicker(this.app,item.children.filter((c):c is {title:string;action?:()=>unknown}=>c!=='separator'),item.title).open();else item.action?.();});});
  }
  m.showAtMouseEvent(event);
 }
 private openNote(p:string){const f=this.app.vault.getFileByPath(normalizePath(p));if(f)void this.app.workspace.getLeaf('tab').openFile(f);else new Notice('That note is no longer there.');}
 port(view:ArchiveView):UIPort{
  const brain=this.brain!,svc=brain.service,vault=new ObsidianVault(this.app);
  return {
   state:()=>svc.state as State,readOnly:()=>svc.readOnly,status:()=>svc.status,busy:()=>brain.working,working:()=>brain.working,
   resource:p=>vault.resource(p),open:mode=>view.show(mode),
   settings:()=>{const s=(this.app as App&{setting?:{open:()=>void;openTabById:(id:string)=>void}}).setting;s?.open();s?.openTabById(this.manifest.id);},
   refresh:(c:Category,id?:string)=>id?svc.refresh(c,id):brain.refresh(c),
   refreshAll:async()=>{for(const c of ['books','audiobooks','podcasts','films','documentaries','essays','courses','skills','experiences','creative_prompts'] as Category[])await brain.refresh(c);},
   pin:id=>svc.pin(id),feedback:(id,k,d)=>svc.feedback(id,k,d),reflect:id=>svc.reflect(id),
   fileNote:(id,t)=>svc.fileNote(id,t),goal:(id,g)=>svc.addToGoal(id,g),seeAlso:(id,k)=>svc.seeAlso(id,k),
   setAside:(id,k)=>svc.setAside(id,k),restore:id=>svc.restore(id),talk:(id,t,h)=>svc.talk(id,t,h),
   shelf:c=>svc.state?svc.shelf(c):[],allowed:r=>visibleRecommendation(r,svc.state),
   menu:(e,items)=>this.menu(e,items),notice:t=>new Notice(t),error:e=>this.error(e),
   commit:c=>brain.commit(c),
   prompt:(title,fields,submit)=>new Promise(r=>new FormModal(this.app,title,fields,submit,r).open()),
   confirm:(text,yes)=>new Promise(r=>new ConfirmModal(this.app,text,yes,r).open()),
   openNote:p=>this.openNote(p),
   openTarget:t=>{if(/^https:\/\//.test(t))window.open(t,'_blank','noopener');else this.openNote(t);},
   learn:()=>brain.learn(),
   statistics:()=>svc.state.settings.local_statistics?localStatistics(this.app.vault.getMarkdownFiles().map(f=>f.path)):null,
   annualPlans:year=>this.app.vault.getMarkdownFiles().filter(f=>f.path.startsWith('Plans/Annual Plans/')&&(f.path.includes(String(year))||f.basename.includes(String(year)))).map(f=>({path:f.path,title:f.basename})),
   findPlanResources:id=>brain.findPlanResources(id),
   firstSteps:()=>brain.firstSteps,suggestFirstSteps:()=>brain.suggestFirstSteps(),acceptFirstStep:(id,step)=>brain.acceptFirstStep(id,step),skipFirstStep:id=>brain.skipFirstStep(id),
   proposePlan:(id,manual)=>brain.proposePlan(id,manual),savePlan:(id,plan)=>brain.saveDraft(id,plan),approvePlan:id=>brain.approvePlan(id),
   suggest:(minutes,mode,energy)=>brain.suggest({minutes,mode,energy}),suggestions:()=>brain.lastSuggestions,nextStatus:()=>brain.nextStatus,
   record:(id,o,f,e)=>brain.record(id,o,f,e),addToToday:id=>brain.addToToday(id),
  };
 }
 async save(){await this.saveData(this.data);}
}

class SecondBrainSettings extends PluginSettingTab{
 constructor(app:App,private plugin:SecondBrainPlugin){super(app,plugin);}
 display(){
  const {containerEl:c}=this;c.empty();
  const secrets=(this.app as App&{secretStorage?:Secrets}).secretStorage;
  const svc=this.plugin.service;
  new Setting(c).setName('Claude').setHeading();
  const has=!!secrets&&!!(secrets.getSecret(CLAUDE_SECRET) as string|null);
  new Setting(c).setName('API key')
   .setDesc(!secrets?'Obsidian secret storage is unavailable, so suggestions stay off. Keys are never saved anywhere else.':has?'A key is saved in Obsidian secret storage. Paste a new one to replace it.':'Stored only in Obsidian secret storage, never in the vault or plugin data.')
   .addText(t=>{t.inputEl.type='password';t.setPlaceholder(has?'Saved':'Paste key');t.setDisabled(!secrets);
    t.inputEl.addEventListener('change',()=>{const v=t.getValue().trim();if(!v||!secrets)return;void Promise.resolve(secrets.setSecret(CLAUDE_SECRET,v)).then(()=>{t.setValue('');new Notice('Key saved.');this.display();});});});
  new Setting(c).setName('Model').setDesc(`Default ${DEFAULT_MODEL}.`).addText(t=>t.setValue(this.plugin.data.model).onChange(async v=>{this.plugin.data.model=v.trim()||DEFAULT_MODEL;await this.plugin.save();}));
  if(!svc){c.createEl('p',{text:this.plugin.startupError??'The archive is still opening.'});return;}
  const s=svc.state.settings,ro=svc.readOnly;
  const update=async(patch:Partial<State['settings']>)=>{try{await svc.configure({...svc.state.settings,...patch});}catch(e){this.plugin.error(e);}this.display();};
  new Setting(c).setName('Suggestions').setHeading();
  if(ro)c.createEl('p',{text:'This device reads the archive but does not write to it.'});
  new Setting(c).setName('Pause all inference and suggestions').addToggle(t=>t.setValue(s.paused).setDisabled(ro).onChange(v=>void update({paused:v})));
  new Setting(c).setName('Daily learning and project budget').setDesc('Maximum minutes prepared across approved goals; rest and leisure remain optional.').addDropdown(d=>{for(const n of [15,30,45,60,90,120])d.addOption(String(n),n+' minutes');d.setValue(String(s.planning_preferences?.daily_minutes??45)).setDisabled(ro).onChange(v=>void update({planning_preferences:{learning_start:null,learning_end:null,...s.planning_preferences,daily_minutes:Number(v)}}));});
  for(const [key,label] of [['learning_start','Preferred learning hours: from'],['learning_end','Preferred learning hours: until']] as const)new Setting(c).setName(label).addDropdown(d=>{d.addOption('','Unset');for(let h=0;h<24;h++)d.addOption(String(h),String(h).padStart(2,'0')+':00');d.setValue(s.planning_preferences?.[key]===null||s.planning_preferences?.[key]===undefined?'':String(s.planning_preferences[key])).setDisabled(ro).onChange(v=>void update({planning_preferences:{daily_minutes:45,learning_start:null,learning_end:null,...s.planning_preferences,[key]:v===''?null:Number(v)}}));});
  new Setting(c).setName('Shelf size').addSlider(sl=>sl.setLimits(4,16,1).setValue(s.shelf_size).setDynamicTooltip().setDisabled(ro).onChange(v=>void update({shelf_size:v,interest_count:Math.min(s.interest_count,v)})));
  new Setting(c).setName('From your interests').setDesc('Items per shelf; the rest are worth exploring.').addSlider(sl=>sl.setLimits(0,s.shelf_size,1).setValue(s.interest_count).setDynamicTooltip().setDisabled(ro).onChange(v=>void update({interest_count:v})));
  const labels:Record<keyof typeof s.weights,string>={interests:'Existing interests',goals:'Goals',emerging:'Emerging interests',novelty:'Novelty',dormant:'Dormant interests'};
  for(const k of Object.keys(labels) as (keyof typeof s.weights)[])
   new Setting(c).setName(labels[k]).addSlider(sl=>sl.setLimits(0,100,5).setValue(Math.round(s.weights[k]*100)).setDynamicTooltip().setDisabled(ro).onChange(v=>{const w={...svc.state.settings.weights,[k]:v/100};const total=Object.values(w).reduce((a,b)=>a+b,0)||1;void update({weights:Object.fromEntries(Object.entries(w).map(([a,b])=>[a,Math.round(b/total*100)/100])) as typeof s.weights});}));
  new Setting(c).setName('Privacy').setHeading();
  new Setting(c).setName('Excluded folders').setDesc('Never sent to an AI provider or written to context.json. One per line.')
   .addTextArea(t=>{t.setValue(s.excluded_folders.join('\n')).setDisabled(ro);t.inputEl.rows=6;t.inputEl.addEventListener('change',()=>void update({excluded_folders:t.getValue().split('\n').map(x=>x.trim()).filter(Boolean).map(x=>x.replace(/\/?$/,'/'))}));});
  new Setting(c).setName('Excluded notes').setDesc('Vault paths, one per line.')
   .addTextArea(t=>{t.setValue(s.excluded_notes.join('\n')).setDisabled(ro);t.inputEl.rows=3;t.inputEl.addEventListener('change',()=>void update({excluded_notes:t.getValue().split('\n').map(x=>x.trim()).filter(Boolean)}));});
  new Setting(c).setName('Local-only statistics').setDesc('Lets excluded notes count toward statistics that never leave this Mac.').addToggle(t=>t.setValue(s.local_statistics).setDisabled(ro).onChange(v=>void update({local_statistics:v})));
 }
}

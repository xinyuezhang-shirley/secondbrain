import {App,FileSystemAdapter,ItemView,Menu,Notice,Plugin,PluginSettingTab,Setting,SuggestModal,WorkspaceLeaf,normalizePath} from 'obsidian';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import {BrainStore,localDeviceId} from '../storage';
import {importConfirmed} from '../interests';
import {type Category,type State} from '../types';
import {ClaudeClient,AIUnavailable,CLAUDE_SECRET,DEFAULT_MODEL,type Secrets} from '../discovery/claude';
import {Catalog} from '../discovery/catalog';
import {Library} from '../discovery/library';
import {DiscoveryService,visibleRecommendation} from '../discovery/service';
import {ObsidianVault} from './vault';
import {ArchiveUI,type Mode,type MenuItem,type UIPort} from './ui';

export const VIEW_TYPE='second-brain-archive';
type PluginData={model:string};
const DEFAULTS:PluginData={model:DEFAULT_MODEL};
const TICK_MS=3*60_000;

class GoalPicker extends SuggestModal<{title:string;action?:()=>unknown}>{
 constructor(app:App,private items:{title:string;action?:()=>unknown}[]){super(app);this.setPlaceholder('Add to a goal');}
 getSuggestions(q:string){const k=q.toLowerCase();return this.items.filter(i=>i.title.toLowerCase().includes(k));}
 renderSuggestion(i:{title:string},el:HTMLElement){el.setText(i.title);}
 onChooseSuggestion(i:{action?:()=>unknown}){i.action?.();}
}

class ArchiveView extends ItemView{
 ui:ArchiveUI|null=null;mode:Mode='index';private off:(()=>void)|null=null;
 constructor(leaf:WorkspaceLeaf,private plugin:SecondBrainPlugin){super(leaf);}
 getViewType(){return VIEW_TYPE;}
 getDisplayText(){return this.mode==='index'?'Second Brain':this.mode==='pinned'?'Pinned':'Discovery';}
 getIcon(){return this.mode==='pinned'?'pin':this.mode==='discovery'?'book-open':'library';}
 getState(){return {mode:this.mode};}
 async setState(state:unknown,result:Parameters<ItemView['setState']>[1]){
  const m=(state as {mode?:string})?.mode;if(m==='index'||m==='discovery'||m==='pinned')this.mode=m;
  if(this.ui){this.ui.mode=this.mode;this.ui.render();}
  await super.setState(state,result);
 }
 async onOpen(){
  const root=this.contentEl;root.empty();root.addClass('second-brain-host');
  const texture=this.plugin.asset('cotton-paper.jpg');if(texture)root.style.setProperty('--sb-paper-texture',`url("${texture}")`);
  if(!this.plugin.service){root.createEl('p',{cls:'second-brain sb-empty',text:this.plugin.startupError??'Opening the archive.'});return;}
  this.ui=new ArchiveUI(root.createDiv(),this.plugin.port(this),this.mode);
  this.off=this.plugin.service.onChange(()=>this.ui?.render());
  this.ui.render();
 }
 async onClose(){this.off?.();this.ui?.dispose();this.ui=null;}
 show(mode:Mode){this.mode=mode;if(this.ui){this.ui.mode=mode;this.ui.render();}(this.leaf as unknown as {updateHeader?:()=>void}).updateHeader?.();}
}

export default class SecondBrainPlugin extends Plugin{
 data:PluginData=DEFAULTS;service:DiscoveryService|null=null;startupError:string|null=null;private busy=0;
 asset(name:string){const dir=this.manifest.dir;return dir?this.app.vault.adapter.getResourcePath(normalizePath(`${dir}/assets/${name}`)):null;}
 async onload(){
  this.data={...DEFAULTS,...(await this.loadData()??{})};
  this.registerView(VIEW_TYPE,leaf=>new ArchiveView(leaf,this));
  this.addRibbonIcon('library','Second Brain index',()=>this.activate('index'));
  this.addRibbonIcon('book-open','Second Brain discovery',()=>this.activate('discovery'));
  this.addRibbonIcon('pin','Second Brain pinned',()=>this.activate('pinned'));
  this.addCommand({id:'open-index',name:'Open index',callback:()=>this.activate('index')});
  this.addCommand({id:'open-discovery',name:'Open discovery',callback:()=>this.activate('discovery')});
  this.addCommand({id:'open-pinned',name:'Open pinned',callback:()=>this.activate('pinned')});
  this.addCommand({id:'consolidate-events',name:'Consolidate events now',callback:()=>void this.tick(true)});
  this.addCommand({id:'toggle-pause',name:'Pause or resume suggestions',callback:()=>void this.togglePause()});
  this.addSettingTab(new SecondBrainSettings(this.app,this));
  this.app.workspace.onLayoutReady(()=>void this.start());
 }
 onunload(){this.service?.dispose();}
 private async start(){
  try{
   const adapter=this.app.vault.adapter;if(!(adapter instanceof FileSystemAdapter))throw Error('Second Brain needs the desktop app.');
   const vault=await fs.realpath(adapter.getBasePath());
   const store=new BrainStore(vault,await localDeviceId());
   try{await fs.access(path.join(store.root,'System/schema-version.json'));}catch{await store.initialize();}
   const port=new ObsidianVault(this.app);
   const secrets=():Secrets|undefined=>(this.app as App&{secretStorage?:Secrets}).secretStorage;
   this.service=new DiscoveryService(store,new ClaudeClient(secrets,()=>this.data.model),new Catalog(port),new Library(port));
   await this.service.load();
   if(!this.service.readOnly){
    const interests=this.app.vault.getFileByPath('Home/Interests.md');
    if(interests)await importConfirmed(store,await this.app.vault.cachedRead(interests),new Date().toISOString());
   }
   await this.tick();
   this.registerInterval(window.setInterval(()=>void this.tick(),TICK_MS));
  }catch(e){this.startupError=e instanceof Error?e.message:String(e);console.error('Second Brain',e);}
  for(const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE))await (leaf.view as ArchiveView).onOpen();
 }
 async tick(loud=false){
  if(!this.service)return;
  try{await this.service.tick();if(loud)new Notice('Events consolidated.');}
  catch(e){console.warn('Second Brain consolidation',e);if(loud)this.error(e);}
 }
 private async togglePause(){
  if(!this.service)return;const s=this.service.state.settings;
  await this.service.configure({...s,paused:!s.paused});new Notice(s.paused?'Suggestions resumed.':'Suggestions paused.');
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
    i.onClick(()=>{if(item.children)new GoalPicker(this.app,item.children.filter((c):c is {title:string;action?:()=>unknown}=>c!=='separator')).open();else item.action?.();});});
  }
  m.showAtMouseEvent(event);
 }
 private async run<T>(fn:()=>Promise<T>):Promise<T>{this.busy++;try{return await fn();}finally{this.busy--;}}
 port(view:ArchiveView):UIPort{
  const svc=this.service!,vault=new ObsidianVault(this.app);
  return {
   state:()=>svc.state as State,readOnly:()=>svc.readOnly,status:()=>svc.status,busy:()=>this.busy>0,
   resource:p=>vault.resource(p),open:mode=>view.show(mode),
   settings:()=>{const s=(this.app as App&{setting?:{open:()=>void;openTabById:(id:string)=>void}}).setting;s?.open();s?.openTabById(this.manifest.id);},
   refresh:(c:Category,id?:string)=>this.run(()=>svc.refresh(c,id)),
   refreshAll:()=>this.run(()=>svc.refreshAll()),
   pin:id=>svc.pin(id),feedback:(id,k,d)=>svc.feedback(id,k,d),reflect:id=>svc.reflect(id),
   fileNote:(id,t)=>svc.fileNote(id,t),goal:(id,g)=>svc.addToGoal(id,g),seeAlso:(id,k)=>svc.seeAlso(id,k),
   shelf:c=>svc.state?svc.shelf(c):[],allowed:r=>visibleRecommendation(r,svc.state),
   menu:(e,items)=>this.menu(e,items),notice:t=>new Notice(t),error:e=>this.error(e),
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

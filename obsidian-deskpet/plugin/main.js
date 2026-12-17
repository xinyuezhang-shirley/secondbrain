'use strict';
const {Plugin,ItemView,Notice}=require('obsidian');
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const core=(()=>{
'use strict';
const crypto = require('crypto');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const day = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function tasks(text,path) {
  let fence=null, front=false;
  return text.split('\n').flatMap((raw,line)=>{
    if(line===0 && raw.trim()==='---'){front=true;return [];}
    if(front){if(raw.trim()==='---')front=false;return [];}
    const f=raw.match(/^\s*(`{3,}|~{3,})/);
    if(f){if(!fence)fence=f[1];else if(f[1][0]===fence[0]&&f[1].length>=fence.length)fence=null;return [];}
    if(fence)return [];
    const m=raw.match(/^\s*[-*+] \[([ xX])\] (.+)$/);
    if(!m)return [];
    return [{path,line,raw,fingerprint:hash(raw),text:m[2],done:m[1]!==' ',due:m[2].match(/📅\s*(\d{4}-\d{2}-\d{2})/)?.[1]||'',recurring:m[2].includes('🔁')}];
  });
}
function toggle(text,t) {
  const rows=text.split('\n');
  if(!Number.isInteger(t.line)||t.line<0||hash(rows[t.line]||'')!==t.fingerprint)throw Error('This task changed in Obsidian. Refresh before checking it off.');
  if(rows[t.line].includes('🔁'))throw Error('Open this recurring task in Obsidian so Tasks can create its next occurrence.');
  rows[t.line]=rows[t.line].replace(/^(\s*[-*+] \[)([ xX])(\])/,(_,a,b,c)=>a+(b===' '?'x':' ')+c);
  return rows.join('\n');
}
function capture(p) {
  const kind=p.kind;
  if(!['task','dream','idea'].includes(kind))throw Error('Choose task, dream, or idea.');
  const body=String(p.body||'').trim();if(!body||body.length>100000)throw Error('Enter some text (up to 100,000 characters).');
  const date=String(p.date||day());if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date)))throw Error('Choose a valid date.');
  if(kind==='task'){
    const line='- [ ] '+body.replace(/\r?\n/g,' ').replace(/^[-*+] \[[ xX]\]\s*/,'')+(p.due?' 📅 '+date:'');
    return {kind,path:'Tasks/Task Inbox.md',content:line,append:true};
  }
  const title=String(p.title||body.split('\n')[0].slice(0,60)).trim();
  const slug=title.replace(/[\\/:*?"<>|#\[\]\x00-\x1f]/g,' ').replace(/\s+/g,' ').replace(/^\.+|\.+$/g,'').trim().slice(0,90)||'Untitled';
  const folder=kind==='dream'?'Inner Life/Dreams':'Inbox';
  const header=`---\ntitle: ${JSON.stringify(title)}\ntype: ${kind==='dream'?'dream':'fleeting-note'}\ndate: ${date}\ncreated: ${day()}\n`;
  const content=kind==='dream'?`${header}date_precision: day\ndream_title: ${JSON.stringify(title)}\npeople: []\nplaces: []\nemotions: []\nthemes: []\nrecurring_symbols: []\nrelated_dreams: []\n---\n\n# ${title}\n\n## Dream\n\n${body}\n\n## Details\n\n### People and characters\n\n### Places\n\n### Emotions\n\n### Symbols and recurring themes\n\n## My reflections\n\n> Personal associations are possibilities, not objective explanations. Keep the original dream account above unchanged.\n\n## Related dreams\n`:`${header}---\n\n# ${title}\n\n${body}\n`;
  return {kind,path:`${folder}/${date} ${slug}.md`,content,append:false};
}
function appendTask(text,line){const marker='<!-- Add your tasks here. -->';return text.includes(marker)?text.replace(marker,marker+'\n'+line):text.replace(/\s*$/,'')+'\n\n'+line+'\n';}
return {hash,day,tasks,toggle,capture,appendTask};

})();
const TYPE='mycoto-companion';
class MycotoView extends ItemView {
  constructor(leaf,plugin){super(leaf);this.plugin=plugin;this.token=crypto.randomBytes(24).toString('hex');}
  getViewType(){return TYPE;}getDisplayText(){return 'Mycoto';}getIcon(){return 'sparkles';}
  async onOpen(){
    this.contentEl.empty();this.contentEl.style.padding='0';this.contentEl.style.overflow='hidden';
    const root=this.plugin.manifest.dir;
    const base=this.app.vault.adapter.getResourcePath(root+'/index.html').split('?')[0].replace(/index\.html$/,'');
    const [html,css]=await Promise.all([this.app.vault.adapter.read(root+'/index.html'),this.app.vault.adapter.read(root+'/ui.css')]);
    this.frame=this.contentEl.createEl('iframe',{attr:{title:'Mycoto companion',sandbox:'allow-scripts allow-same-origin'}});
    Object.assign(this.frame.style,{width:'100%',height:'100%',border:'0',display:'block'});
    this.frame.srcdoc=html.replace('<link rel="stylesheet" href="ui.css">',`<style>${css}</style>`).replace('<!--CONFIG-->',`<base href="${base.replace(/"/g,'&quot;')}"><script>window.MYCOTO_TOKEN=${JSON.stringify(this.token)};<\/script>`);
    this.listener=async e=>{
      if(e.data?.token!==this.token||e.data?.type!=='mycoto-request')return;
      const {id,action,payload}=e.data;
      try{const result=await this.plugin.handle(action,payload||{});this.reply({id,result});}catch(err){this.reply({id,error:err.message||String(err)});}
    };
    this.hostWindow=this.frame.ownerDocument.defaultView;
    this.hostWindow.addEventListener('message',this.listener);
  }
  reply(data){this.frame?.contentWindow?.postMessage({type:'mycoto-response',token:this.token,...data},'*');}
  async onClose(){this.hostWindow?.removeEventListener('message',this.listener);}
}
module.exports=class MycotoPlugin extends Plugin {
  async onload(){
    this.previews=new Map();this.undo=[];this.index=new Map();this.session=null;
    this.registerView(TYPE,leaf=>new MycotoView(leaf,this));
    this.addRibbonIcon('sparkles','Open Mycoto',()=>this.open());
    this.addCommand({id:'open',name:'Open companion',callback:()=>this.open()});
    this.registerObsidianProtocolHandler('mycoto',()=>this.open());
    for(const event of ['modify','delete','rename'])this.registerEvent(this.app.vault.on(event,()=>this.index.clear()));
  }
  async open(){
    let leaf=this.app.workspace.getLeavesOfType(TYPE)[0];
    if(!leaf){leaf=this.app.workspace.openPopoutLeaf({width:1000,height:760});await leaf.setViewState({type:TYPE,active:true});}
    await this.app.workspace.revealLeaf(leaf);
  }
  async entries(){
    const files=this.app.vault.getMarkdownFiles().filter(f=>! /^(Archive|Templates|copilot)\//i.test(f.path)&&!['Migration Log.md','Needs Review.md'].includes(f.path));
    const out=[];
    for(let i=0;i<files.length;i+=24)await Promise.all(files.slice(i,i+24).map(async f=>{
      if(f.stat.size>2000000)return;
      let v=this.index.get(f.path);if(!v||v.mtime!==f.stat.mtime){const text=await this.app.vault.cachedRead(f);v={path:f.path,title:f.basename,mtime:f.stat.mtime,text,tasks:core.tasks(text,f.path)};this.index.set(f.path,v);}out.push(v);
    }));return out;
  }
  async snapshot(query=''){
    const notes=await this.entries(),today=core.day();
    const allTasks=notes.flatMap(n=>n.tasks),pending=allTasks.filter(t=>!t.done).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
    const q=String(query).toLowerCase().trim(),tokens=q.split(/\s+/).filter(Boolean);
    const matching=notes.map(n=>({...n,score:tokens.reduce((s,t)=>s+(n.title.toLowerCase().includes(t)?10:0)+(n.text.toLowerCase().includes(t)?1:0),0)})).filter(n=>!q||tokens.every(t=>n.text.toLowerCase().includes(t)||n.title.toLowerCase().includes(t))).sort((a,b)=>q?b.score-a.score:b.mtime-a.mtime);
    const summarize=n=>({path:n.path,title:n.title,mtime:n.mtime,excerpt:n.text.replace(/^---\n[\s\S]*?\n---\n/,'').replace(/[#>*`]/g,'').trim().slice(0,190)});
    return {vault:this.app.vault.getName(),today,counts:{notes:notes.length,tasks:pending.length,dreams:notes.filter(n=>n.path.startsWith('Inner Life/Dreams/')).length},tasks:pending,results:matching.slice(0,100).map(summarize),dreams:notes.filter(n=>n.path.startsWith('Inner Life/Dreams/')).sort((a,b)=>b.mtime-a.mtime).slice(0,80).map(summarize),creative:notes.filter(n=>n.path.startsWith('Creative/')).sort((a,b)=>b.mtime-a.mtime).slice(0,80).map(summarize),copilot:!!this.app.plugins.getPlugin('copilot')};
  }
  async savePreview(id){
    const p=this.previews.get(id);if(!p)throw Error('Preview expired. Preview your entry again.');this.previews.delete(id);
    const vault=this.app.vault;
    if(p.append){
      const file=vault.getAbstractFileByPath(p.path);if(!file)throw Error('Task Inbox was moved. Open Obsidian to locate it.');
      let before,after;await vault.process(file,text=>{before=text;after=core.appendTask(text,p.content);return after;});this.undo.push({path:p.path,before,after});
    }else{
      let target=p.path,i=2;while(vault.getAbstractFileByPath(target))target=p.path.replace(/\.md$/,` (${i++}).md`);
      await vault.create(target,p.content);p.path=target;this.undo.push({path:target,before:null,after:p.content});
    }
    this.index.clear();return {path:p.path};
  }
  async handle(action,p){
    const vault=this.app.vault;
    switch(action){
      case 'snapshot':return this.snapshot(p.query);
      case 'read':{const f=vault.getAbstractFileByPath(p.path);if(!f||f.extension!=='md')throw Error('Note not found.');return {path:f.path,text:await vault.read(f)};}
      case 'open':{const f=vault.getAbstractFileByPath(p.path);if(!f||f.extension!=='md')throw Error('Note not found.');const leaf=this.app.workspace.getLeaf('tab');await leaf.openFile(f);return true;}
      case 'preview':{const draft=core.capture(p);const id=crypto.randomBytes(16).toString('hex');if(this.previews.size>30)this.previews.clear();this.previews.set(id,draft);return {id,...draft};}
      case 'save':return this.savePreview(p.id);
      case 'toggle':{const f=vault.getAbstractFileByPath(p.path);if(!f||f.extension!=='md')throw Error('Task note not found.');let before,after;await vault.process(f,t=>{before=t;after=core.toggle(t,p);return after;});this.undo.push({path:p.path,before,after});this.index.clear();return true;}
      case 'undo':{const item=this.undo.at(-1);if(!item)throw Error('No capture or task change to undo in this session.');const f=vault.getAbstractFileByPath(item.path);if(!f)throw Error('Note has moved.');if(item.before===null){if(await vault.read(f)!==item.after)throw Error('This note changed since capture. Open it in Obsidian to review.');await this.app.fileManager.trashFile(f);}else await vault.process(f,t=>{if(t!==item.after)throw Error('This note changed since your last action. Undo in Obsidian instead.');return item.before;});this.undo.pop();this.index.clear();return true;}
      case 'agent-status':return this.agentStatus();
      case 'agent-send':{
        const text=String(p.text||'').trim();if(!text||text.length>100000)throw Error('Enter a prompt.');
        const copilot=this.app.plugins.getPlugin('copilot'),manager=copilot?.agentSessionManager;
        if(!manager)throw Error('Open Copilot Agent once in Obsidian to initialize your existing agent.');
        if(!this.session||this.session.getStatus()==='closed')this.session=await manager.getOrCreateActiveSession();
        if(!this.session?.sendPrompt)throw Error('This Copilot version needs a compatibility update.');
        const {turn}=this.session.sendPrompt(text);this.lastAgentError=null;
        Promise.resolve(turn).catch(e=>{this.lastAgentError=e.message||String(e);});return this.agentStatus();
      }
      case 'agent-stop':if(this.session)await this.session.cancel();return this.agentStatus();
      case 'copilot-open':{const c=this.app.plugins.getPlugin('copilot');if(!c)throw Error('Copilot is not enabled.');await c.activateAgentView();return true;}
      default:throw Error('Unknown action.');
    }
  }
  agentStatus(){
    const manager=this.app.plugins.getPlugin('copilot')?.agentSessionManager;
    const session=this.session||manager?.getActiveSession();
    if(!session)return {available:!!manager,status:'idle',messages:[],backend:'Existing Copilot agent'};
    const ui=manager?.getChatUIState?.(session.internalId);
    return {available:!!manager,status:session.getStatus(),backend:session.backendId,error:this.lastAgentError,messages:(session.store?.getDisplayMessages?.()||[]).map(m=>({id:m.id,text:m.message,sender:m.sender,error:!!m.isErrorMessage})),needsAttention:session.getStatus()==='awaiting_permission'||!!ui?.getPendingAskUserQuestions?.()?.length};
  }
};

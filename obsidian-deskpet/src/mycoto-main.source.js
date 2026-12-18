'use strict';
const {Plugin,ItemView,Notice,requestUrl}=require('obsidian');
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const core=require('./core');
const brainBridge=require('./second-brain');
const TYPE='mycoto-companion';
const WEEKLY='Tasks/Weekly Tasks.md',DIARY='Diary',DIARY_TEMPLATE='Templates/Daily Diary Template.md';
// Promises come from the desktop Mycoto (pixel room app), which keeps this note in sync.
const PROMISES='Tasks/Promises.md',PROMISE_TAG=/(^|\s)#promise\b/;
// The next 14 days of calendar events, shared with the desktop Mycoto. Local to this Mac, never in the vault.
const SHARED_CAL_DAYS=14,SHARE_EVERY=10*60*1000;
const PET={w:230,h:260};
const CAL_SECRET='mycoto-calendar-links',CAL_TTL=5*60*1000;
function calendarLink(raw){
  const text=String(raw||'').trim().replace(/^webcals?:\/\//i,'https://');
  if(!text||text.length>2000)throw Error('Paste the calendar’s iCal link.');
  let url;try{url=new URL(text);}catch(e){throw Error('That does not look like a calendar link.');}
  if(url.protocol!=='https:')throw Error('Use the https (or webcal) iCal link.');
  return url.toString();
}
class MycotoView extends ItemView {
  constructor(leaf,plugin){super(leaf);this.plugin=plugin;}
  getViewType(){return TYPE;}getDisplayText(){return 'Mycoto';}getIcon(){return 'sparkles';}
  async onOpen(){
    this.contentEl.empty();
    window.setTimeout(()=>{try{this.leaf?.detach();}catch(e){} this.plugin.showPet();},40);
  }
}
module.exports=class MycotoPlugin extends Plugin {
  async onload(){
    this.previews=new Map();this.undo=[];this.index=new Map();this.session=null;this.secondBrain=new brainBridge.SecondBrainBridge(this.app);
    this.win=null;this.quitting=false;this.draining=false;this.opening=null;
    this.registerView(TYPE,leaf=>new MycotoView(leaf,this));
    this.addRibbonIcon('sparkles','Show Mycoto',()=>this.showPet({focus:true}));
    this.addCommand({id:'open',name:'Show Mycoto',callback:()=>this.showPet({focus:true})});
    this.addCommand({id:'hide',name:'Hide Mycoto',callback:()=>this.hidePet()});
    this.registerObsidianProtocolHandler('mycoto',()=>this.showPet({focus:true}));
    for(const event of ['modify','delete','rename'])this.registerEvent(this.app.vault.on(event,()=>this.index.clear()));
    this.drag=null;this.dragTimer=null;this.cursorBusy=false;this.calCache=new Map();
    this.registerInterval(window.setInterval(()=>this.drain(),40));
    this.registerInterval(window.setInterval(()=>this.pushCursor(),40));
    this.app.workspace.onLayoutReady(()=>{
      for(const leaf of [...this.app.workspace.getLeavesOfType(TYPE)]){try{leaf.detach();}catch(e){}}
      this.showPet();
      this.shareCalendar(false);
    });
    this.registerInterval(window.setInterval(()=>this.shareCalendar(false),SHARE_EVERY));
  }
  onunload(){this.secondBrain?.dispose();this.stopDrag();this.quitting=true;if(this.win&&!this.win.isDestroyed())this.win.destroy();this.win=null;}
  remote(){try{return require('@electron/remote');}catch(e){try{return require('electron').remote;}catch(e2){return null;}}}
  startDrag(gx,gy){
    const remote=this.remote(),win=this.win;
    if(!remote||!win||win.isDestroyed())return false;
    this.drag={gx,gy,until:Date.now()+60000};
    const follow=()=>{
      const d=this.drag;
      if(!d||!this.win||this.win.isDestroyed()||Date.now()>d.until){this.stopDrag();return;}
      const c=remote.screen.getCursorScreenPoint();
      const x=Math.round(c.x-d.gx),y=Math.round(c.y-d.gy);
      if(x!==d.x||y!==d.y){d.x=x;d.y=y;this.win.setPosition(x,y);}
    };
    follow();
    if(!this.dragTimer)this.dragTimer=window.setInterval(follow,8);
    return true;
  }
  stopDrag(){
    if(this.dragTimer)window.clearInterval(this.dragTimer);
    this.dragTimer=null;this.drag=null;
  }
  async pushCursor(){
    const win=this.win;
    if(!win||win.isDestroyed()||!win.isVisible()||this.cursorBusy)return;
    const remote=this.remote();if(!remote)return;
    this.cursorBusy=true;
    try{
      const c=remote.screen.getCursorScreenPoint(),b=win.getBounds();
      await win.webContents.executeJavaScript(`window.mycotoCursor&&window.mycotoCursor(${c.x},${c.y},${b.x},${b.y},${b.width},${b.height})`);
    }catch(e){}
    finally{this.cursorBusy=false;}
  }
  hidePet(){if(this.win&&!this.win.isDestroyed())this.win.hide();}
  showPet(opts={}){
    const run=async()=>{
      if(!this.win||this.win.isDestroyed())await this.createPet();
      this.reveal(opts);
    };
    if(this.opening)return this.opening.then(run);
    this.opening=run().catch(err=>{console.error('Mycoto',err);new Notice('Mycoto could not float on the desktop. '+(err&&err.message?String(err.message).slice(0,160):''));}).finally(()=>{this.opening=null;});
    return this.opening;
  }
  reveal(opts){
    const win=this.win;if(!win||win.isDestroyed())return;
    if(opts&&opts.focus){win.show();win.focus();}
    else if(!win.isVisible())win.showInactive();
  }
  async createPet(){
    const remote=(()=>{try{return require('@electron/remote');}catch(e){return require('electron').remote;}})();
    if(!remote)throw new Error('Desktop windows are unavailable.');
    const {BrowserWindow,screen}=remote;
    const saved=await this.loadData()||{};
    const parentBounds=remote.getCurrentWindow().getBounds();
    const area=screen.getDisplayMatching(parentBounds).workArea;
    const savedOnScreen=Number.isFinite(saved.right)&&saved.right>area.x+80&&saved.right<=area.x+area.width+20&&Number.isFinite(saved.bottom)&&saved.bottom>area.y+80&&saved.bottom<=area.y+area.height+20;
    let right=savedOnScreen?saved.right:area.x+area.width-24;
    let bottom=savedOnScreen?saved.bottom:area.y+area.height-12;
    right=Math.min(Math.max(right,area.x+PET.w),area.x+area.width);
    bottom=Math.min(Math.max(bottom,area.y+PET.h),area.y+area.height);
    const placeAt={x:Math.round(right-PET.w),y:Math.round(bottom-PET.h),width:PET.w,height:PET.h};
    const win=new BrowserWindow({
      ...placeAt,
      transparent:true,frame:false,alwaysOnTop:true,skipTaskbar:true,hasShadow:false,
      resizable:false,movable:true,minimizable:false,maximizable:false,fullscreenable:false,
      show:false,roundedCorners:false,backgroundColor:'#00000000',acceptFirstMouse:true,
      webPreferences:{nodeIntegration:true,contextIsolation:false,sandbox:false,backgroundThrottling:false,webSecurity:false}
    });
    this.win=win;
    try{remote.require('@electron/remote/main').enable(win.webContents);}catch(e){console.error('Mycoto remote',e);}
    win.setBackgroundColor('#00000000');
    // skipTransformProcessType keeps macOS delivering clicks to a floating transparent window.
    win.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:false,skipTransformProcessType:true});
    win.setAlwaysOnTop(true,'floating');
    win.setIgnoreMouseEvents(false);
    win.on('close',event=>{if(!this.quitting){event.preventDefault();win.hide();}});
    win.on('closed',()=>{if(this.win===win)this.win=null;});
    let moveTimer=null,suppressRemember=true;
    const remember=()=>{
      if(suppressRemember||win.isDestroyed())return;
      const b=win.getBounds();
      this.loadData().then(prev=>this.saveData({...(prev||{}),right:b.x+b.width,bottom:b.y+b.height}));
    };
    win.on('move',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(remember,400);});
    win.webContents.on('console-message',(event,level,message)=>{
      const text=typeof message==='string'?message:event&&event.message;
      if(text==='mycoto:wake')this.drain();
    });
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',(event,url)=>{if(/^https?:/i.test(String(url)))event.preventDefault();});
    const startScale=Number.isFinite(Number(saved.scale))?Math.min(1.55,Math.max(0.48,Number(saved.scale))):0.7;
    const url=this.app.vault.adapter.getResourcePath(this.manifest.dir+'/index.html');
    win.webContents.on('did-finish-load',()=>win.webContents.setZoomFactor(1));
    try{await win.loadURL(url);win.webContents.setZoomFactor(1);}
    catch(err){
      try{
        const abs=path.join(this.app.vault.adapter.getBasePath(),this.manifest.dir,'index.html');
        await win.loadFile(abs);
      }catch(err2){
        if(!win.isDestroyed())win.destroy();
        if(this.win===win)this.win=null;
        throw err2;
      }
    }
    if(!win.isDestroyed()){
      await win.webContents.executeJavaScript('window.mycotoApplyScale&&window.mycotoApplyScale('+startScale+')');
      win.showInactive();
      setTimeout(()=>{suppressRemember=false;},500);
    }
  }
  async drain(){
    const win=this.win;
    if(!win||win.isDestroyed()||!win.isVisible())return;
    if(this.draining){this.drainAgain=true;return;}
    this.draining=true;this.drainAgain=false;
    try{
      const batch=await win.webContents.executeJavaScript('window.mycotoBridge?window.mycotoBridge.take():[]');
      if(!Array.isArray(batch))return;
      for(const item of batch){
        let msg;
        try{msg={id:item.id,result:await this.handle(item.action,item.payload||{})};}
        catch(err){msg={id:item.id,error:err&&err.message||String(err)};}
        if(win.isDestroyed())return;
        const arg=JSON.stringify(msg).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
        await win.webContents.executeJavaScript('window.mycotoBridge&&window.mycotoBridge.deliver('+arg+')');
      }
    }catch(e){}
    finally{this.draining=false;if(this.drainAgain){this.drainAgain=false;this.drain();}}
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
    const allTasks=notes.flatMap(n=>n.tasks),pending=allTasks.filter(t=>!t.done&&t.path!==PROMISES).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
    // Promises stay separate from plain tasks: open ones, plus ones finished today.
    const promises=(notes.find(n=>n.path===PROMISES)?.tasks||[]).filter(t=>PROMISE_TAG.test(t.text)&&(!t.done||!t.text.includes('✅')||t.text.includes('✅ '+today)));
    const q=String(query).toLowerCase().trim(),tokens=q.split(/\s+/).filter(Boolean);
    const matching=notes.map(n=>({...n,score:tokens.reduce((s,t)=>s+(n.title.toLowerCase().includes(t)?10:0)+(n.text.toLowerCase().includes(t)?1:0),0)})).filter(n=>!q||tokens.every(t=>n.text.toLowerCase().includes(t)||n.title.toLowerCase().includes(t))).sort((a,b)=>q?b.score-a.score:b.mtime-a.mtime);
    const summarize=n=>({path:n.path,title:n.title,mtime:n.mtime,excerpt:n.text.replace(/^---\n[\s\S]*?\n---\n/,'').replace(/[#>*`]/g,'').trim().slice(0,190)});
    const dayName=core.weekday(today),weekNote=notes.find(n=>n.path===WEEKLY);
    const week=(weekNote&&core.weekTasks(weekNote.text,dayName,WEEKLY))||{day:dayName,path:WEEKLY,items:[],missing:!weekNote,noColumn:!!weekNote};
    week.items=week.items.filter(t=>!t.placeholder);
    const diaryPath=`${DIARY}/${today}.md`;
    return {vault:this.app.vault.getName(),today,week,diary:{path:diaryPath,exists:!!this.app.vault.getAbstractFileByPath(diaryPath)},counts:{notes:notes.length,tasks:week.items.filter(t=>!t.done).length,promises:promises.filter(t=>!t.done).length,dreams:notes.filter(n=>n.path.startsWith('Inner Life/Dreams/')).length},tasks:pending,promises,results:matching.slice(0,100).map(summarize),dreams:notes.filter(n=>n.path.startsWith('Inner Life/Dreams/')).sort((a,b)=>b.mtime-a.mtime).slice(0,80).map(summarize),creative:notes.filter(n=>n.path.startsWith('Creative/')).sort((a,b)=>b.mtime-a.mtime).slice(0,80).map(summarize),copilot:!!this.app.plugins.getPlugin('copilot')};
  }
  secrets(){const s=this.app.secretStorage;return s&&typeof s.getSecret==='function'&&typeof s.setSecret==='function'?s:null;}
  async calendarLinks(){
    const s=this.secrets();
    if(s){try{const v=await s.getSecret(CAL_SECRET);if(v){const links=JSON.parse(v);if(Array.isArray(links))return links;}}catch(e){}}
    const d=await this.loadData()||{};
    return Array.isArray(d.calendars)?d.calendars:[];
  }
  async storeCalendarLinks(links){
    const prev=await this.loadData()||{},s=this.secrets();
    if(s){
      try{
        await s.setSecret(CAL_SECRET,JSON.stringify(links));
        if('calendars' in prev){const {calendars,...rest}=prev;await this.saveData(rest);}
        return 'Obsidian’s secret storage';
      }catch(e){}
    }
    await this.saveData({...prev,calendars:links});
    return 'Mycoto’s plugin settings';
  }
  async calendarToday(force){
    const date=core.day(),r=await this.calendarSpan([date],force);
    return {configured:r.configured,date,calendars:r.calendars,events:r.days[0],errors:r.errors,fetchedAt:r.fetchedAt};
  }
  async calendarWeek(start,force){
    const dates=core.weekDates(start||core.day()),r=await this.calendarSpan(dates,force);
    return {configured:r.configured,today:core.day(),start:dates[0],prev:core.addDays(dates[0],-7),next:core.addDays(dates[0],7),days:dates.map((date,i)=>({date,events:r.days[i]})),errors:r.errors,fetchedAt:r.fetchedAt};
  }
  async calendarSpan(dates,force){
    const links=await this.calendarLinks();
    if(!links.length)return {configured:false,days:dates.map(()=>[]),errors:[]};
    const now=Date.now(),errors=[];
    const perLink=await Promise.all(links.map(async(link,i)=>{
      let c=this.calCache.get(link);
      if(force||!c||now-c.at>CAL_TTL){
        try{
          const r=await requestUrl({url:link,method:'GET',throw:false});
          if(r.status>=400)throw Error(r.status===404?`Calendar ${i+1} link no longer works. It may have been reset in Google.`:`Calendar ${i+1} answered ${r.status}.`);
          const text=r.text||'';
          if(!/BEGIN:VCALENDAR/.test(text))throw Error(`Calendar ${i+1} is not an iCal feed.`);
          c={at:now,text};this.calCache.set(link,c);
        }catch(e){
          errors.push(/^Calendar \d/.test(e&&e.message)?e.message:`Could not reach calendar ${i+1}.`);
          if(!c)return dates.map(()=>[]);
        }
      }
      try{return core.calendarDays(c.text,dates);}catch(e){errors.push(`Calendar ${i+1} could not be read.`);return dates.map(()=>[]);}
    }));
    const days=dates.map((_,d)=>{
      const seen=new Set(),events=[];
      for(const e of perLink.flatMap(l=>l[d])){const k=`${e.allDay}|${e.start}|${e.title}`;if(!seen.has(k)){seen.add(k);events.push(e);}}
      return events.sort((a,b)=>(a.allDay===b.allDay?(a.start||0)-(b.start||0)||a.title.localeCompare(b.title):a.allDay?-1:1));
    });
    const fetched=Math.min(...links.map(l=>this.calCache.get(l)?.at||now));
    return {configured:true,calendars:links.length,days,errors,fetchedAt:fetched};
  }
  /** Writes upcoming events for the desktop Mycoto (macOS only). Titles and times only; the iCal links stay in secret storage. */
  async shareCalendar(force){
    if(process.platform!=='darwin')return;
    try{
      const os=require('os');
      const dir=path.join(os.homedir(),'Library','Application Support','Mycoto');
      const file=path.join(dir,'google-calendar.json');
      const dates=Array.from({length:SHARED_CAL_DAYS},(_,i)=>core.addDays(core.day(),i));
      const r=await this.calendarSpan(dates,!!force);
      const events=r.configured?r.days.flatMap((evs,i)=>evs.map(e=>({date:dates[i],title:e.title,allDay:e.allDay,start:e.start,end:e.end}))):[];
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(file+'.tmp',JSON.stringify({configured:!!r.configured,source:'google-ical',writtenAt:Date.now(),fetchedAt:r.fetchedAt||null,days:dates,events,errors:r.errors||[]}));
      fs.renameSync(file+'.tmp',file);
    }catch(e){console.error('Mycoto calendar share',e);}
  }
  async diaryTemplate(){
    const f=this.app.vault.getAbstractFileByPath(DIARY_TEMPLATE);
    return f&&f.extension==='md'?this.app.vault.read(f):'';
  }
  async previewWeek(p){
    const file=this.app.vault.getAbstractFileByPath(WEEKLY);
    if(!file)throw Error('Tasks/Weekly Tasks.md is missing. Open Obsidian to restore it.');
    const dayName=core.weekday();
    const {replaced}=core.weekAdd(await this.app.vault.read(file),dayName,p.body);
    const line='- [ ] '+String(p.body).replace(/\r?\n/g,' ').trim();
    return {kind:'week',path:WEEKLY,day:dayName,body:p.body,content:`${dayName} · ${line}${replaced?'\n\nReplaces the “Add a task” placeholders in this cell.':''}`};
  }
  async previewDiary(p){
    const date=core.validDate(p.date),path=`${DIARY}/${date}.md`;
    const file=this.app.vault.getAbstractFileByPath(path);
    const existing=file?await this.app.vault.read(file):null;
    const next=core.diaryEntry(existing,await this.diaryTemplate(),p);
    const body=String(p.body).trim(),mood=String(p.mood||'').trim();
    const content=existing==null?next:`Adds to “What happened”:\n\n${body}${mood?`\n\nMood: ${mood}`:''}`;
    return {kind:'diary',path,date,body:p.body,mood:p.mood,exists:existing!=null,content};
  }
  async savePreview(id){
    const p=this.previews.get(id);if(!p)throw Error('Preview expired. Preview your entry again.');this.previews.delete(id);
    const vault=this.app.vault;
    if(p.kind==='week'){
      const file=vault.getAbstractFileByPath(WEEKLY);if(!file)throw Error('Weekly Tasks was moved. Open Obsidian to locate it.');
      let before,after;await vault.process(file,text=>{before=text;after=core.weekAdd(text,p.day,p.body).text;return after;});
      this.undo.push({path:WEEKLY,before,after});this.index.clear();return {path:WEEKLY};
    }
    if(p.kind==='diary'){
      const file=vault.getAbstractFileByPath(p.path);
      if(file){
        let before,after;await vault.process(file,text=>{before=text;after=core.diaryEntry(text,'',p);return after;});
        this.undo.push({path:p.path,before,after});
      }else{
        if(!vault.getAbstractFileByPath(DIARY))await vault.createFolder(DIARY);
        const content=core.diaryEntry(null,await this.diaryTemplate(),p);
        await vault.create(p.path,content);this.undo.push({path:p.path,before:null,after:content});
      }
      this.index.clear();return {path:p.path};
    }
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
      case 'brain-next-step':return this.secondBrain.nextStep(p.id,p.text);
      case 'brain-milestone':return this.secondBrain.milestone(p.id,p.key);
      case 'brain-context':return this.secondBrain.read();
      case 'brain-suggest':return this.secondBrain.suggest(p);
      case 'brain-record':return this.secondBrain.record(p.id,p.outcome);
      case 'brain-open-target':return this.secondBrain.openTarget(p.target);
      case 'brain-open':return this.secondBrain.openCore(p.mode);
      case 'snapshot':return this.snapshot(p.query);
      case 'read':{const f=vault.getAbstractFileByPath(p.path);if(!f||f.extension!=='md')throw Error('Note not found.');return {path:f.path,text:await vault.read(f)};}
      case 'open':{const f=vault.getAbstractFileByPath(p.path);if(!f||f.extension!=='md')throw Error('Note not found.');const leaf=this.app.workspace.getLeaf('tab');await leaf.openFile(f);return true;}
      case 'preview':{const draft=p.kind==='task'?await this.previewWeek(p):p.kind==='diary'?await this.previewDiary(p):core.capture(p);const id=crypto.randomBytes(16).toString('hex');if(this.previews.size>30)this.previews.clear();this.previews.set(id,draft);return {id,...draft};}
      case 'save':return this.savePreview(p.id);
      case 'toggle':{const f=vault.getAbstractFileByPath(p.path);if(!f||f.extension!=='md')throw Error('Task note not found.');let before,after;await vault.process(f,t=>{before=t;after=p.week?core.weekToggle(t,p):core.toggle(t,p);return after;});this.undo.push({path:p.path,before,after});this.index.clear();return true;}
      case 'undo':{const item=this.undo.at(-1);if(!item)throw Error('No capture or task change to undo in this session.');const f=vault.getAbstractFileByPath(item.path);if(!f)throw Error('Note has moved.');if(item.before===null){if(await vault.read(f)!==item.after)throw Error('This note changed since capture. Open it in Obsidian to review.');await this.app.fileManager.trashFile(f);}else await vault.process(f,t=>{if(t!==item.after)throw Error('This note changed since your last action. Undo in Obsidian instead.');return item.before;});this.undo.pop();this.index.clear();return true;}
      case 'calendar':return this.calendarToday(!!p.force);
      case 'calendar-week':return this.calendarWeek(p.start?core.validDate(p.start):null,!!p.force);
      case 'calendar-add':{
        const link=calendarLink(p.link);
        const r=await requestUrl({url:link,method:'GET',throw:false}).catch(()=>null);
        if(!r||r.status>=400||!/BEGIN:VCALENDAR/.test(r.text||''))throw Error('That link did not return a calendar. Copy the “Secret address in iCal format”.');
        this.calCache.set(link,{at:Date.now(),text:r.text});
        const links=await this.calendarLinks();
        if(!links.includes(link))links.push(link);
        const where=await this.storeCalendarLinks(links.slice(0,12));
        this.shareCalendar(false);
        return {...await this.calendarToday(false),storedIn:where};
      }
      case 'calendar-clear':{await this.storeCalendarLinks([]);this.calCache.clear();this.shareCalendar(false);return this.calendarToday(false);}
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
      case 'copilot-open':{const c=this.app.plugins.getPlugin('copilot');if(!c)throw Error('Copilot is not enabled.');if(this.win&&!this.win.isDestroyed())this.win.setAlwaysOnTop(false);await c.activateAgentView();return true;}
      case 'hide':this.stopDrag();this.hidePet();return true;
      case 'float':if(this.win&&!this.win.isDestroyed())this.win.setAlwaysOnTop(true,'floating');return true;
      case 'scale':{
        const scale=Math.min(1.55,Math.max(0.48,Number(p.scale)));
        if(!Number.isFinite(scale))throw Error('Choose a size.');
        const prev=await this.loadData()||{};
        await this.saveData({...prev,scale});
        return {scale};
      }
      case 'drag-start':{
        const gx=Number(p.gx),gy=Number(p.gy);
        if(!Number.isFinite(gx)||!Number.isFinite(gy))return false;
        return this.startDrag(gx,gy);
      }
      case 'drag-end':{const moved=!!(this.drag&&Number.isFinite(this.drag.x));this.stopDrag();return {moved};}
      case 'park':{
        const remote=this.remote();
        if(!remote||!this.win||this.win.isDestroyed())return false;
        const area=remote.screen.getDisplayNearestPoint(remote.screen.getCursorScreenPoint()).workArea;
        const b=this.win.getBounds();
        this.win.setBounds({x:Math.round(area.x+area.width-16-b.width),y:Math.round(area.y+area.height-8-b.height),width:b.width,height:b.height});
        return true;
      }
      case 'move':{
        if(!this.win||this.win.isDestroyed())return false;
        const x=Math.round(Number(p.x)),y=Math.round(Number(p.y));
        if(!Number.isFinite(x)||!Number.isFinite(y))return false;
        this.win.setPosition(x,y);
        return true;
      }
      case 'layout':{
        if(!this.win||this.win.isDestroyed())return false;
        const width=Math.min(720,Math.max(150,Math.round(Number(p.width))));
        const height=Math.min(1100,Math.max(140,Math.round(Number(p.height))));
        if(!Number.isFinite(width)||!Number.isFinite(height))return false;
        const b=this.win.getBounds();
        let x,y,w=width,h=height;
        if(this.drag)return true;
        if(Number.isFinite(Number(p.right))&&Number.isFinite(Number(p.bottom))){
          x=Math.round(Number(p.right)-w);
          y=Math.round(Number(p.bottom)-h);
        }else if(Number.isFinite(Number(p.cx))&&Number.isFinite(Number(p.bottom))){
          x=Math.round(Number(p.cx)-w/2);
          y=Math.round(Number(p.bottom)-h);
        }else{
          x=Math.round(b.x+b.width/2-w/2);
          y=Math.round(b.y+b.height-h);
        }
        try{
          const area=require('@electron/remote').screen.getDisplayMatching(b).workArea;
          w=Math.min(w,Math.max(180,area.width-8));
          h=Math.min(h,Math.max(160,area.height-8));
          x=Math.min(Math.max(x,area.x),area.x+area.width-w);
          y=Math.min(Math.max(y,area.y),area.y+area.height-h);
        }catch(e){}
        if(Math.abs(b.x-x)<2&&Math.abs(b.y-y)<2&&Math.abs(b.width-w)<2&&Math.abs(b.height-h)<2)return true;
        this.win.setBounds({x,y,width:w,height:h});
        return true;
      }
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

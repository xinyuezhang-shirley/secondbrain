'use strict';
const $=s=>document.querySelector(s),pending=new Map();let seq=0,data,tab='home',filter='all',model,app,moving=!matchMedia('(prefers-reduced-motion: reduce)').matches,previewId=null,notePath='',polling=false,agentBusy=false,queryTimer;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function api(action,payload={}){return new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('Obsidian did not respond. Keep Obsidian open and try again.'));},90000);pending.set(id,{resolve,reject,timer});parent.postMessage({type:'mycoto-request',token:window.MYCOTO_TOKEN,id,action,payload},'*');});}
window.addEventListener('message',e=>{if(e.source!==parent||e.data?.token!==window.MYCOTO_TOKEN||e.data?.type!=='mycoto-response')return;const p=pending.get(e.data.id);if(!p)return;pending.delete(e.data.id);clearTimeout(p.timer);e.data.error?p.reject(Error(e.data.error)):p.resolve(e.data.result);});
function toast(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,6500);}
function report(err){toast(err.message||String(err));react('流汗','Something needs a little attention.');}
async function react(expression,text){if(text)$('#speech').textContent=text;if(model)try{await model.expression(expression);}catch{} }
const moods={home:['腮红','A little space for everything on your mind.'],tasks:['呆','One thing at a time. We have room.'],dreams:['爱心眼','Let’s catch it before it fades.'],creative:['星星眼','Something lovely could start here.'],ask:['➡️wink','Your existing agent, right here with us.']};
function localDay(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function taskRows(items){if(!items.length)return '<div class="empty">Nothing here right now. A little breathing room.</div>';return items.map(t=>`<div class="task"><input type="checkbox" aria-label="Complete ${esc(t.text)}" data-task="${esc(JSON.stringify(t))}"><div class="task-body"><p>${esc(t.text)}</p><small>${esc(t.path.replace(/\.md$/,''))}</small>${t.due?`<span class="due">${t.due<localDay()?'Past due · ':''}${esc(t.due)}</span>`:''}</div><button data-note="${esc(t.path)}" title="Read source note">↗</button></div>`).join('');}
function cards(items){return items.length?items.map(n=>`<button class="note-card" data-note="${esc(n.path)}"><strong>${esc(n.title)}</strong><p>${esc(n.excerpt)}</p><small>${esc(n.path.replace(/\.md$/,''))}</small></button>`).join(''):'<div class="empty">No notes found. Try a different word or capture a new thought.</div>';}
function quickCapture(){return '<div class="capture-buttons"><button data-capture="task"><b>☑</b>Add a task<small>Get it off your mind</small></button><button data-capture="dream"><b>☾</b>Catch a dream<small>Keep the strange details</small></button><button data-capture="idea"><b>✧</b>Keep an idea<small>Let it become something</small></button></div>';}
function render(){
  if(!data)return;
  const titles={home:'What’s on your mind?',tasks:'A little direction.',dreams:'From the other side of sleep.',creative:'Make room for possibility.',ask:'Think out loud with me.'};$('#heading').textContent=titles[tab];document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  let html='';
  if(tab==='home')html=`<p class="intro">${data.counts.notes.toLocaleString()} notes, ${data.counts.dreams} dreams, and room for your next idea.</p>${quickCapture()}<input class="search" id="search" type="search" placeholder="Find a thought, a project, a fragment…" aria-label="Search vault"><div id="searchResults"><div class="section-head"><h3>On your horizon</h3><small>${data.counts.tasks} open tasks</small></div>${taskRows(data.tasks.slice(0,4))}<div class="section-head"><h3>Recently in your orbit</h3></div>${cards(data.results.slice(0,4))}</div>`;
  if(tab==='tasks'){let items=data.tasks.filter(t=>filter==='all'||filter==='today'&&t.due===localDay()||filter==='overdue'&&t.due&&t.due<localDay()||filter==='undated'&&!t.due);html=`<div class="section-head"><span class="count">${items.length} tasks · showing up to 150</span><button class="primary" data-capture="task">+ Add task</button></div><div class="filters">${[['all','All'],['today','Today'],['overdue','Past due'],['undated','No date']].map(([k,v])=>`<button class="${filter===k?'active':''}" data-filter="${k}">${v}</button>`).join('')}</div>${taskRows(items.slice(0,150))}`;}
  if(tab==='dreams'||tab==='creative')html=`<p class="intro">${tab==='dreams'?'Your original words, kept intact. Open any entry to revisit it.':'Your characters, writing, art, and unfinished possibilities.'}</p><button class="primary" data-capture="${tab==='dreams'?'dream':'idea'}">+ ${tab==='dreams'?'Capture a dream':'Capture an idea'}</button><div class="section-head"><h3>Recent notes</h3></div>${cards(tab==='dreams'?data.dreams:data.creative)}`;
  if(tab==='ask')html=`<p class="intro">Uses your current Copilot agent and its existing settings. Prompts run with that agent’s tools and permissions.</p><div class="agent-controls"><span id="agentState">Connecting…</span><button class="quiet" id="copilotOpen">Open Copilot ↗</button></div><div id="agentAttention" hidden class="notice">Your agent needs a decision. <button id="reviewAgent">Review in Copilot ↗</button></div><div id="messages"></div><form id="askForm"><label for="askText">Tell Mycoto what you need</label><textarea id="askText" placeholder="What should I work on today? Or: help me find a thread through my recent dreams."></textarea><div class="ask-send"><button type="button" class="quiet" id="stopAgent">Stop</button><button type="submit" class="primary" id="sendAgent">Ask my agent ✦</button></div></form>`;
  $('#content').innerHTML=html;wire();if(tab==='ask')pollAgent();
}
function wire(){
  $('#content').querySelectorAll('[data-capture]').forEach(b=>b.onclick=()=>capture(b.dataset.capture));
  $('#content').querySelectorAll('[data-note]').forEach(b=>b.onclick=()=>readNote(b.dataset.note));
  $('#content').querySelectorAll('[data-task]').forEach(b=>b.onchange=async()=>{b.disabled=true;try{await api('toggle',JSON.parse(b.dataset.task));react('星星眼','A little less to carry. Nice work.');await refresh();}catch(e){b.checked=false;b.disabled=false;report(e);}});
  $('#content').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render();});
  if($('#search'))$('#search').oninput=e=>{const q=e.target.value;clearTimeout(queryTimer);queryTimer=setTimeout(async()=>{try{const result=await api('snapshot',{query:q});if(tab==='home'&&$('#search')?.value===q){$('#searchResults').innerHTML=cards(result.results);$('#searchResults').querySelectorAll('[data-note]').forEach(b=>b.onclick=()=>readNote(b.dataset.note));}}catch(e){report(e);}},220);};
  if($('#askForm')){
    $('#copilotOpen').onclick=$('#reviewAgent').onclick=()=>api('copilot-open').catch(report);
    $('#stopAgent').onclick=()=>api('agent-stop').then(pollAgent).catch(report);
    $('#askForm').onsubmit=async e=>{e.preventDefault();const text=$('#askText').value.trim();if(!text||agentBusy)return;const btn=$('#sendAgent');btn.disabled=true;try{await api('agent-send',{text});$('#askText').value='';react('呆','Following the thread…');await pollAgent();}catch(err){report(err);btn.disabled=false;}};
  }
}
async function refresh(){try{data=await api('snapshot');$('#connection').textContent=data.vault;$('#dateLabel').textContent=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'}).toUpperCase();if(tab!=='ask')render();}catch(e){report(e);$('#connection').textContent='Connection needs attention';}}
async function pollAgent(){if(tab!=='ask'||polling)return;polling=true;try{const s=await api('agent-status');if(tab!=='ask')return;$('#agentState').textContent=`${s.backend||'Copilot'} · ${s.status}${s.available?'':' · open Copilot to connect'}`;$('#agentAttention').hidden=!s.needsAttention;const wasBusy=agentBusy;agentBusy=['running','starting','awaiting_permission'].includes(s.status);$('#sendAgent').disabled=agentBusy;$('#stopAgent').disabled=!agentBusy;const html=s.messages.map(m=>`<div class="message ${m.sender==='user'?'user':''}"><small>${m.sender==='user'?'You':'Copilot'}</small>${esc(m.text||'Thinking…')}</div>`).join('');if($('#messages').innerHTML!==html)$('#messages').innerHTML=html;if(s.error)$('#agentState').textContent=s.error;if(wasBusy&&!agentBusy)react('星星眼','There’s something here for you.');if(s.needsAttention)react('流汗','Your agent has a question. Open Copilot to answer.');}catch(e){if($('#agentState'))$('#agentState').textContent=e.message;}finally{polling=false;}}
setInterval(()=>{if(!document.hidden&&tab==='ask')pollAgent();},1600);
async function readNote(path){try{const n=await api('read',{path});notePath=path;$('#noteTitle').textContent=path.split('/').pop().replace(/\.md$/,'');$('#noteText').textContent=n.text;$('#noteDialog').showModal();}catch(e){report(e);}}
$('#closeNote').onclick=()=>$('#noteDialog').close();$('#openNote').onclick=()=>api('open',{path:notePath}).catch(report);
function capture(kind){const form=$('#captureForm');form.reset();form.elements.kind.value=kind;form.elements.date.value=localDay();previewId=null;$('#previewArea').hidden=true;$('#saveButton').hidden=true;$('#previewButton').hidden=false;kindChanged();$('#captureDialog').showModal();form.elements.body.focus();react(kind==='dream'?'爱心眼':'腮红',kind==='dream'?'I’m listening. Keep every strange detail.':'Let’s give this thought a home.');}
function kindChanged(){$('#titleRow').hidden=$('#kind').value==='task';$('#dueRow').hidden=$('#kind').value!=='task';}
$('#kind').onchange=kindChanged;$('#cancelCapture').onclick=()=>$('#captureDialog').close();
$('#captureForm').oninput=()=>{previewId=null;$('#saveButton').hidden=true;$('#previewButton').hidden=false;$('#previewArea').hidden=true;};
$('#captureForm').onsubmit=async e=>{e.preventDefault();try{const f=e.target.elements;const p=await api('preview',{kind:f.kind.value,title:f.title.value,body:f.body.value,date:f.date.value,due:f.due.checked});previewId=p.id;$('#destination').textContent=p.path;$('#previewText').textContent=p.content;$('#previewArea').hidden=false;$('#saveButton').hidden=false;$('#previewButton').hidden=true;}catch(e){report(e);}};
$('#saveButton').onclick=async()=>{if(!previewId)return;const b=$('#saveButton');b.disabled=true;try{const result=await api('save',{id:previewId});$('#captureDialog').close();toast('Saved · '+result.path);react('星星眼','Safe in your second brain.');await refresh();}catch(e){report(e);}finally{b.disabled=false;}};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;react(...moods[tab]);render();});
$('#refresh').onclick=refresh;$('#undo').onclick=()=>api('undo').then(()=>{toast('Last change undone.');refresh();}).catch(report);
$('#pet').onclick=()=>react('爱心眼','A little affection goes a long way. ♡');
const expressions=['➡️wink','⬅wink','腮红','星星眼','爱心眼','呆','旋涡眼','一键清除'];let expressionIndex=0;
$('#expression').onclick=()=>react(expressions[expressionIndex++%expressions.length]);
$('#motion').onclick=()=>{moving=!moving;$('#motion').setAttribute('aria-pressed',String(moving));};
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();tab='home';render();$('#search')?.focus();}if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&tab==='ask')$('#askForm')?.requestSubmit();});
async function initModel(){
 try{
  const stage=$('#stage');app=new PIXI.Application({view:$('#avatar'),resizeTo:stage,backgroundAlpha:0,antialias:true,resolution:Math.min(devicePixelRatio,2),autoDensity:true});
  model=await PIXI.live2d.Live2DModel.from('model/mycoto.model3.json',{autoInteract:false});app.stage.addChild(model);model.anchor.set(.5,.5);const natural={w:model.width,h:model.height};let offset={x:0,y:0},drag=null;
  function fit(){const w=stage.clientWidth,h=stage.clientHeight;model.scale.set(Math.min(w*.98/natural.w,h*.96/natural.h));model.x=w/2+offset.x;model.y=h/2+offset.y;}
  new ResizeObserver(fit).observe(stage);fit();$('#modelFallback').hidden=true;
  stage.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y};stage.setPointerCapture(e.pointerId);});
  stage.addEventListener('pointermove',e=>{const r=stage.getBoundingClientRect();if(drag){offset.x=Math.max(-r.width*.25,Math.min(r.width*.25,drag.ox+e.clientX-drag.x));offset.y=Math.max(-r.height*.2,Math.min(r.height*.2,drag.oy+e.clientY-drag.y));fit();}else if(moving)model.focus(e.clientX-r.left,e.clientY-r.top);});
  stage.addEventListener('pointerup',e=>{if(drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5){react('➡️wink','Tasks, dreams, ideas—where shall we go?');tab='home';render();}drag=null;});stage.addEventListener('pointercancel',()=>drag=null);
  stage.addEventListener('dblclick',()=>{offset={x:0,y:0};fit();});
  let t=0;app.ticker.add(delta=>{if(!moving)return;t+=delta*.018;model.rotation=Math.sin(t*.5)*.012;});
  document.addEventListener('visibilitychange',()=>document.hidden?app.stop():app.start());react(...moods.home);
 }catch(e){$('#modelFallback').textContent='Character could not load. Your vault tools still work.';console.error('Mycoto model:',e);}
}
$('#content').innerHTML='<div class="loading">Opening your little corner of the universe…</div>';refresh();initModel();

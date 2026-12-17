'use strict';
(() => {
 const $=s=>document.querySelector(s);
 const books=window.ARCHIVE_BOOKS;
 const pinned=new Set([books[1].id]),read=new Set();
 const state={view:'discovery',category:'Books',order:books.map(b=>b.id),current:null};
 const categories=['Books','Audiobooks','Podcasts','Films','Documentaries','Essays','Courses','Skills','Experiences','Prompts'];
 const dialog=$('#book-dialog');let returnFocus=null,toastTimer;
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const bookById=id=>books.find(b=>b.id===id);
 function toast(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4200);}
 function card(b){
  const index=books.indexOf(b),isPinned=pinned.has(b.id),color=index%4===2?'pink':index%4===3?'blue-paper':'';
  const descriptions=[
   'Imagined cities, described through conversations between Marco Polo and Kublai Khan.',
   'Stories about invented books, labyrinths and the unreliability of memory.',
   'An introspective novel about alienation and the difficulty of belonging.',
   'Fragments of a life: observations, dreams and reflections on ordinary days.',
   'A twelve-week course of exercises for returning to a creative practice.',
   'Stephen King’s writing life, with practical thoughts on drafting and revision.',
   'An introduction to investing, financial markets and long-term strategies.',
   'An accessible account of scientific discoveries and the people behind them.',
   'Essays on images, art and how context changes what we see.',
   'Why everyday objects work—or don’t—and what that teaches us about design.'
  ];
  return `<article class="book-card paper ${color}" tabindex="0" data-id="${b.id}" aria-label="${esc(b.title)} book card">
   ${isPinned?'<span class="paperclip" aria-hidden="true"></span>':index===0||index===8?'<span class="tape" aria-hidden="true"></span>':''}
   <div class="book-code"><span class="meta">${b.catalog}</span><span class="meta">${b.pages} pages</span></div>
   <button class="cover-button" data-open="${b.id}" aria-label="Open ${esc(b.title)}"><img src="${b.cover}" alt="${esc(b.title)} cover" width="128" height="185"></button>
   <div class="book-copy"><button class="book-title-button" data-open="${b.id}"><h3>${esc(b.title)}</h3></button>
   <p class="author">${esc(b.creator)}</p><p class="short-description">${esc(descriptions[index])}</p></div>
   <div class="card-actions"><button class="button open-book" data-open="${b.id}">Details & discussion</button><button class="button pin-button" data-pin="${b.id}" aria-pressed="${isPinned}" aria-label="${isPinned?'Unpin':'Pin'} ${esc(b.title)}">${isPinned?'Pinned':'Pin'}</button></div></article>`;
 }
 function render(){
  $('.category-tabs').innerHTML=categories.map((c,i)=>`<button class="category-tab" id="category-${i}" role="tab" aria-selected="${state.category===c}" aria-controls="category-content" tabindex="${state.category===c?0:-1}" data-category="${c}">${c}</button>`).join('');
  $('#category-title').textContent=state.category;
  const active=state.order.map(bookById).filter(b=>!read.has(b.id));
  $('#shelf-content').setAttribute('role','tabpanel');$('#shelf-content').setAttribute('aria-labelledby','category-'+categories.indexOf(state.category));
  // All category tabs point to the same dynamic region.
  document.querySelectorAll('.category-tab').forEach(t=>t.setAttribute('aria-controls','shelf-content'));
  if(state.category==='Books'){
   $('#shelf-content').innerHTML=['interests','exploring'].map(group=>{
    const items=active.filter(b=>b.group===group);
    return `<section class="shelf-group"><div class="group-heading"><h2>${group==='interests'?'From your interests':'Worth exploring'}</h2><span class="meta">${String(items.length).padStart(2,'0')} BOOKS</span></div><div class="book-grid">${items.map(card).join('')}</div>${items.length?'':'<p class="meta">No unread sample books in this group.</p>'}</section>`;
   }).join('');
  }else{
   const authored=['Skills','Experiences','Prompts'].includes(state.category);
   $('#shelf-content').innerHTML=`<div class="empty-file"><span class="meta">${authored?'AUTHORED EXERCISES':'THE NEXT SHELF'}</span><h2>${esc(state.category)} have a place here.</h2><p>This design study contains ten verified books. The other shelves arrive with the plugin.</p><button class="button secondary" data-category="Books">Back to books</button></div>`;
  }
  $('#refresh-shelf').hidden=state.category!=='Books';
  const keep=books.filter(b=>pinned.has(b.id)&&!read.has(b.id));
  $('#pinned-grid').innerHTML=keep.length?keep.map(card).join(''):'<p class="meta">Pin a book to keep it here.</p>';
  $('#pin-count').textContent=`${keep.length} kept close`;
  $('#tab-discovery .folder-slip b').textContent=`${active.length} on the shelf`;
  if(state.current){$('#detail-pin').disabled=read.has(state.current.id);$('#detail-pin').textContent=read.has(state.current.id)?'Read · preview':pinned.has(state.current.id)?'Unpin book':'Pin book';}
 }
 function activate(view,focus=false){
  state.view=view;
  document.querySelectorAll('.folder').forEach(t=>{const selected=t.dataset.view===view;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;});
  document.querySelectorAll('.file-panel').forEach(p=>p.hidden=p.id!==`panel-${view}`);
  if(focus)$(`#tab-${view}`).focus();
 }
 function togglePin(id){
  const was=pinned.has(id);if(was)pinned.delete(id);else pinned.add(id);
  render();toast(was?'Unpinned in this preview.':'Pinned in this preview. Your vault is unchanged.');
 }
 function addMessage(role,text){
  const div=document.createElement('div');div.className='message '+role;
  const label=document.createElement('span');label.className='speaker';label.textContent=role==='user'?'You':'Preview reply';
  const p=document.createElement('p');p.textContent=text;div.append(label,p);$('#chat-log').append(div);return div;
 }
 function openBook(id){
  const b=bookById(id);if(!b)return;
  if(!dialog.open)returnFocus=document.activeElement;
  state.current=b;
  $('#detail-code').textContent=`${b.catalog} / ADDED 17 DEC 2026`;
  $('#detail-cover').src=b.cover;$('#detail-cover').alt=b.title+' cover';
  $('#detail-pages').textContent=b.pages+' PAGES / VERIFIED';
  $('#detail-title').textContent=b.title;$('#detail-author').textContent=b.creator;$('#detail-label').textContent=b.label;
  $('#detail-description').textContent=b.description;$('#detail-reason').textContent=b.reason;
  $('#detail-source').href=b.source;$('#detail-pin').disabled=read.has(id);$('#detail-pin').textContent=read.has(id)?'Read · preview':pinned.has(id)?'Unpin book':'Pin book';
  $('#chat-log').replaceChildren();$('#chat-input').value='';
  addMessage('assistant','What would you like to know about this book?' );
  if(!dialog.open)dialog.showModal();dialog.scrollTop=0;$('#close-dialog').focus({preventScroll:true});
 }
 function alternatives(kind){
  const b=state.current;
  let pool=books.filter(x=>x.id!==b.id&&!read.has(x.id));
  if(kind==='shorter')pool.sort((a,c)=>a.pages-c.pages);
  else if(kind==='different'){
   const order=['9780140135152','9781585421466','9780465050659'];
   pool.sort((a,c)=>(order.includes(a.id)?order.indexOf(a.id):99)-(order.includes(c.id)?order.indexOf(c.id):99));
  }else pool.sort((a,c)=>Number(c.group===b.group)-Number(a.group===b.group)||a.pages-c.pages);
  const picks=pool.slice(0,2);
  const list=document.createElement('div');list.className='alternatives';
  list.innerHTML=picks.map(x=>{
   const why=kind==='shorter'?`${x.pages} pages${x.pages<b.pages?' — a shorter option.':'. This sample shelf has no shorter unread option.'}`:kind==='different'?'A shift toward visual ideas or creative practice.':x.label+'.';
   return `<article class="alternative"><img src="${x.cover}" alt="${esc(x.title)} cover"><div><h4>${esc(x.title)}</h4><p>${esc(why)}</p><button class="button" data-open="${x.id}">Explore this book ↗</button></div></article>`;
  }).join('');
  $('#chat-log').append(list);
 }
 function reply(kind,userText){
  addMessage('user',userText);
  if(kind==='already'){
   read.add(state.current.id);pinned.delete(state.current.id);render();
   addMessage('assistant','Marked as read in this preview. Here are two other books already on the sample shelf.');alternatives(kind);
  }else if(kind==='shorter'){
   addMessage('assistant','Let’s try a smaller commitment. These are the shortest unread alternatives on the sample shelf. Page count is a guide, not a deadline.');alternatives(kind);
  }else if(kind==='different'){
   addMessage('assistant','A different direction, then. These move toward images and making things. In the connected version, your feedback would guide future recommendations.');alternatives(kind);
  }else if(kind==='why'){
   addMessage('assistant',state.current.reason+' The “About the book” link above opens its catalog page.');
  }else{
   addMessage('assistant','This is a local conversation demo, so I can’t answer freely yet. Try “already read it”, “something shorter”, or “not my taste” to see the feedback and alternatives flow.');
  }
  $('#feedback-options').scrollIntoView({block:'nearest',behavior:'instant'});
 }
 function refreshShelf(){
  const available=state.order.filter(id=>!pinned.has(id)&&!read.has(id));
  if(available.length<2){toast('There are no other unpinned sample books to rotate.');return;}
  available.push(available.shift());let i=0;state.order=state.order.map(id=>pinned.has(id)||read.has(id)?id:available[i++]);render();toast('Preview: unpinned sample books reordered. Pins stayed in place.');
 }
 function activityCards(minutes=15,mode='surprise'){
  const choices={
   learn:[['FINANCE','Compare ETFs and mutual funds',`Use ${minutes} minutes to compare the two. Write the distinction and one question in your finance notes.`],['GEOGRAPHY','Five flags, from memory',`Look at five country flags, put them away, then sketch what you remember for ${minutes} minutes.`],['READING','Read one short passage',`Choose a book nearby. Read for ${minutes} minutes and keep one sentence that catches your attention.`]],
   make:[['DRAWING','Practice drawing a cup',`For ${minutes} minutes, draw a cup as a contour, a silhouette and a study of its shadow.`],['WRITING','Describe a room',`Give yourself ${minutes} minutes to describe an imaginary room without naming anything inside it.`],['DRAWING','Make a color study',`Use ${minutes} minutes to find three colors nearby. Put them on one page as a small palette.`]],
   relax:[['REST','Take a break',`Take ${minutes} minutes by a window, with a drink, or doing nothing. No reflection required.`],['REVISIT','Reread a favorite poem',`Spend ${minutes} minutes with a familiar poem or song. There is nothing to finish.`],['PAUSE','Step away from the screen',`For ${minutes} minutes, leave the screen behind and settle somewhere comfortable.`]]
  };
  const list=mode==='surprise'?[choices.learn[0],choices.make[0],choices.relax[0]]:choices[mode];
  $('#activity-cards').innerHTML=list.map(([tag,title,description],i)=>`<article class="paper activity-card ${i===1?'blue-paper':i===2?'pink':'ruled'}">${i===0?'<span class="tape" aria-hidden="true"></span>':''}<span class="meta">${tag} / ${minutes} MIN</span><h2>${title}</h2><p>${description}</p><div class="card-bottom"><button class="button" data-demo="This starts your activity in the plugin; nothing is recorded in this preview.">Let’s do it</button><button class="text-button" data-demo="Saved for later in this preview only.">Later</button></div></article>`).join('');
 }
 document.addEventListener('click',e=>{
  const target=e.target.closest('button,a');if(!target)return;
  if(target.dataset.view)activate(target.dataset.view);
  else if(target.dataset.open)openBook(target.dataset.open);
  else if(target.dataset.pin)togglePin(target.dataset.pin);
  else if(target.dataset.category){state.category=target.dataset.category;render();}
  else if(target.dataset.feedback){const k=target.dataset.feedback;reply(k,target.textContent);}
  else if(target.dataset.demo)toast(target.dataset.demo);
 });
 $('.brand').addEventListener('click',e=>{e.preventDefault();activate('discovery');});
 $('#theme-toggle').addEventListener('click',()=>{const dark=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=dark?'dark':'light';$('#theme-toggle').textContent=dark?'Light paper':'Dark paper';$('#theme-toggle').setAttribute('aria-pressed',String(dark));});
 $('#refresh-shelf').addEventListener('click',refreshShelf);
 $('#detail-pin').addEventListener('click',()=>togglePin(state.current.id));
 $('#close-dialog').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{state.current=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});else $(`#tab-${state.view}`).focus({preventScroll:true});});
 dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
 $('#chat-form').addEventListener('submit',e=>{
  e.preventDefault();const input=$('#chat-input'),text=input.value.trim();if(!text)return;input.value='';
  const kind=/already|have read|read it|finished/i.test(text)?'already':/short|long|quick|time/i.test(text)?'shorter':/not my|dislike|different|lighter|don't like|do not like/i.test(text)?'different':/why|about|recommend/i.test(text)?'why':'other';reply(kind,text);input.focus({preventScroll:true});
 });
 $('#activity-form').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);activityCards(Number(f.get('minutes')),f.get('mode'));toast('Three local example activities. No AI call was made.');});
 document.addEventListener('keydown',e=>{
  const tab=e.target.closest('.folder');
  if(tab&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   const tabs=[...document.querySelectorAll('.folder')],i=tabs.indexOf(tab);const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;e.preventDefault();activate(tabs[next].dataset.view,true);return;
  }
  const category=e.target.closest('.category-tab');
  if(category&&['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();const i=categories.indexOf(state.category);state.category=categories[(i+(e.key==='ArrowRight'?1:-1)+categories.length)%categories.length];render();$('.category-tab[aria-selected=true]').focus();return;
  }
  const c=e.target.closest('.book-card');if(!c||dialog.open)return;
  if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();const grid=c.parentElement,items=[...grid.querySelectorAll('.book-card')],columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;const delta=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowDown'?columns:-columns;items[(items.indexOf(c)+delta+items.length)%items.length].focus();
  }else if(e.key.toLowerCase()==='p'){e.preventDefault();const id=c.dataset.id;togglePin(id);document.querySelector(`.file-panel:not([hidden]) .book-card[data-id="${id}"]`)?.focus();}
  else if(e.key.toLowerCase()==='r'){e.preventDefault();refreshShelf();}
  else if(e.key==='Enter'&&e.target===c){e.preventDefault();openBook(c.dataset.id);}
 });
 render();activityCards();
})();

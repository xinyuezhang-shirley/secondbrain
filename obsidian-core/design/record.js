'use strict';
(() => {
 const $=s=>document.querySelector(s);
 const books=window.ARCHIVE_BOOKS;
 const pinned=new Set([books[1].id]);
 const archived=new Map();
 const read={has:id=>archived.has(id),add:id=>archived.set(id,'already'),delete:id=>archived.delete(id)};
 const ASIDE={already:{label:'Read it already',stamp:'READ 17.12.26',note:'Read'},shorter:{label:'Something shorter',stamp:'SET ASIDE',note:'Wanted shorter'},different:{label:'Not for me',stamp:'WITHDRAWN',note:'Not for me'}};
 const state={view:'discovery',category:'Books',order:books.map(b=>b.id),current:null};
 const categories=['Books','Audiobooks','Podcasts','Films','Documentaries','Essays','Courses','Skills','Experiences','Prompts'];
 const dialog=$('#book-dialog');let returnFocus=null,toastTimer;
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
 const DETAILS={
  '9780156453806':{year:1972,wiki:'Invisible_Cities',
   summary:'Marco Polo describes fifty-five cities to the emperor Kublai Khan, each in a short prose piece of a page or two, grouped under themes such as memory, desire, signs and the dead. Between the cities, the two men talk about whether any of these places exist, and whether every city Polo describes is really Venice. There is no plot to follow, so the book can be read a few cities at a time.',
   why:'You listed Calvino among the writers you love and experimental fiction as a form you enjoy. Its short pieces about memory and place are close to the kind of writing you are doing in Becoming, and each city could also work as a starting point for a drawing or a poem.',
   from:'Your interests list / Becoming'},
  '9780802130303':{year:1944,wiki:'Ficciones',
   summary:'Seventeen short stories, including "The Garden of Forking Paths", "The Library of Babel", "Tlön, Uqbar, Orbis Tertius" and "Funes the Memorious". Borges often writes a story as a review of an imaginary book, an encyclopedia entry or a detective puzzle, and the stories return to infinite libraries, mirrors, time that branches and a man who cannot forget anything.',
   why:'You named Borges directly, along with memory and identity as subjects you care about. "Funes the Memorious" is about exactly that, and each story is short enough to read in one sitting.',
   from:'Your interests list'},
  '9780811204811':{year:1948,wiki:'No_Longer_Human',
   summary:'Told through the notebooks of Ōba Yōzō, a man who from childhood feels unable to understand other people and hides behind clowning. The novel follows him through school, art, relationships and addiction. It is one of the best-selling novels in Japan, and it deals directly with depression, addiction and suicide.',
   why:'You asked for introspective Japanese fiction. It is short, and its confessional first person shows how a narrator can hide himself from the people around him, which may be useful for the characters you are writing.',
   from:'Your interests list / Original characters'},
  '9780141183046':{year:1982,wiki:'The_Book_of_Disquiet',
   summary:'Published long after Pessoa died, the book was assembled from hundreds of fragments he left in a trunk and attributed to Bernardo Soares, an assistant bookkeeper in Lisbon. The fragments mix daydreams, notes on the city, and thoughts about boredom, writing and the self. Editions arrange them in different orders, and none of them needs to be read in sequence.',
   why:'It is a book made out of ordinary days written down closely, which is near to what Becoming is trying to do. With no plot, you can read a single fragment and stop.',
   from:'Becoming / Self-reflection'},
  '9781585421466':{year:1992,wiki:"The_Artist%27s_Way",
   summary:'A twelve-week course for getting back to creative work. Its two main tools are morning pages, three pages of longhand writing first thing each day, and a weekly "artist date", a short outing taken alone. Each week has a chapter on a theme and a set of exercises.',
   why:'You want to return to drawing and writing. The course gives you a structure without setting any deadlines, and the morning pages could also become raw material for Becoming.',
   from:'Creative goals / Drawing'},
  '9780393358384':{year:1973,wiki:'A_Random_Walk_Down_Wall_Street',
   summary:'Malkiel argues that stock prices are very hard to predict, and that most people do better with low-cost index funds than with picking stocks or paying active managers. Along the way he explains how markets work, famous bubbles, the main ways people analyze stocks, and a guide to investing at different stages of life. It has been updated through many editions.',
   why:'Your financial literacy plan turns to markets and investment instruments in February and to a diversified strategy in March. This book covers both and argues a clear position that you can test against other sources.',
   from:'2027 Financial literacy, February and March'},
  '9780140135152':{year:1972,wiki:'Ways_of_Seeing',
   summary:'Seven short essays based on a BBC television series. Four use words and pictures, and three use only pictures. Berger argues that what we know, how images are reproduced and who is doing the looking all shape what we see, with well-known chapters on the female nude and on oil painting and ownership.',
   why:'It sits beside your plan to learn drawing rather than inside it. Instead of how to draw, it is about how looking works, and the picture-only essays take a few minutes each.',
   from:'Drawing / Visual storytelling'},
  '9781982159375':{year:2000,wiki:'On_Writing:_A_Memoir_of_the_Craft',
   summary:'Part memoir and part manual. King tells how he became a writer, then sets out his habits: read a lot and write a lot, cut adverbs, write the first draft with the door closed and revise with the door open. It ends with his account of being hit by a van in 1999 and returning to work.',
   why:'You are working on a novel and on fanfiction. King writes in genres you do not usually read, and that is the point of including it: plain, practical habits for finishing a draft, from someone outside your usual shelf.',
   from:'Novel / Fanfiction'},
  '9780767908184':{year:2003,wiki:'A_Short_History_of_Nearly_Everything',
   summary:'Bryson explains how scientists worked out the age of the universe, the structure of the atom, plate tectonics, evolution and much more, told through the people who made the discoveries and their rivalries and mistakes. It is written for readers with no science background.',
   why:'You want broad general knowledge across science and history. Each chapter stands on its own, which suits short sessions on a commute or before bed.',
   from:'General knowledge'},
  '9780465050659':{year:1988,wiki:'The_Design_of_Everyday_Things',
   summary:'Norman explains why doors, stoves and software so often confuse people. He introduces ideas such as affordances, signifiers, mapping and feedback, and argues that most "user error" is really a design problem. The revised 2013 edition adds more on digital products.',
   why:'You build apps, and right now you are designing your own system. The book gives you words for what makes an interface clear, which may help when something in a design feels off but you cannot say why.',
   from:'Software projects / Second Brain'}
 };
 const bookById=id=>books.find(b=>b.id===id);
 function undoToast(text,id){clearTimeout(toastTimer);$('#toast').innerHTML=`${esc(text)} <button class="btn btn-text" type="button" data-undo="${id}">Undo</button>`;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,6000);}
 function toast(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4200);}
 function card(b){
  const index=books.indexOf(b),isPinned=pinned.has(b.id),color=index%4===2?'pink':index%4===3?'blue-paper':'';

  return `<article class="book-card paper ${color}" tabindex="0" data-id="${b.id}" aria-label="${esc(b.title)} book card">
   <button class="aside-x" type="button" data-aside="${b.id}" aria-expanded="false" aria-label="Set aside ${esc(b.title)}">×</button>
   <div class="aside-menu" role="group" aria-label="Set aside ${esc(b.title)}" hidden><p>Set aside because</p>${Object.entries(ASIDE).map(([k,v])=>`<button class="btn btn-label" type="button" data-aside-kind="${k}" data-id="${b.id}">${v.label}</button>`).join('')}<button class="btn btn-text" type="button" data-aside-cancel="${b.id}">Keep it</button></div>
   ${isPinned?'<span class="paperclip" aria-hidden="true"></span>':''}
   <div class="book-code"><span class="meta">${b.catalog}</span><span class="meta">${b.pages} pages</span></div>
   <button class="cover-button" data-open="${b.id}" aria-label="Open ${esc(b.title)}"><img src="${b.cover}" alt="${esc(b.title)} cover" width="128" height="185"></button>
   <div class="book-copy"><button class="book-title-button" data-open="${b.id}"><h3>${esc(b.title)}</h3></button>
   <p class="author">${esc(b.creator)}</p><p class="short-description">${esc(descriptions[index])}</p></div>
   <div class="card-actions"><button class="btn btn-label open-book" data-open="${b.id}">Open card</button><button class="btn ${isPinned?'btn-tape':'btn-label'} pin-button" data-pin="${b.id}" aria-pressed="${isPinned}" aria-label="${isPinned?'Unpin':'Pin'} ${esc(b.title)}">${isPinned?'Pinned':'Pin'}</button></div></article>`;
 }
 function asideList(){
  const rows=[...archived.entries()].map(([id,k])=>{const b=bookById(id),v=ASIDE[k];return `<li><span class="sa-code">${b.catalog}</span><button class="sa-title" type="button" data-open="${b.id}"><i>${esc(b.title)}</i>, ${esc(b.creator)}</button><span class="sa-stamp sa-${k}">${v.note}</span><button class="btn btn-text" type="button" data-restore="${b.id}">Put back on shelf</button></li>`;}).join('');
  return `<details class="set-aside"${state.asideOpen?' open':''}><summary><span>Set aside</span><span class="meta">${String(archived.size).padStart(2,'0')}</span></summary>${rows?`<ul>${rows}</ul>`:'<p class="meta">Books you mark as read, too long or not for you are filed here. You can put any of them back.</p>'}</details>`;
 }
 function setAside(id,kind){archived.set(id,kind);pinned.delete(id);render();}
 function restoreBook(id){archived.delete(id);render();}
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
    return `<section class="shelf-group"><div class="group-heading"><h2>${group==='interests'?'From your interests':'Worth exploring'}</h2><span class="meta">${String(items.length).padStart(2,'0')} BOOKS</span></div><div class="book-grid">${items.map(card).join('')}</div>${items.length?'':'<p class="meta">Nothing left in this group. Refresh unpinned to fill it.</p>'}</section>`;
   }).join('')+asideList();
  }else{
   const authored=['Skills','Experiences','Prompts'].includes(state.category);
   $('#shelf-content').innerHTML=`<div class="empty-file"><span class="meta">${authored?'AUTHORED EXERCISES':'THE NEXT SHELF'}</span><h2>${esc(state.category)} have a place here.</h2><p>This design study contains ten verified books. The other shelves arrive with the plugin.</p><button class="button secondary" data-category="Books">Back to books</button></div>`;
  }
  $('#refresh-shelf').hidden=state.category!=='Books';
  const keep=books.filter(b=>pinned.has(b.id)&&!read.has(b.id));
  $('#pinned-grid').innerHTML=keep.length?keep.map(card).join(''):'<p class="meta">Pin a book to keep it here.</p>';
  $('#pin-count').textContent=String(keep.length);$('#fc-pinned').textContent=String(keep.length);$('#fc-latest').textContent=keep.length?keep[keep.length-1].title:'none';
  $('#fc-books').textContent=`${active.length} on shelf`;const fa=$('#fc-aside');if(fa)fa.textContent=String(archived.size);
  if(state.current){$('#detail-pin').disabled=read.has(state.current.id);syncCard();}
 }
 function activate(view,focus=false){
  state.view=view;
  document.querySelectorAll('.folder').forEach(t=>{const selected=t.dataset.view===view;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;});
  document.querySelectorAll('.file-panel').forEach(p=>p.hidden=p.id!==`panel-${view}`);
  if(focus)$(`#tab-${view}`).focus();
 }
 function togglePin(id){
  const was=pinned.has(id);if(was)pinned.delete(id);else pinned.add(id);
  render();toast(was?'Unpinned.':'Pinned.');
 }
 const surname=n=>{const p=n.split(' ');return p.length<2?n:`${p[p.length-1]}, ${p.slice(0,-1).join(' ')}.`};
 function syncCard(){
  const b=state.current;if(!b)return;
  const isPinned=pinned.has(b.id),k=archived.get(b.id);
  $('#rec-clip').hidden=!isPinned;
  $('#detail-pin').textContent=isPinned?'Pinned':'Pin';
  $('#detail-pin').setAttribute('aria-pressed',String(isPinned));
  $('#detail-pin').disabled=!!k;
  $('#rec-stamp').hidden=!k;
  if(k)$('#rec-stamp').textContent=ASIDE[k].stamp;
  document.querySelectorAll('#rec-checks input').forEach(i=>{i.checked=i.value===k;});
  $('#rec-status').hidden=!k;
  $('#rec-status').innerHTML=k?'Off the shelf and filed under <b>Set aside</b>. Uncheck to put it back.':'';
 }
 function seeAlso(kind){
  const b=state.current;
  let pool=books.filter(x=>x.id!==b.id&&!read.has(x.id));
  if(kind==='shorter')pool=pool.filter(x=>x.pages<b.pages).sort((a,c)=>a.pages-c.pages);
  else if(kind==='different'){const order=['9780140135152','9781585421466','9780465050659'];pool=pool.filter(x=>order.includes(x.id)).sort((a,c)=>order.indexOf(a.id)-order.indexOf(c.id));}
  else pool.sort((a,c)=>Number(c.group===b.group)-Number(a.group===b.group));
  const picks=pool.slice(0,2);
  if(!picks.length){$('#rec-see').innerHTML='<p>Nothing shorter on this shelf yet.</p>';$('#rec-see').hidden=false;return;}
  $('#rec-see').innerHTML='<p class="rec-see-head">See also</p>'+picks.map(x=>`<button class="rec-ref" data-open="${x.id}"><span>${x.catalog}</span> ${esc(surname(x.creator))} <i>${esc(x.title)}</i>, ${x.pages} p.</button>`).join('');
  $('#rec-see').hidden=false;
 }
 function check(kind,on){
  const id=state.current.id;
  if(on){setAside(id,kind);seeAlso(kind);}
  else{restoreBook(id);$('#rec-see').hidden=true;}
  syncCard();
 }
 function say(role,text){
  const row=document.createElement('div');row.className='rec-msg '+role;
  const who=document.createElement('span');who.className='rec-who';who.textContent=role==='user'?'You':'Second Brain';
  const p=document.createElement('p');p.textContent=text;row.append(who,p);$('#chat-log').append(row);
  row.scrollIntoView({block:'nearest'});
 }
 function answer(kind,text){
  const b=state.current,d=DETAILS[b.id]||{};
  say('user',text);
  const others=books.filter(x=>x.id!==b.id&&x.group===b.group).slice(0,2).map(x=>x.title);
  const replies={
   start:`Start at the beginning, but there is no wrong order. ${b.pages} pages is roughly ${Math.round(b.pages/40)} evenings at forty pages a night. If you want to try it before committing, read the first ten pages and stop.`,
   feel:(d.summary||b.description).split('. ').slice(-1)[0].replace(/\.$/,'')+'. It reads more like '+(b.group==='interests'?'the books already on your list':'a step outside your usual shelf')+'.',
   compare:`On your shelf it sits closest to ${others.join(' and ')}. If you have read either, tell me what you thought and I will adjust the rest of the shelf.`
  };
  let reply=replies[kind];
  if(!reply){
   const named=books.find(x=>x.id!==b.id&&text.toLowerCase().includes(x.title.toLowerCase()));
   const firstWhy=(d.why||b.reason).split('. ')[0].replace(/\.$/,'');
   reply=named?`I'll remember that you loved ${named.title}. ${b.title} is on your shelf for a related reason: ${firstWhy.charAt(0).toLowerCase()+firstWhy.slice(1)}.`:`Noted. I'll keep that in mind the next time your shelf is refreshed.`;
  }
  setTimeout(()=>say('ai',reply),250);
 }
 function openBook(id){
  const b=bookById(id);if(!b)return;
  if(!dialog.open)returnFocus=document.activeElement;
  state.current=b;
  const d=DETAILS[b.id]||{};
  $('#rec-code').textContent=b.catalog;
  $('#rec-title').textContent=b.title;$('#rec-author').textContent=b.creator;
  $('#detail-cover').src=b.cover;$('#detail-cover').alt=b.title+' cover';
  $('#rec-facts').innerHTML=`${d.year?d.year+'<br>':''}${b.pages} pages<br>${esc(b.label.replace(/\s*·\s*/g,', '))}`;
  $('#rec-summary').textContent=d.summary||b.description;
  $('#rec-why').textContent=d.why||b.reason;
  $('#rec-from').textContent=d.from?'Based on: '+d.from:'';
  $('#rec-wiki').href=d.wiki?'https://en.wikipedia.org/wiki/'+d.wiki:b.source;$('#rec-wiki').hidden=!d.wiki;
  $('#detail-source').href=b.source;$('#rec-see').hidden=true;
  $('#chat-log').replaceChildren();$('#chat-input').value='';
  syncCard();
  if(!dialog.open)dialog.showModal();dialog.scrollTop=0;$('#close-dialog').focus({preventScroll:true});
 }
 function refreshShelf(){
  const available=state.order.filter(id=>!pinned.has(id)&&!read.has(id));
  if(available.length<2){toast('There are no other unpinned sample books to rotate.');return;}
  available.push(available.shift());let i=0;state.order=state.order.map(id=>pinned.has(id)||read.has(id)?id:available[i++]);render();toast('Unpinned books reshelved. Pins stayed.');
 }
 function activityCards(minutes=15,mode='surprise'){
  const choices={
   learn:[['FINANCE','Compare ETFs and mutual funds',`Use ${minutes} minutes to compare the two. Write the distinction and one question in your finance notes.`],['GEOGRAPHY','Five flags, from memory',`Look at five country flags, put them away, then sketch what you remember for ${minutes} minutes.`],['READING','Read one short passage',`Choose a book nearby. Read for ${minutes} minutes and keep one sentence that catches your attention.`]],
   make:[['DRAWING','Practice drawing a cup',`For ${minutes} minutes, draw a cup as a contour, a silhouette and a study of its shadow.`],['WRITING','Describe a room',`Give yourself ${minutes} minutes to describe an imaginary room without naming anything inside it.`],['DRAWING','Make a color study',`Use ${minutes} minutes to find three colors nearby. Put them on one page as a small palette.`]],
   relax:[['REST','Take a break',`Take ${minutes} minutes by a window, with a drink, or doing nothing. No reflection required.`],['REVISIT','Reread a favorite poem',`Spend ${minutes} minutes with a familiar poem or song. There is nothing to finish.`],['PAUSE','Step away from the screen',`For ${minutes} minutes, leave the screen behind and settle somewhere comfortable.`]]
  };
  const list=mode==='surprise'?[choices.learn[0],choices.make[0],choices.relax[0]]:choices[mode];
  $('#activity-cards').innerHTML=list.map(([tag,title,description],i)=>`<article class="paper activity-card ${i===1?'blue-paper':i===2?'pink':'ruled'}"><span class="meta">${tag} / ${minutes} MIN</span><h2>${title}</h2><p>${description}</p><div class="card-bottom"><button class="button" data-demo="This starts your activity in the plugin; nothing is recorded in this preview.">Start</button><button class="text-button" data-demo="Saved for later in this preview only.">Later</button></div></article>`).join('');
 }
 document.addEventListener('click',e=>{
  const target=e.target.closest('button,a');if(!target)return;
  if(target.dataset.view)activate(target.dataset.view);
  else if(target.dataset.open)openBook(target.dataset.open);
  else if(target.dataset.pin)togglePin(target.dataset.pin);
  else if(target.dataset.aside){const c=target.closest('.book-card'),open=!c.classList.contains('is-asking');document.querySelectorAll('.book-card.is-asking').forEach(x=>{x.classList.remove('is-asking');x.querySelector('.aside-menu').hidden=true;x.querySelector('.aside-x').setAttribute('aria-expanded','false');});if(open){c.classList.add('is-asking');c.querySelector('.aside-menu').hidden=false;target.setAttribute('aria-expanded','true');c.querySelector('[data-aside-kind]').focus();}}
  else if(target.dataset.asideCancel){const c=target.closest('.book-card');c.classList.remove('is-asking');c.querySelector('.aside-menu').hidden=true;c.querySelector('.aside-x').setAttribute('aria-expanded','false');c.querySelector('.aside-x').focus();}
  else if(target.dataset.asideKind){const id=target.dataset.id,b=bookById(id);setAside(id,target.dataset.asideKind);undoToast(`${b.title} set aside.`,id);}
  else if(target.dataset.restore){restoreBook(target.dataset.restore);toast('Back on the shelf.');}
  else if(target.dataset.undo){restoreBook(target.dataset.undo);$('#toast').hidden=true;}
  else if(target.dataset.category){state.category=target.dataset.category;render();}
  else if(target.dataset.demo)toast(target.dataset.demo);
 });
 $('.brand').addEventListener('click',e=>{e.preventDefault();activate('discovery');});
 $('#theme-toggle').addEventListener('click',()=>{const dark=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=dark?'dark':'light';$('#theme-toggle').textContent=dark?'Light paper':'Dark paper';$('#theme-toggle').setAttribute('aria-pressed',String(dark));});
 $('#refresh-shelf').addEventListener('click',refreshShelf);
 $('#detail-pin').addEventListener('click',()=>togglePin(state.current.id));
 $('#close-dialog').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{state.current=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});else $(`#tab-${state.view}`).focus({preventScroll:true});});
 dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
 $('#rec-checks').addEventListener('change',e=>{const i=e.target.closest('input');if(i)check(i.value,i.checked);});
 $('#rec-starters').addEventListener('click',e=>{const t=e.target.closest('[data-ask]');if(t)answer(t.dataset.ask,t.textContent);});
 $('#chat-form').addEventListener('submit',e=>{e.preventDefault();const i=$('#chat-input'),t=i.value.trim();if(!t)return;i.value='';answer('other',t);i.focus({preventScroll:true});});
 $('#chat-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();$('#chat-form').requestSubmit();}});
 $('#activity-form').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);activityCards(Number(f.get('minutes')),f.get('mode'));});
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
 document.addEventListener('toggle',e=>{if(e.target.classList?.contains('set-aside'))state.asideOpen=e.target.open;},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){const c=document.querySelector('.book-card.is-asking');if(c&&!dialog.open){c.querySelector('[data-aside-cancel]').click();}}});
 render();activityCards();
})();

'use strict';
const {Plugin,ItemView,Notice,requestUrl}=require('obsidian');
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

const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const PLACEHOLDER=/^(add a task|add another task)$/i;
const BR=/(<br\s*\/?>)/i;
const weekday=(date=day())=>DAYS[new Date(date+'T12:00:00').getDay()];
function cells(line){
  const m=String(line).match(/^(\s*)\|(.*)\|\s*$/);if(!m)return null;
  const out=[];let cur='';const s=m[2];
  for(let i=0;i<s.length;i++){
    if(s[i]==='\\'&&s[i+1]==='|'){cur+='\\|';i++;continue;}
    if(s[i]==='|'){out.push(cur);cur='';continue;}
    cur+=s[i];
  }
  out.push(cur);return {lead:m[1],cells:out};
}
const joinRow=r=>r.lead+'|'+r.cells.join('|')+'|';
function weekTable(text,dayName){
  const rows=text.split('\n');
  for(let i=0;i<rows.length;i++){
    const r=cells(rows[i]);if(!r)continue;
    const names=r.cells.map(c=>c.trim().toLowerCase());
    const col=names.indexOf(dayName.toLowerCase());
    if(col<0||DAYS.filter(d=>names.includes(d.toLowerCase())).length<5)continue;
    const sep=cells(rows[i+1]||'');
    if(!sep||!sep.cells.every(c=>/^\s*:?-{3,}:?\s*$/.test(c)))continue;
    const body=[];for(let j=i+2;j<rows.length;j++){if(!cells(rows[j]))break;body.push(j);}
    return {rows,col,body};
  }
  return null;
}
function weekTasks(text,dayName,path){
  const t=weekTable(text,dayName);if(!t)return null;
  const items=[];
  for(const line of t.body){
    const cell=cells(t.rows[line]).cells[t.col]??'';
    const parts=cell.split(BR);
    for(let k=0;k<parts.length;k+=2){
      const raw=parts[k].trim();const m=raw.match(/^[-*+] \[([ xX])\]\s*(.*)$/);if(!m)continue;
      const label=m[2].replace(/\\\|/g,'|').trim();
      items.push({week:true,path,line,col:t.col,part:k,day:dayName,fingerprint:hash(raw),text:label,done:m[1]!==' ',placeholder:PLACEHOLDER.test(label),recurring:label.includes('🔁'),due:''});
    }
  }
  return {day:dayName,path,items};
}
function weekToggle(text,t){
  const rows=text.split('\n');const r=cells(rows[t.line]||'');
  const cell=r&&r.cells[t.col];
  if(cell==null)throw Error('Weekly Tasks changed in Obsidian. Refresh before checking it off.');
  const parts=cell.split(BR);const raw=parts[t.part]||'';
  if(!Number.isInteger(t.part)||t.part%2||hash(raw.trim())!==t.fingerprint)throw Error('This task changed in Obsidian. Refresh before checking it off.');
  if(raw.includes('🔁'))throw Error('Open this recurring task in Obsidian so Tasks can create its next occurrence.');
  parts[t.part]=raw.replace(/\[([ xX])\]/,(_,b)=>'['+(b===' '?'x':' ')+']');
  r.cells[t.col]=parts.join('');rows[t.line]=joinRow(r);
  return rows.join('\n');
}
function weekAdd(text,dayName,body){
  const task=String(body||'').replace(/\r?\n/g,' ').replace(/^[-*+] \[[ xX]\]\s*/,'').trim().replace(/\|/g,'\\|');
  if(!task||task.length>2000)throw Error('Enter a task (up to 2,000 characters).');
  const t=weekTable(text,dayName);
  if(!t)throw Error(`Weekly Tasks has no ${dayName} column in its table.`);
  if(!t.body.length)throw Error('The Weekly Tasks table has no rows yet.');
  const line=t.body[0];const r=cells(t.rows[line]);
  const cell=(r.cells[t.col]||'').trim();
  const parts=cell?cell.split(BR).filter((_,k)=>k%2===0).map(s=>s.trim()).filter(Boolean):[];
  const replaced=parts.length>0&&parts.every(p=>{const m=p.match(/^[-*+] \[ \]\s*(.*)$/);return !!m&&PLACEHOLDER.test(m[1].trim());});
  r.cells[t.col]=' '+(replaced||!cell?'- [ ] '+task:cell+'<br>- [ ] '+task)+' ';
  t.rows[line]=joinRow(r);
  return {text:t.rows.join('\n'),replaced};
}

function fmt(f,d){
  return f.replace(/dddd|MMMM|YYYY|MM|DD|D/g,tok=>({dddd:DAYS[d.getDay()],MMMM:MONTHS[d.getMonth()],YYYY:String(d.getFullYear()),MM:String(d.getMonth()+1).padStart(2,'0'),DD:String(d.getDate()).padStart(2,'0'),D:String(d.getDate())}[tok]));
}
function validDate(date){
  const v=String(date||day());
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v)))throw Error('Choose a valid date.');
  return v;
}
function renderDiary(tpl,date){
  const d=new Date(date+'T12:00:00');
  let out=String(tpl||'').replace(/^<%\*[\s\S]*?-?%>\r?\n?/,'');
  out=out.replace(/<%\s*diaryDate\s*%>/g,date).replace(/<%\s*tp\.file\.title\s*%>/g,date);
  out=out.replace(/<%\s*tp\.date\.now\(\s*"([^"]+)"[^%]*%>/g,(_,f)=>fmt(f,d));
  if(!out.trim()||out.includes('<%'))out=`---\ntype: diary\ndate: ${date}\ndate_precision: exact\nday: ${DAYS[d.getDay()]}\nmood:\npeople: []\nrelated: []\n---\n\n# ${fmt('dddd, MMMM D, YYYY',d)}\n\n## Mood\n\n## What happened\n\n## Thoughts and observations\n`;
  return out;
}
function intoSection(text,heading,insert){
  const rows=text.split('\n');
  const i=rows.findIndex(r=>r.trim().toLowerCase()===heading.toLowerCase());
  if(i<0)return text.replace(/\s*$/,'')+`\n\n${heading}\n\n${insert}\n`;
  let j=i+1;while(j<rows.length&&!/^#{1,2} /.test(rows[j]))j++;
  let end=j;while(end>i+1&&rows[end-1].trim()==='')end--;
  rows.splice(end,j-end,'',insert,'');
  return rows.join('\n');
}
function setMoodField(text,mood){
  const m=text.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
  if(!m||!/^mood:[ \t]*$/m.test(m[1]))return text;
  const value=/^[\p{L}\p{N} ,.'-]+$/u.test(mood)?mood:JSON.stringify(mood);
  const front=m[1].replace(/^mood:[ \t]*$/m,()=>`mood: ${value}`);
  return text.replace(m[1],()=>front);
}
function diaryEntry(existing,tpl,p){
  const body=String(p.body||'').trim();
  if(!body||body.length>100000)throw Error('Write a little first (up to 100,000 characters).');
  const date=validDate(p.date);
  const mood=String(p.mood||'').replace(/\r?\n/g,' ').trim().slice(0,200);
  let text=existing==null?renderDiary(tpl,date):existing;
  if(mood){
    text=setMoodField(text,mood);
    text=intoSection(text,'## Mood',mood);
  }
  return intoSection(text,'## What happened',body);
}
const DAY_MS=864e5;
const WD={SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};
const zoneFormats=new Map();
function zoneOffset(ms,tz){
  let f=zoneFormats.get(tz);
  if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});zoneFormats.set(tz,f);}
  const v={};for(const p of f.formatToParts(new Date(ms)))v[p.type]=Number(p.value);
  return Date.UTC(v.year,v.month-1,v.day,v.hour%24,v.minute,v.second)-Math.floor(ms/1000)*1000;
}
function wallToMs(w,zone){
  if(zone==='UTC')return Date.UTC(w.y,w.m-1,w.d,w.h,w.mi,w.s);
  if(zone){
    try{const guess=Date.UTC(w.y,w.m-1,w.d,w.h,w.mi,w.s);const first=guess-zoneOffset(guess,zone);return guess-zoneOffset(first,zone);}catch(e){}
  }
  return new Date(w.y,w.m-1,w.d,w.h,w.mi,w.s).getTime();
}
function icsTime(prop){
  if(!prop)return null;
  const v=String(prop.value).trim();
  let m=v.match(/^(\d{4})(\d\d)(\d\d)$/);
  if(m||prop.params.VALUE==='DATE'){m=m||v.match(/^(\d{4})(\d\d)(\d\d)/);if(!m)return null;return {allDay:true,y:+m[1],m:+m[2],d:+m[3],h:0,mi:0,s:0,zone:null};}
  m=v.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/);if(!m)return null;
  return {allDay:false,y:+m[1],m:+m[2],d:+m[3],h:+m[4],mi:+m[5],s:+(m[6]||0),zone:m[7]?'UTC':(prop.params.TZID||null)};
}
const dayNum=w=>Math.round(Date.UTC(w.y,w.m-1,w.d)/DAY_MS);
function fromDayNum(n){const d=new Date(n*DAY_MS);return {y:d.getUTCFullYear(),m:d.getUTCMonth()+1,d:d.getUTCDate()};}
function duration(v){
  const m=String(v||'').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);if(!m)return 0;
  return (m[1]==='-'?-1:1)*(((+m[2]||0)*7+(+m[3]||0))*DAY_MS+((+m[4]||0)*3600+(+m[5]||0)*60+(+m[6]||0))*1000);
}
const unescapeText=s=>String(s||'').replace(/\\([\\;,nN])/g,(_,c)=>c==='n'||c==='N'?'\n':c);
function icsLine(line){
  let q=false,i=0;
  for(;i<line.length;i++){if(line[i]==='"')q=!q;else if(line[i]===':'&&!q)break;}
  const head=line.slice(0,i),value=line.slice(i+1);
  const [name,...rest]=head.split(';');const params={};
  for(const r of rest){const k=r.indexOf('=');if(k>0)params[r.slice(0,k).toUpperCase()]=r.slice(k+1).replace(/^"|"$/g,'');}
  return {name:name.toUpperCase(),params,value};
}
function parseIcs(text){
  const lines=String(text||'').replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
  const events=[];let cur=null,depth=0;
  for(const line of lines){
    if(/^BEGIN:VEVENT$/i.test(line)){cur={exdate:[]};depth=0;continue;}
    if(!cur)continue;
    if(/^BEGIN:/i.test(line)){depth++;continue;}
    if(/^END:VEVENT$/i.test(line)&&!depth){events.push(cur);cur=null;continue;}
    if(/^END:/i.test(line)){depth--;continue;}
    if(depth)continue;
    const p=icsLine(line);
    if(p.name==='SUMMARY')cur.title=unescapeText(p.value);
    else if(p.name==='LOCATION')cur.location=unescapeText(p.value);
    else if(p.name==='UID')cur.uid=p.value;
    else if(p.name==='STATUS')cur.status=p.value.toUpperCase();
    else if(p.name==='DTSTART')cur.start=icsTime(p);
    else if(p.name==='DTEND')cur.end=icsTime(p);
    else if(p.name==='DURATION')cur.duration=duration(p.value);
    else if(p.name==='RRULE')cur.rrule=Object.fromEntries(p.value.split(';').map(kv=>kv.split('=')).map(([k,v])=>[String(k).toUpperCase(),v||'']));
    else if(p.name==='EXDATE')for(const v of p.value.split(','))cur.exdate.push(icsTime({value:v,params:p.params}));
    else if(p.name==='RECURRENCE-ID')cur.recurrenceId=icsTime(p);
  }
  return events.filter(e=>e.start);
}
const list=(v,f=Number)=>v?String(v).split(',').filter(Boolean).map(f):null;
function ruleOf(r,start){
  const byday=list(r.BYDAY,s=>{const m=s.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/i);return m?{ord:+(m[1]||0),wd:WD[m[2].toUpperCase()]}:null;});
  let until=null;
  if(r.UNTIL){const u=icsTime({value:r.UNTIL,params:{}});if(u)until=u.allDay?{day:dayNum(u)}:{ms:wallToMs(u,u.zone||start.zone)};}
  return {freq:String(r.FREQ||'').toUpperCase(),interval:Math.max(1,+r.INTERVAL||1),count:+r.COUNT||0,until,byday:byday&&byday.filter(Boolean),bymonthday:list(r.BYMONTHDAY),bymonth:list(r.BYMONTH),bysetpos:list(r.BYSETPOS),wkst:WD[String(r.WKST||'MO').toUpperCase()]??1};
}
const weekdayOf=n=>((n%7)+7+4)%7;
const daysIn=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
function dayInMonthMatches(rule,c,n){
  const dim=daysIn(c.y,c.m);
  if(rule.bymonthday&&!rule.bymonthday.some(x=>x>0?x===c.d:dim+x+1===c.d))return false;
  if(rule.byday){
    const wd=weekdayOf(n);
    const hit=rule.byday.some(b=>b.wd===wd&&(!b.ord||(b.ord>0?Math.ceil(c.d/7)===b.ord:Math.floor((dim-c.d)/7)+1===-b.ord)));
    if(!hit)return false;
    if(rule.bysetpos){
      const first=n-c.d+1,days=[];
      for(let k=0;k<dim;k++){const nn=first+k,cc=fromDayNum(nn),w=weekdayOf(nn);if(rule.byday.some(b=>b.wd===w&&(!b.ord||(b.ord>0?Math.ceil(cc.d/7)===b.ord:Math.floor((dim-cc.d)/7)+1===-b.ord))))days.push(nn);}
      return rule.bysetpos.some(p=>(p>0?days[p-1]:days[days.length+p])===n);
    }
  }
  return true;
}
function matchesRule(rule,n,s0,sw){
  if(n<s0)return false;
  if(n===s0)return true;
  const c=fromDayNum(n);
  if(rule.bymonth&&!rule.bymonth.includes(c.m))return false;
  if(rule.freq==='DAILY'){
    if((n-s0)%rule.interval)return false;
    if(rule.byday&&!rule.byday.some(b=>b.wd===weekdayOf(n)))return false;
    return !rule.bymonthday||rule.bymonthday.includes(c.d);
  }
  if(rule.freq==='WEEKLY'){
    const days=rule.byday?rule.byday.map(b=>b.wd):[weekdayOf(s0)];
    if(!days.includes(weekdayOf(n)))return false;
    const ws=k=>k-((weekdayOf(k)-rule.wkst+7)%7);
    return ((ws(n)-ws(s0))/7)%rule.interval===0;
  }
  if(rule.freq==='MONTHLY'){
    if(((c.y-sw.y)*12+(c.m-sw.m))%rule.interval)return false;
    if(!rule.bymonthday&&!rule.byday)return c.d===sw.d;
    return dayInMonthMatches(rule,c,n);
  }
  if(rule.freq==='YEARLY'){
    if((c.y-sw.y)%rule.interval)return false;
    if(!rule.bymonth&&c.m!==sw.m)return false;
    if(!rule.bymonthday&&!rule.byday)return c.d===sw.d;
    return dayInMonthMatches(rule,c,n);
  }
  return false;
}
function countBefore(rule,s0,n){
  if(n<=s0)return 0;
  if(rule.bymonth||rule.bymonthday||rule.bysetpos)return null;
  if(rule.freq==='DAILY'&&!rule.byday)return Math.ceil((n-s0)/rule.interval);
  if(rule.freq!=='WEEKLY')return null;
  const days=[...new Set(rule.byday?rule.byday.map(b=>b.wd):[weekdayOf(s0)])];
  const ws=s0-((weekdayOf(s0)-rule.wkst+7)%7),step=7*rule.interval;
  let total=days.includes(weekdayOf(s0))?0:1;
  for(const wd of days){let d0=ws+((wd-rule.wkst+7)%7);if(d0<s0)d0+=step;total+=Math.max(0,Math.ceil((n-d0)/step));}
  return total;
}
function occurrenceKey(w,zone){return w.allDay?'d'+dayNum(w):'t'+wallToMs(w,w.zone||zone);}
function calendarDays(text,dates){
  const events=parseIcs(text);
  const moved=new Map();
  for(const e of events)if(e.recurrenceId&&e.uid){if(!moved.has(e.uid))moved.set(e.uid,new Set());moved.get(e.uid).add(occurrenceKey(e.recurrenceId,e.start.zone));}
  return dates.map(date=>eventsOn(events,moved,date));
}
const calendarDay=(text,date)=>calendarDays(text,[date])[0];
function addDays(date,n){const [y,m,d]=validDate(date).split('-').map(Number);return day(new Date(y,m-1,d+n));}
function weekDates(date){const [y,m,d]=validDate(date).split('-').map(Number);const first=new Date(y,m-1,d);first.setDate(d-first.getDay());return Array.from({length:7},(_,i)=>day(new Date(first.getFullYear(),first.getMonth(),first.getDate()+i)));}
function eventsOn(events,moved,date){
  const [y,m,d]=validDate(date).split('-').map(Number);
  const target=Math.round(Date.UTC(y,m-1,d)/DAY_MS);
  const from=new Date(y,m-1,d).getTime(),to=new Date(y,m-1,d+1).getTime();
  const out=[];
  const add=(e,w)=>{
    if(e.start.allDay){
      const span=e.end&&e.end.allDay?Math.max(1,dayNum(e.end)-dayNum(e.start)):Math.max(1,Math.round((e.duration||DAY_MS)/DAY_MS));
      const n=dayNum(w);if(n<=target&&target<n+span)out.push({title:e.title||'(no title)',location:e.location||'',allDay:true,start:null,end:null});
      return;
    }
    const s=wallToMs(w,e.start.zone);
    const len=e.end?wallToMs(e.end,e.end.zone||e.start.zone)-wallToMs(e.start,e.start.zone):(e.duration||0);
    const end=s+Math.max(0,len);
    if(len>0?(s<to&&end>from):(s>=from&&s<to))out.push({title:e.title||'(no title)',location:e.location||'',allDay:false,start:s,end,startsBefore:s<from,endsAfter:end>to});
  };
  for(const e of events){
    if(e.status==='CANCELLED')continue;
    if(!e.rrule||e.recurrenceId){add(e,e.start);continue;}
    const rule=ruleOf(e.rrule,e.start);
    if(!['DAILY','WEEKLY','MONTHLY','YEARLY'].includes(rule.freq)){add(e,e.start);continue;}
    const s0=dayNum(e.start);
    const lenDays=Math.ceil(Math.max(e.end?wallToMs(e.end,e.end.zone||e.start.zone)-wallToMs(e.start,e.start.zone):(e.duration||0),0)/DAY_MS);
    const lo=target-lenDays-2,hi=target+1;
    if(hi<s0)continue;
    const skip=new Set([...e.exdate.filter(Boolean).map(x=>occurrenceKey(x,e.start.zone)),...(moved.get(e.uid)||[])]);
    const jump=rule.count?countBefore(rule,s0,Math.max(s0,lo)):0;
    let n=jump==null?s0:Math.max(s0,lo),seen=jump||0,guard=0;
    for(;n<=hi&&guard<40000;n++,guard++){
      if(!matchesRule(rule,n,s0,e.start))continue;
      const w={...e.start,...fromDayNum(n)};
      if(rule.until&&(rule.until.day!=null?n>rule.until.day:wallToMs(w,e.start.zone)>rule.until.ms))break;
      seen++;
      if(rule.count&&seen>rule.count)break;
      if(n<lo)continue;
      if(skip.has(occurrenceKey(w,e.start.zone)))continue;
      add(e,w);
    }
  }
  return out.sort((a,b)=>(a.allDay===b.allDay?(a.start||0)-(b.start||0)||a.title.localeCompare(b.title):a.allDay?-1:1));
}
return {hash,day,tasks,toggle,capture,appendTask,weekday,weekTasks,weekToggle,weekAdd,renderDiary,diaryEntry,validDate,calendarDay,calendarDays,weekDates,addDays};

})();
const brainBridge=(()=>{
'use strict';
// Read filtered snapshots; only publish immutable producer events when the core API is offline.
const fs=require('fs').promises,path=require('path'),crypto=require('crypto');
const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid(now=Date.now()){let t=BigInt(now),head='';for(let i=0;i<10;i++){head=alphabet[Number(t%32n)]+head;t/=32n;}let bits=BigInt('0x'+crypto.randomBytes(10).toString('hex')),tail='';for(let i=0;i<16;i++){tail=alphabet[Number(bits%32n)]+tail;bits/=32n;}return head+tail;}
const id=(s,prefix)=>typeof s==='string'&&new RegExp('^'+prefix+'-[A-Za-z0-9_-]+$').test(s);
const list=x=>Array.isArray(x)?x:[];
function snapshot(raw){
 if(!raw||raw.schema_version!==1||typeof raw.generated_at!=='string'||!Number.isFinite(Date.parse(raw.generated_at))||typeof raw.paused!=='boolean'||!Array.isArray(raw.goals)||!Array.isArray(raw.what_next))throw Error('Unsupported Second Brain snapshot');
 const goals=raw.goals.filter(g=>id(g.id,'goal')&&!g.sensitive&&typeof g.title==='string').map(g=>({id:g.id,title:g.title,status:g.status,type:g.type,note:g.note,year:g.year,progress:g.progress||'',next_step:g.next_step||'',completed_milestones:list(g.completed_milestones),months:list(g.months).filter(m=>Number.isInteger(m.month)&&typeof m.objective==='string')}));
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
return {SecondBrainBridge,snapshot,objectives,ulid};

})();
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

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
module.exports={hash,day,tasks,toggle,capture,appendTask,weekday,weekTasks,weekToggle,weekAdd,renderDiary,diaryEntry,validDate,calendarDay,calendarDays,weekDates,addDays};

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
module.exports={hash,day,tasks,toggle,capture,appendTask};

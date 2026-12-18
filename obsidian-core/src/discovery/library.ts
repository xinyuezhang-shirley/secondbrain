import type {Recommendation} from '../types';
import type {VaultPort} from './catalog';
const normalize=(s:unknown)=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
export function sameMedia(r:Recommendation,props:Record<string,unknown>):boolean{
 if(props.second_brain_id===r.id)return true;
 if(r.verification.media_type&&props.type!==r.verification.media_type)return false;
 const source=String(props.source_url??'').replace(/\/$/,'');
 if(r.url&&source===r.url.replace(/\/$/,''))return true;
 return normalize(props.title)===normalize(r.title)&&!!normalize(r.creator)&&normalize(props.author??props.creator)===normalize(r.creator);
}
const cleanName=(s:string)=>s.replace(/[\\/:*?"<>|#\[\]\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().replace(/^\.+|\.+$/g,'').slice(0,140)||'Untitled';
/** Resolve only known template tokens, never evaluate arbitrary Templater code. */
export function libraryContent(template:string,r:Recommendation,date:string):string{
 const type=r.verification.media_type;
 if(!type||!['book','movie','show'].includes(type))throw Error('This item does not have a verified Library type.');
 let text=template.replace(/<%\s*JSON\.stringify\(tp\.file\.title\)\s*%>/g,JSON.stringify(r.title))
  .replace(/<%\s*tp\.file\.title\s*%>/g,r.title.replace(/[\r\n]/g,' '))
  .replace(/<%\s*tp\.date\.now\("YYYY-MM-DD"\)\s*%>/g,date)
  .replace(/<%\s*JSON\.stringify\(await tp\.system\.suggester\(\["Movie",\s*"Show"\],\s*\["movie",\s*"show"\]\)\)\s*%>/g,JSON.stringify(type));
 if(text.includes('<%'))throw Error('The template contains custom expressions. Resolve them in Obsidian before using automatic pinning.');
 const front=text.match(/^---\r?\n([\s\S]*?)\r?\n---/);if(!front)throw Error('Library template needs YAML frontmatter.');
 const properties:Record<string,unknown>={title:r.title,type,media_status:type==='book'?'want-to-read':'want-to-watch',cover:r.cover?`[[${r.cover}]]`:null,genres:r.genres??[],source_url:r.url,second_brain_id:r.id,[type==='book'?'author':'creator']:r.creator||null};
 let yaml=front[1];
 for(const [key,value]of Object.entries(properties)){
  const pattern=new RegExp(`^${key}:[^\\n]*(?:\\n[ \\t]+[^\\n]*)*`,'m'),line=`${key}: ${value===null?'':JSON.stringify(value)}`;
  yaml=pattern.test(yaml)?yaml.replace(pattern,line):yaml+'\n'+line;
 }
 return text.replace(front[0],`---\n${yaml}\n---`);
}
/** Insert a dated paragraph at the end of a heading's section, or append the heading. */
export function insertUnderHeading(text:string,heading:string,entry:string):string{
 const lines=text.split('\n'),start=lines.findIndex(l=>l.trim()===heading);
 const block=['',...entry.split('\n')];
 if(start<0)return text.replace(/\s*$/,'')+'\n\n'+heading+'\n'+block.join('\n')+'\n';
 let end=lines.findIndex((l,i)=>i>start&&/^#{1,2}\s/.test(l));if(end<0)end=lines.length;
 while(end>start+1&&lines[end-1].trim()==='')end--;
 lines.splice(end,0,...block);return lines.join('\n');
}
export class Library{
 constructor(private vault:VaultPort){}
 async find(r:Recommendation){return (await this.vault.notes()).find(n=>! /^(Templates|Archive|copilot)\//i.test(n.path)&&sameMedia(r,n.properties));}
 async pin(r:Recommendation):Promise<string|null>{
  if(!r.verification.media_type)return null;
  const found=await this.find(r);if(found)return found.path;
  const book=r.verification.media_type==='book';
  const template=await this.vault.read(book?'Templates/Book Template.md':'Templates/Movie or Show Template.md');
  const content=libraryContent(template,r,new Date().toISOString().slice(0,10));
  const stem=`Library/${book?'Books':'Movies'}/${cleanName(r.title)}`;
  let file=stem+'.md';if(await this.vault.exists(file))file=`${stem} — ${r.id.slice(-8)}.md`;
  if(await this.vault.exists(file))throw Error('A Library note already uses this filename. Open it to review.');
  await this.vault.create(file,content);return file;
 }
 async finished(r:Recommendation):Promise<boolean>{const note=await this.find(r);return note?.properties.media_status==='finished';}
 async setStatus(r:Recommendation,status:'finished'|'reading'|'watching'|'want-to-read'|'want-to-watch'):Promise<void>{const note=await this.find(r);if(note)await this.vault.setProperties(note.path,{media_status:status});}
 private async reviewNote(r:Recommendation):Promise<string>{
  const target=`Library/Reviews/${cleanName(r.title)} — ${r.id.slice(-8)}.md`;
  if(!await this.vault.exists(target))await this.vault.create(target,`---\ntype: review\nsecond_brain_id: ${r.id}\ncreated: ${new Date().toISOString().slice(0,10)}\n---\n# ${r.title.replace(/[\r\n]/g,' ')}\n\n## My reaction\n`);
  return target;
 }
 /** File a note from the catalog card into the existing Library note, or a review note when there is none. */
 async fileNote(r:Recommendation,text:string):Promise<string>{
  const target=(await this.find(r))?.path??await this.reviewNote(r);
  const date=new Date().toISOString().slice(0,10);
  await this.vault.process(target,s=>insertUnderHeading(s,'## My reaction',`${text.replace(/\r/g,'')}\n— filed ${date}`));
  return target;
 }
 async reflection(r:Recommendation):Promise<string>{
  const target=(await this.find(r))?.path??await this.reviewNote(r);
  await this.vault.open(target);return target;
 }
}

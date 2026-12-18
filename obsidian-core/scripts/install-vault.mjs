// Installs dist/ into <vault>/.obsidian/plugins/second-brain and enables it.
// Backs up community-plugins.json first, refuses to replace a newer installed version, and touches no other plugin.
import {promises as fs} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const args=process.argv.slice(2),flag=args.indexOf('--vault');
const vault=flag>=0?args[flag+1]:null;
if(!vault||!path.isAbsolute(vault))throw Error('Pass --vault with the absolute vault path.');
const allowOlder=args.includes('--replace-newer');
const dist=new URL('../dist/',import.meta.url),config=path.join(vault,'.obsidian');
await fs.access(config).catch(()=>{throw Error(`${config} not found: is this an Obsidian vault?`);});
const manifest=JSON.parse(await fs.readFile(new URL('manifest.json',dist),'utf8'));
if(manifest.id!=='second-brain')throw Error('Unexpected manifest id');
const target=path.join(config,'plugins',manifest.id);
const cmp=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if((x[i]??0)!==(y[i]??0))return (x[i]??0)-(y[i]??0);return 0;};
try{
 const installed=JSON.parse(await fs.readFile(path.join(target,'manifest.json'),'utf8')).version;
 if(cmp(installed,manifest.version)>0&&!allowOlder){console.error(`Installed version ${installed} is newer than ${manifest.version}. Nothing changed. Re-run with --replace-newer to replace it.`);process.exit(2);}
}catch(e){if(e.code!=='ENOENT')throw e;}
// Back up community-plugins.json outside the vault, so iCloud does not sync backups.
const listFile=path.join(config,'community-plugins.json');
let list=[];try{list=JSON.parse(await fs.readFile(listFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
if(!Array.isArray(list))throw Error('community-plugins.json is not a list; nothing changed.');
const backups=path.join(os.homedir(),'Library/Application Support/Second Brain/backups');await fs.mkdir(backups,{recursive:true});
const backup=path.join(backups,`community-plugins-${new Date().toISOString().replaceAll(':','-')}.json`);
await fs.writeFile(backup,JSON.stringify(list,null,2)+'\n',{flag:'wx'});
// Copy only build outputs. data.json (settings) is left alone.
await fs.mkdir(path.join(target,'assets'),{recursive:true});
for(const f of ['main.js','styles.css','manifest.json','assets/cotton-paper.jpg']){
 const temp=path.join(target,f+'.tmp');await fs.copyFile(new URL(f,dist),temp);await fs.rename(temp,path.join(target,f));
}
if(!list.includes(manifest.id)){
 const next=[...list,manifest.id],temp=listFile+'.second-brain.tmp';
 await fs.writeFile(temp,JSON.stringify(next,null,2));await fs.rename(temp,listFile);
}
console.log(`Installed Second Brain ${manifest.version} into ${target}. Backup: ${backup}. Reload Obsidian or toggle the plugin to load it.`);

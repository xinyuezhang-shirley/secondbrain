import {promises as fs} from 'node:fs';
import path from 'node:path';
import {BrainStore,localDeviceId,importConfirmed} from '../src';
const args=process.argv.slice(2);const flag=args.indexOf('--vault');
if(flag<0||!args[flag+1]||!path.isAbsolute(args[flag+1]))throw Error('Pass --vault with an absolute vault path');
const vault=await fs.realpath(args[flag+1]);const store=new BrainStore(vault,await localDeviceId());const at=new Date().toISOString();
await store.initialize(at);
const contract=await fs.readFile(new URL('../../shared/INTEGRATION.md',import.meta.url),'utf8');
const readme='---\nschema_version: 1\ntype: guide\n---\n# Personal System\n\nSecond Brain owns the data in this folder. Start with [[About Me]], [[2027 Financial Literacy]] and [[Accomplishments]]. See [[Integration Guide]] for the pet contract.\n\nThese are readable projections. Edit goals, memory and shelves in the Second Brain views, not in these files. Restie and the Obsidian deskpet continue to work as before.\n\nPrivate and sensitive notes are excluded from external AI by default. All suggestions require an explicit request. Rest is a valid choice.\n';
for(const [name,text] of [['Integration Guide.md',contract],['README.md',readme]]){
 const file=path.join(store.root,name);try{await fs.writeFile(file,text,{flag:'wx'});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
}
try{await importConfirmed(store,await fs.readFile(path.join(vault,'Home/Interests.md'),'utf8'),at);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
console.log('Initialized Personal System and imported confirmed interests; no plugin installed.');

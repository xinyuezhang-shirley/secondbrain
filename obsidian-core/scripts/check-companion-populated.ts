/** Read a copied, permission-filtered snapshot. Never opens or writes a live vault. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {seedState} from '../src/seeds';
import {localSuggestions,toActivity} from '../src/next/next';
import {contextFor} from '../src/privacy';
import {createRequire} from 'node:module';
const {snapshot,objectives}=createRequire(import.meta.url)('../../obsidian-deskpet/plugin/second-brain.js');
const file=process.argv[2];if(!file)throw Error('Pass the path of a copied context snapshot');
const c=JSON.parse(await readFile(file,'utf8')),s=seedState(c.generated_at);
s.goals=c.goals;s.memory=c.interests;s.hobbies=c.hobbies;s.recommendations=c.pinned;s.accomplishments=c.accomplishments;s.activities=c.what_next;s.settings.paused=c.paused;
const suggestions=localSuggestions(s,{minutes:15,mode:'surprise',energy:null});
s.activities.push(...suggestions.map(a=>toActivity(a)));
const data=snapshot(contextFor(s,new Date().toISOString(),0));
await mkdir(new URL('../../obsidian-deskpet/.artifacts/',import.meta.url),{recursive:true});
await writeFile(new URL('../../obsidian-deskpet/.artifacts/populated.json',import.meta.url),JSON.stringify({available:true,online:true,...data,objectives:objectives(data.goals)}));
console.log(`Prepared local preview from copied snapshot: ${data.goals.length} goals, ${data.activities.length} activities. No model call or vault mutation.`);

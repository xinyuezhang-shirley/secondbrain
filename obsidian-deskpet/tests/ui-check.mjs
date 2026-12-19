import {chromium} from '../../obsidian-core/node_modules/playwright/index.mjs';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../plugin/',import.meta.url));
const server=createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!file.startsWith(root))throw Error();const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'}[path.extname(file)]??'application/octet-stream';res.setHeader('Content-Type',type);res.end(await readFile(file));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:800,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const populated=process.argv.includes('--populated')?JSON.parse(await readFile(new URL('../.artifacts/populated.json',import.meta.url),'utf8')):null;
 await page.addInitScript((populated)=>{
  window.brainCalls=[];
  const fixture=populated||{available:true,online:true,paused:false,goals:[{id:'goal-finance',title:'2027 Financial Literacy',type:'learning',status:'active',note:'Personal System/Goals/Finance.md',months:[{month:1,objective:'Understand a paycheck',exercises:['Annotate a paycheck'],deliverable:'A money map'}]}],objectives:[{goal_id:'goal-finance',year:2027,month:1,upcoming:true,objective:'Understand a paycheck'}],accomplishments:[],activities:[{id:'act-draw',title:'Draw a leaf and compare two shapes.',minutes:15,mode:'make',lane:'curiosity',reason:'Your interest in drawing.',target:null,status:'suggested'}]};
  window.__MYCOTO_BRAIN_FIXTURE=async(action,p)=>{window.brainCalls.push(action);if(action==='brain-context'||action==='brain-suggest')return structuredClone(fixture);if(action==='brain-record'){const a=fixture.activities.find(a=>a.id===p.id);return {queued:false,target:a?.target||null};}return true;};
 },populated);
 await page.goto(`http://127.0.0.1:${server.address().port}/index.html?preview`);
 await page.locator('[data-action="goals"]').click();await page.locator('.brain-card').first().waitFor();
 assert.match(await page.locator('#panel').innerText(),/2027 Financial Literacy/);assert.match(await page.locator('#panel').innerText(),/Begins January 2027/i);assert.match(await page.locator('#panel').innerText(),populated?/Next small piece/i:/Next small piece\s+Annotate a paycheck/i);
 assert.equal(await page.evaluate(()=>window.brainCalls.filter(x=>x==='brain-suggest').length),0);
 assert.ok(await page.locator('.brain-card.focus').count()>=1);
 assert.equal(await page.locator('#bubble').evaluate(el=>el.getBoundingClientRect().width),330,'compact companion is 3/4 of its former width');
 await mkdir(new URL('../.artifacts/',import.meta.url),{recursive:true});
 await page.screenshot({path:fileURLToPath(new URL('../.artifacts/journeys.png',import.meta.url))});
 await page.locator('[data-action="menu"]').first().click();await page.locator('[data-action="next"]').click();await page.locator('.activity').first().waitFor();
 assert.equal(await page.evaluate(()=>window.brainCalls.filter(x=>x==='brain-suggest').length),0);
 const count=await page.locator('.activity').count();assert.ok(count>0);
 assert.ok(!await page.locator('#speech').innerText().then(x=>x.includes('promises')));
 await page.locator('[data-action="brain-expand"]').click();
 await page.screenshot({path:fileURLToPath(new URL('../.artifacts/what-next-expanded.png',import.meta.url))});
 await page.locator('[data-action="brain-expand"]').click();
 for(const width of [340,390,800]){await page.setViewportSize({width,height:900});assert.equal(await page.locator('#panel').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'panel overflow at '+width);}
 await page.screenshot({path:fileURLToPath(new URL('../.artifacts/what-next.png',import.meta.url))});
 await page.locator('[data-outcome="accepted"]').first().click();await page.waitForFunction(()=>window.brainCalls.includes('brain-record'));
 if(populated?.activities[0]?.target)assert.ok(await page.evaluate(()=>window.brainCalls.includes('brain-open-target')));
 await page.locator('[data-outcome="completed"]').first().click();assert.equal(await page.locator('.activity').count(),count-1);
 await page.locator('[data-action="brain-suggest"]').click();await page.waitForFunction(()=>window.brainCalls.includes('brain-suggest'));
 assert.deepEqual(errors,[]);console.log('Companion UI passed: Goals, objectives, explicit-only suggestions and completion.');
}finally{await browser.close();await new Promise(r=>server.close(r));}

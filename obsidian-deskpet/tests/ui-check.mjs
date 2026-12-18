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
 await page.addInitScript(()=>{
  window.brainCalls=[];
  const fixture={available:true,online:true,paused:false,goals:[{id:'goal-finance',title:'2027 Financial Literacy',type:'learning',status:'active',note:'Personal System/Goals/Finance.md'}],objectives:[{goal_id:'goal-finance',upcoming:true,objective:'Understand a paycheck'}],accomplishments:[],activities:[{id:'act-draw',title:'Draw a leaf and compare two shapes.',minutes:15,mode:'make',target:null,status:'suggested'}]};
  window.__MYCOTO_BRAIN_FIXTURE=async(action,p)=>{window.brainCalls.push(action);if(action==='brain-context'||action==='brain-suggest')return structuredClone(fixture);if(action==='brain-record')return {queued:false,target:null};return true;};
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/index.html?preview`);
 await page.locator('[data-action="goals"]').click();await page.locator('.brain-card').first().waitFor();
 assert.match(await page.locator('#panel').innerText(),/2027 Financial Literacy/);assert.match(await page.locator('#panel').innerText(),/Upcoming: Understand a paycheck/);
 assert.equal(await page.evaluate(()=>window.brainCalls.filter(x=>x==='brain-suggest').length),0);
 await page.locator('[data-action="menu"]').first().click();await page.locator('[data-action="next"]').click();await page.locator('#brain-minutes').selectOption('30');await page.locator('#brain-mode').selectOption('make');
 assert.equal(await page.evaluate(()=>window.brainCalls.filter(x=>x==='brain-suggest').length),0);
 await page.locator('[data-action="brain-suggest"]').click();await page.waitForFunction(()=>window.brainCalls.includes('brain-suggest'));
 await page.locator('[data-outcome="completed"]').click();await page.waitForFunction(()=>window.brainCalls.includes('brain-record'));
 assert.equal(await page.locator('.brain-card').count(),0);
 await mkdir(new URL('../.artifacts/',import.meta.url),{recursive:true});await page.screenshot({path:fileURLToPath(new URL('../.artifacts/what-next.png',import.meta.url))});
 assert.deepEqual(errors,[]);console.log('Companion UI passed: Goals, objectives, explicit-only suggestions and completion.');
}finally{await browser.close();await new Promise(r=>server.close(r));}

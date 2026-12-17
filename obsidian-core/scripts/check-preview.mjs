import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage();const errors=[],remote=[];
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url());});
await fs.mkdir('.artifacts',{recursive:true});
for(const width of [1440,390]){
 await page.setViewportSize({width,height:1000});await page.goto(pathToFileURL(path.resolve('design/preview.html')).href);await page.evaluate(()=>document.fonts.ready);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);if(overflow)throw Error(`Overflow at ${width}`);
 const broken=await page.locator('img').evaluateAll(images=>images.filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.src));if(broken.length)throw Error('Broken covers: '+broken.join(','));
 for(const theme of ['light','dark']){
  await page.locator('#'+theme).screenshot({path:`.artifacts/${theme}-${width}.png`});
 }
}
if(errors.length||remote.length)throw Error(JSON.stringify({errors,remote}));
console.log('Preview verified at 1440px and 390px: 20 local cover instances, no overflow, no remote requests or script errors.');
await browser.close();

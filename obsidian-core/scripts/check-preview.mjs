import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const browser=await chromium.launch({headless:true});
const page=await browser.newPage();const errors=[],remote=[];
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url());});
await fs.mkdir('.artifacts',{recursive:true});
const preview=pathToFileURL(path.resolve('design/preview.html')).href;
for(const width of [1440,900,390]){
 await page.setViewportSize({width,height:1000});await page.goto(preview);await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('#panel-discovery .book-card').count(),10);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Overflow at ${width}`);
 const heights=await page.locator('#panel-discovery .book-card').evaluateAll(cards=>cards.map(c=>c.getBoundingClientRect().height));assert.equal(new Set(heights).size,1,'Unequal card heights');
 assert.deepEqual(await page.locator('img').evaluateAll(images=>images.filter(i=>i.getAttribute('src')&&(!i.complete||i.naturalWidth===0)).map(i=>i.src)),[]);
 for(const theme of ['light','dark']){
  if(theme==='dark')await page.locator('#theme-toggle').click();
  await page.screenshot({path:`.artifacts/study03-${theme}-${width}.png`,fullPage:true});
 }
 await page.locator('#theme-toggle').click();
 // Book details and local feedback are genuinely interactive, with a visible demo boundary.
 await page.locator('#panel-discovery [data-open="9780141183046"]').first().click();
 assert.equal(await page.locator('#book-dialog').evaluate(d=>d.open),true);
 assert.match(await page.locator('#detail-title').textContent(),/Disquiet/);
 await page.locator('[data-feedback="shorter"]').click();assert.equal(await page.locator('.alternative').count(),2);
 await page.screenshot({path:`.artifacts/study03-dialog-${width}.png`});
 assert.match(await page.locator('.demo-label').textContent(),/AI NOT CONNECTED/);
 await page.locator('#chat-input').fill('I already read it');await page.locator('#chat-form button').click();
 assert.match(await page.locator('#chat-log').textContent(),/Marked as read in this preview/);
 await page.keyboard.press('Escape');assert.equal(await page.locator('#book-dialog').evaluate(d=>d.open),false);
 assert.equal(await page.locator('#panel-discovery .book-card').count(),9);
 // Pin state, tab navigation, empty category and explicit activity generation.
 await page.locator('#panel-discovery [data-pin="9780156453806"]').click();
 await page.locator('#tab-pinned').click();assert.equal(await page.locator('#pinned-grid .book-card').count(),2);
 await page.locator('#tab-next').click();await page.locator('input[value="5"]').check();await page.locator('select[name="mode"]').selectOption('make');await page.locator('#activity-form button').click();
 assert.equal(await page.locator('#activity-cards .activity-card').count(),3);assert.match(await page.locator('#activity-cards').textContent(),/5 MIN/);
 if(width===1440)await page.screenshot({path:'.artifacts/study03-what-next.png',fullPage:true});
 await page.locator('#tab-memory').focus();await page.keyboard.press('ArrowLeft');assert.equal(await page.locator('#tab-goals').getAttribute('aria-selected'),'true');
 await page.locator('#tab-discovery').click();await page.locator('[data-category="Podcasts"]').click();assert.equal(await page.locator('#category-title').textContent(),'PODCASTS');
 await page.locator('#shelf-content [data-category="Books"]').click();assert.equal(await page.locator('#panel-discovery .book-card').count(),9);
}
// Reload returns to stable seed examples; no feedback is persisted or sent.
await page.goto(preview);assert.equal(await page.locator('#panel-discovery .book-card').count(),10);
assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
console.log('Study 03 passed: 1440/900/390px, equal-height cards, local assets, folder/category tabs, modal, chat alternatives, read/pin state, activities, keyboard and reload reset. No network requests.');
await browser.close();

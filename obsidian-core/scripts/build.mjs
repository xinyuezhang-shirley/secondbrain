import {build} from 'esbuild';
import {builtinModules} from 'node:module';
import {promises as fs} from 'node:fs';
const root=new URL('..',import.meta.url),at=p=>new URL(p,root);
await fs.mkdir(at('dist/assets'),{recursive:true});
// Standalone data layer (Node), used by scripts and the fixture tests.
await build({entryPoints:['src/index.ts'],outfile:'dist/core.js',bundle:true,platform:'node',format:'esm',target:'node18',logLevel:'warning'});
// Obsidian plugin (Electron renderer with Node integration, desktop only).
await build({entryPoints:['src/plugin/main.ts'],outfile:'dist/main.js',bundle:true,platform:'node',format:'cjs',target:'es2022',
 external:['obsidian','electron',...builtinModules,...builtinModules.map(m=>'node:'+m)],logLevel:'warning',legalComments:'none',minify:true});
// Styles: the approved design CSS (record card pinned to design commit 817a9c1 in src/plugin/record.css), scoped for Obsidian, with fonts inlined so nothing loads from the network.
const fonts={Anton:'SB Anton',Newsreader:'SB Newsreader',Courier:'SB Courier'};
let css=(await fs.readFile(at('design/archive.css'),'utf8'))+'\n'+(await fs.readFile(at('src/plugin/record.css'),'utf8'));
css=css.replace(/body:has\(dialog\[open\]\)\{[^}]*\}/g,'').replace(/(^|\})\s*body\{[^}]*\}/g,'$1');
css=css.replaceAll('[data-theme=dark] .second-brain','.theme-dark .second-brain');
// Reflow by pane width, not window width: the view's content element is the size container.
css=css.replace(/@media *\((max|min)-width:/g,'@container sb-pane ($1-width:');
css=css.replace('url(assets/cotton-paper.png)','var(--sb-paper-texture,none)').replace('url(assets/paper-grain.svg)','none');
for(const [from,to] of Object.entries(fonts))css=css.replace(new RegExp(`(?<![\\w-])${from}(?=[,;}\\s])`,'g'),`"${to}"`);
const inlined=[];
css=await (async()=>{let out=css;for(const m of css.matchAll(/url\((assets\/fonts\/[^)]+\.woff2)\)/g)){const b=await fs.readFile(at('design/'+m[1]));inlined.push(m[1]);out=out.replace(m[0],`url(data:font/woff2;base64,${b.toString('base64')}) format("woff2")`);}return out;})();
if(/url\((?!data:)/.test(css))throw Error('A non-local url() remains in the plugin styles');
css+='\n'+await fs.readFile(at('src/plugin/styles.css'),'utf8');
await fs.writeFile(at('dist/styles.css'),css);
await fs.copyFile(at('manifest.json'),at('dist/manifest.json'));
await fs.copyFile(at('assets/cotton-paper.jpg'),at('dist/assets/cotton-paper.jpg'));
console.log(`Built dist/main.js, dist/core.js and dist/styles.css (${inlined.length} fonts inlined).`);

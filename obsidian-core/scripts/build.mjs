import { build } from 'esbuild';
await build({entryPoints:['src/index.ts'],outfile:'dist/core.js',bundle:true,platform:'node',format:'esm',target:'node18'});
console.log('Built data layer only; Obsidian plugin shell and installer follow design approval.');

const fs=require('fs');
const main=fs.readFileSync('work/mycoto-main.source.js','utf8');
const core=fs.readFileSync('outputs/Mycoto/plugin/core.js','utf8').replace('module.exports=','return ');
fs.writeFileSync('outputs/Mycoto/plugin/main.js',main.replace("const core=require('./core');",`const core=(()=>{\n${core}\n})();`));

const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..');
let main=fs.readFileSync(path.join(__dirname,'mycoto-main.source.js'),'utf8');
for(const [name,binding] of [['core','core'],['second-brain','brainBridge']]){
 const source=fs.readFileSync(path.join(root,'plugin',name+'.js'),'utf8').replace('module.exports=','return ');
 main=main.replace(`const ${binding}=require('./${name}');`,()=>`const ${binding}=(()=>{\n${source}\n})();`);
}
new (require('vm').Script)(main);
fs.writeFileSync(path.join(root,'plugin/main.js'),main);
console.log('Built the local companion bundle; no installed plugin changed.');

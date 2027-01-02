const fs=require('fs');
const path=require('node:path'),vm=require('node:vm'),{execFileSync}=require('node:child_process');
process.chdir(path.join(__dirname,'..'));
const dir='engine/', read=f=>fs.readFileSync(dir+f+'.js','utf8');
const sandbox={window:{addEventListener(){}},document:{currentScript:{hasAttribute:()=>true}}};
for(const f of ['game-runtime','engine-core','sim','native-elite','off-worker'])vm.runInNewContext(read(f),sandbox);
const runner=vm.runInNewContext('offlineRunner',sandbox);
const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
const {version}=manifest;
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('版本格式错误');
require('../game-news.js');
if(!PCPGameNews[version]?.length)throw Error('请为当前版本添加游戏更新公告。');
const out=path.resolve('downloads');
const base='MintCatQWQ-v'+version;
fs.mkdirSync(out,{recursive:true});
const files=['package-files.js'];
// No personal working files, old simulators, tests or repository metadata.
const names=new Set([...manifest.content_scripts.flatMap(x=>[...x.js,...(x.css||[])]),
  'manifest.json','NOTICE.txt','LICENSE','README.md','TRAINING.md','atlas.webp','offline.html','ug-sandbox.html','ug-sandbox.js','ug-solver.js',
  'update.html','updates.js','install.js','ios-release.json','update.css','update-page.js','package-export.js']);
for(const file of names)if(!file.includes('/')&&(file==='ios-release.json'||fs.existsSync(file)))files.push(file);
for(const dir of ['engine','icons'])for(const name of fs.readdirSync(dir)){
  if(/^[\w-]+\.(html|js|gz|png|webp|svg)$/.test(name))files.push(dir+'/'+name);
}
files.sort();
for(const name of files)if(!/^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/.test(name))throw Error('异常文件名 '+name);
fs.writeFileSync('package-files.js','globalThis.PCPFiles='+JSON.stringify(files,null,2)+';\n');
const js=require('./userscript.cjs')(manifest,files,runner);
new vm.Script(js);
new vm.Script(runner);
fs.writeFileSync(path.join(out,base+'.user.js'),js);
fs.writeFileSync(path.join(out,'MintCatQWQ.user.js'),js);
execFileSync(process.env.PYTHON||'python3',['-c',[
  'from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED',
  'from pathlib import Path',
  'import sys,json',
  "with ZipFile(sys.argv[1],'w') as z:",
  ' for n in json.load(sys.stdin):',
  '  info=ZipInfo(n,(2026,12,31,0,0,0))',
  '  info.external_attr=0o100644 << 16',
  '  z.writestr(info,Path(n).read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=9)',
].join('\n'),path.join(out,base+'.zip')],{input:JSON.stringify(files)});
console.log(base,files.length+' files');

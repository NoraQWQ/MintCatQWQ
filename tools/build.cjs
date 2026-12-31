const fs=require('fs');
const path=require('node:path'),vm=require('node:vm'),{execFileSync}=require('node:child_process');
process.chdir(path.join(__dirname,'..'));
const dir='engine/', read=f=>fs.readFileSync(dir+f+'.js','utf8');
const wrapper=read('off-worker').split('// PACKED RUNNER')[0];
const runner=[`if(!self.crypto.randomUUID)self.crypto.randomUUID=()=>{const a=self.crypto.getRandomValues(new Uint8Array(16));a[6]=64|a[6]&15;a[8]=128|a[8]&63;return Array.from(a,(x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('')};`,read('game-runtime'),read('engine-core'),read('sim'),read('native-elite'),`
let session;
self.onmessage=async({data})=>{
 const {id,fast,catchOnly,eliteAction,job,startIdx,endIdx,slices,ticket}=data;
 try{
 if(eliteAction==='warm'||eliteAction==='prepare')session={ticket,rules:data.rules,raw:data.raw,elite:data.elite};
 if(eliteAction&&(!session||ticket!==session.ticket))throw Error('本轮试算已结束，请重新计算。');
 const {rules,raw,elite}=eliteAction?session:data;
 if(eliteAction==='warm'){
   PCPNativeElite.warm(PCCEngine,rules,raw);
   postMessage({id,ready:true});return;
 }
 if(catchOnly){
   const {ns,env}=PCCEngine.boot(rules.src,rules.lang,Date.now());
   const s=JSON.parse(raw);
   env.store.set(ns.CONFIG.SAVE_KEY,raw);ns.Game.load();
   if(!s.trainer?.id||String(ns.Game.S.trainer?.id)!==String(s.trainer.id))throw Error('训练家信息未能核对。');
   const result=PCPOffline.bossForecast(ns,s,true);
   postMessage({id,result});return;
 }
 if(eliteAction==='prepare'){
   const prepared=PCPNativeElite.prepare(PCCEngine,rules,raw,elite,progress=>postMessage({id,progress}));
   postMessage({id,prepared});return;
 }
 if(eliteAction==='slice'){
   const slice=PCPNativeElite.evalSlice(PCCEngine,rules,raw,elite,job,startIdx,endIdx,delta=>postMessage({id,delta}));
   postMessage({id,slice});return;
 }
 if(eliteAction==='finish'){
   const result=PCPNativeElite.finish(PCCEngine,rules,raw,elite,job,slices);
   postMessage({id,result});return;
 }
 if(elite){postMessage({id,result:PCPNativeElite.run(PCCEngine,rules,raw,elite,progress=>postMessage({id,progress}))});return}
 const result=await PCPOffline.simulate(PCCEngine,rules,raw,fast,v=>postMessage({id,pct:Math.floor(v*100)}),()=>false);
 postMessage({id,result});
 }catch(e){postMessage({id,error:String(e?.message||e||'规则暂不兼容').slice(0,200)})}
};`].join('\n;\n');
fs.writeFileSync(dir+'off-worker.js',wrapper+'// PACKED RUNNER\nconst offlineRunner='+JSON.stringify(runner)+';\n');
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
  'update.html','updates.js','install.js','ios-export.js','update.css','update-page.js','package-export.js']);
for(const file of names)if(!file.includes('/')&&fs.existsSync(file))files.push(file);
for(const dir of ['engine','icons'])for(const name of fs.readdirSync(dir)){
  if(/^[\w-]+\.(html|js|gz|png|webp|svg)$/.test(name))files.push(dir+'/'+name);
}
files.sort();
for(const name of files)if(!/^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/.test(name))throw Error('异常文件名 '+name);
fs.writeFileSync('package-files.js','globalThis.PCPFiles='+JSON.stringify(files,null,2)+';\n');
require('../ios-export.js');
const js=pcpMakeIOS(files.map(name=>({name,data:fs.readFileSync(name)})),version);
new vm.Script(js);
new vm.Script(runner);
fs.writeFileSync(path.join(out,base+'.user.js'),js);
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

// Build a private, static copy of the same rules used by engine.html and ug-sandbox.html.
// No HTML frame or dynamic code loading is needed by the user script.
'use strict';
const fs=require('node:fs');
const {gunzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const runtime=require('../engine/game-runtime.js');
const handlers=require('../engine/engine-boot.js');
function exposeUnderground(code,slot){
  const W='[\\w$]+';
  const sim=new RegExp('async function '+W+'\\('+W+','+W+','+W+'=1,('+W+')=null\\)\\{const ('+W+')='+W+'\\(\\1\\),'+W+'=\\2\\?'+W
    +'\\.awayDice\\(`under\\|\\$\\{\\1\\}\\|fight`\\):null,'+W+'='+W+'\\.Adventure,'+W+'=('+W+')\\(('+W+'),('+W+')\\(\\4\\),'+W+',\\2\\?'+W
    +'\\.awayDice\\(`under\\|\\$\\{\\1\\}\\|plan`\\):Math\\.random\\),'+W+'=('+W+')\\('+W+',\\4\\),').exec(code);
  const loot=sim&&new RegExp('loot:('+W+')\\('+W+','+W+','+W+',\\$?'+W+'\\),foes:').exec(code.slice(sim.index,sim.index+12000));
  return loot?code.slice(0,sim.index)+slot+'.inner={plan:'+sim[3]+',foes:'+sim[5]+',state:'+sim[6]+',loot:'+loot[1]+'};'+code.slice(sim.index):code;
}
module.exports=function scriptEngine(){
  const read=name=>fs.readFileSync(name,'utf8');
  const unpack=name=>gunzipSync(fs.readFileSync('engine/'+name+'.gz')).toString('utf8');
  const src=unpack('app'),lang=unpack('lang');
  const build=createHash('sha256').update(src).digest('hex').slice(0,10);
  if(!read('local.js').includes("const build='"+build+"'"))throw Error('请更新本地规则标识');
  const fields=Object.keys(runtime.makeEnv(globalThis,{}).g);
  const files=Array.from(read('engine/engine.html').matchAll(/<script src="([\w-]+\.js)"><\/script>/g),m=>m[1])
    .filter(n=>n!=='game-runtime.js'&&n!=='engine-boot.js');
  const prepared=exposeUnderground(runtime.prepareGameSource(src,'__pccSlot'),'__pccSlot');
  return [
    'const scriptEngine=(()=>{',
    'const originalFreeze=Object.freeze;',
    'function compiled(env,__pccSlot){',
    'if(env.Object===Object){',
    '  function PrivateObject(v){return Object(v)}',
    '  PrivateObject.prototype=Object.prototype; Object.setPrototypeOf(PrivateObject,Object);',
    '  PrivateObject.freeze=originalFreeze;env.Object=PrivateObject;',
    '}',
    'return instantiate(env,__pccSlot);',
    '}',
    'function instantiate({'+fields.join(',')+'},__pccSlot){',
    '(function(){',lang,'}).call(window);',
    '(function(){',prepared,'}).call(window);',
    '}',
    'const rt=('+runtime.createPCPGameRuntime.toString()+')();',
    'const local={PCPGameRuntime:{...rt,compiled,bootGame:(src,options)=>rt.bootGame(null,{...options,compiled})},PCPUgHost:{}};',
    '(function(window,self,globalThis,module){',
    ...[...files,'sim.js','native-elite.js'].map(file=>read('engine/'+file)+'\n;'),
    read('ug-solver.js'),'\nwindow.createMineSolver=createMineSolver;\n',
    read('ug-sandbox.js'),'\n;',
    '})(local,local,local,undefined);',
    handlers.toString(),
    'const build='+JSON.stringify(build)+';',
    read('tools/script-client.js'),
    '})();'
  ].join('\n');
};

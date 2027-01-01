// Release-only entry point. The browser extension never builds or runs the user script.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const read=name=>fs.readFileSync(name,'utf8');
module.exports=function buildUserscript(manifest,files,runner){
  const [bridge,ui]=manifest.content_scripts;
  const header=['// ==UserScript==','// @name         薄荷猫QWQ','// @namespace    NoraQWQ/pokecatch',
    '// @version      '+manifest.version,'// @author       NoraQWQ','// @description  PokeCatch 本地助手 · iOS',
    ...bridge.matches.map(host=>'// @match        '+host),'// @run-at       document-start','// @inject-into  page',
    '// @grant        none','// @noframes','// ==/UserScript==',read('NOTICE.txt').split('\n').map(line=>'// '+line).join('\n')].join('\n');
  const media={};
  for(const name of files){
    if(!/^(icons\/[\w-]+\.(?:png|svg)|atlas\.webp|engine\/(?:app|lang)\.gz)$/.test(name))continue;
    media[name]=fs.readFileSync(name).toString('base64');
  }
  const frames={};
  for(const page of ['engine/engine.html','ug-sandbox.html','engine/offline.html']){
    frames[page]=read(page).replace(/<script src="([\w/-]+\.js)"><\/script>/g,(_,src)=>{
      const target=path.posix.join(path.posix.dirname(page),src);
      if(!files.includes(target))throw Error('Missing sandbox dependency '+target);
      return '<script>\n'+read(target).replace(/<\/script/gi,'<\\/script')+'\n</script>';
    });
  }
  // Script managers can run on pages where embedded HTML frames are unavailable.
  // Keep the existing bridge and the egg calculator private to this script.
  const eggSource=read('engine/growth.js');
  const sources=bridge.js.map(read);
  const nativeIndex=bridge.js.indexOf('mine-native.js');
  const marker='let NS,port;';
  if(!sources[nativeIndex]?.includes(marker)||!eggSource.includes('})(globalThis);'))throw Error('请核对培育屋脚本接口');
  sources[nativeIndex]=sources[nativeIndex].replace(marker,marker+`
  localEggs=(save,opts)=>{
    if(!NS?.Game?.sandbox||!NS.Game.S?.trainer)return null;
    const trainer=NS.Game.S.trainer;
    if(trainer.id!==save.trainer?.id||trainer.since!==save.trainer?.since)throw Error('存档已切换，请重新读取培育屋。');
    return eggTools.PCPGrowth.eggs({ns:NS,live:true},save,opts);
  };`);
  const source=[header,'(()=>{','if(window.top!==window||window.__PCC_ROUTE_PLAN__)return;',
    'let localEggs; const eggTools={};',
    eggSource.replace('})(globalThis);','})(eggTools);'),
    ...sources,
    'const resources='+JSON.stringify(media)+';',
    'const frames='+JSON.stringify(frames)+';',
    'const styles='+JSON.stringify(ui.css.map(read).join('\n'))+';',
    'const version='+JSON.stringify(manifest.version)+';',
    'const runner='+JSON.stringify(runner)+';',
    read('tools/userscript-runtime.js'),'function mount(){',
    ...ui.js.map(name=>'\n// '+name+'\n'+read(name)+'\n;'),
    '}','if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();','})();\n'].join('\n').replaceAll('\r\n','\n');
  const meta={version:manifest.version,size:Buffer.byteLength(source),sha256:crypto.createHash('sha256').update(source).digest('hex')};
  fs.writeFileSync('ios-release.json',JSON.stringify(meta,null,2)+'\n');
  return source;
};

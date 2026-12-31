'use strict';
// This adapter runs only inside the exported userscript.
function iosRuntime(version,assets,frames,runner){
  const urls=new Map();
  function readBytes(path){
    if(!Object.hasOwn(assets,path))throw Error('缺少本地资源 '+path);
    const body=atob(assets[path]),bytes=new Uint8Array(body.length);
    for(let i=0;i<body.length;i++)bytes[i]=body.charCodeAt(i);
    return bytes;
  }
  function url(path){
    if(urls.has(path))return urls.get(path);
    let blob;
    if(Object.hasOwn(frames,path)){
      let source=frames[path];
      if(path==='elite.html'){
        const refs={};
        for(const name of Object.keys(assets)){
          if(name.startsWith('elite-engine/')||name==='worker.js')refs[name]=url(name);
        }
        source=source.replace('/*LOCAL_ASSETS*/','globalThis.pcpAssets='+JSON.stringify(refs)+';');
      }
      blob=new Blob([source],{type:'text/html;charset=UTF-8'});
    }else{
      const bytes=readBytes(path);
      const type=({png:'image/png',svg:'image/svg+xml',webp:'image/webp',js:'text/javascript'})[path.split('.').pop()]||'application/octet-stream';
      blob=new Blob([bytes],{type});
    }
    const link=URL.createObjectURL(blob);
    urls.set(path,link);
    return link;
  }
  return {runtime:{ios:true,readBytes,catchWorker(){if(!urls.has('catchWorker'))urls.set('catchWorker',URL.createObjectURL(new Blob([runner],{type:'text/javascript'})));return new Worker(urls.get('catchWorker'))},getURL:url,getManifest:()=>({version})}};
}

// A verified ZIP is the only input. Do not embed extension update code or distribution settings.
globalThis.pcpMakeIOS=function(files,version){
  const set=new Map(files.map(f=>[f.name,new Uint8Array(f.data)]));
  const get=name=>{if(!set.has(name))throw Error('安装包缺少 '+name);return set.get(name)};
  const str=name=>new TextDecoder().decode(get(name));
  const m=JSON.parse(str('manifest.json'));
  if(m.version!==version||!/^\d+\.\d+\.\d+$/.test(version))throw Error('脚本版本不匹配');
  const [early,late]=m.content_scripts;
  function code(name){
    if(!/^(?:engine\/)?[\w-]+\.js$/.test(name)||/^(?:updates?|install|ios-export)\b/.test(name))throw Error('脚本清单不兼容');
    return str(name);
  }
  const assets={},frames={};
  for(const name of [...set.keys()].sort()){
    if(name.startsWith('elite-engine/')||name==='worker.js')continue;
    if(!/^(?:icons\/[\w.-]+\.(?:png|svg)|atlas\.webp|engine\/(?:lang|app)\.gz|elite-engine\/(?:wasm|data)\/[\w.-]+\.gz|worker\.js)$/.test(name))continue;
    const bytes=get(name);
    let raw='';
    for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
    assets[name]=btoa(raw);
  }
  for(const name of ['engine/engine.html','ug-sandbox.html','engine/offline.html']){
    const prefix=name.slice(0,name.lastIndexOf('/')+1);
    frames[name]=str(name).replace(/<script( type="module")? src="([^"]+)"><\/script>/g,(_,kind,file)=>
      '<script'+(kind||'')+'>'+(name==='elite.html'?'/*LOCAL_ASSETS*/':'')+
      code(prefix+file).replace(/<\/script/gi,'<\\/script')+'\n</script>');
  }
  const runner=JSON.parse(str('engine/off-worker.js').split('// PACKED RUNNER').pop().replace(/^\s*const offlineRunner\s*=\s*/,'').replace(/;\s*$/,''));
  const header=['// ==UserScript==','// @name         薄荷猫QWQ','// @namespace    NoraQWQ/pokecatch',
    '// @version      '+version,'// @author       NoraQWQ','// @description  PokeCatch 本地助手 · iOS',
    ...early.matches.map(site=>'// @match        '+site),
    '// @run-at       document-start','// @inject-into  page','// @grant        none','// @noframes','// ==/UserScript=='];
  return [...header,'/*\n'+str('NOTICE.txt').replaceAll('*/','* /')+'\n*/',
    '(function(){ "use strict"; if(self!==top||window.__mintQWQ||document.getElementById("pcp-panel"))return;window.__mintQWQ=true;',
    ...early.js.map(code),
    'const chrome=('+iosRuntime.toString()+')('+[version,assets,frames,runner].map(x=>JSON.stringify(x)).join(',')+');',
    'function start(){if(document.getElementById("pcp-panel"))return;',
    'const style=document.createElement("style");style.textContent='+JSON.stringify(late.css.map(str).join('\n'))+';document.head.append(style);',
    ...late.js.map(f=>'{\n'+code(f)+'\n}'),
    '}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();})();\n'].join('\n');
};

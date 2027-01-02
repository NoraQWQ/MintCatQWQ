// Local resources for the stand-alone script. No extension APIs or background updater.
const urls=new Map();
function bytes(file){
  if(!Object.hasOwn(resources,file))throw Error('缺少本地资源 '+file);
  const text=atob(resources[file]),data=new Uint8Array(text.length);
  for(let i=0;i<data.length;i++)data[i]=text.charCodeAt(i);
  return data;
}
function resourceURL(file){
  if(!urls.has(file)){
    const mime={svg:'image/svg+xml',png:'image/png',webp:'image/webp',gz:'application/gzip'};
    const blob=new Blob([bytes(file)],{type:mime[file.split('.').pop()]});
    urls.set(file,URL.createObjectURL(blob));
  }
  return urls.get(file);
}
const chrome={runtime:{ios:true,openUpdate,scriptEngine,readBytes:bytes,getURL:resourceURL,getManifest:()=>({version})}};
function start(){
  if(window.__PCC_ROUTE_PLAN__)return;
  const sheet=document.createElement('style');
  sheet.textContent=styles;
  document.head.append(sheet);
  mount();
}

// Direct navigation works under the game's connect-src policy. No GM grants,
// cross-origin reads, remote code execution or access to a save are needed.
function openUpdate(panel){
  let el=panel.querySelector('#mc-ios-page');
  if(!el){
    el=document.createElement('dialog');el.id='mc-ios-page';el.setAttribute('aria-label','脚本更新');
    const make=(name,label)=>{const node=document.createElement(name);node.textContent=label;el.append(node);return node};
    make('h3','薄荷猫QWQ · 脚本更新');
    make('p','当前 v'+version+' · iOS / 用户脚本');
    const repo='NoraQWQ/MintCatQWQ',file='MintCatQWQ.user.js';
    for(const [label,url] of [
      ['下载最新版 JS','https://github.com/'+repo+'/releases/latest/download/'+file],
      ['备用下载 · Gcore','https://gcore.jsdelivr.net/gh/'+repo+'@main/downloads/'+file],
      ['备用下载 · CF','https://testingcf.jsdelivr.net/gh/'+repo+'@main/downloads/'+file]
    ]){
      const a=make('a',label);a.target='_blank';a.rel='noopener noreferrer';a.href=url;
    }
    make('p','无需 ZIP。镜像可能稍有延迟，请核对文件里的 @version，在脚本管理器中替换旧版，刷新游戏。若浏览器显示源码，可用分享菜单存储到文件。');
    make('button','返回游戏').onclick=()=>el.close();
    panel.append(el);
  }
  if(!el.open)el.showModal();
}

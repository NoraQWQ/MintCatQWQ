'use strict';
// Public GitHub Releases updater with author ECDSA P-256 signature and SHA-256 verification.
const updates = (()=>{
  const repo='NoraQWQ/MintCatQWQ';
  const directLatest='https://github.com/'+repo+'/releases/latest/download/update.json';
  const directBase='https://github.com/'+repo+'/releases/download/';
  const apiLatest='https://api.github.com/repos/'+repo+'/releases/latest';
  const jsdMeta='https://data.jsdelivr.com/v1/packages/gh/'+repo;
  const cdnHosts={
    gcore:'https://gcore.jsdelivr.net/gh/'+repo+'@',
    testingcf:'https://testingcf.jsdelivr.net/gh/'+repo+'@',
    fastly:'https://fastly.jsdelivr.net/gh/'+repo+'@',
    cdn:'https://cdn.jsdelivr.net/gh/'+repo+'@',
  };
  const routeLabels={
    gcore:'国内镜像 1 (Gcore)',
    testingcf:'国内镜像 2 (CF)',
    fastly:'国内镜像 3 (Fastly)',
    cdn:'国内镜像 4 (jsDelivr)',
    direct:'GitHub Releases 直连',
    api:'GitHub Releases API',
  };
  const allowedUrl=/^https:\/\/(data\.jsdelivr\.com|gcore\.jsdelivr\.net|testingcf\.jsdelivr\.net|fastly\.jsdelivr\.net|cdn\.jsdelivr\.net|github\.com|api\.github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//;
  const current=chrome.runtime.getManifest().version;
  const publicKey='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEPh3JpIMHC0jUGodIHqOHvk+x9jauKum59ChNr9q/xez0lW40AvbeO99Uo9L1GKNk0qDSMa4mjo4ACelLNN5eFw==';
  const access='更新文件暂时不可用，请稍后重新检查。无需登录 GitHub。';
  const invalid='更新清单格式或作者签名不正确，已停止更新。';

  function decode(s){
    const t=atob(s),out=new Uint8Array(t.length);
    for(let i=0;i<t.length;i++)out[i]=t.charCodeAt(i);
    return out;
  }
  function compare(a,b){
    const right=b.split('.');
    for(const [i,n] of a.split('.').entries()){
      const diff=Number(n)-Number(right[i]);
      if(diff)return diff;
    }
    return 0;
  }
  async function receive(url,max,onChunk,accept,firstMs=9000,chunkMs=12000,totalMs=120000){
    if(!allowedUrl.test(url))throw Error(invalid);
    const ctl=new AbortController(),stop=()=>ctl.abort();
    let idle=setTimeout(stop,firstMs);
    const limit=setTimeout(stop,totalMs);
    try{
      const headers=accept?{Accept:accept}:undefined;
      const res=await fetch(url,{signal:ctl.signal,referrerPolicy:'no-referrer',cache:'no-store',credentials:'omit',redirect:'follow',headers});
      if(!res.ok||!allowedUrl.test(res.url)||/text\/html/i.test(res.headers.get('content-type')||''))throw Error(access);
      const length=Number(res.headers.get('content-length'))||0;
      if(length>max)throw Error(invalid);
      const reader=res.body.getReader(),parts=[];
      let size=0;
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        clearTimeout(idle);idle=setTimeout(stop,chunkMs);
        size+=value.length;
        if(size>max)throw Error(invalid);
        parts.push(value);
        onChunk(size,res.headers.get('content-encoding')?0:length);
      }
      return new Blob(parts).arrayBuffer();
    }finally{clearTimeout(idle);clearTimeout(limit);ctl.abort()}
  }
  const routeStoreKey='pcpUpdateRoute';
  async function loadPreferredRoute(){
    if(typeof chrome==='undefined'||!chrome.storage?.local)return null;
    try{const v=(await chrome.storage.local.get(routeStoreKey))[routeStoreKey];return typeof v==='string'?v:null}catch{return null}
  }
  function savePreferredRoute(source){
    if(typeof chrome==='undefined'||!chrome.storage?.local)return;
    try{void chrome.storage.local.set({[routeStoreKey]:source})}catch{}
  }
  async function routes(report,preferred,task){
    const list=['gcore','testingcf','fastly','direct','api','cdn'];
    const stored=await loadPreferredRoute();
    const chosen=preferred||(stored==='gcore'||stored==='testingcf'?stored:null);
    if(list.includes(chosen))list.unshift(...list.splice(list.indexOf(chosen),1));
    let last,attempt=0;
    for(let round=0;round<2;round++){
      if(round)await new Promise(resolve=>setTimeout(resolve,600));
      for(const source of list){
        const label=routeLabels[source]||source;
        const state={label,attempt:++attempt,max:list.length*2};
        const tick=(size=0,total=0,done=false)=>report({...state,size,total,done});
        tick();
        try{
          const out=await task(source,tick);
          savePreferredRoute(source);
          return out;
        }catch(e){if(e.message===invalid)last=e}
      }
    }
    throw last||Error(access+' 所有线路重试失败，请检查网络连接或稍后再试。');
  }
  async function verify(bytes){
    try{
      const {name,version,zipPath,sha256,changelog,signature}=JSON.parse(new TextDecoder().decode(bytes));
      if(name!=='MintCatQWQ'||typeof version!=='string'||!/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(version)
          ||version.split('.').some(x=>+x>65535)||zipPath!=='MintCatQWQ-v'+version+'.zip'
          ||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256)||!Array.isArray(changelog)
          ||changelog.length>16||changelog.some(x=>typeof x!=='string'||x.length>400))throw Error();
      const key=await crypto.subtle.importKey('spki',decode(publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
      const data=new TextEncoder().encode('PokeCatchQWQ/v1/'+JSON.stringify([version,zipPath,sha256,changelog]));
      if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,decode(signature),data))throw Error();
      return {version,zipPath,sha256,changelog,newer:compare(version,current)>0};
    }catch{throw Error(invalid)}
  }
  async function latestCdnTag(){
    try{
      const raw=await receive(jsdMeta,262144,()=>{},'application/json',5000,6000,10000);
      const data=JSON.parse(new TextDecoder().decode(raw));
      const vers=(Array.isArray(data?.versions)?data.versions:[])
        .map(x=>typeof x==='string'?x:x?.version)
        .filter(v=>typeof v==='string'&&/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(v));
      vers.sort((a,b)=>compare(b,a));
      return vers[0]||null;
    }catch{return null}
  }
  async function check(report=()=>{}){
    let tagPromise=null;
    const getTag=()=>tagPromise??=latestCdnTag();
    return freshest(['gcore','testingcf','direct','api','fastly','cdn'],async source=>{
      const tick=()=>{},label=routeLabels[source];
      if(cdnHosts[source]){
        const base=cdnHosts[source];
        const tryRead=async ref=>{
          const raw=await receive(base+ref+'/downloads/update.json',65536,tick,undefined,7000,8500,11500);
          return {raw,info:await verify(raw)};
        };
        const [main,tagged]=await Promise.allSettled([tryRead('main'),getTag().then(tag=>tag?tryRead('v'+tag):null)]);
        const best=[main.value,tagged.value].filter(Boolean).sort((a,b)=>compare(b.info.version,a.info.version))[0];
        if(!best)throw Error(access);
        tick(best.raw.byteLength,best.raw.byteLength,true);
        return {...best.info,source,label,zipUrl:directBase+'v'+best.info.version+'/'+best.info.zipPath};
      }
      if(source==='direct'){
        const raw=await receive(directLatest,65536,tick,undefined,5500,10000,30000);
        const info=await verify(raw);
        tick(raw.byteLength,raw.byteLength,true);
        return {...info,source,label,zipUrl:directBase+'v'+info.version+'/'+info.zipPath};
      }
      const relRaw=await receive(apiLatest,512*1024,tick,'application/vnd.github+json',5500,10000,30000);
      const rel=JSON.parse(new TextDecoder().decode(relRaw));
      const assets=Array.isArray(rel?.assets)?rel.assets:[];
      const meta=assets.find(a=>a?.name==='update.json'&&typeof a.browser_download_url==='string');
      if(!meta||!allowedUrl.test(meta.browser_download_url))throw Error(access);
      const raw=await receive(meta.browser_download_url,65536,tick,undefined,5500,10000,30000);
      const info=await verify(raw);
      const zipAsset=assets.find(a=>a?.name===info.zipPath&&typeof a.browser_download_url==='string');
      const zipUrl=zipAsset&&allowedUrl.test(zipAsset.browser_download_url)?zipAsset.browser_download_url:directBase+'v'+info.version+'/'+info.zipPath;
      tick(raw.byteLength,raw.byteLength,true);
      return {...info,source,label,zipUrl,size:Number(zipAsset?.size)||0};
    },report);
  }
  async function download(info,report=()=>{}){
    const fallbackUrl=directBase+'v'+info.version+'/'+info.zipPath;
    const pref=info.source==='fastly'?'gcore':info.source;
    const checked=async raw=>{
      const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
      if(info.sha256!==sha)throw Error(invalid);
      return raw;
    };
    return routes(report,pref,async(source,tick)=>{
      if(cdnHosts[source]){
        const url=cdnHosts[source]+'v'+info.version+'/downloads/'+info.zipPath;
        const raw=await receive(url,24*1024*1024,(size,len)=>tick(size,len||info.size||0),undefined,12000,15000,120000);
        tick(raw.byteLength,raw.byteLength,true);
        return checked(raw);
      }
      let url=source==='direct'?fallbackUrl:(info.zipUrl||fallbackUrl);
      if(source==='api'&&!info.zipUrl){
        const relRaw=await receive(apiLatest,512*1024,()=>{},'application/vnd.github+json',5500,10000,30000);
        const rel=JSON.parse(new TextDecoder().decode(relRaw));
        const zipAsset=(Array.isArray(rel?.assets)?rel.assets:[]).find(a=>a?.name===info.zipPath&&typeof a.browser_download_url==='string');
        if(zipAsset&&allowedUrl.test(zipAsset.browser_download_url))url=zipAsset.browser_download_url;
      }
      const raw=await receive(url,24*1024*1024,(size,len)=>tick(size,len||info.size||0),undefined,5500,12000,90000);
      tick(raw.byteLength,raw.byteLength,true);
      return checked(raw);
    });
  }
  function freshest(list,probe,report=()=>{}){
    report({attempt:1,max:1,label:'正在核对更新线路',size:0,total:0});
    return new Promise((resolve,reject)=>{
      let pending=list.length,best,last,closed=false,settle;
      const deadline=setTimeout(finish,18000);
      function finish(){
        if(closed)return;
        closed=true;clearTimeout(deadline);clearTimeout(settle);
        if(!best){reject(last||Error(access));return}
        if(best.source)savePreferredRoute(best.source);
        report({attempt:1,max:1,label:best.label,size:1,total:1,done:true});
        resolve(best);
      }
      for(const source of list)Promise.resolve().then(()=>probe(source)).then(info=>{
        if(closed)return;
        if(!best||compare(info.version,best.version)>0)best=info;
        if(best.newer&&!settle)settle=setTimeout(finish,1800);
      }).catch(err=>{if(err?.message===invalid)last=err}).finally(()=>{if(!--pending)finish()});
    });
  }
  async function iosLatest(minVersion=current){
    const repo='NoraQWQ/MintCatQWQ',file='ios-update.json';
    const choices=['gcore','testingcf','fastly','cdn'].map(h=>'https://'+h+'.jsdelivr.net/gh/'+repo+'@main/downloads/'+file);
    choices.push('https://github.com/'+repo+'/releases/latest/download/'+file);
    if(compare(minVersion,current)>0)choices.unshift(...choices.slice(0,2).map(x=>x.replace('@main/','@v'+minVersion+'/')));
    return freshest(choices,async url=>{
      const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),8500);
      try{
        const res=await fetch(url,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal});
        if(!res.ok||!/^https:\/\/((gcore|testingcf|fastly|cdn)\.jsdelivr\.net|github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//.test(res.url))throw Error(access);
        const chunks=[],reader=res.body.getReader();let length=0;
        for(;;){
          const {value,done}=await reader.read();if(done)break;
          if((length+=value.length)>4096)throw Error(invalid);
          chunks.push(value);
        }
        const {version,size,sha256,signature}=JSON.parse(await new Blob(chunks).text());
        if(typeof version!=='string'||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)||!Number.isSafeInteger(size)||size<1||size>16000000||!/^[a-f0-9]{64}$/.test(sha256))throw Error(invalid);
        const key=await crypto.subtle.importKey('spki',decode(publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
        const data=new TextEncoder().encode('PokeCatchQWQ/v1/'+JSON.stringify(['MintCatQWQ-iOS',version,size,sha256]));
        if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,decode(signature),data))throw Error(invalid);
        if(compare(version,minVersion)<0)throw Error(access);
        return {version,size,sha256,newer:compare(version,current)>0};
      }finally{clearTimeout(timer);ctl.abort()}
    });
  }
  return {current,check,download,verify,compare,iosLatest};
})();

if(typeof document==='undefined'){
  importScripts('install.js');

  const tabs=chrome.tabs;
  const offlineSessions=new Map();
  const sessionStore=chrome.storage?.session;
  async function loadOfflineSessions(){
    if(offlineSessions.size||!sessionStore)return;
    try{
      const saved=(await sessionStore.get('pcpOfflineGuards')).pcpOfflineGuards;
      if(Array.isArray(saved))for(const row of saved){
        if(row&&Number.isInteger(row.windowId)&&Number.isInteger(row.guardId)&&Number.isInteger(row.gameId))offlineSessions.set(row.windowId,row);
      }
    }catch{}
  }
  async function saveOfflineSessions(){
    if(!sessionStore)return;
    try{await sessionStore.set({pcpOfflineGuards:[...offlineSessions.values()]});}catch{}
  }
  async function ensureGuard(popupWindowId,gameWindowId,gameId){
    if(!Number.isInteger(popupWindowId)||!Number.isInteger(gameWindowId)||!Number.isInteger(gameId)||popupWindowId===gameWindowId)return;
    try{
      const siblings=await tabs.query({windowId:gameWindowId});
      if(siblings.length<=1){
        await loadOfflineSessions();
        const guard=await tabs.create({windowId:gameWindowId,url:'chrome://newtab/',active:false,openerTabId:gameId});
        if(guard?.id){
          offlineSessions.set(popupWindowId,{windowId:popupWindowId,guardId:guard.id,gameId});
          await saveOfflineSessions();
        }
      }
    }catch{}
  }
  chrome.windows.onRemoved.addListener(async windowId=>{
    await loadOfflineSessions();
    const session=offlineSessions.get(windowId);
    if(!session)return;
    offlineSessions.delete(windowId);
    await saveOfflineSessions();
    try{
      if(session.guardId!==session.gameId){
        await tabs.get(session.gameId);
        await tabs.remove(session.guardId);
      }
    }catch{}
  });
  chrome.runtime.onInstalled.addListener(async ({reason,previousVersion})=>{
    if(reason!=='update'||!previousVersion||updates.compare(updates.current,previousVersion)<=0)return;
    const url=chrome.runtime.getManifest().content_scripts[0].matches;
    const games=(await tabs.query({url}).catch(()=>[]))
      .filter(t=>Number.isInteger(t.id)&&!t.discarded&&!t.pendingUrl);
    await Promise.allSettled(games.map(t=>tabs.reload(t.id)));
  });
  async function openUpdatePage(tab){
    const url=chrome.runtime.getURL('update.html');
    const win=Number.isInteger(tab?.windowId)&&chrome.windows?.get?await chrome.windows.get(tab.windowId).catch(()=>null):null;
    if(win?.type==='normal'&&Number.isInteger(tab?.id)){
      try{await tabs.create({url,windowId:tab.windowId,openerTabId:tab.id,active:true});return true}catch{}
    }
    if(chrome.windows?.getAll){
      try{
        const normals=await chrome.windows.getAll({windowTypes:['normal']});
        const target=normals.find(w=>w.focused)||normals[0];
        if(Number.isInteger(target?.id)){
          await tabs.create({url,windowId:target.id,active:true});
          await chrome.windows.update(target.id,{focused:true}).catch(()=>{});
          return true;
        }
      }catch{}
    }
    try{await tabs.create({url,active:true});return true}catch{}
    if(chrome.windows?.create){
      try{await chrome.windows.create({url,type:'normal',focused:true});return true}catch{}
    }
    return false;
  }
  let pending,lastCheck=null;
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if(sender.id!==chrome.runtime.id)return;
    if(msg?.type==='pcp-guard-offline'&&typeof sender.url==='string'&&sender.url.startsWith(chrome.runtime.getURL('offline.html'))){
      ensureGuard(msg.popupWindowId,msg.gameWindowId,msg.gameId).then(()=>reply(true),()=>reply(false));
      return true;
    }
    if(sender.frameId!==0)return;
    if(msg?.type==='pcp-open-update'){
      openUpdatePage(sender.tab).then(reply,()=>reply(false));
      return true;
    }
    if(!sender.tab)return;
    if(msg?.type==='pcp-open-offline'&&/^pcp-watch-[a-f0-9-]{36}$/.test(msg.key||'')){
      const game=sender.tab;
      chrome.windows.create({url:chrome.runtime.getURL('offline.html')+'#'+msg.key,type:'popup',width:430,height:680,focused:true})
        .then(async w=>{
          if(!w?.id)return false;
          await ensureGuard(w.id,game.windowId,game.id);
          return true;
        }).then(reply,()=>reply(false));
    }else if(msg?.type==='pcp-check-update'){
      if(lastCheck&&Date.now()-lastCheck.at<60000){reply({version:lastCheck.version,newer:lastCheck.newer});return}
      pending??=updates.check().then(({version,newer})=>{lastCheck={version,newer,at:Date.now()};return {version,newer}},()=>({newer:false})).finally(()=>{pending=null});
      pending.then(reply);
    }else return;
    return true;
  });
}

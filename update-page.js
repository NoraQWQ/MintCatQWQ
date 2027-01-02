'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const progress=s=>{$('progress').textContent=s};
  const desktop=typeof showDirectoryPicker==='function'&&typeof DecompressionStream==='function';
  let dir,info,backup,busy=false,reloading=false;
  $('current').textContent='v'+updates.current;
  let timer,last;
  const fmt=n=>n<1024?Math.round(n)+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
  function report({attempt,max,label,size,total,done}){
    const now=performance.now();
    if(!size||!last){
      clearInterval(timer);
      last={start:now,t:now,bytes:0};
      $('meter').hidden=false;
      $('route').textContent=label+(attempt>1?' · 重试 '+(attempt-1)+'/'+(max-1):'');
      $('rate').textContent='连接中';
      timer=setInterval(()=>{
        const n=performance.now();
        if(n-last.t>1100)$('rate').textContent='0 B/s · 等待 '+Math.floor((n-last.t)/1000)+' 秒';
      },400);
    }
    if(size){
      const elapsed=now-last.t;
      if(elapsed>=250||done||!last.bytes){
        const speed=done?size*1000/Math.max(1,now-last.start):(size-last.bytes)*1000/Math.max(1,elapsed);
        $('rate').textContent=(done?'平均 ':'')+fmt(speed)+'/s';
        last.t=now;last.bytes=size;
      }
    }
    if(done)clearInterval(timer);
    const pct=done?100:Math.min(99,Math.floor(size*100/(total||1)));
    if(total||done)$('bar').value=pct;else $('bar').removeAttribute('value');
    $('amount').textContent=total?pct+'% · '+fmt(size)+' / '+fmt(total):'已接收 '+fmt(size);
  }
  $('manage').onclick=async()=>{
    const url=/Edg(A|iOS)?\//.test(navigator.userAgent)?'edge://extensions/':'chrome://extensions/';
    try{await chrome.tabs.create({url})}catch{progress('请在浏览器地址栏打开 '+url)}
  };
  function controls(){
    for(const btn of document.querySelectorAll('button'))btn.disabled=busy&&btn.id!=="manage";
    $('install').disabled=busy||!dir||!info?.newer;
    $('folder-actions').hidden=!desktop;
    $('manage').hidden=!desktop;
    $('install').textContent=info?.newer?'一键覆盖安装':info?'暂无新版':'等待检查';
    $('choose').textContent=dir?'更换文件夹':'选择插件文件夹';
    $('download').disabled=busy||!info||(!info.newer&&info.version!==updates.current);
    $('download-ios').disabled=busy;
    $('download-ios').textContent=info?.newer?'下载 JS':'下载本版 JS';
    $('restore').hidden=!desktop||!backup;
    if(backup)$('restore').textContent='恢复 v'+backup.old+' 的备份';
    if(!desktop)$('folder').textContent='电脑支持文件夹覆盖更新。当前浏览器不能写入目录，请下载 ZIP 或 iOS 脚本。';
    else if(dir)$('folder').textContent='已选文件夹「'+dir.name+'」。先备份再覆盖，写完立即返回游戏并刷新一次。';
  }
  async function run(fn){
    if(busy)return;
    busy=true;controls();$('meter').hidden=true;progress('');
    try{await fn()}
    catch(err){progress(err.name==='AbortError'?'已取消。':err.message||'操作失败，请稍后再试。')}
    finally{clearInterval(timer);if(!reloading){busy=false;controls()}}
  }
  async function check(){
    info=null;
    $('changes').hidden=true;$('changes').open=false;$('notes').replaceChildren();
    $('result').textContent='正在检查新版本…';
    $('message').textContent='正在检查更新并验证作者签名。';
    try{
      info=await updates.check(report);
      const newer=info.newer,same=info.version===updates.current;
      $('result').textContent=newer?'发现新版 v'+info.version:same?'当前已是最新版本':'当前版本高于已发布版本';
      $('message').textContent=(newer?'作者签名已通过验证，下载后会在本机校验安装包。':same?'作者签名已验证，以下是本版更新。':'已发布版本为 v'+info.version+'，无需降级。');
      if(newer||same)for(const note of info.changelog){
        const line=document.createElement('li');line.textContent=note;$('notes').append(line);
      }
      $('changes').hidden=!$('notes').childElementCount;
      $('changes').querySelector('summary').textContent=(newer?'新版说明':'本版说明')+' · v'+info.version;
      $('meter').hidden=true;
    }catch(err){
      $('result').textContent='暂时无法检查更新';
      $('message').textContent=err.message;$('meter').hidden=true;
    }
  }
  async function fetchZip(){
    progress('正在下载并校验安装包…');
    return updates.download(info,report);
  }
  async function permit(d){
    if(await d.requestPermission({mode:'readwrite'})!=='granted')throw Error('未获文件夹写入权限，已取消安装。');
  }
  function reload(){
    reloading=true;
    try{chrome.runtime.reload()}
    catch{reloading=false;throw Error('文件已写入。请在「管理扩展」中重新加载插件，再刷新页面。')}
  }
  async function returnToGame(){
    // Only select an existing game in this window. The new worker reloads it.
    const tabs=chrome.tabs;
    const tab=await tabs.getCurrent();
    if(!tab?.active)return;
    const url=chrome.runtime.getManifest().content_scripts[0].matches;
    const games=(await tabs.query({windowId:tab.windowId,url}))
      .filter(t=>Number.isInteger(t.id)&&!t.discarded&&!t.pendingUrl);
    const target=games.find(t=>t.id===tab.openerTabId)||
      games.sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0];
    if(target)await tabs.update(target.id,{active:true});
  }
  $('choose').onclick=()=>run(async()=>{
    const d=await showDirectoryPicker({mode:'readwrite'});
    await installer.validate(d);await installer.db('dir',d);dir=d;
  });
  $('install').onclick=()=>run(async()=>{
    await permit(dir);
    if(!confirm('将 '+dir.name+' 中的 薄荷猫QWQ 更新到 v'+info.version+'。升级后游戏页会自动刷新一次，请确认进度已保存。继续吗？'))return;
    const zip=await fetchZip();
    $('meter').hidden=true;
    progress('安装包校验通过，正在解压…');
    const files=await installer.unpack(zip,info.version);
    progress('正在备份旧文件…');
    try{await installer.install(dir,files,info.version,progress)}
    catch(err){backup=await installer.db('backup').catch(()=>backup);throw err}
    progress('安装完成，正在返回游戏…');
    await returnToGame().catch(()=>{});
    reload();
  });
  $('restore').onclick=()=>run(async()=>{
    if(!confirm('恢复「'+backup.dir.name+'」中上次备份的 v'+backup.old+' 文件并重载扩展？'))return;
    await permit(backup.dir);
    await installer.restore(backup);await installer.db('backup',null);backup=null;
    progress('恢复完成。请在扩展重载后刷新游戏页面。');
    setTimeout(reload,1600);
  });
  $('download').onclick=()=>run(async()=>{
    const bytes=await fetchZip();
    const link=document.createElement('a');
    link.download='薄荷猫QWQ-v'+info.version+'.zip';link.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    progress('校验通过，已发起 ZIP 下载。解压后重新加载扩展并刷新游戏页。');
  });
  // The signed ZIP binds the exact length and digest of a separately built
  // public user script. This page only downloads bytes, never executes them.
  async function iosDownload(currentOnly){
    const version=!currentOnly&&info?.newer?info.version:updates.current;
    if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('无效的版本号。');
    let meta;
    if(version===updates.current){
      meta=await (await fetch(chrome.runtime.getURL('ios-release.json'))).json();
    }else{
      const files=await installer.unpack(await fetchZip(),version);
      const rec=files.find(f=>f.name==='ios-release.json');
      if(!rec)throw Error('这个版本缺少 iOS 校验信息。');
      meta=JSON.parse(new TextDecoder().decode(rec.data));
    }
    if(meta.version!==version||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>16000000||!/^[a-f0-9]{64}$/.test(meta.sha256))throw Error('脚本校验信息无效。');
    const name='MintCatQWQ-v'+version+'.user.js';
    progress('正在下载并核对 iOS 脚本 v'+version+'…');
    const releaseUrl='https://github.com/NoraQWQ/MintCatQWQ/releases/download/v'+version+'/'+name;
    const apiUrl='https://api.github.com/repos/NoraQWQ/MintCatQWQ/contents/downloads/'+name+'?ref=v'+version;
    const allowedHosts=new Set(['gcore.jsdelivr.net','testingcf.jsdelivr.net','fastly.jsdelivr.net','cdn.jsdelivr.net','github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','api.github.com']);
    const routes=[
      {label:'国内镜像 1 (Gcore) · iOS',url:'https://gcore.jsdelivr.net/gh/NoraQWQ/MintCatQWQ@v'+version+'/downloads/'+name,opt:{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'follow'},firstMs:12000},
      {label:'国内镜像 2 (CF) · iOS',url:'https://testingcf.jsdelivr.net/gh/NoraQWQ/MintCatQWQ@v'+version+'/downloads/'+name,opt:{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'follow'},firstMs:12000},
      {label:'国内镜像 3 (Fastly) · iOS',url:'https://fastly.jsdelivr.net/gh/NoraQWQ/MintCatQWQ@v'+version+'/downloads/'+name,opt:{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'follow'},firstMs:12000},
      {label:'GitHub Releases · iOS',url:releaseUrl,opt:{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'follow'},firstMs:6000},
      {label:'GitHub API · iOS',url:apiUrl,opt:{headers:{Accept:'application/vnd.github.raw+json'},credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'},firstMs:6000},
      {label:'jsDelivr CDN · iOS',url:'https://cdn.jsdelivr.net/gh/NoraQWQ/MintCatQWQ@v'+version+'/downloads/'+name,opt:{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'follow'},firstMs:8000}
    ];
    let lastErr;
    for(let idx=0;idx<routes.length;idx++){
      const rt=routes[idx];
      const ctl=new AbortController(),stop=()=>ctl.abort();
      let idle=setTimeout(stop,rt.firstMs);
      const timeout=setTimeout(stop,90000);
      try{
        const tick=done=>report({label:rt.label,attempt:idx+1,max:routes.length,size,total:meta.size,done});
        let size=0;
        tick(false);
        const res=await fetch(rt.url,{...rt.opt,signal:ctl.signal});
        if(!res.ok||!res.body)throw Error('HTTP '+res.status);
        const finalUrl=new URL(res.url||rt.url);
        if(finalUrl.protocol!=='https:'||!allowedHosts.has(finalUrl.hostname))throw Error('下载地址不在允许列表。');
        const input=res.body.getReader(),bytes=new Uint8Array(meta.size);
        for(;;){
          const {done,value}=await input.read();
          if(done)break;
          clearTimeout(idle);idle=setTimeout(stop,15000);
          if(size+value.length>meta.size){ctl.abort();throw Error('脚本大小不匹配，下载已停止。')}
          bytes.set(value,size);size+=value.length;tick(false);
        }
        const hash=await crypto.subtle.digest('SHA-256',bytes);
        if(size!==meta.size||Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==meta.sha256)throw Error('脚本校验失败，未保存文件。');
        tick(true);
        const link=document.createElement('a');
        link.download='薄荷猫QWQ-v'+version+'.user.js';
        link.href=URL.createObjectURL(new Blob([bytes],{type:'text/javascript;charset=utf-8'}));
        link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
        progress('脚本校验通过，请在 iOS 用户脚本管理器中导入并启用。');
        return;
      }catch(err){
        lastErr=err;
      }finally{clearTimeout(idle);clearTimeout(timeout)}
    }
    if(lastErr?.name==='AbortError'||lastErr instanceof TypeError)throw Error('iOS 脚本下载中断，请稍后再试。');
    throw Error(lastErr?.message&&!/^HTTP /.test(lastErr.message)?lastErr.message:'无法下载该版本 JS，请稍后重试。');
  }
  $('download-ios').onclick=()=>run(()=>iosDownload(false));
  if($('pkg-js'))$('pkg-js').onclick=()=>run(()=>iosDownload(true));
  $('check').onclick=()=>run(check);
  run(async()=>{

    if(desktop)try{[dir,backup]=await Promise.all([installer.db('dir'),installer.db('backup')])}catch{}
    await check();
  });
})();

(()=>{
  'use strict';
  const icons={
    dex:'<circle cx="24" cy="24" r="19" fill="#fff" stroke="#142036"/><path d="M5 24a19 19 0 0 1 38 0Z" fill="#ff4e55" stroke="#142036"/><path d="M5 24h38" stroke="#142036" stroke-width="5"/><circle cx="24" cy="24" r="7" fill="white" stroke="#142036" stroke-width="4"/><path d="m12 17 4-5" stroke="white"/>',
    dest:'<path d="M21 6c2 12 5 16 16 18-11 2-14 6-16 18C19 30 16 26 5 24 16 22 19 18 21 6Z" fill="currentColor"/><path d="M37 5v10m-5-5h10M38 33v8m-4-4h8"/>',
    bp:'<circle cx="24" cy="24" r="19"/><path d="M18 13v22h8a6 5 0 0 0 0-11h-8 8a5 5 0 0 0 0-11Z"/>'
  };
  const gameIcons={"mega":"nav-mega.png","family":"mint-cat.svg","elite":"versus.png","friends":"heart-mail.png","training":"rare-candy.png","mine":"explorer-kit.png","trade":"link-cable.svg","casino":"coin-case.png"};
  function drawEntry(box,key,iconImg){
    if(key==='taste'){box.append(itemImage('rainbow'));return}
    if(key==='special'){
      const storm=document.createElement('span');storm.className='hub-weather';
      storm.textContent='⛈️';box.append(storm);return;
    }
    if(gameIcons[key]){
      const img=document.createElement('img');img.alt='';img.className='hub-item';
      img.src=chrome.runtime.getURL('icons/'+gameIcons[key]);box.append(img);return;
    }
    box.innerHTML=icon(key);
  }
  const colors=['#ff5d6c','#ffe660','#7bdaff','#79e0a1','#bc9eff','#ffca75','#f4edb0','#89ccff','#ffb465','#fb99bb','#81e9da','#ff697f'];
  const icon=k=>'<svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round">'+icons[k]+'</svg>';
  const itemImage=file=>{const img=document.createElement("img");img.className="hub-rainbow";img.alt="";img.src=chrome.runtime.getURL('icons/'+file+'.png');return img};
  const master='<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="q-master" x2=".5" y2="1"><stop stop-color="#aa76ff"/><stop offset="1" stop-color="#522b9a"/></linearGradient></defs><circle cx="32" cy="32" r="29" fill="#f9fdff" stroke="#14162c" stroke-width="4"/><path d="M4 32a28 28 0 1 1 56 0Z" fill="url(#q-master)"/><path d="M8 36q23 33 49 0a26 26 0 0 1-49 0" fill="#b6c6dc"/><g fill="#f95c9b" stroke="#812867" stroke-width="1.7"><ellipse cx="12" cy="18" rx="5" ry="9" transform="rotate(33 12 18)"/><ellipse cx="52" cy="18" rx="5" ry="9" transform="rotate(-33 52 18)"/></g><path d="M25 23V12l7 8 7-8v11" stroke="white" stroke-width="3.5" fill="none" stroke-linejoin="round"/><path d="M4 32h56" stroke="#17172a" stroke-width="5"/><circle cx="32" cy="33" r="9" fill="#fff" stroke="#19192e" stroke-width="4"/><circle cx="32" cy="33" r="5" stroke="#9aa7c3" fill="#fff"/></svg>';
  function stock(el,bp,value){
    el.querySelectorAll('.pcp-ts-card').forEach((card,i)=>{
      const box=document.createElement('i');box.className='hub-stock';
      box.append(itemImage(i?'taste-'+['spicy','sour','dry','bitter','sweet'][i-1]:'rainbow'));
      card.prepend(box);
    });
    const card=document.createElement('span'),n=document.createElement('b');
    card.className='pcp-ts-card';card.innerHTML='<i class="hub-stock">'+icon('bp')+'</i>BP';
    n.textContent=String(value??0);card.append(n);bp.replaceChildren(card);
  }
  function releaseNotes(panel){
    const update=document.createElement('button');
    update.type='button';update.id='pcp-update';
    update.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>';
    if(!chrome.runtime.ios)panel.querySelector('#pcp-close').before(update);
    function badge(label,lit=false){
      update.title=label;update.setAttribute('aria-label',label);update.classList.toggle('has-update',lit);
    }
    badge('检查更新');
    update.onclick=async e=>{
      if(!e.isTrusted)return;
      try{if(await chrome.runtime.sendMessage({type:'pcp-open-update'}))return}catch{}
      badge('请刷新游戏页后再检查更新');
    };
    let checked=0,available='',announced='',checkingNotice=false;
    const noticeKey='pcp-notified-release';
    async function notify(){
      if(!available||available===announced||checkingNotice||panel.hidden||document.hidden)return;
      checkingNotice=true;
      try{
        try{announced=(await chrome.storage.local.get(noticeKey))[noticeKey]||''}catch{}
        if(!available||available===announced||panel.hidden||document.hidden||!panel.isConnected)return;
        const standalone=!dialog.open;
        notice.querySelector('strong').textContent='发现新版 v'+available;
        notice.hidden=false;
        if(standalone){
          dialog.classList.add('upgrade-only');
          heading.textContent='插件更新';
          news.hidden=true;
          ok.textContent='稍后再说';
          dialog.showModal();
          go.focus({preventScroll:true});
        }
        dialog.scrollTop=0;
        announced=available;
        try{await chrome.storage.local.set({[noticeKey]:announced})}catch{}
      }finally{checkingNotice=false}
    }
    async function check(){
      if(chrome.runtime.ios||panel.hidden||document.hidden||navigator.onLine===false)return;
      if(Date.now()-checked<60000){void notify();return}
      checked=Date.now();
      try{
        const r=await chrome.runtime.sendMessage({type:'pcp-check-update'});
        available=r?.newer&&/^\d+\.\d+\.\d+$/.test(r.version)?r.version:'';
        badge(available?'发现新版 v'+available+'，点击更新':'检查更新',!!available);
        void notify();
      }catch{}
    }
    setInterval(check,30*60*1000);
    window.addEventListener('online',check);
    document.addEventListener('visibilitychange',check);
    const version=chrome.runtime.getManifest().version;
    const key='pcp-release-seen-'+version,link=panel.querySelector('.pcp-ver');
    const dialog=document.createElement('dialog');
    dialog.id='pcp-news';dialog.setAttribute('aria-labelledby','pcp-news-title');
    dialog.innerHTML='<div class="news-top"><h2 id="pcp-news-title" tabindex="-1">更新公告</h2><b></b><button type="button" aria-label="关闭更新公告">×</button></div>'+
      '<div id="pcp-news-history"></div><button type="button" class="news-ok">我知道了</button>';
    dialog.querySelector('b').textContent='v'+version;
    const news=dialog.querySelector('#pcp-news-history');
    panel.append(dialog);
    let seen=false;
    function remember(){
      seen=true;
      try{localStorage.setItem(key,'1')}catch{}
    }
    dialog.querySelectorAll('button').forEach(btn=>btn.onclick=()=>{remember();dialog.close()});
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){remember();dialog.close()}
    });
    dialog.addEventListener('cancel',remember);
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    const heading=dialog.querySelector('h2'),ok=dialog.querySelector('.news-ok');
    const notice=document.createElement('div');
    notice.id='pcp-new-version';notice.hidden=true;notice.setAttribute('role','status');
    notice.innerHTML='<strong></strong><p>作者签名已验证。稍后可点右上角的下载箭头更新。</p><button type="button">前往更新</button>';
    const go=notice.querySelector('button');
    go.onclick=e=>{
      if(!e.isTrusted)return;
      remember();dialog.close();
      void update.onclick(e);
    };
    news.before(notice);
    dialog.addEventListener('close',()=>{
      notice.hidden=true;dialog.classList.remove('upgrade-only');
      heading.textContent='更新公告';news.hidden=false;ok.textContent='我知道了';
    });
    function open(){
      if(!news.firstChild)globalThis.pcpRenderNews(news,itemImage,version);
      const history=news.querySelector('details');
      if(history)history.open=false;
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
      dialog.querySelector('#pcp-news-title')?.focus({preventScroll:true});
      requestAnimationFrame(()=>{dialog.scrollTop=0});
    }
    link.onclick=open;
    return ()=>{
      check();
      if(seen)return;
      try{if(localStorage.getItem(key)==='1'){seen=true;return}}catch{}
      open();
    };
  }
  function mount(panel,readSave,iconImg){
    const tabs=panel.querySelector('.pcp-tabs'),buttons=[...tabs.querySelectorAll('[data-tab]')];
    const head=panel.querySelector('.pcp-head'),state=panel.querySelector('.pcp-state');
    const launch=document.createElement('div');launch.id='hub-launch';tabs.before(launch);
    launch.innerHTML='<div id="hub-id"><div id="hub-profile"><div id="hub-avatar"></div><div><small>TRAINER　/　训练家</small><strong id="hub-name"></strong><span id="hub-code"></span></div></div><div id="hub-record"><b>异色图鉴</b><strong></strong></div></div>';
    launch.append(tabs);
    const home=document.createElement('button');home.id='hub-home';home.textContent='‹ 主页';home.type='button';
    const title=panel.querySelector('.pcp-title b');head.prepend(home);
    const label=new Map();
    buttons.forEach((btn,i)=>{
      const k=btn.dataset.tab,name=btn.textContent;
      label.set(k,name);
      const pic=document.createElement('i'),caption=document.createElement('span');
      pic.setAttribute('aria-hidden','true');caption.textContent=name;
      btn.style.setProperty('--mark',colors[i]);drawEntry(pic,k,iconImg);
      btn.replaceChildren(pic,caption);
    });
    label.set('offline','离线预测');
    const off=document.createElement('button');off.type='button';off.id='off-enter';off.setAttribute('aria-label','刷新游戏并预测离线进度');
    off.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/></svg>离线预测';
    const catchButton=document.createElement('button'),actions=document.createElement('div'),drawer=document.createElement('section');
    actions.id='hub-forecasts';drawer.id='pcp-catch-drawer';drawer.hidden=true;
    catchButton.type='button';catchButton.id='off-catch';catchButton.setAttribute('aria-controls',drawer.id);
    catchButton.setAttribute('aria-expanded','false');catchButton.setAttribute('aria-label','展开捕获 k 值');
    catchButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9.5"/><path d="M3 12h6m6 0h6"/><circle cx="12" cy="12" r="3"/></svg>捕获 k 值';
    actions.append(catchButton,off);
    panel.querySelector('#hub-profile').append(actions);panel.querySelector('#hub-id').after(drawer);panel.querySelector('#hub-avatar').innerHTML=master;
    let current,portraitKey='';
    function portrait(t){
      const avatar=panel.querySelector('#hub-avatar');
      const sprite=t.sprite,frame=t.frame||'base';
      const key=JSON.stringify([t.since,t.id,sprite,frame]);
      if(key===portraitKey)return;
      portraitKey=key;
      const fallback=()=>{
        if(key===portraitKey){avatar.classList.remove('has-face');avatar.innerHTML=master}
      };
      fallback();
      if(![sprite,frame].every(k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(k)))return;
      const img=new Image();
      img.alt='';img.onerror=fallback;
      img.onload=()=>{
        if(key!==portraitKey||!img.naturalWidth)return;
        const face=document.createElement('span'),win=document.createElement('span');
        face.className='tr-face';face.dataset.frame=frame;win.className='tr-win';
        win.append(img);face.append(win);
        const layer=cls=>{const el=document.createElement('i');el.className=cls;face.append(el)};
        avatar.replaceChildren(face);avatar.classList.add('has-face');
        const style=getComputedStyle(face);
        if(!style.getPropertyValue('--fp')){fallback();return}
        if(style.getPropertyValue('--tint'))face.dataset.tint='';
        if(style.getPropertyValue('--spin'))layer('fr-ring');
        layer('fr');
        if(frame!=='base')layer('fr-seen');
      };
      img.src=new URL('/assets/trainers/still/'+sprite+'.png',location.origin).href;
    }
    function profile(s=readSave()){
      portrait(s?.trainer||{});
      if(current===s&&current)return;
      current=s;
      const t=s?.trainer||{};
      const name=panel.querySelector('#hub-name'),code=panel.querySelector('#hub-code');
      const nickname=String(t.name??'').trim()||'训练家';
      const tag=String(t.tag??'').trim().replace(/^[#＃]/,'');
      name.textContent=nickname+(/^[0-9]+$/.test(tag)&&!/[#＃][0-9]+$/.test(nickname)?'#'+tag.padStart(4,'0'):'');
      name.title=name.textContent;
      panel.querySelector('#hub-profile').classList.toggle('hub-long',[...name.textContent].length>8);
      const id=String(t.id??'').trim();
      code.textContent=id?'ID　'+(/^\d{1,5}$/.test(id)?id.padStart(5,'0'):id):'等待读取存档';
      const dex=Object.values(s?.dex||{});
      panel.querySelector('#hub-record strong').textContent=!s?.trainer?'—':dex.filter(x=>x===true||x?.shiny>0||x?.s>0).length+' 种　/　仓库 '+(s?.mons?.length||0)+' 只';
    }
    function route(k){
      home.hidden=!k;launch.hidden=!!k;state.hidden=!k;
      const shinyBar=panel.querySelector('#pcp-shiny-sub');
      if(shinyBar&&!k)shinyBar.hidden=true;
      panel.classList.toggle('hub-at-home',!k);
      title.textContent=k?label.get(k):'薄荷猫QWQ';
      if(!k)profile();
    }
    window.addEventListener('storage',e=>{if(e.key===null||e.key==='gachamon-save-v1')profile()});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)profile()});
    home.onclick=()=>route(null);route(null);
    return {route,profile,updates:releaseNotes(panel)};
  }
  globalThis.PCPHub={mount,stock};
})();

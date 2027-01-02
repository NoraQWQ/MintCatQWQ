(()=>{
  'use strict';
  const icons={
    skills:'<path d="M8 10l9 2 20 22-5 5L10 18Z" fill="#a4edfb"/><path d="m22 36 11-11m-3 11 7 7 5-5-7-7" stroke="#ffd77e" stroke-width="4"/><circle cx="32" cy="14" r="10" fill="#482b41" stroke="#ff899f"/><path d="M25 7l14 14" stroke="#ff899f"/>',
    guide:'<path d="M4 9q10-4 20 3 10-7 20-3v29q-10-4-20 3-10-7-20-3z" fill="#1e505a"/><path d="M24 12v29M10 17l8 2m-8 6 8 2m12-8 8-2m-8 10 8-2"/>',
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
  const colors=['#ff5d6c','#ffe660','#7bdaff','#79e0a1','#bc9eff','#ffca75','#f4edb0','#89ccff','#ffb465','#fb99bb','#81e9da','#ff697f','#9fdcff'];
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
    panel.querySelector('#pcp-close').before(update);
    function badge(label,lit=false){
      update.title=label;update.setAttribute('aria-label',label);update.classList.toggle('has-update',lit);
    }
    badge('检查更新');
    update.onclick=async e=>{
      if(!e.isTrusted)return;
      if(chrome.runtime.ios){chrome.runtime.openUpdate(panel);return}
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
    if(!chrome.runtime.ios)setInterval(check,5*60*1000);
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
  // Help lives above the active panel. Never route away, reset a form or restart a job.
  function mountGuide(panel,head,iconImg){
    const topics=[
      ['dex','图鉴','选地区｜筛选图鉴｜打开卡片','红白球和星标分别表示普通、异色已解锁。外圈发亮代表仓库中还有对应个体。点卡片看种族值和技能，点「找未来闪」转到路闪。'],
      ['dest','路闪','选地区和树果｜重新计算｜点星标','剩余次数是进入章节时的目标范围。先核对天气和昼夜，再看捕捉条件。已解锁但未拥有可以找回曾经登记的异色。'],
      ['eggs','培育屋','选亲本｜选百变怪档位｜查看蛋位','刺刺耳皮丘按皮卡丘亲代试算，闪光目标按闪光亲代。调整上方百变怪倍率后，右侧会标出依靠倍率才命中的蛋位。排队中的蛋也占位置。'],
      ['tower','对战塔','查看序列｜核对层数｜比较奖励','在闪光页切换到对战塔，查看未来的塔蛋。要挑选爬塔队伍，请到精英页选择对战塔，设置目标楼层。'],
      ['special','特殊','选目标｜展开时间｜核对条件','点击宝可梦图标查看可刷取时段。留意地点、游戏时间和天气，同时满足条件再出发。20 万庆典开放期间顶部同步显示各地区按当前异色图鉴顺位预测的庆典异色目标。'],
      ['taste','性格','选正负属性｜选择模式｜看未来命中','实用模式只要求负面命中，精确模式同时看正负属性。绿字表示提升，红字表示降低。先核对库存和当前命中，再决定是否继续喂方块。'],
      ['mega','Mega 石','查目标｜核对形态｜查看进度','普通和异色分开记录。先核对目标对应的形态与获取条件，再查看当前进度。推币机的胡地进化石可以在游戏城定位。'],
      ['elite','精英','选玩法和难度｜试算队伍｜核对技能','稳定偏向胜率，速杀偏向用时。方块首领周末可选「多彩 · 周末」；世界首领阿尔宙斯支持普通、精英与异色战（精英/异色按 1 或 3 个属性模拟）。检查队伍与禁用技能后再组队，开战前请在游戏里确认。'],
      ['friends','好友','查看好友｜核对礼物｜回游戏操作','检查当天的礼物和好友状态。在线数据未返回时先回到游戏好友页同步，不要把暂未读取当成已领完。'],
      ['training','进阶','选培养目标｜比较章节｜核对资源','按目标比较不同章节的轮数和时间，结合金币和糖果掉落选择。每百轮是长期估计，短期掉落会波动。'],
      ['mine','地下通道','查看晶洞｜选择算法｜规划并保存','定价先比较至尊，再看传说。主力在多个趟次都能发挥作用时，会考虑占用它的代价，尽量让更多趟达标。开启「省时折算」后可自定义每省 10 小时抵多少颗传说晶洞（支持 0.5 / 1 / 2 / 3 快捷档或自由填写）。','积分按六项数量分别乘分值，再加总。适合愿意用部分高品质奖励换糖果或其他晶洞的人。填 0 不加分，同分仍会比较品质。','速通按设备时间设置最后出发时刻，属于所选游戏日。优先占满已解锁的空栏，最多四队并行，队伍到点请及时收回。先争取派完，再比较至尊和传说。最后一趟可以稍后收，是候选范围内的估算。','定价、积分、速通都能比较多趟组合。点「换队或主题」查看同主题备选队。直接输入 5–50 趟、0–1000 层，回车或点空白确认，计算中修改留给下次规划。红色成员表示跨趟重复，点「解决冲突」保留锁定项、重配其他趟。可同时锁几队后带锁重排，也可保存当前选择。','多趟配队是假设抽中目标主题的条件方案。下方实际排程仍按已有空栏和未知抽取的概率计算。刷新会换掉全部空栏，目标被占用时先收回。按直掉预算调整次数，多至尊日可额外尝试两次，砸晶洞收入不计。等待命中率按当前候选抽样估计，无法保证抽到或实际掉落。刷新、收队或派遣后请重新规划。','在至尊优先下切换三种算法。定价和积分支持候选验证。快速规划适合先看排程，候选验证继续比较候选组合，最优范围限于已验证候选。今日次数用完可规划明日。保存方案后刷新仍可查，派遣或召回后请重算。'],
      ['family','家族 +1','搜索家族｜看进化分支｜核对持有','按家族查看成员和缺口。不同形态或分支可能需要不同条件，操作前先核对卡片上的实际持有。'],
      ['trade','交换','选范围｜看匹配｜核对额度','普通和异色分开核对。匹配结果受当前库存、额度和挂单变化影响。交换前再核对双方目标。'],
      ['casino','游戏城','选玩法｜设置目标｜手动操作','老虎机点亮允许的倍率，再填预算。每档从自己的下一转开始计数，按建议次数执行。全部余额随存档更新，手动预算最多按当前余额计算。','推币机点台面上的晶石或胡地进化石，也可点下方清单。对准上方标线投币，底部亮色为得奖口。建议根据存档快照和钉板偏移计算，碰撞会改变路线，物品移动后请重新核对。','弹珠台可选择查看次数和道具类型。次序按神秘道具触发次数计算，一颗弹珠不一定触发一次。'],
      ['skills','技能','打开技能｜搜索名字｜核对个体','只列存档中有禁用记录的宝可梦。同名时可按闪光、等级、阶位和个体尾号区分。要恢复技能请在游戏里操作，保存后回到这里刷新。'],
      ['catch','捕获 k 值','展开捕获｜选目标｜核对投球数','从首页打开捕获 k 值，按页面中的计数范围查看先垫几投、目标是哪一投，并核对是否需要金莓。切换目标后重新检查。'],
      ['offline','离线预测','进入活动｜点离线预测｜查看结果','在游戏中先进入要预测的活动，再从首页点离线预测。刷新前确认游戏已保存。预测读的是本机进度，最终捕获和奖励以游戏结算为准。'],
      ['update','插件更新','点下载箭头｜核对版本｜选择安装包','电脑端可备份后覆盖扩展目录。手机扩展下载 ZIP 并解压，iOS 用户脚本下载 JS。打开版本号可查看公告。']
    ];
    const guide=panel.querySelector('#mc-guide-open');
    guide.style.setProperty('--mark','#8df1d6');guide.innerHTML='<i>'+icon('guide')+'</i><span>说明</span>';
    const manual=document.createElement('section');
    manual.id='mc-manual';manual.hidden=true;manual.setAttribute('role','dialog');manual.setAttribute('aria-label','使用说明');manual.setAttribute('aria-modal','true');
    manual.innerHTML='<div class="mc-guide-head"><button type="button">‹ 返回</button><strong>使用说明</strong><button type="button">目录</button></div><div class="mc-guide-scroll" tabindex="0"><nav aria-label="选择模块"></nav><div class="mc-guide-body"></div></div>';
    panel.append(manual);
    const scroll=manual.lastChild,nav=scroll.firstChild,body=scroll.lastChild,back=manual.querySelector('button');
    const index=back.parentElement.lastChild;
    const visual={eggs:17201,tower:249,skills:150,offline:151,catch:493,update:133};
    const articles=new Map();
    for(const [key,name,steps,...texts] of topics){
      const btn=document.createElement('button'),card=document.createElement('article');
      btn.type='button';btn.textContent=name;btn.onclick=()=>jump(key);nav.append(btn);
      const picture=document.createElement('i');
      if(visual[key])picture.innerHTML=iconImg(visual[key],'mc-inline',true);
      else drawEntry(picture,key,iconImg);
      const h=document.createElement('h3');h.append(picture,name);card.append(h);
      const flow=document.createElement('div');flow.className='mc-flow';
      for(const step of steps.split('｜')){const tag=document.createElement('span');tag.textContent=step;flow.append(tag)}
      card.append(flow);
      // Small visual legends use the same bundled icons as the live panels.
      const diagrams={
        dex:[['friend-ball','已登记'],['★','异色'],['◎','光圈表示持有']],
        mine:[['geode-rare','稀有 × 2'],['＝',''],['rare-candy','神奇糖果 × 1']],
        eggs:[['mystery-egg','蛋位'],['→',''],['★','闪光亲代与倍率']],
        casino:[['gem-ice','点选晶石'],['→',''],['↓','对准标线'],['→',''],['▰','亮色出口']],
        taste:[['rainbow','彩虹方块'],['＋','提升'],['−','降低']]
      };
      if(diagrams[key]){
        const diagram=document.createElement('div');diagram.className='mc-example';
        if(key==='mine')diagram.append('积分示例 · 稀有 50 分，神奇糖果 100 分');
        const icons=document.createElement('div');diagram.append(icons);
        for(const [image,label] of diagrams[key]){
          const part=document.createElement('span');
          if(image.length>1)part.append(itemImage(image));
          else{const glyph=document.createElement('b');glyph.textContent=image;if(image==='−')glyph.style.color='#ff919d';part.append(glyph)}
          part.append(label);icons.append(part);
        }
        card.append(diagram);
      }
      for(const text of texts){const p=document.createElement('p');p.textContent=text;card.append(p)}
      body.append(card);articles.set(key,card);
    }
    function jump(key){
      const card=articles.get(key);
      scroll.scrollTop=card?scroll.scrollTop+card.getBoundingClientRect().top-scroll.getBoundingClientRect().top-8:0;
      for(const a of articles.values())a.classList.toggle('mc-current',a===card);
    }
    let opener,locked=[],positions=[];
    function show(key,from,context=''){
      if(!manual.hidden)return;
      opener=from;
      positions=[];
      for(let n=from;n&&n!==panel;n=n.parentElement)if(n.scrollTop||n.scrollLeft)positions.push([n,n.scrollTop,n.scrollLeft]);
      manual.querySelector('.mc-context')?.remove();
      const card=articles.get(key);
      if(context&&card&&!card.textContent.includes(context)){
        const details=document.createElement('p');details.className='mc-context';details.textContent=context;
        card.querySelector('.mc-flow').after(details);
      }
      locked=[...panel.children].filter(el=>el!==manual&&!el.inert);
      for(const el of locked)el.inert=true;
      manual.hidden=false;back.focus({preventScroll:true});jump(key);
    }
    back.onclick=()=>{
      manual.hidden=true;
      for(const el of locked)el.inert=false;
      if(opener?.isConnected)opener.focus({preventScroll:true});
      for(const [el,y,x] of positions)if(el.isConnected){el.scrollTop=y;el.scrollLeft=x}
      positions=[];locked=[];opener=null;
    };
    index.onclick=()=>jump();
    manual.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();back.click()}};
    guide.onclick=()=>show('',guide);
    const shortcut=document.createElement('button');shortcut.id='mc-guide-short';shortcut.type='button';
    shortcut.textContent='?';shortcut.setAttribute('aria-label','本页说明');shortcut.title='本页说明';head.querySelector('.pcp-title').after(shortcut);
    panel.addEventListener('click',e=>{
      const summary=e.target.closest('summary');
      if(e.target!==shortcut&&(!summary||!(/^(说明|捕获率说明|为什么挂出去又退回？)$/.test(summary.textContent.trim())||summary.parentElement.matches('.mint-help'))))return;
      e.preventDefault();e.stopPropagation();
      const pane=e.target.closest('#pcp-catch-drawer,.pcp-body')||panel.querySelector('.pcp-body:not([hidden])');
      const key=pane?.id==='pcp-catch-drawer'?'catch':pane?.id?.slice(4);
      const seen=new Set(),chunks=[];
      const hiddenInside=(el)=>{for(let n=el;n&&n!==pane;n=n.parentElement)if(n.hidden||n.hasAttribute('hidden'))return true;return false};
      if(pane){
        for(const d of pane.querySelectorAll('details')){
          const s=d.firstElementChild;
          if(!s||s.tagName!=='SUMMARY')continue;
          if(!d.matches('.mint-help,[data-fold="slot-help"],.pcp-swap-help')&&!/^(说明|捕获率说明|为什么挂出去又退回？)$/.test(s.textContent.trim()))continue;
          if(hiddenInside(d))continue;
          for(const el of [...d.children]){
            if(el===s)continue;
            const txt=el.textContent.trim();
            if(txt&&!seen.has(txt)){seen.add(txt);chunks.push(txt)}
          }
        }
      }
      show(key,summary||shortcut,chunks.join('\n'));
    },true);
  }
  function mount(panel,readSave,iconImg){
    const tabs=panel.querySelector('.pcp-tabs'),buttons=[...tabs.querySelectorAll('[data-tab]')];
    const head=panel.querySelector('.pcp-head'),state=panel.querySelector('.pcp-state');
    const launch=document.createElement('div');launch.id='hub-launch';tabs.before(launch);
    launch.innerHTML='<div id="hub-id"><div id="hub-profile"><div id="hub-avatar"></div><div><small>TRAINER　/　训练家</small><strong id="hub-name"></strong><span id="hub-code"></span></div></div><div id="hub-record"><b>普通图鉴 <strong>—</strong></b><b>异色图鉴 <strong>—</strong></b></div></div>';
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
      const full=nickname+(/^[0-9]+$/.test(tag)&&!/[#＃][0-9]+$/.test(nickname)?'#'+tag.padStart(4,'0'):'');
      if(name.textContent!==full){name.textContent=full;name.title=full}
      panel.querySelector('#hub-profile').classList.toggle('hub-long',[...name.textContent].length>8);
      const id=String(t.id??'').trim();
      const display=id?'ID　'+(/^\d{1,5}$/.test(id)?id.padStart(5,'0'):id):'等待读取存档';
      if(code.textContent!==display)code.textContent=display;
      const [normal,shiny]=panel.querySelectorAll('#hub-record strong');
      let a=0,b=0;
      for(const entry of Object.values(s?.dex||{})){
        if(entry===true||entry?.caught>0||entry?.n>0)a++;
        if(entry===true||entry?.shiny>0||entry?.s>0)b++;
      }
      for(const [el,value] of [[normal,a],[shiny,b]]){
        const str=s?.trainer?value+' 种':'—';
        if(el.textContent!==str)el.textContent=str;
      }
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
    if(tabs.querySelector('#mc-guide-open'))mountGuide(panel,head,iconImg);
    home.onclick=()=>route(null);route(null);
    return {route,profile,updates:releaseNotes(panel)};
  }
  globalThis.PCPHub={mount,stock};
})();

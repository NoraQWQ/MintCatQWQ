(()=>{
  'use strict';
  // This small reader lives in the separate blank popup, not the running game.
  // It can still see the final origin-local save after the opener has gone away.
  if(location.href==='about:blank'&&document.currentScript?.dataset.watch){
    const script=document.currentScript,key=script.dataset.watch;
    if(!/^pcp-watch-[a-f0-9-]{36}$/.test(key)||!/^https:\/\/pokecatch-online\.(app|netlify\.app|pages\.dev)$/.test(window.origin))return;
    const uri=new URL('offline.html#'+key,script.src);
    const panel=document.createElement('iframe');
    panel.src=uri.href;
    panel.title='离线捕获预测';
    Object.assign(panel.style,{position:'fixed',inset:'0',border:'0',width:'100%',height:'100%'});
    const saveKey='gachamon-save-v1';
    let link;
    function send(id){
      try{link.postMessage({id,raw:localStorage.getItem(saveKey)})}
      catch{link.postMessage({id,unavailable:true})}
    }
    panel.onload=()=>{
      link?.close();
      const bus=new MessageChannel();
      link=bus.port1;
      link.onmessage=({data})=>{
        if(data==='focus'){window.focus();return}
        if(Number.isSafeInteger(data))send(data);
      };
      panel.contentWindow.postMessage({type:'pcp-reader',key},uri.protocol+'//'+uri.host,[bus.port2]);
    };
    window.addEventListener('storage',e=>{
      if(link&&e.storageArea===localStorage&&(e.key===saveKey||e.key===null))send(0);
    });
    document.body.append(panel);
    return;
  }
  const standalone=location.protocol==='chrome-extension:';
  const sites=globalThis.PCPCommon?.ORIGINS||new Set(['https://pokecatch-online.app','https://pokecatch-online.netlify.app','https://pokecatch-online.pages.dev']);
  const EMBEDDED_BUILD=globalThis.PCPLocal?.build||'f69a4c4cb9';
  const bundled=async()=>chrome.runtime.scriptEngine
    ?({src:'',lang:'',build:EMBEDDED_BUILD,live:false})
    :({...await PCPLocal.rules(),build:EMBEDDED_BUILD,live:false});
  let origin=standalone?null:location.origin,ready,known;
  // Keep verified rules in this origin's IndexedDB. A fresh bootstrap is still
  // fetched on every prediction; only a matching build may reuse the bundle.
  const ruleDB='pcp-offline-rules-v1',ruleStore='rules';
  function ruleTxn(mode,work){
    return new Promise(resolve=>{
      let request;
      try{request=indexedDB.open(ruleDB,1)}catch{return resolve(null)}
      request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(ruleStore))db.createObjectStore(ruleStore)};
      request.onerror=()=>resolve(null);
      request.onblocked=()=>resolve(null);
      request.onsuccess=()=>{
        const db=request.result;
        try{
          const tx=db.transaction(ruleStore,mode),store=tx.objectStore(ruleStore);
          work(store,value=>{db.close();resolve(value)},()=>{try{db.close()}catch{}resolve(null)});
        }catch{try{db.close()}catch{}resolve(null)}
      };
    });
  }
  function savedRules(build){
    return ruleTxn('readonly',(store,done,fail)=>{
      const request=store.get(build);
      request.onsuccess=()=>done(typeof request.result?.src==='string'?request.result.src:null);
      request.onerror=fail;
    });
  }
  async function keepRules(build,src){
    const ok=await ruleTxn('readwrite',(store,done,fail)=>{
      store.clear();
      store.put({src,build,savedAt:Date.now()},build);
      store.transaction.oncomplete=()=>done(true);
      store.transaction.onerror=fail;
      store.transaction.onabort=fail;
    });
    return !!ok;
  }
  async function digestHex(data){
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function localRules(build){
    const src=await savedRules(build);
    if(typeof src!=='string'||src.length>10000000||!src.includes('OFFLINE_MAX_MS')||!src.includes('awayDice'))return null;
    return (await digestHex(new TextEncoder().encode(src))).startsWith(build)?src:null;
  }
  function ruleLabel(rules){
    if(rules.cached)return '未能核对版本 · 上次规则 ';
    if(!rules.live)return '未能获取当前版本 · 内置 ';
    return rules.source==='game'?'已核对版本 · 已更新本地规则 ':'已核对版本 · 本地规则 ';
  }
  async function currentRules(site){
    if(!sites.has(site))throw Error('未知站点');
    const get=async (url,limit,ms,cache='no-store')=>{
      const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache,signal:AbortSignal.timeout(ms)});
      if(!r.ok||r.url!==url||+r.headers.get('content-length')>limit)throw Error('版本读取失败');
      const bytes=await r.arrayBuffer();
      if(bytes.byteLength>limit)throw Error('规则过大');
      return bytes;
    };
    const boot=new TextDecoder().decode(await get(site+'/boot.js',300000,4500));
    const m=boot.match(/(?:https:\/\/pokecatch-online\.(?:app|netlify\.app|pages\.dev))?\/bundle\/app\.([a-f0-9]{10})\.js\b/);
    if(!m)throw Error('未识别版本');
    const url=new URL(m[0],site);
    if(!sites.has(url.origin))throw Error('未知规则地址');
    if(known?.build===m[1])return {...known,source:'cache'};
    if(m[1]===EMBEDDED_BUILD)return known={...await bundled(),live:true,source:'cache'};
    const langTask=PCPLocal.language();
    const local=await localRules(m[1]);
    if(local)return known={src:local,lang:await langTask,build:m[1],live:true,source:'cache'};
    // A new build: fetch the version-addressed engine once, verify it, and
    // keep it locally so the next prediction only needs the tiny bootstrap.
    const data=await get(url.href,10000000,13000);
    if(!(await digestHex(data)).startsWith(m[1]))throw Error('文件与版本不符');
    const src=new TextDecoder().decode(data);
    if(!src.includes('OFFLINE_MAX_MS')||!src.includes('awayDice'))throw Error('离线接口已变更');
    const lang=await langTask;
    await keepRules(m[1],src).catch(()=>false);
    return known={src,lang,build:m[1],live:true,source:'game'};
  }
  function preload(){
    const task=currentRules(origin).catch(()=>known?{...known,cached:true}:bundled());
    ready=task;
    return task;
  }
  // Pure-JS CSP-safe boss catch forecast for userscript environments (desktop Tampermonkey & iOS)
  // where page HTTP CSP can forbid blob: workers/iframes and unsafe-eval.
  function bossForecastDirect(rules,save){
    const src=String(rules?.src||'');
    if(!src.includes('bosscatch'))return {fallback:true};
    const seedMatch=/\[(\d+),(\d+),(\d+),(\d+)\];\s*function\s+[\w$]+\([\w$]+\)\{let\s+[\w$]+=1779033703\^/.exec(src);
    if(!seedMatch)return {fallback:true};
    const seed=[+seedMatch[1],+seedMatch[2],+seedMatch[3],+seedMatch[4]];
    const startK=Number(save.bossN??0);
    if(!Number.isSafeInteger(startK)||startK<0||startK>Number.MAX_SAFE_INTEGER-20000){
      return {error:'无法读取首领投球计数，已暂停节点预测。'};
    }
    const prefix=`${save.trainer?.since??''}:${save.trainer?.id??''}|bosscatch|`;
    const s0=1779033703^((seed[0]<<16)|seed[1]);
    const s1=3144134277^((seed[2]<<16)|seed[3]);
    function rollBoss(k,i){
      const text=prefix+k+'|'+i;
      let m=s0,L=s1;
      for(let v=0;v<text.length;v++){
        const ch=text.charCodeAt(v);
        m=Math.imul(m^ch,2654435761);
        L=Math.imul(L^ch,1597334677);
      }
      m=Math.imul(m^(m>>>16),2246822507)^Math.imul(L^(L>>>13),3266489909);
      L=Math.imul(L^(L>>>16),2246822507)^Math.imul(m^(m>>>13),3266489909);
      return (4294967296*(2097151&L)+(m>>>0))/9007199254740992;
    }

    const goldMult=1.5,raidRate=0.01,raidPityMax=150,chromaRate=0.01,worldBossRate=0.01;
    const legRate=3/255,capMax=0.6,roamRate=0.04;
    const legPity={FROM:250,STEP:0.001},megaPity={FROM:250,STEP:0.001};
    const pityGain=(tries,pity)=>(pity?Math.max(0,tries-pity.FROM+1)*pity.STEP:0);
    const roamGroups=[
      {ids:[243,244,245],unlock:'Maître Johto'},
      {ids:[380,381],unlock:'Maître Hoenn'},
      {ids:[481],unlock:'Maître Sinnoh'},
      {ids:[641,642],unlock:'Maître Unys'},
    ];
    const megaBossIds=new Set([71501,71502,73801,73811,73821,73831,73841,77191]);
    const specialNames={
      48701:'骑拉帝纳 (起源形态)',49201:'谢米 (天空形态)',
      64101:'龙卷云 (灵兽形态)',64201:'雷电云 (灵兽形态)',64501:'土地云 (灵兽形态)',
      64601:'暗黑酋雷姆',64602:'焰白酋雷姆',64801:'美洛耶塔 (舞步形态)',
      64901:'盖诺赛克特 (水流卡带)',64902:'盖诺赛克特 (闪电卡带)',64903:'盖诺赛克特 (火焰卡带)',64904:'盖诺赛克特 (冰冻卡带)',
      72001:'解放胡帕',
      71501:'超级超梦X',71502:'超级超梦Y',73801:'超级拉帝亚斯',73811:'超级拉帝欧斯',
      73821:'原始盖欧卡',73831:'原始固拉多',73841:'超级烈空坐',77191:'超级蒂安希',
    };
    const legendZoneIds=new Set([144,145,146,150,151,249,250,251,377,378,379,382,383,384,385,386,480,482,483,484,485,486,487,48701,488,491,492,49201,494,638,639,640,64101,64201,643,644,645,64501,646,64601,64602,647,648,64801,649,64901,64902,64903,64904,716,717,718,719,720,72001,721]);

    const langSrc=String(rules?.lang||'');
    const pokeStart=langSrc.indexOf('pokemon:{');
    const pokeSlice=pokeStart>=0?langSrc.slice(pokeStart,langSrc.indexOf('}},',pokeStart)+2):'';
    function zhName(id,fallback){
      const n=Number(id);
      if(specialNames[n])return specialNames[n];
      const live=globalThis.I18N_DATA?.['zh-Hans']?.pokemon?.[n]?.[0];
      if(live)return live;
      if(pokeSlice&&Number.isInteger(n)&&n>0){
        const m=new RegExp('[,{]'+n+':\\["([^"]+)"').exec(pokeSlice);
        if(m)return m[1];
      }
      return fallback;
    }

    const choices=[];
    const addChoice=(label,rate,canFruit)=>{if(Number.isFinite(rate)&&rate>0)choices.push({label,rate,fruit:canFruit?rate*goldMult:rate})};
    addChoice('阿尔宙斯',worldBossRate,false);
    addChoice('异色神兽',chromaRate,false);
    addChoice('超级团体战（普／异）',chromaRate,false);
    addChoice('每日异色',raidRate,true);
    addChoice('普通神兽',legRate,true);

    const roamIds=roamGroups.flatMap(g=>g.ids);
    const caughtRoamers=new Set(Array.isArray(save.roam?.caught)?save.roam.caught.map(String):[]);
    const roamComplete=roamIds.length>0&&roamIds.every(id=>caughtRoamers.has(String(id)));
    if(!roamComplete)addChoice('游走神兽',roamRate,true);

    const zone=save.adv?.zone;
    const ev=save.adv?.event;
    const raid=ev?.raid?ev:null;
    const foeId=zone?.foe??zone?.id;
    // The game's save migration removes legacy inventory balls. Its
    // minified state variable changes across builds. Raid pity is separate.
    const carried=Number(save.items?.['master-ball']||0);
    const masterBalls=carried>0&&!/\bdelete\s+[\w$]+\.items\[["']master-ball["']\]/.test(src)?carried:0;
    let target=null;
    if(!roamComplete&&save.adv?.battle?.roam){
      const hasMaster=masterBalls>0;
      target={label:'游走神兽',rate:hasMaster?1:roamRate,fruit:!hasMaster,master:hasMaster};
    }else if(raid){
      const pityCount=raid.date==='fete15'?Number(save.fete15?.pity?.[raid.reg]||0):(save.raids?.pity?.[raid.reg]?.date===raid.date?Number(save.raids.pity[raid.reg].n||0):0);
      target={label:'每日异色',rate:raidRate,fruit:true,guaranteed:Math.max(1,raidPityMax-pityCount)};
    }else if(zone&&!zone.riddle&&(!zone.elite||zone.chroma||zone.mcap)){
      if(Number(zone.id)===493){
        target={label:'阿尔宙斯',rate:worldBossRate};
      }else if(zone.mcap||megaBossIds.has(Number(foeId))||megaBossIds.has(Number(zone.id))){
        const isChroma=!!zone.chroma;
        const tries=+(save.elite?.[zone.id]?.[isChroma?'cx':'mc']?.tries||0);
        target={
          label:isChroma?'超级异色':'超级普通',
          rate:Math.min(1,chromaRate+pityGain(tries,megaPity)),
          base:chromaRate,
          tries,
          pity:megaPity,
        };
      }else if(zone.chroma){
        target={label:'异色神兽',rate:chromaRate};
      }else if(legendZoneIds.has(Number(zone.id))){
        const tries=+(save.legTries?.[foeId]||0);
        const base=save.adv.battle?.zone&&save.adv.battle.rate!=null?save.adv.battle.rate/255:legRate;
        target={
          label:'普通神兽',
          rate:Math.min(capMax,base+pityGain(tries,legPity)),
          fruit:true,
          tries,
          base,
          pity:legPity,
        };
      }
    }
    if(target){
      const targetId=save.adv?.battle?.roam?save.adv.battle.enemies?.[0]?.id:(raid?.id||foeId);
      target.name=zhName(targetId,target.label);
    }

    const rows=[],hits={};
    let rareCount=0;
    for(let step=1;step<=20000;step++){
      const k=startK+step;
      let roll=0;
      for(let i=0;i<4;i++)roll=Math.max(roll,rollBoss(k,i));
      const passes=rate=>roll<Math.pow(rate,0.25);
      const free=[],berry=[];
      for(const ch of choices){
        if(passes(ch.rate))free.push(ch.label);
        else if(passes(ch.fruit))berry.push(ch.label);
      }
      const current=target&&(target.guaranteed===1||passes(target.rate)?1:(target.fruit&&passes(target.rate*goldMult)?2:0));
      if(target){
        let rateAtStep=target.pity?Math.min(target.fruit?capMax:1,target.base+pityGain(target.tries+step-1,target.pity)):target.rate;
        if(step===1)rateAtStep=target.rate;
        if(!hits.free&&(step>=target.guaranteed||passes(rateAtStep)))hits.free=step;
        if(!hits.gold&&(step>=target.guaranteed||passes(rateAtStep*(target.fruit?goldMult:1))))hits.gold=step;
        if(!hits.swap&&current)hits.swap={step,berry:current===2};
      }
      const isRare=free.includes('阿尔宙斯');
      if((free.length||berry.length||current)&&(rows.length<32||(isRare&&rareCount<12)||(!rows.some(r=>r.current)&&current))){
        if(isRare)rareCount++;
        rows.push({step,k,free,berry,current,min:Math.pow(roll,4)});
      }
      if(rows.length>=32&&rareCount>=12&&(!target||(hits.free&&hits.swap)))break;
    }

    const badges=Array.isArray(save.adv?.badges)?save.adv.badges:[];
    const roamers=[];
    for(const g of roamGroups){
      if(!badges.includes(g.unlock))continue;
      for(const id of g.ids){
        if(!caughtRoamers.has(String(id))){
          const nm=zhName(id,'');
          if(nm)roamers.push(nm);
        }
      }
    }
    const capBuff=save.buffs?.capture;
    return {
      start:startK,rows,choices,target,hits,gold:goldMult,roamers,roamComplete,
      master:roamComplete?0:masterBalls,
      active:capBuff?.key==='golden-razz-berry'&&capBuff.until>save.lastTick?capBuff.until:0,
    };
  }
  if(!standalone)globalThis.PCPRules=Object.freeze({check:preload,label:ruleLabel});
  const html='<div class="pcp-body pcp-growth" id="pcp-offline" hidden><div class="pg-scroll"><div class="of-card">'+
    '<div class="of-title"><small>本机模拟　/　8 小时</small><b>离线预测</b><span id="of-tick"></span></div>'+
    '<details class="mint-help"><summary>说明</summary><p id="of-help">'+(standalone?'保留小窗，关闭游戏标签后会自动直读最终存档并立即预测；也可先点「立即试算」预览当前进度。':'先在游戏里开始团体战、传说捕捉、糖果工厂或对战塔，再点离线预测。未进入活动时按当前冒险预测。只读取存档，不会自动继续。')+'</p></details>'+
    '<small id="of-build"></small>'+
    '<label class="of-check"><input type="checkbox" id="of-fast" checked>快速模式 · 当前目标捕获或挑战结束即停</label>'+
    '<div class="of-actions"><button id="of-run">立即试算</button>'+'<button id="of-stop" hidden>停止</button></div>'+
    '<div id="of-note" role="status"></div><p id="of-status" role="status"></p><progress id="of-bar" max="100" value="0" hidden></progress>'+
    '<div id="of-out"></div><small>时间为本机时间，显示预计捕获时刻。闪光逃跑或仓库满时不会计作捕获。更改队伍、重进游戏或同步存档后请重算。</small></div></div></div>';
  function mount(readSave){
    const $=id=>document.getElementById('of-'+id);
    const region={kanto:'关都',johto:'城都',hoenn:'丰缘',sinnoh:'神奥',unova:'合众',kalos:'卡洛斯'};
    const fmt=n=>Number(n).toLocaleString('zh-CN'),clock=n=>new Date(n).toLocaleTimeString('zh-CN',{hour12:false});
    const duration=n=>(n>=3600000?Math.floor(n/3600000)+' 小时 ':'')+Math.floor(n%3600000/60000)+' 分 '+Math.floor(n%60000/1000)+' 秒';
    const advice=(at,tick)=>{
      const go=new Date(at+180000);
      return '建议重进 '+(go.toDateString()===new Date(tick).toDateString()?'':'次日 ')+clock(+go)+'（可选，预留 3 分钟）';
    };
    const el=(tag,txt,css)=>{const x=document.createElement(tag);x.textContent=txt;if(css)x.className=css;return x};
    let ticket=0,frame,channel,watch,running=false,stamp=0,owner,attempted=false,lastRun,active;
    const status=t=>$('status').textContent=t;
    function refresh(){
      const s=readSave(),id=s?.trainer?.id+':'+s?.trainer?.since;
      if(owner!==id){stop();owner=id;lastRun=null;$('out').replaceChildren();status('');stamp=0}
      $('tick').textContent=s?.lastTick?'存档时间　'+clock(s.lastTick)+'.'+String(s.lastTick%1000).padStart(3,'0'):'尚未读到存档';
      $('run').disabled=running||!s?.lastTick;
      if(stamp&&stamp!==s?.lastTick&&!standalone)$('note').textContent='当前存档已推进，下方仍为 '+clock(stamp)+' 的试算。';
    }
    function stop(){
      ++ticket;clearInterval(countdown);clearTimeout(watch);channel?.close();frame?.remove();channel=frame=null;
      running=false;active=null;$('fast').disabled=false;$('stop').hidden=$('bar').hidden=true;$('run').disabled=false;
    }

    let countdown;
    function portrait(a){
      const art=el('div','','of-portrait');
      {
        const img=document.createElement('img');img.alt=a.name||a.title||'';img.width=50;img.height=50;
        img.src=a.id?'/assets/pokemon/'+(a.shiny?'shiny/':'')+a.id+'.png':a.kind==='tower'?'/assets/ui/vs-recorder.png':chrome.runtime.getURL('icons/rare-candy.png');
        img.onerror=()=>{if(a.id&&a.shiny&&img.src.includes('/shiny/'))img.src='/assets/pokemon/'+a.id+'.png';else img.replaceWith(el('b',a.kind==='tower'?'🗼':a.kind==='candy'?'🍬':'✦'))};
        art.append(img);
      }
      return art;
    }
    function showTarget(box,r,a){
      const lead=el('div','','of-event of-target');
      const art=portrait(a);
      const h=el('div');h.append(el('small',a.title),el('b',a.id?(a.shiny?'✦ ':'')+a.name:'从第 '+a.from+' 层出发',a.shiny?'of-shiny':''));
      art.append(h);lead.append(art);
      const tower=a.kind==='tower'||a.kind==='candy',at=r.tick+(a.at??r.elapsed);
      const uncertain=r.randomAt!=null&&r.randomAt<=(a.at??r.elapsed);
      const ok=tower?a.ended&&!a.week:a.caught;
      const when=(new Date(at).toDateString()!==new Date(r.tick).toDateString()?'次日 ':'')+clock(at);
      if(tower){
        lead.append(el('b',a.week?'本轮已跨周，需重新开塔':a.floor?
          (a.ended?'预计结束于':'预计到达')+'第 '+a.floor+' 层 · 通过 '+a.floors+' 层':'当前存档未结算该挑战'));
      }else if(a.blocked)lead.append(el('b','当前还在挑战阶段，请先进入捕捉战。'));
      else lead.append(el('b',a.caught?'预计捕获 · '+when:a.expired?'活动已结束，未捕获':'本次离线未预测到捕获'));
      if(ok){
        const time=el('strong');lead.append(time);
        const update=()=>{
          const left=Math.ceil((at-Date.now())/1000);
          time.textContent=left<=0?'已到预计时刻':'剩余 '+[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(i=>String(i).padStart(2,'0')).join(':');
        };
        update();countdown=setInterval(update,1000);
        lead.append(el('span','预计用时 '+duration(a.at)+(tower?' · '+when:' · 投球 '+a.balls+' 次')));
        lead.append(el('small',uncertain?'结果含随机判定，倒计时仅供参考。':'到时可手动点游戏的「继续」，结算以游戏为准。'));
      }else if(!a.blocked)lead.append(el('span','模拟 '+duration(a.at??r.elapsed)+(tower?'':' · 投球 '+a.balls+' 次')));
      box.append(lead);
    }
    function showBoss(box,b,view={}){
      if(!b)return;
      if(b.error){box.append(el('p',b.error,'of-advice'));return}
      const panel=el('section','','of-seq'),t=b.target,h=b.hits;
      const rate=x=>+(x*100).toFixed(4)+'%';
      const fmtBoss=n=>Number(n).toLocaleString('zh-CN');
      const remain=n=>'还剩第 '+n+' 球抓到';
      const goldIcon=()=>{
        const img=document.createElement('img');
        img.className='mc-fruit of-berry-ic';
        img.src='/assets/items/golden-razz-berry.png';
        img.alt='金莓';img.title='金色蔓莓果';
        img.width=18;img.height=18;
        return img;
      };
      const put=(node,...parts)=>{
        for(const p of parts){
          if(p==='@gold')node.append(goldIcon());
          else if(p instanceof Node)node.append(p);
          else if(p)node.append(document.createTextNode(String(p)));
        }
        return node;
      };
      const labelOf=name=>name==='每日异色'?'每日团闪':name;

      panel.append(el('b','首领共用投球序列 · 已投 '+fmtBoss(b.start)+' 次'));
      const tip=el('p','','of-seq-lead');
      const next=b.rows.find(r=>r.free.includes('阿尔宙斯'));
      if(next)put(tip,'阿尔宙斯 · '+remain(next.step)+' · 无需 ', '@gold');
      else tip.textContent='本段未找到阿尔宙斯节点';
      panel.append(tip);
      if(b.roamers?.length)panel.append(el('small','已解锁且未捕获的游走神兽　'+b.roamers.join('、')));
      if(b.master)panel.append(el('p','背包有 '+b.master+' 个大师球。游走神兽会自动消耗一个，还剩第 1 球（k='+(b.start+1)+'）必中；下表按不用大师球列出。','of-fruit'));
      const roam=b.rows.find(r=>r.free.includes('游走神兽')||r.berry.includes('游走神兽'));
      if(roam&&!b.master){
        const plain=b.rows.find(r=>r.free.includes('游走神兽'));
        const line=el('div','','of-seq-line');
        if(roam.berry.includes('游走神兽')){
          put(line,'游走神兽 · '+remain(roam.step)+' · 需 ','@gold','（k='+roam.k+'）');
          if(plain)put(line,'；无果 '+remain(plain.step)+'（k='+plain.k+'）');
        }else put(line,'游走神兽 · '+remain(roam.step)+' · 无需 ','@gold','（k='+roam.k+'）');
        panel.append(line);
      }
      if(t&&h.swap){
        const tLine=el('div','','of-seq-line');
        put(tLine,t.name+' · '+labelOf(t.label)+' · '+remain(h.swap.step)+' · '+(h.swap.berry?'需 ':'无需 '),'@gold');
        panel.append(tLine);
        const tSub=el('small');
        put(tSub,'当前 '+rate(t.guaranteed===1?1:t.rate));
        if(t.fruit&&t.guaranteed!==1)put(tSub,'，','@gold',' '+rate(t.rate*b.gold));
        if(t.guaranteed)put(tSub,' · 距保底 '+t.guaranteed+' 球');
        if(h.free){
          put(tSub,'。连续打此目标，无果'+remain(h.free));
          if(t.fruit)put(tSub,'，全程 ','@gold',' '+remain(h.gold));
          put(tSub,'。');
        }
        panel.append(tSub);
      }
      if(b.active){
        const act=el('small','','of-seq-active');
        put(act,'存档中 ','@gold',' 生效至 '+clock(b.active)+'，请按投球时果效判断。');
        panel.append(act);
      }

      const cats=[
        {key:'阿尔宙斯',label:'阿尔宙斯',defaultOn:true},
        {key:'异色神兽',label:'异色神兽',defaultOn:true},
        {key:'每日异色',label:'每日团闪',defaultOn:false},
        {key:'普通神兽',label:'普通神兽',defaultOn:false},
        {key:'游走神兽',label:'游走神兽',defaultOn:false,done:!!b.roamComplete},
      ];
      if(!(view.selected instanceof Set)){
        view.selected=new Set(cats.filter(c=>c.defaultOn&&!c.done).map(c=>c.key));
      }
      if(typeof view.useBerry!=='boolean')view.useBerry=true;
      let limit=view.limit||4;

      const buttons=el('div','','of-seq-toggles'),list=el('div');
      panel.append(buttons,list);

      const catBtns=cats.map(c=>{
        const btn=el('button',c.label);btn.type='button';
        if(c.done){
          btn.disabled=true;btn.title='已抓齐全部游走神兽';
          view.selected.delete(c.key);
        }else{
          btn.addEventListener('click',()=>{
            if(view.selected.has(c.key))view.selected.delete(c.key);
            else view.selected.add(c.key);
            limit=4;draw();
          });
        }
        buttons.append(btn);
        return {cat:c,btn};
      });
      const berryBtn=el('button','','of-berry-toggle');berryBtn.type='button';
      berryBtn.title='默认吃金莓，点此切换是否包含需金莓的节点';
      put(berryBtn,'@gold',' ×'+b.gold);
      berryBtn.addEventListener('click',()=>{view.useBerry=!view.useBerry;limit=4;draw()});
      buttons.append(berryBtn);

      function draw(){
        view.limit=limit;
        const selected=view.selected,useBerry=view.useBerry;
        for(const {cat,btn} of catBtns)btn.setAttribute('aria-pressed',String(!cat.done&&selected.has(cat.key)));
        berryBtn.setAttribute('aria-pressed',String(useBerry));
        list.replaceChildren();
        if(!selected.size){
          list.append(el('small','请点选上方目标按钮查看可捕获节点。'));
          return;
        }
        const matched=[];
        for(const x of b.rows){
          const freeHits=[],berryHits=[];
          for(const c of cats){
            if(c.done||!selected.has(c.key))continue;
            if(x.free.includes(c.key))freeHits.push(c.label);
            else if(useBerry&&x.berry.includes(c.key))berryHits.push(c.label);
          }
          if(t&&x.current){
            const tCat=cats.find(c=>c.key===t.label);
            if(!tCat||selected.has(tCat.key)){
              const curTag='当前·'+t.name;
              if(x.current===1&&!freeHits.includes(curTag))freeHits.push(curTag);
              else if(x.current===2&&useBerry&&!berryHits.includes(curTag))berryHits.push(curTag);
            }
          }
          if(freeHits.length||berryHits.length)matched.push({x,freeHits,berryHits});
        }
        for(const {x,freeHits,berryHits} of matched.slice(0,limit)){
          const card=el('div','','of-node');
          const left=el('div','','of-node-left');
          left.append(el('b',remain(x.step)),el('small','k='+x.k+'　判定门槛 '+rate(x.min),'of-node-meta'));
          const right=el('div','','of-node-right');
          if(freeHits.length){
            const row=el('div','','of-node-hit');
            const tag=el('span','','of-need-tag');put(tag,'无需 ','@gold');
            row.append(tag,el('strong',freeHits.join('、')));
            right.append(row);
          }
          if(berryHits.length){
            const row=el('div','','of-node-hit of-fruit');
            const tag=el('span','','of-need-tag');put(tag,'需 ','@gold');
            row.append(tag,el('strong',berryHits.join('、')));
            right.append(row);
          }
          card.append(left,right);
          list.append(card);
        }
        if(!matched.length)list.append(el('small','本段没有符合所选条件的节点。'));
        if(matched.length>4){
          const more=el('button',limit>=matched.length?'收起':'再看 '+Math.min(6,matched.length-limit)+' 个节点','of-seq-more');
          more.type='button';more.onclick=()=>{limit=limit>=matched.length?4:limit+6;draw()};list.append(more);
        }
      }
      const details=el('details');details.append(el('summary','捕获率说明'));
      for(const c of b.choices){
        const row=el('div');
        if(c.fruit>c.rate)put(row,labelOf(c.label)+'　'+rate(c.rate)+' → ','@gold',' '+rate(c.fruit));
        else put(row,labelOf(c.label)+'　'+rate(c.rate)+' · ','@gold',' 无效');
        details.append(row);
      }
      details.append(el('p','超级团体战（普／异）与异色神兽同为 1% 门槛（无果）。只计算触发首领捕获判定的投球，失败也推进，打输或满仓跳过不推进。游走神兽与团体战共用投球 k，遇见或逃跑本身不计。大师球必中，也占一球。类别按基础率，当前目标另计已有保底。捕获判定通过仍需先打赢，最终以游戏结算为准。'));
      panel.append(details);draw();box.append(panel);
    }
    function render(r,fast){
      const box=$('out');box.replaceChildren();
      status((r.early?'快速预测完成':'模拟完成')+' · '+clock(r.tick)+' 至 '+clock(r.tick+r.elapsed)+(new Date(r.tick).getDate()!==new Date(r.tick+r.elapsed).getDate()?'（次日）':''));
      const first=fast&&(!r.activity||r.activity.caught)&&r.events.find(x=>x.legendary||x.raid);
      const uncertain=v=>r.randomAt!=null&&v.at>=r.randomAt;
      if(r.randomAt!=null)box.append(el('p','离线约 '+duration(r.randomAt)+' 后遇到额外随机判定。此后的捕获和时间仅为一种可能，实际结算可能不同。','of-advice'));
      if(r.activity)showTarget(box,r,r.activity);
      else if(fast){
        const lead=el('div','','of-event of-target');
        if(first){
          const when=r.tick+first.at, next=new Date(when).getDate()!==new Date(r.tick).getDate();
          const art=portrait(first),caption=el('div');
          caption.append(el('small','首只预计捕获 · '+(first.legendary?'神兽':'团本目标')),
            el('b',(first.shiny?'✦ 异色 ':'普通 ')+first.name+(first.level?' Lv.'+first.level:''),first.shiny?'of-shiny':''));
          art.append(caption);lead.append(art,
            el('strong',(next?'次日 ':'')+clock(when)),el('span','预计离线 '+duration(first.at)),
            el('div',uncertain(first)?'受随机判定影响，无法确定重进时间。':advice(when,r.tick),'of-advice'));
        }else{
          lead.append(el('b','本次未预测到神兽或团本目标被捕获'),el('span','已模拟 '+duration(r.elapsed)+'，共捕获 '+fmt(r.captures)+' 只。'));
        }
        box.append(lead);
      }
      box.append(el('div','模拟 '+fmt(r.steps)+' 步　对战 '+fmt(r.battles)+' 场　捕获 '+fmt(r.captures)+' 只'+(r.money!=null?'　金币 +'+fmt(r.money):''),'of-summary'));
      const legends=r.events.filter(x=>x.legendary||x.raid).length;
      box.append(el('h3','异色 '+r.events.filter(x=>x.shiny).length+'　传说与团本 '+legends));
      if(!fast&&!r.events.length)box.append(el('p','本次模拟未捕获异色、传说、团本或特殊形态。'));
      for(const v of r.events){
        if(v===first||r.activity?.caught&&v.id===r.activity.id&&v.at===r.activity.at)continue;
        const item=el('div','','of-event'),when=r.tick+v.at;
        const desc=el('div');
        desc.append(el('b',(v.shiny?'✦ 异色 ':'')+v.tag+' '+v.name+(v.level?' Lv.'+v.level:''),v.shiny?'of-shiny':''),
          el('span',clock(when)+(new Date(when).getDate()!==new Date(r.tick).getDate()?' 次日':'')+'　离线 '+duration(v.at)));
        if(v.legendary||v.raid){const art=portrait(v);art.append(desc);item.append(art)}else item.append(...desc.childNodes);
        if((v.legendary||v.raid||v.shiny)&&!uncertain(v))item.append(el('div',advice(when,r.tick),'of-advice'));
        box.append(item);
      }
      if(r.fled||r.full)box.append(el('p','异色逃跑 '+r.fled+' 只，仓库已满错过 '+r.full+' 只。'));
      if(!standalone){
        const details=el('details','','of-report');
        details.append(el('summary','查看模拟明细'));
        for(const row of [...box.children])if(!row.matches('.of-target,.of-advice,.of-seq'))details.append(row);
        box.append(details);return;
      }
      box.append(el('h3','传说区域'),el('small','仅展示开始模拟时的精英挑战状态，精英战另算。'));
      for(const z of r.zones)box.append(el('p',(region[z.region]||'')+' · '+z.name+'　已通过 '+z.tier+' 阶　'+(z.can?'可挑战下一阶':'暂无可挑战的下一阶')));
      if(!r.zones.length)box.append(el('p','暂无已通关或可挑战的区域。'));
    }
    async function run(force=false){
      refresh();
      const s=readSave();if(!s?.lastTick){status('未找到有效存档。');return}
      const raw=JSON.stringify(s),fast=$('fast').checked;
      if(!force&&active?.raw===raw&&active.fast===fast)return;
      stop();
      const token=ticket;
      active={raw,fast};$('fast').disabled=true;
      stamp=s.lastTick;running=true;attempted=true;$('note').textContent='';$('out').replaceChildren();
      $('run').disabled=true;$('stop').hidden=$('bar').hidden=false;$('bar').value=0;
      status('正在核对游戏版本…');
      const fail=t=>{if(token!==ticket)return;stop();status(t);const options=$('run').closest('.of-options');if(options)options.open=true};
      watch=setTimeout(()=>fail('模拟超时，可以重新试算或使用快速模式。'),240000);
      try{
        // Always ask the game which build it is running before computing.
        const rules=await preload();if(token!==ticket)return;
        if(!standalone&&!rules.live)throw Error('当前游戏版本未能核对，请联网后重试。');
        $('build').textContent=ruleLabel(rules)+rules.build;
        if(!force&&lastRun?.raw===raw&&lastRun.result.randomAt==null&&lastRun.fast===fast&&lastRun.build===rules.build){
          stop();render(lastRun.result,fast);return;
        }
        status('正在模拟…');
        if(chrome.runtime.scriptEngine){
          const result=await chrome.runtime.scriptEngine.simulate(rules.build,raw,fast,v=>{
            if(token!==ticket)return;
            const pct=Math.floor(v*100);
            if($('bar').value!==pct){$('bar').value=pct;status('正在模拟　'+pct+'%')}
          },()=>token!==ticket);
          if(token!==ticket||!result)return;
          lastRun={raw,fast,result,build:rules.build};stop();render(result,fast);return;
        }
        const iframe=frame=document.createElement('iframe'),ch=new MessageChannel();channel=ch.port1;
        if(chrome.runtime.ios)iframe.setAttribute('sandbox','allow-scripts');
        iframe.hidden=true;iframe.src=chrome.runtime.getURL('engine/offline.html');
        channel.onmessage=e=>{
          if(token!==ticket)return;
          const {pct,error,result}=e.data;
          if(error)return fail(error);
          if(result){lastRun={raw,fast,result,build:rules.build};stop();render(result,fast);return}
          $('bar').value=pct;status('正在模拟　'+pct+'%');
        };
        iframe.onload=()=>{if(token===ticket)iframe.contentWindow.postMessage({type:'pcp-run-offline',rules,raw,fast},'*',[ch.port2])};
        iframe.onerror=()=>fail('未能载入内置离线引擎。');
        document.body.append(iframe);
      }catch(e){fail(e.message)}
    }
    $('run').onclick=()=>run();
    $('stop').onclick=()=>{stop();status('模拟已停止。')};

    if(!standalone){
      const marker='pcp-title-prediction-v1',enter=document.getElementById('off-enter');
      const identity=s=>s?.trainer&&JSON.stringify([s.trainer.since,s.trainer.id]);
      const catchButton=document.getElementById('off-catch'),drawer=document.getElementById('pcp-catch-drawer');
      if(catchButton&&drawer){
        const bar=el('div','','of-seq-buttons'),note=el('small'),result=el('div'),refresh=el('button','刷新 k 值'),close=el('button','收起');
        refresh.type=close.type='button';bar.append(refresh,close);drawer.append(bar,note,result);
        note.setAttribute('role','status');
        let version=0,monitor,release=()=>{},source='',owner='',drawn='',view={};
        function commit(data,rules){
          const next=JSON.stringify(data);
          if(drawn!==next){
            const top=drawer.scrollTop,open=!!result.querySelector('details[open]');
            const fragment=document.createDocumentFragment();
            showBoss(fragment,data,view);
            const details=fragment.querySelector('details');if(details)details.open=open;
            result.replaceChildren(fragment);drawer.scrollTop=top;drawn=next;
          }
          note.textContent='游戏规则 '+rules.build+' · 投球后自动刷新';
        }
        const signature=s=>JSON.stringify([identity(s),s?.bossN,s?.roam?.caught,s?.items?.['master-ball'],s?.adv?.zone,s?.adv?.event?.id,
          s?.adv?.battle?.roam,s?.adv?.battle?.enemies?.[0]?.id,s?.legTries,s?.raids?.pity,s?.buffs?.capture,s?.elite?.[s?.adv?.zone?.id]?.mc?.tries,s?.elite?.[s?.adv?.zone?.id]?.cx?.tries]);
        function hide(){
          ++version;release();clearInterval(monitor);drawn='';result.replaceChildren();drawer.hidden=true;
          catchButton.setAttribute('aria-expanded','false');catchButton.setAttribute('aria-pressed','false');
        }
        async function load(){
          release();const id=++version;
          const fail=err=>{if(id!==version)return;release();note.textContent=err};
          drawer.hidden=false;catchButton.setAttribute('aria-expanded','true');catchButton.setAttribute('aria-pressed','true');
          const s=readSave();source=signature(s);
          if(identity(s)!==owner){owner=identity(s);view={};drawn='';result.replaceChildren()}
          if(!drawn)note.textContent='核对捕获规则…';
          if(!identity(s))return fail('未读到存档，请进入游戏后刷新。');
          try{
            const rules=await preload();
            if(id!==version)return;
            if(!rules.live)return fail('未能核对游戏版本，请联网后刷新 k 值。');
            if(chrome.runtime.scriptEngine?.bossForecast&&rules.build===EMBEDDED_BUILD){
              const res=chrome.runtime.scriptEngine.bossForecast(rules.build,JSON.stringify(s));
              if(source!==signature(readSave()))return void load();
              commit(res,rules);
              return;
            }
            if(chrome.runtime.ios){
              const direct=bossForecastDirect(rules,s);
              if(direct&&!direct.fallback){
                if(source!==signature(readSave()))return void load();
                commit(direct,rules);
                return;
              }
            }
            if(chrome.runtime.ios&&chrome.runtime.catchWorker){
              // Safari can refuse a nested Worker from a sandboxed blob iframe.
              // Use the identical bundled runner, with no access to the game DOM.
              let worker;
              try{worker=chrome.runtime.catchWorker()}catch{}
              if(worker){
                const timer=setTimeout(()=>fail('读取超时，请重新试算。'),30000);
                release=()=>{clearTimeout(timer);worker.terminate();release=()=>{}};
                worker.onerror=()=>fail('无法启动本地计算：电脑端请改用扩展 ZIP 版（脚本版会被站点安全策略拦截），iOS 请检查脚本管理器 Worker 权限。');
                worker.onmessage=({data})=>{
                  if(id!==version)return;
                  if(data.error)return fail(data.error);
                  release();
                  if(source!==signature(readSave()))return void load();
                  commit(data.result,rules);
                };
                worker.postMessage({rules,raw:JSON.stringify(s),catchOnly:true});return;
              }
            }
            const iframe=document.createElement('iframe'),ch=new MessageChannel(),timer=setTimeout(()=>fail(chrome.runtime.ios?'读取超时：电脑端请改用扩展 ZIP 版（脚本版在电脑端会被站点 CSP 拦截）。':'读取超时，请重新试算。'),30000);
            release=()=>{clearTimeout(timer);ch.port1.close();iframe.remove();release=()=>{}};
            if(chrome.runtime.ios)iframe.setAttribute('sandbox','allow-scripts');
            iframe.hidden=true;iframe.src=chrome.runtime.getURL('engine/offline.html');
            ch.port1.onmessage=({data})=>{
              if(id!==version)return;
              if(data.error)return fail(data.error);
              release();
              if(source!==signature(readSave()))return void load();
              commit(data.result,rules);
            };
            iframe.onload=()=>{if(id===version)iframe.contentWindow.postMessage({type:'pcp-run-offline',rules,raw:JSON.stringify(s),catchOnly:true},'*',[ch.port2])};
            iframe.onerror=()=>fail(chrome.runtime.ios?'未能加载脚本沙箱：电脑端请改用扩展 ZIP 版。':'未能加载捕获规则。');document.body.append(iframe);
          }catch(e){fail(chrome.runtime.ios&&/fetch/i.test(String(e?.message||''))?'本地规则读取被站点安全策略拦截：电脑端请安装扩展 ZIP 版，不要使用 iOS 脚本版。':e.message)}
        }
        refresh.onclick=load;close.onclick=hide;
        // Touch taps must survive game-level click suppression. Ignore the
        // synthesized click following a handled tap, but keep keyboard access.
        let tap=null,lastTap=-Infinity;
        const touchRoot=catchButton.closest('#pcp-panel');
        const touchStart=e=>{
          const b=e.target.closest?.('#pcp-catch-drawer button,#off-catch'),t=e.touches[0];
          tap=b&&e.touches.length===1?[b,t.clientX,t.clientY]:null;
        };
        touchRoot.addEventListener('touchstart',touchStart,{passive:true,capture:true});
        touchRoot.addEventListener('touchcancel',()=>tap=null,{passive:true});
        touchRoot.addEventListener('touchend',e=>{
          const prev=tap;tap=null;
          if(!prev||e.touches.length||!prev[0].isConnected)return;
          const t=e.changedTouches[0];
          if(!t||Math.hypot(t.clientX-prev[1],t.clientY-prev[2])>9)return;
          if(e.cancelable)e.preventDefault();lastTap=performance.now();prev[0].click();
        },{passive:false,capture:true});
        touchRoot.addEventListener('click',e=>{
          if(e.isTrusted&&e.detail&&performance.now()-lastTap<400&&e.target.closest?.('#pcp-catch-drawer button,#off-catch')){
            e.preventDefault();e.stopImmediatePropagation();
          }
        },true);
        catchButton.onclick=()=>{
          if(!drawer.hidden)return hide();
          void load();
          clearInterval(monitor);
          monitor=setInterval(()=>{
            if(!drawer.isConnected)return hide();
            if(!drawer.getClientRects().length)return;
            if(source!==signature(readSave()))void load();
          },1600);
        };
      }
      enter.title='刷新游戏，在登录名下方预测当前活动';
      enter.onclick=e=>{
        if(!e.isTrusted)return;
        const s=readSave();
        if(!identity(s)||!s.lastTick){enter.textContent='未读取到存档';return}
        try{
          sessionStorage.setItem(marker,JSON.stringify({at:Date.now(),owner:identity(s)}));
          enter.disabled=true;location.reload();
        }catch{enter.textContent='请允许标签页存储'}
      };
      let request=null;
      try{request=JSON.parse(sessionStorage.getItem(marker));sessionStorage.removeItem(marker)}catch{}
      if(request&&request.at>Date.now()-300000&&request.at<=Date.now()+1000){
        const card=document.getElementById('pcp-offline');
        const dock=el('section','','of-title-dock');dock.id='pcp-title-prediction';
        const main=document.getElementById('pcp-panel');
        const close=el('button','×','of-dismiss');close.type='button';close.setAttribute('aria-label','关闭预测');
        const cat=el('img');cat.src=chrome.runtime.getURL('icons/mint-cat.svg');cat.alt='薄荷猫';cat.width=50;cat.height=50;
        card.querySelector('.of-title').prepend(cat);card.append(close);card.classList.add('of-inline');
        const body=card.querySelector('.of-card'),options=el('details','','of-options');
        options.append(el('summary','试算设置与说明'),card.querySelector('.of-check'),card.querySelector('.of-actions'),$('build'),card.querySelector('.mint-help'),body.lastElementChild);
        body.append(options);
        let visible=false,ended=false,timeout,settle,check,source;
        function leave(){
          if(ended)return;
          ended=true;clearTimeout(timeout);clearTimeout(settle);clearInterval(check);
          observer.disconnect();window.removeEventListener('storage',sync);
          card.hidden=true;main.append(card);dock.remove();
          stop();clearInterval(countdown);lastRun=null;
        }
        function sync(){
          if(ended||!visible||!dock.isConnected)return;
          const s=readSave();
          if(!s?.lastTick||identity(s)!==request.owner){
            stop();$('out').replaceChildren();$('run').disabled=true;
            status('未读取到原训练家的存档，已暂停。');source=null;return;
          }
          if(source===s)return;
          if(source&&s.lastTick===source.lastTick&&JSON.stringify(s)===JSON.stringify(source))return;
          source=s;
          void run(true);
        }
        function locate(){
          const account=document.querySelector('.title-fx .ti-account,.ti-menu .ti-account,.ti-account');
          if(account){
            if(account.nextElementSibling!==dock)account.after(dock);
            if(!visible){
              visible=true;clearTimeout(timeout);dock.append(card);card.hidden=false;$('fast').checked=true;
              status('正在读取刷新后的存档…');
              settle=setTimeout(sync,420);window.addEventListener('storage',sync);
              check=setInterval(sync,2000);
            }
          }else if(visible&&!dock.isConnected)leave();
        }
        const observer=new MutationObserver(locate);
        observer.observe(document.body,{childList:true,subtree:true});
        close.onclick=leave;window.addEventListener('pagehide',leave,{once:true});
        timeout=setTimeout(()=>{if(!visible){leave();enter.textContent='未找到标题页'}},45000);
        locate();
      }
    }
    refresh();
    return {refresh,run,stop,attempted:()=>attempted};
  }
  if(standalone){
    document.getElementById('of-root').innerHTML=html;document.getElementById('pcp-offline').hidden=false;
    let save,attached=false,reader,readerSite,serial=0,waiting,settle,recheck,activeKey,watchLate=false,previous;
    const ui=mount(()=>save);
    const note=document.getElementById('of-note');
    note.textContent='等待游戏页面连接…';
    function clearTimers(){clearTimeout(waiting);clearTimeout(settle);clearTimeout(recheck)}
    function finish(raw,unavailable=false){
      clearTimeout(waiting);
      watchLate=true;
      if(!unavailable){
        let fresh;
        try{fresh=JSON.parse(raw)}catch{}
        if(!fresh?.lastTick||!fresh.trainer||save?.trainer&&(String(fresh.trainer.id)!==String(save.trainer.id)||fresh.trainer.since!==save.trainer.since)){
          watchLate=false;ui.stop();save=null;ui.refresh();
          note.textContent='最终存档为空或账号已切换，请重新打开游戏。';
          return;
        }
        if(raw===previous)return;
        previous=raw;save=fresh;
      }
      if(!save?.lastTick){note.textContent='未收到存档，请重开游戏再试。';return}
      ui.run(true);
      note.textContent=unavailable
        ?'未能直接读取最终存档（已回退独立窗口），结果可能与关窗时刻有误差；请允许本站弹窗后重开小窗。'
        :'已直读关窗后的最终本地存档。可保留此窗等待下次连接。';
    }
    function requestFinalSave(){
      if(!reader&&window.parent===window)return finish(null,true);
      const token=++serial;
      note.textContent='正在读取关窗后的最终存档…';
      // Give the closing game tab's beforeunload/visibilitychange save a brief
      // moment to flush to localStorage, then verify once more in case a late
      // write landed without triggering a storage event.
      settle=setTimeout(()=>{
        if(attached||serial!==token)return;
        if(!reader)return finish(null,true);
        reader.postMessage(token);
        waiting=setTimeout(()=>{if(!attached&&serial===token)finish(null,true)},1200);
        recheck=setTimeout(()=>{if(!attached&&serial===token&&reader)reader.postMessage(0)},450);
      },180);
    }
    window.addEventListener('message',e=>{
      if(e.source!==parent||!sites.has(e.origin)||e.data?.type!=='pcp-reader'||e.data.key!==location.hash.slice(1)||!e.ports[0]||origin&&origin!==e.origin)return;
      reader?.close();reader=e.ports[0];readerSite=e.origin;
      reader.onmessage=({data})=>{
        if(attached||readerSite!==origin||!activeKey)return;
        if(data.id===serial||data.id===0&&watchLate&&performance.now()-activeKey<5000)finish(data.raw,data.unavailable);
      };
      if(activeKey&&!attached)reader.postMessage(serial);
    });
    chrome.runtime.onConnect.addListener(p=>{
      if(attached||p.name!==location.hash.slice(1)||!p.name.startsWith('pcp-watch-')||p.sender?.id!==chrome.runtime.id)return;
      const peer=p.sender.origin;
      if(peer&&!sites.has(peer)||peer&&(origin&&origin!==peer||readerSite&&readerSite!==peer))return;
      const firstLink=!origin;
      if(peer)origin=peer;
      attached=true;let first=true;
      clearTimers();++serial;previous=null;watchLate=false;activeKey=0;
      const gameTab=p.sender?.tab;
      if(gameTab&&Number.isInteger(gameTab.id)&&Number.isInteger(gameTab.windowId)&&chrome.windows?.getCurrent){
        chrome.windows.getCurrent(w=>{
          void chrome.runtime.lastError;
          if(w?.id&&w.id!==gameTab.windowId){
            chrome.runtime.sendMessage({type:'pcp-guard-offline',popupWindowId:w.id,gameWindowId:gameTab.windowId,gameId:gameTab.id},()=>{void chrome.runtime.lastError});
          }
        });
      }
      const boot=preload();
      document.getElementById('of-build').textContent='正在预载当前游戏规则…';
      boot.then(r=>{
        if(ready===boot)document.getElementById('of-build').textContent=ruleLabel(r)+r.build;
      }).catch(()=>{});
      ui.stop();save=null;ui.refresh();
      note.textContent='已连接游戏，等待最新存档…';
      p.onMessage.addListener(m=>{
        if(m.focus){if(reader)reader.postMessage('focus');window.focus();return}
        if(first&&firstLink)document.getElementById('of-fast').checked=m.fast!==false;
        first=false;
        save=m.raw?JSON.parse(m.raw):null;ui.refresh();
        note.textContent=save?.lastTick?'已收到存档，关闭游戏标签后将直读最终存档并自动预测（也可先点「立即试算」）。':'等待游戏保存进度…';
      });
      p.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        attached=false;activeKey=performance.now();
        clearTimers();
        requestFinalSave();
      });
      p.postMessage({ready:true});
    });
  }else globalThis.PCPOfflineUI={html,mount};
})();

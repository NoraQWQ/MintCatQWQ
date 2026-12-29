/* Slot planning adapted from the supplied PokeCatch 传说精英 v1.38.4. */
(() => {
  'use strict';
  function hash(text) {
    let a = 1779033703 ^ (24348 << 16 | 41597);
    let b = 3144134277 ^ (15337 << 16 | 49222);
    for (let i=0; i<text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c,2654435761);
      b = Math.imul(b ^ c,1597334677);
    }
    a = Math.imul(a ^ a >>> 16,2246822507) ^ Math.imul(b ^ b >>> 13,3266489909);
    b = Math.imul(b ^ b >>> 16,2246822507) ^ Math.imul(a ^ a >>> 13,3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
  }
  function roll(save,key,k,channel) {
    return hash([String(save.trainer?.since ?? '')+':'+String(save.trainer?.id ?? ''),key,k,channel].join('|'));
  }
  function found(s,key,shiny){const pair=s.mega?.[shiny?'s':'g']?.[key];return (+pair?.[0]||0)+(+pair?.[1]||0)}
  const hasTrainer=save=>save?.trainer?.id!=null&&save.trainer.since!=null;
  const MULTS = [1, 5, 10, 50, 100, 250];
  const LINE_TIER = 3; // 游戏固定押注全部 5 条线
  const BASE_BET = 2500;
  const REELS = [
    'seven berry psy koki pika bar magneti berry psy koki seven pika magneti berry koki psy bar pika magneti berry',
    'bar psy seven koki berry magneti pika koki psy bar berry magneti seven pika koki psy berry magneti pika koki',
    'koki seven psy berry magneti pika bar koki psy berry magneti psy pika koki bar berry magneti psy pika koki',
  ].map((s) => s.split(' '));
  const REEL_LEN = REELS[0].length; // 20

  const SYMBOLS = {
    seven:   { key: 'seven',   name: '7',      short: '7',   pay3: 220, pay2: 0 },
    bar:     { key: 'bar',     name: 'BAR',    short: 'BAR', pay3: 66,  pay2: 0 },
    pika:    { key: 'pika',    name: '皮卡丘', short: '皮',  pay3: 15,  pay2: 0 },
    magneti: { key: 'magneti', name: '小磁怪', short: '磁',  pay3: 12,  pay2: 0 },
    psy:     { key: 'psy',     name: '可达鸭', short: '鸭',  pay3: 10,  pay2: 0 },
    koki:    { key: 'koki',    name: '大舌贝', short: '贝',  pay3: 8,   pay2: 1 },
    berry:   { key: 'berry',   name: '蔓莓果', short: '莓',  pay3: 6,   pay2: 2 },
  };

  const LINES = [
    { id: 1, name: '中横', rows: [1, 1, 1] },
    { id: 2, name: '上横', rows: [0, 0, 0] },
    { id: 3, name: '下横', rows: [2, 2, 2] },
    { id: 4, name: '主斜', rows: [0, 1, 2] },
    { id: 5, name: '副斜', rows: [2, 1, 0] },
  ];

  const mod = (a, b) => ((a % b) + b) % b;

  function evalStops(stops) {
    const grid = stops.map((s, col) => [0, 1, 2].map((r) => REELS[col][mod(s + r, REEL_LEN)]));
    const wins = [];
    let near = null;
    for (const line of LINES) {
      const s0 = grid[0][line.rows[0]];
      const s1 = grid[1][line.rows[1]];
      const s2 = grid[2][line.rows[2]];
      if (s0 === s1 && s1 === s2) {
        wins.push({ line, sym: s0, n: 3, pay: SYMBOLS[s0].pay3 });
      } else if (s0 === 'berry' && s1 === 'berry') {
        wins.push({ line, sym: 'berry', n: 2, pay: SYMBOLS.berry.pay2 });
      } else if (s0 === 'koki' && s1 === 'koki') {
        wins.push({ line, sym: 'koki', n: 2, pay: SYMBOLS.koki.pay2 });
      }
      if (!near && s0 === s1 && (s0 === 'seven' || s0 === 'bar')) near = s0;
    }
    const basePay = wins.reduce((sum, w) => sum + w.pay, 0);
    let tier = 'miss';
    if (basePay >= SYMBOLS.seven.pay3) tier = 'jackpot';
    else if (basePay >= SYMBOLS.bar.pay3) tier = 'big';
    else if (basePay >= 15) tier = 'good';
    else if (basePay > 0) tier = 'small';
    else if (near) tier = 'near';
    return { stops, grid, wins, basePay, near, tier };
  }

  function seqOf(s, mult) {
    const sq = (s && s.casino && s.casino.n && s.casino.n.sq) || {};
    const v = Math.floor(+(sq[mult + 'x' + LINE_TIER] || 0));
    return Number.isFinite(v) && v >= 0 ? v : 0;
  }

  function predictSpin(s, mult, seq) {
    const id = mult + 'x' + LINE_TIER + ':' + seq;
    const stops = [0, 1, 2].map((col) => Math.min(REEL_LEN - 1, Math.floor(roll(s, 'slot', id, col) * REEL_LEN)));
    const ev = evalStops(stops);
    return Object.assign({ seq, mult, pay: ev.basePay * mult }, ev);
  }


  // Each multiplier has a separate counter. Any legal play is a choice of
  // six prefixes. For the same payoff the shortest prefix always dominates.
  async function planSlots(save,budget,cancelled=()=>false){
    const units=Math.floor(budget/BASE_BET),backs=[],wins=[];
    const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
    let dp=new Float64Array(units+1),deadline=performance.now()+9;
    for(const m of MULTS){
      const limit=Math.floor(units/m),prefix=new Float64Array(limit+1),seq=seqOf(save,m);
      const best=dp.slice(),at=new Uint32Array(units+1);
      for(let k=1;k<=limit;k++){
        if(!(k%64)&&performance.now()>=deadline){await pause();if(cancelled())return;deadline=performance.now()+9}
        const gain=predictSpin(save,m,seq+k-1).pay;
        prefix[k]=gain+prefix[k-1];
        if(m===1){
          best[k]=prefix[k];at[k]=gain?k:at[k-1];
        }else if(gain){
          const cost=k*m,p=prefix[k];
          for(let b=cost;b<=units;b++){
            const total=dp[b-cost]+p;
            if(total>best[b]){best[b]=total;at[b]=k}
          }
        }
      }
      dp=best;backs.push(at);wins.push(prefix);
    }
    let b=units;
    while(b&&dp[b-1]===dp[b])b--;
    const cost=b*BASE_BET,steps=[];
    for(let i=MULTS.length-1;i>=0;i--){
      const m=MULTS[i],count=backs[i][b];
      if(count)steps.push({m,count,pay:wins[i][count],cost:count*m*BASE_BET});
      b-=m*count;
    }
    return {cost,pay:dp[units],steps};
  }

  const nonnegative=value=>Math.max(0,Math.floor(Number(value)||0));
  const PUSHER_GOAL=3300;
  const PUSHER_GAUGE=50;

  function pusherStatus(save){
    const goal=PUSHER_GOAL;
    const push=save.casino?.push;
    const ownedNormal=!!found(save,'alakazite',false);
    const ownedShiny=!!found(save,'alakazite',true);
    const completed=ownedNormal&&ownedShiny;
    const onBoard=[...(push?.tb?.a||[]),...(push?.tb?.c||[])].some(piece=>String(piece?.[2]||'').startsWith('it:mega:')||piece?.[2]==='it:mega');
    const count=completed||onBoard?goal:Math.min(goal-1,nonnegative(push?.mc));
    const gauge=Math.min(PUSHER_GAUGE-1,nonnegative(push?.tb?.gg));
    const left=goal-count;
    const throws=left?left+Math.floor((gauge+left-1)/(PUSHER_GAUGE-1)):0;
    return {goal,count,left,throws,onBoard,ownedNormal,ownedShiny,completed};
  }

  const PACHI_POOL = [
    { tier: 0, items: [['exp-candy-s', 19], ['berry-oran', 17], ['berry-pecha', 9], ['cheri-berry', 8.5]] },
    { tier: 1, items: [['exp-candy-m', 10], ['pinap-berry', 5], ['lansat-berry', 5], ['berry-sitrus', 5]] },
    { tier: 2, items: [['stone', 4], ['golden-razz-berry', 3], ['nanab-berry', 3], ['enigma-berry', 3], ['rowap-berry', 3]] },
    { tier: 3, items: [['rare-candy', 1], ['exp-candy-xl', 0.5], ['starf-berry', 1.5], ['belue-berry', 2.5]] },
  ];

  const ITEM_META = {
    'rare-candy':        { name: '神奇糖果',    desc: '等级 +1',         tier: 3 },
    'exp-candy-xl':      { name: '经验糖果 XL', desc: '+250,000 经验',   tier: 3 },
    'starf-berry':       { name: '星桃果',      desc: '异色概率 ×2',     tier: 3 },
    'belue-berry':       { name: '靛蓝色果',    desc: '蛋闪概率 ×2',     tier: 3 },
    'golden-razz-berry': { name: '金色蔓莓果',  desc: '捕获率 ×1.5',     tier: 2 },
    'nanab-berry':       { name: '蕉香果',      desc: '稀有遇敌 ×2',     tier: 2 },
    'enigma-berry':      { name: '谜芝果',      desc: '未登录图鉴 ×3',   tier: 2 },
    'rowap-berry':       { name: '嘉珍果',      desc: '游走传说 ×2',     tier: 2 },
    'exp-candy-m':       { name: '经验糖果 M',  desc: '+15,000 经验',    tier: 1 },
    'pinap-berry':       { name: '凰梨果',      desc: '经验 ×1.25',      tier: 1 },
    'lansat-berry':      { name: '兰萨果',      desc: '金钱 ×1.25',      tier: 1 },
    'berry-sitrus':      { name: '文柚果',      desc: '培育屋加速 +30m', tier: 1 },
    'exp-candy-s':       { name: '经验糖果 S',  desc: '+1,000 经验',     tier: 0 },
    'berry-oran':        { name: '橙橙果',      desc: '培育屋加速 +5m',  tier: 0 },
    'berry-pecha':       { name: '桃桃果',      desc: '培育屋加速 +15m', tier: 0 },
    'cheri-berry':        { name: '樱子果',      desc: '树果',    tier: 0 },
    'fire-stone':        { name: '火之石',      desc: '进化石',          tier: 2, isStone: true },
    'water-stone':       { name: '水之石',      desc: '进化石',          tier: 2, isStone: true },
    'thunder-stone':     { name: '雷之石',      desc: '进化石',          tier: 2, isStone: true },
    'leaf-stone':        { name: '叶之石',      desc: '进化石',          tier: 2, isStone: true },
    'moon-stone':        { name: '月之石',      desc: '进化石',          tier: 2, isStone: true },
    'sun-stone':         { name: '日之石',      desc: '进化石',          tier: 2, isStone: true },
    'shiny-stone':       { name: '光之石',      desc: '进化石',          tier: 2, isStone: true },
    'dusk-stone':        { name: '暗之石',      desc: '进化石',          tier: 2, isStone: true },
    'dawn-stone':        { name: '觉醒之石',    desc: '进化石',          tier: 2, isStone: true },
    'ice-stone':         { name: '冰之石',      desc: '进化石',          tier: 2, isStone: true },
  };

  function pickMysteryBase(roll) {
    let v = roll * 100;
    for (const grp of PACHI_POOL) {
      for (const [id, w] of grp.items) {
        if ((v -= w) < 0) return id;
      }
    }
    return 'exp-candy-s';
  }


  // Reconstruct legacy saves which predate casino.got using paid amounts at region unlocks.
  const milestones=[[137,25000,'多边兽','关都'],[233,50000,'多边兽Ⅱ','关都'],[474,100000,'多边兽Ｚ','神奥'],[556,150000,'沙铃仙人掌','合众'],[707,200000,'钥圈儿','卡洛斯']];
  function pachiStage(s){
    const cas=s.casino||{},u=s.adv?.unlocked||0,paid=nonnegative(cas.n?.paid);
    const size=cas.kFrom!=null||u>=84?5:cas.mFrom!=null||u>=66?4:cas.zFrom!=null||u>=48?3:2;
    const got=new Set(Array.isArray(cas.got)?cas.got:[]);
    if(!Array.isArray(cas.got)){
      const bounds=[0,cas.zFrom??Infinity,cas.mFrom??Infinity,cas.kFrom??Infinity,Infinity];
      let at=0,balance=0;
      for(let i=0;i<4;i++){
        const delta=Math.min(paid,bounds[i+1])-bounds[i];if(!(delta>0))continue;
        const cycle=milestones.slice(0,i+2).reduce((v,t)=>v+t[1],0);
        balance+=delta;
        if(balance>=cycle){for(let j=0;j<i+2;j++)got.add(j);balance%=cycle}
        while(balance>=milestones[at][1]){balance-=milestones[at][1];got.add(at);at=(at+1)%(i+2)}
      }
    }
    const open=milestones.map((_,i)=>i).filter(i=>i<size&&!got.has(i));
    const old=nonnegative(cas.stage)%size;
    const stage=open.includes(old)?old:open.find(i=>i>old)??open[0]??-1;
    const total=milestones[stage]?.[1]||0,gauge=old===stage?Math.min(total,nonnegative(cas.gauge)):0;
    return {stage,size,got,total,gauge,left:total-gauge};
  }
  function analyzePachi(s,n,shop){
    const start=nonnegative(s.casino?.n?.mys),stage=pachiStage(s),drops=[];
    for(let i=0;i<n;i++){
      const seq=start+i;
      const base=pickMysteryBase(roll(s,'mys',seq,0));
      let id=base;
      if(base==='stone')id=shop.stones[Math.floor(roll(s,'mys',seq,1)*shop.stones.length)];
      else if(base.startsWith('exp-candy-'))id=shop.candies[base]||base;
      const item=ITEM_META[id]||{name:id,tier:0,desc:''};
      drops.push({id,...item,name:shop.names[id]||item.name,step:i+1,seq});
    }
    return {...stage,drops,start,coins:nonnegative(s.items?.coin)};
  }
  function pachiView(x,filter,f){
    const {stage,size,got,total,gauge,left,coins,start,drops}=x;
    const title=stage===-1?'已领完当前解锁的保底':'异色 '+milestones[stage][2]+' · 还需 '+f(left)+' 枚代币';
    const summary=[['神奇糖果',v=>v.id==='rare-candy'],['经验糖 XL',v=>v.id==='exp-candy-xl'],['进化石',v=>!!v.isStone],['星桃果 / 靛莓果',v=>['starf-berry','belue-berry'].includes(v.id)]];
    const highlight=d=>summary.some(e=>e[1](d));
    const selected=drops.filter(d=>filter==='all'||filter==='key'&&highlight(d)||filter==='berry'&&/berry/.test(d.id)||filter==='candy'&&/candy/.test(d.id)||filter==='stone'&&d.isStone);
    return '<div class="hub-feature"><small>弹珠台 · 异色保底　持有 '+f(coins)+' 枚</small><strong>'+title+'</strong>'+
      (stage<0?'':'<progress value="'+gauge+'" max="'+total+'"></progress>'+f(gauge)+' / '+f(total)+' 枚　约 '+f(Math.ceil(left/5))+' 颗付费弹珠'+(coins<left?' · 缺 '+f(left-coins)+' 枚':''))+'</div>'+
      '<details data-fold="stages" class="hub-fold"><summary>全部五档保底</summary>'+
      milestones.map(([id,amt,name,reg],i)=>'<p>'+name+'　'+f(amt)+'　'+(got.has(i)?'已获得':stage===i?'当前':i<size?'待领取':reg+'解锁')+'</p>').join('')+'</details>'+
      '<h3>未来 '+drops.length+' 次神秘道具</h3><p class="hub-caption">已获得 '+f(start)+' 次。第 1 次指下次获得神秘道具，弹珠落点和触发时间由实际操作决定。</p>'+
      '<div class="cc-metrics">'+summary.map(([name,pred])=>{const a=drops.filter(pred);return '<div><b>'+name+' ×'+a.length+'</b><br>'+(a.length?'最近第 '+a[0].step+' 次':'本段暂无')+'</div>'}).join('')+'</div>'+
      '<div class="cc-gridwrap"><table><thead><tr><th>次序</th><th>神秘道具</th><th>效果</th></tr></thead><tbody>'+
      (selected.map(v=>'<tr><td>'+v.step+'</td><td class="cc-r'+v.tier+'">'+v.name+'</td><td>'+v.desc+'</td></tr>').join('')||'<tr><td colspan="3">范围内没有匹配的道具</td></tr>')+'</tbody></table></div>';
  }
  const html='<div id="pcp-casino" class="pcp-body pcp-growth" hidden><div class="pg-scroll">'+
    '<div class="hub-switch"><button id="cc-slots" aria-pressed="true">老虎机</button><button id="cc-pachi" aria-pressed="false">弹珠台</button><button id="cc-push" aria-pressed="false">推币机</button></div>'+
    '<div id="cc-input" class="mint-budget"><label>预算 ₽<input id="cc-budget" type="number" inputmode="numeric" min="0" placeholder="当前余额"></label><button id="cc-all">全部余额</button></div>'+
    '<div id="cc-prefs" hidden class="hub-pair"><label>神秘道具次数<select id="cc-times"><option>20</option><option selected>50</option><option>100</option><option>200</option></select></label><label>明细筛选<select id="cc-kind"><option value="all">全部道具</option><option value="key">重点道具</option><option value="candy">糖果</option><option value="stone">进化石</option><option value="berry">树果</option></select></label></div>'+
    '<div id="cc-results"></div><p class="hub-caption">本机存档试算，游戏内手动操作。</p></div></div>';
  function mount(readSave,loadShop){
    const $=s=>document.getElementById('cc-'+s),f=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:1});
    const host=$('results'),scroll=host.parentElement;
    let mode='slots',autoBudget=true,last='',timer,owner='',run=0,shop,shopKey='';
    const folds=new Map(),positions=new Map();
    // Keep each details element mounted while data updates, including zero-result periods.
    function update(markup){
      const dom=document.createElement('template');dom.innerHTML=markup;
      const pos=scroll.scrollTop;
      for(const d of dom.content.querySelectorAll('details[data-fold]')){
        const key=d.dataset.fold,prev=host.querySelector('details[data-fold="'+key+'"]');
        if(prev)folds.set(key,prev.open);
        if(folds.get(key))d.open=true;
      }
      function patch(elem,next){
        if(elem.isEqualNode(next))return;
        if(elem.nodeType!==1||next.nodeName!==elem.nodeName||elem.dataset.fold!==next.dataset.fold){elem.replaceWith(next.cloneNode(true));return}
        for(const a of [...elem.attributes])if(!next.hasAttribute(a.name))elem.removeAttribute(a.name);
        for(const a of next.attributes)if(elem.getAttribute(a.name)!==a.value)elem.setAttribute(a.name,a.value);
        for(let i=0;i<next.childNodes.length;i++)elem.childNodes[i]?patch(elem.childNodes[i],next.childNodes[i]):elem.append(next.childNodes[i].cloneNode(true));
        while(elem.childNodes.length>next.childNodes.length)elem.lastChild.remove();
      }
      if(host.dataset.mode===mode){
        const shell=host.cloneNode(false);shell.append(dom.content);patch(host,shell);scroll.scrollTop=pos;
      }else{host.replaceChildren(dom.content);host.dataset.mode=mode;scroll.scrollTop=positions.get(mode)||0}
    }
    host.addEventListener('toggle',e=>{if(e.target.dataset.fold)folds.set(e.target.dataset.fold,e.target.open)},true);

    function draw(plan,budget,money){
      const rows=plan.steps.map((s,i)=>'<div class="mint-spin"><strong>'+(i+1)+'　×'+s.m+'　摇 '+f(s.count)+' 次</strong><span>+'+f(s.pay)+' 枚</span><small>花费 '+f(s.cost)+' ₽</small></div>');
      update('<div class="hub-feature"><small>预算内预计最多获得</small><strong>'+f(plan.pay)+' 枚代币</strong>花费 '+f(plan.cost)+' ₽ · 预算余 '+f(budget-plan.cost)+' ₽</div>'+
        (rows.join('')||'<p>'+(budget<BASE_BET?'预算不足一次，请至少准备 2,500 ₽。':'这笔预算内没有收益，建议先不摇。')+'</p>')+
        '<details data-fold="slot-help" class="hub-fold"><summary>说明</summary>从下一转起按五线计算，六档倍率分别计数。按顺序完成各段，换倍率时无需额外摇。预算最多按当前余额 '+f(money)+' ₽ 计算。只提供建议，不会自动下注。</details>');
    }
    async function refresh(force=false){
      const save=readSave();
      if(!save?.trainer){run++;host.textContent='请先读取游戏存档。';last='';return}
      const who=save.trainer.id+':'+save.trainer.since;
      if(owner!==who){
        owner=who;autoBudget=true;last='';shop=null;shopKey='';folds.clear();positions.clear();$('budget').value='';
        host.replaceChildren();delete host.dataset.mode;
      }
      const money=nonnegative(save.money);
      if(autoBudget)$('budget').value=String(money);
      const budget=Math.min(money,nonnegative($('budget').value));
      const sig=JSON.stringify([who,save.adv?.unlocked,save.adv?.chapter,save.travel?.to,save.link?.side]);
      const state=mode==='slots'?[budget,save.money,save.items?.coin,save.casino?.n?.sq]:mode==='push'?pusherStatus(save):[sig,save.items?.coin,save.casino?.n?.mys,save.casino?.n?.paid,save.casino?.gauge,save.casino?.stage,save.casino?.got,save.casino?.zFrom,save.casino?.mFrom,save.casino?.kFrom,$('times').value,$('kind').value];
      const key=JSON.stringify([mode,state]);
      if(last===key&&!force)return;
      last=key;const ticket=++run;
      if(mode==='pachi'){
        try{
          if(shopKey!==sig||!shop){
            update('<p>正在读取本地奖池…</p>');
            const next=await loadShop(save);if(ticket!==run)return;
            if(!next?.stones?.length)throw Error('无法读取商店');
            shop=next;shopKey=sig;
          }
          update(pachiView(analyzePachi(save,+$('times').value,shop),$('kind').value,f));
        }catch{if(ticket===run){host.textContent='无法读取本地奖池，请检查存档或重开弹珠台。';last=''}}
        return;
      }
      if(mode==='push'){
        const p=pusherStatus(save);
        update('<div class="hub-feature"><small>推币机 · 胡地进化石</small><strong>'+(p.completed?'普通与异色均已获得':p.onBoard?'已上台，等待推出':'约再投 '+f(p.throws)+' 次上台')+'</strong><progress max="'+p.goal+'" value="'+p.count+'"></progress>有效投币 '+f(p.count)+' / '+f(p.goal)+'</div><p>普通 '+(p.ownedNormal?'已获得':'未获得')+'　异色 '+(p.ownedShiny?'已获得':'未获得')+'</p><p class="hub-caption">已计入计量槽。上台后还需要推出才能获得。</p>');
      }else{
        if(!hasTrainer(save)){host.textContent='存档缺少训练师标识。';return}
        update('<p>正在比较六档倍率的组合…</p>');
        try{
          const plan=await planSlots(save,budget,()=>ticket!==run);
          if(ticket===run&&plan)draw(plan,budget,money);
        }catch{if(ticket===run)host.textContent='预算过大，请降低预算后重算。'}
      }
    }
    for(const k of ['slots','pachi','push'])$(k).onclick=()=>{
      positions.set(mode,scroll.scrollTop);mode=k;$('input').hidden=k!=='slots';$('prefs').hidden=k!=='pachi';
      for(const t of ['slots','pachi','push'])$(t).setAttribute('aria-pressed',String(t===k));refresh(true);
    };
    $('prefs').onchange=()=>refresh();
    $('all').onclick=()=>{autoBudget=true;refresh(true)};
    $('budget').oninput=()=>{autoBudget=false;run++;last='';clearTimeout(timer);timer=setTimeout(()=>refresh(),180)};
    $('budget').onblur=()=>{if(!$('budget').value){autoBudget=true;refresh(true)}};
    return {refresh};
  }
  globalThis.PCPCasino={html,mount};
})();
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
  async function planSlots(save,budget,cancelled=()=>false,mults=MULTS){
    const units=Math.floor(budget/BASE_BET),backs=[],wins=[];
    if(!mults.length)return {cost:0,pay:0,steps:[]};
    if(!Number.isSafeInteger(units)||units>2000000)throw Error('预算过大');
    const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
    let dp=new Float64Array(units+1),deadline=performance.now()+9;
    for(const m of mults){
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
    for(let i=mults.length-1;i>=0;i--){
      const m=mults[i],count=backs[i][b];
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

  const gemNames={normal:'一般',fire:'火',water:'水',grass:'草',electric:'电',ice:'冰',fighting:'格斗',poison:'毒',ground:'地面',flying:'飞行',psychic:'超能力',bug:'虫',rock:'岩石',ghost:'幽灵',dragon:'龙',dark:'恶',steel:'钢',fairy:'妖精'};
  const gemGrade=['常见','少见','稀有','传说'];
  // Saved x/y are tenths of a table unit, not screen pixels. The two decks
  // have the same coordinate system. Keep objects with identical gem keys separate.
  function tablePieces(tb){
    const pieces=[];
    for(const deck of ['c','a'])for(const row of tb?.[deck]||[]){
      if(!Array.isArray(row)||!Number.isFinite(row[0])||!Number.isFinite(row[1]))continue;
      const [_,item,attr]=String(row[2]||'').split(':'),[kind,grade]=String(attr||'').split('.');
      const gem=item==='gem'&&Object.hasOwn(gemNames,kind),mega=item==='mega'&&(!attr||attr==='alakazite');
      const key=mega?'alakazite':gem?'gem-'+kind:/^[a-z0-9-]+$/.test(item||'')?item:'';
      pieces.push({deck,x:row[0]/10,y:row[1]/10,z:row[3]||0,key,target:mega||gem,ref:String(row[2]||''),
        name:mega?'胡地进化石':gem?gemNames[kind]+'晶石 · '+(gemGrade[grade]||'普通'):ITEM_META[key]?.name||key});
    }
    return pieces;
  }
  // Aim for a connected strip of coins just behind the target. Bias the
  // pressure toward a paying bin. Average over every left/right peg path,
  // reflecting at the walls. Jitter and subsequent collisions are unknown.
  function recommendDrop(target,pieces){
    const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
    const x=target.x,y=target.y;
    const gate=x<136?[24,104]:[168,248], exit=clamp(x,gate[0]+10,gate[1]-10);
    const desired=clamp(x-clamp((exit-x)*Math.min(.85,70/Math.max(25,254-y)),-23,23),7,265);
    const pressure=new Float64Array(273);
    for(const p of pieces){
      if(p.y>y||p===target)continue;
      const start=clamp(Math.round(p.x)-15,7,265),end=clamp(Math.round(p.x)+15,7,265);
      for(let i=start;i<=end;i++)pressure[i]+=Math.max(0,1-Math.abs(p.x-i)/16)/(1+p.z*.4);
    }
    const utility=pressure.map((v,i)=>Math.exp(-(((i-desired)/24)**2)/2)*(.78+.22*Math.min(1,v*14/Math.max(y,14))));
    let best=-1,at=136;
    for(let i=9;i<=263;i++){
      let score=0;
      for(let mask=0;mask<256;mask++){
        let pos=i;
        for(let bit=1;bit<256;bit<<=1){
          pos+=mask&bit?7:-7;
          if(pos<7)pos=14-pos;
          if(pos>265)pos=530-pos;
        }
        score+=utility[pos];
      }
      if(score>best){best=score;at=i}
    }
    return Math.round((at-9)/254*100);
  }
  const boardMarkup='<section class="mc-machine" hidden><div class="mc-advice" role="status"></div><div class="mc-table"><canvas width="1088" height="1320" aria-label="推币机存档台面"></canvas><div class="mc-prizes"></div></div><div class="mc-picks"></div><p>亮色出口得奖，暗色出口损失。按最近保存的台面估算，落点有随机偏移。</p></section>';
  function paintTable(canvas,tb,pieces,selected,percent){
    const ctx=canvas.getContext('2d');
    ctx.setTransform(4,0,0,4,0,0);ctx.clearRect(0,0,272,330);
    function fill(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
    function dot(x,y,r,color,edge){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      if(edge){ctx.strokeStyle=edge;ctx.lineWidth=.8;ctx.stroke()}
    }
    function line(x,y,a,b,width,color){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    fill(0,0,272,330,'#08232f');
    const start=9+percent*2.54;
    if(selected){
      fill(Math.max(0,start-20),11,40,297,'#6effda22');
      line(start,4,start,59,1.5,'#98ffeb');dot(start,7,4.5,'#ffda77','#fff0bd');
    }
    for(let r=0;r<8;r++)for(let x=r%2?7:14;x<270;x+=14)dot(x,15+r*5.7,1,'#819bac');
    ctx.save();ctx.translate(0,60);
    fill(0,0,272,254,'#125058');
    const face=12+21*(1-Math.cos((tb.t||0)*Math.PI/1.2));
    fill(0,0,272,face,'#307080');fill(0,face-3,272,3,'#83bcb9');
    for(const c of pieces.slice().sort((a,b)=>a.z-b.z)){
      if(c.key)continue;
      const y=c.y-c.z*1.4;
      dot(c.x,y,6.8,'#793e17');dot(c.x,y-1.2,6.5,c.z?'#e4a845':'#bb8134','#ffdf84');
      dot(c.x,y-1.2,4.3,c.z?'#ffd374':'#dcaa52','#9d642a');
    }
    for(const fence of [[-6,166,44,118],[278,166,228,118],[24,204,24,254],[104,204,104,254],[168,204,168,254],[248,204,248,254]])line(...fence,3,'#b1e8de');
    dot(136,160,9,'#34596e','#b7d5db');
    fill(0,254,272,16,'#2c2735');ctx.font='bold 8px sans-serif';ctx.textAlign='center';
    for(const x of [24,168]){fill(x,254,80,16,'#14745f');ctx.fillStyle='#cefff6';ctx.fillText('得奖',x+40,265)}
    if(selected){
      ctx.setLineDash([3,3]);line(start,0,selected.x,selected.y,1.8,'#102533');ctx.setLineDash([3,3]);ctx.lineDashOffset=3;line(start,0,selected.x,selected.y,1.8,'#e3fff5');
    }
    ctx.restore();
  }
  function renderMachine(root,tb,oldPick,onPick){
    if(!tb){root.hidden=true;return null}
    root.hidden=false;
    const all=tablePieces(tb),targets=all.filter(p=>p.target);
    const d=p=>Math.hypot(p.x-oldPick.x,p.y-oldPick.y);
    let pick=oldPick&&targets.filter(p=>p.ref===oldPick.ref&&d(p)<32).sort((a,b)=>d(a)-d(b))[0];
    const field=root.querySelector('.mc-prizes'),list=root.querySelector('.mc-picks');
    const controls=[];
    // Moving pieces keep their original DOM nodes and image resources.
    const oldNodes=new Map();
    for(const parent of [field,list])for(const el of parent.children){
      const id=el.dataset.piece;
      if(!oldNodes.has(id))oldNodes.set(id,[]);
      oldNodes.get(id).push(el);
    }
    function choose(p){
      pick=p;onPick(p);
      const percent=p?recommendDrop(p,all):0;
      const advice=root.querySelector('.mc-advice');
      advice.textContent=p?p.name+' · 从左数 '+percent+'% 处投币':targets.length?'点选台面上的晶石或胡地进化石':'当前台面没有晶石或胡地进化石';
      for(const [el,item] of controls)el.setAttribute('aria-pressed',String(item===p));
      paintTable(root.querySelector('canvas'),tb,all,p,percent);
    }
    function pieceNode(item,tag,idx){
      const id=tag+':'+item.ref+':'+idx,old=oldNodes.get(id)?.shift();
      const el=old||document.createElement(tag);
      if(!old){
        el.dataset.piece=id;
        const im=document.createElement('img');im.alt='';
        im.src=item.key.startsWith('gem-')?chrome.runtime.getURL('icons/'+item.key+'.png'):'/assets/'+(['berry-oran','berry-pecha','berry-sitrus','berry-leppa'].includes(item.key)?'ui':'items')+'/'+item.key+'.png';
        im.onerror=()=>{im.replaceWith(document.createTextNode(item.key==='alakazite'?'M':'◆'))};
        el.title=item.name;el.append(im);
      }
      if(item.target){
        const label=(idx+1)+' · '+item.name;
        el.type='button';el.setAttribute('aria-label',label);el.onclick=()=>choose(item);controls.push([el,item]);
        if(!old){const number=document.createElement('b');number.textContent=idx+1;el.append(number)}
      }
      return el;
    }
    const layer=[],menu=[];
    for(const p of all)if(p.key){
      const i=targets.indexOf(p),el=pieceNode(p,p.target?'button':'span',i);
      el.style.left=Math.max(4,Math.min(96,p.x/2.72))+'%';el.style.top=(p.y+60)/3.3+'%';layer.push(el);
      if(p.target){const b=pieceNode(p,'button',i);if(b.childNodes.length===2)b.append(p.name);menu.push(b)}
    }
    function reconcile(parent,items){
      for(let i=0;i<items.length;i++){
        const child=parent.children[i];
        if(child!==items[i])parent.insertBefore(items[i],child||null);
      }
      while(parent.children.length>items.length)parent.lastChild.remove();
    }
    reconcile(field,layer);reconcile(list,menu);choose(pick||null);
    return pick;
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
      milestones.map(([id,amt,name,reg],i)=>'<p>'+PCPTiles.mon(id,true)+name+'　'+f(amt)+'　'+(got.has(i)?'已获得':stage===i?'当前':i<size?'待领取':reg+'解锁')+'</p>').join('')+'</details>'+
      '<h3>未来 '+drops.length+' 次神秘道具</h3><p class="hub-caption">已获得 '+f(start)+' 次。第 1 次指下次获得神秘道具，弹珠落点和触发时间由实际操作决定。</p>'+
      '<div class="cc-metrics">'+summary.map(([name,pred],i)=>{const a=drops.filter(pred);return '<div><b>'+PCPTiles.item(['rare-candy','exp-candy-xl','shiny-stone','starf-berry'][i],name)+' ×'+a.length+'</b><br>'+(a.length?'最近第 '+a[0].step+' 次':'本段暂无')+'</div>'}).join('')+'</div>'+
      '<div class="cc-gridwrap"><table><thead><tr><th>次序</th><th>神秘道具</th><th>效果</th></tr></thead><tbody>'+
      (selected.map(v=>'<tr><td>'+v.step+'</td><td class="cc-r'+v.tier+'">'+PCPTiles.item(v.id,v.name)+'</td><td>'+v.desc+'</td></tr>').join('')||'<tr><td colspan="3">范围内没有匹配的道具</td></tr>')+'</tbody></table></div>';
  }
  const html='<div id="pcp-casino" class="pcp-body pcp-growth" hidden><div class="pg-scroll">'+
    '<div class="hub-switch"><button id="cc-slots" aria-pressed="true">老虎机</button><button id="cc-pachi" aria-pressed="false">弹珠台</button><button id="cc-push" aria-pressed="false">推币机</button></div>'+
    '<div id="cc-input" class="mint-budget"><label>预算 ₽<input id="cc-budget" type="number" inputmode="numeric" min="0" placeholder="当前余额"></label><button id="cc-all">全部余额</button></div>'+
    '<div id="cc-prefs" hidden class="hub-pair"><label>神秘道具次数<select id="cc-times"><option>20</option><option selected>50</option><option>100</option><option>200</option></select></label><label>明细筛选<select id="cc-kind"><option value="all">全部道具</option><option value="key">重点道具</option><option value="candy">糖果</option><option value="stone">进化石</option><option value="berry">树果</option></select></label></div>'+
    '<div id="cc-mults" role="group" aria-label="可用倍率">'+MULTS.map(m=>'<button type="button" data-mult="'+m+'" aria-pressed="true">×'+m+'</button>').join('')+'</div>'+
    boardMarkup+'<div id="cc-results"></div><p class="hub-caption">本机存档试算，游戏内手动操作。</p></div></div>';
  function mount(readSave,loadShop){
    const $=s=>document.getElementById('cc-'+s),f=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:1});
    const host=$('results'),scroll=host.parentElement;
    let mode='slots',autoBudget=true,last='',timer,owner='',run=0,shop,shopKey='';
    const folds=new Map(),positions=new Map(),enabled=new Set(MULTS);
    const machine=scroll.querySelector('.mc-machine');
    let selected=null,boardKey='',cached=null;
    $('mults').onclick=e=>{
      const btn=e.target.closest('button[data-mult]');if(!btn)return;
      const m=+btn.dataset.mult;
      if(enabled.has(m))enabled.delete(m);else enabled.add(m);
      btn.setAttribute('aria-pressed',String(enabled.has(m)));
      refresh(true);
    };
    // Keep each details element mounted while data updates, including zero-result periods.
    function update(markup){
      if(host._html===markup&&host.dataset.mode===mode&&host.firstElementChild)return;
      host._html=markup;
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
      if(!save?.trainer){run++;owner='';machine.hidden=true;host.textContent='请先读取游戏存档。';last='';return}
      const who=save.trainer.id+':'+save.trainer.since;
      if(owner!==who){
        owner=who;selected=null;boardKey='';cached=null;machine.hidden=true;autoBudget=true;last='';shop=null;shopKey='';folds.clear();positions.clear();$('budget').value='';
        host.replaceChildren();delete host.dataset.mode;
      }
      const money=nonnegative(save.money);
      if(autoBudget&&document.activeElement!==$('budget')&&$('budget').value!==String(money))$('budget').value=String(money);
      const budget=autoBudget?money:Math.min(money,nonnegative($('budget').value));
      const sig=JSON.stringify([who,save.adv?.unlocked,save.adv?.chapter,save.travel?.to,save.link?.side]);
      const mults=MULTS.filter(m=>enabled.has(m));
      const units=Math.floor(budget/BASE_BET);
      const betKey=mode==='slots'?JSON.stringify([who,units,mults.map(m=>[m,seqOf(save,m)])]):'';
      const state=mode==='slots'?[betKey,budget,money]:mode==='push'?[pusherStatus(save),save.casino?.push?.tb]:[sig,save.items?.coin,save.casino?.n?.mys,save.casino?.n?.paid,save.casino?.gauge,save.casino?.stage,save.casino?.got,save.casino?.zFrom,save.casino?.mFrom,save.casino?.kFrom,$('times').value,$('kind').value];
      const key=JSON.stringify([mode,state]);
      if(last===key&&!force)return;
      last=key;const ticket=++run;
      if(mode!=='push')machine.hidden=true;
      if(mode==='pachi'){
        try{
          if(shopKey!==sig||!shop){
            if(host.dataset.mode!==mode)update('<p>正在读取本地奖池…</p>');
            const next=await loadShop(save);if(ticket!==run)return;
            if(!next?.stones?.length)throw Error('无法读取商店');
            shop=next;shopKey=sig;
          }
          update(pachiView(analyzePachi(save,+$('times').value,shop),$('kind').value,f));
        }catch{if(ticket===run){host.textContent='无法读取本地奖池，请检查存档或重开弹珠台。';last=''}}
        return;
      }
      if(mode==='push'){
        const p=pusherStatus(save),tb=save.casino?.push?.tb;
        if(tb&&boardKey!==key){
          boardKey=key;
          selected=renderMachine(machine,tb,selected,p=>{selected=p});
        }
        machine.hidden=!tb;
        if(!tb){selected=null;boardKey=''}

        update('<div class="hub-feature"><small>推币机 · 胡地进化石</small><strong>'+(p.completed?'普通与异色均已获得':p.onBoard?'已上台，等待推出':'约再投 '+f(p.throws)+' 次上台')+'</strong><progress max="'+p.goal+'" value="'+p.count+'"></progress>有效投币 '+f(p.count)+' / '+f(p.goal)+'</div>'+(tb?'':'<p>请先在游戏中打开推币机，等游戏保存台面后再查看。</p>')+'<p>普通 '+(p.ownedNormal?'已获得':'未获得')+'　异色 '+(p.ownedShiny?'已获得':'未获得')+'</p><p class="hub-caption">已计入计量槽。上台后还需要推出才能获得。</p>');
      }else{
        if(!hasTrainer(save)){host.textContent='存档缺少训练师标识。';return}
        if(!mults.length){update('<p>请至少选择一个倍率。</p>');return}
        if(cached?.key===betKey){draw(cached.plan,budget,money);return}
        if(host.dataset.mode!==mode)update('<p>正在比较所选倍率…</p>');
        try{
          const plan=await planSlots(save,budget,()=>ticket!==run,mults);
          if(ticket===run&&plan){cached={key:betKey,plan};draw(plan,budget,money)}
        }catch{if(ticket===run)host.textContent='预算过大，请降低预算后重算。'}
      }
    }
    for(const k of ['slots','pachi','push'])$(k).onclick=()=>{
      positions.set(mode,scroll.scrollTop);mode=k;$('input').hidden=$('mults').hidden=k!=='slots';$('prefs').hidden=k!=='pachi';
      for(const t of ['slots','pachi','push'])$(t).setAttribute('aria-pressed',String(t===k));refresh(true);
    };
    $('prefs').onchange=()=>refresh();
    $('all').onclick=()=>{autoBudget=true;refresh(true)};
    $('budget').oninput=()=>{autoBudget=false;run++;last='';clearTimeout(timer);timer=setTimeout(()=>refresh(),180)};
    $('budget').onblur=()=>{if(!$('budget').value||autoBudget){autoBudget=true;refresh(true)}};
    return {refresh};
  }
  globalThis.PCPCasino={html,mount};
})();
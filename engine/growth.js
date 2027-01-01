/* Local, read-only views of the private game engine. */
(function (root) {
  'use strict';
  const clone = v => globalThis.PCPGameRuntime ? globalThis.PCPGameRuntime.clone(v) : (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

  // Calculate conditional probabilities for exactly one return. Diancie
  // upgrades only a common or uncommon result, after all the game rolls.
  function geodeOdds(cfg,rank,mega,polish=false){
    const up=cfg.up[rank],steps=[up,up,...cfg.top],out=[0,0,0,0,0];
    let rest=1;
    for(let tier=0;tier<5;tier++){
      const p=tier>=(mega?4:3)?0:steps[tier];
      out[tier+(polish&&tier<2?1:0)]+=rest*(1-p);
      rest*=p;
    }
    return out;
  }
  function supportData(ns,pen){
    const {Game:G,CONFIG:{PENSION:cfg}}=ns,S=cfg.SUPPORTS,mega=!!ns.Mega?.open?.();
    if(!S?.eggs?.v||!G.penSupports||!G.wishGifts)throw Error('当前版本缺少辅助精灵数据。');
    const slots=G.penSupports(),ditto=G.pensionDitto();
    const active=slots.map(({mon:m})=>({id:m.id,name:G.DEX[m.id]?.name||'#'+m.id,key:G.supportKey(m.id),rank:G.supportRank(m),shiny:!!m.shiny}));
    const tiers=[1,...S.eggs.v],auto=ditto?.shiny?G.support('eggs')||1:1;
    const names={},items={},open={};
    for(const v of Object.values(S))for(const id of v.mons){
      names[id]=G.DEX[id]?.name||(id===765?'智挥猩（未开放）':'#'+id);
      open[id]=!!G.DEX[id]&&!!G.supportKey(id);
    }
    // Since 0.6.41 Jirachi has a separate daily draw. Game.wishLeft()
    // migrates the older counter on this sandbox copy, when present.
    const wish=ns.CONFIG.WISH;
    if(!wish?.gifts||!G.wishMon||!G.wishRank||!G.wishLeft)throw Error('本地许愿规则需要更新。');
    const mon=G.wishMon(),wishLeft=G.wishLeft();
    const wishes=Math.max(0,Math.floor(Math.max(+G.S.wish?.n||0,+pen.prep?.wishes||0)));
    const wishRank=mon?G.wishRank(mon):null;
    const wishKeys=Object.keys(wish.gifts);
    const count=Math.max(...Object.values(wish.gifts).map(x=>x.w.length));
    for(const id of new Set([...Object.keys(S.seek.v),...wishKeys]))items[id]=ns.ITEM_NAMES[id]||cfg.BERRIES[id]?.name||id;
    const wishHasRoom=G.hasRoom?.()??true;
    const wishPools=Array.from({length:count},(_,rank)=>{
      const list=G.wishGifts(rank);
      return {list,total:list.reduce((n,v)=>n+v.w,0)};
    });
    const gifts=wishPools.map(({list,total})=>Object.fromEntries(
      list.map(({key,n,w,t})=>[key,{n,p:w/total,t}])));
    const eggPool=ns.Tower?.eggList?.()||[];
    const zhName=id=>ns.I18N_DATA?.['zh-Hans']?.pokemon?.[id]?.[0]||G.DEX[id]?.name||('#'+id);
    const wishRows=[];
    if(typeof G.fixedRoll==='function'&&wishPools.every(p=>p.list.length&&p.total>0)){
      for(let step=1;step<=10;step++){
        const k=wishes+step;
        const roll=G.fixedRoll('wish',k);
        const eggId=eggPool.length?eggPool[Math.floor(G.fixedRoll('wish',k,1)*eggPool.length)]:null;
        const picks=wishPools.map(({list,total})=>{
          let acc=roll*total;
          const hit=list.find(v=>(acc-=v.w)<0)||list[0];
          return {
            key:hit.key,
            n:hit.n,
            ...(hit.t!=null?{t:hit.t}:{}),
            ...(hit.key==='egg'&&eggId!=null?{eggId,eggName:zhName(eggId)}:{})
          };
        });
        wishRows.push({step,k,picks});
      }
    }
    const geodes=S.geode.v.map((_,i)=>[geodeOdds(S.geode,i,mega),geodeOdds(S.geode,i,mega,true)]);
    const xp=G.penGuests().map(({mon})=>({id:mon.id,name:G.DEX[mon.id]?.name||'#'+mon.id,shiny:!!mon.shiny,
      rate:(mon.shiny?cfg.SHINY_CANDY_MULT:1)*(1+G.supportXp(mon))}));
    const eggRank=ditto?.shiny?G.supportRank(ditto):null;
    return {S,tiers,auto,eggRank,hasDitto:!!ditto,active,names,items,open,mega,gifts,wishKeys,wishRank,wishes,wishLeft,wishHasRoom,wishRows,geodes,xp,slots:G.penOpen('support'),
      candyXP:S.candy.size.map(x=>ns.CONFIG.EXP_CANDIES['exp-candy-'+x].xp),xpMult:cfg.SHINY_CANDY_MULT,minutes:cfg.CANDY_MIN,geodeOpen:G.supportOpen('geode')};
  }

  function eggs({ns,live=false}, save, opts={}) {
    const G = ns.Game;
    if (save?.trainer?.id == null || save.trainer.since == null) throw Error('未读到训练家信息，请进入游戏后刷新。');
    if (!G.fixedRoll || !G.eggRate) throw Error('当前游戏没有提供本地蛋判定。');
    const compute=()=>G.sandbox(clone(save), () => {
      const pen = G.pension();
      // Follow the game's one-off migration on the sandbox copy only.
      if(!pen.supIn&&!G.penSupports().length){
        const dittos=pen.mons.filter(x=>x.mon?.id===132),d=dittos.find(x=>x.mon.shiny)||dittos[0];
        if(d){d.sup=1;pen.mons=[...pen.mons.filter(x=>x!==d),d]}
      }
      const support=supportData(ns,pen);
      const sd=Number.isInteger(opts.tier)&&opts.tier>=0&&opts.tier<support.tiers.length?support.tiers[opts.tier]:support.auto;
      const hatch=support.active.find(x=>x.key==='hatch');
      const two=hatch?support.S.hatch.two[hatch.rank]/100:0;
      const existing = Array.isArray(pen.eggs) ? pen.eggs : [];
      const next = Number.isSafeInteger(pen.laid) ? pen.laid : (+save.stats?.hatched || 0) + existing.length;
      const start=next;
      if(!Number.isSafeInteger(next)||next<0||next>Number.MAX_SAFE_INTEGER-1000000)throw Error('无法读取累计产蛋序号。');
      const cfg=ns.CONFIG.PENSION,sp=cfg.SPIKY_PICHU;
      const layers=G.pensionLayers?.()||[],ditto=!!G.pensionHasDitto?.();
      const parents=layers.map(slot=>{
        const mon=slot.mon;
        const i=pen.mons.findIndex(p=>p===slot || p.mon===mon || mon.uid!=null&&p.mon?.uid===mon.uid);
        const id=mon.id;
        return {id,position:i<0?null:i+1,name:G.DEX[id]?.name||'#'+id,shiny:!!mon.shiny,reg:G.regOf?.(mon)??mon.reg,
          canSpike:!!sp?.parents?.includes(id)&&(cfg.LAYS?.[id]??ns.FORMS?.eggOf?.(id)??G.famHead?.(id)??sp.egg)===sp.egg};
      });
      const wait=pen.wait||[],reg=ns.STORY.regionOf(save.adv?.chapter||0)?.key;
      const byRegion=new Map(),byRegionAll=new Map();
      const ratesFor=reg=>{
        if(!byRegion.has(reg)){
          const a=[[0,0],[0,1],[2,0],[2,1]].map(([sp,bx])=>G.eggRate({reg,sp,bx,sd}));
          if(!a.every(r=>Number.isFinite(r)&&r>=0&&r<=1))throw Error('当前版本无法读取蛋闪率。');
          byRegion.set(reg,a);
        }
        return byRegion.get(reg);
      };
      const allRatesFor=reg=>{
        if(!byRegionAll.has(reg)){
          const a=[[0,0],[0,1],[2,0],[2,1]].map(([sp,bx])=>support.tiers.map(t=>G.eggRate({reg,sp,bx,sd:t})));
          if(!a.every(list=>list.every(r=>Number.isFinite(r)&&r>=0&&r<=1)))throw Error('当前版本无法读取蛋闪率。');
          byRegionAll.set(reg,a);
        }
        return byRegionAll.get(reg);
      };
      const rates=ratesFor(reg),rows=[];
      const special={stock:existing.flatMap((e,i)=>sp&&e.id===sp.form?[i+1]:[]),owned:!!(sp&&G.owns?.(sp.form))};
      const reason=!ditto?'缺少百变怪':!parents.length?'缺少可产蛋亲本':'';
      // 固定亲本独立预测。待入栏的蛋占序号，但不会消耗下一枚亲本蛋的果效。
      if(!sp?.rate) special.reason='游戏版本未提供该形态规则';
      else {
        special.limit=1000000;
        const kantoReg=G.regionOfDex?.(25)||'kanto';
        const odds=ratesFor(kantoReg),allOdds=allRatesFor(kantoReg);
        special.sd=sd;
        special.rate=sp.rate;
        special.sparkRate=odds[2];
        special.berryRate=odds[3];
        let twin=false;
        // 共享一遍判定，额外查找需要闪百的蛋位，不延长原有的首闪搜索上限。
        const boostLimit=50000;
        for(let i=wait.length;i<special.limit&&(!special.shiny||(!special.boostShiny&&i<boostLimit));i++){
          const k=next+i;
          if(twin){twin=false;continue}
          if(G.fixedRoll('egg',k,2)>=sp.rate){twin=two>0&&G.fixedRoll('two',k)*100<two*100;continue}
          const roll=G.fixedRoll('egg',k), boost=+(i-wait.length<(+pen.bx||0));
          if(!special.next){special.next=i+1;special.k=k}
          const needTier=allOdds[2+boost].findIndex(r=>roll<r);
          if(special.bestShiny==null&&needTier>=0){special.bestShiny=i+1;special.bestTier=needTier}
          if(!special.boostShiny&&i<boostLimit&&needTier>0){
            special.boostShiny=i+1;special.boostTier=needTier;
          }
          // sp=2 is the current game's shiny-parent rate.
          if(!special.shiny&&roll<odds[2+boost]){special.shiny=i+1;special.shinyTier=needTier}
        }
      }
      let twin=null;
      for(let i=0;i<500;i++){
        const k=next+i,queued=i<wait.length;
        const second=!!twin;
        const p=twin||(queued||reason?null:parents[Math.floor(G.fixedRoll('egg',k,1)*parents.length)]);
        const spike=!second&&!!p?.canSpike&&G.fixedRoll('egg',k,2)<sp.rate;
        const roll=G.fixedRoll('egg',k),eggReg=p?.reg||reg,rs=ratesFor(eggReg),allRs=allRatesFor(eggReg);
        const actual=existing.find(e=>e.k===k);
        const eggId=p&&(spike?sp.form:cfg.LAYS?.[p.id]??ns.FORMS?.eggOf?.(p.id)??G.famHead?.(p.id));
        const locked=!!eggId&&cfg.SHINY_LOCK?.includes(eggId);
        twin=!second&&p&&!cfg.ONE_ONLY?.includes(eggId)&&two>0&&G.fixedRoll('two',k)*100<two*100?p:null;
        rows.push({k,parent:p,queued,spike,second,locked,hits:rs.map(r=>!locked&&roll<r),
          minTiers:allRs.map(ts=>locked?-1:ts.findIndex(r=>roll<r)),
          confirmed:actual?.so==null?actual?.shiny:actual.so===1});
      }
      return {ok:true,next,start,sd,support,rates,rows,parents,reason,special,queued:wait.length,
        mixed:byRegion.size>1&&[...byRegion.values()].some(a=>a.some((r,i)=>r!==rates[i])),
        fed:+pen.bx||0,stock:G.itemCount(cfg.SHINY_BERRY||'belue-berry')};
    });
    // The running game already has the right regions open. Never toggle its story flags.
    return live?compute():withTravel(ns.STORY,save,compute);
  }

  // Match normal online KO rewards, before the member-specific multipliers.
  function reward(ns, foe, battle, region) {
    const c = ns.CONFIG, low = c.XP_LOW, level = foe.level;
    const boost = low && level < low.BELOW ?
      1 + (low.MAX - 1) * Math.min(1, (low.BELOW - level) / (low.BELOW - 2)) : 1;
    const trainer = battle.kind === 'trainer' || battle.kind === 'gym';
    const league = battle.league ? c.LEAGUE_TRAINERS.xp[region] ?? 1 : 1;
    return boost * ns.Game.levelXp(level) / c.XP_WINS_PER_LEVEL *
      Math.sqrt((ns.BASE_EXP[foe.id] || c.XP_BASE_REF) / c.XP_BASE_REF) * (trainer ? 1.5 : 1) * league;
  }

  function withTravel(S, state, work) {
    const opened = S.REGIONS.map(r => r.open);
    try {
      for (const r of S.REGIONS) if (state.travel?.to?.includes(r.key)) r.open = true;
      return work();
    } finally { S.REGIONS.forEach((r,i) => { r.open = opened[i]; }); }
  }

  // Sample the encounter generator on disposable copies. Only ordinary
  // repeatable battles are included. No actions are sent to the game.
  async function sampleRoutes({ns,env}, save, active, pause) {
    const {Game:G, Adventure:A, STORY:S} = ns;
    const state = clone(save), adv = state.adv, routes = [];
    if (!state.team?.length && state.mons.length) state.team = [state.mons[0].uid];
    const last = Math.min(Math.max(adv.chapter, adv.unlocked || 0), S.CHAPTERS.length - 1);
    Object.assign(adv,{zone:null,league:null,tower:null,event:null,battle:null,capture:null,pending:null});
    let skipped = 0;
    // Return control to the browser between batches. All transient game
    // state, including regional flags and RNG, must be restored before await.
    let ch = 0;
    while (ch <= last) {
      const until = performance.now() + 30;
      try {
        withTravel(S,state,() => G.sandbox(state, () => {
          const first = ch;
          for (; ch <= last && (ch === first || performance.now() < until); ch++) {
            const region = S.regionOf(ch)?.key;
            if (!region || (state.link && region !== active)) continue;
            let seed = 20261215 + ch, count = 0, battles = 0, samples = 0;
            const xp = new Map();
            env.setRandom(() => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296));
            try {
              for (let pass = 0; pass < 3; pass++) {
                adv.chapter = ch;
                A.buildChapter(ch,true);
                G.healTeam();
                for (const [node,step] of adv.nodes.entries()) {
                  if (!['wild','trainer','gym'].includes(step.type) || step.special) continue;
                  Object.assign(adv,{node, battle:null, pending:null, capture:null});
                  A.step();
                  const b = adv.battle;
                  if (!b?.enemies?.length || b.elite || b.tower) continue;
                  battles++;
                  for (const foe of b.enemies) {
                    const amount = reward(ns,foe,b,region);
                    if (Number.isFinite(amount) && amount > 0) {
                      xp.set(amount,(xp.get(amount) || 0)+1);
                      count++;
                    }
                  }
                }
                samples++;
              }
              if (count) {
                // One town candy event grants a uniform 1–3 identical items.
                let towns=0, odds={};
                try {
                  const roll=A.townOdds(ch);
                  towns=roll.towns;
                  for (const item of roll.list) if (item.item.startsWith('exp-candy-'))
                    odds[item.item]=(odds[item.item]||0)+item.p;
                } catch { towns=null; }
                routes.push({ch,region,xp:[...xp],count,battles,samples,towns,odds});
              }
              else skipped++;
            } catch { skipped++; }
          }
        }));
      } finally { env.setRandom(null); }
      if (pause && ch<=last) await pause();
    }
    return {routes, skipped};
  }

  async function training(engine, save, pause) {
    const {ns} = engine, {Game:G, STORY:S, CONFIG:C} = ns;
    if (!save?.adv || !save.mons?.length) throw Error('请先在游戏中获得一只宝可梦。');
    if (C.MAX_LEVEL !== 100 || C.UNDERGROUND?.RANK_MAX !== 5 || !G.xpForNext || !G.buddyGoal)
      throw Error('当前版本的等级、阶级或伙伴规则不受支持。');
    const state = clone(save);
    // Game.load normally opens regions from travel.to. A sandbox swap alone
    // does not, so restore the flags after calculating the regional XP curve.
    const data = withTravel(S,state,() => G.sandbox(state, () => {
      const costs = Array.from({length:6}, (_,rank) =>
        Array.from({length:100}, (_,level) => level ? G.xpForNext(level,{rank}) : 0));
      const gifts = Array.from({length:101}, (_,level) =>
        level && level < 100 ? Math.round(G.levelXp(level)*C.CANDY_LEVEL_SHARE) : 0);
      const candies = Object.keys(C.EXP_CANDIES).map(key => ({key,
        name:ns.I18N_DATA?.['zh-Hans']?.items?.[key] || key, xp:G.expCandyXp(key), stock:G.itemCount(key)
      })).sort((a,b) => b.xp - a.xp);
      const goals = {}, mons = [];
      for (const m of state.mons) {
        if (!m || !G.DEX[m.id]) continue;
        const goal = G.buddyGoal({...m,level:100});
        if (!goals[goal]) goals[goal] = Array.from({length:101}, (_,level) => G.buddyGoal({...m,level:level||1}));
        mons.push({id:m.id, gems:(ns.Underground?.rankKeys?.(m.id)||[]).map(k=>String(k).split(':')[0]), uid:m.uid, level:m.level, xp:m.xp || 0, rank:G.rankOf(m), shiny:!!m.shiny,
          name:ns.I18N_DATA?.['zh-Hans']?.pokemon?.[m.id]?.[0] || G.DEX[m.id].name, goal, cap:G.capFor(m),
          buddy:m.uid === state.buddy?.uid, ko:m.uid === state.buddy?.uid ? +state.buddy.ko || 0 : 0});
      }
      if (!mons.length) throw Error('仓库中没有可计算的成员。');
      return {ok:true, team:state.team || [], cooldown:(C.TOWN_EVENT?.minMs || 120000)/1000, costs, gifts, goals, mons, candies, rare:G.itemCount('rare-candy'),
        activeMult:C.XP_ACTIVE_BONUS, buddyMult:C.BUDDY_XP_MULT, region:G.currentRegion?.()?.key,
        buff:G.buffMult('xp'), current:state.adv.chapter, linked:!!state.link};
    }));
    return {...data,...await sampleRoutes(engine,save,data.region,pause)};
  }
  // Replay one ordinary chapter with only the carrier on the field. Neither
  // the party nor any rewards are written back to the player's save.
  function replay(engine, source, ch, pass) {
    const {ns,env}=engine, {Game:G,Adventure:A,STORY:S,CONFIG:C}=ns;
    const state=clone(source), a=state.adv;
    let seed=0x4f23+ch*107+pass*5123;
    env.setRandom(()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296));
    try {
      return withTravel(S,state,()=>G.sandbox(state,()=>{
        const mon=state.mons.find(m=>m?.id===64602 && m.rank===5 && m.shiny) || G.makeMon(64602,100,{shiny:true});
        Object.assign(mon,{rank:5,level:100,xp:0,shiny:true});
        state.mons=[mon];
        state.team=[mon.uid];
        state.road=[mon.uid];
        state.buffs={};
        state.buddy={uid:null,ko:0};
        Object.assign(a,{chapter:ch,battle:null,capture:null,pending:null,zone:null,league:null,event:null,tower:null,
          paused:false,loops:[A.loopKey(ch)],townAny:G.now(),kept:{}});
        A.buildChapter(ch,true);
        a.nodes=a.nodes.filter(n=>!n.town && !n.find?.once && !['gift','unlock','trade'].includes(n.type));
        for(const node of a.nodes) if(node.gym) (a.paidLeaders||={})[ch+':'+node.gym.leader]=1;
        G.healTeam();
        const before=state.money||0, speed=A.speed(), stepMs=C.ACTION_MS/speed;
        for(let steps=1;steps<=1200;steps++){
          const events=A.step();
          if(events.some(e=>e.type==='defeat'))return {defeat:true,base:steps*stepMs/1000,steps};
          if(events.some(e=>e.type==='chapterEnd')){
            const towns=A.townOdds?.(ch)?.towns||0;
            const cfg=C.TOWN_EVENT, weights=cfg.weights;
            const fallback=!S.CHAPTERS[ch].steps.some(n=>n.kind==='heal'&&S.TOWNS.includes(n.name));
            const moneyChance=(weights.money+(fallback?weights.rare:0))/Object.values(weights).reduce((a,b)=>a+b,0);
            const townMoney=towns*cfg.chance*moneyChance*(cfg.money[0]+cfg.money[1])/2*C.MONEY_GAIN;
            return {steps,speed,base:steps*stepMs/1000,extra:towns*cfg.chance*stepMs/1000,
              coins:Math.max(0,state.money-before),townMoney,league:S.leagueOf?.(ch)||null};
          }
          if(a.pending || events.some(e=>e.type==='noTeam'))return null;
          // Captured allies cannot contribute in a solo replay.
          state.road=[mon.uid];state.team=[mon.uid];
        }
        return null;
      }));
    } finally { env.setRandom(null); }
  }

  async function pace(engine,save,opts,pause) {
    const {Game:G,STORY:S,CONFIG:C}=engine.ns;
    const state=clone(save);
    const shop=withTravel(S,state,()=>G.sandbox(state,()=>C.SHOP.filter(it=>C.EXP_CANDIES[it.id]&&G.shopUnlocked(it))
      .map(it=>({key:it.id,price:G.shopPrice(it),xp:G.expCandyXp(it.id)}))
      .filter(it=>it.price>0&&it.xp>0).sort((a,b)=>b.xp/b.price-a.xp/a.price)));
    const times={};
    for(const ch of new Set(opts.chapters)) {
      if(!Number.isInteger(ch)||!S.CHAPTERS[ch]||ch>Math.max(save.adv.chapter,save.adv.unlocked||0))continue;
      const n=[65,83,101].includes(ch)?3:1;
      const samples=[];
      let lostTime=0, losses=0;
      for(let i=0;i<n+6 && samples.length<n;i++){
        let round;
        try {round=replay(engine,save,ch,i);} catch {round=null;}
        if(pause)await pause();
        if(!round)break;
        if(round.defeat){losses++;lostTime+=round.base;continue;}
        samples.push(round);
      }
      if(!samples.length){times[ch]={failed:true,losses};continue;}
      const mean=k=>samples.reduce((sum,x)=>sum+x[k],0)/samples.length;
      times[ch]={...samples[0],samples:samples.length,losses,base:mean('base')+lostTime/samples.length,coins:Math.round(mean('coins')),steps:mean('steps')};
    }
    return {ok:true,times,shop};
  }
  function towerEggs({ns}, save) {
    const G = ns.Game, T = ns.Tower;
    if (save?.trainer?.id == null || save.trainer.since == null) throw Error('未读到训练家信息，请进入游戏后刷新。');
    if (!T || typeof T.eggList !== 'function' || typeof G.fixedRoll !== 'function') {
      throw Error('当前游戏规则未提供对战塔异色蛋计算。');
    }
    const zhName = id => ns.I18N_DATA?.['zh-Hans']?.pokemon?.[id]?.[0] || G.DEX?.[id]?.name || ('#' + id);
    const regOf = id => { try { return G.regionOfDex?.(id) || ''; } catch { return ''; } };
    return withTravel(ns.STORY, save, () => G.sandbox(clone(save), () => {
      const S = G.S;
      const unlocked = !!T.unlocked?.();
      const now = G.time();
      const week = T.weekKey(now);
      const eggFloors = Array.isArray(ns.CONFIG?.TOWER?.STEPS?.EGGS) ? ns.CONFIG.TOWER.STEPS.EGGS : [80, 150, 200];
      const bestFloor = T.best?.()?.floor || 0;
      const topFloor = T.top?.() || 0;
      const waitingRaw = Array.isArray(S.tower?.eggs) ? S.tower.eggs.filter(e => e && e.w && e.f) : [];

      function inspectPool() {
        const evoTargets = new Set(Object.values(ns.EVOLUTIONS || {}).flat().map(e => e.to));
        const openRegs = (ns.STORY?.REGIONS || []).filter(r => r.dex && (r.key === 'kanto' || G.regionDone?.(r.key)));
        const noEgg = new Set([...(ns.CONFIG?.PENSION?.NO_EGG || []), ...(ns.CONFIG?.ONLINE_TRADE?.QUEST || [])]);
        const Ma = (ns.POKEDEX || []).filter(p => G.DEX[p.id] && !p.legendary && !p.mythical && !evoTargets.has(p.id) && !noEgg.has(p.id) && openRegs.some(r => p.id >= r.dex[0] && p.id <= r.dex[1])).map(p => p.id);
        const famCache = {};
        const famOf = id => { const home = G.nativeHome(id, undefined); return famCache[home] ||= G.famPool(home, true); };
        const Is = Ma.filter(id => !G.isDup({ id, shiny: true }, G.nativeHome(id, undefined)));
        const baseOf = id => ns.FORMS?.baseOf?.(id) ?? id;
        const Zt = Is.filter(id => !famOf(id).some(m => baseOf(m.id) === id));
        const unownedFam = Zt.filter(id => !famOf(id).some(m => G.famRoot(baseOf(m.id)) === G.famRoot(id)));
        const never = typeof G.neverShiny === 'function' ? G.neverShiny(Is) : [];
        const tiers = [
          { key: 'never', label: '优先：图鉴从未解锁异色', ids: never },
          { key: 'family', label: '优先：未持有该家族异色', ids: unownedFam },
          { key: 'species', label: '优先：未持有该种异色', ids: Zt },
          { key: 'nondup', label: '优先：异色未满仓', ids: Is },
          { key: 'all', label: '全部基础候选池', ids: Ma }
        ];
        const picked = tiers.find(t => t.ids.length) || { key: 'fallback', label: '默认保底', ids: [25] };
        const ids = T.eggList();
        return { ids, tierKey: picked.key, tierLabel: picked.label, totalBase: Ma.length };
      }

      const rollFor = (w, f, ids) => {
        const key = w + ':' + f;
        const roll = G.fixedRoll('tower', key);
        const idx = Math.floor(roll * ids.length);
        const id = ids[idx] || 25;
        return { w, f, key, id, name: zhName(id), region: regOf(id), poolSize: ids.length, idx };
      };

      const initialPool = inspectPool();
      const poolItems = initialPool.ids.map(id => ({ id, name: zhName(id), region: regOf(id) }));

      // Predict waiting eggs sequentially, mutating only the disposable sandbox copy between hatches
      // so egg #2 reflects egg #1 unlocking its shiny dex entry.
      const waiting = [];
      for (const egg of waitingRaw) {
        const curPool = inspectPool();
        const hit = rollFor(egg.w, egg.f, curPool.ids);
        waiting.push({ ...hit, tierLabel: curPool.tierLabel });
        try {
          const mon = G.makeMon(hit.id, ns.CONFIG.PENSION.EGG_LEVEL, { shiny: true });
          G.receive(mon, { home: G.nativeHome(hit.id, undefined) });
        } catch {}
      }

      // Compute current week + next 3 weeks previews using the pool AFTER waiting eggs
      const afterPool = inspectPool();
      const waitingByKey = new Map(waiting.map(e => [e.key, e]));
      const paidMap = S.tower?.paid && typeof S.tower.paid === 'object' ? S.tower.paid : {};
      const weekKeyAt = offsetWeeks => T.weekKey(now + offsetWeeks * 7 * 86400000);
      const weeks = [0, 1, 2, 3].map(off => {
        const w = weekKeyAt(off);
        const paidFloor = Number(paidMap[w]) || 0;
        return {
          offset: off,
          week: w,
          eggs: eggFloors.map(f => {
            const key = w + ':' + f;
            const queued = waitingByKey.get(key);
            const inBag = !!queued;
            const reached = off === 0 && (bestFloor >= f || paidFloor >= f);
            const opened = !inBag && (paidFloor >= f || (off === 0 && bestFloor >= f));
            const hit = queued || rollFor(w, f, afterPool.ids);
            return { ...hit, inBag, reached, opened };
          })
        };
      });

      return {
        ok: true,
        unlocked,
        week,
        bestFloor,
        topFloor,
        eggFloors,
        poolTier: initialPool.tierLabel,
        poolSize: initialPool.ids.length,
        afterPoolSize: afterPool.ids.length,
        totalBase: initialPool.totalBase,
        pool: poolItems,
        waiting,
        weeks
      };
    }));
  }

  root.PCPGrowth = Object.freeze({eggs, towerEggs, training, reward, pace});
})(globalThis);
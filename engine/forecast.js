/* Read-only forecasts. All game getters (including lazy migrations) run on copies. */
(() => {
  'use strict';
  const clone = v => globalThis.PCPGameRuntime ? globalThis.PCPGameRuntime.clone(v) : (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  function inspect({ns}, save, fn) {
    if (!save?.trainer || save.trainer.since == null || save.trainer.id == null)
      throw Error('请载入有效存档再刷新。');
    const copy = clone(save);
    return ns.Game.sandbox(copy, () => fn(ns, ns.Game, copy));
  }
  function family(engine, save) {
    return inspect(engine,save,(ns,G,s) => {
      if (!G.keepOn || !G.isLegend || !G.candyFamily) throw Error('当前版本不支持读取家族开关。');
      const root=id=>G.famRoot?.(id)??G.candyFamily(id);
      const by = new Map(), name = id => G.DEX[id]?.name || '#'+id;
      for (const id of Object.keys(G.DEX).map(Number).sort((a,b)=>a-b)) {
        if (!G.DEX[id] || !id || G.isLegend(id)) continue;
        const base = root(id);
        if (!base || base===G.DITTO || !G.DEX[base]) continue;
        if (!by.has(base)) by.set(base,{base,name:name(base),open:!!G.keepOn(id),normal:[],shiny:0,names:[]});
        by.get(base).names.push(name(id)+' #'+id);
      }
      const seen=new Set();
      function add(mon,where){
        if (!mon?.id || mon.uid && seen.has(mon.uid)) return;
        if (mon.uid) seen.add(mon.uid);
        const f=by.get(root(mon.id));
        if (!f || G.isLegend(mon.id)) return;
        if (mon.shiny) f.shiny++;
        else f.normal.push(name(mon.id)+' · '+where);
      }
      const team = new Set(s.team);
      for(const m of s.mons || []) add(m,team.has(m.uid)?'队伍':'电脑');
      for(const p of s.pension?.mons||[]) add(p.mon,'培育屋');
      for(const p of s.under?.slots||[]) for(const m of p.mons||[]) add(m,'地下通道');
      for(const m of G.ownedMons?.()||[])add(m,'持有');
      return {ok:true,rows:[...by.values()].sort((a,b)=>a.base-b.base)};
    });
  }

  // A source advances its own counter. Simulate the entire pool once so that an
  // intervening stone changes which variants can be rolled on subsequent draws.
  function mega(engine,save,info) {
    if (!info.ok || !save?.trainer) return info;
    return inspect(engine,save,(ns,G,s)=>{
      const {Mega:M,MegaChapters:C,CONFIG:cfg}=ns;
      const count=n=>Math.max(0,Math.floor(+n||0));
      const m=s.mega??={g:{},s:{}};
      const by=new Map(info.gems.map(g=>[g.key,g]));
      if(!G.fixedRoll || !M.found) return {...info,note:'当前版本无法预测，只显示获取方式。'};
      for(const g of info.gems) {
        g.owned=[false,true].map(v=>!!M.found(g.key,v));
        g.remaining=g.owned.map((got,i)=>{
          if (got) return '已获得';
          const goal=M.goalOf?.(g.key,!!i);
          if(goal) {
            const gap=Math.max(0,goal.need-goal.n);
            return gap?'还差 '+gap+({rank:' 阶',tower:' 层',births:' 枚蛋'}[goal.kind]||' 次'):'已达标，待结算';
          }
          if(g.key==='kangaskhanite')return '孵出对应袋兽 1 次';
          if(g.key==='alakazite')return g.owned.some(Boolean)?'还差 1 次推币机 Mega 奖励':'还差 1–2 次推币机 Mega 奖励';
          return '暂无固定次数';
        });
      }
      function pool(keys,tag,n,unit,channel,rate,wait) {
        const stocks=new Map(keys.filter(k=>by.has(k)).map(k=>[k,by.get(k).owned.slice()]));
        const available=()=>[...stocks].filter(([,v])=>!v.every(Boolean));
        const give=(key,v,at)=>{
          const stock=stocks.get(key);
          if(!stock || stock[+v])return;
          stock[+v]=true;
          by.get(key).remaining[+v]=at?'还差 '+at+' '+unit:'已出现，待领取';
        };
        if(wait!=null)give(keys[0],!!wait,0);
        for(let i=1;i<=6000;i++){
          const options=available();if(!options.length)return;
          const roll=c=>G.fixedRoll(tag,count(n)+i-1,c);
          const chance=rate();
          const hit=roll(channel)<chance;
          rate(hit);
          if(!hit)continue;
          const [key,owned]=options[Math.floor(roll(channel+1)*options.length)];
          give(key,owned[0]||(!owned[1]&&roll(channel+(wait===undefined?2:1))<(M.SHINY_FIRST??0.1)),i);
        }
        for(const [k,p] of available())p.forEach((got,i)=>{if(!got)by.get(k).remaining[i]='6000 次内未中'});
      }
      // Use native chance getters to honour version-specific pity thresholds.
      const counter=(bucket,key,get)=>hit=>{
        if(hit===undefined)return get();
        bucket[key]=hit?0:count(bucket[key])+1;
      };
      for(const d of M.DROPS||[]){
        const tag=d.tag||d.gem;
        pool([].concat(d.gem),'gem:'+tag,m.n?.[tag],'场有效击败',0,
          counter(m.nd??={},tag,()=>M.dropChance?.(d)??d.rate));
      }
      for(const {gem:k} of M.SPOTS||[]){
        const wait=m.wait?.[k]??(m.spot?.key===k?+!!m.spot.shiny:null);
        pool([k],'spot:'+k,m.q?.[k],'次地点判定',0,counter(m.qd??={},k,()=>M.spotChance?.(k)??M.SPOT_RATE),wait);
        const delta=count(s.stats?.battles)-Number(m.qb?.[k]);
        if(by.has(k)&&delta>=0&&delta<M.SPOT_GAP&&wait==null)by.get(k).cool=M.SPOT_GAP-delta;
      }
      const u=s.under||{},geo=cfg.UNDERGROUND?.MEGA_STONES;
      if(geo){
        let dry=Number.isFinite(u.stoneDry)?u.stoneDry:geo.KEYS.some(k=>by.get(k)?.owned.some(Boolean))?0:count(u.opened?.[4]);
        pool(geo.KEYS,'geode4',u.opened?.[4],'个至尊晶洞',20,hit=>{
          if(hit!==undefined)dry=hit?0:dry+1;
          const p=geo.PITY;
          return Math.min(1,geo.RATE+(p?Math.max(0,dry+2-p.FROM)*p.STEP:0));
        });
      }
      for(const raid of C?.RAIDS||[]){
        const key=raid.key,g=by.get(key);if(!g)continue;
        const cfgR=cfg.MEGA_CHAPTER, n=count(m.r?.[key]), own=g.owned.slice();
        const dry=(m.dry??={})[key]??={n,s:Math.floor(n*cfgR.SHINY)};
        if(raid.shiny&&!own[0])g.remaining[0]='剧情领取';
        for(let i=1;i<=6000&&!own.every(Boolean)&&!(raid.shiny&&own[1]);i++){
          const roll=ch=>G.fixedRoll('mraid:'+key,n+i-1,ch);
          const v=+(!!raid.shiny||own[0]||roll(0)<cfgR.SHINY),field=v?'s':'n';
          if(own[v])continue;
          if(roll(1)<(C.gemChance?.(key,!!v)??raid.gem??cfgR.GEM)){
            g.remaining[v]='还差 '+i+' 场胜利';own[v]=true;
          }else dry[field]=count(dry[field])+1;
        }
      }
      const gifts=s.adv?.gifts||{};
      for(const [key,ch,flag,once,starter] of [
        ['mawilite',86,'gem-mawile','mega-mawile'],['tyranitarite',95,'gem-tyranitar','mega-tyranitar'],
        ['lucarionite',89,'gem-lucario'],...['venusaurite','charizardite-x','charizardite-y','blastoisinite'].map((k,i)=>[k,85,'gem-kanto-kalos',null,[1,4,4,7][i]])
      ]){
        const g=by.get(key);
        if(g&&!g.owned[0]&&s.adv?.unlocked>=ch&&!gifts[flag]&&!(once&&gifts[once])&&(!starter||+gifts['starter-kanto-kalos']===starter))
          g.gift=starter===4?'普通另可领取 1 次剧情奖励（X/Y 二选一），领取后重算':'普通另可领取 1 次剧情奖励，领取后重算';
      }
      return info;
    });
  }
  globalThis.PCPForecast={family,mega};
})();
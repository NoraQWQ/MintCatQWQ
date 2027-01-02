// PokeCatch Tools (PokeCatch 工具箱), original author SeaL773: https://github.com/SeaL773/pokecatch-tools
// You may use, copy, modify, share and sell this script under the MIT License below. Every copy and every modified
// version must keep the copyright notice and the license text; please also name the original author with a link to
// the repository above. If it helps you, a star on GitHub is appreciated.
// 原作者 SeaL773，原版见上方链接。本脚本按下面的 MIT 许可证开源，可以使用、复制、修改、转发和出售；任何副本和改版都
// 必须保留版权声明和许可证全文，也请注明原作者并附上原版链接。觉得好用的话，请到 GitHub 给原作者点个 Star。
//
// MIT License
//
// Copyright (c) 2026 SeaL773
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
(()=>{
"use strict";
let NS,port;
const original=Object.freeze;
function restore(){if(Object.freeze===watch) Object.freeze=original}
function watch(value){
  const result=original(value);
  try{
  if(!NS && result && typeof result==='object' && Object.hasOwn(result,'Game') &&
    Object.hasOwn(result,'Adventure') && Object.hasOwn(result,'Underground') &&
    Object.hasOwn(result,'STORY') && result.Game && result.Underground){
    NS=result;restore();
  }}catch{}
  return result;
}
Object.freeze=watch;
setTimeout(restore,90000);
const store={
  get(k,f){try{return JSON.parse(localStorage.getItem('pcp-mine-'+k))??f}catch{return f}},
  set(k,v){try{localStorage.setItem('pcp-mine-'+k,JSON.stringify(v))}catch{}}
};
function pair(e){
 if(e.origin!==location.origin||e.source!==window||e.data?.type!=='pcp-mine-port'||!e.ports?.[0])return;
 window.removeEventListener('message',pair);
 port=e.ports[0];
 port.onmessage=async({data:m})=>{
   if(m.poolIdle){
     if(ugJob?.saveJson)ugJob.needsSync=true;
     return;
   }
   if(m.simReply){
     const cb=ugSbPending.get(m.simReply);
     if(cb&&m.proofProgress&&ugJob){
       const p=m.proofProgress;
       if(p.sync){
         const frac=Math.max(0,Math.min(1,(p.done||0)/Math.max(1,p.total||1)));
         ugJob.pct=Math.max(ugJob.pct||1,2+frac*6);
         ugJob.stage=p.stage||'对照原生战斗，校验逐层记录';
         return;
       }
       if(p.front){
         const cap=ugJob.scope.verify==='sample'?70:90;
         const span=cap-8;
         const ranges={seed:[0,.22],price:[.22,.82],fill:[.82,.98],solve:[.98,1]};
         const [a,b]=ranges[p.phase]||[0,1];
         const frac=Math.max(0,Math.min(1,(p.done||0)/Math.max(1,p.total||1)));
         ugJob.pct=Math.max(ugJob.pct||8,8+span*(a+(b-a)*frac));
         if(Number.isFinite(p.played))ugJob.sims=p.played;
         if(Number.isFinite(p.hits))ugJob.hits=p.hits;
         const detail=p.total>0?'（'+Math.min(p.done||0,p.total)+'/'+p.total+'）':'';
         ugJob.stage=(p.phase==='seed'?'试算初始队伍，拟合楼层':p.phase==='fill'?'补全待抽矿道分支':p.phase==='solve'?'整理最优路线':ugJob.scope.mode==='points'?'按积分分配队伍':'比较稀缺队员与起点')+detail;
         return;
       }
       if(p.paused){
         ugJob.pausing=true;
         ugJob.autoPaused=!!p.automatic;
         ugJob.searchStats=readStats(p.result,p);
         await holdPlan(ugJob,p.result);return;
       }
       ugJob.ready=!!p.ready;
       if(p.path&&ugJob.describeDeep)ugJob.planHint=ugJob.describeDeep(p.path);
       ugJob.searchStats=readStats(p,p);
       ugJob.stage='正在验证候选排程';
       return;
     }
     if(cb){ugSbPending.delete(m.simReply);cb(m)}return;
   }
   const {id,op,day}=m;
   if(!['status','stop','daily','trade','benchmark','pause','resume','dailyBoss','eliteHistory','friends','cloudState','monNames','towerEggs','spriteMeta'].includes(op))return;
   let data;
   try {
     if(!nativeReady())throw Error('等待游戏载入，请刷新游戏页后再试。');
        if(op==="trade"){port.postMessage({id,data:tradeInfo(m)});return}
        if(op==="cloudState"){port.postMessage({id,data:{ok:true,eggServer:!!NS.Cloud?.eggServer,signedIn:!!(NS.Cloud?.user||NS.Cloud?.friends?.isTest)}});return}
        if(op==="towerEggs"){port.postMessage({id,data:towerEggsInfo()});return}
        if(op==="spriteMeta"){
          const sb=NS.SPRITE_BOUNDS||{},bounds=[];
          for(const [k,v] of Object.entries(sb)){
            const mm=/^assets\/pokemon\/(\d+)\.png$/.exec(k);
            if(mm&&Array.isArray(v)&&v.length>=4)bounds.push(+mm[1],v[0],v[1],v[2],v[3]);
          }
          port.postMessage({id,data:{ok:true,rev:typeof NS.ICON_REV==='string'?NS.ICON_REV:'',bounds}});return;
        }
        if(op==="eliteHistory"){
          const zone=Number(m.zoneId),L=NS.LegendZones,data={};
          if(Number.isSafeInteger(zone)&&L?.get(zone)&&L.histOf)for(let t=0;t<=6;t++){
            const recent=(L.histOf(zone,t)||[]).filter(x=>Array.isArray(x.u)&&x.n>0).slice().sort((a,b)=>b.at-a.at);
            if(recent.length)data[t]=recent.slice(0,30).map(x=>({u:x.u.slice(0,6).map(String),n:+x.n,w:+x.w}));
          }
          port.postMessage({id,data});return;
        }
        if(op==="monNames"){
          const ids=Array.isArray(m.ids)?m.ids:[];
          const names={};
          for(const id of ids)if(NS.Game?.DEX?.[id]?.name)names[id]=String(NS.Game.DEX[id].name);
          port.postMessage({id,data:{ok:true,names}});return;
        }
        if(op==="friends"){port.postMessage({id,data:await friendsInfo(m)});return}
        monitor();
        if(op==='benchmark'){port.postMessage({id,data:ugResults.daily?.benchmark||null});return}
        if(op==='pause'&&ugJob?.scope.verify==='sample'&&!ugJob.paused&&!ugJob.pausing){
          ugJob.pausing=true;
          if(ugJob.verifying)port.postMessage({proofControl:'pause'});
          else await holdPlan(ugJob);
        }
        if(op==='resume'&&ugJob?.paused){
          const job=ugJob;
          if(job.valid()){
            job.startedAt+=Date.now()-job.paused;
            job.paused=0;job.pausing=false;job.autoPaused=false;notice='';
            job.scope.autoPause=m.autoPause!==false;
            if(job.verifying)port.postMessage({proofControl:'resume',autoPause:job.scope.autoPause});
            job.release?.();job.gate=job.release=null;
          }
        }
        if(op==='dailyBoss'){
          if(m.mode==='world_boss'){
            const w=NS.WorldBoss, state=w?.state?.(), trio=w?.trio?.(state);
            port.postMessage({id,data:{day:String(state?.n||0),types:trio||[],type:state?.second?.type||'',hp:trio?w.trioHp?.(state):null}});
            return;
          }
          const a=m.mode==='bloc'?NS.BlocBoss:NS.CandyRun;
          if(!a)throw Error('请手动选择今日目标');
          const current=()=>{const d=a.today?.();return d&&(!a.dayKey||d.day===a.dayKey())?d:null};
          if(!current()&&!a.isLocal?.())try{await a.loadDay?.()}catch{}
          const last=m.mode==='bloc'&&NS.Game.S.bloc?.last;
          const d=current()||(last&&last.day===a.dayKey?.()?last:null);
          if(!d){port.postMessage({id,data:{day:String(a.dayKey?.()||'')}});return}
          port.postMessage({id,data:{day:String(d.day),type:String(d.type||''),boss:Number(d.boss)||0,taste:String(d.taste||'')}});
          return;
        }
        if(op==='stop'&&ugJob){notice=ugJob.preview?'已结束验证，保留当前方案。':'已停止计算。';stopSearch(ugJob)}
        const scanDepth=clampScan(m.scanDepth);
        const quality=[-1,0,1,2,3,4].includes(m.quality)?m.quality:4;
        const type=[...new Set(String(m.type||'').split(',').filter(x=>Object.hasOwn(NS.TYPES||{},x)))].sort().join(',');
        const speed=m.goal==='supreme'&&m.strategy==='speed';
        const until=null,verify=!speed&&m.verify==='sample'?'sample':'off';
        // Display length does not change the roster, today's quota or a completed plan.
        const scanTrips=Number.isInteger(m.scanTrips)&&m.scanTrips>=5&&m.scanTrips<=50?m.scanTrips:10;
        const cutoff=speed&&/^([01]\d|2[0-3]):[0-5]\d$/.test(m.cutoff)?m.cutoff:'23:00';
        const mode=speed?'speed':m.strategy==='points'?'points':'price',mu=mode==='price'&&m.mu===true;
        const rawMuL=Number(m.muLegend);
        const muLegend=Number.isFinite(rawMuL)?Math.round(Math.max(.1,Math.min(10,rawMuL))*10)/10:1;
        const muMs=mu?Math.round(36000000/muLegend):0;
        const weights=[2000,100,100,0,0,0].map((x,k)=>Number.isInteger(m.weights?.[k])?Math.max(0,Math.min(99999,m.weights[k])):x);
        const scope={scanDepth,scanTrips,quality,type,until,verify,mode,mu,muLegend,muMs,weights,autoPause:m.autoPause!==false,stamp:JSON.stringify([quality,type,scanDepth,until,verify,mode,mu,mu?muLegend:1,weights])};
        scope.goal=m.goal==='supreme'?'supreme':quality===-1&&!type?'balanced':'pick';scope.stamp+=scope.goal;
        if(speed){scope.cutoff=cutoff;scope.stamp+=cutoff}
        if(op==='daily'&&ugOpen()){
          const rawKeeps=Array.isArray(m.keeps)?m.keeps:(m.keep?[m.keep]:[]);
          if(rawKeeps.length&&scope.goal==='supreme')scope.keeps=rawKeeps;
          void startSearch(op,{...scope,tomorrow:m.tomorrow===true});
        }
        data=snapshot(typeof day==='string'?day:'',scope,m.force!==false||op!=='status');

   }catch(error){data={error:error.message||'请先在游戏中打开地下通道。'}}
   port.postMessage({id,data});
 };
 port.postMessage({ready:true});
}
window.addEventListener('message',pair);

  const ADV=()=>NS?.Game?.S?.adv;
  const trainerKey=()=>{const trainer=NS?.Game?.S?.trainer;return trainer?trainer.since+':'+trainer.id:'';};
  const shinyBase=region=>Math.max(0,Math.min(1,Number(NS.Game.shinyRate(region))||0));
  // ---------- Underground (game v0.6.1) ----------
  // Dispatch advances the sequence. The next tunnel is drawn only then.
  // Local replays cannot know a remote seed. Never call send, recall or collect.
  const UGC = () => NS.CONFIG?.UNDERGROUND;
  const UG_GEODES = ['common', 'uncommon', 'rare', 'legendary', 'mega'];
  const ugOpen = () => { try { return (ADV()?.badges || []).includes(UGC().OPEN_BADGE); } catch { return false; } };
  // The Supreme Geode (the Mega Geode before v0.6.2) drops only while Mega Evolution is open in the game (Mega.open, a pure getter)
  const ugMegaOpen = () => { try { return !!NS.Mega?.open?.(); } catch { return false; } };
  // S.under as the game reads it today: on a new day (midnight in Paris) the count and who went start over, which the
  // game writes only on its next look
  function ugState() {
    const C = UGC(), G = NS.Game, U = G?.S?.under;
    if (!C || !U || typeof U !== 'object' || Array.isArray(U)) return null;
    let day;
    try { day = NS.Underground.dayKey(G.time()); } catch { return null; }
    const fresh = U.day !== day, extra = Math.min(Math.max(0, Math.floor(+U.extra || 0)), C.SLOT_BUY.length);
    const slots = Array.isArray(U.slots) ? U.slots.filter((s) => s && typeof s === 'object') : [];
    const perDay = C.PER_BOUGHT.reduce((sum, x, i) => sum + (i < extra ? x : 0), C.PER_DAY), sent = fresh ? 0 : Math.max(0, +U.sent || 0);
    // Mirror Underground.deepest/starts without invoking its save migration or day reset.
    // v0.6.34 preserves the old record in top even when the new best is zero.
    const deepest = Math.max(0, +U.top || 0, +U.best || 0);
    const best = U.rec || !NS.Underground.deepest ? +U.best || 0 : 0;
    const starts = [1, ...(C.START_FLOORS || []).filter(f => f <= deepest)];
    return {
      C, U, day, slots, perDay, sent, left: Math.max(0, perDay - sent), used: fresh ? {} : U.used || {},
      best, deepest, starts, miles: U.miles || {},
      bayCount: Math.max(C.SLOTS + extra, slots.length, ...slots.map((s) => (Number.isInteger(s.bay) ? s.bay : -1) + 1)),
    };
  }
  function nextDay(st){
    if(!st||st.left!==0)return null;
    const reset=NS.Underground.dayEnds(NS.Game.time());
    const day=NS.Underground.dayKey(reset), deadline=NS.Underground.dayEnds(reset);
    if(!Number.isFinite(reset)||day===st.day||!(deadline>reset))return null;
    // All previous teams must be collected before the first new departure.
    let anchor=reset;
    const known=new Set(NS.Game.S.mons.map(m=>m.uid)),returning=[];
    for(const slot of st.slots){
      if(!NS.Underground.progress(slot)?.done){
        if(!Number.isFinite(slot.end))return null;
        anchor=Math.max(anchor,slot.end);
      }
      for(const m of slot.mons||[])if(m?.uid&&!m.lent&&!known.has(m.uid)){
        known.add(m.uid);returning.push(m);
      }
    }
    return {...st,day,reset,deadline,anchor,returning,used:{},sent:0,left:st.perDay};
  }
  const ugTheme = (key) => UGC().THEMES.find((x) => x.key === key) || null;
  // Each bay with its expedition and the tunnel its next one gets when that is known: the game draws again a free bay's
  // tunnel that a busy bay, or a free one before it, already shows
  function ugBays(st) {
    const next = st.U.next || {}, at = (b) => st.slots.find((s) => s.bay === b) || null, shown = (b) => at(b)?.theme || next[b] || null;
    const all = Array.from({ length: st.bayCount }, (_, b) => b);
    return all.map((b) => {
      const slot = at(b), key = ugTheme(next[b]) ? next[b] : null;
      const redraw = !slot && key != null && all.some((m) => m !== b && shown(m) === key && (at(m) || m < b));
      let prog = null;
      if (slot?.res) { try { prog = NS.Underground.progress(slot); } catch {} }
      return { bay: b, slot, prog, next: redraw ? null : key };
    });
  }
  // Price a single manual draw, without calling the game's mutating reroll.
  // Equal sets of earlier draws have identical exclusion rules downstream.
  function refreshOdds(st){
    const keys=st.C.THEMES.map(t=>t.key),bays=ugBays(st);
    const idle=bays.filter(b=>!b.slot),busy=bays.filter(b=>b.slot);
    const enabled=Number(st.C.THEME_REROLL)>0&&typeof NS.Underground.rerollThemes==='function';
    const fresh=st.U.day!==st.day;
    const cost=enabled?st.C.THEME_REROLL*(1+(fresh?0:+st.U.rr||0)):0;
    const balance=Number(NS.Underground.shards?.()??NS.Game.S.items?.['event-shard'])||0;
    const out={enabled,cost,balance,possible:[],bays:[],ready:false};
    if(!enabled||!idle.length||idle.some(b=>!b.next)||keys.length>30)return out;
    const bit=t=>keys.includes(t)?1<<keys.indexOf(t):0;
    const mask=list=>list.reduce((a,t)=>a|bit(t),0);
    const active=mask(busy.map(b=>b.slot.theme)),queued=mask(busy.map(b=>b.next));
    const old=mask(idle.map(b=>b.next)),all=(1<<keys.length)-1;
    let states=new Map([[0,1]]);
    for(const b of idle){
      const after=new Map(),probs=keys.map(()=>0);
      const seen=mask(st.U.seen?.[b.bay]||[]);
      for(const [drawn,p] of states){
        const bans=[bit(b.next),active|drawn,old,seen,queued];
        let choices=0;
        while(!choices){choices=all&~bans.reduce((a,v)=>a|v,0);bans.pop()}
        const share=p/keys.filter((_,i)=>choices&(1<<i)).length;
        for(let i=0;i<keys.length;i++)if(choices&(1<<i)){
          probs[i]+=share;
          const next=drawn|(1<<i);
          after.set(next,(after.get(next)||0)+share);
        }
      }
      states=after;
      const options=keys.flatMap((key,i)=>probs[i]?[{key,name:labelTheme(key),p:probs[i]}]:[]).sort((a,b)=>b.p-a.p);
      out.bays.push({bay:b.bay,options});
    }
    out.possible=[...new Set(out.bays.flatMap(b=>b.options.map(x=>x.key)))];
    out.chances=out.possible.map(key=>({key,name:labelTheme(key),p:[...states].reduce((a,[draw,p])=>a+((draw&bit(key))?p:0),0)})).sort((a,b)=>b.p-a.p);
    out.rrToday=fresh?0:(+st.U.rr||0);
    out.unitCost=Number(st.C.THEME_REROLL)||20;
    out.spentToday=out.unitCost*out.rrToday*(out.rrToday+1)/2;
    out.idleCount=idle.length;
    out.bayCount=bays.length;
    out.ready=true;
    return out;
  }
  // Exact multi-roll hitting-time & quadratic shard-cost estimator mirroring
  // Underground.rerollThemes (including per-bay seen[] non-repeating cycle).
  function rollStats(st,targetKeys,opts={}){
    const keys=st.C.THEMES.map(t=>t.key),K=keys.length;
    const unitCost=Number(st.C.THEME_REROLL)||20;
    const fresh=st.reset||st.U.day!==st.day;
    const rrStart=Math.max(0,Math.floor(opts.rrStart??(fresh?0:(+st.U.rr||0))));
    const bit=t=>{const idx=keys.indexOf(t);return idx>=0?(1<<idx):0};
    const mask=list=>list.reduce((a,t)=>a|bit(t),0);
    const targetMask=mask(targetKeys||[]),allMask=(1<<K)-1;
    const targetCount=keys.filter((_,i)=>targetMask&(1<<i)).length;
    const costFor=m=>m<=0?0:Math.round(unitCost*(rrStart*m+m*(m+1)/2));
    if(!targetMask||K>30)return {p1:0,avgRolls:0,p90Rolls:0,maxRolls:0,avgCost:0,maxCost:0,naturalHit:0,expectedRolls:0,expectedCost:0,impossible:true};
    const comb=(n,r)=>{if(r<0||r>n)return 0;let v=1;for(let i=1;i<=r;i++)v=v*(n-r+i)/i;return v};
    const hypIdle=opts.hypotheticalIdle>0?Math.min(K-1,Math.floor(opts.hypotheticalIdle)):0;
    let idleCount=0,activeMask=0,queuedMask=0,curInit=[],seenInit=[],naturalHit=0,p1=0;
    if(hypIdle){
      idleCount=hypIdle;
      const missP=comb(K-targetCount,idleCount)/Math.max(1,comb(K,idleCount));
      naturalHit=Math.max(0,Math.min(1,1-missP));
      // Conditioned on missing naturally on idleCount distinct bays, compute exact 1st-roll hit prob
      // via deterministic trials below (and record p1 from step===1 frequency + exact analytic approx).
    }else{
      const bays=ugBays(st),idle=bays.filter(b=>!b.slot),busy=bays.filter(b=>b.slot);
      if(!idle.length||idle.some(b=>!b.next))return {p1:0,avgRolls:0,p90Rolls:0,maxRolls:0,avgCost:0,maxCost:0,naturalHit:0,expectedRolls:0,expectedCost:0,impossible:true};
      idleCount=idle.length;
      activeMask=mask(busy.map(b=>b.slot.theme));
      queuedMask=mask(busy.map(b=>b.next));
      curInit=idle.map(b=>keys.indexOf(b.next));
      seenInit=idle.map(b=>mask(st.U.seen?.[b.bay]||[]));
      if(curInit.some(idx=>idx>=0&&(targetMask&(1<<idx)))){
        return {alreadyHit:true,p1:1,avgRolls:0,p90Rolls:0,maxRolls:0,avgCost:0,maxCost:0,naturalHit:1,expectedRolls:0,expectedCost:0,idleCount};
      }
      if(!(targetMask&~activeMask)){
        return {impossible:true,blockedByBusy:true,p1:0,avgRolls:0,p90Rolls:0,maxRolls:0,avgCost:0,maxCost:0,naturalHit:0,expectedRolls:0,expectedCost:0,idleCount};
      }
      // Exact 1st-roll DP for current idle bays
      const oldMask=mask(idle.map(b=>b.next));
      let states=new Map([[0,1]]);
      for(let idx=0;idx<idle.length;idx++){
        const after=new Map();
        const oldBit=curInit[idx]>=0?(1<<curInit[idx]):0;
        for(const [drawn,p] of states){
          const bans=[oldBit,activeMask|drawn,oldMask,seenInit[idx],queuedMask];
          let choices=0;
          while(!choices){choices=allMask&~bans.reduce((a,v)=>a|v,0);bans.pop()}
          let cnt=0;for(let k=0;k<K;k++)if(choices&(1<<k))cnt++;
          const share=p/cnt;
          for(let k=0;k<K;k++)if(choices&(1<<k)){
            const nxt=drawn|(1<<k);
            after.set(nxt,(after.get(nxt)||0)+share);
          }
        }
        states=after;
      }
      for(const [drawn,p] of states)if(drawn&targetMask)p1+=p;
    }
    // Seeded deterministic PRNG (Mulberry32) for exact multi-roll seen[] cycle statistics
    let seed=((rrStart*2654435761)^(targetMask*1597334677)^(idleCount*374761393)^(activeMask*668265263))>>>0;
    const rng=()=>{seed=(seed+0x6d2b79f5)>>>0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
    const trials=800,samples=[],nonTarget=[];
    if(hypIdle)for(let k=0;k<K;k++)if(!(targetMask&(1<<k)))nonTarget.push(k);
    let sumRolls=0,sumCost=0,hit1=0,maxRolls=0;
    for(let tr=0;tr<trials;tr++){
      let cur,seen;
      if(hypIdle){
        if(nonTarget.length<idleCount){samples.push(0);continue}
        const pool=nonTarget.slice();
        cur=[];
        for(let i=0;i<idleCount;i++){
          const pick=Math.floor(rng()*pool.length);
          cur.push(pool[pick]);pool.splice(pick,1);
        }
        seen=Array(idleCount).fill(0);
      }else{
        cur=curInit.slice();seen=seenInit.slice();
      }
      let rolls=24;
      for(let step=1;step<=24;step++){
        let oldAll=0;
        for(const c of cur)if(c>=0)oldAll|=(1<<c);
        let drawn=0;
        const nextCur=cur.slice();
        for(let idx=0;idx<idleCount;idx++){
          const oldBit=cur[idx]>=0?(1<<cur[idx]):0;
          const bans=[oldBit,activeMask|drawn,oldAll,seen[idx],queuedMask];
          let choices=0;
          while(!choices){
            let bMask=0;for(const bm of bans)bMask|=bm;
            choices=allMask&~bMask;bans.pop();
          }
          let cnt=0;for(let k=0;k<K;k++)if(choices&(1<<k))cnt++;
          let pick=Math.floor(rng()*cnt),va=0;
          for(let k=0;k<K;k++)if(choices&(1<<k)){if(pick===0){va=k;break}pick--}
          const vaBit=1<<va;
          seen[idx]=(seen[idx]&vaBit)?oldBit:(seen[idx]|oldBit);
          nextCur[idx]=va;
          drawn|=vaBit;
        }
        cur=nextCur;
        if(drawn&targetMask){rolls=step;break}
      }
      if(rolls===1)hit1++;
      if(rolls>maxRolls)maxRolls=rolls;
      sumRolls+=rolls;
      sumCost+=costFor(rolls);
      samples.push(rolls);
    }
    samples.sort((a,b)=>a-b);
    const p90Rolls=samples[Math.min(samples.length-1,Math.floor(samples.length*.9))]||maxRolls;
    const avgRolls=Math.round((sumRolls/trials)*10)/10;
    const avgCost=Math.round(sumCost/trials);
    const missFactor=hypIdle?(1-naturalHit):1;
    if(hypIdle)p1=hit1/trials;
    return {
      p1,avgRolls,p90Rolls,maxRolls,avgCost,p90Cost:costFor(p90Rolls),maxCost:costFor(maxRolls),
      naturalHit,idleCount,rrStart,
      expectedRolls:Math.round((missFactor*sumRolls/trials)*10)/10,
      expectedCost:Math.round(missFactor*sumCost/trials)
    };
  }
  // The user enters device-local wall time. Choose its occurrence in the
  // selected game day (the reset is not necessarily at local midnight).
  function dispatchLimit(reset,hhmm){
    const d=new Date(reset-1),[h,m]=hhmm.split(':').map(Number);
    d.setHours(h,m,0,0);
    if(+d>=reset)d.setDate(d.getDate()-1);
    return Math.min(reset,+d);
  }
  // What the game's loot draws from now, as Underground's own pool: items of opened regions, fossils (a region's after
  // its League only once its family is in your Pokédex), plates while Arceus is out and not had yet, the Supreme Geode
  // while Mega Evolution is open
  function ugLootPool() {
    const G = NS.Game, L = UGC().LOOT, S = G.S, U = S.under || {};
    const regionOk = (reg) => { try { return !!NS.STORY.regionUnlocked(reg, S.adv); } catch { return false; } };
    const itemOk = (id) => {
      if (id.endsWith('-stone') && !/^(fire|water|thunder|leaf|moon)-/.test(id)) return regionOk(id === 'sun-stone' ? 'johto' : 'sinnoh');
      const evos = Object.values(NS.EVOLUTIONS || {}).flatMap((list) => list.filter((e) => e.item === id));
      return !evos.length || evos.some((e) => regionOk(G.regionOfDex(e.to)));
    };
    const fam = (id) => G.famIds(id).some((m) => S.dex?.[m]);
    const fossils = Object.entries(L.FOSSILS).filter(([reg]) => regionOk(reg))
      .flatMap(([reg, list]) => list.filter(([id]) => !L.FOSSIL_AFTER?.includes(reg) || fam(id)).map(([id, lv]) => ({ id, lv, reg })));
    let arceus = false;
    try { arceus = !!NS.Underground.arceusOut(); } catch {}
    const mega = ugMegaOpen();
    const items = L.ITEMS.map((x) => ({ ...x, of: x.kind === 'item' ? (x.of || [x.id]).filter(itemOk) : x.kind === 'fossil' ? fossils : null }))
      .filter((x) => (!x.of || x.of.length) && (x.kind !== 'plate' || arceus) && (x.tier !== 4 || mega));
    const pending = new Set((Array.isArray(U.slots) ? U.slots : []).flatMap((s) => (s?.res?.loot || []).flat()).filter((x) => x?.k === 'plate').map((x) => x.type));
    const plates = Object.keys(L.PLATES).filter((p) => !U.plates?.[p] && !(G.ownsAs?.(NS.FORMS?.plateForm(p),false)??G.owns(NS.FORMS?.plateForm(p))) && !pending.has(p));
    return { items, plates };
  }
  // What a geode counts for: the shard price of the gem it opens into, a tier higher by chance as the game rolls it. A
  // plate the game already gave turns into its geode, so it counts as that geode. A Supreme Geode opens into a Supreme
  // Gem (an Opal before v0.6.2), worth its GEM_PRICE, though the counter no longer offers one since v0.6.21.
  function ugGeodeW() {
    const U = UGC();
    const prices=U.GEM_PRICE?.length>=4?U.GEM_PRICE:[100,170,340,1000];
    return [0, 1, 2, 3, 4].map((t) => {
      if (t > 3) return +prices[4] || 3*prices[3];
      let reach = 1, gems = 0;
      for (let k = t; k <= 3; k++) { const stay = k < 3 ? 1 - (+U.GEODE_UP?.[k] || 0) : 1; gems += reach * stay * (+prices[k] || 0); reach *= 1 - stay; }
      return gems;
    });
  }
  // Match the reference's half-price geode valuation. Only direct shards
  // are spendable. Keep the fractional expectation until display.
  function shardValue(loot,shards,prices){
    const gemValue=prices.reduce((n,w,i)=>n+w*.5*(loot[i]||0),0);
    return {shards,gemValue,shardEq:shards+gemValue};
  }
  // The loot of floors from..to added up as the game pays it out
  function ugTally(floors, to) {
    const sum = { money: 0, shards: 0, items: {}, geodes: [0, 0, 0, 0, 0], fossils: [], plates: [] };
    for (const list of floors.slice(0, Math.max(0, to))) {
      for (const x of list) {
        if (x.k === 'money') sum.money += x.n;
        else if (x.k === 'shards') sum.shards += x.n;
        else if (x.k === 'item') sum.items[x.id] = (sum.items[x.id] || 0) + 1;
        else if (x.k === 'geode') sum.geodes[x.t]++;
        else if (x.k === 'fossil') sum.fossils.push(x.id);
        else if (x.k === 'plate') sum.plates.push(x);
      }
    }
    return sum;
  }
  // Who is on a Candy Factory run now, by uid, read from the save as Underground.inCandy reads it (CandyRun.run() may
  // write it): the game keeps them from going
  const ugCandy = () => new Set((Array.isArray(NS.Game.S.candy?.run?.mons) ? NS.Game.S.candy.run.mons : []).map((m) => m?.src));
  // Who can go, as Underground.why has it: in your PC, party and buddy included, not on a Candy Factory run, allowed in
  // Sinnoh while the regions are apart, and not gone yet today. With their stats now and the sum of them, and how their
  // types fare in each tunnel (ugFit), which pick who goes alone first there.
  // FriendLend.offers/lock initialize and reset the live save. Project the
  // already loaded offers without calling those writers, even at day rollover.
  function ugLoans(st){
    const G=NS.Game,friends=NS.Cloud?.friends,fl=G.S.fl||{},offers=new Map();
    if(!NS.FriendLend||!Array.isArray(friends?.list)||!G.regionDone('sinnoh'))return [];
    const busy=new Set(st.reset?[]:st.slots.flatMap(s=>s.team||[]));
    const sbCap=Math.round((NS.CONFIG.SHINY_DEX?.MAX||0)*100);
    for(const f of friends.list){
      if(f?.status!=='accepted'||!f.uid||!Array.isArray(f.lend))continue;
      const points=v=>f.since&&Array.isArray(v)&&v[1]===f.since?+v[0]||0:0;
      const lv=NS.FriendGifts?.level?.((+f.pts||0)+points(fl.fp?.[f.uid])+points(f.fpIn));
      const bonus=NS.CONFIG.FRIENDS?.LOOT?.[lv-1]||0;
      for(const x of f.lend){
        if(!x?.u||!G.DEX[x.id]||G.isLegend(x.id))continue;
        const uid='f:'+f.uid+':'+x.u;
        if(busy.has(uid)||st.used[uid]||fl.day===st.day&&fl.used?.[uid])continue;
        const region=G.regionOfDex(NS.FORMS?.isMega?.(x.id)?NS.FORMS.baseOf(x.id):x.id);
        if(!region||!G.regionDone(region))continue;
        const m={uid,id:x.id,level:Math.max(1,Math.min(NS.CONFIG.MAX_LEVEL,x.level|0)),xp:0,shiny:!!x.shiny,
          lent:{from:f.uid,name:String(f.name||''),u:x.u},bonus};
        if(x.shiny&&x.sb>=0)m.sb=Math.min(x.sb|0,sbCap);
        if(x.rank>=1&&x.rank<=5)m.rank=x.rank|0;
        if(x.taste&&NS.TASTES?.valid(x.taste))m.taste=x.taste;
        offers.set(uid,m);
      }
    }
    return [...offers.values()];
  }
  function ugPool(st,rate=true) {
    const G = NS.Game, out = [], themes = st.C.THEMES.map((x) => x.key), candy = ugCandy();
    for (const mon of [...(G.S.mons||[]).filter(m=>!m?.lent),...(st.returning||[]),...ugLoans(st)]) {
      if (!mon?.uid || st.used[mon.uid] || candy.has(mon.uid)) continue;
      try { if (G.can(mon, 'region', 'sinnoh')) continue; } catch { continue; }
      if(!rate){out.push({mon});continue;}
      let stats = {};
      try { stats = G.statsOf(mon) || {}; } catch {}
      const power = Object.values(stats).reduce((s, v) => s + (+v || 0), 0);
      out.push({ mon, stats, power, fit: Object.fromEntries(themes.map((th) => [th, ugFit(mon, th)])) });
    }
    return out;
  }
  // How a Pokémon's types fare in a tunnel by the game's type chart: the wild Pokémon and guards there all share one of
  // the tunnel's types, and each side attacks with its best move, its own types getting a bonus. So: the best of its
  // types against the tunnel's, over what the tunnel's types do to it; 1 when either side's types are unknown.
  function ugFit(mon, th) {
    const chart = NS.TYPE_CHART || {}, mine = NS.Game.DEX?.[mon.id]?.types || [], theirs = ugTheme(th)?.types || [];
    if (!mine.length || !theirs.length) return 1;
    const eff = (a, d) => chart[a]?.[d] ?? 1;
    const hit = theirs.reduce((sum, d) => sum + Math.max(...mine.map((a) => eff(a, d))), 0) / theirs.length;
    const take = theirs.reduce((sum, a) => sum + mine.reduce((p, d) => p * eff(a, d), 1), 0) / theirs.length;
    return (hit + 0.5) / (take + 0.5);
  }
  const ugResults = { daily: null };
  const clampScan=n=>Number.isInteger(n)?Math.max(0,Math.min(1000,n)):420;
  let ugJob = null, ugCompleted = null;
  // A new expedition increments n even when it is collected before we poll.
  // Normal progress (including reaching the end) is not a recall or a collection.
  function expeditionKey(under){
    if(!under)return null;
    const active=(under.slots||[]).filter(Boolean).map(slot=>JSON.stringify([
      ugSlotId(slot)??[slot.bay,slot.start,slot.team],!!slot.recalled
    ])).sort();
    return JSON.stringify([trainerKey(),under.n??0,active,under.next,under.rr]);
  }
  function stopSearch(job){
    job.stop=true;
    job.release?.();
    if(job.verifying||job.front)port?.postMessage({cancelProof:true});
    if(job.preview){
      ugResults.daily=job.preview;
      ugCompleted={scope:job.scope,elapsedMs:(job.paused||Date.now())-job.startedAt};
    }
    if(ugJob===job)ugJob=null;
    lastSnapKey='';
  }
  function readStats(row,p){
    return {states:row.states,speed:p.speed,idleMs:p.idleMs,lower:row.lower.slice(0,2),upper:row.upper.slice(0,2)};
  }
  async function holdPlan(job,result){
    if(job!==ugJob||!job.pausing||job.stop)return;
    if(!job.verifying)job.gate=new Promise(resolve=>{job.release=resolve});
    try{
      job.preview=await job.report?.(result);
      if(job!==ugJob)return;
      job.paused=Date.now();
      job.pausing=false;
      lastSnapKey='';
    }catch(err){
      if(ugJob!==job)return;
      notice=err.message==='stale'?'队伍或矿道已变，请重新规划。':'无法生成暂停方案，请重新验证。';
      stopSearch(job);
    }
  }
  let ugSbSeq=0;
  const ugSbPending=new Map();
  function ugSbCall(type,data,ms){
    if(!port)return Promise.resolve({ok:false});
    return new Promise(resolve=>{
      const id=++ugSbSeq;
      const t=type==='front'||type==='proof'&&data.problem.unlimited?null:setTimeout(()=>{ugSbPending.delete(id);resolve({ok:false})},ms);
      ugSbPending.set(id,m=>{clearTimeout(t);resolve(m)});
      port.postMessage({sim:id,front:type==='front',boot:type==='pc-ch:s',proof:type==='proof',data});
    });
  }
  function simulationSave(job){
    const copy={...NS.Game.S,pcpLoans:job.loans||[]};
    if(job.future){
      copy.mons=copy.mons.concat(job.future.returning);
      copy.under={...copy.under,day:job.future.day,slots:[],used:{},sent:0};
    }
    return JSON.stringify(copy);
  }
  async function ugPrepareSandbox(job) {
    try {
      const saveJson=job.saveJson||simulationSave(job);
      const res = await ugSbCall('pc-ch:s', { saveJson,tests:job.tests||[] }, 90000);
      job.level=res?.level||0;
      job.useSandbox = !!res?.ok;
      job.workers = job.useSandbox ? Math.max(1, Number(res?.workers) || 1) : 0;
      job.sbErrors = 0;
    } catch {
      job.useSandbox = false;
      job.workers = 0;
    }
  }
  const UG_SLICE_MS = 6, UG_CONCURRENCY = 8;
  const ugPerfNow = () => (globalThis.performance && typeof performance.now === 'function' ? performance.now() : Date.now());
  let ugSliceAt = ugPerfNow();
  const ugBreatheQ = [];
  const ugBreatheCh = typeof MessageChannel === 'function' ? new MessageChannel() : null;
  if (ugBreatheCh) {
    ugBreatheCh.port1.onmessage = () => {
      ugSliceAt = ugPerfNow();
      const fns = ugBreatheQ.splice(0, ugBreatheQ.length);
      for (const fn of fns) fn();
    };
  }
  const ugBreathe = () => {
    if(ugJob?.gate)return ugJob.gate;
    const elapsed = ugPerfNow() - ugSliceAt;
    if (elapsed < UG_SLICE_MS) return Promise.resolve();
    if (!ugBreatheCh) return new Promise((resolve) => setTimeout(() => { ugSliceAt = ugPerfNow(); resolve(); }, 0));
    return new Promise((resolve) => {
      ugBreatheQ.push(resolve);
      if (ugBreatheQ.length === 1) ugBreatheCh.port2.postMessage(null);
    });
  };
  async function ugRunPool(items, fn, job, limit) {
    if (!items.length) return [];
    const effLimit = limit || (job?.useSandbox ? Math.max(4, (job.workers || 1) * 2) : UG_CONCURRENCY);
    const out = new Array(items.length);
    let nextIdx = 0;
    const workers = Math.min(effLimit, items.length);
    await Promise.all(Array.from({ length: workers }, async () => {
      while (nextIdx < items.length) {
        if(job?.gate){await job.gate;if(nextIdx>=items.length)break}
        if (job?.stop) throw new Error('stopped');
        const idx = nextIdx++;
        out[idx] = await fn(items[idx], idx);
      }
    }));
    return out;
  }
  function ugThrees(list) {
    const out = [];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) for (let c = b + 1; c < list.length; c++) out.push([list[a], list[b], list[c]]);
    return out;
  }
  // A three the game's team picker lets go together: at most one friend loan,
  // at most one Mega, at most one Arceus, no duplicate beingOf, and no teamApart
  // pair. Check mon objects directly so returning mons (not yet back in S.mons)
  // and loans follow the exact same game rules without mutating the save.
  function ugCanGo(ps){
    const seen=[], beings=new Set();
    let loans=0, megas=0, arceus=0;
    for(const {mon} of ps){
      if(!mon)return false;
      if(mon.lent&&++loans>1)return false;
      if((NS.Game.isMegaMon?.(mon)||NS.FORMS?.isMega?.(mon.id))&&++megas>1)return false;
      if(NS.Game.isArceus?.(mon.id)&&++arceus>1)return false;
      const being=NS.Game.beingOf?NS.Game.beingOf(mon):(NS.FORMS?.single?.(mon.id)||(mon.shiny?'shiny:':'mon:')+mon.id);
      if(being){
        if(beings.has(being))return false;
        beings.add(being);
      }
      for(const prev of seen){
        if(prev.uid===mon.uid)return false;
        if(NS.Game.teamApart?.(prev,mon))return false;
      }
      seen.push(mon);
    }
    return true;
  }

  let ugXrayCache = { key: '', data: null };
  function ugXrayLoot(runN, start, maxFloor, lootPool, rollCache, choices) {
    const G = NS.Game, U = UGC(), L = U.LOOT;
    const items = lootPool.items;
    const plates = [...lootPool.plates];
    const bonus = (Number(U.START_BONUS?.[start]) || 1) * (Number(U.LOOT_MULT) || 1);
    const megaOpen = ugMegaOpen();
    const guardEvery = Number(U.GUARD_EVERY??10);
    const wallRolls = Number(L.WALL_ROLLS) || 0;
    const guardRolls = Number(L.GUARD_ROLLS) || 0;
    const bandOf = (f) => NS.Underground.bandOf(f);
    const goods=dayZero(),candyIds=["exp-candy-s","exp-candy-m","exp-candy-xl","exp-candy-big","rare-candy"];
    const supremeFloors = [];
    const legendFloors = [];
    let other=0,shards=0,firstGem=0;
    function pool(band,guard){
      const key=band*2+Number(guard);
      if(choices[key])return choices[key];
      // Guard weights replace wall weights and must be normalized separately.
      const list=[],weights=[];let total=0;
      for(const item of items){
        const w=(guard&&item.g?item.g:item.w)[band];
        if(w>0&&(!guard||item.guard)&&(item.tier!==4||megaOpen)){
          list.push(item);weights.push(w);total+=w;
        }
      }
      return choices[key]={list,weights,total};
    }
    for (let fl = start; fl <= maxFloor; fl++) {
      let seq = 0;
      const rolls=rollCache[fl]??=[];const rng=()=>{const k=seq++;return rolls[k]??=G.fixedRoll('under',runN+':'+fl,k)};
      const band=(choices.bands??=[])[fl]??=bandOf(fl);
      rng(); // fight money
      const doRolls = (isGuard, count) => {
        for (let i = 0; i < count; i++) {
          for (let rep = 0; rep < (rng() < bonus - 1 ? 2 : 1); rep++) {
            const {list,weights,total}=pool(band,isGuard);
            if(!list.length)continue;
            let r=rng()*total,j=0;
            while(j<list.length-1&&(r-=weights[j])>=0)j++;
            const picked=list[j];
            if (picked.kind === 'item' || picked.kind === 'fossil') {
              const p=rng(),id=picked.of?.[Math.floor(p*picked.of.length)]??picked.id,idx=candyIds.indexOf(id);
              if(idx>=0)goods[idx+5]++;else other++;
            } else if (picked.kind === 'shards') {
              shards+=(L.SHARDS[band]||0)*(isGuard?L.GUARD_MULT:1);
            } else if (picked.kind === 'geode') {
              goods[picked.tier]++;
              firstGem||=fl;
              if (picked.tier === 4 && megaOpen) supremeFloors.push(fl);
              else if (picked.tier === 3) legendFloors.push(fl);
            } else if (picked.kind === 'plate') {
              if (!plates.length) continue;
              // The choice of plate depends on the tunnel. Only its count
              // and the number of draws affect subsequent geode rolls.
              rng();plates.pop();other++;
              if(list.some(x=>x.kind==='geode'))rng();
            }
          }
        }
      };
      doRolls(false, wallRolls);
      if (guardEvery && fl % guardEvery === 0) {
        const qty=(L.GUARD_SHARDS[band]||0)*bonus;
        shards+=Math.floor(qty)+Number(rng()<qty%1);
        doRolls(true, guardRolls);
      }
    }
    return { goods,other,shards,firstGem,supremeFloors, legendFloors };
  }
  function ugXray(st, wantDepth, count) {
    const baseRunN = Number.isInteger(st.U?.n) && st.U.n >= 0 ? st.U.n : 0;
    const starts = st.starts;
    const scanDepth=clampScan(wantDepth);
    const megaOpen = ugMegaOpen() ? 1 : 0;
    const lootPool = ugLootPool();
    const cacheKey = JSON.stringify([UGC().LOOT.BANDS,UGC().LOOT_MULT,UGC().START_BONUS,lootPool.plates,lootPool.items.map(x=>[x.kind,x.id,x.of,x.w,x.g,x.tier,x.guard])])+`${trainerKey()}|${baseRunN}|${scanDepth}|${starts.join(',')}|${megaOpen}|${st.left}`;
    // Keep the longest computed prefix. Switching between the plan and the
    // preview must neither truncate today's search nor reroll earlier trips.
    const trips = ugXrayCache.key === cacheKey ? ugXrayCache.data : [];
    for (let offset = trips.length; offset < count; offset++) {
      const runN = baseRunN + offset;
      const byStart = [],rollCache=[],choices=[];
      let bestOpt = null;
      for (const s of starts) {
        const res = ugXrayLoot(runN, s, scanDepth, lootPool,rollCache,choices);
        const opt = {
          start: s,
          goods:res.goods,other:res.other,shards:res.shards,firstGem:res.firstGem,supreme: res.supremeFloors.length,
          supremeFloors: res.supremeFloors,
          legend: res.legendFloors.length,firstLegend:res.legendFloors[0],
        };
        byStart.push(opt);
        if(!bestOpt||dayCmp(startScore(opt),startScore(bestOpt))<0)bestOpt=opt;
      }
      trips.push({
        offset,
        runN,
        bestStart: bestOpt?.start ?? starts[0],
        supreme: bestOpt?.supreme || 0,
        supremeFloors: bestOpt?.supremeFloors || [],
        legend: bestOpt?.legend || 0,
        byStart,
      });
    }
    ugXrayCache = { key: cacheKey, data: trips };
    return { baseRunN, scanDepth, trips: trips.slice(0,count) };
  }
  const ugMatches = (result, scope) => !!result && result.scope.stamp===scope.stamp;
  // ---- Mining record: every expedition by the game day it left on, and each team's deepest ----
  // An expedition counts once it is over (back, or recalled), by its id, with the floors the game credits it as it is
  // collected (ugSettled). It is kept as a run under the game day it left on (Underground.dayKey: days turn at midnight
  // Paris time, as the day's expeditions do) with its Pokémon, floors, tunnel, start floor and time, the last
  // UG_LOG_RUNS of them; and its Pokémon as a team (by their uids, in any order, for this trainer) keep that team's
  // deepest floor, with the tunnel, start floor and day of that run, and how many times the team went. Collecting takes
  // it out of its bay, so it is read on each look and once more just before the game's Collect button acts. A record
  // from before runs were kept starts them from each team's deepest run.
  const UG_LOG_TEAMS = 40, UG_LOG_SEEN = 50, UG_LOG_RUNS = 300;
  // The game day of a time, '' while the game cannot tell
  const ugDayOf = (ms) => { try { const d = NS.Underground.dayKey(ms); return typeof d === 'string' ? d : ''; } catch { return ''; } };
  function ugLogOf(v) {
    const ok = !!v && typeof v === 'object' && Array.isArray(v.teams) && Array.isArray(v.seen), int = (x, min) => Number.isInteger(x) && x >= min;
    const str = (x) => (typeof x === 'string' ? x : ''), monsOk = (ms) => Array.isArray(ms) && ms.length > 0 && ms.every((m) => m && int(m.id, 1));
    const mons = (ms) => ms.slice(0, 3).map((m) => ({ id: m.id, s: m.s === true })), from = (x) => (int(x, 1) ? x : 1), at = (x) => (Number.isFinite(x) ? x : 0);
    // The geodes a run brought, by tier as UG_GEODES counts them; none kept for a run recorded before they were
    const geodes = (g) => (Array.isArray(g) && g.length === UG_GEODES.length && g.every((n) => int(n, 0)) ? [...g] : null);
    const teams = ok ? v.teams.filter((e) => e && typeof e.k === 'string' && monsOk(e.mons) && int(e.best, 0) && int(e.runs, 1)) : [];
    const out = {
      teams: teams.slice(0, UG_LOG_TEAMS).map((e) => ({ k: e.k, who: str(e.who), mons: mons(e.mons), best: e.best, runs: e.runs, th: str(e.th), from: from(e.from), at: at(e.at) })),
      seen: ok ? v.seen.filter((x) => typeof x === 'string').slice(-UG_LOG_SEEN) : [],
    };
    // A run read before the game is up may have no day yet: ugLogDays asks again
    const runs = !ok ? [] : Array.isArray(v.runs) ? v.runs.filter((r) => r && typeof r.k === 'string' && monsOk(r.mons) && int(r.floors, 0))
      : out.teams.filter((e) => e.at > 0).sort((a, b) => a.at - b.at).map((e) => ({ d: ugDayOf(e.at), who: e.who, k: e.k, mons: e.mons, floors: e.best, th: e.th, from: e.from, at: e.at }));
    out.runs = runs.slice(-UG_LOG_RUNS).map((r) => ({ d: str(r.d), who: str(r.who), k: r.k, mons: mons(r.mons), floors: r.floors, th: str(r.th), from: from(r.from), at: at(r.at), g: geodes(r.g) }));
    return out;
  }
  let ugLog = ugLogOf(null);
  // A trainer's runs by the game day they left on, the latest day first, each day's deepest first
  function ugLogDays(who) {
    const by = new Map();
    for (const r of ugLog.runs) {
      const d = r.who === who && (r.d || ugDayOf(r.at));
      if (d) by.set(d, [...(by.get(d) || []), r]);
    }
    return [...by].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, runs]) => ({ d, runs: runs.sort((a, b) => b.floors - a.floors || a.at - b.at) }));
  }
  const ugSlotId = (s) => (s && (typeof s.id === 'string' || typeof s.id === 'number') ? String(s.id) : null);
  // How deep an expedition's result goes as Underground.collect checks it: its floors, within FLOORS and the floors it
  // has times for, cut at the first floor from its start one reached sooner after the one before than a wall allows
  // Match settlement's minimum elapsed ticks at the actual floor, including
  // the shorter walls at and beyond WALL_DEEP.FROM. at[] uses absolute floors.
  function checkedDepth(ns, r, from, cap) {
    const C = ns.CONFIG.UNDERGROUND, at = Array.isArray(r?.at) ? r.at : [];
    const top = Math.max(0, Math.min(Math.floor(+r?.floors || 0), C.FLOORS, at.length, cap ?? Infinity));
    const fastest = C.WALL_SLOW.indexOf(Math.min(...C.WALL_SLOW));
    const gap = f => Math.floor(C.FLOOR_EXTRA + ns.Underground.wallMs(fastest, from, f) / C.STEP_MS);
    let min = gap(from);
    for (let f = from; f <= top; f++) {
      if (f === C.WALL_DEEP?.FROM) min = gap(f);
      if (!(at[f - 1] - (f > from ? at[f - 2] : 0) >= min)) return f - 1;
    }
    return top;
  }
  function ugTop(s) {
    return checkedDepth(NS, s.res, Math.max(1, s.from || 1));
  }
  // The floors the game credits an expedition with as it is collected: those reached by the time it was back or
  // recalled (Underground.progress), within its checked result (ugTop). null while it is under way, for a void result
  // (the game hands the day's expedition back) and when one of its Pokémon is in the PC already (collecting gives
  // nothing then).
  function ugSettled(s) {
    const r = s?.res;
    if (!r || !Array.isArray(s.mons) || (!r.floors && r.steps > 2e5)) return null;
    const p = NS.Underground.progress(s);
    if (!p?.done || s.mons.some((m) => !m?.lent&&NS.Game.getMon(m?.uid))) return null;
    const floors = Math.min(p.floor, ugTop(s));
    return Number.isInteger(floors) && floors >= 0 ? floors : null;
  }
  // The fossils' next shiny. An expedition's fossils are revived as it is collected, in the order of its floors, each
  // taking the next number of the save's fossil count (Game.nextFossil, which counts as it reads: S.fossilN from 0).
  // fixedRoll('fossil', n) under the shiny rate of the fossil's region (Game.shinyRate: doubled once that region's
  // Pokédex is complete; no berry counts) makes it shiny, so which revival from now is the next shiny is known: for
  // each rate among the regions whose fossils can come (the loot pool's and those of the expeditions out), the highest
  // first. What the expeditions out bring back comes first, in the order they are collected: all the floors they get
  // to, those the game credits once back (none when collecting gives nothing: ugSettled).
  const FOSSIL_SCAN = 50000, fossilCache = new Map();
  function fossilShiny(st) {
    const G = NS.Game;
    if (typeof G.fixedRoll !== 'function') return null;
    const out = st.slots.flatMap((s) => {
      if (!s.res || !Array.isArray(s.res.loot)) return [];
      let floors = 0;
      try { floors = NS.Underground.progress(s)?.done ? ugSettled(s) ?? 0 : ugTop(s); } catch {}
      return s.res.loot.slice(0, floors).flat().filter((x) => x?.k === 'fossil');
    });
    let pool = [];
    try { pool = ugLootPool().items.filter((x) => x.kind === 'fossil').flatMap((x) => x.of); } catch {}
    const byRate = new Map();
    for (const reg of new Set([...pool, ...out].map((x) => x.reg))) { const r = shinyBase(reg); if (r > 0) byRate.set(r, [...(byRate.get(r) || []), reg]); }
    const n = Number.isFinite(G.S.fossilN) ? G.S.fossilN : 0, who = trainerKey();
    const groups = [...byRate].sort((a, b) => b[0] - a[0]).map(([rate, regs]) => {
      const key = `${who}|${n}|${rate}`;
      if (!fossilCache.has(key)) {
        let k = null;
        try { for (let i = 0; i < FOSSIL_SCAN; i++) if (G.fixedRoll('fossil', n + i) < rate) { k = i + 1; break; } } catch {}
        if (fossilCache.size > 30) fossilCache.clear();
        fossilCache.set(key, k);
      }
      return { rate, regs, k: fossilCache.get(key) };
    }).filter((x) => x.k);
    return groups.length ? { n, out: out.length, groups } : null;
  }
  // The geodes an expedition pays out as collecting it does (Underground.collect): those of the floors it is credited
  // with, and each plate of a kind you have already as a geode of its tier; Mega ones only while Mega Evolution is open
  function ugGeodesOf(s, floors) {
    const G = NS.Game, U = G.S.under || {}, sum = ugTally(Array.isArray(s.res?.loot) ? s.res.loot : [], floors), g = [...sum.geodes];
    for (const p of sum.plates) if (U.plates?.[p.type] || G.owns(NS.FORMS?.plateForm(p.type))) g[p.t]++;
    if (!ugMegaOpen()) g[4] = 0;
    return g;
  }
  function ugRecord() {
    const slots = NS?.Game?.S?.under?.slots;
    if (!Array.isArray(slots)) return;
    const over = [];
    for (const s of slots) {
      const id = ugSlotId(s);
      if (!id || ugLog.seen.includes(id)) continue;
      let floors = null;
      try { floors = ugSettled(s); } catch {}
      if (floors != null) over.push({ s, id, floors });
    }
    if (!over.length) return;
    ugLog = ugLogOf(store.get('ugLog-'+trainerKey(), null));   // another tab may have written it since
    const who = trainerKey();
    let changed = false;
    for (const { s, id, floors } of over) {
      const mons = s.mons.filter((m) => m && m.uid != null && Number.isInteger(m.id) && m.id > 0).slice(0, 3);
      if (ugLog.seen.includes(id) || !mons.length) continue;
      const k = mons.map((m) => String(m.uid)).sort().join('|');
      let e = ugLog.teams.find((x) => x.k === k && x.who === who);
      if (!e) ugLog.teams.push((e = { k, who, mons: [], best: -1, runs: 0, th: '', from: 1, at: 0 }));
      e.mons = mons.map((m) => ({ id: m.id, s: !!m.shiny }));
      e.runs++;
      const run = { th: typeof s.theme === 'string' ? s.theme : '', from: Math.max(1, Math.floor(+s.from || 1)), at: Number.isFinite(+s.start) && +s.start > 0 ? +s.start : 0 };
      if (floors > e.best) Object.assign(e, { best: floors, ...run });
      let g = null;
      try { g = ugGeodesOf(s, floors); } catch {}
      ugLog.runs.push({ d: ugDayOf(run.at || undefined), who, k, mons: e.mons, floors, ...run, g });
      ugLog.seen.push(id);
      changed = true;
    }
    if (!changed) return;
    ugLog.teams.sort((a, b) => b.best - a.best);
    ugLog = { teams: ugLog.teams.slice(0, UG_LOG_TEAMS), seen: ugLog.seen.slice(-UG_LOG_SEEN), runs: ugLog.runs.slice(-UG_LOG_RUNS) };
    store.set('ugLog-'+trainerKey(), ugLog);
  }

  const themeLabels={flooded:'水淹洞窟',volcanic:'火山洞窟',crystal:'晶石洞窟',dark:'幽暗洞窟',ancient:'古代洞窟',galleries:'矿坑通道'};
  const labelTheme=key=>{
    if(!key)return '待抽取';
    const name=ugTheme(key)?.name;
    const translated=name&&NS._t?.(name);
    const icon={flooded:'🌊',volcanic:'🌋',crystal:'💎',dark:'🌑',ancient:'🏛️',galleries:'⛏️',lush:'🌿',industrial:'⚡',frozen:'❄️',ossuary:'🦴',hideout:'🥊',meteor:'☄️'}[key];
    return (icon?icon+' ':'')+(translated&&translated!==name?translated:themeLabels[key]||name||key);
  };
  const monName=m=>(NS.Game.DEX?.[m.id]?.name||'#'+m.id)+(m.lent?'（借自 '+(m.lent.name?.split('#')[0]||'好友')+(m.bonus?' · +'+Math.round(100*m.bonus)+'%':'')+'）':'');
  const monInfo=mon=>({id:mon.id,name:monName(mon),shiny:!!(mon.shiny??mon.s),level:mon.level,rank:mon.rank||0,lent:mon.lent?{name:String(mon.lent.name||'').split('#')[0],bonus:mon.bonus||0}:null});
  async function friendsInfo(req={}){
    const cloud=NS.Cloud,fr=cloud?.friends,fg=NS.FriendGifts,fl=NS.FriendLend;
    const signedIn=!!(cloud?.user||fr?.isTest);
    let refreshed=false,refreshErr='';
    if(req.refresh&&signedIn&&typeof fr?.refresh==='function'){
      try{
        const r=await fr.refresh();
        if(r?.error)refreshErr=String(r.error);
        else refreshed=true;
      }catch(err){refreshErr=err?.message||'刷新失败'}
    }
    const list=Array.isArray(fr?.list)?fr.list:[];
    const accepted=list.filter(f=>f&&f.status==='accepted');
    const incomingReqs=list.filter(f=>f&&f.incoming).length;
    const outgoingReqs=list.filter(f=>f&&f.status==='pending'&&!f.incoming).length;
    const levels=Array.isArray(NS.CONFIG?.FRIENDS?.LEVELS)?NS.CONFIG.FRIENDS.LEVELS:[1,15,40,80];
    const levelNames=['好朋友','超级朋友','极好朋友','最好的朋友'];
    let notes={};
    try{
      const allNotes=JSON.parse(localStorage.getItem('pokecatch-friend-notes')||'{}');
      const uidKey=cloud?.user?.id||'local';
      if(allNotes&&typeof allNotes[uidKey]==='object'&&allNotes[uidKey])notes=allNotes[uidKey];
    }catch{}
    let todayParis='',resetMins=0;
    try{
      const now=Date.now();
      todayParis=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
      const hm=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now).split(':').map(Number);
      resetMins=Math.max(1,24*60-(hm[0]*60+hm[1]));
    }catch{}
    const sentToday=typeof fg?.sentToday==='function'?!!fg.sentToday():(NS.Game?.S?.fgDay===todayParis&&!!todayParis);
    const friends=accepted.map(f=>{
      const pts=typeof fg?.ptsOf==='function'?Number(fg.ptsOf(f))||0:(typeof fl?.total==='function'?Number(fl.total(f))||0:+f.pts||0);
      const level=typeof fg?.level==='function'?Number(fg.level(pts))||0:levels.filter(x=>pts>=x).length;
      const nextTarget=levels.find(x=>pts<x)??null;
      const nextNeed=nextTarget==null?null:nextTarget-pts;
      const rawName=String(f.name||'???');
      const [baseName,inlineTag]=rawName.split('#');
      const tag=String(f.tag||inlineTag||'');
      const gday=!!f.gday,gout=!!f.gout,gin=!!f.gin,gsoon=!!f.gsoon;
      const gn=gin?Math.max(1,Number(f.gn)||1):0;
      const canSend=typeof fg?.canSend==='function'?!!fg.canSend(f):!gday;
      return {
        uid:String(f.uid||''),
        name:baseName||rawName,
        tag,
        note:typeof notes[f.uid]==='string'?notes[f.uid]:'',
        pts,level,nextTarget,nextNeed,
        gday,gout,canSend,gin,gn,gsoon,
        seen:f.seen||null,
        lendCount:Array.isArray(f.lend)?f.lend.length:0,
        color:typeof f.color==='string'?f.color:''
      };
    });
    return {
      ok:true,signedIn,loaded:!!fr?.loaded,refreshed,refreshErr,
      sentToday,todayParis,resetMins,levels,levelNames,
      incomingReqs,outgoingReqs,friends
    };
  }
  function towerEggsInfo(){
    const G=NS.Game,T=NS.Tower;
    if(!G?.S?.trainer)throw Error('未读到训练家信息，请进入游戏后刷新。');
    if(!T||typeof T.eggList!=='function'||typeof G.fixedRoll!=='function')throw Error('当前游戏版本未提供对战塔异色蛋计算。');
    const cloneSave=JSON.parse(JSON.stringify(G.S));
    const zhName=id=>G.DEX?.[id]?.name||('#'+id);
    const regOf=id=>{try{return G.regionOfDex?.(id)||''}catch{return ''}};
    const eggServer=!!NS.Cloud?.eggServer;
    let out=null;
    G.sandbox(cloneSave,()=>{
      const S=G.S;
      const unlocked=!!T.unlocked?.();
      const now=G.time();
      const week=T.weekKey(now);
      const eggFloors=Array.isArray(NS.CONFIG?.TOWER?.STEPS?.EGGS)?NS.CONFIG.TOWER.STEPS.EGGS:[80,150,200];
      const bestFloor=T.best?.()?.floor||0;
      const topFloor=T.top?.()||0;
      const waitingRaw=Array.isArray(S.tower?.eggs)?S.tower.eggs.filter(e=>e&&e.w&&e.f):[];
      function inspectPool(){
        const ids=T.eggList();
        const evoTargets=new Set(Object.values(NS.EVOLUTIONS||{}).flat().map(e=>e.to));
        const openRegs=(NS.STORY?.REGIONS||[]).filter(r=>r.dex&&(r.key==='kanto'||G.regionDone?.(r.key)));
        const noEgg=new Set([...(NS.CONFIG?.PENSION?.NO_EGG||[]),...(NS.CONFIG?.ONLINE_TRADE?.QUEST||[])]);
        const Ma=(NS.POKEDEX||[]).filter(p=>G.DEX[p.id]&&!p.legendary&&!p.mythical&&!evoTargets.has(p.id)&&!noEgg.has(p.id)&&openRegs.some(r=>p.id>=r.dex[0]&&p.id<=r.dex[1])).map(p=>p.id);
        const famCache={};
        const famOf=id=>{const home=G.nativeHome(id,undefined);return famCache[home]||=G.famPool(home,true)};
        const Is=Ma.filter(id=>!G.isDup({id,shiny:true},G.nativeHome(id,undefined)));
        const baseOf=id=>NS.FORMS?.baseOf?.(id)??id;
        const Zt=Is.filter(id=>!famOf(id).some(m=>baseOf(m.id)===id));
        const unownedFam=Zt.filter(id=>!famOf(id).some(m=>G.famRoot(baseOf(m.id))===G.famRoot(id)));
        const never=typeof G.neverShiny==='function'?G.neverShiny(Is):[];
        const tiers=[
          {key:'never',label:'优先：图鉴从未解锁异色',ids:never},
          {key:'family',label:'优先：未持有该家族异色',ids:unownedFam},
          {key:'species',label:'优先：未持有该种异色',ids:Zt},
          {key:'nondup',label:'优先：异色未满仓',ids:Is},
          {key:'all',label:'全部基础候选池',ids:Ma}
        ];
        const picked=tiers.find(t=>t.ids.length)||{key:'fallback',label:'默认保底',ids:[25]};
        return {ids,tierLabel:picked.label,totalBase:Ma.length};
      }
      const rollFor=(w,f,ids)=>{
        const key=w+':'+f;
        const roll=G.fixedRoll('tower',key);
        const idx=Math.floor(roll*ids.length);
        const id=ids[idx]||25;
        return {w,f,key,id,name:zhName(id),region:regOf(id),poolSize:ids.length,idx};
      };
      const initialPool=inspectPool();
      const poolItems=initialPool.ids.map(id=>({id,name:zhName(id),region:regOf(id)}));
      const waiting=[];
      for(const egg of waitingRaw){
        const curPool=inspectPool();
        const hit=rollFor(egg.w,egg.f,curPool.ids);
        waiting.push({...hit,tierLabel:curPool.tierLabel});
        try{
          const mon=G.makeMon(hit.id,NS.CONFIG.PENSION.EGG_LEVEL,{shiny:true});
          G.receive(mon,{home:G.nativeHome(hit.id,undefined)});
        }catch{}
      }
      const afterPool=inspectPool();
      const waitingByKey=new Map(waiting.map(e=>[e.key,e]));
      const paidMap=S.tower?.paid&&typeof S.tower.paid==='object'?S.tower.paid:{};
      const weekKeyAt=off=>T.weekKey(now+off*7*86400000);
      const weeks=[0,1,2,3].map(off=>{
        const w=weekKeyAt(off);
        const paidFloor=Number(paidMap[w])||0;
        return {
          offset:off,week:w,
          eggs:eggFloors.map(f=>{
            const key=w+':'+f;
            const queued=waitingByKey.get(key);
            const inBag=!!queued;
            const reached=off===0&&(bestFloor>=f||paidFloor>=f);
            const opened=!inBag&&(paidFloor>=f||(off===0&&bestFloor>=f));
            return {...(queued||rollFor(w,f,afterPool.ids)),inBag,reached,opened};
          })
        };
      });
      out={ok:true,eggServer,unlocked,week,bestFloor,topFloor,eggFloors,
        poolTier:initialPool.tierLabel,poolSize:initialPool.ids.length,
        afterPoolSize:afterPool.ids.length,totalBase:initialPool.totalBase,
        pool:poolItems,waiting,weeks};
    });
    return out;
  }
  const itemInfo=id=>NS._t?.(NS.ITEM_NAMES?.[id]||id)||id;
  const nativeReady=()=>!!NS?.Game?.S?.trainer;
  const safeTeam=team=>(team||[]).map(monInfo);
  let owner='',notice='';
  function selectOwner(){
    const current=trainerKey();
    if(current===owner)return;
    if(ugJob)stopSearch(ugJob);
    observed=null;owner=current;ugResults.daily=ugCompleted=null;notice='';
    priorSchedules=null;
    ugXrayCache={key:"",data:null};
    lastSnapKey='';
    ugLog=ugLogOf(store.get('ugLog-'+trainerKey(),null));
  }
  // Only attach a sequence number if this page saw every intervening departure.
  // Never infer it from a bay number or the order in which expeditions returned.
  let observed=null;
  function teamKey(mons){
    return JSON.stringify((mons||[]).map(m=>String(m.uid)).sort());
  }
  function shinyDexSig(){
    if(!NS.CONFIG?.SHINY_DEX?.ON||typeof NS.Game?.shinyDex!=='function')return '';
    return (NS.STORY?.REGIONS||[]).filter(r=>r?.dex).map(r=>r.key+':'+(NS.Game.shinyDex(r.key)?.step||0)).join(',');
  }
  function monShinyBonus(m){
    if(!m?.shiny)return 0;
    if(NS.CONFIG?.SHINY_DEX?.ON&&typeof NS.Game?.shinyDex==='function'){
      const base=NS.FORMS?.isMega?.(m.id)?NS.FORMS.baseOf(m.id):m.id;
      const reg=NS.Game.regionOfDex?.(base);
      return Math.round((NS.Game.shinyDex(reg)?.bonus||0)*1000);
    }
    return Math.round((m.sb>=0?m.sb/100:(NS.CONFIG?.SHINY_STAT_BONUS||0))*1000);
  }
  function crewState(mons,bonuses){
    return JSON.stringify((mons||[]).map(m=>[String(m.uid),m.id,m.level,m.rank||0,!!m.shiny,bonuses?.get(m.uid)??monShinyBonus(m),
      m.taste?.h,...['atk','def','spa','spd','spe'].map(k=>m.taste?.up?.[k]||0),
      ...(Array.isArray(m.ban)?m.ban:[])]).sort((a,b)=>a[0].localeCompare(b[0])));
  }
  function depthReason(row,slot,depth){
    const impact='以出发记录为准。';
    const r=slot.res;
    if(depth<r.floors)return '出发记录原有 '+r.floors+' 层，按楼层用时校验只计到 '+depth+' 层。';
    let timing=null;
    for(const [f,foe,at] of row.trace||[]){
      if(f>depth)break;
      const enemy=r.foes?.[f-1];
      if(foe!=null&&Number.isInteger(enemy)&&enemy!==foe)return '第 '+f+' 层的对手与计划不同。'+impact;
      if(timing==null&&Number.isFinite(r.at?.[f-1])&&r.at[f-1]!==at)timing=f;
    }
    if(timing!=null)return '第 '+timing+' 层的累计用时已与计划不同。'+impact;
    return '未查到具体原因。'+impact;
  }
  function observeDepartures(st){
    if(!st)return;
    const n=Number(st.U.n)||0;
    const next={day:st.day,n,ids:new Set(st.slots.map(ugSlotId)),notes:new Map(),pending:new Map()};
    if(observed&&observed.day===st.day&&n>=observed.n){
      const added=st.slots.filter(s=>!observed.ids.has(ugSlotId(s))).sort((a,b)=>a.start-b.start);
      const numbered=n-observed.n===added.length;
      const daily=ugResults.daily;
      for(const slot of st.slots){
        const id=ugSlotId(slot);
        if(observed.notes.has(id)){next.notes.set(id,observed.notes.get(id));continue}
        // Keep the original plan while the game finishes populating this slot.
        const j=added.indexOf(slot);
        const entry=observed.pending.get(id) || (j>=0&&daily?.day===st.day&&daily.checks
          ? {run:numbered?observed.n+j:null,checks:daily.checks,cloud:daily.cloud} : null);
        if(!entry)continue;
        const r=slot.res;
        if(!slot.mons?.length||!Number.isFinite(r?.floors)||!Array.isArray(r.at)||r.at.length<r.floors){
          next.pending.set(id,entry);
          continue;
        }
        const {run,checks}=entry;
        const team=teamKey(slot.mons);
        const matched=checks.find(c=>c.bay===slot.bay&&c.key===slot.theme&&c.team===team);
        const row=matched||checks.find(c=>c.run===run&&c.bay===slot.bay&&c.key===slot.theme);
        if(!row)continue;
        const from=slot.from||1;
        const reasons=[];
        if(run!=null&&run!==row.run)reasons.push('派遣顺序有变，原计划第 '+row.index+' 趟');
        if(row.start!==from)reasons.push('起点由 '+row.start+' 层变为 '+from+' 层');
        const depth=ugTop(slot);
        if(row.team!==team)reasons.push('实际队员与计划不同');
        else if(depth!==row.depth){
          if(row.shinyDex!=null&&row.shinyDex!==shinyDexSig())reasons.push('地区异色图鉴加成有变化');
          if(row.crew&&row.crew!==crewState(slot.mons))reasons.push('队员的形态或培养状态有变化');
          if(row.order&&row.order!==JSON.stringify(slot.mons.map(m=>String(m.uid))))reasons.push('队员相同，排列顺序有变化');
        }
        if(run==null)reasons.push('未连续观察到全部派遣，无法核对序号');
        if(depth!==row.depth&&run===row.run&&row.team===team&&row.start===from){
          if(entry.cloud)reasons.push('联网派遣可能使用了服务器随机值');
          reasons.push(depthReason(row,slot,depth));
        }
        next.notes.set(ugSlotId(slot),{planned:row.depth,why:reasons.join(' · ')});
      }
    }
    observed=next;
  }
  function monitor(){
    if(!nativeReady())return;
    selectOwner();
    if(ugJob?.scope.verify==='sample'&&ugJob.valid&&!ugJob.valid()){
      notice='队伍已派遣、召回或收回，本次验证已结束。请重新规划。';
      stopSearch(ugJob);
    }
    ugRecord();
    if(ugOpen())observeDepartures(ugState());
  }
  setInterval(()=>{try{monitor();}catch{}},5000);
  document.addEventListener('click',event=>{
    if(event.target instanceof Element&&event.target.closest('#ug-root [data-ug-take]')){
      try{monitor();}catch{}
    }
  },true);
  // World offers use the current game's delay function. Never call WorldTrade.day,
  // shinyLeft, roadLastUid or pension here: these getters can initialize save fields.
  function tradeWindow(delay,max,jitter){
    if(delay==null||delay>max)return {chance:0};
    if(!Number.isFinite(delay)||delay<0||!(max>0)||!(jitter>=0&&jitter<=1))return {chance:null};
    const min=delay*(1-jitter),high=delay*(1+jitter);
    return {min,high,delay,chance:min>=max?0:high<=max?1:(max-min)/(high-min)};
  }
  // Per-request cache. WorldTrade.speed is a read-only, hourly market multiplier.
  function tradeMarket(W,c,now){
    const modern=Array.isArray(c?.SHINY_TICK),hasDemand=typeof W?.shinyDemand==='function',hour=3600000,cache=new Map(),rates=new Map();
    const pick=(v,d)=>(Array.isArray(v)?v[d??2]:v)||0;
    function speed(at){
      const key=Math.floor(at/hour);
      if(!rates.has(key)){
        const v=Number(W?.speed?.(at));
        rates.set(key,v>0&&Number.isFinite(v)?v:NaN);
      }
      return rates.get(key);
    }
    const life=c?.SHINY_LIFE||c?.MAX*(pick(c?.SHINY_SLOW,2)||1),level=W?.moodLevel?.(now);
    const info=modern?{level,life,speed:speed(now)||null,next:speed((Math.floor(now/hour)+1)*hour)||null}:null;
    // Reproduce the game's per-listing match draw, without modifying a live offer.
    function draw(id,round){
      let h=2166136261;
      for(const ch of id+':'+round)h=Math.imul(h^ch.charCodeAt(0),16777619);
      h^=h>>>15;h=Math.imul(h,2246822507);h^=h>>>13;
      return (h>>>0)/4294967296;
    }
    function rounds(p,first,actual){
      const last=p.expires-300000,target=p.tt?p.at+p.tt*60000:Infinity;
      let at=p.at,miss=1,elapsed=0;
      for(let i=0;i<1000;i++){
        at+=(i===0&&first||p.tx)*60000/speed(at);
        if(!Number.isFinite(at))return null;
        if(p.sure&&at>Math.min(last,target)){
          const end=Math.min(last,target);
          return {ready:Math.round(end),chance:1,wait:elapsed+miss*(end-p.at)/60000,count:i};
        }
        if(at>last)return {ready:0,chance:1-miss,wait:elapsed+miss*(p.expires-p.at)/60000,count:i};
        const prob=Math.max(p.tp,(p.tf??p.tp)*(p.tr??0)**i)*(at>target?p.ta??1:1);
        if(!Number.isFinite(prob))return null;
        if(actual&&draw(p.id,i)<prob)return {ready:Math.round(at),count:i+1};
        elapsed+=miss*prob*(at-p.at)/60000;
        miss*=1-prob;
      }
      return null;
    }
    function posted(n,mystPool){
      if(!n.world&&!n.tx&&!n.myst)return n;
      if(n.no===true)return {...n,ready:0};
      if(n.ready>0){
        if(n.no==null&&n.ask!=null){
          const mood=W?.mood?.(n.ready);
          if(!Number.isFinite(mood)||!Number.isFinite(n.roll))return {...n,ready:null};
          if(n.roll>=Math.min(.95,n.ask*mood))return {...n,ready:0};
        }
        return n;
      }
      if(!n.mon?.shiny||(!modern&&n.tx==null))return n;
      if(n.myst){
        // The game advances the matching cursor in place. Only advance a copy.
        if(!n.id||!n.at||!n.expires||!W?.mystTick)return {...n,ready:null};
        const copy={...n,mon:{...n.mon},forecast:true};
        try{
          let pool;
          W.mystTick(copy,copy.expires,()=>pool??=mystPool(copy.mon));
          return {...copy,ready:copy.no===true?0:copy.ready||null};
        }catch{return {...n,ready:null}}
      }
      if(!n.tx||!n.id||!n.at||!n.expires||n.tp==null)return {...n,ready:null};
      const hit=rounds(n,n.t0,true);
      return {...n,ready:hit?.ready??null,rounds:hit?.count};
    }
    function estimate(delay,rank=false,demand=null){
      if(!modern)return tradeWindow(delay,c.MAX,c.JITTER);
      if(delay==null||(!hasDemand&&delay>c.MAX))return {chance:0,demand:0};
      const d=hasDemand?Number(demand):(delay<=5?3:delay<=20?2:1);
      if(!Number.isInteger(d)||d<=0)return {chance:0,demand:0};
      const tx=c.SHINY_TICK[d];
      if(!tx)return {chance:0,demand:d};
      if(!info.speed||!life||!Number.isFinite(delay))return {chance:null,demand:d};
      const base=Math.max(pick(c.SHINY_MIN,d),delay*(pick(c.SHINY_SLOW,d)||1));
      const first=rank?Math.round(base*10)/10:base,key=d+':'+first;
      if(cache.has(key))return cache.get(key);
      const tp=(Array.isArray(c.SHINY_TICK_P)?c.SHINY_TICK_P[d]:c.SHINY_TICK_P)||0;
      const p={at:now,expires:now+life*60000,tx,tp,tf:c.SHINY_TICK_FIRST?.[d]??tp,tr:c.SHINY_TICK_DECAY||0,
        sure:!!c.SHINY_SURE?.[d],tt:c.SHINY_TARGET?.[d]||0,ta:c.SHINY_AFTER??1};
      let chance=0,wait=0;
      const samples=rank?32:128;
      // Integrate the unknown first-round jitter. Later checks use the market at each interval.
      for(let j=0;j<samples;j++){
        const result=rounds(p,first*(1+c.JITTER*((2*j+1)/samples-1)),false);
        if(!result)return {chance:null,demand:d};
        chance+=result.chance;wait+=result.wait;
      }
      const data={chance:p.sure?1:Math.min(.999999,chance/samples),delay:wait/samples,demand:d,sure:p.sure};
      cache.set(key,data);return data;
    }
    return {info,posted,estimate};
  }

  function tradeInfo(input){
    const G=NS.Game,S=G.S,W=NS.WorldTrade,c=NS.CONFIG?.WORLD_TRADE;
    const world=!!(c?.ON&&W?.delayMin);
    const max=Number(c?.MAX),jitter=Number(c?.JITTER),now=NS.Clock?.steady?.()??Date.now();
    const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}),today=fmt.format(new Date(now));
    const tier=id=>Math.min(2,G.tierIndex(id)),caps=W?.caps?.()||[];
    const left=caps.map((limit,i)=>Math.max(0,limit-(S.worldDay?.d===today?Number(S.worldDay?.ns?.[i])||0:0)));
    const name=id=>G.DEX[id]?.name||'#'+id;
    const shiny=input.shiny!==false,want=Number(input.want),link=!!S.link;
    const openRegions=new Set(NS.STORY.REGIONS.filter(r=>r.open&&r.dex).map(r=>G.regionOfDex(r.dex[0])));
    function mystPool(mon){
      const owned=new Set([...S.mons,...(S.pension?.mons||[]).map(x=>x.mon),...G.underMons(),mon]
        .filter(m=>m?.shiny).map(m=>m.id));
      const base=id=>NS.FORMS?.baseOf?.(id)??id;
      for(const id of [...owned])owned.add(base(id));
      const family=new Set(owned);
      for(const id of owned){
        for(let p=G.PREVO[id]?.from;p!=null;p=G.PREVO[p]?.from)family.add(p);
        for(let kids=G.familyKids(id);kids.length===1;kids=G.familyKids(kids[0]))family.add(kids[0]);
      }
      const idx=G.tierIndex(mon.id);
      const pool=Object.keys(G.DEX).map(Number).filter(id=>{
        const t=G.DEX[id];
        return id<10000&&id!==mon.id&&base(id)===id&&G.tierIndex(id)===idx&&openRegions.has(G.regionOfDex(id))&&
          !t.legendary&&!t.mythical&&!t.unique&&!t.mega&&G.questTrade(id,true);
      });
      const fresh=pool.filter(id=>!family.has(id));
      return fresh.length?fresh:pool;
    }
    const published=Array.isArray(S.worldOuts)?S.worldOuts.filter(Boolean):[];
    const market=tradeMarket(W,c,now),offers=published.map(n=>({...n,world:true}));
    if(S.tradeOut&&!published.some(x=>x===S.tradeOut||x.id&&x.id===S.tradeOut.id))offers.push(S.tradeOut);
    const booked=left.map(()=>0),active=[];
    // Already-due offers are handled in list order on the next game tick.
    const due=n=>Math.max(now,Number(n.ready)||Number(n.expires)||Infinity);
    for(const n of offers.map(n=>market.posted(n,mystPool)).sort((a,b)=>due(a)-due(b))){
      if(!n.mon||!!n.mon.shiny!==shiny)continue;
      const id=n.mon.id,idx=tier(id),at=Number(n.ready),end=Number(n.expires);
      const row={give:name(id),want:n.want?name(n.want):'神秘异色',id,shiny,end,ready:at,kind:'unknown',rounds:n.rounds,forecast:n.forecast};
      if(!n.sending&&n.world&&Number.isFinite(at)&&n.ready!=null&&end>0){
        if(!(at>0&&at<end))row.kind='return';
        else if(!G.DEX[n.want||n.anyId])row.kind='unknown';
        else if(shiny&&n.day&&n.day!==today)row.kind="ready";
        else if(shiny&&!n.day&&fmt.format(new Date(Math.max(now,at)))!==today)row.kind='tomorrow';
        else if(shiny&&!Number.isFinite(left[idx]))row.kind='quota';
        else if(shiny&&left[idx]<=booked[idx])row.kind=left[idx]===0?'limit':'compete';
        else{row.kind='ready';if(shiny)booked[idx]++}
        row.due=(row.kind==='return'?end:at)<=now;
      }
      active.push(row);
    }
    const occupied=offers.length,limit=Math.max(1,c?.OFFERS||1);
    const shinyOccupied=offers.filter(n=>n.mon?.shiny).length,shinyLimit=c?.SHINY_OFFERS||Infinity;
    const report={market:shiny?market.info:null,max,jitter,active,left,booked,occupied,limit,day:today,rows:[],targets:[],summary:null,
      unavailable:world?'':'当前游戏未提供世界交换的等待规则，无法估计发布前的匹配时间。'};
    if(!world)return report;
    const estimate=(m,t,rank=false)=>{
      const delay=W.delayMin(m,t);
      return shiny?market.estimate(delay,rank,typeof W.shinyDemand==='function'?W.shinyDemand(m,t):null):tradeWindow(delay,max,jitter);
    };
    const valid=t=>{
      const id=t.id;
      if(link&&!G.onSideWild(id,S.link.side))return false;
      if(!openRegions.has(G.regionOfDex(id))||t.mythical||t.legendary||t.mega||t.unique||!G.questTrade(id,shiny))return false;
      if(NS.FORMS?.baseOf?.(id)===666&&id!==666&&NS.FORMS.vivillonAll&&!NS.FORMS.vivillonAll().includes(id))return false;
      return !shiny||G.shinyTradeOk(id);
    };
    const eligible=t=>!!t&&G.tierIndex(t.id)>=0&&G.tierIndex(t.id)<3&&valid(t);
    const dex=NS.POKEDEX||Object.values(G.DEX);
    const shinyCaught=id=>{const x=S.dex?.[id];return !!(x===true||x?.shiny||x?.s)};
    const normalCaught=id=>{const x=S.dex?.[id];return !!(x===true||(x&&(x.caught>0||x.n>0)))};
    const shinyDex=new Set();
    for(const k of Object.keys(S.dex||{})){const id=+k;if(shinyCaught(id))shinyDex.add(id)}
    for(const f of NS.FORMS?.LIST||[])if(shinyCaught(f.id))shinyDex.add(f.base);
    if(NS.UNOWN?.ids?.some(shinyCaught))shinyDex.add(201);
    const heldNormal=new Set(),heldShiny=new Set();
    for(const m of (G.ownedMons?G.ownedMons():S.mons||[]))if(m&&!m.lent)(m.shiny?heldShiny:heldNormal).add(+m.id);
    const isUnlocked=id=>shiny?shinyDex.has(id):normalCaught(id);
    const isHeld=id=>shiny?heldShiny.has(id):heldNormal.has(id);
    const inScope=(id,sc)=>sc==='absent'?(isUnlocked(id)&&!isHeld(id)):sc==='missing'?!isUnlocked(id):true;
    if(input.catalog)report.targets=dex.filter(eligible).map(t=>[t.id,t.name,G.tierIndex(t.id)]);
    if(input.ranking){
      const idx=Number(input.idx);
      if(![0,1,2].includes(idx))return {error:'请选择交换档位。'};
      const side=link?S.link.side:null;
      const legal=t=>t&&G.tierIndex(t.id)===idx&&(!link||G.onSideWild(t.id,side));
      const rankScope=input.scope||(input.missing?'missing':'all');
      const targets=dex.filter(t=>legal(t)&&valid(t)&&(input.specific?t.id===+input.specific:inScope(t.id,rankScope)));
      const donors=dex.filter(t=>legal(t)&&openRegions.has(G.regionOfDex(t.id))&&!t.mega&&!t.unique&&!t.legendary&&!t.mythical&&
        G.questTrade(t.id,shiny)&&(!shiny||G.shinyTradeOk(t.id)&&!NS.CONFIG?.TRADE?.NO_SHINY?.includes(t.id)));
      const owned=new Set(S.mons.filter(m=>!!m.shiny===shiny).map(m=>m.id));
      const ranks=[];
      for(const p of donors){
        const m={id:p.id,level:100,ivs:null,shiny};
        let chance=0,certain=0,wait=0,total=0;
        for(const t of targets){
          if(t.id===m.id)continue;
          const r=estimate(m,t.id,true);
          if(r.chance==null)return {error:"市场规则暂不可用，无法估算排行。"};
          chance+=r.chance;certain+=Number(r.chance===1);wait+=r.delay??(report.market?.life||max)+1;total++;
        }
        if(total)ranks.push({id:p.id,name:name(p.id),owned:owned.has(p.id),chance:chance/total,certain,total,wait:wait/total});
      }
      ranks.sort((a,b)=>b.chance-a.chance||b.certain/b.total-a.certain/a.total||a.wait-b.wait||a.id-b.id);
      return {ranks,n:targets.length,idx,shiny};
    }
    const scope=input.scope==='absent'?'absent':'missing';
    const tierWarn=idx=>{
      if(shiny&&c.SHINY_ONLINE===false&&NS.Cloud?.user)return '当前模式暂未开放在线异色交换。';
      if(report.market&&!market.info.speed)return '市场速度暂不可读，无法计算分轮匹配。';
      if(occupied>=limit||(shiny&&shinyOccupied>=shinyLimit))return shiny&&shinyOccupied>=shinyLimit&&occupied<limit?'异色交换栏位已满，请先等现有异色交换结算。':'交换栏位已满，请先等现有交换结算。';
      if(shiny&&left[idx]===0)return '今日这一档的异色额度已用完。';
      if(shiny&&left[idx]<=Math.max(booked[idx],offers.filter(n=>n.mon?.shiny&&tier(n.mon.id)===idx&&(!n.day||n.day===today)).length))return '同档挂单正在等待结算，可能先用完异色额度。';
      if(shiny&&left[idx]==null)return '当前无法确认这一档的异色额度。';
      return '';
    };
    const road=(S.road?.length?S.road:S.team||[]).map(uid=>G.getMon(uid)).filter(m=>m&&m.hp>0);
    const last=road.length===1?road[0].uid:null;
    const poolByTier=[[],[],[]],blocksByTier=[new Map(),new Map(),new Map()];
    for(const m of S.mons||[]){
      if(!m?.uid||!G.DEX[m.id]||!!m.shiny!==shiny)continue;
      const idx=G.tierIndex(m.id);
      if(idx<0||idx>2)continue;
      const side=G.groupOf(m.reg);
      const blocked=G.tradeBlock(m,{last})||(link&&!G.onSideWild(m.id,side)?'不在同一地区组':null);
      if(blocked){blocksByTier[idx].set(blocked,(blocksByTier[idx].get(blocked)||0)+1);continue}
      const fee=Math.round(G.tradeFee(m)/2),money=G.walletMoney(side),ivs=Object.values(m.ivs||{});
      poolByTier[idx].push({
        mon:m,side,base:{...monInfo(m),id:m.id,fee,short:Math.max(0,fee-money),
          iv:ivs.length?Math.round(ivs.reduce((a,b)=>a+b,0)/ivs.length*10)/10:null,team:(S.team||[]).includes(m.uid)}
      });
    }
    const cmpDonor=(a,b)=>Number(!!a.short)-Number(!!b.short)||(b.chance??-1)-(a.chance??-1)||
      (a.delay??Infinity)-(b.delay??Infinity)||a.rank-b.rank||a.id-b.id;
    const tierTargets=[[],[],[]];
    for(const t of dex)if(eligible(t))tierTargets[G.tierIndex(t.id)].push(t);
    const groups=[0,1,2].map(idx=>{
      const allT=tierTargets[idx];
      const missingList=allT.filter(t=>inScope(t.id,'missing'));
      const absentList=allT.filter(t=>inScope(t.id,'absent'));
      const list=scope==='absent'?absentList:missingList;
      const donors=poolByTier[idx];
      const items=[];
      let certainTargets=0,affordableTargets=0;
      for(const t of list){
        let best=null,bestMon=null,certain=0,total=0;
        for(const d of donors){
          if(d.base.id===t.id)continue;
          if(link&&!G.onSideWild(t.id,d.side))continue;
          const r=estimate(d.mon,t.id,true);
          const cand={...d.base,...r};
          total++;
          if(cand.chance===1&&!cand.short)certain++;
          if(!best||cmpDonor(cand,best)<0){best=cand;bestMon=d.mon}
        }
        if(best&&bestMon){
          const exact=estimate(bestMon,t.id,false);
          best={...best,...exact};
        }
        if(certain>0)certainTargets++;
        if(best&&!best.short&&best.chance>0)affordableTargets++;
        items.push({want:t.id,name:t.name,idx,shiny,best,certain,total});
      }
      items.sort((a,b)=>Number(!(a.best&&!a.best.short))-Number(!(b.best&&!b.best.short))||
        (b.best?.chance??-1)-(a.best?.chance??-1)||b.certain-a.certain||
        (a.best?.delay??Infinity)-(b.best?.delay??Infinity)||a.want-b.want);
      return {
        idx,scope,warn:tierWarn(idx),
        counts:{missing:missingList.length,absent:absentList.length},
        donors:donors.length,certainTargets,affordableTargets,
        blocks:[...blocksByTier[idx]],items
      };
    });
    let detail=null;
    if(want&&eligible(G.DEX[want])){
      const idx=G.tierIndex(want),blocks=new Map(blocksByTier[idx]),rows=[];
      for(const d of poolByTier[idx]){
        if(d.base.id===want)continue;
        if(link&&!G.onSideWild(want,d.side)){blocks.set('不在同一地区组',(blocks.get('不在同一地区组')||0)+1);continue}
        rows.push({...d.base,...estimate(d.mon,want,false)});
      }
      rows.sort(cmpDonor);
      detail={summary:{name:name(want),want,idx,shiny},warn:tierWarn(idx),blocks:[...blocks],rows,idx};
    }
    report.scope=scope;
    report.groups=groups;
    report.detail=detail;
    if(detail)Object.assign(report,detail);
    return report;
  }
  function dayRewards(ns, r, from, cap) {
    const floors = Math.max(0, Math.floor(+r.floors || 0));
    const G=ns.Game, C=ns.CONFIG.UNDERGROUND, U=G.S.under;
    const candies=['exp-candy-s','exp-candy-m','exp-candy-xl','exp-candy-big','rare-candy'];
    const at=r.at||[],depth=checkedDepth(ns,r,from,cap);
    const loot=Array(10).fill(0),mega=!!ns.Mega?.open?.();
    const supremeFloors=[];
    let other=0,shards=0;
    for(let f=from;f<=depth;f++){
      for(const e of r.loot?.[f-1]||[]){
        if(e.k==='shards'){shards+=Number(e.n)||0;continue}
        let i=-1;
        if(e.k==='geode'||e.k==='plate'&&(U.plates?.[e.type]||ns.FORMS?.plateForm&&G.owns?.(ns.FORMS.plateForm(e.type))))i=e.t;
        if(e.k==='item'){const k=candies.indexOf(e.id);if(k>=0)i=k+5}
        if(i>=0&&i<10&&(i!==4||mega)){loot[i]++;if(i===4)supremeFloors.push(f)}
        else if(e.k==="item"||e.k==="fossil"||e.k==="plate")other++;
      }
    }
    const duration=(Math.max(r.end??0,at.at(-1)??r.steps??0)+1)*C.STEP_MS;
    return {floors,depth,loot,other,shards,duration,supremeFloors,
      supreme:loot[4],legend:loot[3],invalid:!floors&&r.steps>200000};
  }
  // One vector for five geode tiers, S/M/XL/big and Rare Candy.
  const dayZero=()=>Array(10).fill(0);
  const dayAdd=(a,b)=>a.map((v,k)=>v+b[k]);
  // Opening rolls advance independently by source tier, never by bay or floor.
  function gemForecast(st){
    const U=st.U,g=NS.Game,pools=NS.Underground.gemKinds(),seq=[0,1,2,3,4].map(t=>(+U.opened?.[t]||0)+(+U.geodes?.[t]||0));
    const cache=seq.map(()=>new Map());
    function at(t,k){
      if(cache[t].has(k))return cache[t].get(k);
      const roll=c=>g.fixedRoll('geode'+t,k,c);
      let dest=t;
      while(dest<3&&roll(dest)<st.C.GEODE_UP[dest])dest++;
      while(dest&&!pools[dest]?.length)dest--;
      const pool=pools[dest]||[],key=pool[Math.floor(roll(9)*pool.length)];
      const item={t,n:k+1,type:key?NS.Underground.gemType(key):'',to:key?+key.split(':')[1]:t};
      cache[t].set(k,item);return item;
    }
    function list(counts,cursor=seq){
      const out=[];
      for(let t=4;t>=0;t--)for(let j=0;j<Math.floor(counts[t]||0);j++)out.push(at(t,cursor[t]+j));
      return out;
    }
    function step(counts){for(let i=0;i<5;i++)seq[i]+=Math.floor(counts[i]||0)}
    const active=new Map();
    for(const slot of [...st.slots].filter(s=>s.res).sort((a,b)=>a.end-b.end||a.bay-b.bay)){
      const depth=ugTop(slot),p=NS.Underground.progress(slot);
      const cap=slot.recalled?Math.min(depth,p?.floor||0):depth;
      const counts=ugGeodesOf(slot,cap),items=list(counts);
      active.set(slot.bay,items);step(counts);
    }
    return {at,list,step,seq,active};
  }
  function gemGoal(scope,fx){
    if(scope.goal!=='pick')return scope.goal;
    const {quality,type}=scope,offset=fx.seq.slice(),prefix=offset.map(()=>[0]);
    const selected=new Set(type.split(','));
    return {quality,type,prefix,score(a){
      let hits=0,total=0;
      for(let i=0;i<5;i++){
        if(quality!==-1&&quality!==i)continue;
        const n=Math.max(0,a[i]||0);total+=n;
        if(!type){hits+=n;continue}
        const row=prefix[i];
        while(row.length<=Math.ceil(n))row.push(row.at(-1)+Number(selected.has(fx.at(i,offset[i]+row.length-1).type)));
        const k=Math.floor(n);hits+=row[k]+(n-k)*((row[k+1]??row[k])-row[k]);
      }
      return [hits,total];
    }};
  }
  function xrayForecast(st,scope,fx){
    const raw=ugXray(st,scope.scanDepth,scope.scanTrips??10);
    const prices=ugGeodeW();
    const trips=raw.trips.map(t=>{
      const g=gemGoal(scope,fx);
      const byStart=t.byStart.map(x=>({...x,types:fx.list(x.goods),...shardValue(x.goods,x.shards,prices)}));
      const top=g==='supreme'?byStart.find(x=>x.start===t.bestStart):
        [...byStart].sort((a,b)=>dayCmp(startScore(a,g),startScore(b,g))||b.start-a.start)[0];
      fx.step(top.goods);
      const index=st.perDay-st.left+t.offset, dayOffset=Math.floor(index/st.perDay);
      return {...t,...top,byStart,bestStart:top.start,isToday:dayOffset===0,dayOffset,dayIndex:index%st.perDay+1};
    });
    const u=UGC(),l=u.LOOT,items=ugLootPool().items;
    const bands=l.BANDS.map((from,b)=>{
      function odds(guard){
        let total=0,top=0;
        for(const x of items){
          if(guard&&!x.guard)continue;
          const w=Number((guard&&x.g?x.g:x.w)[b])||0;
          total+=w;if(x.kind==='geode'&&x.tier===4)top+=w;
        }
        return total?top/total:0;
      }
      return {from,wall:odds(false),guard:odds(true)};
    }).filter(x=>x.from>=200);
    return {...raw,trips,bands};
  }
  // Compare tiers lexicographically. A lower tier can never buy back a
  // missing higher tier. Compare expected counts before rounding for display.
  function dayScore(a,goal,other=0){
    const sweets=dayCandy(a);
    const tiers=[a[4],a[3],a[2],a[1],a[0],sweets+other,sweets];
    if(goal?.weights){const [u,l,c,r=0,f=0,b=0]=goal.weights;return [a[4]*u+a[3]*l+a[9]*c+a[2]*r+a[1]*f+a[0]*b,a[4],a[3],a[9],...tiers]}
    if(goal?.score)return [...goal.score(a),...tiers];
    if(goal==='balanced')return [a[0]+a[1]+a[2]+a[3]+a[4]+sweets,...tiers];
    return tiers;
  }
  const startScore=(opt,goal)=>dayScore(opt.goods,goal,opt.other);
  const rewardScore=(res,goal)=>dayScore(res.loot,goal,res.other);
  function dayCmp(a,b){
    for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>1e-7)return b[i]-a[i];
    return 0;
  }
  const dayCandy=a=>a.slice(5,10).reduce((n,x)=>n+x,0);
  // A final team/start substitution must retain the valuable drops in each
  // reachable tunnel, including the ones hidden by an unchanged daily mean.
  const keepsRare=(old,next,both)=>next[4]+1e-9>=old[4]&&(!both||next[3]+1e-9>=old[3]);
  function dayPreserves(before,after,keys,both){
    if(!keepsRare(before.loot,after.loot,both)||after.sure<before.sure)return false;
    for(const key of before.th){
      const loot=before.entry.samples.get(key)?.loot;
      if(!keys.includes(key)&&loot&&(loot[4]||both&&loot[3]))return false;
    }
    for(const key of keys){
      const old=before.entry.samples.get(key),fresh=after.entry.samples.get(key);
      if(old&&(!fresh||!keepsRare(old.loot,fresh.loot,both)))return false;
    }
    return true;
  }
  const scheduleScore=(x,goal)=>x.score||rewardScore(x,goal);
  function routeCmp(a,b,goal){
    const adjust=x=>{const s=scheduleScore(x,goal);return goal?.muMs?[s[0],s[1]-(x.durationTotal??x.steps?.reduce((s,r)=>s+r.duration,0)??0)/goal.muMs,...s.slice(2)]:s};
    const gain=dayCmp(adjust(a),adjust(b));
    if(gain)return gain;
    // When the day's yield is equal, prefer reliable, productive runs.
    return b.sure-a.sure||b.legendMin-a.legendMin||
      dayCmp([a.productive,a.useful],[b.productive,b.useful])||a.missed-b.missed||
      a.finish-b.finish||a.idle-b.idle||a.time-b.time||a.power-b.power||a.uncertain-b.uncertain;
  }
  const timedCmp=(a,b)=>routeCmp(a,b,'supreme');
  // Retain the original high-yield route as a candidate. Only after matching
  // both top tiers do we prefer a secured double and fewer empty trips.
  function coverageCmp(a,b){
    for(const k of [4,3])if(Math.abs(a.loot[k]-b.loot[k])>1e-7)return b.loot[k]-a.loot[k];
    return b.pairs-a.pairs||(Math.abs(a.productive-b.productive)>1e-7?b.productive-a.productive:routeCmp(a,b,'supreme'));
  }
  let priorSchedules=null;
  // Keep cross-dispatch results separate from per-plan proof inputs.
  let reuse={key:'',samples:new Map()};
  function canShorten(base,next,goal){
    return next.steps.length===base.steps.length&&next.finish<=base.finish&&
      next.sure>=base.sure&&next.legendMin>=base.legendMin&&next.useful+1e-7>=base.useful&&
      next.missed<=base.missed+1e-7&&dayCmp(rewardScore(next,goal),rewardScore(base,goal))<=0;
  }
  function dayUpgrade(base,alternative,goal){
    if(alternative.steps.length!==base.steps.length||alternative.sure<base.sure||
      alternative.loot[4]+1e-9<base.loot[4]||routeCmp(alternative,base,goal)>0)return false;
    return alternative.steps.every((step,i)=>step.bay===base.steps[i].bay&&dayPreserves(base.steps[i],step,step.th,false));
  }

  function dayKey(st,scope,dispatchOnly=false){
    if(!st)return '';
    return JSON.stringify([trainerKey(),st.day,st.left,st.U.n,st.best,st.starts,st.U.next,st.U.rr,st.U.plates,st.used,ugMegaOpen(),
      scope.stamp,scope.goal,st.U.geodes,st.U.opened,st.slots.map(s=>[s.bay,s.id,s.theme,s.end,s.recalled]),
      dispatchOnly?null:shinyDexSig(),
      dispatchOnly?null:ugPool(st,false).map(({mon:m})=>[m.uid,m.id,m.level,m.rank,m.shiny,m.sb,m.ivs,m.taste,m.ban,m.bonus])]);
  }
  // Build independent disjoint lineups. An individual may participate in many candidate
  // teams, but its bit is consumed once in a route. Never prune the warehouse by species.
  function dayLineups(pool,count,order,themes,visible){
    const catalog=new Map(), options=Array.from({length:count},()=>new Set());
    const bit=new Map(pool.map((p,i)=>[p,1n<<BigInt(i)]));
    function add(i,ps){
      if(ps.length!==3||!ugCanGo(ps))return;
      const mask=ps.reduce((a,p)=>a|bit.get(p),0n);
      if(!catalog.has(mask))catalog.set(mask,{mask,mons:ps.map(p=>p.mon),power:ps.reduce((a,p)=>a+p.power,0)});
      options[i].add(catalog.get(mask));
    }
    const ranked=score=>pool.map(p=>({p,v:score(p)})).sort((a,b)=>b.v-a.v).map(x=>x.p);
    const general=ranked(p=>p.power*(.7+.3*themes.reduce((a,t)=>a+Math.min(2,p.fit[t]),0)/themes.length));
    function build(list,spread){
      const remaining=new Set(list),groups=order.map(()=>[]);
      const take=i=>{
        for(const p of remaining)if(ugCanGo(groups[i].concat(p))){groups[i].push(p);remaining.delete(p);break}
      };
      if(spread)for(let j=0;j<3;j++)groups.forEach((_,i)=>take(j===1?groups.length-i-1:i));
      else groups.forEach((_,i)=>{for(let j=0;j<3;j++)take(i)});
      groups.forEach((ps,i)=>add(order[i],ps));
    }
    build(general,true);
    const concentrated=ranked(p=>p.power);
    build(concentrated,false);
    // Protect rare compatible partners when many copies of one species are in the PC.
    const byKind=new Map();
    for(const p of general){
      const k=p.mon.id+'-'+!!p.mon.shiny;
      if(!byKind.has(k))byKind.set(k,[]);
      byKind.get(k).push(p);
    }
    if([...byKind.values()].some(a=>a.length>1))build([...byKind.values()].sort((a,b)=>Math.min(count,b.length)-Math.min(count,a.length)).flatMap(a=>a.slice(0,count)),true);
    for(const th of visible){
      const top=[];
      for(const p of ranked(p=>p.power*Math.sqrt(Math.min(4,p.fit[th])))){
        if(ugCanGo([...top,p]))top.push(p);
        if(top.length===3)break;
      }
      add(0,top);
    }
    // Adjacent priority swaps let the scheduler reallocate a stronger trio to a
    // different expedition without stranding the weaker one.
    for(let k=0;k+1<count;k+=2){
      const i=order[k],j=order[k+1],a=[...options[i]][0],b=[...options[j]][0];
      if(a&&b){options[i].add(b);options[j].add(a)}
    }
    return options.map(x=>[...x]);
  }
  // A world keeps a joint assignment of visible and queued tunnels. Keeping
  // just the union per bay loses the correlation between two pending draws.
  function dayDraw(all,field,queue,skip=-1){
    const occupied=new Set(field.filter((x,i)=>i!==skip&&x));
    const free=all.filter(x=>!occupied.has(x));
    const preferred=free.filter(x=>!queue.includes(x));
    // The game can relax the queue preference when it is full. Visible tunnels
    // stay blocked, including the one that has just been dispatched.
    return preferred.length?preferred:free;
  }
  function dayMerge(cases){
    const merged=new Map();
    for(const w of cases){
      const key=w.field.join(',')+'|'+w.queue.join(',');
      const prev=merged.get(key);
      if(prev)prev.p+=w.p;
      else merged.set(key,{...w});
    }
    return [...merged.values()];
  }
  function dayRoll(all,w,bay,enqueue){
    const out=[],choices=dayDraw(all,w.field,w.queue,enqueue?-1:bay);
    const key=enqueue?'queue':'field';
    for(const t of choices){
      const updated=w[key].slice();updated[bay]=t;
      out.push({...w,[key]:updated,p:w.p/choices.length});
    }
    return out;
  }
  // With >= 2 themes per bay a fresh draw can always avoid both the field
  // and queue. Distinct occupied slots then exclude mutually exclusive
  // outcomes for each theme. Named duplicates share a single slot object.
  function tunnelOdds(all, fields, queued, unit) {
    const fixed = all.map((t,i) => ({w: all.map((_,j) => i === j ? unit : 0n), order:0}));
    const named = t => fixed[all.indexOf(t)] || null;
    const f = fields.map(named), q = queued.map(named);
    function draw(field, queue) {
      const blocked = [...new Set([...field,...queue].filter(Boolean))];
      const count = BigInt(all.length - blocked.length);
      const w = all.map((_,i) => {
        let free = unit;
        for (const x of blocked) free -= x.w[i];
        return free / count;
      });
      return {w,blocked,count,order:1+Math.max(0,...blocked.map(x=>x.order))};
    }
    // Only the selected schedule needs conditional next-theme lists.
    // For two variables, condition on the earlier one and apply the same
    // exclusion sum to the later draw. Keep exact integer probabilities.
    function follow(a,b) {
      const cache = new Map();
      function pair(x,i,y,j) {
        if (x===y) return i===j ? x.w[i] : 0n;
        if (!x.w[i] || !y.w[j]) return 0n;
        if (!x.order) return y.w[j];
        if (!y.order) return x.w[i];
        if (x.order>y.order) return pair(y,j,x,i);
        let row=cache.get(y);
        if (!row) cache.set(y,row=new Map());
        let cells=row.get(x);
        if (!cells) row.set(x,cells=[]);
        const key=i*all.length+j;
        if (cells[key]===undefined) {
          let p=x.w[i];
          for (const z of y.blocked) p-=pair(x,i,z,j);
          cells[key]=p/y.count;
        }
        return cells[key];
      }
      const out=new Map();
      return {get(t){
        if(!out.has(t))out.set(t,new Set(all.filter((_,j)=>pair(a,all.indexOf(t),b,j)>0n)));
        return out.get(t);
      }};
    }
    function state(f,q) {
      return {f,q,unit,
        send(b){
          const next=q.slice();
          next[b]=draw(f,q);
          return state(f,next);
        },
        collect(b,busy){
          const field=f.slice(),queue=q.slice();
          field[b]=q[b];queue[b]=null;
          const other=field.findIndex((x,i)=>i!==b&&x===field[b]);
          if(other>=0){
            const redo=busy.has(other)?b:Math.max(b,other);
            field[redo]=null;
            field[redo]=draw(field,queue);
          }
          return state(field,queue);
        },
        draws:b=>follow(f[b],q[b]),
        key:()=>[...f,...q].map(x=>x?x.w.join('.'):'-').join('/')
      };
    }
    for(let i=0;i<f.length;i++)if(!f[i])f[i]=draw(f,q);
    return state(f,q);
  }
  function dayWorlds(all,bays){
    if(all.length>=2*bays.length&&all.length<=12){
      const unit=all.reduce((a,_,i)=>a*BigInt(i+1),1n)**30n;
      let w=tunnelOdds(all,bays.map(b=>b.busy?b.shown:b.next),bays.map(b=>b.busy?b.next:null),unit);
      for(const b of bays)if(b.busy&&!b.next)w=w.send(b.bay);
      return w;
    }
    let worlds=[{field:bays.map(b=>b.busy?b.shown:b.next),queue:bays.map(b=>b.busy?b.next:null),p:1}];
    for(const b of bays)if(!b.busy&&!b.next)
      worlds=worlds.flatMap(w=>dayRoll(all,w,b.bay,false));
    for(const b of bays)if(b.busy&&!b.next)
      worlds=worlds.flatMap(w=>dayRoll(all,w,b.bay,true));
    return worlds;
  }
  function dayCollect(all,worlds,bay,busy){
    if(worlds.collect)return worlds.collect(bay,busy);
    const result=[];
    for(const w of worlds){
      const field=w.field.slice(),queue=w.queue.slice(),t=queue[bay];
      field[bay]=t;queue[bay]=null;
      const other=field.findIndex((x,i)=>i!==bay&&x===t);
      const state={field,queue,p:w.p};
      if(t&&other<0){result.push(state);continue}
      // A running expedition keeps its theme. For two idle bays the one
      // with the lower number keeps it and the other one draws again.
      const redraw=other<0||busy.has(other)?bay:Math.max(bay,other);
      result.push(...dayRoll(all,state,redraw,false));
    }
    return dayMerge(result);
  }
  function dayOpen(all,node,at,memo){
    const finished=node.bays.filter(b=>b.busy&&b.ready<=at)
      .sort((a,b)=>a.ready-b.ready||a.order-b.order||a.bay-b.bay);
    const sequence=finished.map(b=>b.bay).join(',');
    if(!memo.has(node.worlds))memo.set(node.worlds,new Map());
    const seen=memo.get(node.worlds);
    if(!seen.has(sequence)){
      const busy=new Set(node.bays.filter(b=>b.busy).map(b=>b.bay));
      let worlds=node.worlds;
      for(const b of finished){
        busy.delete(b.bay);
        worlds=dayCollect(all,worlds,b.bay,busy);
      }
      seen.set(sequence,{worlds,picks:new Map()});
    }
    return seen.get(sequence);
  }
  function dayPick(all,allowed,opened,bay){
    if(opened.picks.has(bay))return opened.picks.get(bay);
    if(opened.worlds.send){
      const w=opened.worlds,p=w.f[bay].w;
      const th=all.filter((_,i)=>p[i]>0n),weights=p.filter(v=>v>0n).map(v=>Number(v)/Number(w.unit));
      const pick={th,weights,conditional:false,send(){
        if(!this.after){
          this.after=w.send(bay);
          this.draws=this.after.draws(bay);
        }
        return this.after;
      }};
      opened.picks.set(bay,pick);
      return pick;
    }
    const counts=new Map(),valid=[];
    let total=0;
    for(const w of opened.worlds){
      const t=w.field[bay];
      if(!allowed.includes(t))continue;
      counts.set(t,(counts.get(t)||0)+w.p);total+=w.p;valid.push(w);
    }
    if(!total)return null;
    const th=all.filter(t=>counts.has(t)),weights=th.map(t=>counts.get(t)/total);
    const pick={th,weights,conditional:valid.length<opened.worlds.length};
    // Delay expansion until the beam actually considers sending this bay.
    pick.send=()=>{
      if(!pick.after){
        const rows=[];
        for(const w of valid)rows.push(...dayRoll(all,{...w,p:w.p/total},bay,true));
        pick.after=dayMerge(rows);
        pick.draws=new Map(th.map(t=>[t,new Set()]));
        for(const w of pick.after)pick.draws.get(w.field[bay]).add(w.queue[bay]);
      }
      return pick.after;
    };
    opened.picks.set(bay,pick);
    return pick;
  }
  function dayBays(st,now){
    if(st.initialBays)return {bays:st.initialBays.bays.map(b=>({...b})),returns:st.initialBays.returns.slice()};
    const returns=[],bays=ugBays(st).map(({bay,slot:s,prog,next})=>{
      let ready=now;
      if(s){
        const r=s.res?dayRewards(NS,s.res,s.from||1,prog?.done?prog.floor:undefined):null;
        if(!prog?.done)ready=Math.max(now,s.end);
        returns.push({bay,at:ready,back:true,active:true,theme:labelTheme(s.theme),team:safeTeam(s.mons),
          supremeFloors:r?.supremeFloors||[],loot:r?.loot||dayZero(),shards:r?.shards||0,depth:r?.depth,done:!!prog?.done});
      }
      return {bay,ready,busy:!!s,order:-1,shown:s?.theme||null,next};
    });
    return {bays,returns};
  }
  // Beam search over dispatch order, team conflicts and the clock of each bay.
  // The second pass uses a distinct, replayed action for each possible tunnel.
  async function dayRoute(ctx,table,now,job){
    const {st,all,allowed,deadline,goal,base}=ctx;
    const {bays,returns}=dayBays(st,now);
    const finish=Math.max(now,...returns.map(r=>r.at));
    let beam=[{bays,worlds:dayWorlds(all,bays),mask:0n,time:now,steps:[],power:0,loot:dayZero(),other:0,productive:0,pairs:0,shards:0,sure:0,legendMin:0,useful:0,missed:0,uncertain:0,idle:0,finish}],cut=false;
    const timed=ctx.until!=null;
    const length=x=>x.steps?.length??(x.parent.steps.length+1);
    const compare=ctx.speed?(a,b)=>length(b)-length(a)||routeCmp(a,b,goal):ctx.coverage?coverageCmp:timed?timedCmp:(a,b)=>routeCmp(a,b,goal);
    const ref=ctx.reference?.steps;
    const reserve=new Map();
    if(ref)for(const [i,s] of ref.entries()){
      if(!s.known||!s.sure)continue;
      const other=table[i].some(e=>all.some(k=>k!==s.th[0]&&e.samples.get(k)?.loot[4]>=s.sure));
      if(!other)reserve.set(s.bay,i);
    }
    let preferred=beam[0];
    const masks=table.map(entries=>[...new Set(entries.map(e=>e.team.mask))]);
    const cacheFit=masks.map(()=>new Map());
    let fitWork=0;
    function canFinish(i,used){
      if(i===masks.length)return true;
      const cache=cacheFit[i];
      // Unknown feasibility is retained as a possibility, never reported as a route.
      if(!cache.has(used)){
        if(fitWork>=120000)return true;
        cache.set(used,masks[i].some(mask=>++fitWork>=120000||!(mask&used)&&canFinish(i+1,mask|used)));
      }
      return cache.get(used);
    }
    // Keep some prefixes that leave useful teams for later drops. Each
    // estimate picks the best replay still available on a future trip.
    // Never add these optimistic estimates to the displayed rewards.
    const forecasts=goal==='supreme'&&table.some(entries=>entries.length>1)?table.map(entries=>{
      const best=new Map();
      for(const {team,samples} of entries)for(const r of samples.values()){
        if(!r||r.invalid)continue;
        const score=rewardScore(r);
        if(!best.has(team.mask)||dayCmp(score,best.get(team.mask))<0)best.set(team.mask,score);
      }
      return [...best].sort((a,b)=>dayCmp(a[1],b[1]));
    }):null;
    function roomForGems(node,from){
      const score=node.score.slice();
      for(let j=from;j<table.length;j++){
        const next=forecasts[j].find(([mask])=>!(node.mask&mask));
        if(!next)break;
        for(let k=0;k<score.length;k++)score[k]+=next[1][k];
      }
      return score;
    }
    // Preserve full-day paths alongside short high-yield paths near the day boundary.
    for(let i=0;i<table.length;i++){
      const expanded=[],cache=new Map(),transitions=new WeakMap();
      const last=i===table.length-1;
      const fastCmp=ctx.harvest?(a,b)=>a.finish-b.finish||a.time-b.time||compare(a,b):(a,b)=>a.idle-b.idle||compare(a,b);
      const paths=[...(ctx.seeds||[]),...(ref?[ref]:[])].filter(p=>p[i]);
      let visited=0,winner=null;
      // During expansion keep only the parent and the proposed transition.
      // Copying the path and bay array is reserved for surviving prefixes.
      function materialize(x){
        if(!x.parent)return x;
        const {parent:p,row,bay,end,time:at,pick}=x;
        const {th,weights,conditional}=pick;
        x.bays=p.bays.map(b=>b.busy&&b.ready<=at?{...b,busy:false}:b);
        x.bays[bay]={bay,ready:end,busy:true,order:i,next:null};
        x.steps=p.steps.concat({...row,bay,at,end,known:x.known,conditional,th,weights,run:base+i,index:st.sent+i+1});
        x.parent=x.row=null;
        return x;
      }
      function follows(x,path){
        return x.bay===path[i].bay&&x.row.entry===path[i].entry&&
          x.parent.steps.every((s,j)=>s.bay===path[j].bay&&s.entry===path[j].entry);
      }
      function capacity(x){
        let n=0;
        for(const b of x.parent.bays)n+=Math.max(0,ctx.until-(b.bay===x.bay?x.end:Math.max(x.time,b.ready)));
        return n;
      }
      // Bound the heuristic beam only. Keep alternatives for different masks,
      // fast returns, open capacity and seed paths as well as reward leaders.
      async function trim(){
        expanded.sort(compare);
        const keep=new Set(expanded.slice(0,256));
        const masks=new Set();
        for(const x of expanded){
          if(!masks.has(x.mask)){masks.add(x.mask);keep.add(x)}
          if(masks.size>=128)break;
        }
        for(const x of expanded.filter(x=>!x.uncertain).slice(0,16))keep.add(x);
        for(const path of paths){
          const x=expanded.find(x=>follows(x,path));
          if(x)keep.add(x);
        }
        await ugBreathe();
        for(const x of expanded.slice().sort(fastCmp).slice(0,96))keep.add(x);
        if(timed){
          for(const x of expanded)x.capacity=capacity(x);
          for(const x of expanded.slice().sort((a,b)=>b.capacity-a.capacity||compare(a,b)).slice(0,32))keep.add(x);
        }
        let n=0;
        for(const x of expanded)if(keep.has(x))expanded[n++]=x;
        expanded.length=n;
        await ugBreathe();
      }
      const protect=ctx.protect?.[i];
      for(const node of beam){
        if(job.stop)throw Error('stopped');
        const choices=[];
        const earliest=ctx.speed?Math.max(node.time,Math.min(...node.bays.map(b=>b.ready))):Infinity;
        for(const b of node.bays){
          if(b.ready>earliest)continue;
          if(ctx.path&&b.bay!==ctx.path[i].bay)continue;
          if(ctx.pin&&(i<ctx.pin.index&&b.bay===ctx.pin.bay||i===ctx.pin.index&&b.bay!==ctx.pin.bay))continue;
          if(protect&&b.bay!==protect.bay||reserve.get(b.bay)>i)continue;
          const at=Math.max(b.ready,node.time);
          if(at>=deadline||timed&&at>=ctx.until){cut=true;continue}
          const opened=dayOpen(all,node,at,transitions);
          const pick=dayPick(all,allowed,opened,b.bay);
          if(!pick)continue;
          const known=pick.th.length===1&&pick.th[0]===b.next&&!pick.conditional;
          const idle=node.idle+node.bays.reduce((n,x)=>n+Math.max(0,at-Math.max(node.time,x.ready)),0);
          choices.push({b,at,known,pick,idle});
        }
        // Waiting for a busy bay is legal even when a different bay is free.
        for(const {b,at,known,pick,idle} of choices){
          const {th,weights,conditional}=pick;
          const key=th.join(',')+'|'+weights.map(x=>x.toPrecision(12)).join(',');
          if(!cache.has(key)){
            const rows=[];
            for(const entry of table[i]){
              if(!(++visited%128))await ugBreathe();
              const samples=th.map(t=>entry.samples.get(t));
              if(samples.some(x=>!x||x.invalid))continue;
              const mean=f=>samples.reduce((sum,x,j)=>sum+f(x)*weights[j],0);
              const loot=dayZero().map((_,k)=>mean(x=>x.loot[k]));
              // Ignore sub-microsecond noise when e.g. six equally likely
              // themes have exactly the same integral duration.
              // For a clock limit reserve enough time for the slowest
              // possible draw. A failed first floor cannot fill a slot.
              if(samples.some(x=>!Number.isFinite(x.duration)||x.duration<=0||x.depth<(x.pick?.start??entry.start)))continue;
              const duration=timed||ctx.speed?Math.max(...samples.map(x=>x.duration)):Math.ceil(mean(x=>x.duration)-1e-6);
              rows.push({entry,loot,duration,power:mean(x=>x.pick?.team.power??entry.team.power??0),depth:Math.round(mean(x=>x.depth)),
                shards:mean(x=>x.shards||0),
                other:mean(x=>x.other||0),productive:mean(x=>Number(x.loot.slice(0,5).some(Boolean))),
                useful:mean(x=>Number(x.loot.some(Boolean)||!!x.other)),
                missed:mean(x=>Number(x.depth<(x.pick?.start??entry.start))),
                legendMin:Math.min(...samples.map(x=>x.loot[3])),sure:Math.min(...samples.map(x=>x.loot[4]))});
            }
            if(cache.size>=32)cache.delete(cache.keys().next().value);
            cache.set(key,rows);
          }
          for(const row of cache.get(key)){
            if(!(++visited%256))await ugBreathe();
            const team=row.entry.team;
            if(team.mask&node.mask)continue;
            if(protect&&!dayPreserves(protect,row,th,!ctx.harvest))continue;
            if(ref?.[i]&&(row.sure<ref[i].sure||row.loot[4]+1e-9<ref[i].loot[4]))continue;
            const end=at+row.duration;
            if(timed&&end>ctx.until){cut=true;continue}
            if(ref&&end>ctx.reference.finish)continue;
            const loot=dayAdd(node.loot,row.loot),sure=node.sure+row.sure;
            const other=node.other+row.other,score=dayScore(loot,goal,other);
            const candidate={parent:node,durationTotal:(node.durationTotal||0)+row.duration,row,bay:b.bay,end,known,pick,idle,other,productive:node.productive+row.productive,useful:node.useful+row.useful,mask:node.mask|team.mask,time:at,finish:Math.max(node.finish,end),
              pairs:node.pairs+Number(row.sure>=2),shards:node.shards+row.shards,
              score,sure,legendMin:node.legendMin+row.legendMin,missed:node.missed+row.missed,loot,power:node.power+row.power,uncertain:node.uncertain+Number(!known)};
            if(last){
              if((!winner||compare(candidate,winner)<0)&&(!ref||canShorten(ctx.reference,materialize(candidate),goal)))winner=candidate;
            }else{
              expanded.push(candidate);
              if(expanded.length>=2048)await trim();
            }
          }
        }
        await ugBreathe();
      }
      if(winner)expanded.push(materialize(winner));
      if(!expanded.length)break;
      if(ref&&i===table.length-1){
        const result=expanded.filter(x=>canShorten(ctx.reference,x,goal)).sort(compare)[0];
        if(!result)return ctx.reference;
        result.pick.send();
        result.steps[i].draws=result.pick.draws;
        result.pick=null;
        return {...result,returns,cut};
      }
      // Only the winner needs the final bay's next-theme list.
      if(i===table.length-1){
        for(const x of expanded)if(!preferred||compare(x,preferred)<0)preferred=x;
        if(preferred.pick){
          preferred.pick.send();
          preferred.steps[i].draws=preferred.pick.draws;
          preferred.pick=null;
        }
        break;
      }
      await ugBreathe();
      expanded.sort(compare);
      await ugBreathe();
      if(!preferred||compare(expanded[0],preferred)<0)preferred=expanded[0];
      // Preserve distinct rosters and a few fast paths as well as the leading scores.
      const diverse=new Map();
      for(const x of expanded)if(!diverse.has(x.mask))diverse.set(x.mask,x);
      const complete=[];
      if(forecasts&&i+1<table.length){
        const viable=[];
        for(const x of diverse.values()){
          if(!(++visited%32))await ugBreathe();
          if(canFinish(i+1,x.mask)){x.potential=roomForGems(x,i+1);viable.push(x)}
        }
        viable.sort((a,b)=>dayCmp(a.potential,b.potential)||compare(a,b));
        complete.push(...viable.slice(0,20));
      }
      for(const x of expanded)if(canFinish(i+1,x.mask)){
        complete.push(x);if(complete.length>=32)break;
      }
      // Retain parallel schedules even when a delayed departure temporarily
      // leads on rewards. Expand the joint draw only for surviving schedules.
      const fast=expanded.slice().sort(fastCmp);
      if(timed){
        // Keep some incomplete paths with room for the remaining trips.
        for(const x of expanded)x.capacity=capacity(x);
        const room=expanded.slice().sort((a,b)=>b.capacity-a.capacity||compare(a,b));
        complete.push(...room.slice(0,16),...fast.filter(x=>canFinish(i+1,x.mask)).slice(0,12));
      }
      for(const path of ctx.seeds||[]){
        if(!path[i])continue;
        const kept=expanded.find(x=>follows(x,path));
        if(kept)complete.push(kept);
      }
      if(ref){
        const path=expanded.find(x=>follows(x,ref));
        if(path)complete.push(path);
      }
      beam=[...new Set([...expanded.slice(0,42),...[...diverse.values()].slice(0,22),...fast.slice(0,ctx.harvest?12:18),...expanded.filter(x=>!x.uncertain).slice(0,8),...complete])];
      for(const node of beam){
        materialize(node);
        node.worlds=node.pick.send();
        node.steps[i].draws=node.pick.draws;
        node.pick=null;
        await ugBreathe();
      }
    }
    return ctx.reference||{...(preferred||beam[0]),returns,cut};
  }
  // Each trip owns a disjoint pool of substitutes. For each distinct time
  // budget keep the best replay per theme, so a slower, candy-rich lineup
  // can be used if it still fits, and a quicker lineup remains available.
  function deadlineOptions(map,base){
    const candidates=[];
    for(const [key,entries] of map)for(const entry of entries){
      const r=entry.samples.get(key);
      if(!r||r.invalid||r.depth<entry.start||!(r.duration>0))continue;
      candidates.push({key,entry,r,score:rewardScore(r)});
    }
    candidates.sort((a,b)=>a.r.duration-b.r.duration||dayCmp(a.score,b.score));
    const best=new Map(),samples=new Map(),options=[base];
    let changed=false;
    for(const [i,x] of candidates.entries()){
      const {key,entry,r,score}=x,prev=best.get(key);
      if(!prev||dayCmp(score,prev)<0){
        best.set(key,score);
        samples.set(key,{...r,pick:{team:entry.team,start:entry.start}});
        changed=true;
      }
      if(changed&&candidates[i+1]?.r.duration!==r.duration){
        options.push({team:base.team,start:base.start,samples:new Map(samples)});
        changed=false;
      }
    }
    return options;
  }
  // Each cache entry is one actual replay. Never combine themes or sequence
  // numbers in the cache. The history is scoped to the roster and game day.
  const actionKey=(uids,theme,start,run)=>JSON.stringify([uids,theme,start,run]);
  async function simulateAction(history,job,action){
    if(job.gate)await job.gate;
    if(job.stop)throw Error("stopped");
    const {uids,themeKey,start,seed}=action,key=actionKey(uids,themeKey,start,seed);
    if(history.samples.has(key)){
      job.hits++;const prior=history.samples.get(key);recordDeep(job,action,prior);return prior;
    }
    job.pending??=new Map();
    if(job.pending.has(key)){job.hits++;return job.pending.get(key)}
    const pending=simulateUncached(history,job,action,key);
    job.pending.set(key,pending);
    try{return await pending}finally{job.pending.delete(key)}
  }
  async function simulateUncached(history,job,action,key){
    // A long pause can outlive the idle simulation pool. Rehydrate it once
    // from the original save, without restarting the proof worker.
    if(job.needsSync){
      job.sync??=ugPrepareSandbox(job).finally(()=>{job.sync=null;job.needsSync=false});
      await job.sync;
      if(job.gate)await job.gate;
      if(job.stop)throw Error('stopped');
    }
    if(!job.useSandbox)throw Error('sandbox');
    const r=await ugSbCall('pc-ch:m',{...action,withLoot:true},20000);
    if(!r?.ok||!Array.isArray(r.loot))throw Error('sandbox');
    history.samples.set(key,r);job.sims++;recordDeep(job,action,r);
    return r;
  }
  async function proofInput({pool,n,base,all,history,bays,initial,anchor,deadline,until,goal,lockedByTrip}){
    const byUid=new Map(pool.map((p,i)=>[p.mon.uid,i]));
    const lockedRosterKey=new Map(),lockedPoolSet=new Set();
    if(lockedByTrip?.size){
      for(const [tripIdx,k] of lockedByTrip){
        const rIdx=k.uids.map(u=>byUid.get(u));
        lockedRosterKey.set(tripIdx,rIdx.join(','));
        for(const idx of rIdx)if(idx!=null)lockedPoolSet.add(idx);
      }
    }
    const refs=[],actions=[],lookup=new Map(),seed=[];
    const groups=Array.from({length:n},()=>new Map());
    const lockedByTheme=new Map();
    for(const [k,r] of history.samples){
      if(!(actions.length%128))await ugBreathe();
      const [uids,theme,start,run]=JSON.parse(k),trip=run-base,t=all.indexOf(theme);
      if(trip<0||trip>=n||t<0||!r||r.invalid||r.depth<start||!(r.duration>0))continue;
      const roster=uids.map(u=>byUid.get(u));
      if(roster.some(i=>i==null))continue;
      if(lockedByTrip?.has(trip)){
        const lock=lockedByTrip.get(trip);
        if(roster.join(',')!==lockedRosterKey.get(trip))continue;
        if(start!==lock.start&&start!==1)continue;
      }else if(lockedPoolSet.size&&roster.some(idx=>lockedPoolSet.has(idx))){
        continue;
      }
      const ps=roster.map(i=>pool[i]),id=actions.length;
      const team={mons:ps.map(p=>p.mon),power:ps.reduce((s,p)=>s+p.power,0)};
      actions.push({id,trip,t,roster,start,depth:r.depth,ms:Math.ceil(r.duration),loot:r.loot.slice(0,10),other:r.other||0,power:Math.round(team.power)});
      refs.push({team,start,r});lookup.set(k,id);
      if(lockedByTrip?.has(trip)){
        if(!lockedByTheme.has(trip))lockedByTheme.set(trip,new Map());
        const m=lockedByTheme.get(trip),lock=lockedByTrip.get(trip);
        if(!m.has(t)||start===lock.start)m.set(t,id);
      }else{
        const g=roster.join(',')+'|'+start,m=groups[trip];
        if(!m.has(g))m.set(g,[]);
        m.get(g).push(id);
      }
    }
    const trips=groups.map((m,trip)=>{
      if(lockedByTrip?.has(trip)){
        const tm=lockedByTheme.get(trip);
        return tm&&tm.size?[[...tm.values()]]:[];
      }
      return [...m.values()];
    });
    for(const [i,s] of initial.steps.entries()){
      if(i>=n)break;
      if(lockedByTrip?.has(i)){
        if(!trips[i].length)break;
        seed.push({bay:s.bay,group:0});
        continue;
      }
      const indices=[];
      for(const [key,result] of s.entry.samples){
        if(!result||result.invalid)continue;
        const e=result.pick||s.entry;
        const id=lookup.get(actionKey(e.team.mons.map(m=>m.uid),key,e.start,base+i));
        if(id!=null)indices.push(id);
      }
      if(!indices.length)break;
      seed.push({bay:s.bay,group:trips[i].length});
      trips[i].push(indices);
    }
    const prior=[];
    if(!lockedByTrip?.size){
      for(const [i,s] of (history.verified||[]).entries()){
        if(i>=n)break;
        const ids=s.keys.map(k=>lookup.get(k));
        if(ids.some(id=>id==null))break;
        let group=trips[i].findIndex(r=>r.length===ids.length&&ids.every(id=>r.includes(id)));
        if(group<0){group=trips[i].length;trips[i].push(ids)}
        prior.push({bay:s.bay,at:s.at,group});
      }
    }
    // If other trips keep their reserved members, an unused substitute
    // may improve one particular draw. Replay the entire resulting route
    // in the solver so changed return times cannot silently alter the odds.
    const owners=new Map(),rowsByTrip=trips.map(()=>[]);
    for(const [i,s] of seed.entries())for(const id of trips[i][s.group]){
      for(const member of actions[id].roster)owners.set(member,i);
    }
    for(const a of actions)rowsByTrip[a.trip].push(a);
    const upgrades=[];
    for(const [i,s] of seed.entries()){
      if(lockedByTrip?.has(i))continue;
      const source=trips[i][s.group];
      const maxMs=Math.max(...source.map(id=>actions[id].ms));
      for(const useBench of [false,true]){
        const byTheme=new Map(source.map(id=>[actions[id].t,id]));
        for(const a of rowsByTrip[i]){
          if(a.roster.some(k=>owners.get(k)!==i&&(!useBench||owners.has(k))))continue;
          const old=byTheme.get(a.t);
          if(old==null||!useBench&&a.ms>maxMs)continue;
          const cmp=dayCmp(rewardScore(a),rewardScore(actions[old]));
          if(cmp<0||!cmp&&a.ms<actions[old].ms)byTheme.set(a.t,a.id);
        }
        const ids=[...byTheme.values()];
        if(ids.every((id,j)=>id===source[j]))continue;
        const group=trips[i].length;
        trips[i].push(ids);
        upgrades.push(seed.map((x,j)=>j===i?{...x,group}:x));
      }
      await ugBreathe();
    }
    // A gem's attribute depends on the cumulative opening index, not the trip.
    // Only materialize prefixes up to the sum of each trip's individual maxima.
    let preference=null;
    if(goal?.weights||goal?.mu)preference={weights:goal.weights,mu:goal.mu,muMs:goal.muMs||0};
    else if(goal==='balanced')preference={balanced:true};
    else if(goal?.score){
      const ceilings=trips.map(()=>Array(5).fill(0));
      for(const a of actions)for(let t=0;t<5;t++)ceilings[a.trip][t]=Math.max(ceilings[a.trip][t],a.loot[t]);
      goal.score(ceilings.reduce((s,c)=>s.map((v,t)=>v+c[t]),[0,0,0,0,0]));
      preference={quality:goal.quality,prefix:goal.type?goal.prefix:null};
    }
    const alternatives=upgrades;
    const problem={schema:1,unlimited:true,preference,alternatives,size:pool.length,themes:all.length,actions,trips,seed,prior,
      reset:Math.max(0,Math.floor(deadline-anchor)),limit:until==null?null:Math.max(0,Math.floor(until-anchor)),
      bays:bays.map(b=>({busy:b.busy,ready:Math.max(0,Math.ceil(b.ready-anchor)),
        field:all.indexOf(b.busy?b.shown:b.next),next:b.busy?all.indexOf(b.next):-1}))};
    return {problem,refs};
  }
  function proofRoute(result,refs,problem,all,returns,anchor,base,sent){
    const total={steps:[],returns,loot:dayZero(),shards:0,other:0,productive:0,cut:false};
    for(const [i,s] of result.steps.entries()){
      const samples=new Map(),th=[],draws=new Map(),weights=[],loot=dayZero();
      let shards=0,other=0;
      for(const [j,id] of s.ids.entries()){
        const ref=refs[id],r=ref.r,key=all[problem.actions[id].t];
        const w=Number(s.weights[j])/Number(result.unit);
        th.push(key);weights.push(w);samples.set(key,{...r,pick:ref});
        draws.set(key,new Set(s.draws[j].map(t=>all[t])));
        for(let k=0;k<loot.length;k++)loot[k]+=w*r.loot[k];
        shards+=w*(r.shards||0);other+=w*(r.other||0);
        if(r.loot.slice(0,5).some(Boolean))total.productive+=w;
      }
      const known=th.length===1;
      total.steps.push({bay:s.bay,at:anchor+s.at,end:anchor+s.end,known,conditional:false,th,weights,draws,
        index:sent+i+1,run:base+i,entry:{samples},loot,shards,other,duration:s.end-s.at});
      total.loot=dayAdd(total.loot,loot);total.other+=other;total.shards+=shards;
    }
    return total;
  }
  // Probe deep drops before ordinary trips can consume the strongest members.
  // Keep these alternatives separate until the original full route is scored.
  const DEEP_SUPREME = 250;
  function recordDeep(job,action,result){
    if(!job.deep||!result||result.invalid||!(result.duration>0))return;
    for(const floor of result.supremeFloors||[]){
      if(floor<DEEP_SUPREME||floor>job.scope.scanDepth||floor>result.depth)continue;
      const idx=action.seed-job.deep.base;
      const id=idx+'/'+floor+'/'+action.themeKey;
      const prev=job.deep.routes.get(id);
      if(prev&&prev.depth>=result.depth)continue;
      const team=action.uids.map(uid=>job.deep.byUid.get(uid)?.p.mon);
      if(team.some(x=>!x))continue;
      const text='第 '+(idx+job.deep.sent+1)+' 趟 · F'+floor+' 至尊 · '+labelTheme(action.themeKey)+' · F'+action.start+'→'+result.depth+' · '+team.map(m=>(m.shiny?'★':'')+monName(m)).join('／');
      job.deep.routes.set(id,{floor,depth:result.depth,text});
      if(!job.deep.peak||floor>=job.deep.peak.floor)job.deep.peak={floor,text};
      job.deepHint='已试出 '+job.deep.routes.size+' 条高层路线（候选）　'+job.deep.peak.text;
    }
  }
  async function scoutDeep(targets,pool,byUid,history,job,base){
    const cache=new Map();
    function lineup(key,profile){
      const id=profile?key+profile:'power';
      if(cache.has(id))return cache.get(id);
      const weight=p=>{
        const fit=Math.sqrt(Math.min(4,p.fit[key]));
        return p.power*(profile===0?1:profile===1?fit:.7+.3*fit);
      };
      const list=pool.slice().sort((a,b)=>weight(b)-weight(a)),trio=[];
      for(const p of list){
        if(ugCanGo([...trio,p]))trio.push(p);
        if(trio.length===3)break;
      }
      cache.set(id,{trio,list});
      return cache.get(id);
    }
    const pending=[];
    function probe(t,key,start,ps){
      if(ps.length!==3)return false;
      const mons=ps.map(p=>p.mon),uids=mons.map(m=>m.uid);
      const id=JSON.stringify([uids,start]);
      let entry=t.rows.get(id);
      if(!entry){
        const mask=ps.reduce((m,p)=>m|byUid.get(p.mon.uid).bit,0n);
        const team={mons,mask,power:ps.reduce((v,p)=>v+p.power,0)};
        entry={team,start,samples:new Map()};
        t.rows.set(id,entry);
      }
      if(entry.samples.has(key))return false;
      entry.samples.set(key,null);
      pending.push({entry,key,action:{uids,themeKey:key,start,seed:base+t.i}});
      return true;
    }
    async function run(stage){
      if(!pending.length)return;
      job.stage=stage;
      job.total+=pending.length;
      await ugRunPool(pending.splice(0),async({entry,key,action})=>{
        entry.samples.set(key,await simulateAction(history,job,action));
        job.done++;
        job.pct=Math.max(job.pct||8,Math.min(job.scope.verify==='sample'?86:94,8+80*job.done/Math.max(1,job.total)));
      },job,job.workers);
    }
    // Always test every eligible start and possible tunnel. Limit extra
    // profiles on days that have many deep targets.
    const size=targets.reduce((n,t)=>n+t.starts.length*t.keys.length,0);
    const profiles=size<=60?[1,0,2]:size<=90?[1,0]:[1];
    for(const t of targets)for(const key of t.keys)for(const profile of profiles){
      const {trio}=lineup(key,profile);
      for(const opt of t.starts)probe(t,key,opt.start,trio);
    }
    const depth=a=>Math.max(...targets.find(t=>t.i===a.action.seed-base).starts.find(o=>o.start===a.action.start).supremeFloors);
    for(const p of pending)p.priority=depth(p);
    pending.sort((a,b)=>b.priority-a.priority);
    await run('优先试算高层至尊 · 对比起点和矿道');
    // Substitute one member at a time on the two closest missed tunnels.
    // A near miss only guides the next replay. It never counts as a drop.
    for(const t of targets){
      const near=new Map(),hit=new Set();
      for(const row of t.rows.values())for(const [key,r] of row.samples){
        if(!r||r.invalid||!(r.duration>0)||r.depth<row.start)continue;
        const floor=t.starts.find(x=>x.start===row.start).supremeFloors.find(f=>f>=DEEP_SUPREME);
        if(r.supremeFloors.includes(floor)){hit.add(key);continue}
        const gap=floor-r.depth;
        if(gap>0&&gap<(near.get(key)?.gap??Infinity))near.set(key,{key,row,gap});
      }
      const misses=[...near.values()].filter(q=>!hit.has(q.key)).sort((a,b)=>a.gap-b.gap);
      for(const {key,row} of misses.slice(0,2)){
        let budget=Math.max(3,Math.floor(24/targets.length));
        const team=row.team.mons.map(m=>byUid.get(m.uid).p);
        outer:for(const p of lineup(key,2).list.slice(0,12)){
          if(team.includes(p))continue;
          for(const j of [2,1,0]){
            const ps=team.slice();ps[j]=p;
            if(!ugCanGo(ps)||!probe(t,key,row.start,ps))continue;
            if(--budget===0)break outer;
          }
        }
      }
    }
    await run('高层至尊 · 换队复核接近目标的矿道');
    if(job.scope.verify==='off')return;
    // Share a bounded number of extra replays across missed drops. Try the
    // strongest trios in power order, then rotate teammates on close runs.
    const misses=[];
    for(const t of targets)for(const opt of t.starts){
      const floors=opt.supremeFloors.filter(f=>f>=DEEP_SUPREME);
      const floor=Math.max(...floors);
      const best=new Map(),hit=new Set();
      for(const row of t.rows.values())for(const [key,r] of row.samples){
        if(!r||r.invalid||!(r.duration>0)||r.depth<row.start)continue;
        if(floors.every(f=>r.supremeFloors.includes(f)))hit.add(key);
        if(row.start===opt.start&&r.depth>(best.get(key)?.depth??0))best.set(key,{depth:r.depth,row});
      }
      const near=[...best].filter(([key])=>!hit.has(key)).sort((a,b)=>b[1].depth-a[1].depth);
      for(const [key,{row,depth}] of near.slice(0,3))misses.push({t,key,row,gap:floor-depth});
    }
    misses.sort((a,b)=>Math.max(...b.t.starts.flatMap(s=>s.supremeFloors))-Math.max(...a.t.starts.flatMap(s=>s.supremeFloors))||a.gap-b.gap);
    for(const [i,{t,key,row}] of misses.entries()){
      let left=Math.floor(360/misses.length)+Number(i<360%misses.length);
      const add=ps=>{
        if(left&&ugCanGo(ps)&&probe(t,key,row.start,ps))left--;
      };
      const top=lineup(key,0).list.slice(0,6);
      for(let i=0;i<top.length-2;i++)for(let j=i+1;j<top.length-1;j++)
        for(let k=j+1;k<top.length;k++)add([top[i],top[j],top[k]]);
      const team=row.team.mons.map(m=>byUid.get(m.uid).p);
      for(const p of lineup(key,2).list.slice(0,32)){
        if(!left)break;
        if(team.includes(p))continue;
        for(const j of [2,1,0]){
          const ps=team.slice();ps[j]=p;add(ps);
        }
      }
    }
    await run('高层加算 · 比较强队组合与替补');
    // Revisit each eligible tunnel. At a guard wall a different lead can
    // change the whole replay even when the three members are identical.
    const lanes=[];
    for(const t of targets)for(const key of t.keys){
      const goals=[...new Set(t.starts.flatMap(x=>x.supremeFloors.filter(f=>f>=DEEP_SUPREME)))];
      for(const floor of goals){
        const starts=t.starts.filter(x=>x.supremeFloors.includes(floor)).map(x=>x.start);
        const lane={t,key,floor,starts,seen:new Set(),rank:[],hit:false};
        lanes.push(lane);
      }
    }
    function rank(l){
      for(const row of l.t.rows.values()){
        if(l.seen.has(row)||!l.starts.includes(row.start))continue;
        const r=row.samples.get(l.key);
        if(!r)continue;
        l.seen.add(row);
        if(r.invalid||r.depth<row.start||!(r.duration>0))continue;
        if(r.supremeFloors.includes(l.floor)){l.hit=true;break}
        l.rank.push({depth:r.depth,start:row.start,ps:row.team.mons.map(m=>byUid.get(m.uid).p)});
      }
      l.rank.sort((a,b)=>b.depth-a.depth||b.start-a.start);
      l.rank.length=Math.min(8,l.rank.length);
      l.gap=l.floor-(l.rank[0]?.depth||0);
    }
    function extend(l,n){
      const {t,key}=l;
      const fit=lineup(key,1).list,power=lineup(key,0).list,mix=lineup(key,2).list;
      const add=(start,ps)=>{
        if(n&&ugCanGo(ps)&&probe(t,key,start,ps))n--;
      };
      const donors=[...new Set(Array.from({length:52},(_,i)=>[fit[i],mix[i],power[i]]).flat().filter(Boolean))];
      const parents=l.rank.slice(0,4);
      for(const {start,ps:[a,b,c]} of parents){
        for(const team of [[b,a,c],[c,b,a],[a,c,b],[b,c,a],[c,a,b]])add(start,team);
        if(!n)return;
      }
      for(const p of donors){
        for(const {start,ps} of parents){
          if(ps.includes(p))continue;
          for(const slot of [2,0,1]){
            const next=ps.slice();next[slot]=p;add(start,next);
            if(!n)return;
          }
        }
      }
    }
    for(let pass=0;pass<7;pass++){
      for(const l of lanes)if(!l.hit)rank(l);
      const open=lanes.filter(l=>!l.hit&&l.rank.length&&(pass===0||l.gap<=Math.max(12,55-8*pass)));
      open.sort((a,b)=>b.floor-a.floor||a.gap-b.gap);
      if(!open.length)break;
      const max=Math.max(96,Math.min(192,open.length*24));
      for(const l of open){
        if(pending.length>=max)break;
        const n=pass===0?Math.max(2,Math.floor(max/open.length)):l.gap<=12?40:l.gap<=25?20:8;
        extend(l,Math.min(max-pending.length,n));
        if(job.stop)throw Error('stopped');
        await ugBreathe();
      }
      if(!pending.length)break;
      await run('高层至尊 · 第 '+(pass+1)+' 轮换位与替补复核');
    }
  }
  async function planDay(st,job){
    job.sims=job.hits=0;
    const verifying=job.scope.verify==='sample';
    const baseline=verifying?(st.anchor??NS.Game.time()):null;
    const clock=()=>baseline??st.anchor??NS.Game.time();
    const current=()=>st.reset?nextDay(ugState()):ugState();
    const {scanDepth}=job.scope;
    const until=job.scope.until,timed=until!=null;
    const goal=timed?'supreme':job.scope.goal==='pick'?gemGoal(job.scope,gemForecast(st)):
      job.scope.goal!=='supreme'?job.scope.goal:job.scope.mode==='points'?{weights:job.scope.weights}:job.scope.mu?{mu:true,muLegend:job.scope.muLegend,muMs:job.scope.muMs}:'supreme';
    const sig=dayKey(st,job.scope);
    const dispatch=verifying?expeditionKey(st.U):dayKey(st,job.scope,true);
    job.valid=verifying?()=>expeditionKey(NS.Game.S.under)===dispatch
                       :()=>dayKey(current(),job.scope,true)===dispatch;
    const moved=()=>!job.valid();
    const all=st.C.THEMES.map(t=>t.key),allowed=all;
    const occupied=new Set(st.reset?[]:st.slots.flatMap(s=>s.mons?.map(m=>String(m.uid))||[]));
    const pool=ugPool(st).filter(p=>!occupied.has(String(p.mon.uid)));
    // Copy nested training/skill data before the first async simulation.
    for(const p of pool)p.mon={...p.mon,ban:Array.isArray(p.mon.ban)?p.mon.ban.slice():p.mon.ban,
      taste:p.mon.taste&&(typeof structuredClone==='function'?structuredClone(p.mon.taste):JSON.parse(JSON.stringify(p.mon.taste)))};
    job.loans=pool.filter(p=>p.mon.lent).map(p=>p.mon);
    const initialDex=shinyDexSig(),initialMega=ugMegaOpen(),initialCloud=!!NS.Cloud?.eggServer;
    const bonuses=new Map();
    if(verifying){
      job.saveJson=simulationSave(job);
      st.initialBays=dayBays(st,baseline);
      for(const {mon} of pool)if(mon.shiny)bonuses.set(mon.uid,monShinyBonus(mon));
    }
    const initial=ugBays(st);
    const free=initial.filter(b=>!b.slot&&b.next&&allowed.includes(b.next));
    const visible=initial.some(b=>!b.next||b.slot)?allowed:free.map(b=>b.next);
    const tunnelsFor=i=>i===0?visible:allowed;
    const now=clock(),reset=st.deadline??NS.Underground.dayEnds(now),speed=job.scope.mode==='speed';
    const deadline=speed?dispatchLimit(reset,job.scope.cutoff):reset;
    if(speed&&deadline<=now)throw Error('已过本游戏日的出发截止时间，请调整速通时间。');
    const refresh=refreshOdds(st);
    const count=visible.length&&(!timed||until>now)?Math.min(10,st.left,Math.floor(pool.length/3),Math.floor((pool.length-job.loans.length)/2)):0;
    const {baseRunN:base,trips}=ugXray(st,scanDepth,count),ctx={st,goal,all,allowed,base,deadline,speed,harvest:true};
    // Changing only the cutoff must not discard an earlier feasible plan.
    // Keep this data in the game tab only, scoped to the exact roster and day.
    const lootPool=ugLootPool();
    const sky=NS.DAYTIME?.phase?.()?.key||null;
    const sharedKey=JSON.stringify([sky,job.scope.mode,dayKey(st,{stamp:scanDepth,goal:'supreme'}),pool.map(p=>[p.mon.uid,p.mon.id,p.mon.shiny,p.mon.rank,p.mon.ban,p.mon.taste,p.stats]),st.slots.map(s=>s.mons?.map(m=>m.uid)),NS.Game.S.adv?.badges,NS.Game.S.adv?.unlocked,lootPool.plates,lootPool.items.map(x=>[x.kind,x.id,x.of,x.w,x.g])]);
    if(priorSchedules?.key!==sharedKey)priorSchedules={key:sharedKey,plans:[],samples:new Map()};
    const history=priorSchedules;
    const ranked=trips.slice(0,count).map(t=>t.byStart.map(x=>({...x,score:startScore(x,goal)}))
      .sort((a,b)=>dayCmp(a.score,b.score)||(a.supremeFloors.at(-1)||0)-(b.supremeFloors.at(-1)||0)||b.start-a.start));
    const byUid=new Map(pool.map((p,i)=>[p.mon.uid,{p,bit:1n<<BigInt(i)}]));
    const keepsRaw=Array.isArray(job.scope.keeps)?job.scope.keeps:(job.scope.keep?[job.scope.keep]:[]);
    const lockedByTrip=new Map();
    let lockedMask=0n;
    for(const kp of keepsRaw){
      const {uids,start,key}=kp||{};
      // Automatically align locked trip index if seed is still within current day's remaining runs
      const i=Number.isInteger(kp?.seed)?kp.seed-base:kp?.i;
      if(!Number.isInteger(i)||i<0||i>=count||kp.seed!==base+i||!st.starts.includes(start)||!all.includes(key)||!Array.isArray(uids)||uids.length!==3||new Set(uids).size!==3||uids.some(k=>!byUid.has(k))||!ugCanGo(uids.map(k=>byUid.get(k).p)))throw Error('keep');
      if(lockedByTrip.has(i))throw Error('keep');
      const mask=uids.reduce((m,u)=>m|byUid.get(u).bit,0n);
      if(mask&lockedMask)throw Error('keep-conflict');
      lockedMask|=mask;
      lockedByTrip.set(i,{...kp,i,mask});
    }
    const keeps=[...lockedByTrip.values()].sort((a,b)=>a.i-b.i);
    const deep=job.scope.goal==='supreme'?ranked.map((list,i)=>({
      i,keys:all,rows:new Map(),starts:list.filter(x=>x.supremeFloors.some(f=>f>=DEEP_SUPREME))
    })).filter(t=>t.starts.length):[];
    if(deep.length)job.deep={base,sent:st.sent,byUid,routes:new Map()};
    let anchor=clock(),best=null,timeSaved=0;
    const quickReport=()=>best?.steps.length?report(best,anchor,null,null,0,true):null;
    // Freeze the same combat inputs across pauses. A dispatch removes a few
    // teams, but does not invalidate unrelated replays for the same run/sky.
    const rated=pool.slice().sort((a,b)=>b.power-a.power);
    const ps=[];
    let megas=0;
    const megaCap=Math.max(count,10);
    for(let idx=0;idx<rated.length&&ps.length<36;idx++){
      const p=rated[idx],isMega=!!NS.FORMS?.isMega?.(p.mon.id);
      if(isMega&&megas>=megaCap&&rated.length-idx>36-ps.length)continue;
      if(isMega)megas++;
      ps.push(p);
    }
    const blocked=ps.map(p=>ps.map(q=>p===q||!ugCanGo([p,q])));
    job.tests=[];
    const draw=ps.map((_,i)=>i);
    for(let j=draw.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[draw[j],draw[k]]=[draw[k],draw[j]]}
    for(let j=0;j<draw.length&&job.tests.length<4;j++){
      const ids=[draw[j]];
      for(const k of draw)if(ids.every(x=>!blocked[x][k])){ids.push(k);if(ids.length===3)break}
      if(ids.length===3)job.tests.push({uids:ids.map(k=>ps[k].mon.uid),start:st.starts[j%st.starts.length],themeKey:all[j%all.length],seed:base+j,sky});
    }
    if(count&&job.scope.goal==='supreme'&&job.tests.length>=3){
      job.stage='对照原生战斗，校验逐层记录';
      job.pct=Math.max(job.pct||1,2);
      job.saveJson??=simulationSave(job);
      await ugPrepareSandbox(job);
      if(job.stop)throw Error('stopped');
      if(!job.useSandbox)throw Error('sandbox');
      job.pct=Math.max(job.pct||2,8);
      const party=ps.map(p=>({uid:p.mon.uid,power:p.power,fit:p.fit,lent:!!p.mon.lent}));
      const identity=JSON.stringify([trainerKey(),st.day,initialMega,initialDex,NS.Game.S.adv?.badges,NS.Game.S.adv?.unlocked,NS.Game.S.adv?.chapter,NS.Game.S.link,lootPool,job.level]);
      if(reuse.key!==identity)reuse={key:identity,samples:new Map()};
      // Disjoint shorter alternatives for a tight departure window. Keep the
      // pricing pool small and include reserve members in cache invalidation.
      const reserve=[],sprinters=[];
      if(speed||count>1){
        let trio=[];
        const candidates=rated.filter(p=>!ps.includes(p)&&!(byUid.get(p.mon.uid).bit&lockedMask));
        for(const p of speed?candidates.reverse():candidates){
          if(p.mon.lent||p.mon.level<80||!ugCanGo([...trio,p]))continue;
          trio.push(p);
          if(trio.length===3){
            sprinters.push(trio.map(q=>q.mon.uid));reserve.push(...trio);trio=[];
            if(sprinters.length===count)break;
          }
        }
      }
      const traits=new Map([...ps,...reserve,...keeps.flatMap(kp=>kp.uids.map(u=>byUid.get(u).p))].map(({mon:m,stats})=>[m.uid,[m.id,m.shiny,m.rank,m.level,m.xp,m.taste,m.ban,m.sb,m.ivs,m.lent,stats]]));
      const signature=a=>JSON.stringify(a.uids.map(k=>traits.get(k)));
      const cache=new Map();
      for(const [k,{a,sig,r}] of reuse.samples)if(a.seed>=base&&a.seed<base+count&&a.sky===sky&&signature(a)===sig)cache.set(k,r);
      const input={party,sprinters,keeps:keeps.map(({uids,i,start,key,floor})=>({uids,i,start,key,floor})),refreshThemes:refresh.possible,banned:blocked,trips:trips.map(t=>t.byStart),themes:all,shown:free.map(b=>b.next),base,sky,
        weights:job.scope.weights,mu:!!goal?.mu,muMs:goal?.muMs||0,mode:job.scope.mode,verify:verifying,cache,fullDepth:scanDepth>=st.C.FLOORS,uncertain:free.length!==initial.length};
      job.front=true;job.stage=goal?.weights?'按积分分配队伍':'试算初始队伍，拟合楼层';
      let response;
      try{response=await ugSbCall('front',{input})}finally{job.front=false}
      if(job.stop)throw Error('stopped');
      if(moved())throw Error('stale');
      if(response?.ok&&response.plan?.path?.length===count){
        const {plan,hits,played}=response,table=trips.map(()=>[]),index=table.map(()=>new Map());
        job.sims=played;job.hits=hits;job.total=job.done=played+hits;
        job.pct=Math.max(job.pct||8,verifying?72:92);
        job.stats={mode:job.scope.mode,level:job.level,played,hits,teams:plan.teams,weights:job.scope.weights,mu:job.scope.mu,muLegend:job.scope.muLegend};
        // A discarded probe is still a valid simulation for subsequent plans.
        // Keep it out of the candidate table and reuse only with matching traits.
        for(const {a,r} of [...plan.discarded||[],...plan.rows]){
          if(a.uids.every(u=>traits.has(u)))reuse.samples.set(JSON.stringify([a.uids,a.themeKey,a.start,a.seed,a.sky]),{a,sig:signature(a),r});
          if(reuse.samples.size>4096)reuse.samples.delete(reuse.samples.keys().next().value);
        }
        for(const {a,r} of plan.rows){
          const {uids,themeKey:t,start,seed}=a,i=seed-base,ids=uids.map(u=>byUid.get(u));
          if(!(i>=0&&i<count)||ids.some(x=>!x)||!ugCanGo(ids.map(x=>x.p)))throw Error('stale');
          const key=JSON.stringify([uids,start]);
          let row=index[i].get(key);
          if(!row){
            const team={mons:ids.map(x=>x.p.mon),power:ids.reduce((v,x)=>v+x.p.power,0),mask:ids.reduce((v,x)=>v|x.bit,0n)};
            row={team,start,samples:new Map()};index[i].set(key,row);table[i].push(row);
          }
          row.samples.set(t,r);
          history.samples.set(actionKey(uids,t,start,seed),r);
        }
        if(keeps.length){
          for(const kp of keeps){
            const ids=kp.uids.map(u=>byUid.get(u));
            const team={mons:ids.map(x=>x.p.mon),power:ids.reduce((v,x)=>v+x.p.power,0),mask:kp.mask};
            const mainKey=JSON.stringify([kp.uids,kp.start]);
            const fbKey=JSON.stringify([kp.uids,1]);
            let reserved=index[kp.i].get(mainKey);
            if(!reserved){reserved={team,start:kp.start,samples:new Map()};index[kp.i].set(mainKey,reserved)}
            const fb=kp.start>1?index[kp.i].get(fbKey):null;
            for(const th of all){
              let res=reserved.samples.get(th);
              if(!res||res.invalid||res.depth<kp.start){
                const fresh=await simulateAction(history,job,{uids:kp.uids,themeKey:th,start:kp.start,seed:base+kp.i});
                if(fresh&&!fresh.invalid&&fresh.depth>=kp.start&&fresh.duration>0){
                  reserved.samples.set(th,fresh);
                  res=fresh;
                }else if(kp.start>1){
                  let fRes=fb?.samples.get(th);
                  if(!fRes||fRes.invalid||fRes.depth<1){
                    fRes=await simulateAction(history,job,{uids:kp.uids,themeKey:th,start:1,seed:base+kp.i});
                  }
                  if(fRes&&!fRes.invalid&&fRes.depth>=1&&fRes.duration>0){
                    reserved.samples.set(th,{...fRes,pick:{team,start:1}});
                  }
                }
              }
            }
            if(!reserved.samples.has(kp.key)||(kp.floor>0&&!reserved.samples.get(kp.key)?.supremeFloors?.includes(kp.floor)))throw Error('keep');
            table[kp.i]=[reserved];
          }
          // Filter locked members out of every unlocked trip; backfill any stranded trip from unused PC.
          const backupPool=rated.filter(p=>!(byUid.get(p.mon.uid).bit&lockedMask));
          let usedBackupMask=0n;
          for(let j=0;j<count;j++){
            if(lockedByTrip.has(j))continue;
            table[j]=table[j].filter(e=>!(e.team.mask&lockedMask));
            if(!table[j].length){
              const trio=[];
              for(const p of backupPool){
                const b=byUid.get(p.mon.uid).bit;
                if(b&usedBackupMask)continue;
                if(ugCanGo([...trio,p]))trio.push(p);
                if(trio.length===3)break;
              }
              if(trio.length<3){
                // Fallback allowing reuse across candidate rows of different unlocked trips
                trio.length=0;
                for(const p of backupPool){if(ugCanGo([...trio,p]))trio.push(p);if(trio.length===3)break}
              }
              if(trio.length===3){
                const uids=trio.map(p=>p.mon.uid);
                const mask=uids.reduce((m,u)=>m|byUid.get(u).bit,0n);
                usedBackupMask|=mask;
                const team={mons:trio.map(p=>p.mon),power:trio.reduce((v,p)=>v+p.power,0),mask};
                for(const start of new Set([1,ranked[j][0].start])){
                  const row={team,start,samples:new Map()};
                  for(const th of tunnelsFor(j)){
                    const r=await simulateAction(history,job,{uids,themeKey:th,start,seed:base+j});
                    if(r&&!r.invalid&&r.depth>=start&&r.duration>0)row.samples.set(th,r);
                  }
                  if(row.samples.size)table[j].push(row);
                }
              }
            }
          }
        }
        job.stage='按矿道联合概率核对排程';job.pct=Math.max(job.pct||92,verifying?74:95);anchor=clock();
        if(!keeps.length&&!speed&&!verifying&&!input.uncertain&&count<=free.length&&!deep.length){
          const path=plan.path.map((a,i)=>({bay:free.find(b=>b.next===a.themeKey)?.bay,entry:index[i].get(JSON.stringify([a.uids,a.start]))}));
          if(path.every(x=>x.entry&&x.bay!=null))best=await dayRoute({...ctx,path},path.map(x=>[x.entry]),anchor,job);
        }
        if(!best||best.steps.length<count)best=await dayRoute(ctx,table,anchor,job);
        if(!best.steps.length&&!speed)best=null;
        if(!verifying)job.pct=99;
        job.report=quickReport;job.ready=verifying&&!!best;
      }
    }
    if(keeps.length&&(!best||keeps.some(kp=>best.steps.length<=kp.i)))throw Error('keep');
    if(!best){
    // Retain the original lineup allocation as an independent fallback.
    const closeness=i=>ranked[i][0].supremeFloors.at(-1)||Infinity;
    const order=ranked.map((_,i)=>i).sort((a,b)=>dayCmp(ranked[a][0].score,ranked[b][0].score)||closeness(a)-closeness(b));
    let groups=[];
    for(let n=count;n>0;n--){
      groups=dayLineups(pool,n,order.filter(k=>k<n),allowed,visible);
      if(groups.every(x=>x.length))break;
    }
    // Put the first three strong trios in direct competition on every target
    // trip. Pair swaps also release the weaker trio for the original slot.
    if(goal==='supreme'){
      const targets=order.filter(i=>groups[i]?.length&&ranked[i][0].supreme>0);
      const originals=groups.map(g=>[...g].sort((a,b)=>b.power-a.power)[0]);
      const leaders=targets.slice().sort((a,b)=>originals[b].power-originals[a].power).slice(0,3);
      const place=(i,t)=>{if(t&&!groups[i].includes(t))groups[i].push(t)};
      for(const i of targets)for(const j of leaders){
        if(originals[j].power<originals[i].power*.7)continue;
        place(i,originals[j]);place(j,originals[i]);
      }
    }
    const table=groups.map(()=>[]),queue=[];
    const schedule=(i,team,start,keys)=>{
      table[i]??=[];
      let row=table[i].find(x=>x.team===team&&x.start===start);
      if(!row)table[i].push(row={team,start,samples:new Map()});
      for(const th of keys)if(!row.samples.has(th)){
        row.samples.set(th,null);queue.push({row,th,run:base+i});
      }
      return row;
    };
    for(let i=0;i<groups.length;i++)for(const team of groups[i]){
      const avg=team.mons.reduce((sum,m)=>sum+(m.level||1),0)/3;
      const start=avg<60?1:ranked[i].find(x=>x.start<=Math.max(1,(avg-18)*2))?.start||1;
      const tunnels=tunnelsFor(i);
      schedule(i,team,start,tunnels);
      if(goal?.score){for(const opt of ranked[i].slice(0,3))schedule(i,team,opt.start,tunnels)}
      if(goal==='supreme'&&avg>=75){
        const opts=ranked[i].filter(x=>x.supreme>0);
        const low=[...opts].sort((a,b)=>a.supremeFloors[0]-b.supremeFloors[0]||a.start-b.start)[0];
        if(low&&low.start!==start)schedule(i,team,low.start,tunnels);
      }
    }
    const replay=async()=>{
      const tasks=queue.splice(0);
      await ugRunPool(tasks,async({row,th,run})=>{
        const {team,start}=row;
        const uids=team.mons.map(m=>m.uid);
        const res=await simulateAction(history,job,{uids,themeKey:th,start,seed:run});
        row.samples.set(th,res);job.done++;
        const ceil=verifying?87:96;
        job.pct=Math.max(job.pct||8,Math.min(ceil,8+(ceil-8)*job.done/Math.max(1,job.total)));
      },job,job.useSandbox?Math.max(1,job.workers):1);
    };
    if(queue.length){
      job.stage='准备探险模拟';job.total=queue.length+count*12;
      await ugPrepareSandbox(job);
      if(!job.useSandbox)throw Error("sandbox");
      if(deep.length){
        await scoutDeep(deep,pool,byUid,history,job,base);
        const priority=new Map(deep.map(t=>[base+t.i,Math.max(...t.starts.flatMap(o=>o.supremeFloors))]));
        queue.sort((a,b)=>(priority.get(b.run)||0)-(priority.get(a.run)||0));
      }
      job.stage='比较队伍与矿道';
      await replay();
      // Check the lowest start for any trio failing its initial probe. Store all
      // eligible themes so the second pass can move it to a different bay.
      for(const [i,entries] of table.entries())for(const row of [...entries]){
        if(row.start>1&&[...row.samples.values()].some(x=>x.depth<row.start||!x.loot.slice(0,5).some(Boolean)))
          schedule(i,row.team,1,tunnelsFor(i));
      }
      if(queue.length){job.stage='复核低层起点';job.total+=queue.length;await replay()}
      job.stage='比较派遣顺序';
      const first=await dayRoute(ctx,table,clock(),job);
      for(const [i,step] of first.steps.entries()){
        const list=ranked[i];
        const starts=step.known||goal?.score?list:list.filter(x=>x.start!==step.entry.start).slice(0,1);
        for(const x of starts)schedule(i,step.entry.team,x.start,step.th);
        if(step.depth<step.entry.start)schedule(i,step.entry.team,1,step.th);
      }
      job.stage='复核起点与归来时间';job.total=job.done+queue.length+1;
      await replay();
    }
    anchor=clock();best=await dayRoute(ctx,table,anchor,job);
    job.report=quickReport;
    job.ready=job.scope.verify==='sample'&&!!best.steps.length;
    // A high-scoring prefix can use the last preselected team of a later
    // trip. Fill the suffix from the actual unused PC before falling back to
    // another full route. Never sacrifice a feasible departure to a shortlist.
    if(best.steps.length>0&&best.steps.length<count){
      const prefix=best.steps.length,mask=best.mask;
      const unused=pool.map((p,k)=>({p,bit:1n<<BigInt(k)})).filter(x=>!(x.bit&mask));
      const bits=new Map(unused.map(x=>[x.p,x.bit]));
      const rankedFree=unused.map(x=>x.p).sort((a,b)=>b.power-a.power);
      const extra=[],trios=[];
      // Even after a roster conflict the best remaining trios should go to
      // the most promising future runs, not simply the first unfilled run.
      while(trios.length<count-prefix){
        const three=[];
        for(const p of rankedFree){
          if(ugCanGo(three.concat(p)))three.push(p);
          if(three.length===3)break;
        }
        if(three.length!==3)break;
        for(const p of three)rankedFree.splice(rankedFree.indexOf(p),1);
        trios.push({power:three.reduce((n,p)=>n+p.power,0),mons:three.map(p=>p.mon),mask:three.reduce((m,p)=>m|bits.get(p),0n)});
      }
      const unfilled=order.filter(i=>i>=prefix&&i<prefix+trios.length);
      for(const [j,i] of unfilled.entries()){
        const team=trios[j];
        table[i]??=[];
        const starts=new Set([1,ranked[i][0].start]);
        if(goal==='supreme')for(const r of ranked[i])if(r.supreme)starts.add(r.start);
        for(const start of starts)schedule(i,team,start,tunnelsFor(i));
        extra[i-prefix]=table[i].filter(x=>x.team===team);
      }
      if(extra.length){
        job.stage='用剩余队员补足趟次';job.total=job.done+queue.length+1;
        await replay();
        anchor=clock();
        const extended=await dayRoute(ctx,best.steps.map(s=>[s.entry]).concat(extra),anchor,job);
        if(routeCmp(extended,best,goal)<0)best=extended;
      }
    }
    // A concentrated lineup can strand the remaining teams. Test exchanges
    // before fixing the reserves. Keep each pair disjoint and replay BOTH
    // sides, including the donor, against the original full-day schedule.
    if(goal==='supreme'&&best.steps.length>1){
      const plan=best.steps, options=plan.map(s=>[s.entry]);
      const weak=order.filter(i=>plan[i]&&plan[i].productive<1-1e-7);
      const donors=order.filter(i=>plan[i]?.productive>=1-1e-7)
        .sort((i,j)=>plan[j].power-plan[i].power);
      const trio=i=>plan[i].entry.team.mons.map(m=>byUid.get(m.uid).p).sort((a,b)=>b.power-a.power);
      const offer=(i,ps)=>{
        const mask=ps.reduce((m,p)=>m|byUid.get(p.mon.uid).bit,0n);
        const team=table[i].find(row=>row.team.mask===mask)?.team||
          {mask,mons:ps.map(p=>p.mon),power:ps.reduce((n,p)=>n+p.power,0)};
        const start=plan[i].entry.start;
        for(const from of new Set([start,1])){
          schedule(i,team,from,tunnelsFor(i));
          const row=table[i].find(x=>x.team===team&&x.start===from);
          if(!options[i].includes(row))options[i].push(row);
        }
      };
      for(const [k,i] of weak.slice(0,6).entries()){
        if(!donors.length)break;
        const j=donors[k%donors.length],a=trio(i),b=trio(j);
        // Try a different member when one donor can help several short runs.
        const pos=2-Math.floor(k/donors.length)%3;
        if(b[pos].power<=a[2].power)continue;
        [a[2],b[pos]]=[b[pos],a[2]];
        if(!ugCanGo(a)||!ugCanGo(b))continue;
        offer(i,a);offer(j,b);
      }
      if(queue.length){
        job.stage='复核低收益队伍与跨趟换人';job.total=job.done+queue.length+1;
        await replay();
        anchor=clock();
        best=await dayRoute({...ctx,seeds:[plan]},options,anchor,job);
      }
    }
    timeSaved=0;
    // Reserve all teams in the draft. Assign spare members once, prioritizing
    // trips with a Supreme drop. Any choice in a branch then leaves every later
    // branch legal, even before the next refresh from the game.
    if(best.steps.length){
      const draft=best.steps;
      const used=new Set(draft.flatMap(s=>s.entry.team.mons.map(m=>m.uid)));
      const spare=pool.filter(p=>!used.has(p.mon.uid)).sort((a,b)=>b.power-a.power);
      const reserves=draft.map(()=>[]);
      const priority=order.filter(i=>i<draft.length);
      const valuable=priority.filter(i=>ranked[i].some(x=>x.supreme));
      // Allocate substitutes to weak trios too. Do not starve ordinary trips.
      const alloc=priority.sort((i,j)=>Number(valuable.includes(j))-Number(valuable.includes(i))||
        dayCmp(rewardScore(draft[j],goal),rewardScore(draft[i],goal)));
      for(let round=0;round<6&&spare.length;round++){
        for(const i of alloc){
          if(!spare.length)break;
          reserves[i].push(spare.shift());
        }
      }
      const actions=draft.map(()=>new Map());
      const addTrial=(i,team,start,th)=>{
        schedule(i,team,start,[th]);
        const a=table[i].find(x=>x.team===team&&x.start===start);
        const options=actions[i].get(th)||new Set();
        options.add(a);actions[i].set(th,options);
      };
      for(const [i,s] of draft.entries()){
        const baseTeam=s.entry.team,options=ranked[i],candidates=baseTeam.mons.map(m=>byUid.get(m.uid).p).concat(reserves[i]);
        const special=options.filter(x=>x.supreme>0);
        const teams=new Map([[baseTeam.mask,baseTeam]]);
        for(const th of tunnelsFor(i)){
          const weight=p=>p.power*Math.sqrt(Math.max(.2,Math.min(4,p.fit[th])));
          const trio=[];
          for(const p of [...candidates].sort((a,b)=>weight(b)-weight(a))){
            if(ugCanGo(trio.concat(p)))trio.push(p);
            if(trio.length===3)break;
          }
          if(trio.length===3){
            const mask=trio.reduce((acc,p)=>acc|byUid.get(p.mon.uid).bit,0n);
            if(!teams.has(mask))teams.set(mask,{mask,power:trio.reduce((n,p)=>n+p.power,0),mons:trio.map(p=>p.mon)});
          }
          const fit=t=>t.mons.reduce((sum,m)=>sum+weight(byUid.get(m.uid).p),0);
          const specialist=[...teams.values()].sort((a,b)=>fit(b)-fit(a))[0];
          // Reuse all starts already replayed for this team in the draft.
          for(const row of table[i])if(row.team===baseTeam&&row.samples.has(th))addTrial(i,baseTeam,row.start,th);
          addTrial(i,baseTeam,s.entry.start,th);
          const trials=new Set([baseTeam,specialist]);
          if(specialist!==baseTeam)addTrial(i,specialist,s.entry.start,th);
          for(const team of trials){
            if(goal==='supreme'&&special.length){
              // A lower bonus can win when the fight is lost before a later drop.
              for(const x of special)addTrial(i,team,x.start,th);
            }else if(team!==baseTeam||!s.known){
              const avg=team.mons.reduce((sum,m)=>sum+m.level,0)/3;
              addTrial(i,team,avg<60?1:options[0].start,th);
            }
          }
        }
      }
      job.stage='逐条矿道验证队伍';job.total=job.done+queue.length+1;
      await replay();
      for(const [i,map] of actions.entries())for(const [th,rows] of map){
        if(![...rows].some(row=>{
          const x=row.samples.get(th);return x&&!x.invalid&&x.depth>=row.start;
        }))addTrial(i,draft[i].entry.team,1,th);
      }
      if(queue.length){job.total=job.done+queue.length+1;await replay()}
      const byTime=(a,b)=>dayCmp(rewardScore(a,goal),rewardScore(b,goal))||
        a.duration-b.duration||a.pick.team.power-b.pick.team.power;
      const byReward=(a,b)=>dayCmp(rewardScore(a,goal),rewardScore(b,goal))||
        a.pick.team.power-b.pick.team.power||a.duration-b.duration;
      const policy=(map,i,compare)=>{
        const samples=new Map();
        for(const [th,rows] of map){
          let winner;
          for(const row of rows){
            const res=row.samples.get(th);
            if(!res||res.invalid||res.depth<row.start)continue;
            const option={...res,pick:{team:row.team,start:row.start}};
            if(!winner||compare(option,winner)<0)winner=option;
          }
          if(winner)samples.set(th,winner);
        }
        const {team,start}=draft[i].entry;
        return {team,start,samples};
      };
      const policies=actions.map((map,i)=>policy(map,i,byReward));
      job.stage='核对全天收回顺序';
      anchor=clock();
      const conditional=await dayRoute(ctx,policies.map(e=>[e]),anchor,job);
      const original=await dayRoute({...ctx,protect:draft},draft.map(x=>[x.entry]),anchor,job);
      // Never trade away a Supreme already found just to fit a final zero-drop run.
      best=routeCmp(conditional,original,goal)<0?conditional:original;
      // Keep the first full expedition schedule as the reference. Each trip
      // has its own roster (including reserves), shared only by its alternatives.
      const baseline=best;
      job.stage=goal==='supreme'?'核对各档晶洞与并行耗时':'复核全天晶洞与糖果';
      for(const [i,step] of baseline.steps.entries()){
        const byYield=ranked[i];
        for(const key of step.th){
          const res=step.entry.samples.get(key);
          if(!res||res.invalid)continue;
          const team=res.pick?.team||step.entry.team;
          const needed=res.loot[4];
          const promising=byYield.filter(x=>x.supreme>=needed);
          const starts=new Set(promising.slice(0,step.known?3:1).map(x=>x.start));
          if(!needed)starts.add(1);
          for(const start of starts)addTrial(i,team,start,key);
        }
      }
      if(queue.length){job.total=job.done+queue.length+1;await replay()}
      const choices=baseline.steps.map((step,i)=>{
        const samples=new Map();
        for(const [th,rows] of actions[i]){
          const prev=step.entry.samples.get(th);
          const picks=[];
          if(prev&&!prev.invalid)picks.push({...prev,pick:prev.pick||{team:step.entry.team,start:step.entry.start}});
          for(const action of rows){
            const res=action.samples.get(th);
            if(!res||res.invalid||res.depth<action.start||prev&&!keepsRare(prev.loot,res.loot,false))continue;
            picks.push({...res,pick:{team:action.team,start:action.start}});
          }
          picks.sort(byReward);
          if(picks.length)samples.set(th,picks[0]);
        }
        return [step.entry,{team:step.entry.team,start:step.entry.start,samples}];
      });
      const improved=await dayRoute({...ctx,protect:baseline.steps},choices,anchor,job);
      if(dayUpgrade(baseline,improved,goal))best=improved;
      job.stage='保持晶洞收益，比较收回时间';
      const reference=best;
      // Probe at most one later start for each long branch. X-ray counts
      // only screen candidates; real team replays decide the rewards and time.
      for(const [i,entry] of policies.entries())for(const [key,res] of entry.samples){
        if(res.duration<3600000)continue;
        const start=Math.max(0,...ranked[i].filter(x=>x.start>res.pick.start&&x.start+20<=res.depth&&
          keepsRare(res.loot,x.goods,true)).map(x=>x.start));
        if(start)addTrial(i,res.pick.team,start,key);
      }
      if(queue.length){job.total=job.done+queue.length+1;await replay()}
      const entries=reference.steps.map((step,i)=>{
        const opts=new Set([step.entry,draft[i].entry,policies[i]]);
        const quick=policy(actions[i],i,byTime);
        const same=e=>[...quick.samples].every(([th,s])=>{
          const picked=e.samples.get(th)?.pick||e;
          return picked.team===s.pick.team&&picked.start===s.pick.start&&e.samples.has(th);
        });
        if(![...opts].some(same))opts.add(quick);
        return [...opts];
      });
      best=await dayRoute({...ctx,harvest:false,reference},entries,anchor,job);
      timeSaved=reference.finish-best.finish;
      if(timed){
        job.stage='按最晚收回时间比较各档晶洞';
        for(const [i,map] of actions.entries())for(const [th,rows] of map){
          const usable=[...rows].filter(x=>!x.samples.get(th)?.invalid&&x.samples.get(th)?.depth>=x.start);
          const lead=usable.sort((a,b)=>dayCmp(rewardScore(a.samples.get(th)),rewardScore(b.samples.get(th))))[0];
          if(!lead)continue;
          const depth=lead.samples.get(th).depth;
          const opts=ranked[i].filter(x=>x.start<=depth);
          const fast=Math.max(1,...opts.filter(x=>x.start+10<=depth).map(x=>x.start));
          const target=opts[0];
          for(const start of new Set([fast,target?.start||1]))addTrial(i,lead.team,start,th);
        }
        if(queue.length){job.total=job.done+queue.length+1;await replay()}
        // Only deadline-checked schedules can leave this stage.
        const roomy=actions.map((map,i)=>deadlineOptions(map,draft[i].entry));
        for(const plan of [best,reference])for(const [i,step] of plan.steps.entries()){
          if(!roomy[i].includes(step.entry))roomy[i].push(step.entry);
        }
        anchor=clock();
        const limit={...ctx,until};
        const direct=await dayRoute(limit,table,anchor,job);
        const adaptive=await dayRoute({...limit,seeds:[best.steps,reference.steps]},roomy,anchor,job);
        best=timedCmp(direct,adaptive)<=0?direct:adaptive;
        timeSaved=0;
      }
    }
    if(timed&&!best.steps.length&&table.length&&clock()<until){
      anchor=clock();
      best=await dayRoute({...ctx,until},table,anchor,job);
    }
    // Secondary search on complete schedules. A branch-specific replacement
    // reserves every UID it could use, even before its tunnel is drawn.
    if(goal==='supreme'&&table.length&&best.steps.length){
      const limit={...ctx,coverage:true,until};
      const maskOf=mons=>mons.reduce((m,p)=>m|byUid.get(p.uid).bit,0n);
      const fixed=entry=>{
        let mask=entry.team.mask;
        for(const r of entry.samples.values())if(r?.pick)mask|=r.pick.team.mask;
        return {...entry,team:{...entry.team,mask}};
      };
      let baseSteps=best.steps;
      let locked=baseSteps.map(s=>fixed(s.entry));
      const missing=ranked.map((list,i)=>({i,starts:list.filter(x=>x.supreme>=2)}))
        .filter(x=>x.starts.length&&(baseSteps[x.i]?.sure||0)<x.starts[0].supreme);
      const weakest=ranked.map((_,i)=>i).filter(i=>!baseSteps[i]||baseSteps[i].productive<1-1e-7);
      const teamFor=(i,ps)=>{
        const mons=ps.map(p=>p.mon),mask=maskOf(mons);
        return table[i]?.find(r=>r.team.mask===mask)?.team||
          {mask,mons,power:ps.reduce((v,p)=>v+p.power,0)};
      };
      const flush=async stage=>{
        if(!queue.length)return;
        const batchTotal=queue.length;
        let localDone=0;
        const tasks=queue.splice(0);
        job.stage=stage+' · 0/'+batchTotal;job.total=job.done+batchTotal+1;
        await ugRunPool(tasks,async({row,th,run})=>{
          const {team,start}=row;
          const uids=team.mons.map(m=>m.uid);
          const res=await simulateAction(history,job,{uids,themeKey:th,start,seed:run});
          row.samples.set(th,res);job.done++;localDone++;
          job.stage=stage+' · '+localDone+'/'+batchTotal;
          const ceil=verifying?87:98;
          job.pct=Math.max(job.pct||8,Math.min(ceil,8+(ceil-8)*job.done/Math.max(1,job.total)));
        },job,job.useSandbox?Math.max(1,job.workers):1);
      };
      // A high scan ceiling is not evidence the party can reach it. Test
      // actual combat at non-dominated dual starts without duplicating
      // dominated low-floor starts across all unknown tunnels.
      const generalTop=[];
      for(const p of rated){
        if(ugCanGo([...generalTop,p]))generalTop.push(p);
        if(generalTop.length===3)break;
      }
      const counterCache=new Map();
      const counterTeamFor=key=>{
        if(counterCache.has(key))return counterCache.get(key);
        const weight=p=>p.power*Math.sqrt(Math.max(.2,Math.min(4,p.fit[key])));
        const top=[];
        for(const p of [...pool].sort((a,b)=>weight(b)-weight(a))){
          if(ugCanGo([...top,p]))top.push(p);
          if(top.length===3)break;
        }
        const entry=top.length===3?{ps:top,score:top.reduce((n,p)=>n+weight(p),0)}:null;
        counterCache.set(key,entry);
        return entry;
      };
      const pickDualStarts=list=>{
        const out=[];
        let bestSecond=Infinity;
        for(const opt of [...list].sort((a,b)=>b.start-a.start||(a.supremeFloors?.[1]??Infinity)-(b.supremeFloors?.[1]??Infinity))){
          const f2=opt.supremeFloors?.[1]??Infinity;
          if(f2<bestSecond){
            out.push(opt);bestSecond=f2;
            if(out.length>=2)break;
          }
        }
        return out.length?out:list.slice(0,2);
      };
      const shots=[];
      const shownSet=new Set(free.map(b=>b.next).filter(Boolean));
      for(const {i,starts} of missing){
        const allKeys=tunnelsFor(i);
        const keys=allKeys.length<=4?allKeys:[...new Set([
          ...allKeys.filter(k=>shownSet.has(k)),
          ...allKeys.map(k=>({k,s:counterTeamFor(k)?.score||0})).sort((a,b)=>b.s-a.s).slice(0,3).map(x=>x.k)
        ])];
        const chosenStarts=pickDualStarts(starts);
        const genTeam=generalTop.length===3?teamFor(i,generalTop):null;
        for(const key of keys){
          const ctr=counterTeamFor(key);
          const ctrTeam=ctr?teamFor(i,ctr.ps):null;
          const teams=new Set([genTeam,ctrTeam].filter(Boolean));
          for(const team of teams){
            for(const opt of chosenStarts)schedule(i,team,opt.start,[key]);
          }
        }
      }
      await flush('复核双至尊起点与克制队伍');
      // If the general and counter trios both stop short, try other
      // compatible lineups on the closest themes instead of stopping there.
      for(const {i,starts} of missing){
        const near=new Map();
        let hit=false;
        for(const opt of starts)for(const row of table[i]||[]){
          if(row.start!==opt.start)continue;
          for(const [key,r] of row.samples){
            if(!r||r.invalid||!r.duration||timed&&r.duration>until-clock())continue;
            if(r.loot[4]>=2){hit=true;break}
            const gap=opt.supremeFloors[1]-r.depth;
            if(!near.has(key)||gap<near.get(key).gap)near.set(key,{key,gap,start:row.start});
          }
        }
        if(hit)continue;
        for(const {key,start} of [...near.values()].sort((a,b)=>a.gap-b.gap).slice(0,2)){
          const weight=p=>p.power*(.7+.3*Math.sqrt(Math.min(4,p.fit[key])));
          const shortlist=[...pool].sort((a,b)=>weight(b)-weight(a)).slice(0,8);
          const choices=ugThrees(shortlist).filter(ugCanGo).map(ps=>({ps,score:ps.reduce((n,p)=>n+weight(p),0)}));
          let budget=12;
          for(const {ps} of choices.sort((a,b)=>b.score-a.score)){
            const team=teamFor(i,ps);
            if(table[i].some(e=>e.team===team&&e.start===start&&e.samples.has(key)))continue;
            schedule(i,team,start,[key]);
            if(!--budget)break;
          }
        }
      }
      await flush('复核接近第二个至尊的矿道');
      // Admit only verified hits into the extra route search. The normal
      // schedule stays available even if all of the deep probes failed.
      const goals=new Map(missing.map(({i})=>[i,2]));
      for(const {i,rows} of deep){
        if(!table[i])continue;
        for(const entry of rows.values()){
          if(![...entry.samples.values()].some(r=>r&&!r.invalid&&r.duration>0&&r.depth>=entry.start&&
            r.loot[4]>0&&r.supremeFloors.some(f=>f>=DEEP_SUPREME)))continue;
          table[i].push(entry);
          if(!goals.has(i)&&!baseSteps[i]?.sure)goals.set(i,1);
        }
      }
      for(const [i,need] of goals){
        const choices=[];
        for(const entry of table[i]||[])for(const [key,r] of entry.samples){
          if(!r||r.invalid||r.loot[4]<need||timed&&r.duration>until-clock())continue;
          if(need===1&&!r.supremeFloors.some(f=>f>=DEEP_SUPREME))continue;
          const bay=free.find(b=>b.next===key)?.bay??initial.find(b=>b.next===key)?.bay;
          choices.push({i,entry,key,r,bay});
        }
        choices.sort((a,b)=>b.r.loot[4]-a.r.loot[4]||Number(a.bay==null)-Number(b.bay==null)||
          b.r.loot[3]-a.r.loot[3]||a.r.duration-b.r.duration);
        const used=new Set();
        for(const x of choices){
          if(used.has(x.key))continue;
          used.add(x.key);shots.push(x);
          if(used.size>=2)break;
        }
      }
      // Rank weak trips by the first reachable geode, then give each one a
      // lead before distributing second and third members. Keep successful
      // Supreme/legendary teams intact unless testing a different double.
      const options=ranked.map((_,i)=>new Set(locked[i]?[locked[i]]:[]));
      const firstDrop=i=>ranked[i].find(x=>x.start===1)?.firstGem||scanDepth+1;
      function rotate(shot){
        let reserved=shot?.entry.team.mask||0n;
        const open=[];
        for(const i of order){
          if(i===shot?.i)continue;
          const s=baseSteps[i],mask=locked[i]?.team.mask;
          if(s&&(s.loot[4]||s.loot[3])&&!(mask&reserved))reserved|=mask;
          else open.push(i);
        }
        open.sort((a,b)=>firstDrop(b)-firstDrop(a));
        const freePC=new Set(pool.filter(p=>!(byUid.get(p.mon.uid).bit&reserved)));
        const lineups=ranked.map(()=>[]);
        for(let k=0;k<3;k++)for(const i of k===1?[...open].reverse():open){
          const step=baseSteps[i],line=lineups[i];
          let top,value=-1;
          for(const p of freePC){
            const fit=step?step.th.reduce((n,t,j)=>n+Math.min(4,p.fit[t])*step.weights[j],0):1;
            const merit=p.power*(.7+.3*Math.sqrt(fit));
            if(merit>value&&ugCanGo([...line,p])){top=p;value=merit}
          }
          if(top){line.push(top);freePC.delete(top)}
        }
        for(const i of open){
          const ps=lineups[i];if(ps.length!==3)continue;
          const t=teamFor(i,ps),keys=tunnelsFor(i);
          options[i].add(schedule(i,t,1,keys));
          if(ps.some(p=>p.mon.level>=90)&&ranked[i][0].start>1)
            options[i].add(schedule(i,t,ranked[i][0].start,keys));
        }
      }
      if(weakest.length)rotate(null);
      for(const shot of shots.slice(0,3)){
        options[shot.i].add(shot.entry);
        rotate(shot);
      }
      if(weakest.length||missing.length||deep.length){
        await flush('分散主力，复核每趟的首个晶洞');
        // Search ordinary candidates too. Existing rows contain raw teams
        // only, so all potential same-day member conflicts remain excluded.
        const consider=async (rows,pin)=>{
          const improved=await dayRoute({...limit,pin},rows,clock(),job);
          if(coverageCmp(improved,best)<0){best=improved;timeSaved=0}
        };
        const lineups=options.map(set=>[...set]);
        if(weakest.length||shots.length)await consider(lineups);
        await consider(table);
        for(const shot of shots.slice(0,4)){
          const forced=lineups.map((g,i)=>i===shot.i?[shot.entry]:
            [...new Set([...g,...table[i]||[]])].filter(e=>!(e.team.mask&shot.entry.team.mask)));
          if(forced.slice(0,shot.i).some(g=>!g.length))continue;
          const pin=shot.bay!=null&&(shot.i===0||initial.length>1)?{bay:shot.bay,index:shot.i}:null;
          await consider(forced,pin);
        }
        if(best.productive<best.steps.length-1e-7){
          // A carry released from a deep run can regain a lost legendary on
          // another seed. Try both ends of the exchange and compare the day.
          baseSteps=best.steps;
          locked=baseSteps.map(s=>fixed(s.entry));
          for(const [i,set] of options.entries()){
            set.clear();
            if(locked[i])set.add(locked[i]);
          }
          rotate(null);
          const teamAt=i=>{
            const s=baseSteps[i],k=s.weights.indexOf(Math.max(...s.weights));
            return (s.entry.samples.get(s.th[k]).pick||s.entry).team.mons.map(m=>byUid.get(m.uid).p).sort((a,b)=>b.power-a.power);
          };
          const near=i=>Math.min(...ranked[i].map(x=>x.firstLegend||Infinity));
          const receivers=baseSteps.map((_,i)=>i).filter(i=>baseSteps[i].productive<1-1e-7)
            .sort((a,b)=>near(a)-near(b)||firstDrop(a)-firstDrop(b));
          const donors=baseSteps.map((_,i)=>i).filter(i=>baseSteps[i].productive>=1-1e-7)
            .sort((a,b)=>teamAt(b)[1].power-teamAt(a)[1].power);
          const exchanges=[];
          for(let k=0;k<Math.min(5,receivers.length*2)&&donors.length;k++){
            const i=receivers[k%receivers.length],j=donors[k%Math.min(3,donors.length)];
            const a=teamAt(i),b=teamAt(j),pos=1+Math.floor(k/Math.min(3,donors.length))%2;
            if(b[pos].power<=a[2].power)continue;
            [a[2],b[pos]]=[b[pos],a[2]];
            if(!ugCanGo(a)||!ugCanGo(b))continue;
            const giver=teamFor(j,b),receiver=teamFor(i,a);
            const left=[],right=[];
            for(const start of new Set(baseSteps[j].th.map(t=>locked[j].samples.get(t)?.pick?.start||locked[j].start))){
              const row=schedule(j,giver,start,tunnelsFor(j));
              left.push(row);options[j].add(row);
            }
            const starts=new Set([1]);
            if(donors.length<=3){
              for(const opt of ranked[i])if(opt.start<=75&&opt.firstLegend===near(i))starts.add(opt.start);
            }
            for(const start of starts){
              const row=schedule(i,receiver,start,tunnelsFor(i));
              right.push(row);options[i].add(row);
            }
            exchanges.push({i,j,left,right});
          }
          await flush('复核主力换队后的两趟收益');
          await consider(options.map(g=>[...g]));
          // Keep a temporarily weaker prefix alive if the released carry
          // can make up its losses several trips later.
          if(donors.length<=3)for(const {i,j,left,right} of exchanges){
            const max=(rows,tier)=>Math.max(0,...rows.flatMap(row=>[...row.samples.values()].map(r=>r.loot[tier])));
            if(max(left,4)+max(right,4)<baseSteps[j].loot[4]||
              max(left,3)+max(right,3)<baseSteps[j].loot[3])continue;
            await consider(locked.map((e,k)=>k===i?right:k===j?left:[e]));
          }
        }
      }
      // Replay the previous winner at the current clock. Deadlines, game
      // reset, bay returns and theme conflicts are checked again on every run.
      const candidates=[best.steps,...history.plans];
      anchor=clock();
      let winner=null;
      for(const path of candidates){
        const r=await dayRoute({...limit,path},path.map(s=>[s.entry]),anchor,job);
        if(!winner||coverageCmp(r,winner)<0)winner=r;
      }
      if(winner.steps.length!==best.steps.length||winner.steps.some((s,i)=>s.entry!==best.steps[i].entry||s.bay!==best.steps[i].bay))timeSaved=0;
      best=winner;
      if(!job.stop&&best.steps.length){
        const plan=best.steps.map(({entry,bay})=>({entry,bay}));
        history.plans=[plan,...history.plans].slice(0,6);
      }
    }
    }
    let proof,benchmark;
    if(job.scope.verify==='sample'&&count){
      const started=ugPerfNow();
      try{
        if(!job.useSandbox){
          await ugPrepareSandbox(job);
          if(!job.useSandbox)throw Error('sandbox');
        }
        const first=dayBays(st,now).bays;
        if(first.some(b=>!b.next||b.busy&&!b.shown))throw Error('unobserved');
        if(job.stop)throw Error('stopped');
        let origin=clock();
        let {bays,returns}=dayBays(st,origin);
        let {problem,refs}=await proofInput({goal,pool,n:count,base,all,history,bays,initial:best,anchor:origin,deadline,until,lockedByTrip});
        if(!problem.actions.length)throw Error('empty');
        job.stage='验证可行路线和收益上界';
        job.pct=Math.max(job.pct||74,88);
        let previousMs=0;
        function decode(result,preview){
        // Keep launch offsets and collection order. Delaying every launch
        // only increases readiness of bays already occupied at search start.
        origin=Math.max(origin,clock());
        if(result.steps.some(s=>origin+s.at>=deadline||until!=null&&origin+s.end>until))throw Error('expired');
        returns=dayBays(st,origin).returns;
        const route=proofRoute(result,refs,problem,all,returns,origin,base,st.sent);
        if(!route.steps.length&&best.steps.length&&origin>=Math.min(deadline,until??Infinity)){
          route.cut=true;
        }else if(!route.steps.length&&best.steps.length)throw Error('empty');
        if(!preview&&!lockedByTrip.size)history.verified=result.steps.map((step,i)=>({bay:step.bay,at:step.at,keys:step.ids.map(id=>{
          const a=problem.actions[id];
          return actionKey(a.roster.map(j=>pool[j].mon.uid),all[a.t],a.start,base+i);
        })}));
        const {states,cuts,hits,ms,lower,upper,first:index,exact,baseline,packStates}=result;
        const failed=Array.from(history.samples.values()).filter(r=>r?.invalid).length;
        const delta=index>=0?BigInt(result.bound[index])-BigInt(result.value[index]):0n;
        const unit=BigInt(result.unit)*(goal?.muMs&&index===1?BigInt(goal.muMs):1n);
        const gap=Number((delta*1000n+unit-1n)/unit)/1000;
        const proof={manual:!!result.manual,states,cuts,hits,ms:ms+previousMs,lower,upper,first:index,exact,baseline,packStates,failed,gap,
          sims:job.sims,cache:job.hits,actions:problem.actions.length,preference:goal?.weights?3:goal?.mu?4:problem.preference?(problem.preference.balanced?1:2):0,
          muLegend:goal?.mu?goal.muLegend:null,lockedCount:lockedByTrip.size,
          trips:count,elapsed:Math.round(ugPerfNow()-started),
          totalMs:Math.max(0,Date.now()-job.startedAt)};
        const benchmark={problem,stats:proof,value:result.value,bound:result.bound,unit:result.unit,steps:result.steps};
          return {route,proof,benchmark};
        }
        async function verifyTable(){
          if(job.gate)await job.gate;
          if(job.stop)throw Error('stopped');
          job.verifying=true;
          problem.autoPause=job.scope.autoPause;
          job.describeDeep=path=>{
            let top=null;
            for(const [i,step] of path.entries())for(const id of step.ids){
              const ref=refs[id],a=problem.actions[id];
              if(!ref||!a)continue;
              for(const floor of ref.r.supremeFloors||[]){
                if(floor<DEEP_SUPREME||floor>scanDepth||floor<=(top?.floor||0))continue;
                top={floor,text:'当前可行方案 · 第 '+(st.sent+i+1)+' 趟 · '+(step.bay+1)+' 号栏 · '+labelTheme(all[a.t])+' · F'+ref.start+'→'+ref.r.depth+' · F'+floor+' 至尊 · '+ref.team.mons.map(m=>(m.shiny?'★':'')+monName(m)).join('／')};
              }
            }
            return top?.text||'';
          };
          job.report=result=>{
            if(!result?.steps?.length)return quickReport();
            const x=decode(result,true);
            return report(x.route,origin,x.proof,x.benchmark,0,true);
          };
          try{return await ugSbCall('proof',{problem})}
          finally{job.verifying=false;job.searchStats=null;job.report=quickReport;job.pausing=false}
        }
        let result=await verifyTable();
        if(job.stop)throw Error('stopped');
        if(!result?.ok||!Array.isArray(result.steps))throw Error('worker');
        // An improved prefix can strand every original candidate for a
        // later trip. Try filling those gaps from the actual unused box.
        const n=result.steps.length;
        if(!result.manual&&n>0&&n<count&&job.valid()){
          const used=new Set(result.steps.flatMap(s=>s.ids.flatMap(id=>problem.actions[id].roster)));
          const lockedPoolIds=new Set(keeps.flatMap(kp=>kp.uids.map(u=>pool.findIndex(p=>p.mon.uid===u))).filter(idx=>idx>=0));
          const left=pool.filter((_,i)=>!used.has(i)&&!lockedPoolIds.has(i)).sort((a,b)=>b.power-a.power);
          const fill=[],work=[];
          for(let i=n;i<count;i++){
            if(lockedByTrip.has(i)){fill.push(null);continue}
            const team=[];
            for(const p of left){
              if(ugCanGo([...team,p]))team.push(p);
              if(team.length===3)break;
            }
            if(team.length!==3)break;
            for(const p of team)left.splice(left.indexOf(p),1);
            const uids=team.map(p=>p.mon.uid);
            fill.push(team.map(p=>pool.indexOf(p)).join(','));
            for(const themeKey of all)work.push({uids,themeKey,start:1,seed:base+i});
          }
          if(work.length){
            job.stage='复核剩余队员能否补齐后续趟次';
            job.total=job.done+work.length;
            await ugRunPool(work,async a=>{await simulateAction(history,job,a);job.done++;job.pct=Math.max(job.pct||88,Math.min(96,88+8*job.done/Math.max(1,job.total)))},job,job.workers);
            if(job.stop)throw Error('stopped');
            const old=problem;
            previousMs=result.ms;
            origin=clock();
            ({bays,returns}=dayBays(st,origin));
            ({problem,refs}=await proofInput({goal,pool,n:count,base,all,history,bays,initial:best,anchor:origin,deadline,until,lockedByTrip}));
            problem.warm=result.steps.map((s,i)=>{
              const ids=old.trips[i][s.group];
              return {bay:s.bay,at:s.at,group:problem.trips[i].findIndex(r=>r.length===ids.length&&ids.every(id=>r.includes(id)))};
            });
            for(const [j,key] of fill.entries()){
              if(lockedByTrip.has(n+j)){problem.warm.push({group:0});continue}
              const group=problem.trips[n+j].findIndex(r=>{
                const a=problem.actions[r[0]];
                return a?.start===1&&a.roster.join(',')===key;
              });
              if(group<0)break;
              problem.warm.push({group});
            }
            job.stage='验证补齐后的派遣顺序';
            result=await verifyTable();
            if(job.stop)throw Error('stopped');
            if(!result?.ok||!Array.isArray(result.steps))throw Error('worker');
          }
        }
        if(moved())throw Error('stale');
        job.ready=false;
        const solved=decode(result,false);
        best=solved.route;anchor=origin;timeSaved=0;proof=solved.proof;benchmark=solved.benchmark;

      }catch(err){
        if(job.stop)throw Error('stopped');
        if(err.message==='stale')throw err;
        // If verification was unavailable, recheck the original route
        // against the current clock before returning it as a heuristic.
        anchor=clock();
        if(moved())throw Error('stale');
        const path=best.steps;
        best=await dayRoute({...ctx,until,path},path.map(s=>[s.entry]),anchor,job);
        timeSaved=0;
        proof={error:err.message==='expired'?'验证期间剩余时间已变化，已按当前时间重新检查。':err.message==='unobserved'?'有栏位尚未显示下一主题。':err.message==='empty'?'当前没有能通过验证的方案。':'验证暂未完成。'};
      }
    }
    if(job.gate)await job.gate;
    return report(best,anchor,proof,benchmark,timeSaved,false);
    async function report(best,anchor,proof,benchmark,timeSaved,preview){
    const prices=ugGeodeW();
    if(moved())throw Error('stale');
    // Report the actual search range, not an impossibility claim. Consider
    // only the starts which contain this drop and the current expedition seed.
    const deepChecks=[],byRun=new Map();
    if(job.scope.goal==='supreme')for(const [key,r] of history.samples){
      const [uids,th,start,seed]=JSON.parse(key);
      if(!byRun.has(seed))byRun.set(seed,[]);
      const list=byRun.get(seed);list.push({uids,th,start,r});
      if(!(list.length%128))await ugBreathe();
    }
    for(const {i,starts,keys} of deep)for(const floor of new Set(starts.flatMap(x=>x.supremeFloors).filter(f=>f>=DEEP_SUPREME))){
      const eligible=new Set(starts.filter(x=>x.supremeFloors.includes(floor)).map(x=>x.start));
      let max=0,trials=0,peak=null;
      const hits=new Set(),routes=new Map();
      for(const {uids,th,start,r} of byRun.get(base+i)||[]){
        if(uids.some(u=>!byUid.has(u))||!eligible.has(start)||!keys.includes(th)||!r||r.invalid||!(r.duration>0)||r.depth<start)continue;
        trials++;
        if(r.depth>max){
          max=r.depth;
          peak={theme:labelTheme(th),start,team:safeTeam(uids.map(uid=>byUid.get(uid).p.mon))};
        }
        if(r.supremeFloors.includes(floor)){
          hits.add(th);
          const prev=routes.get(th);
          if(!prev||r.depth>prev.depth)routes.set(th,{key:th,uids,seed:base+i,theme:labelTheme(th),depth:r.depth,start,team:safeTeam(uids.map(uid=>byUid.get(uid).p.mon))});
        }
      }
      const step=best.steps[i];
      const matched=step?.th.filter(k=>step.entry.samples.get(k)?.supremeFloors.includes(floor)).length||0;
      if(trials)deepChecks.push({index:st.sent+i+1,floor,trials,max,peak,routes:[...routes.values()],hits:hits.size,matched,branches:step?.th.length||0});
    }
    // A conditional itinerary is separate from the unconditional plan and
    // proof. Only actual, ordered replays may enter the comparison shelf.
    let joint=null;
    if(job.scope.goal==='supreme'&&best.steps.length){
      const people=[],ids=new Map();
      const ref=u=>{
        if(!ids.has(u)){ids.set(u,people.length);people.push({uid:u,...monInfo(byUid.get(u).p.mon)})}
        return ids.get(u);
      };
      const groups=[];
      for(let i=0;i<best.steps.length;i++){
        const s=best.steps[i],fixed=lockedByTrip.get(i);
        const map=new Map(),cores=new Set(),seed=base+i;
        const put=(uids,key,start,r,main=false)=>{
          if(!r?.loot||r.invalid||r.depth<start||!(r.duration>0)||uids.length!==3||uids.some(u=>!byUid.has(u)))return;
          const id=JSON.stringify([uids,key,start]);
          const lock=fixed?.key===key&&fixed.start===start&&fixed.uids.every((u,k)=>uids[k]===u);
          if(main||lock)cores.add(id);
          if(map.has(id))return;
          const loot=r.loot.slice(0,10),shards=r.shards||0;
          map.set(id,{key,start,team:uids.map(ref),depth:r.depth,ms:r.duration,loot,shards,other:r.other||0,
            floors:r.supremeFloors||[],score:dayScore(loot,goal,r.other),id});
        };
        for(const k of s.th){
          const r=s.entry.samples.get(k),pick=r?.pick||s.entry;
          put(pick.team.mons.map(m=>m.uid),k,pick.start,r,true);
        }
        let z=0;
        for(const {uids,th,start,r} of byRun.get(seed)||[]){
          put(uids,th,start,r);
          if(++z%180===0)await ugBreathe();
        }
        const choices=[];
        for(const key of all){
          const list=[...map.values()].filter(r=>r.key===key);
          list.sort((a,b)=>dayCmp(a.score,b.score)||b.shards-a.shards||a.ms-b.ms);
          const seen=new Set();let extra=0;
          for(const r of list){
            const members=r.team.slice().sort((a,b)=>a-b).join('.');
            const primary=cores.has(r.id);
            if(!primary&&(seen.has(members)||(!r.loot[4]&&extra>=3)))continue;
            if(!r.loot[4])extra++;
            seen.add(members);
            const {id,score,...row}=r;
            choices.push({...row,primary});
          }
        }
        groups.push({index:st.sent+i+1,seed,choices,shown:s.known?s.th[0]:null});
        await ugBreathe();
      }
      const startTime=st.anchor??anchor;
      const bays=initial.map(b=>({next:b.next,active:b.slot?.theme||null,until:b.slot?Math.max(0,(b.slot.end||startTime)-startTime):0,
        seen:st.reset||st.U.day!==st.day?[]:(st.U.seen?.[b.bay]||[]).slice()}));
      joint={id:job.startedAt,base,people,groups,bays,at:startTime,deadline,mode:job.scope.mode,weights:job.scope.weights,mu:goal?.muMs||0,
        themes:all.map(key=>({key,label:labelTheme(key)})),enabled:refresh.enabled};
    }
    const jointReady=joint?.groups.length&&joint.groups.every(g=>g.choices.length);
    const reroutes=[];
    if(!jointReady&&!st.reset&&refresh.ready&&job.scope.goal==='supreme'&&best.steps.length){
      const first=best.steps[0],score=r=>dayScore(r.loot,goal,r.other||0);
      const firstSup=Math.floor((first.loot?.[4]||0)+1e-7);
      for(const {key,name,p} of refresh.chances){
        let win;
        for(const row of byRun.get(base)||[]){
          if(row.th!==key||row.uids.some(u=>!byUid.has(u))||!row.r?.loot||row.r.invalid||row.r.depth<row.start)continue;
          if(!win||dayCmp(score(row.r),score(win.r))<0)win=row;
        }
        // Only recommend rerolling when another theme unlocks strictly MORE Supremes.
        if(!win||(win.r.loot[4]||0)<=firstSup)continue;
        const {r,start,uids}=win;
        reroutes.push({key,name,p,start,depth:r.depth,supreme:r.loot[4],gainSup:r.loot[4]-firstSup,supremeFloors:r.supremeFloors||[],legend:r.loot[3],candy:r.loot[9],team:safeTeam(uids.map(uid=>byUid.get(uid).p.mon)),score:score(r)});
      }
      reroutes.sort((a,b)=>b.supreme-a.supreme||dayCmp(a.score,b.score)||b.p-a.p);
    }
    // Supreme-oriented theme reroll advisor + daily natural direct-drop shard budget
    // (explicitly excludes geode-opening shard valuation).
    let refreshPlan=null;
    if(job.scope.goal==='supreme'&&best.steps.length){
      const unitCost=Number(st.C.THEME_REROLL)||20;
      const rrToday=st.reset||st.U.day!==st.day?0:(+st.U.rr||0);
      const spentToday=unitCost*rrToday*(rrToday+1)/2;
      const activeShards=best.returns.reduce((s,r)=>s+(r.shards||0),0);
      if(jointReady){
        refreshPlan={budget:{activeShards:Math.round(activeShards),rrToday,spentToday,unitCost,balance:refresh.balance}};
      }else{
      const plannedShards=best.shards||0;
      const activeCount=best.returns.length;
      const collectedToday=st.reset?0:Math.max(0,st.sent-activeCount);
      const knownCount=activeCount+best.steps.length;
      const avgTripDirect=knownCount>0?(activeShards+plannedShards)/knownCount:110;
      const collectedEst=Math.round(collectedToday*avgTripDirect);
      const dailyDirect=Math.max(0,Math.round(activeShards+plannedShards+collectedEst));
      let selfMaxRolls=0;
      while(unitCost*(selfMaxRolls+1)*(selfMaxRolls+2)/2<=dailyDirect)selfMaxRolls++;
      const surgeExtra=2,surgeMaxRolls=selfMaxRolls+surgeExtra;
      const surgeMaxShards=unitCost*surgeMaxRolls*(surgeMaxRolls+1)/2;
      const targets=[];
      let currentNoNeed=false,currentCurSup=0,currentIndex=st.sent+1;
      let cursorRr=rrToday;
      const busySet=new Set(initial.filter(b=>b.slot).map(b=>b.slot.theme).filter(Boolean));
      const shownIdleSet=new Set(free.map(b=>b.next).filter(Boolean));
      // 1) Current trip (i = 0): only suggest rerolling if an unshown theme adds >= 1 Supreme.
      if(!st.reset){
        const byThemeFirst=new Map();
        for(const row of byRun.get(base)||[]){
          if(row.uids.some(u=>!byUid.has(u))||!row.r?.loot||row.r.invalid||row.r.depth<row.start)continue;
          const prev=byThemeFirst.get(row.th);
          if(!prev||row.r.loot[4]>prev.r.loot[4]||(row.r.loot[4]===prev.r.loot[4]&&(row.r.depth>prev.r.depth||row.r.loot[3]>prev.r.loot[3])))byThemeFirst.set(row.th,row);
        }
        let curMaxSup=Math.floor((best.steps[0]?.loot?.[4]||0)+1e-7);
        for(const th of shownIdleSet){const row=byThemeFirst.get(th);if(row&&row.r.loot[4]>curMaxSup)curMaxSup=row.r.loot[4]}
        let allMaxSup=curMaxSup;
        for(const row of byThemeFirst.values())if(row.r.loot[4]>allMaxSup)allMaxSup=row.r.loot[4];
        currentCurSup=curMaxSup;
        if(allMaxSup>curMaxSup){
          const bestRows=[...byThemeFirst.values()].filter(row=>row.r.loot[4]>=allMaxSup).sort((a,b)=>b.r.depth-a.r.depth||b.r.loot[3]-a.r.loot[3]);
          const allTargetKeys=bestRows.map(row=>row.th);
          const openTargetKeys=allTargetKeys.filter(th=>!busySet.has(th));
          const blockedThemes=allTargetKeys.filter(th=>busySet.has(th)).map(th=>({key:th,name:labelTheme(th),bay:(initial.find(b=>b.slot?.theme===th)?.bay??-1)+1}));
          const stats=refresh.ready&&openTargetKeys.length?rollStats(st,openTargetKeys,{rrStart:cursorRr}):null;
          const fullIdleStats=st.bayCount>free.length?rollStats(st,allTargetKeys,{hypotheticalIdle:st.bayCount,rrStart:cursorRr}):null;
          const estR=stats&&!stats.impossible?stats.avgRolls:(fullIdleStats?.avgRolls||0);
          const estC=stats&&!stats.impossible?stats.avgCost:(fullIdleStats?.avgCost||0);
          cursorRr+=Math.round(estR);
          const floors=[...new Set(bestRows.flatMap(row=>row.r.supremeFloors||[]))].sort((a,b)=>b-a);
          targets.push({
            kind:'now',index:st.sent+1,curSup:curMaxSup,targetSup:allMaxSup,gainSup:allMaxSup-curMaxSup,
            floor:floors[0]||0,floors,hits:allTargetKeys.length,totalThemes:all.length,
            themes:bestRows.slice(0,6).map(row=>({
              key:row.th,name:labelTheme(row.th),start:row.start,depth:row.r.depth,
              supreme:row.r.loot[4],supremeFloors:row.r.supremeFloors||[],
              team:safeTeam(row.uids.map(u=>byUid.get(u).p.mon))
            })),
            blockedThemes,stats,fullIdleStats,
            expectedRolls:estR,expectedCost:estC
          });
        }else{
          currentNoNeed=true;
        }
      }
      // 2) Upcoming narrow-theme high-floor Supremes (1..6 reachable themes, or locked trips).
      const upcomingByTrip=new Map();
      for(const c of deepChecks){
        const tripIdx=c.index-st.sent-1;
        if(tripIdx<0||(!st.reset&&tripIdx===0)||!c.hits)continue;
        const isLocked=lockedByTrip.has(tripIdx);
        if(c.hits>6&&!isLocked)continue;
        const prev=upcomingByTrip.get(c.index);
        if(!prev||c.hits<prev.hits||(c.hits===prev.hits&&c.floor>prev.floor))upcomingByTrip.set(c.index,{...c,tripIdx,isLocked});
      }
      const wideCount=deepChecks.filter(c=>{const idx=c.index-st.sent-1;return idx>=(st.reset?0:1)&&c.hits>6&&!lockedByTrip.has(idx)}).length;
      const upcomingList=[...upcomingByTrip.values()].sort((a,b)=>a.index-b.index);
      const hypBays=Math.max(1,Math.min(st.bayCount,4));
      for(const c of upcomingList){
        const tKeys=c.routes.map(r=>r.key);
        const stEst=rollStats(st,tKeys,{hypotheticalIdle:hypBays,rrStart:cursorRr});
        const estR=stEst.expectedRolls,estC=stEst.expectedCost;
        cursorRr+=Math.round(estR);
        targets.push({
          kind:'upcoming',index:c.index,floor:c.floor,hits:c.hits,totalThemes:all.length,
          locked:c.isLocked,matched:c.matched,branches:c.branches,
          themes:c.routes.slice(0,6).map(r=>({key:r.key,name:r.theme,start:r.start,depth:r.depth,team:r.team})),
          stats:stEst,expectedRolls:estR,expectedCost:estC
        });
      }
      // Tag each target against daily natural-drop budget + surge (+2 rolls) allowance.
      let runCost=spentToday,runRolls=rrToday;
      for(const t of targets){
        runCost+=t.expectedCost;
        runRolls+=t.expectedRolls;
        t.tier=runCost<=dailyDirect?'self':runRolls<=surgeMaxRolls?'surge':'tight';
      }
      const estAddRolls=Math.round(targets.reduce((s,t)=>s+t.expectedRolls,0)*10)/10;
      const estAddCost=Math.round(targets.reduce((s,t)=>s+t.expectedCost,0));
      const projectedTotalRolls=Math.round((rrToday+estAddRolls)*10)/10;
      const projectedTotalCost=Math.round(spentToday+estAddCost);
      let status='none',label='无需刷新',detail='当前无需为高层至尊消耗碎片刷新，保持正常派遣即可。';
      if(targets.length){
        if(projectedTotalCost<=dailyDirect&&refresh.balance>=(refresh.cost||0)){
          status='self';label='直掉可覆盖';
          detail='今日自然直掉约 '+dailyDirect+' 碎片（不含晶洞），可完全覆盖已花与建议刷新的约 '+projectedTotalCost+' 碎片。';
        }else if(projectedTotalRolls<=surgeMaxRolls&&refresh.balance>=estAddCost){
          status='surge';label='多至尊日小幅超预算';
          detail='今日高层至尊较多，预计全天共刷约 '+projectedTotalRolls+' 次（约 '+projectedTotalCost+' 碎片），比自然直掉多 1–2 次，在可接受弹性范围内。';
        }else{
          status='tight';label='预算偏紧 · 建议择优';
          detail='若全部刷齐预计耗约 '+projectedTotalCost+' 碎片，高于今日直掉（约 '+dailyDirect+'）与弹性上限，建议优先保最高层/最稀缺的 1–2 颗至尊。';
        }
      }
      refreshPlan={
        currentNoNeed,currentCurSup,currentIndex,wideCount,targets,
        budget:{
          dailyDirect,activeShards:Math.round(activeShards),plannedShards:Math.round(plannedShards),collectedEst,
          rrToday,spentToday,unitCost,balance:refresh.balance,nextCost:refresh.cost,
          selfMaxRolls,surgeMaxRolls,surgeMaxShards,
          remainSelfRolls:Math.max(0,selfMaxRolls-rrToday),
          remainSelfShards:Math.max(0,dailyDirect-spentToday),
          estAddRolls,estAddCost,projectedTotalRolls,projectedTotalCost,
          status,label,detail
        }
      };
    }
    }
    const events=best.returns.slice(),checks=[];
    let knownLoot=dayZero();
    for(const [i,s] of best.steps.entries()){
      const {bay,at,end,known,conditional,index,run,loot,duration}=s;
      const theme=known?labelTheme(s.th[0]):'待抽取';
      const info={index,run,bay,known,conditional,theme,loot,offset:i+1,...shardValue(loot,s.shards,prices)};
      if(known)knownLoot=dayAdd(knownLoot,loot);
      const branches=[];
      for(const [j,key] of s.th.entries()){
        const title=labelTheme(key);
        const res=s.entry.samples.get(key);
        if(!res||res.invalid){branches.push({key,theme:title,unavailable:true});continue}
        const chosen=res.pick||s.entry;
        checks.push({bay,key,run,index,team:teamKey(chosen.team.mons),start:chosen.start,depth:res.depth,
          shinyDex:initialDex,
          crew:crewState(chosen.team.mons,bonuses),order:JSON.stringify(chosen.team.mons.map(m=>String(m.uid))),trace:res.trace});
        const target=ranked[i].find(x=>x.start===chosen.start)?.supremeFloors||[];
        const counters=chosen.team.mons.filter(m=>byUid.get(m.uid).p.fit[key]>1).map(m=>monInfo(m).name);
        const counterMons=chosen.team.mons.filter(m=>byUid.get(m.uid).p.fit[key]>1).map(monInfo);
        branches.push({key,theme:title,weight:s.weights[j],nextThemes:all.filter(t=>s.draws.get(key)?.has(t)).map(labelTheme),team:safeTeam(chosen.team.mons),uids:chosen.team.mons.map(m=>String(m.uid)),names:chosen.team.mons.map(m=>NS.Game.DEX[m.id]?.name||''),start:chosen.start,
          ...shardValue(res.loot,res.shards||0,prices),counters,counterMons,target,
          depth:res.depth,duration:res.duration,loot:res.loot,other:res.other||0,supremeFloors:res.supremeFloors||[]});
      }
      branches.sort((a,b)=>Number(!!a.unavailable)-Number(!!b.unavailable)||
        (!a.unavailable&&dayCmp(rewardScore(a,goal),rewardScore(b,goal)))||(b.weight||0)-(a.weight||0));
      const bestSup=Math.max(...ranked[i].map(r=>r.supreme));
      const goalStart=ranked[i].find(x=>x.supreme===bestSup);
      events.push({...info,at,duration,branches,bestSup,goalStart:goalStart.start,goalFloors:goalStart.supremeFloors});
      events.push({...info,at:end,back:true});
    }
    events.sort((a,b)=>a.at-b.at||Number(!!b.back)-Number(!!a.back)||(a.index||0)-(b.index||0)||a.bay-b.bay);
    const n=best.steps.length;
    const late=timed?best.returns.filter(e=>e.at>until).map(e=>e.bay+1):[];
    const reason=speed&&n<st.left?'截止前排入 '+n+' / '+st.left+' 趟。未找到排满的方案，可推迟截止时间或增加可用队员。':timed&&until<=anchor?'最晚收回时间已过，请调整时间后重新规划。':
      !st.left?'今日派遣次数已用完。':!visible.length?'没有可用的已知矿道，请打开游戏内地下通道。':
      timed&&n<st.left?'剩余 '+st.left+' 趟，按晶洞收益安排 '+n+' 趟按时收回。可放宽时间或增加可用队员。':
      n<st.left?(best.cut?'按预计耗时，部分派遣赶不上游戏日重置。':'按当前队员、矿道和预计收益，未排满全部次数。'):'';
    const skipped=free.filter(b=>!best.steps.some(s=>s.bay===b.bay)).map(b=>(b.bay+1)+" 号栏·"+labelTheme(b.next));
    return {sig,checks,skipped,baseline,engine:job.stats,projected:!!st.reset,day:st.day,goal:timed?'supreme':job.scope.goal,quality:timed?4:job.scope.quality,type:timed?'':job.scope.type,desired:goal?.score?goal.score(best.loot)[0]:null,pool:pool.length,events,loot:best.loot,other:best.other,knownLoot,reason,anchor,deadline,until,late,n,
      ...shardValue(best.loot,best.shards,prices),productive:best.productive,proof,benchmark,
      scanDepth,deepChecks,reroutes,refreshPlan,joint,
      kept:keeps.length===1?{index:st.sent+keeps[0].i+1,floor:keeps[0].floor,theme:labelTheme(keeps[0].key),start:keeps[0].start}:null,
      keptList:keeps.map(kp=>({i:kp.i,index:st.sent+kp.i+1,seed:kp.seed,floor:kp.floor,key:kp.key,theme:labelTheme(kp.key),start:kp.start,uids:kp.uids,team:safeTeam(kp.uids.map(u=>byUid.get(u).p.mon))})),
      cutoff:speed?deadline:null,possibleSup:ranked.reduce((n,opts)=>n+Math.max(...opts.map(x=>x.supreme)),0),timeSaved,samples:job.done,known:best.steps.filter(s=>s.known).length,mega:initialMega,cloud:initialCloud};
  }
  }
  async function startSearch(mode,scope){
    const live=ugState();
    if(ugJob||!live)return;
    const st=scope.tomorrow?nextDay(live):live;
    if(!st||!st.left){notice=scope.tomorrow?'今日次数用完后才能规划明日。':'今日次数已用完，请规划明日。';return}

    const job={future:st.reset?st:null,done:0,total:1,pct:1,stop:false,mode,scope,startedAt:Date.now()};
    const previous=ugResults[mode],priorTime=ugCompleted;
    ugJob=job;notice='';
    try{
      const result=await planDay(st,job);
      if(job.gate)await job.gate;
      if(ugJob===job){
        if(job.stop)throw Error("stopped");
        if(job.scope.verify==='sample'&&!job.valid())throw Error('stale');
        ugResults[mode]=result;
        ugCompleted={scope,elapsedMs:Math.max(0,Date.now()-job.startedAt)};
      }
    }catch(err){
      if(ugJob===job){
        ugResults[mode]=previous;ugCompleted=priorTime;
        notice=
          err.message==='keep-conflict'?'多队锁定的队员存在重复，请先取消冲突趟次的锁定。':err.message==='keep'?'当前条件下无法保留所锁定的队伍，原方案已保留。请核对队员、矿道和截止时间。':err.message.startsWith('已过本游戏日')?err.message:err.message==='expired'?'验证期间已超出可用时间，原结果已保留。':err.message==='sandbox'?'隔离模拟未就绪，请刷新游戏页并等加载完成后重试。':
          job.stop?'已停止计算。':err.message==='stale'?'计算期间派遣条件或时间已变，请手动重新规划。':'模拟未完成，请重新计算。';
      }
    }finally{if(ugJob===job)ugJob=null;lastSnapKey='';}
  }
  let lastSnapKey='';
  function snapshot(day,scope,force=true){
    if(!ugOpen()){lastSnapKey='';return {error:'地下通道尚未开放，需要先取得'+(UGC()?.OPEN_BADGE||'对应')+'徽章。'};}
    const st=ugState();
    if(!st){lastSnapKey='';return {error:'请先打开一次游戏内的地下通道页面。'};}
    const bays=ugBays(st),now=NS.Game.time(),S=NS.Game.S;
    const view=ugJob?.paused?ugJob.preview:ugResults.daily;
    const future=view?.projected&&view.day!==st.day?nextDay(st):null;
    // Keep the original calculation available across a reset. Live validity
    // is only for display and dispatch checks, never for resuming a proof.
    const daily=view&&(view.baseline!=null||view.day===st.day||view.day===future?.day)?view:null;
    const valid=!!daily&&(!ugJob||ugJob.paused)&&daily.sig===dayKey(future||st,scope);
    const controls={searchStats:ugJob?.searchStats||null,autoPaused:!!ugJob?.autoPaused,deepHint:ugJob?.planHint||ugJob?.deepHint||'',paused:!!ugJob?.paused,pausing:!!ugJob?.pausing,sampling:ugJob?.scope.verify==='sample',tomorrow:!!ugJob?.scope.tomorrow};
    const pct=ugJob&&!ugJob.paused?Math.max(1,Math.min(99,Math.round(ugJob.pct!=null?ugJob.pct:100*ugJob.done/Math.max(1,ugJob.total)))):null;
    const snapKey=JSON.stringify([
      owner,!!NS.Cloud?.eggServer,st.day,st.left,st.perDay,st.U.n,st.best,st.deepest,st.starts,scope.scanTrips,S.fossilN,
      valid,controls,S.adv?.unlocked||0,S.adv?.badges?.length||0,ugMegaOpen(),
      st.U.next,st.U.rr,st.U.seen,NS.Underground.shards?.()??S.items?.['event-shard'],st.U.geodes,st.U.opened,st.U.plates,st.used,
      bays.map(b=>[b.bay,b.slot?.id||'',b.slot?.res?.floors,b.slot?.res?.at?.length,b.slot?.recalled?1:0,b.prog?.done?1:0,b.prog?.floor??-1,b.next||'']),
      bays.map(b=>b.slot&&!b.prog?.done?Math.ceil((b.slot.end-now)/60000):0),scope.until!=null&&scope.until<=now,
      !!NS.Cloud?.friends?.loaded,NS.Cloud?.friends?.list?.length||0,
      scope.stamp,day,ugJob?.mode||'',ugJob?.stage||'',ugJob?.done||0,ugJob?.total||0,pct??-1,ugJob?.workers||0,
      ugResults.daily?.sig||'',ugCompleted?.elapsedMs??-1,notice,ugLog.seen.length,observed?.notes?.size||0
    ]);
    if(!force&&snapKey===lastSnapKey)return {unchanged:true};
    lastSnapKey=snapKey;
    if(!force&&ugJob&&!ugJob.paused)return {...controls,progressOnly:true,ready:!!ugJob.ready,dailyStage:ugJob.stage||'',dailyRunning:true,
      startedAt:ugJob.startedAt,workers:ugJob.workers,progress:pct};
    const summaries=bays.map(({bay,slot,prog,next})=>({
      bay,theme:labelTheme(slot?.theme||next),themeKey:slot?.theme||next||'',next:slot?labelTheme(next):null,nextKey:next||'',
      free:!slot||!!prog?.done,
      status:!slot?'空闲':prog?.done?'已归来':'探险中',
      floor:slot?prog?.floor??0:null,endFloor:slot?.res?ugTop(slot):null,mins:slot&&!prog?.done?Math.max(0,Math.ceil((slot.end-now)/60000)):null
    }));
    const fx=gemForecast(st);
    const active=bays.filter(b=>b.slot?.res).map(({bay,slot,prog})=>{
      const depth=ugTop(slot);
      const current=Math.min(prog?.floor??0,depth);
      const loot=(slot.res.loot||[]).slice(0,depth);
      const outstanding=prog?.done?loot.slice(0,current):loot.slice(current);
      const sum=ugTally(outstanding,outstanding.length);
      const valuable=[];
      if(!prog?.done)for(let i=current;i<loot.length;i++){
        for(const reward of loot[i])if((reward.k==='geode'||reward.k==='plate')&&reward.t>=3)valuable.push({floor:i+1,tier:reward.t});
      }
      return {bay,types:fx.active.get(bay)||[],theme:labelTheme(slot.theme),team:safeTeam(slot.mons),note:observed?.notes.get(ugSlotId(slot)),current,depth,back:!!prog?.done,valuable,
        loot:{...sum,...shardValue(sum.geodes,sum.shards,ugGeodeW()),items:Object.entries(sum.items).map(([id,count])=>({id,name:itemInfo(id),count})),
          fossilIds:sum.fossils,fossils:sum.fossils.map(id=>monInfo({id}).name),plates:sum.plates.map(p=>NS._t?.(UGC().LOOT.PLATES?.[p.type]||p.type)||p.type)}};
    });
    const fossils=fossilShiny(st);
    if(fossils)fossils.groups=fossils.groups.map(g=>({...g,regs:g.regs.map(r=>({kanto:'关都',johto:'城都',hoenn:'丰缘',sinnoh:'神奥',unova:'合众',kalos:'卡洛斯'})[r]||r)}));
    const days=ugLogDays(owner),selected=days.find(x=>x.d===day)||days[0];
    const log={days:days.map(x=>x.d),day:selected?.d||'',runs:(selected?.runs||[]).map(x=>({
      theme:labelTheme(x.th),from:x.from,at:x.at,depth:x.floors,team:safeTeam(x.mons),geodes:x.g
    }))};
    const xray=xrayForecast(st,scope,fx);
    return {...controls,ready:!!ugJob?.ready,expired:scope.until!=null&&scope.until<=now,daily:daily?{...daily,checks:undefined,sig:undefined,benchmark:undefined}:null,dailyStale:!!daily&&!valid,dailyStage:ugJob?.stage||'',dailyRunning:ugJob?.mode==='daily',day:st.day,left:st.left,perDay:st.perDay,best:st.best,bays:summaries,active,fossils,log,notice,
      xray,refresh:refreshOdds(st),cloud:!!NS.Cloud?.eggServer,
      deepest:st.deepest,starts:st.starts,loanCount:ugLoans(st).length,
      friendsLoaded:!!NS.Cloud?.friends?.loaded,
      elapsedMs:ugJob?.paused?ugJob.paused-ugJob.startedAt:ugMatches(ugCompleted,scope)?ugCompleted.elapsedMs:null,
      startedAt:ugJob?.startedAt??null,workers:ugJob?.workers??0,runningFast:ugJob?!!ugJob.scope?.fastMode:null,
      progress:pct};
  }

})();

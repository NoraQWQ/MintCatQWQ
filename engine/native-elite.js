/* Disposable game instance. Never calls gameplay methods on the live tab. */
(function (root) {
  'use strict';
  const tiers=['普通','Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','异色'];
  const clone=x=>structuredClone(x);
  const key=m=>String(m.uid);
  const signature=list=>JSON.stringify(list.map(String).sort());
  function previous(s,id,history) {
    const out={};
    for(let t=0;t<=6;t++){
      const rows=history?.[t]?.filter?.(r=>Array.isArray(r.u)&&r.u.length);
      if(rows?.length)out[t]=rows;
    }
    const add=(t,v)=>{
      if(!v?.length||!Number.isInteger(t)||t<0||t>6)return;
      const u=v.map(x=>x?.uid??x).filter(x=>typeof x==='string'||typeof x==='number').map(String);
      if(u.length&&!(out[t]||[]).some(r=>signature(r.u)===signature(u)))(out[t]??=[]).push({u,n:1,w:1});
    };
    const e=s.elite?.[id];
    add(0,s.zoneWins?.[id]?.mons);
    add(e?.r?.t??e?.t,e?.r?.team??e?.team);
    add(6,e?.cx?.team);
    return out;
  }
  function target(ns,opts,tier) {
    const {LegendZones:L,Game:G,CONFIG:C,STORY:X}=ns;
    if(opts.mode==='league_elite'){
      const reg=opts.region,nodes=[];
      for(const ch of X.chaptersOf(reg).filter(i=>X.CHAPTERS[i].league)){
        const steps=X.CHAPTERS[ch].steps,gym=steps.find(v=>v.kind==='gym'),heal=steps.find(v=>v.kind==='heal');
        if(!gym?.team)continue;
        const f={ch,name:gym.name,bg:gym.bg,fallback:gym.fallback,scene:gym.scene};
        if(heal&&tier)nodes.push({...f,name:heal.name,type:'heal',bg:'pokecenter',fallback:heal.bg});
        nodes.push({...f,type:'gym',gym:{...gym,badge:null,keep:false,power:(gym.power||1)*(C.ELITE.LEAGUE.POWER[tier]??1)},leagueElite:tier,
          team:gym.team.map(([id,lv])=>[id,tier?C.MAX_LEVEL:lv])});
      }
      if(!nodes.length)throw Error('当前游戏没有该地区的联盟关卡。');
      return {id:reg,reg,foes:[...new Set(nodes.flatMap(x=>x.team?.map(v=>v[0])||[]))],tier,rank:tier,nodes,teamKey:'league:'+reg,title:'联盟 · '+tiers[tier]+(tier?'':'连战')};
    }
    const [id,foe]=opts.mode==='world_boss'?[493,493]:String(opts.boss).split(':').map(Number);
    const z=L.get(id);
    if(!z||!G.DEX[foe]||!Number.isInteger(tier)||!tiers[tier])throw Error('本次游戏规则未识别该目标，请刷新后重选。');
    const chroma=tier===6,rank=chroma?5:z.mega&&!tier?1:tier;
    const level=rank?C.MAX_LEVEL:z.level;
    const zone={id,foe,level,...rank?{elite:rank}:{},...chroma?{chroma:2}:{},...!tier&&z.mega?{mcap:true}:{}};
    // Same static encounter as Adventure.startZone, starting directly at the boss.
    const node={name:z.zone,bg:z.bg,fallback:z.fallback,scene:z.scene,sky:z.sky,habitat:z.habitat,
      ...'weather'in z?{weather:z.weather}:{},...z.weatherDamage?{weatherDamage:z.weatherDamage}:{},
      type:'static',id:foe,level,zone:id,...rank?{elite:rank}:{},...chroma?{chroma:2,shiny:true}:{},...z.mega?{where:ns.MegaRaid.PLACE}:{}};
    return {id,foes:[foe],tier,rank,zone,nodes:[node],teamKey:'zone:'+id,title:G.DEX[foe].name+' · '+tiers[tier]+(chroma||!tier?'捕捉战':'')};
  }
  function encounter(ns,save,t,team,seed) {
    const {Game:G,Adventure:A}=ns;
    const u=team.map(m=>m.uid);
    // The full box was used to derive the trainer's bonuses on load. Copy only
    // the participating entries and mutable battle state for each replay.
    const state=clone({...save,mons:team,team:u,road:[],teamAway:{},eventTeams:{[t.teamKey]:u},
      adv:{...save.adv,event:null,zone:null,tower:null,league:null,pending:null,battle:null,node:0,nodes:t.nodes}});
    return G.sandbox(state,()=>{
      const a=state.adv;
      // Only in this sandbox, rehearse the boss even outside its event window.
      // The completed-zone marker is read by the calendar check at node entry.
      if(t.zone){a.zone={...t.zone,back:a.chapter,won:true};a.nodes[0].ch=a.chapter}
      if(t.reg)a.league={reg:t.reg,tier:t.tier,back:a.chapter,tries:1,team:[...u]};
      G.setDice(G.awayDice(seed));
      try{
        G.healTeam();
        if(signature(state.road)!==signature(u))return null;
        let lastTurn=0,rounds=0,damage=0,hp=0,power=0,totalHP=0;
        for(let j=0;j<4000;j++){
          const before=a.battle,events=A.step();
          if(a.battle&&before!==a.battle){
            lastTurn=0;power=a.battle.power;
            hp=a.battle.enemies?.reduce((v,x)=>v+(x.hp||0),0)||0;totalHP+=hp;
          }
          const b=before||a.battle;
          if(!j&&t.zone&&a.zone)delete a.zone.won;
          if(b){rounds+=Math.max(0,(b.turn||0)-lastTurn);lastTurn=b.turn||0}
          for(const ev of events){
            if(ev.type==='attack'&&ev.side==='ally')damage+=ev.damage||0;
            const meter=ev.type==='meter'&&t.zone;
            const lost=ev.type==='defeat'||ev.type==='fled'||ev.type==='leagueLose';
            if(meter||lost||ev.type==='leagueWin'||(ev.type==='victory'&&(t.zone||!a.league||a.node>=t.nodes.length))){
              const won=meter?!!ev.won:!lost;
              if(meter)damage=ev.rows.reduce((n,row)=>n+(row.dealt||0),0);
              return {won,rounds:rounds||j+1,left:won?state.mons.slice(0,u.length).filter(m=>m.hp>0).length:0,power,hp,damage:damage/Math.max(1,totalHP)};
            }
          }
          if(t.reg&&!a.league)return {won:state.mons.some(m=>m.hp>0),rounds:rounds||j+1,left:state.mons.filter(m=>m.hp>0).length,power,hp,damage};
          if(t.zone&&j&&!a.battle)break;
        }
        throw Error('当前游戏的战斗结算格式已改变，未生成胜率。');
      }finally{G.setDice(null)}
    });
  }
  function candidates(ns,save,t,pool,old,prior) {
    const {Game:G,Adventure:A,EliteTeam:E,CONFIG:C}=ns;
    return G.sandbox(clone({...save,mons:pool}),()=>{
      const legal=t.zone?new Set((G.S.eventTeams[t.teamKey]=pool.map(x=>x.uid),G.zoneTeam(t.id)).map(String)):null;
      const list=pool.filter(m=>!legal||legal.has(key(m)));
      const subset=t.zone&&E.has(t.foes[0],!t.rank)&&E.has(t.foes[0],false)&&list.length>140?E.near(list,t.foes[0],t.rank,108):list;
      const ranked=subset.map(m=>{
        let w=0,alt=0;
        for(const foe of t.foes){
          const c=A.counterParts(m,{id:foe,level:C.MAX_LEVEL,boss:!!t.zone,...t.rank?{rank:t.rank,elite:t.rank}:{}},C.MAX_LEVEL);
          const v=Math.log(Math.max(1,c.value))+Math.min(2,(c.dot||0)+(c.para||0));
          alt+=v;
          w+=t.zone&&E.has(foe,!t.rank)?E.worth(m,foe,t.rank):v;
        }
        return {m,w:w/t.foes.length,alt:alt/t.foes.length};
      }).filter(x=>Number.isFinite(x.w)&&Number.isFinite(x.alt)).sort((a,b)=>b.w-a.w);
      const max=C.TEAM_SIZE||6,seen=new Set(),teams=[];
      const add=team=>{
        if(!team.length)return;
        const sig=JSON.stringify(team.map(key));
        if(!seen.has(sig)){seen.add(sig);teams.push(team)}
      };
      function build(fn){
        const ranked2=ranked.map((x,i)=>({m:x.m,w:fn(x,i)}));
        return E.team(ranked2,max,!t.rank).map(x=>x.m);
      }
      const base=build(x=>x.w);
      add(base);add(build(x=>x.alt));add([...base].reverse());
      // Evaluate a focused move set and the original move set on common trials.
      // Retain the original bans unless the alternative wins the comparison.
      if(t.zone&&base.length){
        const focused=base.map(m=>{
          const ban=new Set(m.ban||[]),types=G.DEX[t.foes[0]].types,preferred=G.bestMoveAgainst(m,types)?.key;
          if(!preferred)return m;
          for(const [lvl,id] of G.learnOf(m)){
            const mv=ns.MOVES[id];
            if(lvl>m.level||id===preferred||!mv||!G.movePower(id,m)||C.MOVE_BLACKLIST.includes(id))continue;
            const eff=types.reduce((x,y)=>x*(ns.TYPE_CHART[mv.type]?.[y]??1),1);
            if(eff<1)ban.add(id);
          }
          return {...m,ban:[...ban]};
        });
        if(focused.some((m,i)=>m.ban?.length>(base[i].ban?.length||0)))teams.push(focused);
      }
      const allUsed=new Set(Object.values(old).flatMap(rows=>rows.flatMap(x=>x.u)));
      if(allUsed.size||prior.size)add(build(x=>x.w-(allUsed.has(key(x.m))||prior.has(key(x.m))?10:0)));
      const byKey=new Map(list.map(m=>[key(m),m]));
      const past=[save.eventTeams?.[t.teamKey],save.team,...(old[t.tier]||[]).slice(0,2).map(v=>v.u)];
      for(const ids of past)if(ids?.length){
        const subset=ids.map(k=>byKey.get(String(k))).filter(Boolean);
        if(subset.length===base.length&&E.team(subset.map(m=>({m,w:1})),max,!t.rank).length===subset.length)add(subset);
      }
      for(const m of base)add(build(x=>x.w-(key(x.m)===key(m)?1e4:0)));
      if(!t.rank)add(build(x=>x.w+(x.m.shiny?5:0)));
      return teams;
    });
  }
  function search(ns,s,opts,t,pool,map,prior,old,progress){
    const choices=candidates(ns,s,t,pool,old,prior),runs=opts.runs;
    let best=null;
    function evaluate(team,n,offset,final){
      let wins=0,alive=0,rounds=0,damage=0;
      for(let i=0;i<n;i++){
        const trial=encounter(ns,s,t,team,offset+i);
        if(!trial)return null;
        if(trial.won){wins++;rounds+=trial.rounds;alive+=trial.left}
        damage+=trial.damage;
        if(final&&!(i%10))progress(i);
      }
      const speed=wins?rounds/wins:Infinity,rate=wins/n;
      const score=opts.speedFarm?[wins?rate/speed:0,rate,damage/n,alive]:[rate,alive/n,damage/n,-speed];
      return {team,score,summary:{runs:n,winRate:rate,avgSurvivors:wins?alive/wins:0,avgRounds:wins?speed:null}};
    }
    const compare=(a,b)=>{for(let i=0;i<a.score.length;i++)if(a.score[i]!==b.score[i])return b.score[i]-a.score[i];return 0};
    const shortlist=choices.map(team=>evaluate(team,6,1000,false)).filter(Boolean).sort(compare).slice(0,3);
    if(!shortlist.length)throw Error('未找到符合当前游戏出战限制的队伍，请检查排除项。');
    best=shortlist.map(r=>evaluate(r.team,24,3000,false)).filter(Boolean).sort(compare)[0];
    const {team,summary}=evaluate(best.team,runs,9000,true),sig=signature(team.map(key));
    const reused=Object.keys(old).filter(k=>old[k].some(x=>signature(x.u)===sig)).map(k=>tiers[k]);
    const past=Object.entries(old).map(([k,rows])=>({tier:+k,n:rows.reduce((a,r)=>a+r.n,0),w:rows.reduce((a,r)=>a+r.w,0),same:reused.includes(tiers[k]),members:rows[0].u.map(u=>map.get(u)?.id).filter(Boolean)}));
    return {mode:opts.mode,title:t.title,tier:t.tier,count:pool.length,omitted:map.size-pool.length,summary,past,reused,team:packTeam(ns,map,team)};
  }
  function catalog(ns,build) {
    const {LegendZones:L,Game:G,STORY:X,CONFIG:C}=ns;
    const list=zones=>zones.flatMap(z=>(z.forms||[z.id]).filter(id=>G.DEX[id]).map(id=>({
      name:G.DEX[id].name,region:z.region||'kalos',key:z.id+':'+id,drive:!!z.chromaOf,chroma:!!C.ELITE.CHROMA
    })));
    const keys=['normal','fire','water','grass','electric','ice','fighting','poison','ground','flying','psychic','bug','rock','ghost','dragon','dark','steel','fairy'];
    const labels='一般 火 水 草 电 冰 格斗 毒 地面 飞行 超能力 虫 岩石 幽灵 龙 恶 钢 妖精'.split(' ');
    return {version:build,legendBosses:list(L.ZONES),megaZoneBosses:list(L.MEGA_ZONES),hasArceusBattle:!!L.get(493),
      leagueRegions:X.REGIONS.filter(x=>x.key).map(x=>({key:x.key,name:({kanto:'关都',johto:'城都',hoenn:'丰缘',sinnoh:'神奥',unova:'合众',kalos:'卡洛斯'})[x.key]||x.key,rooms:L.leagueMembers(x.key).length})).filter(x=>x.rooms),
      typeNames:Object.fromEntries(keys.map((k,i)=>[k,labels[i]])),
      tasteNames:{atk:'辣',def:'酸',spa:'涩',spd:'苦',spe:'甜'},
      blocNames:Object.fromEntries(C.BLOC_BOSS.BOSSES.filter(id=>G.DEX[id]).map(id=>[id,G.DEX[id].name]))};
  }
  function packTeam(ns,map,team){
    return team.map(m=>{
      const banKeys=Array.isArray(m.ban)?m.ban:[];
      return {id:m.id,level:m.level,name:ns.Game.DEX[m.id].name,shiny:!!m.shiny,rank:m.rank||0,boxIndex:map.get(key(m)).index,
        banKeys,ban:banKeys.map(k=>ns.MOVES[k]?.name||k)};
    });
  }
  // These modes have different game-side encounter builders and victory conditions.
  function special(ns,s,opts,pool,map,progress){
    const {Game:G,Adventure:A,Tower:T,CandyRun:C,BlocBoss:B,CONFIG:cfg}=ns;
    const candy=opts.mode==='candy',bloc=opts.mode==='bloc',climb=opts.towerSubMode==='climb',single=!candy&&!bloc&&!climb;
    const runs=single?opts.runs:climb?80:100, floor=single?opts.towerFloor:1;
    const limit=candy?120:climb?opts.towerMaxFloor:floor;
    const title=bloc?'宝可方块 · '+G.DEX[opts.blocBossId].name:candy?'糖果工厂':climb?'对战塔 · 全盒接力':'对战塔 · F'+floor;
    const all={...s,mons:pool,adv:{...s.adv,event:null,zone:null,league:null,tower:null,pending:null,battle:null,nodes:[],node:0}};
    let node;
    const U=candy?C:T;
    const choices=G.sandbox(clone(all),()=>{
      if(climb)return [pool];
      let foes,cap=cfg.TEAM_SIZE;
      if(bloc){foes=[opts.blocBossId];cap=cfg.BLOC_BOSS.TEAM}
      else if(candy){
        foes=C.poolOf(opts.candyType).map(x=>x.id);cap=cfg.CANDY_RUN.TEAM;
      }else{
        const want=[opts.towerTheme1,opts.towerTheme2].sort().join('/');
        if(opts.towerTheme1===opts.towerTheme2)throw Error('请选择两种不同属性。');
        node=T.floorNode(floor);
        if(node.theme.slice().sort().join('/')!==want){
          // Find a game-generated floor with exactly the requested theme pair.
          let data;
          for(let i=0;i<4096;i++){
            const week='practice-'+i;
            if(T.themeOf(floor,week).slice().sort().join('/')===want){data=T.floorOf(floor,week);break}
          }
          if(!data)throw Error('当前游戏无法生成这组对战塔属性。');
          Object.assign(node,{theme:data.theme,team:data.team,statMult:data.statMult});
        }
        foes=node.team.map(v=>v[0]);
      }
      if(!foes?.length)throw Error('游戏未提供该活动的对手。');
      const allowed=pool.filter(m=>bloc?B.allowed(m):candy?C.allowed(m):true);
      const sorted=allowed.map(m=>{
        const v=foes.reduce((a,id)=>a+Math.log1p(A.counterParts(m,{id,boss:bloc,level:100},100).value),0)/foes.length;
        return {m,w:v};
      }).sort((a,b)=>b.w-a.w);
      const select=rows=>{
        const out=[];
        for(const {m} of rows)if(!out.some(x=>G.beingOf(x)===G.beingOf(m)||G.teamApart(x,m)||G.isMegaMon(x)&&G.isMegaMon(m))){
          out.push(m);if(out.length===cap)break;
        }
        return out;
      };
      const first=select(sorted),teams=[first];
      for(const m of first.slice(0,bloc?8:3))teams.push(select(sorted.filter(x=>x.m!==m)));
      teams.push([...first].reverse());
      return teams.filter(t=>t.length);
    });
    function trial(team,seed){
      const state=clone({...all,mons:team,team:team.slice(0,cfg.TEAM_SIZE).map(m=>m.uid),road:[]});
      return G.sandbox(state,()=>{
        G.setDice(G.awayDice(seed));
        try{
          if(bloc){
            const p=B.plan(team,{day:B.dayKey(),boss:opts.blocBossId,taste:opts.blocTaste},seed);
            return {v:p.step,h:p.dmg};
          }
          const a=state.adv;
          const run=candy?(C.state().run={day:C.dayKey(),type:opts.candyType,from:1,floor:1,ms:0,at:G.time(),got:{},skipPaid:true,
            mons:state.mons.map(m=>({uid:'c:'+m.uid,src:m.uid,id:m.id,level:Math.min(m.level,100),xp:0,shiny:!!m.shiny,rank:m.rank,taste:m.taste,ban:m.ban}))}):T.newRun();
          if(!run?.mons?.length)throw Error('没有可出战的成员。');
          run.floor=floor;
          Object.assign(a,{tower:{back:a.chapter,...candy?{kind:'candy'}:{}},nodes:[single?clone(node):U.floorNode(floor)]});
          let rounds=0,lead=U.team().map(uid=>run.mons.find(m=>m.uid===uid)?.src).filter(Boolean);
          for(let j=0;j<180000;j++){
            const b=a.battle,old=b?.turn||0;
            A.step();
            if(b)rounds+=Math.max(0,b.turn-old);
            if(run.floor>limit||!U.run()||!a.tower)return {v:single?+(run.floor>limit):Math.min(limit,run.floor-1),h:rounds,left:run.mons.filter(x=>x.hp>0).length,lead,n:run.mons.length};
          }
          throw Error('关卡超出模拟步数上限，已中止本次试算。');
        }finally{G.setDice(null)}
      });
    }
    const tick=i=>progress({tier:title,i,n:runs,total:1,part:1});
    tick(0);
    if(!choices.length)throw Error('没有可参战的成员。');
    function test(team,n,final){
      const stats=[];
      for(let i=0;i<n;i++){
        if(final&&i%(single||bloc?10:1)===0)tick(i);
        stats.push(trial(team,(final?13000:5000)+i));
      }
      const avg=k=>stats.reduce((v,r)=>v+(r[k]||0),0)/n;
      return {team,stats,v:avg('v'),h:avg('h'),left:avg('left')};
    }
    const best=choices.length===1?choices[0]:choices.map(t=>test(t,candy?2:single?8:20,false)).sort((a,b)=>b.v-a.v||(bloc?b.h-a.h:b.left-a.left))[0].team;
    const r=test(best,runs,true),first=r.stats[0];
    const summary={runs,...bloc?{avgProgressSteps:r.v,avgTotalDamage:r.h}:single?{winRate:r.v,avgRounds:r.h,avgSurvivors:r.left}:{
      avgFloor:r.v,maxFloor:Math.max(...r.stats.map(x=>x.v)),fullBoxCount:first.n,
      milestones:Object.fromEntries([30,60,90,120,150,200,250].filter(f=>f<=limit).map(f=>['F'+f,r.stats.filter(x=>x.v>=f).length/runs]))}};
    const members=candy||bloc?best:first.lead.map(k=>best.find(m=>m.uid===k)).filter(Boolean);
    return {mode:opts.mode,count:pool.length,omitted:map.size-pool.length,title,summary,past:[],team:packTeam(ns,map,members)};
  }
  function run(api,rules,raw,input,progress=()=>{}){
    const {ns,env}=api.boot(rules.src,rules.lang,Date.now()),G=ns.Game,opts=input.options;
    if(opts.mode==='catalog')return catalog(ns,rules.build);
    const s=JSON.parse(raw);
    env.store.set(ns.CONFIG.SAVE_KEY,raw);G.load();
    if(!s.trainer?.id||String(G.S.trainer?.id)!==String(s.trainer.id))throw Error('模拟副本加载失败。');
    if(!['candy','bloc'].includes(opts.mode)&&opts.towerSubMode!=='climb'&&![100,300,1000].includes(opts.runs)||!ns.EliteTeam?.team||!ns.Adventure?.step)throw Error('游戏战斗接口或场数不符合预期。');
    const index=new Map([...s.mons,...(s.under?.slots||[]).flatMap(x=>x?.mons||[])].map(x=>[key(x),x]));
    const map=new Map(input.keys.map((k,i)=>[k,{index:i,id:index.get(k)?.id}]));
    const pool=input.keys.map(k=>index.get(k)).filter(m=>m&&G.DEX[m.id]&&!m.lent);
    if(['tower','bloc','candy'].includes(opts.mode))return {build:rules.build,plans:[special(ns,s,opts,pool,map,progress)]};
    const tiersToRun=opts.all?(opts.drive?[6,0]:[6,0,1,2,3,4,5]).filter(t=>t!==6||opts.chroma):[opts.tier||0];
    const prior=new Set(),plans=[];
    for(const tier of tiersToRun){
      const t=target(ns,opts,tier),old=t.zone?previous(s,t.id,input.history):{};
      const report=i=>progress({tier:tiers[tier],i,n:opts.runs,part:plans.length+1,total:tiersToRun.length});
      report(0);
      const result=search(ns,s,opts,t,pool,map,prior,old,report);
      result.adjusted=result.team.some(m=>JSON.stringify(m.banKeys)!==JSON.stringify(index.get(input.keys[m.boxIndex])?.ban||[]));
      for(const m of result.team)prior.add(input.keys[m.boxIndex]);
      plans.push(result);
    }
    return {build:rules.build,plans};
  }
  root.PCPNativeElite={run,encounter,target,previous};
})(globalThis);

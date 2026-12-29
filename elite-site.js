import * as utils from './elite-engine/js/utils.js';
import {ALL_TYPES,getBlocBossIds,getDefaultModeConfig,isLegendChromaCapable,REGION_LABELS_ZH,resolveModeContext,stripLegendZoneTag,TASTE_LABELS_ZH,TYPE_LABELS_ZH} from './elite-engine/js/modes.js';
import {normalizeCustomState} from './elite-engine/js/custom_box.js';
import {autoBuildTeamFromBox,runCustomSimulation} from './elite-engine/js/custom_engine.js';
import * as worker from './elite-engine/js/worker_pool.js';
const modes={ALL_TYPES,getBlocBossIds,getDefaultModeConfig,isLegendChromaCapable,REGION_LABELS_ZH,resolveModeContext,stripLegendZoneTag,TASTE_LABELS_ZH,TYPE_LABELS_ZH};
const box={normalizeCustomState},engine={autoBuildTeamFromBox,runCustomSimulation};
/* Adapted from 蛛-pokecatch助手缝合版/elite-site.js, using the Ranni simulator (Shiao Quranni0225). */
(() => {
  'use strict';

  if(window.parent===window)return;
  const gameOrigins = new Set([
    'https://pokecatch-online.app', 'https://pokecatch-online.pages.dev', 'https://pokecatch-online.netlify.app'
  ]);
  const site=globalThis.pcpAssets?null:new URL('./elite-engine/',location.href);
  let assets;
  let active=false;
  let token=null;

  const isDrive=f=>f?.region==="unova" && [64901,64902,64903,64904].includes(f.foe_id);
  async function load(){
    async function local(file){
      const r=await fetch(globalThis.pcpAssets?.['elite-engine/'+file+'.gz']||new URL(file+'.gz',site));
      if(!r.ok)throw Error('本地战斗资源缺失，请重新解压插件。');
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip')));
    }
    const [raw,reach,wasmModule]=await Promise.all([
      ...['game_data','reachability_battles'].map(async f=>(await local('data/'+f+'.json')).json()),
      local('wasm/pokecatch_engine.wasm').then(r=>r.arrayBuffer()).then(b=>WebAssembly.compile(b))
    ]);
    const gameData=utils.indexGameData(raw);
    const legendFights=(reach.legend_fights||[]).filter(fight=>fight.elite_template||isDrive(fight));
    const megaZoneFights=reach.mega_zone_fights||[];
    const arceusFight=(reach.legend_fights||[]).find(fight=>fight.foe_id===493)||null;
    const workerPool=new worker.EngineWorkerPool(1,{wasmModule,gameDataBytes:worker.buildSlimEngineDataBytes(raw)});
    return {modes,box,engine,gameData,legendFights,megaZoneFights,arceusFight,reach,workerPool,meta:raw.meta};
  }

  function blocIds(modes,gameData){
    try { return Array.from(modes.getBlocBossIds?.(gameData)||[],Number); }
    catch { return []; }
  }

  function buildListPayload({modes,gameData,legendFights,megaZoneFights,arceusFight,reach,meta}){
    const key=fight=>fight.zone_id+':'+fight.foe_id;
    const chroma=fight=>!!modes.isLegendChromaCapable?.(gameData,fight);
    const clean=desc=>modes.stripLegendZoneTag?modes.stripLegendZoneTag(desc):desc;
    const regionOrder=Array.isArray(reach.region_order)&&reach.region_order.length
      ?reach.region_order:Object.keys(reach.regions||{});
    const leagueRegions=regionOrder.filter(reg=>reach.regions?.[reg]?.elite_rooms?.length).map(reg=>({
      key:reg,
      name:reach.regions[reg].name_zh||modes.REGION_LABELS_ZH?.[reg]||reg,
      rooms:reach.regions[reg].elite_rooms.length
    }));
    const typeNames=Object.fromEntries((modes.ALL_TYPES||[]).map(t=>[t,modes.TYPE_LABELS_ZH?.[t]||t]));
    const blocNames=Object.fromEntries(blocIds(modes,gameData).map(id=>[id,gameData.pokemonById.get(id)?.name_zh||'#'+id]));
    const tasteNames=modes.TASTE_LABELS_ZH||{};
    const defCfg=modes.getDefaultModeConfig(gameData)||{};
    return {
      version:meta?.version,
      build:meta?.build,
      legendBosses:legendFights.map(fight=>({drive:isDrive(fight),key:key(fight),name:clean(fight.desc),region:fight.region,chroma:chroma(fight)})),
      leagueRegions,
      megaZoneBosses:megaZoneFights.map(fight=>({key:key(fight),name:clean(fight.desc),region:fight.region||'kalos',chroma:chroma(fight)})),
      hasArceusBattle:!!arceusFight,
      typeNames,
      blocNames,
      tasteNames,
      defaultBlocTaste:defCfg.blocTaste||'atk'
    };
  }

  function resolveRunTarget(options,{modes,gameData,legendFights,megaZoneFights,arceusFight,reach}){
    const key=fight=>fight.zone_id+':'+fight.foe_id;
    const chroma=fight=>!!modes.isLegendChromaCapable?.(gameData,fight);
    const mode=options?.mode||'legend_elite';
    const baseCfg=modes.getDefaultModeConfig(gameData);
    const runs=Number(options?.runs??300);
    const isTowerClimb=mode==='tower'&&options?.towerSubMode==='climb';
    if(mode!=='candy'&&mode!=='bloc'&&!isTowerClimb&&![100,300,1000].includes(runs))throw Error('请选择有效的复测场数。');

    if(mode==='legend_elite'){
      const fight=legendFights.find(item=>key(item)===options?.boss);
      const tier=Number(options?.tier);
      if(isDrive(fight)){
        if(![0,6].includes(tier)||tier===6&&!chroma(fight))throw Error('卡带形态只支持普通和异色捕捉。');
        const cfgSnapshot={...baseCfg,legendKey:key(fight)};
        const capture=modes.resolveModeContext('legend_capture',cfgSnapshot,gameData,reach);
        const battle=capture.battles[0];
        if(capture.foeId!==fight.foe_id||!battle?.enemies?.length)throw Error('缺少所选卡带的战斗数据。');
        const title=modes.stripLegendZoneTag(fight.desc);
        if(tier===0)return {mode,runs,cfgSnapshot,zoneId:fight.zone_id,modeCtx:{...capture,title:title+' · 普通捕捉'}};
        // Drive encounters have a capture battle but no I–V template.
        const {power,hp_power,...template}=battle;
        const enemies=battle.enemies.map(e=>({...e,level:100,rank:1,elite:1}));
        const maxLegends=gameData.config?.ELITE?.LEGENDS??1;
        const modeCtx={...capture,mode,levelCap:100,eliteTier:6,maxLegends,hasRankAura:false,
          title:title+' · ✦ 异色捕捉（限带 '+maxLegends+' 只传说宝可梦）',
          battles:[{...template,enemies,elite:6,level_cap:100}]};
        return {mode,runs,cfgSnapshot,zoneId:fight.zone_id,modeCtx};
      }

      if(tier===0&&fight?.battle){
        const cfgSnapshot={...baseCfg,legendKey:key(fight)};
        const modeCtx=modes.resolveModeContext('legend_capture',cfgSnapshot,gameData,reach);
        if(modeCtx.foeId!==fight.foe_id||modeCtx.zoneId!==fight.zone_id)throw Error('普通捕捉数据不匹配。');
        return {mode,runs,cfgSnapshot,zoneId:fight.zone_id,modeCtx:{...modeCtx,title:modeCtx.title+' · 普通捕捉'}};
      }
      if(!fight||!Number.isInteger(tier)||tier<1||tier>(chroma(fight)?6:5))throw Error('这个首领没有所选档位。');
      const cfgSnapshot={...baseCfg,legendEliteKey:key(fight),legendEliteTier:tier};
      return {mode,runs,cfgSnapshot,modeCtx:modes.resolveModeContext('legend_elite',cfgSnapshot,gameData,reach),zoneId:fight.zone_id};
    }
    if(mode==='league_elite'){
      const region=String(options?.region||'');
      const tier=Number(options?.tier);
      if(!reach.regions?.[region]?.elite_rooms?.length)throw Error('所选地区暂无精英联盟数据。');

      if(tier===0){
        const cfgSnapshot={...baseCfg,storyRegion:region,gauntletKind:'league_unhealed',levelOverride:0};
        const modeCtx=modes.resolveModeContext('story_gauntlet',cfgSnapshot,gameData,reach);
        modeCtx.battles=modeCtx.battles.map(row=>Number.isInteger(row)?reach.battle_rows[row]:row);
        if(!modeCtx.battles.length||modeCtx.battles.some(b=>!b?.enemies?.length))throw Error('缺少普通联盟的敌方阵容。');
        return {mode,runs,cfgSnapshot,modeCtx:{...modeCtx,title:modeCtx.title+' · 普通连战'}};
      }
      if(!Number.isInteger(tier)||tier<1||tier>5)throw Error('请选择有效的精英联盟难度（I–V）。');
      const cfgSnapshot={...baseCfg,eliteLeagueRegion:region,eliteLeagueTier:tier};
      return {mode,runs,cfgSnapshot,modeCtx:modes.resolveModeContext('league_elite',cfgSnapshot,gameData,reach)};
    }
    if(mode==='mega_raid'){
      const fight=megaZoneFights.find(item=>key(item)===options?.boss);
      const tier=Number(options?.tier);
      if(!fight||!Number.isInteger(tier)||tier<0||tier>(chroma(fight)?6:5))throw Error('这个传说团体战没有所选档位。');
      const cfgSnapshot={...baseCfg,megaSubMode:'mega_zone',megaZoneKey:key(fight),megaZoneTier:tier||1};
      // The game's first Mega capture sets mcap and uses the tier I battle.
      if(tier===0){
        const modeCtx=modes.resolveModeContext('mega_raid',cfgSnapshot,gameData,reach);
        modeCtx.title=modes.stripLegendZoneTag(fight.desc)+' · 普通捕捉（精英 I 战斗规则）';
        return {mode,runs,cfgSnapshot,modeCtx,zoneId:fight.zone_id};
      }
      return {mode,runs,cfgSnapshot,modeCtx:modes.resolveModeContext('mega_raid',cfgSnapshot,gameData,reach),zoneId:fight.zone_id};
    }
    if(mode==='world_boss'){
      if(!arceusFight)throw Error('本地模拟器暂未收录阿尔宙斯正式战数据。');
      const cfgSnapshot={...baseCfg,legendKey:key(arceusFight)};
      return {mode:'world_boss',runs,cfgSnapshot,modeCtx:modes.resolveModeContext('legend_capture',cfgSnapshot,gameData,reach)};
    }
    if(mode==='candy'){
      const candyType=(modes.ALL_TYPES||[]).includes(options?.candyType)?options.candyType:'';
      if(!candyType)throw Error('请选择糖果工厂属性。');
      const candyMaxFloor=120;
      const cfgSnapshot={...baseCfg,candyType,candyMaxFloor};
      return {mode,runs:100,cfgSnapshot,modeCtx:modes.resolveModeContext('candy',cfgSnapshot,gameData,reach)};
    }
    if(mode==='bloc'){
      const blocBossId=Number(options?.blocBossId)||0;
      const blocTaste=modes.TASTE_LABELS_ZH?.[options?.blocTaste]?options.blocTaste:'';
      if(!blocIds(modes,gameData).includes(blocBossId)||!blocTaste)throw Error('请选择宝可方块首领和口味。');
      const cfgSnapshot={...baseCfg,rtSubMode:'bloc',blocBossId,blocTaste};
      return {mode,runs:100,cfgSnapshot,modeCtx:modes.resolveModeContext('realtime_boss',cfgSnapshot,gameData,reach)};
    }
    if(mode==='tower'){
      const towerSubMode=options?.towerSubMode;
      if(!['single','climb'].includes(towerSubMode))throw Error('请选择对战塔模式。');
      const towerFloor=isTowerClimb?80:Number(options.towerFloor);
      const towerMaxFloor=isTowerClimb?Number(options.towerMaxFloor):200;
      const allTypes=modes.ALL_TYPES||[];
      const towerTheme1=isTowerClimb?'dragon':options.towerTheme1;
      const towerTheme2=isTowerClimb?'ice':options.towerTheme2;
      if(!Number.isInteger(towerFloor)||towerFloor<1||towerFloor>250||
         !Number.isInteger(towerMaxFloor)||towerMaxFloor<10||towerMaxFloor>250)throw Error('请检查对战塔层数。');
      if(!isTowerClimb&&(!allTypes.includes(towerTheme1)||!allTypes.includes(towerTheme2)))throw Error('请选择对战塔属性。');
      const cfgSnapshot={...baseCfg,towerSubMode,towerFloor,towerTheme1,towerTheme2,towerMaxFloor};
      return {mode:'tower',towerSubMode,runs:towerSubMode==='climb'?80:runs,cfgSnapshot,modeCtx:modes.resolveModeContext('tower',cfgSnapshot,gameData,reach)};
    }
    throw Error('暂不支持所选模拟模式。');
  }

  function checkStats(sim,mode,climb){
    if(!sim)throw Error('本地模拟器没有返回有效结果。');
    const valid=n=>Number.isFinite(n)&&n>=0;
    if(climb||mode==='candy'){
      if(!valid(sim.avg_floor))throw Error('本地模拟器没有返回有效层数。');
    }else if(mode==='bloc'){
      if(!valid(sim.avg_progress_steps)||!valid(sim.avg_total_damage??sim.avg_damage))throw Error('本地模拟器没有返回有效进度或伤害。');
    }else if(!valid(sim.win_rate)||sim.win_rate>1)throw Error('本地模拟器没有返回有效胜率。');
  }

  function formatTeam(roster,gameData){
    return roster.map(mon=>({
      boxIndex:/^box-\d+$/.test(mon.boxUid)?Number(mon.boxUid.slice(4)):null,
      id:mon.id,
      name:gameData.pokemonById.get(mon.id)?.name_zh||'#'+mon.id,
      level:mon.level,rank:mon.rank,shiny:mon.shiny,
      ban:(mon.ban||[]).map(move=>gameData.moves?.[move]?.name_zh||move),
      banKeys:[...(mon.ban||[])]
    }));
  }

  window.addEventListener('message',async event=>{
    if(event.source!==window.parent||!gameOrigins.has(event.origin))return;
    const {type,id,op,options,token:nextToken}=event.data||{};
    if(type!=='spider-elite-request'||typeof id!=='string'||!['list','run'].includes(op))return;
    if(typeof nextToken!=='string'||nextToken.length<8)return;
    if(token===null)token=nextToken;
    if(token!==nextToken)return;
    const reply=(data)=>event.source.postMessage({type:'spider-elite-result',id,token,...data},event.origin);
    if(op==='run'&&active){reply({error:'一场模拟仍在计算。'});return;}
    if(op==='run')active=true;
    try {
      assets??=load().catch(error=>{assets=null;throw error;});
      const loaded=await assets;
      const {box,engine,gameData,workerPool}=loaded;
      if(op==='list'){
        reply({result:buildListPayload(loaded)});
        return;
      }
      const {mode,towerSubMode,runs,cfgSnapshot,modeCtx,zoneId}=resolveRunTarget(options,loaded);
      if(['legend_elite','world_boss','mega_raid'].includes(mode)){
        modeCtx.speedFarm=options.speedFarm===true;
        modeCtx.supportsSpeedFarm=true;
        modeCtx.title+=modeCtx.speedFarm?' · 速杀':' · 稳定';
      }
      const importedBox=(options?.mons||[]).map((mon,index)=>({
        id:mon.id,uid:'box-'+index,level:mon.level,rank:mon.rank,shiny:mon.shiny,taste:mon.taste
      }));
      const isTowerClimb=mode==='tower'&&towerSubMode==='climb';
      if(!importedBox.length)throw Error('候选名单已失效，请刷新仓库。');
      const customState=box.normalizeCustomState({
        importedBox,allyShinyBonus:0,allyShinyBonusByRegion:options?.bonus,
        simRuns:runs,explicitEmpty:true
      },gameData);
      if(!customState.importedBox.length)throw Error('本地模拟器数据库没有识别到仓库中的宝可梦。');

      let search, sim;
      if(isTowerClimb){
        search=await engine.autoBuildTeamFromBox({
          customState,modeCtx,cfgSnapshot,gameData,workerPool,onProgress:message=>reply({progress:message})
        });
        sim=search.bundle?.sim||null;
        if(!sim){
          reply({progress:'正在复测对战塔全盒冲层结果…'});
          const result=await engine.runCustomSimulation({
            customState:{...customState,roster:search.roster,towerBans:search.towerBans||{}},modeCtx,cfgSnapshot,gameData,workerPool,skipBanCheck:true
          });
          sim=result.sim||null;
        }
        checkStats(sim,mode,true);
        const bannedOnly=(search.roster||[]).filter(mon=>Array.isArray(mon.ban)&&mon.ban.length>0);
        const displayRoster=bannedOnly.length?bannedOnly:(search.roster||[]).slice(0,12);
        const team=formatTeam(displayRoster,gameData);
        const summary={
          mode:'tower',towerSubMode:'climb',runs:sim.runs??runs,
          avgFloor:sim.avg_floor,maxFloor:sim.max_floor,milestones:sim.milestones||null,
          fullBoxCount:(search.roster||[]).length,bannedCount:bannedOnly.length
        };
        reply({result:{
          title:modeCtx.title,mode:'tower',towerSubMode:'climb',zoneId:null,region:null,team,summary,
          count:customState.importedBox.length,omitted:importedBox.length-customState.importedBox.length
        }});
        return;
      }

      search=await engine.autoBuildTeamFromBox({
        customState,modeCtx,cfgSnapshot,gameData,workerPool,onProgress:message=>reply({progress:message})
      });
      if(!search.roster?.length)throw Error('本地模拟器没有找到可用阵容。');
      const used=new Set();
      for(const mon of search.roster){
        if(!mon.boxUid)continue;
        const original=importedBox[Number(mon.boxUid.slice(4))];
        if(!original||original.id!==mon.id||used.has(mon.boxUid))throw Error('推荐阵容与当前仓库不一致，请刷新仓库。');
        used.add(mon.boxUid);
      }
      sim=search.bundle?.sim||null;
      reply({progress:'已找到推荐阵容，正在复测结果…'});
      const result=await engine.runCustomSimulation({
        customState:{...customState,roster:search.roster},modeCtx,cfgSnapshot,gameData,workerPool,skipBanCheck:true
      });
      sim=result.sim||sim;
      checkStats(sim,mode,false);

      const team=formatTeam(search.roster,gameData);
      const summary={mode,towerSubMode:towerSubMode||null,runs:sim.runs??runs};
      if(mode==='candy'){
        summary.avgFloor=sim.avg_floor;
        summary.maxFloor=sim.max_floor;
        summary.milestones=sim.milestones||null;
      }else if(mode==='bloc'){
        summary.avgProgressSteps=sim.avg_progress_steps;
        summary.avgTotalDamage=sim.avg_total_damage??sim.avg_damage;
      }else{
        summary.winRate=sim.win_rate;
        summary.avgSurvivors=sim.avg_survivors;
        summary.avgRounds=sim.avg_rounds;
      }

      reply({result:{
        title:modeCtx.title,mode,zoneId:zoneId||null,region:mode==='league_elite'?String(options?.region||''):null,team,summary,
        count:customState.importedBox.length,omitted:importedBox.length-customState.importedBox.length
      }});
    }catch(error){
      reply({error:error?.message||'本地模拟器引擎暂不可用。'});
    }finally{
      if(op==='run')active=false;
    }
  });
})();

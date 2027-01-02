/* Isolated UI. Underground uses a dedicated page bridge. */
(function () {
  'use strict';

  var HOSTS = globalThis.PCPCommon ? globalThis.PCPCommon.HOSTS : ['pokecatch-online.app', 'pokecatch-online.pages.dev', 'pokecatch-online.netlify.app'];
  if (HOSTS.indexOf(location.hostname) < 0) return;
  if (window.top !== window.self) return;
  if (window.__PCC_ROUTE_PLAN__) return;
  window.__PCC_ROUTE_PLAN__ = true;

  var SAVE_KEY = 'gachamon-save-v1';
  var PHASE = { morning: '早晨', day: '白天', night: '夜晚' };
  var RARITY = {
    common: { zh: '普通' },
    uncommon: { zh: '少见' },
    rare: { zh: '稀有' },
    legendary: { zh: '传说' },
    unique: { zh: '幻兽' },
    ultra: { zh: '超稀有' }
  };
  // 超稀有是叠加标记，不覆盖游戏原本的稀有度（普通/少见/稀有…）。
  var ULTRA_RARE_IDS = globalThis.PCPCommon ? globalThis.PCPCommon.ULTRA_RARE_IDS : {
    636: 1, 637: 1,
    610: 1, 611: 1, 612: 1,
    246: 1, 247: 1, 248: 1,
    633: 1, 634: 1, 635: 1,
    443: 1, 444: 1, 445: 1,
    147: 1, 148: 1, 149: 1,
    371: 1, 372: 1, 373: 1,
    442: 1,
    132: 1,
    440: 1, 113: 1, 242: 1,
    115: 1,
    123: 1, 212: 1,
    349: 1, 350: 1,
    479: 1, 47901: 1, 47902: 1, 47903: 1, 47904: 1, 47905: 1
  };
  function isUltraRare(row) {
    if (!row) return false;
    if (row.ultra || (row.rarity && row.rarity.ultra)) return true;
    return !!(row.id && ULTRA_RARE_IDS[row.id]);
  }
  function monName(row, name) {
    var txt = name == null ? (row && row.name) : name;
    const rarity = row?.rarity?.key;
    return '<span class="pcp-mname" data-rarity="' + esc(Object.hasOwn(RARITY, rarity) ? rarity : 'normal') + '">' + esc(txt == null ? '' : txt) + '</span>';
  }
  function nanabState(row) {
    if (row?.nanab === 'unknown') return 'unknown';
    if (!row || !row.rarity) return '';
    if (row.nanab === 'need' || row.nanab === 'avoid' || row.nanab === 'neutral') return row.nanab;
    return row.rarity.key === 'rare' ? 'need' : 'neutral';
  }
  function needsNanab(row) {
    return nanabState(row) === 'need';
  }
  function fruitIcons(text) {
    const berries={'星桃果':'starf-berry','金莓':'golden-razz-berry','蕉香果':'nanab-berry','普通蔓莓果':'razz-berry'};
    return esc(text).replace(/星桃果|金莓|蕉香果|普通蔓莓果/g,name=>'<img class="mc-fruit" src="/assets/items/'+berries[name]+'.png" alt="'+name+'" title="'+name+'">');
  }
  function nanabTag(row, wildPrefix) {
    var st = nanabState(row);
    if (!st) return '';
    if (st === 'unknown') return '<i class="pcp-nanab">'+fruitIcons('蕉香果待核对')+'</i>';
    const checked = Number.isFinite(row.roll);
    var cfg = checked
      ? st === 'need' ? ['需蕉香果','pcp-nanab','本次模拟去掉蕉香果后，目标遭遇发生变化']
                      : ['不需蕉香果','pcp-nanab no','有无蕉香果均可遇到同种、同等级闪光']
      : st === 'need'
      ? ['需蕉香果', 'pcp-nanab', '稀有档：吃蕉香果后出现权重 ×2，更容易被排到；不影响闪率和捕获率']
      : st === 'avoid'
        ? ['不吃蕉香果', 'pcp-nanab avoid', '目标非稀有，但同地点同时段有稀有档；吃蕉香果会让稀有档权重 ×2，反而稀释目标']
        : ['不需蕉香果', 'pcp-nanab no', '目标非稀有，且同地点同时段没有稀有档；蕉香果不改变它的出现权重'];
    return '<i class="' + cfg[1] + '" title="' + esc(cfg[2]) + '">' +
      (wildPrefix ? '野生：' : '') + fruitIcons(cfg[0]) + '</i>';
  }
  var WEATHER = { none: '晴', sun: '大晴', rain: '雨', storm: '雷暴', snow: '雪', blizzard: '暴风雪', sand: '沙暴', ash: '火山灰', fog: '雾', breeze: '微风', gale: '强风', psyche: '精神场地' };
  // 与游戏 WEATHER.TYPES[k].icon 完全一致（游戏内天气图标本身就是 emoji）。
  var WEATHER_ICON = { rain: '🌧️', storm: '⛈️', sun: '🔆', sand: '🌪️', snow: '❄️', ash: '🌋', fog: '🌫️', blizzard: '🌨️', breeze: '🍃', gale: '🌬️', psyche: '🔮' };
  // 游戏状态栏在没有特殊天气时显示昼夜阶段图标（DAYTIME.PHASES）。
  var PHASE_ICON = { morning: '🌅', day: '☀️', night: '🌙' };
  var REGION = globalThis.PCPCommon ? globalThis.PCPCommon.REGIONS : { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯', alola: '阿罗拉', galar: '伽勒尔', paldea: '帕底亚' };
  var MAX_ROWS = 400;
  var STAT_ZH = { atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度' };

  const { createSaveReader, createEngineClient, latestTask, planTiming, trackShiny, activeFruit, captureFruit } = globalThis.PCPRuntime;
  const { boot: bootEngine, call } = createEngineClient(setStatus);
  const readSave = createSaveReader(() => localStorage.getItem(SAVE_KEY));
  const routeTask = latestTask(), pbTask = latestTask(), specialTask = latestTask();
  var saveData = null, summary = null, saveEpoch = 0, shinySet;
  var planSeq = 0;
  var rows = [], planMeta = null, computing = false, stale = false, autoComputed = false, targetState = null, targetAllK = false, targetAllWeather = true;
  var specialState = null, specialHours = 168;
  var megaState = null, megaBusy = false;
  var dexState = null, dexBusy = false, dexQuery = '', dexFilter = 'all', dexRegion = '';
  var pokeblockState = null, pbSnapshot = null, pbMonUid = '';
  var pbLike = '', pbHate = 'atk', pbMode = 'hate', pbQuery = '', pbShinyOnly = false, pbLegendOnly = false, pbIgnoreFinished = false;
  var openTabs = { skills:false, dex: false, dest: false, special: false, taste: false, mega: false, elite: false, eggs: false, tower: false, friends: false, training: false, mine:false, trade:false, casino:false, offline:false, family:false };
  var shinySub = 'dest';
  var elitePanel, growthPanel, minePanel, familyPanel, tradePanel,casinoPanel,offPanel,friendsPanel,hub,casinoAt=0, tradeAt=0, mineAt=0, friendsAt=0, megaStamp;
  try { if (localStorage.getItem('pcp-allwx-v1') === '0') targetAllWeather = false; } catch (e) {}
  var marks = [], marksOpen = false, markRows = {};
  var hudOrient='h';
  try { hudOrient = localStorage.getItem('pcp-hud-orient-v1') === 'v' ? 'v' : 'h'; } catch (e) {}
  var marksKey = '';
  var nextRareOnly = true;
  try { if (localStorage.getItem('pcp-next-rare-v1') === '0') nextRareOnly = false; } catch (e) {}
  var nextCatchOnly = false;
  try { if (localStorage.getItem('pcp-next-catch-v1') === '1') nextCatchOnly = true; } catch (e) {}
  var nextCatchSort = true;
  var regionPick = 'current', searchText = '', catchOnly = true, showLate = false, berryMode = true, rarityPick = '';
  var nextMin = false;
  try { if (localStorage.getItem('pcp-next-min-v1') === '1') nextMin = true; } catch (e) {}
  var lastSummaryAt = 0, summaryPending = null, retryAt = 0, lastGoldState = '';

  /* ---------------- save / summary ---------------- */

  function wildCounter(s) {
    if (!s) return null;
    if (Number.isFinite(s.wildN)) return s.wildN;
    if (Number.isFinite(s.stats && s.stats.battles)) return Math.floor(s.stats.battles);
    return null;
  }

  function clearSummary(message) {
    if (saveData || summary || summaryPending) {
      ++saveEpoch;
      summaryPending=null;retryAt=0;
      shinySet=new Set();
      elitePanel?.clear();
      growthPanel?.clear(); familyPanel?.clear(); friendsPanel?.clear(); megaStamp=megaState=null; document.getElementById('pcp-mgwrap')?.replaceChildren();
      rows = [];
      markRows = {};
      planMeta = targetState = dexState = specialState = pokeblockState = null;
      autoComputed = stale = false;
      pbMonUid = '';
      pbSnapshot = null;
      targetBusy = false;
      routeTask.cancel();
      pbTask.cancel();
      specialTask.cancel();
      saveData = summary = null;
      for (const id of ['dx-status','dx-bonus','dxwrap','dxfoot','ts-status','ts-summary','ts-bp','tswrap',
          'ts-picked','ts-detail','tsfoot','sp-status','spwrap','spfoot','progress']) {
        paneStatus('pcp-' + id, '');
      }
      renderTable();
      renderMarks();
    }
    updateBadge(null);
    setStatus(message);
  }

  function trainerChanged(a, b) {
    return a?.trainer?.id !== b?.trainer?.id || a?.trainer?.since !== b?.trainer?.since;
  }

  let observedOwner;
  function syncOwner(s){
    const current=ownerKey(s);
    if(current===observedOwner)return;
    const changed=observedOwner!==undefined;
    observedOwner=current;
    if(!changed)return;
    clearSummary(current?'正在读取新存档…':'没有找到本地存档，请先进入游戏。');
    tradeAt=casinoAt=mineAt=friendsAt=0;
    const panel=document.getElementById('pcp-panel');
    if(openTabs.skills)panel?.refreshSkills?.(s,true);
    if(openTabs.casino)casinoPanel?.refresh(true);
  }
  function refreshSummary(s = readSave()) {
    syncOwner(s);
    if (summaryPending) return summaryPending;
    if (!s) {
      clearSummary('没有找到本地存档，请先进入游戏。');
      return Promise.resolve(null);
    }
    if (saveData && trainerChanged(saveData, s)) clearSummary('正在读取新存档…');
    const epoch=saveEpoch;
    const pending=loadSummary(s,epoch).catch(error => {
      if(epoch!==saveEpoch)return null;
      summary = null;
      retryAt = Date.now() + 5000;
      setStatus('读取进度失败：' + (error.message || error));
      updateBadge(null);
      return null;
    }).finally(()=>{if(summaryPending===pending)summaryPending=null});
    summaryPending=pending;
    return pending;
  }

  async function loadSummary(s,epoch) {
    const build = await bootEngine();
    if(epoch!==saveEpoch)return null;
    const { res: result } = await call('summary', { save: s, opts: { compact: true, berryRates: true } }, 30000);
    if(epoch!==saveEpoch||trainerChanged(s,readSave()))return null;
    const prev = summary, changed = s !== saveData;
    saveData = s;
    lastSummaryAt = Date.now();
    retryAt = 0;
    summary = result;
    shinySet=new Set(summary?.shinyIds);
    updateBadge(result);
    if (!result || !result.ok) {
      setStatus(result?.error || '读取进度失败。');
      return result;
    }
    result.build = build;
    if (planMeta) {
      const next = planMeta.berry ? result.berryIndex : result.index;
      stale = next !== planMeta.index || result.chapter !== planMeta.chapter || result.wildN < planMeta.wildN;
    }
    renderState();
    if (!prev?.ok || prev.region !== result.region || prev.chapters.length !== result.chapters.length) renderRegionOptions();
    renderMarks(readSave(), true);
    const panel = document.getElementById('pcp-panel');
    if (panel && !panel.hidden && !panel.classList.contains('hub-at-home')) {
      const goldState = [activeFruit(s, 'capture')?.key, s.items?.['golden-razz-berry']].join('|');
      const goldChanged = goldState !== lastGoldState;
      lastGoldState = goldState;
      if (targetState && openTabs.dest && goldChanged) renderTarget();
      else if (targetState && openTabs.dest && result.wildN !== prev?.wildN) updateTargetDistances();
      if ((changed || goldChanged) && rows.length && !targetState && !targetBusy && openTabs.dest) renderTable();
      if (!prev && openTabs.dex && !dexState && !dexBusy) computeDex();
      if (!prev && openTabs.taste && !pokeblockState && !pbTask.busy) computePokeblock();
    }
    return result;
  }

  // The summary and the corresponding save are committed together.
  async function routeSnapshot() {
    const save = readSave();
    if (summaryPending || !summary?.ok || save !== saveData || Date.now() - lastSummaryAt >= 15000) {
      const result = await refreshSummary(save);
      if (!result?.ok) return null;
    }
    if(!summary?.ok||trainerChanged(saveData,readSave()))return null;
    return { save: saveData, info: summary };
  }

  function updateBadge(s) {
    var n = document.getElementById('pcp-hud-next');
    if (!n) return;
    var d = s && s.ok ? (berryMode ? s.berryDistance : s.distance) : null;
    var val = '?', hot = false;
    if (s && s.ok) {
      if (s.shinyNow) { val = '闪光'; hot = true; }
      else if (Number.isInteger(d)) { val = String(d); hot = d <= 50; }
    }
    n.innerHTML = '<b>' + esc(val) + '</b>';
    n.title = val === '?' ? '下一次闪：等待计算' : (val === '闪光' ? '闪光已出现' : '下一次闪还需 ' + val + ' 次');
    n.classList.toggle('hot', hot);
  }

  /* ---------------- UI ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  const spriteBounds = new Map();
  let spriteRev = "?i=2012";
  (function loadBounds(data) {
    for (let i = 0; i + 4 < data.length; i += 5) {
      spriteBounds.set(data[i], [data[i + 1], data[i + 2], data[i + 3], data[i + 4]]);
    }
  })([1,23,35,44,53,2,20,27,47,53,3,12,16,55,55,4,23,34,44,53,5,22,24,50,53,6,10,15,54,54,7,25,34,46,53,8,18,24,50,53,9,16,16,50,54,10,27,37,41,53,11,23,28,41,53,12,16,13,57,51,13,26,37,41,53,14,27,30,43,53,15,14,18,54,52,16,25,36,43,53,17,21,30,48,53,18,19,20,54,54,19,24,32,44,53,20,16,21,52,53,21,25,37,44,53,22,9,15,56,53,23,25,32,43,53,24,19,22,47,52,25,26,32,46,53,26,21,19,60,54,27,24,35,44,53,28,20,23,49,53,29,25,34,43,53,30,23,25,48,53,31,17,17,52,52,32,25,33,43,53,33,18,23,46,53,34,14,20,56,53,35,26,34,44,53,36,17,23,54,54,37,24,33,44,53,38,18,21,56,54,39,24,33,42,53,40,21,15,52,53,41,25,32,46,52,42,19,19,60,52,43,27,33,43,53,44,20,26,49,53,45,16,21,54,53,46,23,33,45,53,47,16,23,50,53,48,26,27,43,53,49,20,15,54,51,50,27,37,42,53,51,18,21,50,55,52,25,32,46,53,53,13,17,50,54,54,26,32,44,53,55,14,20,52,52,56,21,33,49,53,57,16,25,52,53,58,25,31,46,53,59,17,17,54,54,60,27,38,47,53,61,21,30,48,53,62,13,22,54,53,63,23,33,46,54,64,15,23,50,53,65,13,18,49,53,66,26,31,41,53,67,16,22,50,53,68,13,17,53,53,69,25,38,45,53,70,22,31,48,53,71,16,20,55,52,72,20,32,44,54,73,12,16,53,54,74,22,38,46,53,75,16,25,48,53,76,11,20,49,53,77,22,30,46,53,78,19,20,56,54,79,24,32,45,53,80,21,19,62,52,81,21,35,46,52,82,16,19,55,53,83,18,27,47,56,84,23,35,44,53,85,11,22,51,54,86,22,30,47,53,87,11,17,57,54,88,24,35,45,53,89,17,23,52,53,90,25,35,44,53,91,18,20,55,53,92,24,32,47,53,93,15,23,50,53,94,17,18,49,53,95,13,12,55,52,96,20,31,44,53,97,13,17,53,52,98,21,32,49,53,99,12,17,56,55,100,27,39,41,53,101,23,31,45,53,102,22,35,46,53,103,16,10,53,53,104,22,34,42,53,105,15,21,48,51,106,20,25,48,54,107,16,19,50,54,108,17,29,50,54,109,22,29,47,55,110,15,18,52,55,111,22,33,46,53,112,17,24,51,54,113,20,27,49,53,114,24,33,45,53,115,18,21,53,54,116,24,36,42,53,117,20,28,49,53,118,23,34,47,53,119,14,23,53,52,120,26,36,43,53,121,20,20,50,51,122,15,21,52,55,123,16,18,51,53,124,13,19,57,52,125,20,16,53,51,126,17,17,53,53,127,8,17,54,52,128,13,13,55,51,129,24,30,46,54,130,16,12,54,52,131,19,18,51,54,132,26,40,42,53,133,26,33,44,53,134,17,24,56,54,135,22,23,50,54,136,22,21,52,54,137,22,30,46,53,138,25,35,43,53,139,17,18,56,52,140,26,40,42,53,141,16,20,49,52,142,13,18,60,49,143,14,15,52,55,144,12,7,56,53,145,13,12,59,50,146,15,9,62,52,147,25,35,45,53,148,18,23,45,53,149,16,11,52,51,150,22,12,54,54,151,18,18,46,53,152,27,34,42,53,153,22,24,45,53,154,18,13,48,53,155,24,35,44,53,156,22,28,48,53,157,20,18,48,53,158,26,35,44,53,159,23,25,46,53,160,13,17,52,53,161,25,36,44,54,162,20,23,50,53,163,25,33,42,53,164,23,17,46,55,165,26,35,42,53,166,20,22,49,53,167,25,39,43,53,168,17,24,49,53,169,14,17,59,49,170,22,34,44,53,171,14,30,53,54,172,27,34,42,53,173,26,37,42,53,174,26,35,41,53,175,26,35,42,53,176,26,27,45,53,177,25,35,42,53,178,24,19,49,54,179,22,33,44,53,180,22,25,48,53,181,21,16,49,53,182,22,26,47,54,183,22,36,45,53,184,19,17,51,52,185,18,22,48,56,186,22,20,46,53,187,23,33,45,53,188,22,34,45,53,189,19,22,49,53,190,18,30,52,53,191,27,35,40,53,192,21,18,49,53,193,17,31,50,53,194,24,37,44,54,195,21,23,55,54,196,17,25,52,54,197,22,27,48,54,198,23,25,45,53,199,22,13,49,53,200,22,31,46,53,201,29,32,39,53,202,24,21,50,54,203,15,18,49,53,204,24,34,41,53,205,19,28,50,53,206,22,26,46,52,207,20,24,48,54,208,10,15,57,54,209,23,33,44,53,210,21,21,47,53,211,21,33,50,55,212,20,19,50,54,213,20,28,50,56,214,15,12,56,52,215,25,24,47,53,216,27,34,43,53,217,20,21,47,53,218,26,32,43,53,219,19,22,48,53,220,25,40,43,53,221,21,28,47,53,222,22,26,50,53,223,25,37,42,53,224,20,29,47,56,225,21,24,47,56,226,13,31,58,51,227,15,17,54,53,228,24,33,43,53,229,15,18,48,53,230,17,14,47,48,231,25,37,43,53,232,12,27,51,54,233,20,22,47,49,234,15,12,50,53,235,17,26,49,53,236,28,32,41,53,237,17,24,54,54,238,27,33,41,53,239,23,33,44,53,240,26,33,42,53,241,19,19,54,52,242,18,18,51,51,243,17,17,58,52,244,19,17,58,52,245,11,14,53,52,246,26,33,41,53,247,24,26,45,53,248,19,15,54,53,249,13,9,58,49,250,11,5,57,54,251,22,23,44,51,252,23,32,44,53,253,20,23,47,53,254,16,17,53,51,255,27,34,40,53,256,22,22,47,53,257,19,19,53,53,258,24,35,43,53,259,22,25,46,53,260,15,21,52,55,261,24,35,45,53,262,16,17,53,53,263,24,37,46,53,264,16,34,52,53,265,25,36,43,53,266,20,30,49,53,267,15,15,54,54,268,20,30,49,53,269,14,25,54,52,270,26,38,43,53,271,21,27,47,53,272,14,16,50,54,273,26,36,41,53,274,24,27,46,54,275,13,23,59,56,276,25,38,43,53,277,18,26,53,52,278,21,39,47,53,279,18,28,52,56,280,27,35,41,53,281,24,27,45,53,282,23,19,49,54,283,23,34,46,53,284,17,23,51,53,285,25,38,43,53,286,22,21,51,53,287,21,38,46,53,288,19,24,50,53,289,13,20,53,54,290,22,39,45,53,291,18,23,52,53,292,20,25,48,53,293,26,36,43,52,294,21,25,46,53,295,14,18,55,51,296,25,33,43,53,297,15,20,54,53,298,27,34,42,53,299,22,30,44,53,300,24,33,44,53,301,18,21,50,53,302,15,24,46,54,303,16,26,50,53,304,26,41,42,53,305,18,28,49,53,306,15,19,57,52,307,25,33,42,53,308,22,16,46,53,309,25,38,44,53,310,19,21,48,54,311,26,34,42,53,312,26,34,42,53,313,23,25,46,52,314,23,27,45,52,315,21,29,46,53,316,26,36,43,53,317,19,26,49,53,318,25,34,44,53,319,19,13,55,50,320,18,30,51,54,321,11,22,62,55,322,24,35,43,53,323,14,20,54,53,324,18,29,48,56,325,27,33,41,53,326,18,21,51,53,327,24,25,45,53,328,25,34,44,53,329,17,27,48,53,330,20,18,57,52,331,23,36,45,53,332,19,13,49,53,333,24,36,43,52,334,16,19,52,49,335,19,17,54,53,336,15,18,51,53,337,24,30,42,54,338,19,24,49,55,339,24,39,45,52,340,17,32,51,56,341,24,34,45,53,342,16,24,49,56,343,26,35,42,53,344,20,21,50,52,345,24,31,42,53,346,18,12,50,53,347,23,34,45,53,348,21,22,53,52,349,24,33,43,53,350,18,22,57,54,351,27,30,41,53,352,19,23,48,53,353,27,33,42,52,354,19,22,50,53,355,26,32,44,53,356,18,22,49,53,357,14,12,53,53,358,23,20,43,54,359,17,17,51,52,360,21,31,46,53,361,27,34,42,53,362,22,24,52,52,363,25,37,43,53,364,19,31,48,53,365,19,25,55,52,366,25,34,44,53,367,16,24,56,54,368,16,23,50,53,369,19,28,49,53,370,27,33,41,53,371,27,33,42,53,372,22,27,46,53,373,12,20,56,51,374,25,35,44,52,375,18,28,50,55,376,12,28,58,53,377,17,21,53,53,378,16,21,57,53,379,14,22,50,52,380,17,22,56,50,381,14,20,59,50,382,4,25,62,52,383,11,19,58,54,384,14,5,59,54,385,18,24,48,53,386,17,17,51,53,387,25,34,43,54,388,19,25,48,53,389,16,14,54,53,390,25,31,44,53,391,21,27,48,54,392,17,18,53,53,393,28,34,41,53,394,23,25,45,53,395,16,14,51,53,396,25,35,44,53,397,20,25,46,54,398,17,20,50,54,399,24,37,44,53,400,22,24,53,53,401,25,30,42,52,402,20,20,47,53,403,23,32,47,53,404,18,28,52,53,405,16,18,52,54,406,28,35,40,53,407,20,26,44,56,408,23,34,44,53,409,15,13,51,54,410,24,33,44,53,411,14,23,53,54,412,26,31,43,53,413,21,24,47,54,414,18,15,55,51,415,22,34,47,52,416,17,25,49,56,417,22,24,49,53,418,24,33,45,53,419,20,15,54,53,420,26,35,44,53,421,24,26,43,53,422,26,33,43,53,423,20,23,48,53,424,11,19,58,53,425,27,32,42,54,426,19,25,49,56,427,26,30,44,52,428,17,20,51,52,429,20,13,46,55,430,16,19,51,53,431,22,31,48,53,432,17,22,49,53,433,26,34,49,53,434,21,34,47,53,435,14,20,53,53,436,27,37,40,53,437,17,25,53,52,438,28,33,40,53,439,27,32,41,53,440,27,34,41,53,441,22,22,47,53,442,19,26,48,53,443,25,34,44,53,444,20,25,48,53,445,21,21,56,52,446,27,34,41,53,447,26,35,44,53,448,22,20,46,56,449,22,35,46,53,450,16,30,52,54,451,21,31,45,53,452,8,26,60,54,453,26,36,43,53,454,16,24,51,54,455,13,20,55,53,456,25,34,45,52,457,19,19,50,54,458,24,35,44,52,459,23,33,44,53,460,17,24,53,54,461,20,20,47,56,462,14,21,53,53,463,21,19,51,51,464,11,16,60,54,465,11,23,57,51,466,16,14,53,51,467,17,15,54,51,468,15,26,56,52,469,16,18,56,54,470,19,23,52,54,471,16,24,52,54,472,13,18,55,54,473,10,19,53,54,474,19,13,46,49,475,23,21,49,54,476,19,22,49,53,477,13,18,53,52,478,24,23,46,54,479,13,24,55,52,480,18,22,51,51,481,15,24,51,51,482,18,21,51,51,483,16,9,57,52,484,11,15,56,53,485,10,26,58,54,486,9,22,60,52,487,13,18,55,52,488,18,16,50,50,489,25,36,48,53,490,25,33,47,53,491,14,19,55,54,492,24,34,45,54,493,16,13,51,54,494,24,25,46,54,495,24,36,44,53,496,21,27,48,53,497,14,20,51,53,498,25,35,43,53,499,20,25,50,53,500,14,17,53,53,501,28,35,44,53,502,24,24,46,53,503,14,18,54,53,504,24,35,44,53,505,24,24,47,53,506,25,35,43,53,507,21,27,45,53,508,19,24,51,53,509,23,31,44,53,510,20,20,53,55,511,25,32,45,53,512,20,17,48,53,513,25,33,45,53,514,20,20,49,53,515,25,32,46,53,516,19,21,49,53,517,27,39,42,53,518,17,27,47,54,519,26,37,42,53,520,23,27,46,53,521,22,21,52,53,522,26,31,43,53,523,17,19,51,53,524,29,36,40,53,525,19,29,47,53,526,16,21,54,54,527,24,38,44,53,528,19,24,55,51,529,25,36,44,53,530,15,25,54,54,531,20,23,48,52,532,22,34,46,53,533,18,27,47,53,534,7,23,57,55,535,27,40,41,53,536,22,31,46,54,537,15,25,53,53,538,13,23,55,53,539,18,21,50,53,540,27,36,42,53,541,24,31,45,53,542,23,20,44,53,543,25,39,43,53,544,21,31,47,53,545,16,18,51,53,546,24,39,45,53,547,16,21,51,52,548,28,35,40,53,549,19,18,47,52,550,19,32,47,55,551,22,38,44,54,552,20,28,49,53,553,18,23,50,53,554,25,38,42,53,555,16,20,51,54,556,18,21,50,54,557,25,36,44,53,558,14,26,50,56,559,27,37,42,53,560,23,20,51,54,561,18,17,51,54,562,23,37,45,53,563,16,18,54,52,564,23,38,46,53,565,15,21,51,52,566,24,38,45,53,567,16,15,52,53,568,23,35,44,53,569,14,24,56,54,570,26,36,42,53,571,16,18,54,51,572,23,34,45,53,573,18,24,51,54,574,27,35,41,53,575,21,26,49,53,576,21,23,49,54,577,27,39,42,53,578,24,31,43,53,579,14,25,60,52,580,26,34,42,53,581,13,17,54,54,582,28,37,40,53,583,25,27,43,53,584,18,23,49,54,585,24,31,42,53,586,18,12,50,53,587,18,22,56,48,588,28,36,40,53,589,18,20,50,56,590,27,36,41,53,591,23,24,47,51,592,24,33,43,53,593,19,22,49,53,594,22,12,44,53,595,23,37,44,53,596,14,28,51,56,597,27,37,42,53,598,12,30,54,56,599,22,34,48,52,600,17,31,50,53,601,17,22,53,54,602,27,42,41,53,603,21,29,47,53,604,11,23,56,55,605,28,34,40,53,606,22,18,46,52,607,28,35,41,53,608,23,31,46,53,609,17,18,54,52,610,25,33,43,53,611,17,24,49,53,612,18,21,53,54,613,27,35,41,53,614,15,24,55,55,615,21,22,48,52,616,24,38,42,53,617,20,25,53,54,618,19,32,49,54,619,26,32,44,53,620,17,19,54,52,621,13,19,54,54,622,25,35,42,53,623,18,17,51,54,624,27,33,41,53,625,23,22,49,54,626,10,23,50,52,627,26,32,43,53,628,15,14,56,52,629,23,34,45,53,630,23,20,48,54,631,16,28,53,54,632,14,32,53,54,633,26,33,42,53,634,19,28,49,53,635,11,20,55,52,636,24,34,44,53,637,18,19,53,49,638,20,16,49,53,639,17,24,53,53,640,21,18,48,53,641,16,17,50,53,642,13,16,53,53,643,7,14,59,55,644,14,14,55,54,645,14,18,51,53,646,9,23,56,54,647,12,19,54,53,648,24,16,44,53,649,18,20,47,54,650,26,31,43,53,651,20,26,47,53,652,13,16,55,53,653,25,34,42,53,654,21,25,46,53,655,18,15,50,53,656,25,35,43,54,657,22,29,48,55,658,14,22,54,55,659,25,28,41,53,660,17,24,51,54,661,26,38,44,53,662,21,29,48,53,663,17,22,54,52,664,27,32,41,53,665,25,32,45,53,666,22,27,48,52,667,24,33,45,53,668,14,19,52,53,669,27,35,42,53,670,21,25,47,53,671,16,16,54,55,672,25,35,42,53,673,17,21,48,53,674,26,34,41,53,675,18,20,51,53,676,20,23,49,53,677,26,35,42,53,678,20,25,48,55,679,28,29,48,53,680,16,25,53,52,681,19,18,49,53,682,26,37,41,53,683,23,25,45,55,684,25,37,42,53,685,20,23,49,53,686,25,33,43,53,687,20,22,47,56,688,26,29,42,53,689,15,23,51,54,690,25,32,43,53,691,17,19,54,51,692,22,36,46,53,693,17,21,58,49,694,25,36,43,53,695,25,24,50,54,696,24,37,44,54,697,13,19,54,53,698,25,29,42,53,699,17,7,53,53,700,19,22,49,53,701,19,24,54,54,702,20,26,54,53,703,24,34,45,53,704,28,39,40,53,705,26,26,44,53,706,20,24,51,54,707,15,21,53,53,708,20,32,45,53,709,16,22,54,54,710,26,34,43,53,711,17,22,55,54,712,25,35,42,53,713,16,29,53,54,714,23,31,44,51,715,15,24,57,54,716,12,6,50,53,717,10,10,58,54,718,15,8,52,53,719,18,14,51,53,720,19,26,48,52,721,15,12,53,53,17201,27,34,42,53,20101,28,32,40,53,20102,27,33,42,53,20103,28,34,42,53,20104,26,33,40,53,20105,27,34,42,53,20106,29,32,39,53,20107,25,34,43,53,20108,29,33,39,53,20109,29,34,40,53,20110,27,33,40,53,20111,27,33,40,53,20112,25,33,43,53,20113,23,38,45,52,20114,25,34,43,53,20115,29,33,40,53,20116,27,37,41,53,20117,30,35,40,53,20118,27,30,41,53,20119,27,34,39,53,20120,25,37,43,53,20121,27,35,41,53,20122,26,36,43,53,20123,28,39,41,53,20124,28,34,41,53,20125,29,34,39,53,20126,28,33,38,53,20127,28,32,39,53,35101,23,27,45,53,35102,24,24,44,53,35103,24,23,44,53,38601,17,13,51,53,38602,17,17,51,53,38603,17,16,52,53,41201,27,30,42,53,41202,26,30,42,53,41301,20,24,49,54,41302,20,24,49,54,42101,23,25,49,53,42201,25,33,44,53,42301,21,24,48,53,47901,17,26,51,56,47902,16,24,52,56,47903,14,23,53,56,47904,15,24,52,56,47905,19,24,49,56,48701,11,9,55,48,49201,19,24,44,54,49301,16,13,51,54,49302,16,13,51,54,49303,16,13,51,54,49304,16,13,51,54,49305,16,13,51,54,49306,16,13,51,54,49307,16,13,51,54,49308,16,13,51,54,49309,16,13,51,54,49310,16,13,51,54,49311,16,13,51,54,49312,16,13,51,54,49313,16,13,51,54,49314,16,13,51,54,49315,16,13,51,54,49316,16,13,51,54,49317,16,13,51,54,52101,23,24,52,53,55001,20,32,47,55,55501,22,30,48,54,58501,24,31,42,53,58502,24,31,42,53,58503,24,31,42,53,58601,12,13,49,53,58602,12,13,50,53,58603,18,12,50,53,59201,24,33,43,53,59301,19,22,50,54,64101,15,12,56,53,64201,13,15,55,53,64501,17,12,54,53,64601,15,18,59,55,64602,9,14,61,55,64801,22,14,44,53,64901,18,20,47,54,64902,18,20,47,54,64903,18,20,47,54,64904,18,20,47,54,66601,22,27,48,52,66602,22,27,48,52,66603,22,27,48,52,66604,22,27,48,52,66605,22,27,48,52,66606,22,27,48,52,66607,22,27,48,52,66608,22,27,48,52,66609,22,27,48,52,66610,22,27,48,52,66611,22,27,48,52,66612,22,27,48,52,66613,22,27,48,52,66614,22,27,48,52,66615,22,27,48,52,66616,22,27,48,52,66617,22,27,48,52,66618,22,27,48,52,66619,22,27,48,52,66801,16,19,56,53,66901,27,35,42,53,66902,27,35,42,53,66903,27,35,42,53,66904,27,35,42,53,67001,21,25,47,53,67002,21,25,47,53,67003,21,25,47,53,67004,21,25,47,53,67101,16,16,54,55,67102,16,16,54,55,67103,16,16,54,55,67104,16,16,54,55,67601,20,22,49,53,67602,20,22,49,53,67603,20,21,48,53,67604,20,24,48,53,67605,20,24,47,53,67606,20,24,50,53,67607,19,24,49,53,67608,20,23,49,53,67609,20,22,47,53,67801,20,25,48,55,68101,19,18,50,53,70031,10,13,56,55,70061,8,11,54,54,70062,10,12,54,54,70091,13,14,50,54,70151,10,11,55,54,70181,10,14,59,54,70651,9,8,57,54,70801,17,15,49,53,70941,8,16,54,54,71001,26,36,41,53,71002,26,33,43,53,71003,24,32,44,53,71101,19,24,52,54,71102,14,20,54,54,71103,13,17,56,54,71151,13,19,55,54,71271,8,17,61,54,71301,10,7,57,54,71421,11,18,58,55,71501,22,12,52,54,71502,16,11,50,53,71811,18,14,52,53,72001,8,13,59,55,72081,5,11,57,55,72121,18,16,50,54,72141,11,8,59,52,72291,15,12,49,53,72481,19,13,58,53,72541,14,12,56,51,72571,18,13,52,53,72601,14,20,53,55,72821,23,19,52,54,73021,18,21,53,54,73031,13,17,49,53,73061,14,15,56,52,73081,12,13,58,53,73101,15,14,57,54,73191,18,11,55,52,73231,13,13,54,53,73341,13,9,55,55,73541,14,13,54,53,73591,15,15,58,52,73621,19,18,49,53,73731,10,19,53,51,73761,13,21,55,54,73801,12,21,59,53,73811,11,19,61,53,73821,2,22,65,52,73831,9,17,62,54,73841,8,0,60,54,74281,16,17,55,52,74451,20,21,59,52,74481,17,20,45,56,74601,14,18,53,54,74751,21,21,52,54,75311,20,17,48,52,77191,5,5,62,55,90025,23,31,46,53,90125,24,33,45,53,90225,16,31,45,53]);
  function syncSpriteMeta() {
    globalThis.PCPMine?.spriteMeta?.().then(res => {
      if (!res?.ok) return;
      if (typeof res.rev === 'string' && /^\?[A-Za-z0-9_=&.-]+$/.test(res.rev)) spriteRev = res.rev;
      const arr = res.bounds;
      if (Array.isArray(arr)) {
        for (let i = 0; i + 4 < arr.length; i += 5) {
          spriteBounds.set(arr[i], [arr[i + 1], arr[i + 2], arr[i + 3], arr[i + 4]]);
        }
      }
    }).catch(() => {});
  }
  function spriteVars(id) {
    const b = spriteBounds.get(id) || [14, 14, 54, 52];
    const bw = Math.max(1, b[2] - b[0]), bh = Math.max(1, b[3] - b[1]);
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const k = 0.94 / Math.max(bw, bh, 18);
    const r = v => Math.round(v * 1000) / 1000;
    return '--bw:' + r(68 * k) + ';--bh:' + r(56 * k) + ';--bx:' + r(0.5 - cx * k) + ';--by:' + r(0.5 - cy * k);
  }
  function iconFor(id, shiny) {
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) return '';
    return 'background-image:url(/assets/pokemon/' + (shiny ? 'shiny/' : '') + n + '.png' + spriteRev + ');' + spriteVars(n);
  }
  function iconImg(id, cls, shiny) {
    const style = iconFor(id, shiny !== false);
    return style ? '<span aria-hidden="true" class="pcp-icon ' + cls + '" style="' + style + '"></span>' : '<span class="' + cls + ' pcp-icon-none">✦</span>';
  }
// 游戏地区色与场景索引来自随包规则。仅使用同站素材。
  const tile = globalThis.PCPTiles = (function () {
    const {colors,forms,paths,chapters} = {"colors":{"kanto":"#e3353b","johto":"#c9a227","hoenn":"#2f9e6e","sinnoh":"#6f7fd8","unova":"#4a5260","kalos":"#d8709a"},"forms":{"17201":"johto","20101":"johto","20102":"johto","20103":"johto","20104":"johto","20105":"johto","20106":"johto","20107":"johto","20108":"johto","20109":"johto","20110":"johto","20111":"johto","20112":"johto","20113":"johto","20114":"johto","20115":"johto","20116":"johto","20117":"johto","20118":"johto","20119":"johto","20120":"johto","20121":"johto","20122":"johto","20123":"johto","20124":"johto","20125":"johto","20126":"johto","20127":"johto","35101":"hoenn","35102":"hoenn","35103":"hoenn","38601":"hoenn","38602":"hoenn","38603":"hoenn","41201":"sinnoh","41202":"sinnoh","41301":"sinnoh","41302":"sinnoh","42101":"sinnoh","42201":"sinnoh","42301":"sinnoh","47901":"sinnoh","47902":"sinnoh","47903":"sinnoh","47904":"sinnoh","47905":"sinnoh","48701":"sinnoh","49201":"sinnoh","49301":"sinnoh","49302":"sinnoh","49303":"sinnoh","49304":"sinnoh","49305":"sinnoh","49306":"sinnoh","49307":"sinnoh","49308":"sinnoh","49309":"sinnoh","49310":"sinnoh","49311":"sinnoh","49312":"sinnoh","49313":"sinnoh","49314":"sinnoh","49315":"sinnoh","49316":"sinnoh","49317":"sinnoh","52101":"unova","55001":"unova","55501":"unova","58501":"unova","58502":"unova","58503":"unova","58601":"unova","58602":"unova","58603":"unova","59201":"unova","59301":"unova","64101":"unova","64201":"unova","64501":"unova","64601":"unova","64602":"unova","64801":"unova","64901":"unova","64902":"unova","64903":"unova","64904":"unova","66601":"kalos","66602":"kalos","66603":"kalos","66604":"kalos","66605":"kalos","66606":"kalos","66607":"kalos","66608":"kalos","66609":"kalos","66610":"kalos","66611":"kalos","66612":"kalos","66613":"kalos","66614":"kalos","66615":"kalos","66616":"kalos","66617":"kalos","66618":"kalos","66619":"kalos","66801":"kalos","66901":"kalos","66902":"kalos","66903":"kalos","66904":"kalos","67001":"kalos","67002":"kalos","67003":"kalos","67004":"kalos","67101":"kalos","67102":"kalos","67103":"kalos","67104":"kalos","67601":"kalos","67602":"kalos","67603":"kalos","67604":"kalos","67605":"kalos","67606":"kalos","67607":"kalos","67608":"kalos","67609":"kalos","67801":"kalos","68101":"kalos","70031":"kalos","70061":"kalos","70062":"kalos","70091":"kalos","70151":"kalos","70181":"kalos","70651":"kalos","70801":"kalos","70941":"kalos","71001":"kalos","71002":"kalos","71003":"kalos","71101":"kalos","71102":"kalos","71103":"kalos","71151":"kalos","71271":"kalos","71301":"kalos","71421":"kalos","71501":"kalos","71502":"kalos","71811":"kalos","72001":"kalos","72081":"kalos","72121":"kalos","72141":"kalos","72291":"kalos","72481":"kalos","72541":"kalos","72571":"kalos","72601":"kalos","72821":"kalos","73021":"kalos","73031":"kalos","73061":"kalos","73081":"kalos","73101":"kalos","73191":"kalos","73231":"kalos","73341":"kalos","73541":"kalos","73591":"kalos","73621":"kalos","73731":"kalos","73761":"kalos","73801":"kalos","73811":"kalos","73821":"kalos","73831":"kalos","73841":"kalos","74281":"kalos","74451":"kalos","74481":"kalos","74601":"kalos","74751":"kalos","75311":"kalos","77191":"kalos","90025":"kanto","90125":"kanto","90225":"kanto"},"paths":["assets/bg/scenes/labo-professeur-chen-710x400.webp","assets/bg/scenes/01-prairie-ouverte-710x400.webp","assets/bg/scenes/50-centre-pokemon-v2-710x400.webp","assets/bg/scenes/02-chemin-boise-lisiere-710x400.webp","assets/bg/scenes/12-foret-jade-v2-710x400.webp","assets/bg/scenes/56-musee-argenta-710x400.webp","assets/bg/scenes/26-arene-pierre-710x400.webp","assets/bg/scenes/03-sentier-rocheux-710x400.webp","assets/bg/scenes/15-grotte-sombre-710x400.webp","assets/bg/scenes/05-pont-pepite-v2-710x400.webp","assets/bg/scenes/27-arene-ondine-710x400.webp","assets/bg/scenes/04-berge-riviere-710x400.webp","assets/bg/scenes/52-oceane-interieur-710x400.webp","assets/bg/scenes/14-grotte-taupiqueur-710x400.webp","assets/bg/scenes/28-arene-major-bob-710x400.webp","assets/bg/scenes/58-manoir-celadon-710x400.webp","assets/bg/scenes/29-arene-erika-710x400.webp","assets/bg/scenes/16-tour-pokemon-710x400.webp","assets/bg/scenes/06-pontons-peche-710x400.webp","assets/bg/scenes/07-prairie-cotiere-710x400.webp","assets/bg/scenes/17-safari-prairie-710x400.webp","assets/bg/scenes/30-arene-koga-710x400.webp","assets/bg/scenes/08-piste-cyclable-710x400.webp","assets/bg/scenes/22-repaire-rocket-710x400.webp","assets/bg/scenes/54-dojo-safrania-710x400.webp","assets/bg/scenes/23-sylphe-sarl-710x400.webp","assets/bg/scenes/31-arene-morgane-710x400.webp","assets/bg/scenes/10-pleine-mer-710x400.webp","assets/bg/scenes/19-centrale-abandonnee-710x400.webp","assets/bg/scenes/20-iles-ecume-v2-710x400.webp","assets/bg/scenes/51-labo-cramois-710x400.webp","assets/bg/scenes/21-manoir-pokemon-710x400.webp","assets/bg/scenes/32-arene-auguste-710x400.webp","assets/bg/scenes/33-arene-giovanni-710x400.webp","assets/bg/scenes/11-approche-ligue-710x400.webp","assets/bg/scenes/24-route-victoire-710x400.webp","assets/bg/scenes/34-ligue-olga-710x400.webp","assets/bg/scenes/35-ligue-aldo-v2-710x400.webp","assets/bg/scenes/36-ligue-agatha-710x400.webp","assets/bg/scenes/37-ligue-peter-710x400.webp","assets/bg/scenes/38-maitre-blue-710x400.webp","assets/bg/scenes/johto-labo-orme-710x400.webp","assets/bg/scenes/johto-prairies-710x400.webp","assets/bg/scenes/johto-tour-chetiflor-710x400.webp","assets/bg/scenes/johto-arene-mauville-710x400.webp","assets/bg/scenes/johto-ruines-alpha-710x400.webp","assets/bg/scenes/johto-caves-jumelles-v8-710x400.webp","assets/bg/scenes/johto-puits-ramoloss-710x400.webp","assets/bg/scenes/johto-arene-ecorcia-710x400.webp","assets/bg/scenes/johto-bois-chenes-v2-710x400.webp","assets/bg/scenes/parc-pension-710x400.webp","assets/bg/scenes/57-maison-leo-710x400.webp","assets/bg/scenes/johto-doublonville-710x400.webp","assets/bg/scenes/johto-arene-doublonville-710x400.webp","assets/bg/scenes/johto-parc-naturel-710x400.webp","assets/bg/scenes/johto-tour-cendree-710x400.webp","assets/bg/scenes/johto-theatre-rosalia-710x400.webp","assets/bg/scenes/johto-arene-rosalia-710x400.webp","assets/bg/scenes/johto-cote-710x400.webp","assets/bg/scenes/johto-maison-irisia-710x400.webp","assets/bg/scenes/johto-arene-irisia-710x400.webp","assets/bg/scenes/johto-iles-tourbillon-710x400.webp","assets/bg/scenes/johto-phare-oliville-710x400.webp","assets/bg/scenes/johto-arene-oliville-710x400.webp","assets/bg/scenes/johto-sentier-montagne-710x400.webp","assets/bg/scenes/johto-mont-creuset-710x400.webp","assets/bg/scenes/johto-lac-colere-v2-710x400.webp","assets/bg/scenes/johto-repaire-rocket-710x400.webp","assets/bg/scenes/johto-arene-acajou-710x400.webp","assets/bg/scenes/johto-sous-sol-doublonville-710x400.webp","assets/bg/scenes/johto-tour-radio-v2-710x400.webp","assets/bg/scenes/johto-route-glace-v2-710x400.webp","assets/bg/scenes/johto-antre-dragon-v2-710x400.webp","assets/bg/scenes/johto-arene-ebenelle-710x400.webp","assets/bg/scenes/johto-ligue-clement-710x400.webp","assets/bg/scenes/johto-ligue-koga-710x400.webp","assets/bg/scenes/johto-ligue-aldo-710x400.webp","assets/bg/scenes/johto-ligue-marion-v2-710x400.webp","assets/bg/scenes/johto-maitre-peter-710x400.webp","assets/bg/scenes/johto-mont-argente-v2-710x400.webp","assets/bg/scenes/johto-sommet-mont-argente-710x400.webp","assets/bg/scenes/hoenn-laboratoire-seko-710x400.webp","assets/bg/scenes/hoenn-prairie-tropicale-710x400.webp","assets/bg/scenes/hoenn-lisiere-humide-710x400.webp","assets/bg/scenes/hoenn-cote-rocheuse-710x400.webp","assets/bg/scenes/hoenn-bois-clementi-710x400.webp","assets/bg/scenes/hoenn-arene-merouville-710x400.webp","assets/bg/scenes/hoenn-route-116-710x400.webp","assets/bg/scenes/hoenn-tunnel-merazon-710x400.webp","assets/bg/scenes/hoenn-archipel-routes-105-108-710x400.webp","assets/bg/scenes/hoenn-grotte-granite-710x400.webp","assets/bg/scenes/hoenn-arene-myokara-710x400.webp","assets/bg/scenes/hoenn-epave-710x400.webp","assets/bg/scenes/hoenn-plage-tropicale-710x400.webp","assets/bg/scenes/hoenn-musee-oceanographique-710x400.webp","assets/bg/scenes/hoenn-piste-cyclable-maritime-710x400.webp","assets/bg/scenes/hoenn-arene-lavandia-710x400.webp","assets/bg/scenes/hoenn-vergazon-710x400.webp","assets/bg/scenes/hoenn-contreforts-volcaniques-710x400.webp","assets/bg/scenes/hoenn-chemin-ardent-710x400.webp","assets/bg/scenes/hoenn-route-cendres-710x400.webp","assets/bg/scenes/hoenn-sentier-sinuroc-710x400.webp","assets/bg/scenes/hoenn-arene-vermilava-710x400.webp","assets/bg/scenes/hoenn-vallee-route-114-710x400.webp","assets/bg/scenes/hoenn-site-meteore-710x400.webp","assets/bg/scenes/hoenn-sommet-mont-chimnee-710x400.webp","assets/bg/scenes/hoenn-desert-route-111-710x400.webp","assets/bg/scenes/hoenn-tour-mirage-710x400.webp","assets/bg/scenes/hoenn-new-lavandia-710x400.webp","assets/bg/scenes/hoenn-devon-sarl-710x400.webp","assets/bg/scenes/hoenn-arene-clementi-ville-710x400.webp","assets/bg/scenes/hoenn-route-118-710x400.webp","assets/bg/scenes/hoenn-route-123-710x400.webp","assets/bg/scenes/hoenn-jungle-route-119-710x400.webp","assets/bg/scenes/hoenn-institut-meteo-710x400.webp","assets/bg/scenes/hoenn-foret-lacs-route-120-710x400.webp","assets/bg/scenes/hoenn-arene-cimetronelle-710x400.webp","assets/bg/scenes/hoenn-vergers-est-hoenn-710x400.webp","assets/bg/scenes/hoenn-parc-safari-hoenn-710x400.webp","assets/bg/scenes/hoenn-pleine-mer-710x400.webp","assets/bg/scenes/hoenn-mont-memoria-interieur-710x400.webp","assets/bg/scenes/hoenn-sommet-mont-memoria-710x400.webp","assets/bg/scenes/hoenn-planque-aqua-710x400.webp","assets/bg/scenes/hoenn-algatia-710x400.webp","assets/bg/scenes/hoenn-cote-route-125-710x400.webp","assets/bg/scenes/hoenn-grotte-trefonds-marees-710x400.webp","assets/bg/scenes/hoenn-grotte-trefonds-glace-710x400.webp","assets/bg/scenes/hoenn-centre-spatial-710x400.webp","assets/bg/scenes/hoenn-arene-algatia-710x400.webp","assets/bg/scenes/hoenn-planque-magma-710x400.webp","assets/bg/scenes/hoenn-archipel-recifs-710x400.webp","assets/bg/scenes/hoenn-fonds-sous-marins-710x400.webp","assets/bg/scenes/hoenn-caverne-fondmer-710x400.webp","assets/bg/scenes/hoenn-chambre-ancienne-sous-marine-710x400.webp","assets/bg/scenes/hoenn-grotte-origine-710x400.webp","assets/bg/scenes/hoenn-courants-marins-710x400.webp","assets/bg/scenes/hoenn-haute-mer-routes-129-131-710x400.webp","assets/bg/scenes/hoenn-arene-atalanopolis-710x400.webp","assets/bg/scenes/hoenn-eternara-710x400.webp","assets/bg/scenes/hoenn-route-victoire-hoenn-710x400.webp","assets/bg/scenes/hoenn-conseil4-damien-710x400.webp","assets/bg/scenes/hoenn-conseil4-spectra-710x400.webp","assets/bg/scenes/hoenn-conseil4-glacia-710x400.webp","assets/bg/scenes/hoenn-conseil4-aragon-710x400.webp","assets/bg/scenes/hoenn-maitre-pierre-rochard-710x400.webp","assets/bg/scenes/sinnoh-rive-lac-verite-710x400.webp","assets/bg/scenes/sinnoh-route-201-710x400.webp","assets/bg/scenes/sinnoh-lac-verite-710x400.webp","assets/bg/scenes/sinnoh-route-202-710x400.webp","assets/bg/scenes/sinnoh-route-203-710x400.webp","assets/bg/scenes/sinnoh-entree-charbourg-710x400.webp","assets/bg/scenes/sinnoh-mine-charbourg-710x400.webp","assets/bg/scenes/sinnoh-musee-minier-charbourg-710x400.webp","assets/bg/scenes/sinnoh-arene-charbourg-710x400.webp","assets/bg/scenes/sinnoh-route-204-710x400.webp","assets/bg/scenes/sinnoh-pre-floraville-710x400.webp","assets/bg/scenes/sinnoh-route-205-710x400.webp","assets/bg/scenes/sinnoh-eoliennes-710x400.webp","assets/bg/scenes/sinnoh-foret-vestigion-710x400.webp","assets/bg/scenes/sinnoh-vieux-chateau-710x400.webp","assets/bg/scenes/sinnoh-batiment-galaxie-vestigion-710x400.webp","assets/bg/scenes/sinnoh-vestigion-710x400.webp","assets/bg/scenes/sinnoh-arene-vestigion-710x400.webp","assets/bg/scenes/sinnoh-route-206-710x400.webp","assets/bg/scenes/sinnoh-grotte-reveche-710x400.webp","assets/bg/scenes/sinnoh-route-207-710x400.webp","assets/bg/scenes/sinnoh-mont-couronne-interieur-710x400.webp","assets/bg/scenes/sinnoh-route-208-710x400.webp","assets/bg/scenes/sinnoh-unionpolis-710x400.webp","assets/bg/scenes/sinnoh-square-paisible-710x400.webp","assets/bg/scenes/sinnoh-arene-unionpolis-710x400.webp","assets/bg/scenes/sinnoh-route-209-710x400.webp","assets/bg/scenes/sinnoh-tour-perdue-710x400.webp","assets/bg/scenes/sinnoh-tour-sacree-710x400.webp","assets/bg/scenes/sinnoh-ruines-bonville-710x400.webp","assets/bg/scenes/sinnoh-route-210-sud-710x400.webp","assets/bg/scenes/sinnoh-route-215-710x400.webp","assets/bg/scenes/sinnoh-voilaroc-710x400.webp","assets/bg/scenes/sinnoh-arene-voilaroc-710x400.webp","assets/bg/scenes/sinnoh-hangar-galaxie-710x400.webp","assets/bg/scenes/sinnoh-route-214-710x400.webp","assets/bg/scenes/sinnoh-tunnel-ruinemaniac-710x400.webp","assets/bg/scenes/sinnoh-rive-lac-courage-710x400.webp","assets/bg/scenes/sinnoh-route-213-710x400.webp","assets/bg/scenes/sinnoh-grand-marais-710x400.webp","assets/bg/scenes/sinnoh-route-212-710x400.webp","assets/bg/scenes/sinnoh-jardin-trophee-710x400.webp","assets/bg/scenes/sinnoh-route-212-nord-710x400.webp","assets/bg/scenes/sinnoh-arene-verchamps-710x400.webp","assets/bg/scenes/sinnoh-route-210-710x400.webp","assets/bg/scenes/sinnoh-route-211-710x400.webp","assets/bg/scenes/sinnoh-route-218-710x400.webp","assets/bg/scenes/sinnoh-joliberges-710x400.webp","assets/bg/scenes/sinnoh-arene-joliberges-710x400.webp","assets/bg/scenes/sinnoh-ile-fer-exterieur-710x400.webp","assets/bg/scenes/sinnoh-ile-fer-710x400.webp","assets/bg/scenes/sinnoh-lac-courage-asseche-710x400.webp","assets/bg/scenes/sinnoh-route-216-710x400.webp","assets/bg/scenes/sinnoh-route-217-710x400.webp","assets/bg/scenes/sinnoh-rive-lac-savoir-710x400.webp","assets/bg/scenes/sinnoh-lac-savoir-710x400.webp","assets/bg/scenes/sinnoh-arene-frimapic-710x400.webp","assets/bg/scenes/sinnoh-qg-galaxie-voilaroc-710x400.webp","assets/bg/scenes/sinnoh-mont-couronne-neige-710x400.webp","assets/bg/scenes/sinnoh-colonnes-lances-710x400.webp","assets/bg/scenes/sinnoh-source-adieu-710x400.webp","assets/bg/scenes/sinnoh-monde-distorsion-710x400.webp","assets/bg/scenes/sinnoh-route-219-710x400.webp","assets/bg/scenes/sinnoh-chenal-220-710x400.webp","assets/bg/scenes/sinnoh-route-221-710x400.webp","assets/bg/scenes/sinnoh-route-222-710x400.webp","assets/bg/scenes/sinnoh-arene-rivamar-710x400.webp","assets/bg/scenes/sinnoh-chenal-223-710x400.webp","assets/bg/scenes/sinnoh-route-victoire-710x400.webp","assets/bg/scenes/sinnoh-conseil-aaron-710x400.webp","assets/bg/scenes/sinnoh-conseil-terry-710x400.webp","assets/bg/scenes/sinnoh-conseil-adrien-710x400.webp","assets/bg/scenes/sinnoh-conseil-lucio-710x400.webp","assets/bg/scenes/sinnoh-salle-cynthia-710x400.webp","assets/bg/scenes/sinnoh-route-225-710x400.webp","assets/bg/scenes/sinnoh-chenal-226-710x400.webp","assets/bg/scenes/sinnoh-route-227-710x400.webp","assets/bg/scenes/sinnoh-route-228-710x400.webp","assets/bg/scenes/sinnoh-mont-abrupt-710x400.webp","assets/bg/scenes/unys-renouet-710x400.webp","assets/bg/scenes/unys-arabelle-710x400.webp","assets/bg/scenes/unys-ogoesse-710x400.webp","assets/bg/scenes/unys-vestiges-reve-710x400.webp","assets/bg/scenes/unys-arene-ogoesse-710x400.webp","assets/bg/scenes/unys-veine-souterraine-710x400.webp","assets/bg/scenes/unys-maillard-710x400.webp","assets/bg/scenes/unys-arene-maillard-710x400.webp","assets/bg/scenes/unys-foret-empoigne-710x400.webp","assets/bg/scenes/unys-pont-sagiciel-710x400.webp","assets/bg/scenes/unys-arene-volucite-710x400.webp","assets/bg/scenes/unys-desert-delassant-710x400.webp","assets/bg/scenes/unys-chateau-enfoui-710x400.webp","assets/bg/scenes/unys-meanville-710x400.webp","assets/bg/scenes/unys-arene-meanville-710x400.webp","assets/bg/scenes/unys-pont-yoneuve-710x400.webp","assets/bg/scenes/unys-hangar-frigorifique-710x400.webp","assets/bg/scenes/unys-arene-port-yoneuve-710x400.webp","assets/bg/scenes/unys-grotte-electrolithe-710x400.webp","assets/bg/scenes/unys-grotte-parsemille-710x400.webp","assets/bg/scenes/unys-arene-parsemille-710x400.webp","assets/bg/scenes/unys-tour-cieux-710x400.webp","assets/bg/scenes/unys-mont-fore-710x400.webp","assets/bg/scenes/unys-arene-flocombe-710x400.webp","assets/bg/scenes/unys-tourbiere-flocombe-710x400.webp","assets/bg/scenes/unys-tour-dragospire-710x400.webp","assets/bg/scenes/unys-arene-janusia-710x400.webp","assets/bg/scenes/unys-route-victoire-710x400.webp","assets/bg/scenes/unys-salle-anis-710x400.webp","assets/bg/scenes/unys-salle-pieris-710x400.webp","assets/bg/scenes/unys-salle-percila-710x400.webp","assets/bg/scenes/unys-salle-kunz-710x400.webp","assets/bg/scenes/unys-palais-n-710x400.webp","assets/bg/scenes/unys-pont-hameau-710x400.webp","assets/bg/scenes/unys-baie-vaguelone-710x400.webp","assets/bg/scenes/unys-foret-blanche-710x400.webp","assets/bg/scenes/unys-ville-noire-710x400.webp","assets/bg/scenes/unys-bois-illusions-710x400.webp","assets/bg/scenes/unys-grotte-cyclopeenne-710x400.webp","assets/bg/scenes/kalos-bourg-croquis-710x400.webp","assets/bg/scenes/kalos-quarellis-710x400.webp","assets/bg/scenes/kalos-foret-neuvartault-710x400.webp","assets/bg/scenes/kalos-arene-neuvartault-710x400.webp","assets/bg/scenes/kalos-illumis-710x400.webp","assets/bg/scenes/kalos-labo-platane-710x400.webp","assets/bg/scenes/kalos-fort-vanitas-710x400.webp","assets/bg/scenes/kalos-palais-chaydeuvre-710x400.webp","assets/bg/scenes/kalos-cave-connecterre-710x400.webp","assets/bg/scenes/kalos-roche-sur-gliffe-710x400.webp","assets/bg/scenes/kalos-grotte-etincelante-710x400.webp","assets/bg/scenes/kalos-relifac-710x400.webp","assets/bg/scenes/kalos-arene-relifac-710x400.webp","assets/bg/scenes/kalos-cromlach-710x400.webp","assets/bg/scenes/kalos-grotte-miroitante-710x400.webp","assets/bg/scenes/kalos-arene-yantreizh-710x400.webp","assets/bg/scenes/kalos-tour-maitrise-710x400.webp","assets/bg/scenes/kalos-baie-azur-710x400.webp","assets/bg/scenes/kalos-arene-port-temperes-710x400.webp","assets/bg/scenes/kalos-centrale-710x400.webp","assets/bg/scenes/kalos-arene-illumis-710x400.webp","assets/bg/scenes/kalos-usine-poke-balls-710x400.webp","assets/bg/scenes/kalos-arene-romant-710x400.webp","assets/bg/scenes/kalos-hotel-desolation-710x400.webp","assets/bg/scenes/kalos-la-frescale-710x400.webp","assets/bg/scenes/kalos-caverne-gelee-710x400.webp","assets/bg/scenes/volcanion-route-mammochon-710x400.webp","assets/bg/scenes/kalos-arene-flusselles-710x400.webp","assets/bg/scenes/kalos-repaire-flare-710x400.webp","assets/bg/scenes/kalos-mozheim-710x400.webp","assets/bg/scenes/kalos-arene-auffrac-710x400.webp","assets/bg/scenes/kalos-bois-dedale-710x400.webp","assets/bg/scenes/kalos-village-pokemon-710x400.webp","assets/bg/scenes/kalos-route-victoire-710x400.webp","assets/bg/scenes/kalos-ligue-malva-710x400.webp","assets/bg/scenes/kalos-ligue-narcisse-710x400.webp","assets/bg/scenes/kalos-ligue-thymeo-710x400.webp","assets/bg/scenes/kalos-ligue-dracena-710x400.webp","assets/bg/scenes/kalos-ligue-diantha-710x400.webp","assets/bg/scenes/kalos-batisques-710x400.webp","assets/bg/scenes/kalos-safari-amis-710x400.webp","assets/bg/scenes/kalos-grotte-coda-710x400.webp"],"chapters":[[1,{"Labo du Prof. Chen":0,"Route 1":1,"Jadielle":2,"Route 2":3,"Forêt de Jade":4,"Argenta":2,"Musée d'Argenta":5,"Arène d'Argenta":6}],[7,{"Route 3":7,"Centre Pokémon (Route 4)":2,"Mont Sélénite":8,"Route 4":7,"Azuria":2,"Pont Pépite":9,"Arène d'Azuria":10}],[1,{"Route 5":1,"Route 6":11,"Carmin sur Mer":2,"Océane":12,"Route 11":1,"Grotte Taupiqueur":13,"Arène de Carmin":14}],[7,{"Route 9":7,"Route 10":7,"Grotte":8,"Lavanville":2,"Route 8":1,"Route 7":1,"Céladopole":2,"Manoir Céladon":15,"Arène de Céladopole":16}],[17,{"Tour Pokémon":17,"Lavanville":2,"Route 12":18,"Route 12-13":18,"Route 14-15":19,"Parmanie":2,"Parc Safari":20,"Arène de Parmanie":21}],[22,{"Piste Cyclable":22,"Céladopole":2,"Repaire Rocket":23,"Routes 7-8":1,"Safrania":2,"Dojo de Safrania":24,"Sylphe SARL":25,"Sylphe SARL 7e":25,"Arène de Safrania":26}],[27,{"Routes 19-20":27,"Centrale":2,"Îles Écume":29,"Cramois'Île":2,"Labo de Cramois'Île":30,"Manoir Pokémon":31,"Arène de Cramois'Île":32}],[27,{"Route 21":27,"Bourg Palette":2,"Route 1":1,"Forêt de Jade":4,"Jadielle":2,"Route 22":11,"Arène de Jadielle":33}],[34,{"Route 23":34,"Route Victoire":35}],[2,{"Plateau Indigo":2,"Salle 4":36}],[2,{"Plateau Indigo":2,"Salle 4":37}],[2,{"Plateau Indigo":2,"Salle 4":38}],[2,{"Plateau Indigo":2,"Salle 4":39}],[2,{"Plateau Indigo":2,"Salle 4":40}],[42,{"Labo du Prof. Orme":41,"Bourg Geon":2,"Route 29":42,"Ville Griotte":2,"Routes 30-31":42,"Mauville":2,"Assistant du Prof. Orme":41,"Tour Chétiflor":43,"Arène de Mauville":44}],[42,{"Route 32":42,"Ruines d'Alpha":45,"Caves Jumelles":46,"Route 33":42,"Écorcia":2,"Puits Ramoloss":47,"Arène d'Écorcia":48}],[49,{"Bois aux Chênes":49,"Route 34":42,"Pension de la Route 34":50,"Doublonville":2,"Maison de Léo":51,"Route 35":42,"Arène de Doublonville":53}],[54,{"Parc Naturel":54,"Route 36":42,"Route 37":42,"Rosalia":2,"Tour Cendrée":55,"Théâtre de Rosalia":56,"Arène de Rosalia":57}],[42,{"Route 38":42,"Route 39":42,"Oliville":2,"Routes 40-41":58,"Irisia":2,"Maison d'Irisia":59,"Arène d'Irisia":60}],[61,{"Îles Tourbillon":61,"Oliville":2,"Route 39":42,"Phare d'Oliville":62,"Arène d'Oliville":63}],[64,{"Route 42":64,"Mont Creuset":65,"Acajou":2,"Route 43":42,"Lac Colère":66}],[42,{"Route 43":42,"Acajou":2,"Repaire Rocket":67,"Repaire Rocket B2":67,"Arène d'Acajou":68}],[2,{"Doublonville":2,"Sous-sol":69,"Tour Radio":70,"Tour Radio 5F":70}],[64,{"Route 44":64,"Route de Glace":71,"Ébènelle":2,"Routes 45-46":64,"Antre du Dragon":72,"Arène d'Ébènelle":73}],[64,{"Route 26":64,"Route 27":64,"Route Victoire":35}],[2,{"Plateau Indigo":2,"Salle":74,"Salle 4":74}],[2,{"Plateau Indigo":2,"Salle":75,"Salle 4":75}],[2,{"Plateau Indigo":2,"Salle":76,"Salle 4":76}],[2,{"Plateau Indigo":2,"Salle":77,"Salle 4":77}],[2,{"Plateau Indigo":2,"Salle":78,"Salle 4":78}],[11,{"Labo du Prof. Chen":0,"Route 22":11,"Route 28":64,"Mont Argenté":79,"Sommet":80,"Sommet du Mont Argenté":80}],[82,{"Labo du Prof. Seko":81,"Bourg-en-Vol":2,"Route 101":82,"Rosyères":2,"Routes 102-103":83,"Clémenti-Ville":2,"Route 104":84,"Bois Clémenti":85,"Mérouville":2,"Arène de Mérouville":86}],[87,{"Route 116":87,"Tunnel Mérazon":88,"Routes 105-106":89,"Myokara":2,"Grotte Granite":90,"Arène de Myokara":91}],[89,{"Routes 107-108":89,"Épave":92,"Route 109":93,"Poivressel":2,"Musée Océanographique":94,"Route 110":95,"Lavandia":2,"Arène de Lavandia":96}],[97,{"Route 117":97,"Vergazon":2,"Route 112":98,"Chemin Ardent":99,"Route 113":100,"Autéquia":2,"Sentier Sinuroc":101,"Vermilava":2,"Arène de Vermilava":102}],[103,{"Route 114":103,"Chutes Météore":104,"Autéquia":2,"Mont Chimnée":105}],[106,{"Désert de la Route 111":106,"Tour Mirage":107,"Lavandia":2,"New Lavandia":108,"Tunnel Mérazon":88,"Mérouville":2,"Devon SARL":109,"Route 104":84,"Clémenti-Ville":2,"Arène de Clémenti-Ville":110}],[111,{"Route 118":111,"Route 123":112,"Route 119":113,"Institut Météo":114,"Route 120":115,"Cimetronelle":2,"Arène de Cimetronelle":116}],[117,{"Route 121":117,"Parc Safari":118,"Nénucrique":2,"Route 122":119,"Mont Mémoria":120,"Sommet du Mont Mémoria":121,"Planque Aqua":122}],[119,{"Route 124":119,"Algatia":2,"Maison de Pierre Rochard":123,"Route 125":124,"Grotte Tréfonds":125,"Salle de glace":126,"Centre Spatial":127,"Arène d'Algatia":128}],[129,{"Planque Magma":129,"Route 128":130,"Fonds marins":131,"Caverne Fondmer":133,"Algatia":2}],[119,{"Route 126":119,"Grotte Origine":134,"Route 127":135,"Routes 129-131":136,"Pacifiville":2,"Routes 132-134":135,"Atalanopolis":2,"Arène d'Atalanopolis":137}],[2,{"Éternara":2,"Route Victoire":139}],[2,{"Ligue Pokémon":2,"Salle":140,"Salle 4":140}],[2,{"Ligue Pokémon":2,"Salle":141,"Salle 4":141}],[2,{"Ligue Pokémon":2,"Salle":142,"Salle 4":142}],[2,{"Ligue Pokémon":2,"Salle":143,"Salle 4":143}],[2,{"Ligue Pokémon":2,"Salle":144,"Salle 4":144}],[146,{"Lac Vérité":147,"Bonaugure":2,"Route 201":146,"Littorella":2,"Route 202":148,"Féli-Cité":2,"Route 203":149,"Entrée de Charbourg":150,"Charbourg":2,"Mine de Charbourg":151,"Musée Minier de Charbourg":152,"Arène de Charbourg":153}],[154,{"Route 204":154,"Floraville":2,"Pré de Floraville":155,"Route 205 (sud)":156,"Les Éoliennes":157,"Forêt Vestigion":158,"Vieux Château":159,"Télé du Vieux Château":159,"Route 205 (est)":156,"Vestigion":161,"Bâtiment Galaxie de Vestigion":160,"Arène de Vestigion":162}],[163,{"Route 206":163,"Grotte Revêche":164,"Route 207":165,"Mont Couronné":166,"Route 208":167,"Unionpolis":168,"Square Paisible":169,"Arène d'Unionpolis":170}],[171,{"Route 209":171,"Tour Perdue":172,"Tour Sacrée":173,"Bonville":2,"Ruines de Bonville":174,"Route 210 (sud)":175,"Route 215":176,"Voilaroc":177,"Arène de Voilaroc":178}],[180,{"Hangar Galaxie":179,"Route 214":180,"Tunnel du Ruinemaniac":181,"Hôtel Grand Lac":2,"Rive du Lac Courage":182,"Route 213":183,"Verchamps":2,"Grand Marais":184,"Route 212 (sud)":185,"Jardin Trophée":186,"Route 212 (nord)":187,"Arène de Verchamps":188}],[189,{"Route 210 (nord)":189,"Célestia":2,"Route 211":190,"Mont Couronné (Route 211)":166,"Route 218":191,"Joliberges":192,"Arène de Joliberges":193}],[194,{"Joliberges":2,"Rivage de l'Île de Fer":194,"Île de Fer":195,"Hôtel Grand Lac":2,"Lac Courage asséché":196,"Lac Vérité":147,"Bonaugure":2}],[166,{"Mont Couronné (Route 216)":166,"Route 216":197,"Route 217":198,"Frimapic":2,"Rive du Lac Savoir":199,"Lac Savoir":200,"Arène de Frimapic":201}],[2,{"Voilaroc":2,"QG Galaxie":202}],[166,{"Mont Couronné":166,"Mont Couronné enneigé":203,"Célestia":2,"Colonnes Lances":204,"Source Adieu":205,"Monde Distorsion":206}],[207,{"Littorella":2,"Route 219":207,"Chenal 220":208,"Route 221":209,"Hôtel Grand Lac":2,"Route 222":210,"Rivamar":2,"Arène de Rivamar":211}],[212,{"Chenal 223":212,"Ligue Pokémon":2,"Route Victoire":213}],[2,{"Ligue Pokémon":2,"Salle":214,"Salle 4":214}],[2,{"Ligue Pokémon":2,"Salle":215,"Salle 4":215}],[2,{"Ligue Pokémon":2,"Salle":216,"Salle 4":216}],[2,{"Ligue Pokémon":2,"Salle":217,"Salle 4":217}],[2,{"Ligue Pokémon":2,"Salle":218,"Salle 4":218}],[219,{"Aire de Combat":2,"Route 225":219,"Chenal 226":220,"Route 227":221,"Aire de Survie":2,"Route 228":222,"Mont Abrupt":223}],[42,{"Renouet":224,"Route 1":42,"Arabelle":225,"Route 2":1,"Ogoesse":226,"Vestiges du Rêve":227,"Arène d'Ogoesse":228}],[2,{"Route 3":2,"Veine Souterraine":229,"Route 3 (est)":156,"Maillard":230,"Arène de Maillard":231}],[2,{"Forêt d'Empoigne":2,"Forêt d'Empoigne (est)":232,"Pont Sagiciel":233,"Volucité":2,"Arène de Volucité":234}],[222,{"Route 4":222,"Désert Délassant":2,"Château Enfoui":236}],[222,{"Route 4 (nord)":222,"Méanville":2,"Route 16":87,"Route 5":3,"Arène de Méanville":238}],[239,{"Pont Yoneuve":239,"Port Yoneuve":2,"Hangar Frigorifique":240,"Arène de Port Yoneuve":241}],[2,{"Route 6":2,"Route 6 (nord)":103,"Grotte Électrolithe":242,"Grotte Parsemille":243,"Parsemille":2,"Arène de Parsemille":244}],[2,{"Route 7":2,"Tour des Cieux":245,"Route 7 (nord)":64,"Mont Foré":246,"Flocombe":2,"Arène de Flocombe":247}],[248,{"Tourbière Flocombe":248,"Route 8":83,"Flocombe":2,"Tour Dragospire":249}],[2,{"Route 9":2,"Route 9 (est)":148,"Janusia":2,"Arène de Janusia":250}],[165,{"Route 10":165,"Route Victoire":251}],[2,{"Ligue Pokémon":2,"Salle":252,"Salle 4":252}],[2,{"Ligue Pokémon":2,"Salle":253,"Salle 4":253}],[2,{"Ligue Pokémon":2,"Salle":254,"Salle 4":254}],[2,{"Ligue Pokémon":2,"Salle":255,"Salle 4":255}],[256,{"Palais de N":256}],[256,{"Palais de N":256}],[167,{"Janusia":2,"Route 11":167,"Pont du Hameau":2,"Route 12":146,"Route 13":84,"Vaguelone":2,"Baie Vaguelone":258,"Route 14":189,"Entrelasque":2,"Route 15":7,"Forêt Blanche":259,"Ville Noire":260,"Route 16":87,"Bois des Illusions":261,"Grotte Cyclopéenne":262}],[3,{"Bourg Croquis":263,"Quarellis":264,"Route 2":3,"Forêt de Neuvartault":265,"Route 3":7,"Route 22":11,"Neuvartault":2,"Arène de Neuvartault":266}],[7,{"Route 4":7,"Illumis":267,"Labo Platane":268,"Illumis (Avenue)":267,"Illumis (Tour Prismatique)":267}],[1,{"Route 5":1,"Fort-Vanitas":269,"Route 6":11,"Palais Chaydeuvre":2,"Route 7":1,"Cave Connecterre":271}],[1,{"Route 8":1,"Roche-sur-Gliffe":272,"Route 9":7,"Grotte Étincelante":273,"Relifac-le-Haut":274,"Arène de Relifac-le-Haut":275}],[276,{"Route 10":276,"Cromlac’h":2,"Route 11":1,"Grotte Miroitante":277,"Yantreizh":2,"Arène de Yantreizh":278}],[18,{"Tour Maîtrise":279,"Yantreizh":2,"Route 12":18,"Baie Azur":280,"Port Tempères":2,"Arène de Port Tempères":281}],[106,{"Route 13":106,"Illumis":267,"Route 13 (nord)":106,"Centrale de Kalos":2,"Illumis (Tour Prismatique)":267,"Arène d'Illumis":283}],[184,{"Route 14":184,"Romant-sous-Bois":2,"Usine de Poké Balls":284,"Arène de Romant-sous-Bois":285}],[19,{"Route 15":19,"Route 16":22,"Hôtel Désolation":286,"La Frescale":287,"Caverne Gelée":288,"Route 17":289,"Flusselles":2,"Arène de Flusselles":290}],[267,{"Illumis":267,"Labos Lysandre":267,"Cromlac’h":2,"Repaire Team Flare":291,"Repaire Team Flare (fond)":291}],[190,{"Route 18":190,"Mozheim":292,"Route 19":189,"Route 19 (ouest)":189,"Auffrac-les-Congères":2,"Arène d'Auffrac-les-Congères":293}],[294,{"Route 20":294,"Village Pokémon":2,"Route 21":42,"Route Victoire":296,"Route Victoire (sommet)":296}],[2,{"Ligue Pokémon":2,"Salle":297,"Salle 4":297}],[2,{"Ligue Pokémon":2,"Salle":298,"Salle 4":298}],[2,{"Ligue Pokémon":2,"Salle":299,"Salle 4":299}],[2,{"Ligue Pokémon":2,"Salle":300,"Salle 4":300}],[2,{"Ligue Pokémon":2,"Salle":301,"Salle du Maître":301}],[303,{"Batisques":2,"Maison de Combat":302,"Safari des Amis":303,"Grotte Coda":304,"Grotte Coda (fond)":304}]]};
    const region = id => forms[id] || (id<=151?'kanto':id<=251?'johto':id<=386?'hoenn':id<=493?'sinnoh':id<=649?'unova':id<=721?'kalos':'');
    const color = (id,reg) => colors[reg || region(id)] || '#57cdca';
    const style = (id,reg) => ' style="--region:'+color(id,reg)+'"';
    function top(id,reg=region(id),num=id) {
      return '<span class="mc-top"><span>#'+esc(num)+'</span><span>'+esc(REGION[reg]||reg)+'</span></span>';
    }
    function scene(ch,place,cls='') {
      const entry = chapters[ch], url = entry && paths[entry[1][place] ?? entry[0]];
      const classes=[cls,url?'mc-scene':''].filter(Boolean).join(' ');
      return (classes?' class="'+classes+'"':'')+(url?' style="--scene:url(/'+esc(url)+')"':'');
    }
    const uiItems = new Set(['berry-oran','berry-pecha','berry-sitrus','berry-leppa']);
    function item(key,label) {
      const dir = uiItems.has(key) ? 'ui' : 'items';
      return '<span class="mc-item"><img loading="lazy" alt="" src="/assets/'+dir+'/'+encodeURIComponent(key)+'.png">'+esc(label)+'</span>';
    }
    function gems(m) {
      return (m.gems||[]).map(type=>'<img width="22" height="22" style="vertical-align:middle" alt="" src="'+esc(chrome.runtime.getURL('icons/gem-'+type+'.png'))+'">').join('');
    }
    return {region,color,style,top,scene,item,gems,mon:(id,shiny=false,cls='mc-inline')=>iconImg(id,cls,shiny)};
  })();
  const dexStats = {hp:'体力',atk:'攻击',def:'防御',spa:'特攻',spd:'特防',spe:'速度'};
  const dexSorts = {auto:'异色未解锁优先',id:'图鉴编号',total:'种族值总和',...dexStats};
  let dexOrder='auto', dexDesc=true, dexAbsent=false, nextAbsent=false;
  function filterBtn(id,label,on,title='') {
    return '<button type="button" class="mc-toggle" id="pcp-'+id+'" aria-pressed="'+!!on+'" title="'+esc(title||label)+'">'+label+'</button>';
  }
  function flip(btn) {
    const on=btn.getAttribute('aria-pressed')!=='true';
    btn.setAttribute('aria-pressed',String(on));
    return on;
  }
  function dexValue(r,key) {
    if(key==='total')return Object.keys(dexStats).reduce((n,k)=>n+(r.stats?.[k]||0),0);
    return (key==='id'?r.num:r.stats?.[key])||0;
  }
  function dexFlag(label,lit,held,extra='') {
    const flag=label==='普通'?'mc-ball':'mc-spark';
    const text=label+(lit?'已解锁':'未解锁')+extra+(held?' · 持有':' · 未持有');
    return '<span role="img" title="'+esc(text)+'" aria-label="'+esc(text)+'" class="mc-badge '+flag+(lit?' lit':'')+(held?' held':'')+'">'+(flag==='mc-spark'?'<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M10 0Q12 8 20 10Q12 12 10 20Q8 12 0 10Q8 8 10 0Z"/></svg>':'')+'</span>';
  }
  // Render only what is near the scroll viewport. The button also works on
  // browsers without IntersectionObserver. Replacing results removes stale observers.
  const collectionObservers=new WeakMap();
  function collection(wrap,rows,card,extra='') {
    collectionObservers.get(wrap)?.disconnect();
    if(!rows.length){wrap.innerHTML='<div class="pcp-empty">没有匹配的宝可梦</div>';return}
    const grid=document.createElement('div'),next=document.createElement('button');
    grid.className='mc-grid '+extra;
    next.type='button';next.className='mc-more';
    let n=0,observer;
    const oldTop=wrap.scrollTop;
    const initial=oldTop?Math.max(60,wrap.querySelectorAll('.mc-tile').length):60;
    function append(size){
      const end=Math.min(rows.length,n+size);
      grid.insertAdjacentHTML('beforeend',rows.slice(n,end).map(card).join(''));
      n=end;
      if(n===rows.length){next.remove();observer?.disconnect()}
      else next.textContent='继续加载 · '+n+' / '+rows.length;
    }
    next.onclick=()=>append(60);
    wrap.replaceChildren(grid,next);
    append(initial);
    wrap.scrollTop=oldTop;
    if(n<rows.length&&typeof IntersectionObserver==='function'){
      observer=new IntersectionObserver(entries=>{
        if(entries.some(e=>e.isIntersecting)&&next.isConnected)append(60);
      },{root:wrap,rootMargin:'480px 0px'});
      observer.observe(next);
      collectionObservers.set(wrap,observer);
    }
  }
  function dexTile(r) {
    const value=dexOrder==='auto'||dexOrder==='id'?'':'<small>'+dexSorts[dexOrder]+' '+dexValue(r,dexOrder)+'</small>';
    return '<div class="mc-tile mc-dex"'+tile.style(r.id,r.region)+'>'+
      '<button type="button" data-mc-detail="'+r.id+'" aria-label="'+esc(r.name)+' 种族值与技能">'+
      tile.top(r.id,r.region,r.num)+iconImg(r.id,'mc-art',!!r.heldShiny)+
      '<span class="mc-name">'+monName(r)+'</span>'+value+'</button>'+
      '<div class="mc-actions">'+dexFlag('普通',r.normal,r.held)+dexFlag('异色',r.shiny,r.heldShiny,r.shinySource?'（来自'+r.shinySource+'）':'')+
      '<button type="button" class="pcp-dx-find" data-dx-find="'+esc(r.name)+'">找未来闪</button></div></div>';
  }
  function dexDetail(id) {
    const r=dexState?.rows.find(x=>x.id===id);
    if(!r)return;
    const d=document.createElement('dialog');
    d.className='mc-detail';
    d.setAttribute('aria-label',r.name+' 种族值与技能');
    d.style.setProperty('--region',tile.color(id,r.region));
    const typeNames={normal:'一般',fighting:'格斗',flying:'飞行',poison:'毒',ground:'地面',rock:'岩石',bug:'虫',ghost:'幽灵',steel:'钢',fire:'火',water:'水',grass:'草',electric:'电',psychic:'超能力',ice:'冰',dragon:'龙',dark:'恶',fairy:'妖精'};
    const flags=[r.legendary?'传说':r.mythical?'幻之':'',r.normal?'普通已解锁':'普通未解锁',r.held?'持有普通':'',r.shiny?'异色已解锁':'异色未解锁',r.heldShiny?'持有异色':'',r.shinySource?'异色记录来自'+r.shinySource:''].filter(Boolean);
    const effects={burn:'灼伤',paralysis:'麻痹',poison:'中毒',sleep:'睡眠',freeze:'冰冻',confusion:'混乱',tri:'灼伤、麻痹或冰冻'};
    const skills=r.learn.map(([lv,key,from,evo])=>{
      const m=dexState.moves[key];
      const source=from&&from!==r.id?'来自 '+(dexState.rows.find(o=>o.id===from)?.name||from):'';
      const origin=[source,evo?'进化时':''].filter(Boolean).join(' · ');
      const effect=m.fx?(effects[m.fx]||m.fx)+(m.cat==='status'?'':' '+m.chance+'%'):'';
      const note=[origin,effect].filter(Boolean).map(t=>'<small>'+esc(t)+'</small>').join('');
      return '<tr><td>'+esc(evo&&!lv?'进化':lv)+'</td><td>'+esc(m.name||key)+note+'</td><td>'+esc(typeNames[m.type]||m.type||'—')+'</td><td>'+({phys:'物理',spec:'特殊',status:'变化'}[m.cat])+'</td><td>'+esc(m.label)+'</td><td>'+esc(m.acc)+'%</td></tr>';
    }).join('');
    d.innerHTML='<header>'+iconImg(id,'mc-art',r.heldShiny)+'<div>'+tile.top(id,r.region,r.num)+'<b>'+monName(r)+'</b></div><button type="button" aria-label="关闭">×</button></header>'+
      '<small>'+esc(flags.join(' · '))+'</small><section class="mc-stats"><h3>种族值 <span>总和 '+dexValue(r,'total')+'</span></h3>'+
      Object.entries(dexStats).map(([key,label])=>{
        const v=dexValue(r,key);
        return '<div class="mc-stat" data-stat="'+key+'"><span>'+(key==='hp'?'HP':label)+'</span><b>'+v+'</b><span aria-hidden="true"><i style="width:'+Math.min(100,v/255*100)+'%"></i></span></div>';
      }).join('')+'</section>'+
      '<h3>可用技能 · '+r.learn.length+'</h3>'+(skills?'<table><thead><tr><th>等级</th><th>技能</th><th>属性</th><th>类别</th><th>威力</th><th>命中</th></tr></thead><tbody>'+skills+'</tbody></table>':'暂无可用技能');
    document.getElementById('pcp-panel').append(d);
    d.querySelector('button').onclick=()=>d.close();
    d.addEventListener('close',()=>d.remove(),{once:true});
    d.showModal();
  }
  var UI_POS_KEY = 'pcp-ui-pos-v1';
  var uiPos = (function () {
    try {
      var v = JSON.parse(localStorage.getItem(UI_POS_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) { return {}; }
  })();
  var suppressLaunchClick = false;

  function saveUiPos() {
    try { localStorage.setItem(UI_POS_KEY, JSON.stringify(uiPos)); } catch (e) {}
  }
  function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function placePanel(el, x, y) {
    var r = el.getBoundingClientRect();
    var w = r.width || 500;
    var h = Math.min(r.height || 400, window.innerHeight - 12);
    x = clampNum(x, 6, Math.max(6, window.innerWidth - w - 6));
    y = clampNum(y, 6, Math.max(6, window.innerHeight - h - 6));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    uiPos.panel = { x: x, y: y };
  }
  function placePanelHeight(el, h) {
    h = clampNum(h, 220, window.innerHeight - 16);
    el.style.height = h + 'px';
    el.style.maxHeight = 'none';
    uiPos.panelH = h;
  }
  function placePanelSize(el, w, h) {
    if (window.innerWidth <= 560) {
      el.style.width = '';
      placePanelHeight(el, h);
      return;
    }
    var left = el.getBoundingClientRect().left || 0;
    w = clampNum(w, 320, Math.max(320, window.innerWidth - left - 6));
    h = clampNum(h, 220, window.innerHeight - 16);
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    el.style.maxHeight = 'none';
    uiPos.panelW = w;
    uiPos.panelH = h;
  }
  function placeHud(el, x, y) {
    var r = el.getBoundingClientRect();
    var w = r.width || 180, h = r.height || 40;
    x = clampNum(x, 6, Math.max(6, window.innerWidth - w - 6));
    y = clampNum(y, 6, Math.max(6, window.innerHeight - h - 6));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    uiPos.hud = { x: x, y: y };
  }
  function saveHudOrient(v) {
    hudOrient = v ? 'v' : 'h';
    try { localStorage.setItem('pcp-hud-orient-v1', hudOrient); } catch (e) {}
  }
  function hudEmphasis(el) {
    var r = el.getBoundingClientRect(), m = 84;
    var dl = r.left, dr = window.innerWidth - r.right, dt = r.top, db = window.innerHeight - r.bottom;
    var nearX = Math.min(dl, dr) <= m, nearY = Math.min(dt, db) <= m;
    if (nearX && !nearY) return 'v';
    if (nearY && !nearX) return 'h';
    if (nearX && nearY) return Math.min(dl, dr) < Math.min(dt, db) ? 'v' : 'h';
    return '';
  }
  function applyHudOrient(el) {
    var e = hudEmphasis(el);
    var vert = e === 'v' || (e !== 'h' && hudOrient === 'v');
    if (vert) {
      if (!el.classList.contains('vertical')) {
        var hh = Math.round(el.getBoundingClientRect().height);
        if (hh > 0) el.dataset.hheight = String(hh);
      }
      el.style.width = Math.max(parseFloat(el.dataset.hheight) || 64, 64) + 'px';
      el.classList.add('vertical');
      saveHudOrient(true);
    } else {
      el.style.width = '';
      el.classList.remove('vertical');
      saveHudOrient(false);
    }
  }
  function placeHudList() {
    var hud = document.getElementById('pcp-hud');
    var list = document.getElementById('pcp-hud-list');
    if (!hud || !list || list.hidden) return;
    var r = hud.getBoundingClientRect();
    var below = r.top + r.height / 2 < window.innerHeight / 2;
    if (below && window.innerHeight - r.bottom < 120) below = false;
    list.classList.toggle('down', below);
    list.classList.toggle('right', r.left < 180);
  }
  function initDrag(hud, panel) {
    if (uiPos.hud) placeHud(hud, uiPos.hud.x, uiPos.hud.y);
    else if (uiPos.launch) { placeHud(hud, uiPos.launch.x, uiPos.launch.y); delete uiPos.launch; saveUiPos(); }
    applyHudOrient(hud);
    var hMain = hud.querySelector('.pcp-hud-main');
    var hStart = null;
    hMain.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || e.target.closest('button')) return;
      var r = hud.getBoundingClientRect();
      hStart = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false, thr: e.pointerType === 'touch' ? 10 : 5 };
      try { hMain.setPointerCapture(e.pointerId); } catch (err) {}
    });
    window.addEventListener('pointermove', function (e) {
      if (!hStart) return;
      if (!hStart.moved && Math.abs(e.clientX - hStart.x) + Math.abs(e.clientY - hStart.y) < hStart.thr) return;
      hStart.moved = true;
      e.preventDefault();
      placeHud(hud, hStart.left + e.clientX - hStart.x, hStart.top + e.clientY - hStart.y);
    }, { passive: false });
    function hudEnd() {
      if (!hStart) return;
      var moved = hStart.moved;
      hStart = null;
      if (!moved) return;
      applyHudOrient(hud);
      if (uiPos.hud) placeHud(hud, uiPos.hud.x, uiPos.hud.y);
      saveUiPos();
      placeHudList();
    }
    window.addEventListener('pointerup', hudEnd);
    window.addEventListener('pointercancel', function () { hStart = null; });
    hMain.addEventListener('dblclick', function (e) {
      if (e.target.closest('button')) return;
      delete uiPos.hud;
      hud.style.left = '';
      hud.style.top = '';
      hud.style.right = '';
      hud.style.bottom = '';
      hud.classList.remove('vertical');
      saveHudOrient(false);
      saveUiPos();
      placeHudList();
    });

    var head = panel.querySelector('.pcp-head');
    var pStart = null;
    head.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || e.target.closest('button')) return;
      var r = panel.getBoundingClientRect();
      pStart = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false, thr: e.pointerType === 'touch' ? 9 : 4 };
      try { head.setPointerCapture(e.pointerId); } catch (err) {}
    });
    head.addEventListener('pointermove', function (e) {
      if (!pStart) return;
      if (!pStart.moved && Math.abs(e.clientX - pStart.x) + Math.abs(e.clientY - pStart.y) < pStart.thr) return;
      pStart.moved = true;
      placePanel(panel, pStart.left + e.clientX - pStart.x, pStart.top + e.clientY - pStart.y);
    });
    function panelEnd() {
      if (!pStart) return;
      var moved = pStart.moved;
      pStart = null;
      if (moved) saveUiPos();
    }
    head.addEventListener('pointerup', panelEnd);
    head.addEventListener('pointercancel', function () { pStart = null; });
    head.addEventListener('dblclick', function (e) {
      if (e.target.closest('button')) return;
      delete uiPos.panel;
      panel.style.left = '';
      panel.style.top = '';
      panel.style.right = '';
      panel.style.bottom = '';
      saveUiPos();
    });
    var rsz = panel.querySelector('.pcp-resize');
    var rzStart = null;
    rsz.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      rzStart = { y: e.clientY, h: panel.getBoundingClientRect().height };
      try { rsz.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    rsz.addEventListener('pointermove', function (e) {
      if (!rzStart) return;
      placePanelHeight(panel, rzStart.h + e.clientY - rzStart.y);
    });
    function resizeEnd() {
      if (!rzStart) return;
      rzStart = null;
      saveUiPos();
    }
    rsz.addEventListener('pointerup', resizeEnd);
    rsz.addEventListener('pointercancel', function () { rzStart = null; });
    rsz.addEventListener('dblclick', function () {
      delete uiPos.panelH;
      panel.style.height = '';
      panel.style.maxHeight = '';
      saveUiPos();
    });
    var corner = panel.querySelector('.pcp-resize-xy');
    var cStart = null;
    corner.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      var r = panel.getBoundingClientRect();
      cStart = { x: e.clientX, y: e.clientY, w: r.width, h: r.height };
      try { corner.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    corner.addEventListener('pointermove', function (e) {
      if (!cStart) return;
      placePanelSize(panel, cStart.w + e.clientX - cStart.x, cStart.h + e.clientY - cStart.y);
    });
    function cornerEnd() {
      if (!cStart) return;
      cStart = null;
      saveUiPos();
    }
    corner.addEventListener('pointerup', cornerEnd);
    corner.addEventListener('pointercancel', function () { cStart = null; });
    corner.addEventListener('dblclick', function () {
      delete uiPos.panelW;
      delete uiPos.panelH;
      panel.style.width = '';
      panel.style.height = '';
      panel.style.maxHeight = '';
      saveUiPos();
    });
    var xgrip = panel.querySelector('.pcp-resize-x');
    var xStart = null;
    xgrip.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      var r = panel.getBoundingClientRect();
      xStart = { x: e.clientX, w: r.width, h: r.height };
      try { xgrip.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    xgrip.addEventListener('pointermove', function (e) {
      if (!xStart) return;
      placePanelSize(panel, xStart.w + e.clientX - xStart.x, xStart.h);
    });
    function xEnd() {
      if (!xStart) return;
      xStart = null;
      saveUiPos();
    }
    xgrip.addEventListener('pointerup', xEnd);
    xgrip.addEventListener('pointercancel', function () { xStart = null; });
    xgrip.addEventListener('dblclick', function () {
      delete uiPos.panelW;
      panel.style.width = '';
      saveUiPos();
    });
    window.addEventListener('resize', function () {
      if (uiPos.hud) placeHud(hud, uiPos.hud.x, uiPos.hud.y);
      applyHudOrient(hud);
      placeHudList();
      if (uiPos.panelW) placePanelSize(panel, uiPos.panelW, uiPos.panelH || 400);
      else if (uiPos.panelH) placePanelHeight(panel, uiPos.panelH);
      if (uiPos.panel && !panel.hidden) placePanel(panel, uiPos.panel.x, uiPos.panel.y);
    });
  }

  function buildUI() {
    var hud = document.createElement('div');
    hud.id = 'pcp-hud';
    hud.className = 'pcp-hud';
    hud.innerHTML =
      '<div id="pcp-hud-list" class="pcp-hud-list" hidden></div>' +
      '<div class="pcp-hud-main" id="pcp-hud-main">' +
        '<span id="pcp-hud-sprite" class="pcp-icon pcp-hud-sprite" hidden></span>' +
        '<div class="pcp-hud-info"><span id="pcp-hud-name">暂无标记</span><b id="pcp-hud-remain">点 ☆ 标记未来闪</b><strong id="pcp-hud-berry" role="status" hidden></strong></div>' +
        '<span id="pcp-hud-n" class="pcp-hud-n" hidden></span>' +
        '<button type="button" id="pcp-hud-toggle" title="展开全部标记" hidden>▾</button>' +
        '<button type="button" id="pcp-hud-open" title="打开薄荷猫QWQ"><img alt="" width="21" height="21" src="' + chrome.runtime.getURL('icons/mint-cat.svg') + '"></button>' +
        '<div id="pcp-hud-next" class="pcp-hud-next"><b>?</b></div>' +
      '</div>';
    hud.title = '拖动可移动；贴左右变竖排，贴上下变横排；双击复位';
    document.body.appendChild(hud);

    var panel = document.createElement('section');
    panel.id = 'pcp-panel';
    panel.hidden = true;
    panel.innerHTML = [
      '<div class="pcp-head"><div class="pcp-title"><b>薄荷猫QWQ</b><span class="pcp-sub"><button type="button" class="pcp-ver" title="查看更新公告" aria-haspopup="dialog">v' + esc(chrome.runtime.getManifest().version) + '</button><small class="pcp-by">by NoraQWQ</small></span></div><button class="pcp-x" id="pcp-close" type="button" title="关闭">×</button></div>',
      '<div class="pcp-state" id="pcp-state">尚未读取存档。</div>',
      '<div class="pcp-tabs"><button type="button" data-tab="dex" aria-pressed="true" class="on">图鉴</button><button type="button" data-tab="dest">闪光</button><button type="button" data-tab="special">特殊</button><button type="button" data-tab="taste">性格</button><button type="button" data-tab="mega">Mega石</button><button type="button" data-tab="elite">精英</button><button type="button" data-tab="friends">好友</button><button type="button" data-tab="training">进阶</button><button type="button" data-tab="mine">地下通道</button><button type="button" data-tab="family">家族+1</button><button type="button" data-tab="trade">交换</button><button type="button" data-tab="casino">游戏城</button><button type="button" data-tab="skills">技能</button><button type="button" id="mc-guide-open">说明</button></div>',
      '<div id="pcp-shiny-sub" class="pcp-shiny-sub" role="tablist" aria-label="闪光模块" hidden><button type="button" data-shiny-sub="dest" aria-pressed="true" class="on">路闪</button><button type="button" data-shiny-sub="eggs" aria-pressed="false">培育屋</button><button type="button" data-shiny-sub="tower" aria-pressed="false">对战塔</button></div>',
      '<div class="pcp-body" id="pcp-dex">',
      '  <div class="pcp-tools">',
      '    <input id="pcp-dx-search" type="text" placeholder="搜索名称 / 编号">',
      '    <select id="pcp-dx-region"><option value="">全部地区</option></select>',
      '    <select id="pcp-dx-filter" title="图鉴状态"><option value="all" selected>全部</option><option value="missing">只看异色未解锁</option><option value="caught">已捕获（普通）</option><option value="shiny">只看异色已解锁</option></select>',
      filterBtn('dx-absent','已解锁但未拥有',dexAbsent,'已记录异色但没有对应的异色个体。选已捕获（普通）时筛普通个体'),
      '<select id="pcp-dx-order" aria-label="图鉴排序">'+Object.entries(dexSorts).map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>',
      '<button type="button" id="pcp-dx-direction" hidden>降序 ↓</button>',
      '    <button id="pcp-dx-run" type="button">刷新图鉴</button>',
      '  </div>',
      '  <div class="pcp-progress" id="pcp-dx-status"></div>',
      '  <div class="pcp-dx-bonus" id="pcp-dx-bonus"></div>',
      '  <div class="pcp-wrap" id="pcp-dxwrap"><div class="pcp-empty">点“刷新图鉴”读取本地图鉴状态。</div></div>',
      '  <div class="pcp-foot" id="pcp-dxfoot"></div>',
      '</div>',
      '<div class="pcp-body" id="pcp-dest" hidden>',
      '  <div class="pcp-tools">',
      '    <select id="pcp-region"></select>',
      '    <input id="pcp-search" type="text" placeholder="搜索精灵 / 地点">',
      '    <select id="pcp-rarity" title="按稀有度筛选"><option value="">全部稀有度</option><option value="common">普通</option><option value="uncommon">少见</option><option value="rare">稀有</option><option value="ultra">超稀有</option></select>',
      '    <div class="pcp-modes" id="pcp-modes"><button type="button" data-berry="0">无果</button><button type="button" data-berry="1" class="on">'+fruitIcons('星桃果')+' ×<span id="pcp-starf-mult">2</span></button></div>',
      filterBtn('only','只看可抓',catchOnly,'只显示能真正抓到的闪光（排除不可抓和异色满仓转糖）'),
      filterBtn('late','显示赶不上',showLate,'开启后显示本次闪光赶不上的节点'),
      '    <button id="pcp-run" type="button">计算</button>',
      '    <button id="pcp-target" type="button" title="按搜索结果查找未来的路闪">找未来闪</button>',
      filterBtn('allwx','所有天气',targetAllWeather,'把每种天气都模拟一次；全天气结果是合成候选，不是真实天气预报'),
      '  </div>',
      '  <div id="pcp-tracking" hidden></div>',
      '  <div class="pcp-progress" id="pcp-progress"></div>',
      '  <div class="pcp-nextbox" id="pcp-nextbox" hidden></div>',
      '  <div class="pcp-wrap" id="pcp-wrap"><div class="pcp-empty">打开后会自动计算当前地区的目标。</div></div>',
      '  <div class="pcp-foot" id="pcp-foot"></div>',
      '</div>',
      '<div class="pcp-body" id="pcp-special" hidden>',
      '  <div class="pcp-tools">',
      '    <button id="pcp-sp-run" type="button" title="按游戏时段推演天气窗口">刷新时间窗</button>',
      '    <select id="pcp-sp-hours" title="向后看多少天"><option value="72">看 3 天</option><option value="168" selected>看 7 天</option></select>',
      '    <span class="pcp-note">设备本地时间 · 按游戏时段计算</span>',
      '  </div>',
      '  <div class="pcp-progress" id="pcp-sp-status"></div>',
      '  <div class="pcp-wrap" id="pcp-spwrap"><div class="pcp-empty">点“刷新时间窗”读取一次性特殊相遇。</div></div>',
      '  <div class="pcp-foot" id="pcp-spfoot"></div>',
      '</div>',
      '<div class="pcp-body" id="pcp-taste" hidden>',
      '  <div class="pcp-ts-top">',
      '    <div class="pcp-ts-searchcol">',
      '      <input id="pcp-ts-search" type="text" placeholder="筛选名称 / 编号" autocomplete="off">',
      '  <div class="pcp-ts-summary" id="pcp-ts-summary"></div>',
      '    </div>',
      '    <div class="pcp-ts-rules">',
      '      <div class="pcp-ts-line"><span class="pcp-ts-label">正面</span><span class="pcp-ts-picks" id="pcp-ts-like"></span></div>',
      '      <div class="pcp-ts-line"><span class="pcp-ts-label">负面</span><span class="pcp-ts-picks" id="pcp-ts-bad"></span></div>',
      '      <div class="pcp-ts-line"><span class="pcp-ts-label">模式</span><span class="pcp-modes" id="pcp-ts-mode"><button type="button" data-pbmode="hate" class="on">实用</button><button type="button" data-pbmode="exact">精确</button></span><span class="pcp-ts-hint" id="pcp-ts-hint"></span></div>',
      '      <div class="pcp-ts-line"><span class="pcp-ts-label">筛选</span><span class="pcp-ts-picks mint-filters"><button id="pcp-ts-shiny" type="button" aria-pressed="false">只看闪光</button><button id="pcp-ts-legend" type="button" aria-pressed="false">只看传说</button><button id="pcp-ts-finished" type="button" aria-pressed="false" title="隐藏正面属性超过 +10% 的宝可梦，正好 +10% 保留">忽略成品</button><span class="ts-refresh-group"><button id="pcp-ts-refresh" type="button">刷新仓库</button><span class="pcp-ts-summary" id="pcp-ts-bp"></span></span></span></div>',
      '    </div>',
      '  </div>',
      '  <div class="pcp-ts-picked" id="pcp-ts-picked">未选择宝可梦</div>',
      '  <div class="pcp-progress" id="pcp-ts-status"></div>',
      '  <div class="pcp-wrap" id="pcp-tswrap"><div class="pcp-empty">正在读取宝可方块库存与每只宝可梦的性格…</div></div>',
      '  <div class="pcp-ts-detail" id="pcp-ts-detail"></div>',
      '  <div class="pcp-foot" id="pcp-tsfoot"></div>',
      '</div>',
      '<div class="pcp-body" id="pcp-mega" hidden>',
      '  <div class="pcp-tools">',
      '    <button id="pcp-mg-run" type="button">读取 Mega 石</button>',
      '    <span class="pcp-note"><input id="mg-search" type="search" placeholder="搜索名称 / 编号" aria-label="筛选 Mega 石"><label><input id="mg-missing" type="checkbox">仅未集齐</label></span>',
      '  </div>',
      '  <div class="pcp-progress" id="pcp-mg-status"></div>',
      '  <div class="pcp-wrap" id="pcp-mgwrap"><div class="pcp-empty">点“读取 Mega 石”查看所有 Mega 石从哪来。</div></div>',
      '  <div class="pcp-foot" id="pcp-mgfoot"></div>',
      '</div>',
      '<div class="pcp-body" id="pcp-elite" hidden>',
      globalThis.PCPElitePanel.html,
      '</div>',
      '<div id="pcp-skills" hidden class="pcp-body pcp-growth"><div class="pg-scroll"><div class="mc-skill-top"><input type="search" id="mc-skill-query" placeholder="搜索宝可梦、编号或技能" aria-label="搜索禁用技能"><button id="mc-skill-refresh" type="button">刷新</button></div><div id="mc-skill-total" role="status"></div><div id="mc-skill-list"></div></div></div>',
      globalThis.PCPGrowthPanel.html,globalThis.PCPFriends.html,globalThis.PCPMine.html,globalThis.PCPFamily.html,globalThis.PCPTrade.html,globalThis.PCPCasino.html,globalThis.PCPOfflineUI.html,
      '<div class="pcp-resize" id="pcp-resize" title="拖动调整面板高度，双击恢复默认"></div>',
      '<div class="pcp-resize-xy" id="pcp-resize-xy" title="拖动调整宽高，双击恢复默认"></div>',
      '<div class="pcp-resize-x" id="pcp-resize-x" title="拖动调整宽度，双击恢复默认"></div>'
    ].join('');
    document.body.appendChild(panel);
    hub=globalThis.PCPHub.mount(panel,readSave,iconImg);

    document.getElementById('pcp-hud-open').addEventListener('click', function () { togglePanel(); });
    document.getElementById('pcp-wrap').addEventListener('click', e => {
      const b = e.target.closest('.pcp-mark-btn');
      if (b && !b.disabled) toggleMark(b.dataset.mk);
    });
    for (const id of ['pcp-hud-list', 'pcp-tracking']) {
      document.getElementById(id).addEventListener('click', e => {
        const b = e.target.closest('button[data-mk]');
        if (b) { e.stopPropagation(); unmark(b.dataset.mk); }
      });
    }
    new ResizeObserver(() => {
      const r = hud.getBoundingClientRect();
      if (r.right > innerWidth - 5 || r.bottom > innerHeight - 5) placeHud(hud, r.x, r.y);
      placeHudList();
    }).observe(hud);
    document.getElementById('pcp-hud-toggle').addEventListener('click', function (e) {
      e.stopPropagation();
      marksOpen = !marksOpen;
      renderMarks();
    });
    document.getElementById('pcp-close').addEventListener('click', function () { togglePanel(false); });
    // Resolve only the keys in this trainer's ban list, without sending the box.
    const skillList=panel.querySelector('#mc-skill-list'), skillQuery=panel.querySelector('#mc-skill-query');
    const skillTotal=panel.querySelector('#mc-skill-total');
    let skillStamp='',skillRows=[],skillSave,skillRun=0;
    function filterSkills(){
      const q=skillQuery.value.trim().toLowerCase();
      const shown=skillRows.filter(r=>r.search.includes(q));
      skillTotal.textContent=skillRows.length?'已禁用 '+skillRows.reduce((v,r)=>v+r.keys.length,0)+' 个技能 · '+skillRows.length+' 只宝可梦'+(q?' · 匹配 '+shown.length+' 只':''):'';
      skillList.innerHTML=shown.map(m=>'<article'+tile.style(m.id)+'>'+
        iconImg(m.id,'mc-inline',m.shiny)+'<div><strong>'+esc(m.name)+(m.shiny?' ★':'')+'</strong> <small>#'+Number(m.id)+' · Lv.'+Number(m.level)+' · '+Number(m.rank||0)+' 阶'+(m.team?' · 队伍中':'')+'</small>'+
        '<div>'+m.moves.map(name=>'<span>⊘ '+esc(name)+'</span>').join('')+'</div><small>个体尾号 '+esc(m.suffix)+'</small></div></article>').join('')||
        '<div class="pcp-empty">'+(skillRows.length?'没有符合搜索条件的禁用记录。':'当前仓库没有禁用技能。')+'</div>';
    }
    async function refreshSkills(s,force=false){
      if(!force&&skillSave===s)return;
      skillSave=s;
      const members=new Set(s?.team||[]),rows=[];
      for(const m of s?.mons||[]){
        if(!Array.isArray(m.ban)||!m.ban.length)continue;
        const keys=[...new Set(m.ban.filter(k=>typeof k==='string'&&k))];
        if(keys.length)rows.push({id:m.id,level:m.level,rank:m.rank,shiny:m.shiny,uid:m.uid,team:members.has(m.uid),keys});
      }
      const stamp=JSON.stringify([s?.trainer?.id,s?.trainer?.since,rows]);
      if(stamp===skillStamp&&!force)return;
      skillStamp=stamp;
      const run=++skillRun;
      skillRows=[];skillList.replaceChildren();
      skillTotal.textContent=s?.trainer?'正在读取技能…':'请先进入游戏。';
      if(!s?.trainer)return;
      if(!rows.length){filterSkills();return}
      let names;
      try{
        await bootEngine();
        names=(await call('skillLabels',{ids:[...new Set(rows.map(r=>r.id))],keys:[...new Set(rows.flatMap(r=>r.keys))]})).res;
      }catch{}
      if(run!==skillRun||trainerChanged(s,readSave()))return;
      skillRows=rows.map(r=>{
        const name=String(names?.mons?.[r.id]||'宝可梦'),moves=r.keys.map(k=>String(names?.moves?.[k]||k));
        return {...r,name,moves,suffix:String(r.uid).slice(-6),search:[name,r.id,r.uid,...moves,...r.keys].join(' ').toLowerCase()};
      }).sort((a,b)=>b.team-a.team||a.id-b.id);
      filterSkills();
      if(!names?.moves)skillTotal.textContent+=' · 暂用技能编号，点刷新重试';
    }
    skillQuery.oninput=filterSkills;
    panel.querySelector('#mc-skill-refresh').onclick=()=>refreshSkills(readSave(),true);
    panel.refreshSkills=refreshSkills;
    function activateTab(name, forceSub) {
      var isShinyGroup = name === 'dest' || name === 'eggs' || name === 'tower';
      if (isShinyGroup) {
        if (forceSub) shinySub = forceSub;
        else if (name === 'eggs' || name === 'tower') shinySub = name;
        name = shinySub;
      }
      hub.route(isShinyGroup ? 'dest' : name);
      if(name==="offline")offPanel.refresh();
      var order = Object.keys(openTabs);
      order.forEach(function (k) { openTabs[k] = false; });
      openTabs[name] = true;
      var shinyBar = document.getElementById('pcp-shiny-sub');
      if (shinyBar) {
        shinyBar.hidden = !isShinyGroup;
        shinyBar.querySelectorAll('[data-shiny-sub]').forEach(function (b) {
          var on = b.dataset.shinySub === name;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
      }
      panel.querySelectorAll('.pcp-tabs [data-tab]').forEach(function (b) {
        var active = b.dataset.tab === (isShinyGroup ? 'dest' : name);
        b.classList.toggle('on', active);b.setAttribute('aria-pressed',String(active));
      });
      order.forEach(function (k) {
        var el = document.getElementById('pcp-' + k);
        if (el) el.hidden = !openTabs[k];
      });
      if (name === 'special' && !specialState && !specialTask.busy) computeSpecial();
      if (name === 'dex' && !dexState && !dexBusy) computeDex();
      if(name==='mega')computeMega();
      if(name==='skills')refreshSkills(readSave());
      if(name==='family')familyPanel.refresh(true);
      if(name==='friends'){friendsAt=Date.now();friendsPanel.open()}
      if(name==='casino'){casinoAt=Date.now();casinoPanel.refresh(true)}
      if(name==='trade'){tradeAt=Date.now();tradePanel.refresh(true)}
      if(name==='mine'){mineAt=Date.now();minePanel.refresh();}
      if (name === 'taste' && !pokeblockState && !pbTask.busy) computePokeblock(false);
      if (name === 'elite') elitePanel.open();
      growthPanel.open(name);
      if (name === 'dest') showDestination();
    }
    panel.addEventListener('click', function (e) {
      var subBtn = e.target.closest('[data-shiny-sub]');
      if (subBtn) {
        activateTab(subBtn.dataset.shinySub, subBtn.dataset.shinySub);
        return;
      }
      var tab = e.target.closest('[data-tab]');
      if (!tab) return;
      var name = tab.dataset.tab;
      activateTab(name);
    });
    document.getElementById('pcp-region').addEventListener('change', function (e) {
      regionPick = e.target.value;
      compute();
    });
    document.getElementById('pcp-rarity').addEventListener('change', function (e) {
      rarityPick = e.target.value;
      renderTable();
    });
    document.getElementById('pcp-search').addEventListener('input', function (e) {
      searchText = e.target.value.trim();
      if (targetBusy || targetState) {
        routeTask.cancel();
        targetBusy = false;
        targetState = null;
        markRows = {};
        progress('');
        if (!autoComputed) { compute(); return; }
      }
      renderTable();
    });
    document.getElementById('pcp-only').addEventListener('click', function (e) {
      catchOnly = flip(e.currentTarget);
      renderTable();
    });
    document.getElementById('pcp-late').addEventListener('click', function (e) {
      showLate = flip(e.currentTarget);
      renderTable();
    });
    document.getElementById('pcp-run').addEventListener('click', function () { compute(); });
    document.getElementById('pcp-target').addEventListener('click', function () { findTarget(); });
    var allWxBox = document.getElementById('pcp-allwx');
    if (allWxBox) allWxBox.addEventListener('click', function () {
      targetAllWeather = flip(allWxBox);
      try { localStorage.setItem('pcp-allwx-v1', targetAllWeather ? '1' : '0'); } catch (e) {}
      if (targetState || targetBusy) findTarget();
    });
    document.getElementById('pcp-dx-run').addEventListener('click', function () { computeDex(true); });
    document.getElementById('pcp-dx-search').addEventListener('input', function (e) {
      dexQuery = e.target.value.trim();
      renderDex();
    });
    document.getElementById('pcp-dx-filter').addEventListener('change', function (e) {
      dexFilter = e.target.value;
      if(dexFilter==='missing'&&dexAbsent)dexAbsent=flip(document.getElementById('pcp-dx-absent'));
      renderDex();
    });
    document.getElementById('pcp-dx-region').addEventListener('change', function (e) {
      dexRegion = e.target.value;
      renderDex();
    });
    const direction=document.getElementById('pcp-dx-direction');
    document.getElementById('pcp-dx-absent').onclick=e=>{dexAbsent=flip(e.currentTarget); if(dexAbsent&&dexFilter==='missing'){dexFilter='all';document.getElementById('pcp-dx-filter').value='all'} renderDex()};
    document.getElementById('pcp-dx-order').onchange=e=>{
      dexOrder=e.target.value;
      direction.hidden=dexOrder==='auto';
      renderDex();
    };
    direction.onclick=()=>{dexDesc=!dexDesc; direction.textContent=dexDesc?'降序 ↓':'升序 ↑';renderDex()};
    var dxWrap = document.getElementById('pcp-dxwrap');
    if (dxWrap) dxWrap.addEventListener('click', function (e) {
      const detail=e.target.closest('[data-mc-detail]');
      if(detail)return dexDetail(+detail.dataset.mcDetail);
      var b = e.target.closest('[data-dx-find]');
      if (!b) return;
      var name = b.getAttribute('data-dx-find') || '';
      if (!name) return;
      var input = document.getElementById('pcp-search');
      if (input) input.value = name;
      searchText = name;
      targetState = null;
      activateTab('dest', 'dest');
      renderTable();
      progress('已填入「' + name + '」，正在查它的未来闪…');
      findTarget();
    });
    var dxBonus = document.getElementById('pcp-dx-bonus');
    if (dxBonus) dxBonus.addEventListener('click', function (e) {
      var card = e.target.closest('[data-dx-card]');
      if (!card) return;
      var k = card.getAttribute('data-dx-card') || '';
      dexRegion = dexRegion === k ? '' : k;
      var sel = document.getElementById('pcp-dx-region');
      if (sel) sel.value = dexRegion;
      renderDex();
    });
    document.getElementById('pcp-ts-refresh').addEventListener('click', () => computePokeblock());
    var tsSearch = document.getElementById('pcp-ts-search');
    if (tsSearch) tsSearch.addEventListener('input', function (e) {
      pbQuery = (e.target.value || '').trim();
      var wrap = document.getElementById('pcp-tswrap');
      var top = wrap ? wrap.scrollTop : 0;
      if (pokeblockState) renderPokeblock();
      if (wrap) wrap.scrollTop = top;
      if (!pokeblockState && !pbTask.busy) computePokeblock(false);
    });
    var tsShiny = document.getElementById('pcp-ts-shiny');
    var tsLegend = document.getElementById('pcp-ts-legend');
    const tsFinished=document.getElementById('pcp-ts-finished');
    tsFinished.onclick=()=>{pbIgnoreFinished=flip(tsFinished);applyPbFilter()};
    function applyPbFilter() {
      tsShiny.setAttribute('aria-pressed',String(pbShinyOnly));tsLegend.setAttribute('aria-pressed',String(pbLegendOnly));
      var wrap = document.getElementById('pcp-tswrap');
      var top = wrap ? wrap.scrollTop : 0;
      renderPokeblock();
      if (wrap) wrap.scrollTop = top;
    }
    tsShiny.onclick=()=>{pbShinyOnly=!pbShinyOnly;applyPbFilter()};
    tsLegend.onclick=()=>{pbLegendOnly=!pbLegendOnly;applyPbFilter()};
    var tsWrapEl = document.getElementById('pcp-tswrap');
    if (tsWrapEl) tsWrapEl.addEventListener('click', function (e) {
      var tr = e.target.closest('[data-pb-uid]');
      if (!tr) return;
      pbMonUid = tr.getAttribute('data-pb-uid') || '';
      if (!pbMonUid) return;
      computePokeblock(true);
    });
    var tsLike = document.getElementById('pcp-ts-like');
    if (tsLike) tsLike.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pb-like]');
      if (!b) return;
      var k = b.getAttribute('data-pb-like');
      pbLike = pbLike === k ? '' : k;
      if (pbLike && pbLike === pbHate) pbHate = '';
      renderPbPickers();
      computePokeblock(false);
    });
    var tsBad = document.getElementById('pcp-ts-bad');
    if (tsBad) tsBad.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pb-hate]');
      if (!b) return;
      var k = b.getAttribute('data-pb-hate');
      pbHate = pbHate === k ? '' : k;
      if (pbHate && pbHate === pbLike) pbLike = '';
      renderPbPickers();
      computePokeblock(false);
    });
    var tsMode = document.getElementById('pcp-ts-mode');
    if (tsMode) tsMode.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pbmode]');
      if (!b) return;
      pbMode = b.getAttribute('data-pbmode') === 'exact' ? 'exact' : 'hate';
      renderPbPickers();
      computePokeblock(false);
    });
    minePanel=globalThis.PCPMine.mount(readSave,iconImg);
    syncSpriteMeta();
    friendsPanel=globalThis.PCPFriends.mount({readSave,esc});
    offPanel=globalThis.PCPOfflineUI.mount(readSave);
    casinoPanel=globalThis.PCPCasino.mount(readSave,async save=>{await bootEngine();return (await call('pachiShop',{save})).res});
    tradePanel=globalThis.PCPTrade.mount(globalThis.PCPMine.trade,readSave,iconImg,name=>{
      searchText=name;document.getElementById('pcp-search').value=name;targetState=null;
      activateTab('dest','dest');
      findTarget();
    },async()=>{await bootEngine();return (await call('tradeSources',{},15000))?.res});
    familyPanel=globalThis.PCPFamily.mount({bootEngine,call,esc,iconImg,readSave});
    growthPanel = globalThis.PCPGrowthPanel.mount({readSave, bootEngine, call, esc, iconImg, regions:REGION, chapterName});
    elitePanel = globalThis.PCPElitePanel.mount({readSave, bootEngine, call, esc, iconImg, regions:REGION});
    document.getElementById('mg-search').oninput=document.getElementById('mg-missing').onchange=renderMega;
    document.getElementById('pcp-mg-run').addEventListener('click', function () { computeMega(); });
    document.getElementById('pcp-sp-run').addEventListener('click', function () { computeSpecial(); });
    document.getElementById('pcp-sp-hours').addEventListener('change', function (e) {
      specialHours = Math.max(24, Math.min(168, parseInt(e.target.value, 10) || 168));
      computeSpecial();
    });
    var spWrap = document.getElementById('pcp-spwrap');
    if (spWrap) {
      spWrap.addEventListener('click', function (e) {
        const sp=e.target.closest('[data-special]');
        if(sp){const show=sp.getAttribute('aria-expanded')!=='true';sp.setAttribute('aria-expanded',String(show));sp.nextElementSibling.hidden=!show; return}
        var b = e.target.closest('[data-sp-name]');
        if (!b) return;
        var q = b.getAttribute('data-sp-name') || '';
        if (!q) return;
        searchText = q;
        var input = document.getElementById('pcp-search');
        if (input) input.value = q;
        targetState = null;
        activateTab('dest', 'dest');
        renderTable();
        progress('已填入「' + q + '」，正在查它的野生来源和未来刷取窗口…');
        findTarget();
      });
    }
    var nextBoxEl = document.getElementById('pcp-nextbox');
    if (nextBoxEl) {
      nextBoxEl.addEventListener('click', function (e) {
        var minBtn = e.target.closest('#pcp-next-min');
        if (minBtn) {
          nextMin = !nextMin;
          try { localStorage.setItem('pcp-next-min-v1', nextMin ? '1' : '0'); } catch (err) {}
          renderNextBox();
          return;
        }
        var b = e.target.closest('[data-next-name]');
        if (!b) return;
        var name = b.getAttribute('data-next-name') || '';
        if (!name) return;
        searchText = name;
        var input = document.getElementById('pcp-search');
        if (input) input.value = name;
        targetState = null;
        renderTable();
        progress('已筛选：' + name);
      });
      nextBoxEl.addEventListener('click', function (e) {
        if(e.target.id==='pcp-next-absent'){nextAbsent=flip(e.target); renderNextBox();return}
        if (!e.target) return;
        if (e.target.id === 'pcp-next-catch') {
          nextCatchOnly = flip(e.target);
          try { localStorage.setItem('pcp-next-catch-v1', nextCatchOnly ? '1' : '0'); } catch (err) {}
          renderNextBox();
          return;
        }
        if (e.target.id === 'pcp-next-catchsort') {
          nextCatchSort = flip(e.target);
          renderNextBox();
          return;
        }
        if (e.target.id !== 'pcp-next-rare') return;
        nextRareOnly = flip(e.target);
        try { localStorage.setItem('pcp-next-rare-v1', nextRareOnly ? '1' : '0'); } catch (err) {}
        renderNextBox();
      });
    }
    document.getElementById('pcp-modes').addEventListener('click', function (e) {
      var b = e.target.closest('[data-berry]');
      if (!b) return;
      if (berryMode === (b.dataset.berry === '1')) return;
      berryMode = b.dataset.berry === '1';
      if (planMeta && planMeta.berry !== berryMode) {
        rows = [];
        planMeta = null;
        autoComputed = stale = false;
      }
      document.querySelectorAll('#pcp-modes [data-berry]').forEach(function (x) { x.classList.toggle('on', x === b); });
      updateBadge(summary);
      renderState();
      if (targetState || targetBusy) findTarget();
      else compute();
    });
    panel.style.setProperty('--mint-icon','url('+chrome.runtime.getURL('icons/mint-cat.svg')+')');
    mintHelp(panel);
    renderMarks();
    initDrag(hud, panel);
  }


  function mintHelp(panel){
    const selector='.day-note,.hub-caption,.pg-note,.pcp-note,.el-note,.of-help,#of-help,.pcp-swap-explain';
    const helpSummary=/^(说明|捕获率说明|为什么挂出去又退回？)$/;
    const isHelpDetails=d=>d.matches('details.mint-help,details[data-fold="slot-help"],details.pcp-swap-help')||helpSummary.test(d.firstElementChild?.textContent?.trim()||'');
    function isInsideHidden(el,pane){
      for(let n=el;n&&n!==pane;n=n.parentElement){
        if(n.hidden||n.hasAttribute('hidden'))return true;
      }
      return false;
    }
    function dedupePane(pane){
      if(!pane)return;
      let kept=false;
      for(const d of pane.querySelectorAll('details')){
        if(!isHelpDetails(d))continue;
        if(isInsideHidden(d,pane)){d.removeAttribute('data-mint-dup');continue}
        if(!kept){d.removeAttribute('data-mint-dup');kept=true}
        else d.setAttribute('data-mint-dup','1');
      }
    }
    function dedupeAll(host){
      const pane=host?.closest?.('.pcp-body,#pcp-catch-drawer');
      if(pane){dedupePane(pane);return}
      for(const p of panel.querySelectorAll('.pcp-body,#pcp-catch-drawer'))dedupePane(p);
    }
    function collect(host){
      const groups=new Map();
      for(const el of host.querySelectorAll(selector)){
        if(el.closest('.mint-help,#cc-results,button,summary,.day-totals,.mine-proof,#pcp-el-result,[role=status]')||el.querySelector('input,button,select,a,details')||
          /可行值|偏好命中|按新派遣|已达模型/.test(el.textContent)||el.matches('span,.day-warn')||el.hidden||el.textContent.trim().length<16||
          /^(历史最深|第\s*\d|原计划|已排|暂无|还没|本次留空|预计|搜索达到|当前状态|无法|请先|未找到|未能)/.test(el.textContent.trim()))continue;
        const parent=el.parentElement;
        const index=groups.get(parent);
        if(index&&index.nextElementSibling===el){index.append(el);continue}
        const fold=document.createElement('details'),summary=document.createElement('summary');
        fold.className='mint-help';summary.textContent='说明';summary.setAttribute('aria-haspopup','dialog');fold.append(summary);
        el.before(fold);fold.append(el);groups.set(parent,fold);
      }
      dedupeAll(host);
    }
    panel.pcpFoldNotes=collect;
    collect(panel);
    new MutationObserver(records=>{
      const roots=new Set();
      const panes=new Set();
      for(const r of records){
        if(r.type==='attributes'){
          const p=r.target.closest?.('.pcp-body,#pcp-catch-drawer');
          if(p)panes.add(p);
          continue;
        }
        if(r.target.closest?.('.mint-help'))continue;
        const p=r.target.closest?.('.pcp-body,#pcp-catch-drawer');
        if(p)panes.add(p);
        if(r.target.matches?.(selector))roots.add(r.target.parentElement);
        for(const node of r.addedNodes)if(node.nodeType===1&&!node.matches('.mint-help')){
          if(node.matches(selector))roots.add(node.parentElement);
          else if(node.querySelector(selector))roots.add(node);
        }
      }
      for(const host of roots)if(host?.isConnected)collect(host);
      for(const p of panes)if(p?.isConnected)dedupePane(p);
    }).observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  }
  function paintNature(html){
    return html.replace(/([+\-])(?:\d+(?:\.\d+)?%?)?(?:物攻|物防|攻击|防御|特攻|特防|速度|生命|体力|HP)|[+\-]\d+(?:\.\d+)?%/g,
      part=>'<span class="mint-'+(part[0]==='+'?'plus':'minus')+'">'+part+'</span>');
  }

  function togglePanel(force) {
    var panel = document.getElementById('pcp-panel');
    if (!panel) return;
    var open = force == null ? panel.hidden : force;
    panel.hidden = !open;
    var ob = document.getElementById('pcp-hud-open');
    if (ob) { ob.classList.toggle('on', open); ob.title = open ? '收起路闪规划' : '打开路闪规划'; }
    if (open) {
      hub.profile();
      hub.updates();
      poll();
      if (uiPos.panel) placePanel(panel, uiPos.panel.x, uiPos.panel.y);
      if (uiPos.panelW) placePanelSize(panel, uiPos.panelW, uiPos.panelH || 400);
      else if (uiPos.panelH) placePanelHeight(panel, uiPos.panelH);
      if (!summary?.ok || readSave() !== saveData) refreshSummary();
      if (panel.classList.contains('hub-at-home'))return;
      if (openTabs.dex && !dexState && !dexBusy) computeDex();
      if (openTabs.dest) showDestination();
    }
  }

  function showDestination() {
    if (rows.length || targetState) renderTable();
    // A shortcut from the dex or specials tab can start a targeted search in the same click.
    queueMicrotask(() => {
      if (openTabs.dest && !autoComputed && !routeTask.busy && !targetState) compute();
    });
  }

  function setStatus(text) {
    var el = document.getElementById('pcp-state');
    if (el) { el._snapshot=null;el.textContent = text; }
  }
  // Keep loaded icons in place while the clock or counters update.
  function updateIndicator(el,html){
    if(el._snapshot===html&&el.firstChild)return;
    const template=document.createElement('template');
    template.innerHTML=html;
    const patch=(parent,next)=>{
      for(let i=0;i<next.childNodes.length;i++){
        const a=parent.childNodes[i],b=next.childNodes[i];
        if(a?.isEqualNode(b))continue;
        if(!a)parent.append(b.cloneNode(true));
        else if(a.nodeType===3&&b.nodeType===3)a.data=b.data;
        else if(a.nodeType===1&&a.cloneNode(false).isEqualNode(b.cloneNode(false)))patch(a,b);
        else a.replaceWith(b.cloneNode(true));
      }
      while(parent.childNodes.length>next.childNodes.length)parent.lastChild.remove();
    };
    patch(el,template.content);el._snapshot=html;
  }
  function renderState() {
    var el = document.getElementById('pcp-state');
    if (!el) return;
    if (!summary?.ok)el._snapshot=null;
    if (!summary) { el.textContent = '尚未读取存档。'; return; }
    if (!summary.ok) {
      el.innerHTML = '<span class="warn">' + esc(summary.error || '不可用') + '</span>';
      return;
    }
    var parts = [];
    if (summary.shinyNow) parts.push('<b>闪光已出现！</b>');
    parts.push('<b>' + esc(summary.regionName || REGION[summary.region] || summary.region) + '</b> · ' + esc(chapterName(summary.chapter)));
    parts.push('野生计数 <b>' + summary.wildN + '</b>');
    if (summary.distance != null) parts.push('无果 <b>' + summary.distance + '</b> 次');
    if (summary.berryDistance != null) parts.push(fruitIcons('星桃果')+' <b>' + summary.berryDistance + '</b> 次');
    if (berryMode && !summary.berryActive && !(summary.berryStock > 0)) parts.push('<span class="warn">没有'+fruitIcons('星桃果')+'</span>');
    if (berryMode && summary.berryActive && summary.berryMinutes < 5) parts.push('<span class="warn">'+fruitIcons('星桃果')+'效果将尽</span>');
    if (!summary.rareActive && !(summary.rareStock > 0)) parts.push('<span class="warn">没有'+fruitIcons('蕉香果')+'</span>');
    if (summary.rareActive && summary.rareMinutes < 5) parts.push('<span class="warn">'+fruitIcons('蕉香果')+'效果将尽</span>');
    if (summary.room === false) parts.push('<span class="warn">PC 已满，捕获会失败</span>');
    if (stale) parts.push('<span class="warn">章节或闪光位置已变化，请重新计算</span>');
    var sub = [];
    sub.push('星桃果：' + (summary.berryActive ? '剩 ' + summary.berryMinutes + ' 分' : '库存 ' + summary.berryStock));
    sub.push('蕉香果：' + (summary.rareActive ? '剩 ' + summary.rareMinutes + ' 分' : '库存 ' + summary.rareStock));
    const capture = activeFruit(saveData, 'capture');
    sub.push('金莓：' + (capture?.key === 'golden-razz-berry'
      ? '剩 ' + Math.ceil((capture.until - Date.now()) / 60000) + ' 分'
      : '库存 ' + (saveData?.items?.['golden-razz-berry'] || 0)));
    sub.push('每颗 ' + summary.buffMin + ' 分，最多 ' + summary.buffStack + ' 颗');
    updateIndicator(el,parts.join(' · ') + '<br><small class="pcp-sub">' + fruitIcons(sub.join(' · ')) + '</small>');
    const multiplier = document.getElementById('pcp-starf-mult');
    if (multiplier && summary.berryMult > 1) multiplier.textContent = summary.berryMult;
  }

  function chapterName(ch) {
    if (!summary || !Array.isArray(summary.chapters)) return '第 ' + (ch + 1) + ' 章';
    var c = summary.chapters.find(function (x) { return x.ch === ch; });
    return c ? ('第' + (c.num || (ch + 1)) + '章 ' + c.name) : ('第 ' + (ch + 1) + ' 章');
  }

  function renderRegionOptions() {
    var sel = document.getElementById('pcp-region');
    if (!sel || !summary || !summary.ok) return;
    var regions = [];
    (summary.chapters || []).forEach(function (c) { if (c.region && regions.indexOf(c.region) < 0) regions.push(c.region); });
    var html = ['<option value="current">当前地区（' + esc(REGION[summary.region] || summary.region) + '）</option>'];
    if (regions.length > 1) html.push('<option value="all">全部地区</option>');
    regions.forEach(function (r) {
      if (r === summary.region) return;
      html.push('<option value="' + esc(r) + '">' + esc(REGION[r] || r) + '</option>');
    });
    sel.innerHTML = html.join('');
    sel.value = html.length > 1 && regionPick !== summary.region && (regionPick === 'all' || regions.includes(regionPick)) ? regionPick : 'current';
    if (sel.value !== regionPick) regionPick = sel.value;
  }

  /* ---------------- compute ---------------- */

  function progress(text) {
    var el = document.getElementById('pcp-progress');
    if (el) el.textContent = text || '';
  }

  function compute() {
    targetBusy = false;
    targetState = null;
    markRows = {};
    return routeTask.run(async current => {
      try {
        const snapshot = await routeSnapshot();
        if (!current()) return;
        if (!snapshot) { progress('先读取普通冒险路线存档。'); return; }
        await planChapters(snapshot, current);
      } catch (e) {
        if (current()) progress('计算失败：' + (e.message || e));
      }
    });
  }

  async function planChapters({ save, info }, current) {
    const berry = berryMode, region = regionPick, planId = ++planSeq;
    const list = (info.chapters || []).filter(c =>
      (berry ? c.shinyBerry : c.shiny) &&
      (region === 'all' || c.region === (region === 'current' ? info.region : region)));
    rows = [];
    planMeta = null;
    stale = false;
    autoComputed = true;
    renderState();
    if (!list.length) { renderTable(); progress('这个地区没有能出闪的章节。'); return; }
    const runBtn = document.getElementById('pcp-run');
    const started = Date.now(), results = [], phenoms = [];
    let failed = 0, lastError;
    computing = true;
    runBtn.disabled = true;
    try {
      renderTable();
      const raw = JSON.stringify(save);
      for (let i = 0; i < list.length; i++) {
        if (!current()) return;
        const c = list[i];
        progress('计算第 ' + (i + 1) + ' / ' + list.length + ' 章：' + c.name);
        const { res } = await call('plan', {
          planId, snapshot: i === 0 ? raw : undefined, last: i === list.length - 1,
          opts: { chapters: [c.ch], regions: [c.region], maxR: 50, hours: 72, berry: +berry, nanab: 1, compareBerries: true }
        }, 45000);
        if (!current()) return;
        if (!res?.ok || !Array.isArray(res.rows)) {
          failed++;
          lastError = res?.error;
          continue;
        }
        for (const row of res.rows) results.push(row);
        for (const item of res.phenomItems || []) phenoms.push(item);
      }
      if (failed === list.length) throw new Error(lastError || '所有章节都计算失败，请重试。');
      rows = results;
      planMeta = {
        owner: ownerKey(save), index: berry ? info.berryIndex : info.index, wildN: info.wildN,
        distance: berry ? info.berryDistance : info.distance, region, berry, nanab: true,
        chapter: info.chapter, phenomItems: phenoms
      };
      progress('完成：' + rows.length + ' 个目标，用时 ' + ((Date.now() - started) / 1000).toFixed(1) + ' 秒' +
        (failed ? '（' + failed + ' 章失败）' : '') + ' · 点 ☆ 标记目标，剩余 ≤50 次提醒用果');
    } finally {
      computing = false;
      runBtn.disabled = false;
      runBtn.textContent = '重新计算';
      if (current()) renderTable();
    }
  }

  function condText(row) {
    if (!row) return '';
    var p = PHASE[row.phase] || row.phase;
    var w = WEATHER[row.weather] || row.weather;
    return w === '晴' ? p : p + '·' + w;
  }
  const skyIcons = Object.fromEntries([...Object.entries(PHASE).map(([k,v])=>[v,PHASE_ICON[k]]),
    ...Object.entries(WEATHER).map(([k,v])=>[v,WEATHER_ICON[k]||'🌤️'])]);
  function conditionIcons(label){
    return esc(label).replace(/早晨|白天|夜晚|大晴|晴|雨|雷暴|暴风雪|雪|沙暴|火山灰|雾|微风|强风|精神场地/g,
      name=>'<span class="mc-sky" role="img" aria-label="'+name+'" title="'+name+'">'+skyIcons[name]+'</span>');
  }
  function habitatIcon(k){
    const name=PHASE[k]||WEATHER[k];
    return name?conditionIcons(name):esc(({base:'通常',spring:'春季',summer:'夏季',autumn:'秋季',winter:'冬季'})[k]||k);
  }
  function formatCondList(list) {
    var order = [], map = {};
    list.forEach(function (label) {
      var parts = String(label).split('·');
      var ph = parts[0], wx = parts[1] || '晴';
      if (!map[ph]) { map[ph] = []; order.push(ph); }
      if (map[ph].indexOf(wx) < 0) map[ph].push(wx);
    });
    return order.map(function (ph) {
      var ws = map[ph];
      return ws.length === 1 && ws[0] === '晴' ? ph : ph + '（' + ws.join('/') + '）';
    }).join(' · ');
  }
  function nowCatch(row) {
    var c = row.catch || {};
    var cur = row.current ? condText(row.current) : condText(row);
    var list = row.condList && row.condList.length ? row.condList : [condText(row)];
    if (list.indexOf(cur) < 0) return { text: '不可抓', cls: 'bad', why: '当前天气/时段不出这只精灵' };
    if (c.auto) return { text: '满仓', cls: 'bad', why: '异色已满仓，捕获会转糖' };
    if (c.okBase) return { text: '可抓', cls: 'ok', why: '基础捕获率就够' };
    if (c.okGold && captureFruit(c, saveData, summary)) return { text: '可抓', cls: 'ok', why: '当前捕获果效已足够' };
    if (c.okGold) return (saveData?.items?.['golden-razz-berry'] > 0)
      ? { text: '可抓', cls: 'warn', why: '需要金色蔓莓果（×1.5），背包里还有' }
      : { text: '不可抓', cls: 'bad', why: '需要金色蔓莓果，但背包里没有' };
    return { text: '不可抓', cls: 'bad', why: '金色蔓莓果也不够' };
  }
  function condCell(row) {
    var list = row.condList && row.condList.length ? row.condList : [condText(row)];
    var cur = row.current ? condText(row.current) : condText(row);
    var nc = nowCatch(row);
    var html = '<div class="pcp-cur">' + conditionIcons(cur) + '<span class="now">现在</span>' +
      '<span class="pcp-nowcatch ' + nc.cls + '" title="' + esc(nc.why) + '">' + nc.text + '</span></div>';
    if (list.length === 1) html += '<small>需要 ' + conditionIcons(list[0]) + '</small>';
    else html += '<small>可出 ' + conditionIcons(formatCondList(list)) + '</small>';
    return html;
  }

  var targetBusy = false;
  var QUEST_TEXT = {
    'spiritomb': '捕获花岩怪（灵魂之塔）', 'rotom-tv': '旧宅电视事件', 'rotom-fan': '风扇洛托姆事件',
    'egg:636': '获得燃烧虫蛋', 'axew-nest': '集齐 10 个牙', 'rotom-wash': '洗衣机洛托姆', 'rotom-mow': '割草机洛托姆',
    'rotom-frost': '冰箱洛托姆', 'rotom-heat': '烤箱洛托姆'
  };
  function kindText(k) {
    return k === 'static' ? '定点' : k === 'egg' ? '蛋' : k === 'gift' ? '赠送' : k === 'honey' ? '蜂蜜树' : k === 'daily-spot' ? '每日稀有' : (k || '');
  }
  function questText(q) { return QUEST_TEXT[q] || q; }
  function needsText(n) {
    if (!n) return '';
    if (n === 'soul') return '108 个灵魂';
    if (n === 'axew-fang') return '10 个牙';
    return String(n);
  }
  function catchCell(r) {
    var c = r.catch;
    if (!c) return '';
    if (c.auto) return '<span class="bad">异色满仓转糖</span><br><small>异色已满 ' + ((c.owned && c.owned.shiny) || 0) + ' 只（普通/异色分开），闪光不保留</small>';
    if (c.dup && !c.auto) return '<span class="warn">异色满仓</span><br><small>自动捕获已关闭</small>';
    var pct = function (x) { return Math.round((x || 0) * 100); };
    if (c.okBase) return '<span class="ok">可抓</span><br><small>需 ' + pct(c.need) + '% · 基础 ' + pct(c.base) + '%</small>';
    if (c.okGold) {
      const active = captureFruit(c, saveData, summary);
      const state = active ? active + '生效中' : saveData?.items?.['golden-razz-berry'] > 0 ? '需金莓' : '需金莓（缺）';
      return '<span class="' + (active ? 'ok' : 'warn') + '">' + fruitIcons(state) + '</span><br><small>需 ' + pct(c.need) + '% · '+fruitIcons('金莓')+' ' + pct(c.gold) + '%</small>';
    }
    return '<span class="bad">不可抓</span><br><small>需 ' + pct(c.need) + '% · '+fruitIcons('金莓')+'仅 ' + pct(c.gold) + '%</small>';
  }

  function isCatchable(r) {
    var c = r.catch;
    return !!(c && !c.auto && (c.okBase || c.okGold));
  }

  function catchRate(r) {
    var c = r && r.catch;
    if (!c || c.auto) return null;
    var n = Math.max(Number(c.base) || 0, Number(c.gold) || 0);
    return n > 0 ? n : null;
  }

  function findTarget() {
    const q = (searchText || '').trim();
    if (!q) { progress('先在搜索框输入精灵名，再点“找未来闪”。'); return; }
    const berry = berryMode, allWeather = targetAllWeather;
    targetBusy = true;
    targetState = null;
    markRows = {};
    document.getElementById('pcp-nextbox').hidden = true;
    document.getElementById('pcp-wrap').innerHTML = '<div class="pcp-empty">正在查找未来闪光…</div>';
    paneStatus('pcp-foot', '');
    progress('正在搜索「' + q + '」（' + (berry ? '星桃果' : '无果') + ' + 蕉香果）…');
    return routeTask.run(async current => {
      try {
        const snapshot = await routeSnapshot();
        if (!current()) return;
        if (!snapshot) { targetBusy = false; renderTable(); progress('先读取普通冒险路线存档。'); return; }
        const { res } = await call('targetSearch', {
          save: snapshot.save, query: q,
          opts: { look: 1000, hours: 96, maxR: 60, budgetMs: 60000, maxMatches: 1000, berry: +berry, nanab: 1, compareBerries: true, allWeather: +allWeather }
        }, 180000);
        if (!current()) return;
        targetAllK = false;
        targetState = { query: q, res, berry, owner: ownerKey(snapshot.save), wildN: res.wildN };
        renderTarget();
      } catch (e) {
        if (current()) { targetBusy = false; renderTable(); progress('搜索失败：' + (e.message || e)); }
      } finally {
        if (current()) targetBusy = false;
      }
    });
  }

  function updateTargetDistances() {
    const base = targetState?.res?.wildN;
    if (!Number.isFinite(base) || !summary?.ok) return;
    const delta = Math.max(0, summary.wildN - base);
    document.querySelectorAll('#pcp-wrap [data-pcp-distance]').forEach(el => {
      const min = Math.max(0, Number(el.dataset.pcpDistance) - delta);
      const max = Math.max(min, Number(el.dataset.pcpMax || 0) - delta);
      el.textContent = min === max ? String(min) : min + '-' + max;
    });
  }

  function renderTarget() {
    var wrap = document.getElementById('pcp-wrap');
    if (!wrap || !targetState) return;
    var res = targetState.res;
    var nextBox = document.getElementById('pcp-nextbox');
    if (nextBox) nextBox.hidden = true;
    if (!res || !res.ok) {
      wrap.innerHTML = '<div class="pcp-empty">' + esc(res?.error || '没有结果') + '</div>';
      progress('搜索失败');
      renderFoot(0);
      return;
    }
    var notes = [];
    if ((res.wild || []).some(function (s) { return s.honey; })) notes.push('<b>甜甜蜜树</b><br>蜜树每天按巴黎日期轮换一个区域；下面的结果只统计今天正好轮到该区域的蜜树。其它区域轮换到当天再搜即可。蜜树遭遇同样占 1 次野生遭遇。');
    else if ((res.wild || []).some(function (s) { return s.daily; })) notes.push('<b>每日稀有刷新点</b><br>每天按巴黎日期轮换一个地点，只有当天轮到该地点才会出。');
    if (res.special && res.special.length) {
      notes.push('<b>特殊来源（定点/蛋/蜂蜜树本身不是普通路闪）</b><br>' + res.special.slice(0, 4).map(function (s) {
        return '<span'+tile.scene(s.ch,s.placeRaw)+'>第' + s.num + '章 ' + esc(s.chapter) + ' · ' + esc(s.place) + '</span>（' + kindText(s.kind) + (s.needs ? '，需 ' + conditionIcons(needsText(s.needs)) : '') + '）';
      }).join('<br>') + (res.special.length > 4 ? '<br>…共 ' + res.special.length + ' 处' : ''));
    }
    if (res.wild && res.wild.length) {
      notes.push('<b>野生来源</b><br>' + res.wild.slice(0, 4).map(function (s) {
        var state = s.locked ? '未解锁：' + (s.quests || []).map(questText).join('、') : (s.daily ? '每日稀有刷新点（按巴黎日期轮换）' : '');
        return '<span'+tile.scene(s.ch,s.placeRaw)+'>第' + s.num + '章 ' + esc(s.chapter) + ' · ' + esc(s.place) + '</span>（' + (state?esc(state):(s.weights||[]).map(habitatIcon).join('/')) + '）';
      }).join('<br>') + (res.wild.length > 4 ? '<br>…共 ' + res.wild.length + ' 处' : ''));
    }
    var allMatches = (res.matches || []).filter(function (m) {
      if (!rarityPick) return true;
      if (rarityPick === 'ultra') return isUltraRare(m);
      return !!(m.rarity && m.rarity.key === rarityPick);
    });
    var matches = catchOnly ? allMatches.filter(isCatchable) : allMatches;
    if (!matches.length && catchOnly && allMatches.length) {
      wrap.innerHTML = '<div class="pcp-note">' + notes.join('<br><br>') + (notes.length ? '<br><br>' : '') + '<b>只显示可抓：这 ' + allMatches.length + ' 个未来闪光都不满足（不可抓或满仓转糖）。</b><br>取消勾选“只看可抓”可查看全部。' + (res.timedOut ? '<br>（搜索达到时间预算，结果可能不完整。）' : '') + '</div>';
      progress('「' + (res.name || targetState.query) + '」：只看可抓 0 个（共 ' + allMatches.length + ' 个）');
      renderFoot(0);
      return;
    }
    if (!matches.length && rarityPick && (res.matches || []).length) {
      wrap.innerHTML = '<div class="pcp-note">' + notes.join('<br><br>') + (notes.length ? '<br><br>' : '') + '<b>没有稀有度为「' + esc((RARITY[rarityPick] && RARITY[rarityPick].zh) || rarityPick) + '」的结果。</b><br>把稀有度换成“全部稀有度”可查看全部。</div>';
      progress('「' + (res.name || targetState.query) + '」：稀有度筛选后没有结果');
      renderFoot(0);
      return;
    }
    if (!matches.length) {
      var tail;
      if (res.kind === 'honey') tail = '<b>蜂蜜树不是普通路闪序列。</b>蜂蜜树有自己的刷新机制，请按蜂蜜树规则刷；上面的地点只是它能出现的区域。';
      else if (res.kind === 'special') tail = '<b>它只通过上面的定点/蛋/赠送获取，不能作为普通路闪。</b>';
      else if (res.locked) tail = '<b>需要先完成前置：' + (res.wild[0].quests || []).map(questText).join('、') + '；解锁后才会进入野生池。</b>';
      else tail = '<b>未来 ' + (res.look || '') + ' 次路闪内没有排到「' + esc(res.name || targetState.query) + '」。</b>' + (res.timedOut ? '（搜索达到时间预算，结果可能不完整；可缩小地区或再试一次。）' : '可以继续等更后面，或先用上面的方式解锁。');
      wrap.innerHTML = '<div class="pcp-note">' + notes.join('<br><br>') + (notes.length ? '<br><br>' : '') + tail + '</div>';
      if (res.kind === 'honey') progress('「' + (res.name || targetState.query) + '」：蜂蜜树来源，见下方');
      else if (res.kind === 'special') progress('「' + (res.name || targetState.query) + '」：不是普通野生，见下方来源');
      else if (res.locked) progress('「' + (res.name || targetState.query) + '」：需要先完成前置');
      else progress('「' + (res.name || targetState.query) + '」：未来 ' + (res.look || '') + ' 次内没有排到');
      renderFoot(0);
      return;
    }
    var now = Date.now();
    var ks = Array.from(new Set(matches.map(m => m.k))).sort((a, b) => a - b);
    var shownKs = targetAllK ? ks : ks.slice(0, 10);
    var visibleKeys = new Set(shownKs);
    var rawLimited = matches.filter(m => visibleKeys.has(m.k));
    var shownCount = rawLimited.length;
    var mergeMap = {};
    var limited = [];
    rawLimited.forEach(function (m) {
      var key = [m.k, m.index, m.ch, m.region, m.placeRaw, m.id, m.level, m.nanab].join('|');
      var g = mergeMap[key];
      if (!g) {
        g = Object.assign({}, m, { rMin: m.r, rMax: m.r, dMin: m.distance, dMax: m.distance, count: 1, condList: [], condMap: {} });
        g.current = m.current || { phase: m.phase, weather: m.weather };
        mergeMap[key] = g;
        limited.push(g);
      } else {
        g.rMin = Math.min(g.rMin, m.r);
        g.rMax = Math.max(g.rMax, m.r);
        g.dMin = Math.min(g.dMin, m.distance);
        g.dMax = Math.max(g.dMax, m.distance);
        g.count++;
      }
      var ck = condText(m);
      if (!g.condMap[ck]) { g.condMap[ck] = 1; g.condList.push(ck); }
      if (m.start < g.start) {
        g.start = m.start; g.end = m.end;
        g.phase = m.phase; g.weather = m.weather;
      }
    });
    limited.sort(function (a, b) { return a.k - b.k || a.dMin - b.dMin || a.rMin - b.rMin; });
    var groupCount = {};
    var groupMin = {};
    limited.forEach(function (m) {
      groupCount[m.k] = (groupCount[m.k] || 0) + 1;
      groupMin[m.k] = groupMin[m.k] == null ? m.dMin : Math.min(groupMin[m.k], m.dMin);
    });
    var head = '<table class="pcp-table target"><thead><tr><th>第k次</th><th>当前剩</th><th>进入剩</th><th>章节</th><th>地点</th><th>条件</th><th>闪光</th><th>捕获</th></tr></thead><tbody>';
    var body = '';
    var lastK = null;
    markRows = {};
    limited.forEach(function (m) {
      if (m.k !== lastK) {
        lastK = m.k;
        body += '<tr class="pcp-grp"><td colspan="8">第 ' + m.k + ' 次路闪 · 当前还剩 <span data-pcp-distance="' + groupMin[m.k] + '">' + groupMin[m.k] + '</span> 次 · 共 ' + groupCount[m.k] + ' 处</td></tr>';
      }
      var dTxt = m.dMin === m.dMax ? String(m.dMin) : (m.dMin + '-' + m.dMax);
      var rTxt = entryRange(m);
      var title = '最近窗口（' + condText(m) + '）' + fmtWindow(m.start, m.end) + '；这是第 ' + m.k + ' 次路闪（搜索时还剩 ' + dTxt + ' 次），进本章时剩 ' + rTxt + ' 次' + (m.count > 1 ? '；合并了 ' + m.count + ' 条同类结果' : '');
      body += '<tr'+tile.scene(m.ch,m.placeRaw)+' title="' + esc(title) + '">' +
        '<td class="k">#' + m.k + markButton(m, targetState, m.index < summary?.wildN) + '</td>' +
        '<td class="r" data-pcp-distance="' + m.dMin + '" data-pcp-max="' + m.dMax + '">' + esc(dTxt) + '</td>' +
        '<td class="r">' + esc(rTxt) + '</td>' +
        '<td title="第' + (m.num || '') + '章 ' + esc(m.chapter) + '"><div class="ch-name">第' + (m.num || '') + '章 ' + esc(m.chapter) + '</div><small>' + esc(m.regionName || '') + '</small></td>' +
        '<td>' + esc(m.place) + (m.daily ? ' <i class="pcp-daily" title="每日稀有刷新点">每日</i>' : '') + eventTag(m) + '</td>' +
        '<td class="cond">' + condCell(m) + '</td>' +
        '<td class="mon">' + iconImg(m.id,'mc-inline',true)+monName(m) + ' <small>Lv.' + m.level + '</small></td>' +
        '<td>' + catchCell(m) + '<br>' + nanabTag(m) + '</td>' +
        '</tr>';
    });
    var targetNeedN = limited.filter(needsNanab).length;
    var targetHoneyN = limited.filter(function (x) { return !!x.honey; }).length;
    var targetAvoidN = limited.filter(function (x) { return nanabState(x) === 'avoid'; }).length;
    var bar = '<div class="pcp-targetbar"><span>最近 ' + shownKs.length + ' 次不同 k：' + shownKs.map(function (k) { return '#' + k; }).join('、') + (targetNeedN ? ' · 需蕉香果 ' + targetNeedN + ' 条' : '') + (targetAvoidN ? ' · 不吃蕉香果 ' + targetAvoidN + ' 条' : '') + (targetHoneyN ? ' · 甜甜蜜树 ' + targetHoneyN + ' 条' : '') +
      (matches.length > shownCount ? ' · 已省略 ' + (matches.length - shownCount) + ' 条更远结果' : '') + '</span>' +
      (ks.length > 10 ? '<button type="button" id="pcp-allk">' + (targetAllK ? '只看最近 10 次' : '显示全部 k') + '</button>' : '') + '</div>';
    var srcHtml = (res.timedOut ? '<div class="pcp-note">搜索达到时间预算，结果可能不完整；可缩小地区或再试一次。</div>' : '') +
      (notes.length ? '<details class="pcp-src"><summary>来源与前置</summary>' + notes.join('<br><br>') + '</details>' : '') + bar;
    var anyHtml = '';
    if (targetAllWeather && res.any && res.any.length) {
      anyHtml = '<details class="pcp-src"><summary>所有天气候选（合成） · ' + res.any.length + ' 条</summary><div class="pcp-note">下面只在对应天气池里成立，不是真实天气预报；用于确认哪些章节/地点在哪种天气下可能出「' + esc(res.name || targetState.query) + '」。</div>' +
        '<div class="pcp-anylist">' + res.any.map(function (m) {
          const wx=habitatIcon(m.weather),ph=habitatIcon(m.phase);
          return '<span'+tile.scene(m.ch,m.placeRaw,'pcp-anyitem')+'><span>'+iconImg(m.id,'mc-inline',true)+ esc(m.regionName + ' · 第' + m.num + '章 ' + m.chapter + ' · ' + m.place) + '</span> · ' + wx + ' · ' + ph + ' · #' + m.k + ' · ' + (isCatchable(m) ? '可抓' : '不可抓') + '</span>';
        }).join('') + '</div></details>';
    }
    wrap.innerHTML = srcHtml + head + body + '</tbody></table>' + anyHtml;
    updateTargetDistances();
    var allBtn = document.getElementById('pcp-allk');
    if (allBtn) allBtn.addEventListener('click', function () { targetAllK = !targetAllK; renderTarget(); });
    progress('「' + (res.name || targetState.query) + '」：显示 ' + limited.length + ' 个未来闪光' + (targetAllK ? '（全部 k）' : '（最近 10 次不同 k）') + (rarityPick ? ' · 稀有度：' + ((RARITY[rarityPick] && RARITY[rarityPick].zh) || rarityPick) : '') + (catchOnly ? ' · 只看可抓' : '') + (allMatches.length !== matches.length ? ' / 可抓共 ' + matches.length + ' 个' : '') + (targetNeedN ? ' · 需蕉香果 ' + targetNeedN + ' 条' : '') + (targetAvoidN ? ' · 不吃蕉香果 ' + targetAvoidN + ' 条' : '') + (targetHoneyN ? ' · 甜甜蜜树 ' + targetHoneyN + ' 条' : '') + (res.any && res.any.length ? ' · 全天气候选 ' + res.any.length + ' 条' : '') + (res.timedOut ? '；搜索达到时间预算，结果可能不完整' : ''));
    renderFoot(limited.length);
  }


  /* ---------------- 未来闪标记 ---------------- */

  function ownerKey(s) {
    return s?.trainer?.id == null ? '' : 'pcp-marks-v2:' + s.trainer.since + ':' + s.trainer.id;
  }
  function readMarks(key) {
    if (!key) return [];
    try {
      let raw = localStorage.getItem(key);
      // Earlier versions had one list for this site. Import it just once, keeping the original intact.
      const legacy = raw == null && !localStorage.getItem('pcp-marks-imported');
      if (legacy) raw = localStorage.getItem('pcp-marks-v1');
      const list = JSON.parse(raw || '[]');
      const items = Array.isArray(list) ? list.filter(x => x?.key && x.name).map(m => {
        if (!legacy) return m;
        const index = m.baseN + m.d - 1;
        return { ...m, index, legacy: true };
      }).filter(m => Number.isSafeInteger(m.index) && Number.isSafeInteger(m.baseN)).slice(-30) : [];
      if (legacy && raw) {
        localStorage.setItem(key, JSON.stringify(items));
        localStorage.setItem('pcp-marks-imported', key);
      }
      return items;
    } catch { return []; }
  }
  function saveMarks() {
    if (!marksKey || marksKey !== ownerKey(readSave())) return;
    try { localStorage.setItem(marksKey, JSON.stringify(marks)); }
    catch { progress('本机存储空间不足，标记只在本次页面有效。'); }
  }

  function entryRange(m) {
    const low=m.rMin ?? m.r ?? '?';
    return m.rMax==null||m.rMax===low ? String(low) : low+'-'+m.rMax;
  }
  function markButton(m, meta, late) {
    const key = [m.index, m.ch, m.region, m.placeRaw || m.place, m.id, m.level, m.nanab].join('|');
    markRows[key] = { m, meta };
    const prior=marks.find(x=>x.key===key),on=!!prior;
    if(prior&&meta?.owner===marksKey&&prior.r===m.rMin&&m.rMax!=null&&prior.rMax!==m.rMax){
      prior.rMax=m.rMax;saveMarks();
    }
    const blocked = !on && (late || !Number.isSafeInteger(m.index) || !meta?.owner);
    const title = on ? '取消标记' : blocked ? '这次已赶不上，请重新计算' : '标记' + m.name + '，剩余 50 次内提醒用果';
    return '<button type="button" class="pcp-mark-btn' + (on ? ' on' : '') +
      '" aria-pressed="' + on + '" data-mk="' + esc(key) + '" title="' + esc(title) +
      '" aria-label="' + esc(title) + '"' + (blocked ? ' disabled' : '') + '>' + (on ? '★' : '☆') + '</button>';
  }
  function unmark(key) {
    marks = marks.filter(m => m.key !== key);
    saveMarks();
    renderMarks();
    syncMarkButtons();
  }
  function toggleMark(key) {
    const s = readSave(), entry = markRows[key];
    if (!entry || marksKey !== ownerKey(s) || entry.meta.owner !== marksKey) {
      progress('存档已切换，请重新计算。'); return;
    }
    if (marks.some(m => m.key === key)) { unmark(key); return; }
    const {m, meta} = entry, cur = wildCounter(s);
    if (cur == null || cur < meta.wildN || cur > m.index || (meta === planMeta && stale)) {
      progress('目标位置或章节已变化，请重新计算。'); return;
    }
    // An encounter can only yield one chosen route. Keep marks for other wild indices.
    marks = marks.filter(x => x.index !== m.index);
    marks.push({
      key, id:m.id, name:m.name, rarity:m.rarity, level:m.level, k:m.k, index:m.index,
      baseN:meta.wildN, r:m.rMin ?? m.r, rMax:m.rMax, berry:meta.berry, needsStar:m.needsStar,
      roll:m.roll, nanab:m.nanab, region:m.region, regionName:m.regionName,
      capture:m.catch && {best:m.catch.best, dup:m.catch.dup, base:m.catch.base, maxRoll:m.catch.maxRoll},
      ch:m.ch, placeRaw:m.placeRaw, num:m.num, chapter:m.chapter, place:m.place, phase:m.phase, weather:m.weather
    });
    if (marks.length > 30) marks.shift();
    saveMarks();
    renderMarks(s);
    syncMarkButtons();
  }
  function syncMarkButtons() {
    const keys = new Set(marks.map(m => m.key));
    document.querySelectorAll('#pcp-dest .pcp-mark-btn').forEach(b => {
      const on = keys.has(b.dataset.mk);
      const entry = markRows[b.dataset.mk];
      b.textContent = on ? '★' : '☆';
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? '取消标记' : '标记' + (entry?.m.name || '') + '，剩余 50 次内提醒用果';
      b.setAttribute('aria-label', b.title);
    });
  }

  let lastTrack = '';
  function renderMarks(s = readSave(), pollOnly = false) {
    const hud = document.getElementById('pcp-hud');
    if (!hud) return;
    const key = ownerKey(s);
    if (marksKey !== key) {
      marksKey = key;
      marks = readMarks(key);
      marksOpen = false;
      lastTrack = '';
    } else if (pollOnly && !marks.length) return;
    const cur = wildCounter(s), now = Date.now();
    const live = summary?.ok && ownerKey(saveData) === key ? summary : null;
    const infos = marks.map(m => trackShiny(m, cur, s, live, now));
    infos.sort((a,b) => {
      const rank = it => it.remain === 0 ? 2 : it.invalid ? 1 : 0;
      return rank(a)-rank(b) || a.remain-b.remain;
    });
    const stamp = JSON.stringify(infos.map(i => [i.m.key,i.m.rMax,i.remain,i.invalid,i.note,i.alert]));
    if (pollOnly && stamp === lastTrack) return;
    lastTrack = stamp;
    const first = infos[0];
    const banner = document.getElementById('pcp-tracking');
    const alert = document.getElementById('pcp-hud-berry');
    const name = document.getElementById('pcp-hud-name');
    const remain = document.getElementById('pcp-hud-remain');
    const sprite = document.getElementById('pcp-hud-sprite');
    const nb = document.getElementById('pcp-hud-n');
    const tg = document.getElementById('pcp-hud-toggle');
    const list = document.getElementById('pcp-hud-list');
    const count = i => i.remain == null ? '等待读取' : i.remain > 0 ? '还需 ' + i.remain + ' 次' : '已到 / 已过';
    const urgent = first?.alert || '';
    if (alert.textContent !== urgent) alert.textContent = urgent;
    alert.hidden = !urgent;
    hud.classList.toggle('needs-fruit', !!urgent);
    hud.classList.toggle('has-marks', !!first);
    banner.hidden = !first;
    banner.classList.toggle('urgent', !!urgent);
    tg.hidden = !first;
    nb.hidden = infos.length < 2;
    name.textContent = first ? first.m.name + (first.invalid ? ' ⚠' : '') : '暂无标记';
    remain.textContent = first ? count(first) : '点 ☆ 标记未来闪';
    const src = first && iconFor(first.m.id, true);
    sprite.style.cssText = src || '';
    sprite.hidden = !src;
    list.hidden = !first || !marksOpen;
    if (!first) {
      list.replaceChildren(); banner.replaceChildren(); marksOpen = false;
      return;
    }
    const dest = m => [m.regionName, '第' + (m.num || '?') + '章 ' + (m.chapter || ''), m.place].filter(Boolean).join(' · ');
    const m = first.m;
    if (!document.getElementById('pcp-track-name')) banner.innerHTML = '<div><b id="pcp-track-name"></b><span id="pcp-track-place"></span><small id="pcp-track-fruit"></small></div><button type="button" title="取消当前标记" aria-label="取消当前标记">×</button>';
    document.getElementById('pcp-track-name').textContent = '★ ' + m.name + ' · ' + count(first);
    updateIndicator(document.getElementById('pcp-track-place'),esc(dest(m)) + ' · ' + conditionIcons(condText(m)));
    updateIndicator(document.getElementById('pcp-track-fruit'),fruitIcons(first.note));
    banner.querySelector('button').dataset.mk = m.key;
    nb.textContent = '共 ' + infos.length + ' 只';
    tg.textContent = marksOpen ? '▴' : '▾';
    tg.title = marksOpen ? '收起全部标记' : '展开全部标记';
    if (!marksOpen) { list.replaceChildren(); return; }
    list.innerHTML = '<div class="pcp-hud-list-head"><span>已标记 ' + infos.length + ' 只</span><span>最近目标优先</span></div>' + infos.map(it => {
      const x = it.m;
      return '<div'+tile.scene(x.ch,x.placeRaw,'pcp-mark-item')+'>' + iconImg(x.id, 'pcp-mark-icon', true) +
        '<div class="pcp-mark-body"><b>' + monName(x) + ' Lv.' + esc(x.level ?? '?') + '</b> <span>' + esc(count(it)) + '</span>' +
        '<small>' + esc(dest(x)) + '</small><small>第 ' + esc(x.k) + ' 次路闪 · ' + conditionIcons(condText(x)) + ' · 进章时剩 ' + esc(entryRange(x)) + ' 次</small>' +
        '<small class="' + (it.invalid || it.alert ? 'warn' : '') + '">' + fruitIcons(it.note) + '</small></div>' +
        '<button type="button" class="pcp-mark-del" data-mk="' + esc(x.key) + '" title="取消标记">×</button></div>';
    }).join('');
    placeHudList();
  }

  /* ---------------- special encounters ---------------- */

  function localParts(t) {
    var d = new Date(t);
    return {
      month: ('0' + (d.getMonth() + 1)).slice(-2),
      day: ('0' + d.getDate()).slice(-2),
      weekday: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()],
      hour: ('0' + d.getHours()).slice(-2),
      minute: ('0' + d.getMinutes()).slice(-2)
    };
  }

  function specialCondition(c) {
    var parts = [];
    if (c.skies && c.skies.length) parts.push(c.skies.map(function (k) { return WEATHER[k] || k; }).join('/'));
    if (c.day && c.night) parts.push('白天或夜晚');
    else if (c.day) parts.push('白天');
    else if (c.night) parts.push('夜晚');
    return parts.join(' · ');
  }

  function specialWindows(c) {
    var list = c.windows || [];
    if (!list.length) {
      return '<span class="none">未来 ' + specialState.hours + ' 小时内没有同时满足天气/时段的整点（这个组合很苛刻）</span>';
    }
    var now = Date.now();
    var days = [], byDay = {};
    list.forEach(function (w) {
      var p = localParts(w.start);
      var key = p.month + '-' + p.day;
      var day = byDay[key];
      if (!day) {
        day = byDay[key] = { key: key, weekday: p.weekday || '', hours: [] };
        days.push(day);
      }
      day.hours.push({ p: p, w: w });
    });
    var out = ['<div class="pcp-sp-count">共 ' + list.length + ' 个整点（设备本地时间；游戏每整点换天气）</div>'];
    days.forEach(function (day) {
      var chips = day.hours.map(function (h) {
        var live = now >= h.w.start && now < h.w.end;
        var label = (WEATHER[h.w.weather] || h.w.weather || '') + (h.w.phase ? ' · ' + h.w.phase : '');
        var icon = WEATHER_ICON[h.w.weather] || PHASE_ICON[h.w.phase] || '•';
        return '<span class="pcp-sp-hour' + (live ? ' now' : '') + '" title="' + esc(label) + '">' +
          '<b>' + esc(h.p.hour) + ':00</b><i>' + icon + '</i>' +
          (live ? '<em>现在</em>' : '') + '</span>';
      }).join('');
      out.push('<div class="pcp-sp-day"><span class="pcp-sp-date">' + esc(day.key + ' ' + day.weekday) + '</span>' +
        '<span class="pcp-sp-hours">' + chips + '</span></div>');
    });
    return out.join('');
  }

  function setSpecialStatus(text) {
    var el = document.getElementById('pcp-sp-status');
    if (el) el.textContent = text || '';
  }

  function computeSpecial() {
    return specialTask.run(async current => {
      const save = readSave(), hours = specialHours;
      try {
        if (!save) throw new Error('没有找到本地存档，请先进入游戏。');
        setSpecialStatus('正在启动离线引擎…');
        await bootEngine();
        if (!current()) return;
        setSpecialStatus('正在按游戏时段推演未来 ' + Math.round(hours / 24) + ' 天的天气窗口…');
        const { res } = await call('special', { save, opts: { hours } }, 60000);
        if (current()) specialState = res;
      } catch (e) {
        if (current()) specialState = { ok: false, error: '推演失败：' + (e.message || e) };
      } finally {
        if (current()) { setSpecialStatus(''); renderSpecial(); }
      }
    });
  }

  function renderSpecial() {
    var wrap = document.getElementById('pcp-spwrap');
    var foot = document.getElementById('pcp-spfoot');
    if (!wrap) return;
    var res = specialState;
    if (!res) {
      wrap.innerHTML = '<div class="pcp-empty">点“刷新时间窗”读取一次性特殊相遇。</div>';
      if (foot) foot.textContent = '';
      return;
    }
    if (!res.ok) {
      wrap.innerHTML = '<div class="pcp-empty">' + esc(res.error || '不可用') + '</div>';
      if (foot) foot.textContent = '';
      return;
    }
    var items = [];
    (res.statics || []).forEach(function (c) { items.push({ c: c, extra: false }); });
    (res.extras || []).forEach(function (c) { items.push({ c: c, extra: true }); });
    var feteHtml = '';
    if (res.fete200 && res.fete200.open && res.fete200.regions && res.fete200.regions.length) {
      var leftH = Math.max(0, Math.floor((res.fete200.msLeft || 0) / 3600000));
      var leftText = leftH >= 24 ? ('剩余 ' + Math.floor(leftH / 24) + ' 天 ' + (leftH % 24) + ' 小时') : ('剩余 ' + leftH + ' 小时');
      var fCards = res.fete200.regions.map(function (r) {
        var st = r.state, mon = st === 'got' ? (r.got || r.draw) : r.draw;
        var tag = st === 'got' ? '<span class="pcp-fete-tag got">已领取</span>' :
          st === 'ready' ? '<span class="pcp-fete-tag ready">可领取</span>' :
          '<span class="pcp-fete-tag locked">待通关</span>';
        var nextText = st !== 'got' && r.next && r.next.length
          ? '<div class="pcp-fete-next">若先闪首位 → ' + esc(r.next.map(function (x) { return x.name; }).join(' / ')) + '</div>' : '';
        return '<div class="pcp-fete-card ' + esc(st) + '"' + (mon ? tile.style(mon.id) : '') + '>' +
          '<div class="pcp-fete-top"><b>' + esc(r.regionName) + '</b>' + tag + '</div>' +
          (mon ? '<div class="pcp-fete-mon">' + iconImg(mon.id, 'mc-art', true) + '<span>' + esc(mon.name) + ' ★</span></div>' : '<div class="pcp-fete-mon"><span>暂无候选</span></div>') +
          nextText + '</div>';
      }).join('');
      feteHtml = '<section class="pcp-fete"><div class="pcp-fete-head"><b>20 万庆典异色</b><span>' + esc(leftText) + '</span></div>' +
        '<div class="pcp-fete-note">按当前异色图鉴顺位预测每地区领取目标（优先未解锁异色图鉴）。领取前若先拿到首位，会自动顺延至下一位。</div>' +
        '<div class="pcp-fete-grid">' + fCards + '</div></section>';
    }
    if (!items.length && !feteHtml) {
      wrap.innerHTML = '<div class="pcp-empty">没有找到带天气条件的一次性特殊相遇。</div>';
      if (foot) foot.textContent = '';
      return;
    }
    wrap.innerHTML = feteHtml + items.map(function (it) {
      var c = it.c;
      var meta = [];
      var reg = c.region && (c.region.zh || c.region.name) || REGION[c.region] || c.region || '';
      if (reg) meta.push(reg);
      if (c.chapter) meta.push('第 ' + c.chapter + ' 章 ' + (c.chapterZh || c.chapterName || ''));
      if (c.place) meta.push(c.placeZh || c.place);
      if (c.level) meta.push('Lv.' + c.level);
      var cond = specialCondition(c);
      var need = c.requirement ? ('前置：' + c.requirement) : (c.need ? ('条件：' + c.need) : '');
      var q = String(c.name || '').replace(/[（(].*$/, '');
      var done = !!c.done;
      var locked = !!c.locked;
      return '<div class="pcp-sp-card' + (done ? ' done' : '') + '">' +
        '<button type="button" data-special aria-expanded="false"'+tile.scene(c.chapter,c.place,'pcp-sp-title')+'>'+iconImg(c.id,'mc-art',false)+monName(c)+
        '<small>' + (it.extra ? '<span class="pcp-sp-tag extra">稀有天气野生</span>' : '<span class="pcp-sp-tag">一次性定点</span>') +
        (done ? '<span class="pcp-sp-done">已完成</span>' : (locked ? '<span class="pcp-sp-done">前置未完成</span>' : '')) + '</small></button><div hidden>' +
        '<div class="pcp-sp-meta">' + esc(meta.join(' · ')) + (cond ? ' · ' + esc(cond) : '') + '</div>' +
        (need ? '<div class="pcp-sp-need">' + esc(need) + '</div>' : '') +
        (c.text ? '<div class="pcp-sp-meta">' + esc(c.text) + '</div>' : '') +
        (done ? '<div class="pcp-sp-wins"><span class="none">这次一次性相遇已经完成，不会再次触发；若该地点有野生池，下方会单独列出。</span></div>' :
          (locked ? '<div class="pcp-sp-wins"><span class="none">前置还没完成：' + esc(c.need || '先捕捉前置精灵') + '</span></div>' :
            '<div class="pcp-sp-wins">' + specialWindows(c) + '</div>' +
            (it.extra ? '<button class="pcp-sp-go" type="button" data-sp-name="' + esc(q) + '">找刷取窗口</button>' : ''))) +
        '</div></div>';
    }).join('');
    if (foot) foot.textContent = '一次性定点只在首次满足条件时生成；错过不会重来。时间按设备本地时区显示（按游戏时段和天气推演），窗口是“开始–结束（不含结束分钟）”。';
  }

  function shinyDexOwned(id) {
    if(summary?.shinyIds)return shinySet.has(+id);
    var d = saveData && saveData.dex && saveData.dex[id];
    return !!(d === true || (d && (d.shiny > 0 || d.s > 0)));
  }
  function renderNextBox() {
    var box = document.getElementById('pcp-nextbox');
    if (!box) return;
    var oldBody = box.querySelector('.pcp-next-btns');
    var keepNext = oldBody ? (oldBody.scrollTop || 0) : 0;
    if (targetState || !rows.length) { box.hidden = true; box.innerHTML = ''; return; }
    var seen = {}, list = [];
    const timing = planTiming(planMeta, summary);
    rows.forEach(function (r) {
      if (!r || r.id == null) return;
      if (!timing.visible(r)) return;
      var cur = seen[r.id];
      if (!cur) {
        cur = seen[r.id] = { id: r.id, finalId:r.finalId, name: r.name, finalName: r.finalName, finalRarity: r.finalRarity, count: 0, catchable: false, rate: null };
        list.push(cur);
      }
      cur.count++;
      if (!cur.catchable && isCatchable(r)) cur.catchable = true;
      var cr = catchRate(r);
      if (cr != null && (cur.rate == null || cr > cur.rate)) cur.rate = cr;
    });
    if (nextCatchOnly) list = list.filter(function (x) { return x.catchable; });
    if (nextRareOnly) list = list.filter(function (x) {
      var k = x.finalRarity && x.finalRarity.key;
      return !x.finalRarity || k === 'rare' || k === 'uncommon';
    });
    if(nextAbsent){
      const held=new Set(summary?.heldShiny||saveData?.mons?.filter(m=>m.shiny&&!m.lent).map(m=>m.id));
      list=list.filter(x=>shinyDexOwned(x.id)&&!held.has(+x.id));
    }
    function rank(x) {
      var k = x.finalRarity && x.finalRarity.key;
      return k === 'unique' ? 5 : k === 'legendary' ? 4 : k === 'rare' ? 3 : k === 'uncommon' ? 2 : 1;
    }
    function byName(a, b) { return String(a.finalName || a.name).localeCompare(String(b.finalName || b.name)); }
    list.sort(function (a, b) {
      var oa = shinyDexOwned(a.id) ? 1 : 0, ob = shinyDexOwned(b.id) ? 1 : 0;
      if (oa !== ob) return oa - ob;
      if (nextCatchSort) {
        var ra = a.rate == null ? 1 : a.rate, rb = b.rate == null ? 1 : b.rate;
        if (ra !== rb) return ra - rb;
      }
      // 超稀有（含整条进化家族）永远排在最前，不受捕捉率/名称影响。
      var ua = isUltraRare(a), ub = isUltraRare(b);
      if (ua !== ub) return ua ? -1 : 1;
      return (rank(b) - rank(a)) || byName(a, b);
    });
    var btns = list.map(function (x) {
      var label = x.finalName || x.name;
      var same = !x.finalName || x.finalName === x.name;
      var lock = !shinyDexOwned(x.id) ? '<span class="pcp-next-lock">未解锁</span>' : '';
      return '<button type="button" class="pcp-next-btn" data-next-name="' + esc(x.name) + '" title="下次闪光可能刷到 ' + esc(x.name) + (same ? '' : '（最终形态 ' + esc(label) + '）') + '；点击只看它的刷取地点">' +
        iconImg(x.id,'mc-inline',true)+(same||!x.finalId?'':'→'+iconImg(x.finalId,'mc-inline',true))+monName({ id: x.id, rarity: x.finalRarity }, label) +
        (same ? '' : ' <small>' + esc(x.name) + '</small>') + lock + '</button>';
    }).join('');
    var note = '按异色图鉴排序：未解锁的排前面；再按捕捉率从低到高（可关闭）、超稀有、稀有度和名称排序。右侧标“未解锁”的还没有异色图鉴。';
    box.classList.toggle('min', !!nextMin);
    const nextHtml = '<div class="pcp-next-head"><b>下次闪光可刷取</b><span>' + list.length + ' 种精灵</span>' +
      '<span class="pcp-next-filters">'+filterBtn('next-absent','已解锁但未拥有',nextAbsent,'按实际遇到的异色形态筛选')+
      filterBtn('next-catch','只看可抓',nextCatchOnly)+filterBtn('next-rare','只看稀有/少见最终形态',nextRareOnly)+
      filterBtn('next-catchsort','捕捉率从低到高',nextCatchSort)+'</span>'+
      '<button type="button" class="pcp-next-min" id="pcp-next-min" title="' + (nextMin ? '展开下次闪光可刷取' : '收起下次闪光可刷取') + '">' + (nextMin ? '展开' : '收起') + '</button></div>' +
      '<div class="pcp-next-body">' +
      '<div class="pcp-next-btns">' + btns + '</div>' +
      '<div class="pcp-next-note">' + note + '</div></div>';
    box.hidden=false;
    updateIndicator(box,nextHtml);
    const nextBody=box.querySelector('.pcp-next-btns');
    if(nextBody&&keepNext&&nextBody!==oldBody)nextBody.scrollTop=keepNext;
  }

  function megaKey(s){
    if(megaKey.last===s&&megaKey.key)return megaKey.key;
    megaKey.last=s;
    return megaKey.key=JSON.stringify([s?.trainer?.id,s?.trainer?.since,s?.mega,s?.under?.stoneDry,s?.under?.opened?.[4],s?.tower?.top,s?.tower?.best?.floor,s?.tower?.prev?.floor,s?.under?.slots?.map(t=>t.mons?.map(m=>[m.id,m.rank,m.shiny])),s?.pension?.mons?.map(t=>[t.mon?.id,t.mon?.rank,t.mon?.shiny]),s?.adv?.gifts,s?.adv?.unlocked,s?.mons?.filter(m=>m.rank).map(m=>[m.id,m.rank,m.shiny]),s?.stats?.battles]);
  }
  function computeMega() {
    if (megaBusy) return;
    megaBusy = true;
    var st = document.getElementById('pcp-mg-status');
    if (st) st.textContent = '正在读取 Mega 数据…';
    var btn = document.getElementById('pcp-mg-run');
    if (btn) btn.disabled = true;
    (async function () {
      try {
        const save=readSave();megaStamp=megaKey(save);
        await bootEngine();var res = await call('mega', {save}, 20000);
        if(megaStamp!==megaKey(readSave())) {megaBusy=false;btn.disabled=false;megaStamp=null;return;}
        megaState = (res && res.type === 'mega' && res.res) ? res.res : { ok: false, error: '引擎没有返回 Mega 数据。' };
      } catch (e) {
        megaState = { ok: false, error: (e && e.message) || String(e) };
      }
      megaBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = '重新读取'; }
      renderMega();
    })();
  }

  function renderMega() {
    var wrap = document.getElementById('pcp-mgwrap');
    var foot = document.getElementById('pcp-mgfoot');
    var st = document.getElementById('pcp-mg-status');
    if (!wrap) return;
    if (!megaState) {
      wrap.innerHTML = '<div class="pcp-empty">还没有读取 Mega 数据。</div>';
      if (foot) foot.textContent = '';
      return;
    }
    if (!megaState.ok) {
      wrap.innerHTML = '<div class="pcp-empty"><span class="bad">' + esc(megaState.error || '读取失败') + '</span></div>';
      if (st) st.textContent = '';
      return;
    }
    if (st) st.textContent = '';
    var html = '<div class="pcp-note">' + esc(megaState.note || '') + '</div>';
    html += '<div class="mg-grid">';
    const q=document.getElementById('mg-search').value.trim().toLowerCase(),missing=document.getElementById('mg-missing').checked;
    let matches=0;
    megaState.gems.forEach(function (g) {
      const title=g.name+'石'+(g.key.endsWith('-x')?' X':g.key.endsWith('-y')?' Y':'');
      if((missing&&g.owned?.every(Boolean))||q&&!(g.key+' '+title+' '+g.base+' '+g.mega).toLowerCase().includes(q))return;
      matches++;
      const remaining=g.remaining?.map((r,i)=>'<b class="mg-forecast '+(g.owned[i]?'got':'')+'">'+(i?'★ 异色':'普通')+' '+esc(r)+'</b>').join('')||'';
      const note=(g.cool?'冷却还需 '+g.cool+' 场战斗 ':'')+(g.gift||'');
      var srcs = (g.sources && g.sources.length) ? g.sources : [{ kind: '', text: '游戏数据里没有找到来源。' }];
      const background=iconFor(g.mega,false)||iconFor(g.base,false);
      html+='<article class="mg-card"><span class="mg-art" aria-hidden="true" style="'+background+'"></span>'+
        '<header><strong>'+esc(title)+'</strong><small>#'+esc(g.base)+' · '+esc(g.key)+'</small></header>'+
        '<div class="mg-count">'+remaining+'</div>'+(note?'<div class="mg-extra">'+esc(note)+'</div>':'')+
        srcs.map(s=>'<div class="mg-way">'+(s.kind?'<span class="pcp-mg-kind">'+esc(s.kind)+'</span>':'')+esc(s.text||'')+'</div>').join('')+'</article>';
    });
    html+='</div>';
    if(!matches)html+='<div class="pcp-empty">没有匹配的普通 Mega 石。</div>';
    if (!q && !missing && megaState.legend && megaState.legend.length) {
      html += '<div class="pcp-note"><b>传说团体战形态</b>　' + megaState.legend.map(x=>esc(x.name)).join('、') + '。这些形态不进入普通 Mega 石奖池。</div>';
    }
    wrap.innerHTML = html;
    if (foot) foot.textContent = '显示 '+matches+' / ' + megaState.gems.length + ' 颗普通 Mega 石 · 初始异色率 ' + (Math.round((megaState.shinyFirst || 0) * 1000) / 10) + '% · 数据来自当前游戏脚本';
  }

  function eventTag(r) {
    if (!r) return '';
    var out = [];
    if (r.horde) out.push('<i class="pcp-ev horde" title="五群遭遇：一次野生计数里出 5 只，闪光可能在其中任意一只；只占 1 次遭遇计数">5群</i>');
    if (r.honey) out.push('<i class="pcp-ev honey" title="甜甜蜜树：该区域今天会混入蜜树稀有池，仍然占 1 次野生遭遇">甜甜蜜树</i>');
    else if (r.town) out.push('<i class="pcp-ev town" title="城镇 ? 格：有概率出现稀有宝可梦，仍然占 1 次野生遭遇">城镇相遇</i>');
    else if (r.phenom) out.push('<i class="pcp-ev phenom" title="合众奇遇：能出宝可梦的形态才占 1 次野生遭遇；当前章节已按存档真实节点剔除道具形态">合众奇遇</i>');
    return out.join('');
  }

  /* ---------------- 图鉴 ---------------- */
  function paneStatus(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text || '';
  }

  async function computeDex(force) {
    if (dexBusy) return;
    var save = readSave();
    if (!save) { paneStatus('pcp-dx-status', '还没读到本地存档，稍后再试。'); return; }
    const epoch = saveEpoch;
    dexBusy = true;
    if (force) dexState = null;
    paneStatus('pcp-dx-status', '正在读图鉴…');
    try {
      await bootEngine();
      var res = await call('dex', { save: save }, 25000);
      if (epoch !== saveEpoch) return;
      if (!res || res.type !== 'dex' || !res.res || !res.res.ok) throw new Error((res && res.res && res.res.error) || '图鉴读取失败');
      dexState = res.res;
      var sel = document.getElementById('pcp-dx-region');
      if (sel) {
        var cur = sel.value;
        var opts = '<option value="">全部地区</option>';
        (dexState.regions || []).forEach(function (r) {
          opts += '<option value="' + esc(r.key) + '">' + esc(REGION[r.key] || r.key) + '</option>';
        });
        sel.innerHTML = opts;
        sel.value = cur && dexState.regions.some(function (r) { return r.key === cur; }) ? cur : '';
        dexRegion = sel.value;
      }
      renderDex();
      paneStatus('pcp-dx-status', '');
    } catch (e) {
      if (epoch === saveEpoch) paneStatus('pcp-dx-status', '图鉴读取失败：' + ((e && e.message) || e));
    } finally {
      dexBusy = false;
      if (epoch !== saveEpoch && saveData && openTabs.dex) computeDex();
    }
  }

  function renderDex() {
    var wrap = document.getElementById('pcp-dxwrap');
    if (!wrap || !dexState) return;
    renderDexBonus();
    var list = (dexState.rows || []).slice();
    if (dexRegion) list = list.filter(function (r) { return r.region === dexRegion; });
    var q = dexQuery.toLowerCase();
    if (q) list = list.filter(function (r) {
      return String(r.id).indexOf(q) >= 0 || String(r.num).indexOf(q) >= 0 || String(r.name || '').toLowerCase().indexOf(q) >= 0;
    });
    if (dexFilter === 'missing') list = list.filter(function (r) { return !r.shiny; });
    else if (dexFilter === 'caught') list = list.filter(function (r) { return r.normal; });
    else if (dexFilter === 'shiny') list = list.filter(function (r) { return r.shiny; });
    if(dexAbsent) list=list.filter(r=>dexFilter==='caught'?r.normal&&!r.held:r.shiny&&!r.heldShiny);
    list.sort((a,b)=>{
      const diff=dexOrder==='auto'?Number(a.shiny)-Number(b.shiny):(dexValue(a,dexOrder)-dexValue(b,dexOrder))*(dexDesc?-1:1);
      return diff||a.id-b.id;
    });
    collection(wrap,list,dexTile);
    var foot = document.getElementById('pcp-dxfoot');
    if (foot) {
      foot.textContent = '全图鉴 ' + dexState.total + ' · 已捕获 ' + dexState.caught + ' · 异色记录（按形态） ' + dexState.shiny +
        ' · 符合筛选 ' + list.length + ' 条' + (dexRegion ? '（' + (REGION[dexRegion] || dexRegion) + '）' : '');
    }
  }

  function renderDexBonus() {
    var el = document.getElementById('pcp-dx-bonus');
    if (!el) return;
    var regions = (dexState.regions || []).filter(function (r) { return r && r.shiny && r.shiny.all; });
    if (!regions.length) { el.innerHTML = ''; return; }
    var list = regions;
    var html = '<div class="pcp-dx-bonus-h"><b>异色图鉴加成</b><span>每 10% 区域异色图鉴 +2%，上限 +20%</span></div><div class="pcp-dx-bonus-row">';
    list.forEach(function (r) {
      var b = r.shiny;
      var pct = (b.bonus * 100);
      var pctText = pct > 0 ? '+' + (Math.round(pct * 10) / 10) + '%' : '0%';
      var needText = b.step >= b.steps ? '已满' : '距下一档 ' + b.need + ' 只';
      var bar = Math.max(0, Math.min(100, b.all ? (b.n / b.all) * 100 : 0));
      html += '<div class="pcp-dx-bonus-card' + (b.step >= b.steps ? ' max' : '') + (dexRegion === r.key ? ' on' : '') + '"'+tile.style(0,r.key)+' data-dx-card="' + esc(r.key) + '" title="点一下只看这个地区，再点取消">' +
        '<div class="nm">' + esc(REGION[r.key] || r.key) + '</div>' +
        '<div class="cnt">' + b.n + ' / ' + b.all + '</div>' +
        '<div class="bonus">' + pctText + ' 异色加成</div>' +
        '<div class="need">' + esc(needText) + '</div>' +
        '<div class="bar"><i style="width:' + bar.toFixed(1) + '%"></i></div>' +
        '</div>';
    });
    html += '</div>';
    el.innerHTML = html;
  }

  /* ---------------- 性格 / 宝可方块 ---------------- */
  var PB_STATS = ['atk', 'def', 'spa', 'spd', 'spe'];
  function pbPlanText(b) {
    if (!b) return '无可行方案';
    if (b.kind === 'direct') return '直接喂 ' + b.color + ' 颗彩色（' + b.totalBp + ' BP）';
    return '彩虹 ' + b.rainbow + ' 颗 → 彩色 ' + b.color + ' 颗（' + b.totalBp + ' BP）';
  }
  function renderPbPickers() {
    var likeEl = document.getElementById('pcp-ts-like');
    var badEl = document.getElementById('pcp-ts-bad');
    var modeEl = document.getElementById('pcp-ts-mode');
    if (likeEl) likeEl.innerHTML = PB_STATS.map(function (k) {
      return '<button type="button" data-pb-like="' + k + '" class="' + (pbLike === k ? 'on like' : '') + '">+' + (STAT_ZH[k] || k) + '</button>';
    }).join('');
    if (badEl) badEl.innerHTML = PB_STATS.map(function (k) {
      return '<button type="button" data-pb-hate="' + k + '" class="' + (pbHate === k ? 'on bad' : '') + '">-' + (STAT_ZH[k] || k) + '</button>';
    }).join('');
    if (modeEl) modeEl.querySelectorAll('[data-pbmode]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-pbmode') === pbMode);
    });
    var hint = document.getElementById('pcp-ts-hint');
    if (hint) hint.textContent = pbMode === 'exact' ? '精确 = 正面和负面都要正确，命中更少' : '实用 = 负面正确即可，正面任意';
  }
  function renderPbPicked() {
    var el = document.getElementById('pcp-ts-picked');
    if (!el) return;
    var r = null;
    if (pokeblockState && pokeblockState.rows) {
      r = pokeblockState.rows.filter(function (x) { return String(x.uid) === String(pbMonUid); })[0] || null;
    }
    if (pbIgnoreFinished && r?.finished) r = null;
    el.innerHTML = r ? ('已选：<b>' + monName(r) + ' Lv.' + r.level + '</b> · ' + paintNature(esc(r.tasteText))) : '未选择宝可梦';
  }
  function pbFilteredRows() {
    return ((pokeblockState && pokeblockState.rows) || []).filter(function (r) {
      if (pbQuery && !pbMatch(r, pbQuery)) return false;
      if (pbIgnoreFinished && r.finished) return false;
      if (pbShinyOnly && !r.shiny) return false;
      if (pbLegendOnly && !r.legendary) return false;
      return true;
    });
  }
  function pbMatch(row, q) {
    if (!q) return true;
    if (/^\d+$/.test(q)) {
      var n = String(row.num || row.id);
      return n === String(+q) || n.indexOf(String(+q)) === 0;
    }
    return String(row.name || '').toLowerCase().indexOf(q.toLowerCase()) >= 0;
  }
  function computePokeblock(detail = false) {
    return pbTask.run(async current => {
      const save = readSave();
      const opts = { like: pbLike, hate: pbHate, mode: pbMode, uid: pbMonUid };
      const status = text => paneStatus('pcp-ts-status', text);
      if (!opts.hate) return status('先在“负面”里选一个属性。');
      if (opts.mode === 'exact' && !opts.like) return status('精确模式还要在“正面”里选一个属性。');
      if (opts.like === opts.hate) return status('正面和负面不能是同一个属性。');
      if (!save) return status('还没读到本地存档，稍后再试。');
      opts.detailOnly = detail && save === pbSnapshot && !!pokeblockState &&
        ['mode','like','hate'].every(key => opts[key] === pokeblockState[key]);
      status(opts.detailOnly ? '正在计算所选宝可梦…' : '正在读取宝可方块库存与队伍口味…');
      try {
        await bootEngine();
        if (!current()) return;
        const { res } = await call('pokeblock', { save, opts }, 30000);
        if (!current()) return;
        if (!res?.ok) throw new Error(res?.error || '性格读取失败');
        pbMonUid = String(res.detail?.uid ?? '');
        if (opts.detailOnly) {
          pokeblockState.detail = res.detail;
          renderPbPicked();
          renderPokeblockDetail();
        } else {
          pbSnapshot = save;
          pokeblockState = res;
          renderPokeblock();
        }
        status('');
      } catch (e) {
        if (current()) status('性格读取失败：' + (e.message || e));
      }
    });
  }
  function renderPokeblock() {
    if (!pokeblockState) return;
    renderPbPickers();
    renderPbPicked();
    var sum = document.getElementById('pcp-ts-summary');
    if (sum) {
      var inv = pokeblockState.inventory || { colors: {}, rainbow: 0, bp: 0 };
      var cards = '<div class="pcp-ts-card">彩虹 <b>' + inv.rainbow + '</b></div>';
      PB_STATS.forEach(function (k) {
        cards += '<div class="pcp-ts-card">' + (STAT_ZH[k] || k) + '块 <b>' + ((inv.colors && inv.colors[k]) || 0) + '</b></div>';
      });
      sum.innerHTML = cards;globalThis.PCPHub.stock(sum,document.getElementById('pcp-ts-bp'),inv.bp);
    }
    var filtered = pbFilteredRows();
    var wrap = document.getElementById('pcp-tswrap');
    if (wrap) {
      collection(wrap,filtered,r=>
        '<button type="button" data-pb-uid="'+esc(r.uid)+'" aria-pressed="'+(pbMonUid===r.uid)+'" class="mc-tile"'+tile.style(r.id)+'>'+
        tile.top(r.id)+iconImg(r.id,'mc-art',!!r.shiny)+'<span class="mc-name">'+monName(r)+(r.shiny?' ★':'')+'</span>'+
        '<small>'+paintNature(esc(r.tasteText||r.nature||'未喂'))+'</small>'+
        '<span class="mc-hit'+(r.current?' good':'')+'">'+(r.current?'当前命中':'当前未命中')+'</span>'+
        '<small>'+(r.hit?'第 '+r.hit.step+' 颗彩虹 · '+esc(r.hit.nature):'200 颗内未命中')+'</small>'+
        (r.best?'<small>培养 · '+paintNature(esc(pbPlanText(r.best)))+'</small>':'')+'</button>'
      ,'mc-natures');
    }
    var foot = document.getElementById('pcp-tsfoot');
    if (foot) {
      var total = (pokeblockState.counts && pokeblockState.counts.mons) || 0;
      var shown = filtered.length;
      foot.textContent = (shown === total ? '共 ' : '显示 ' + shown + ' / 共 ') + total + ' 只，已喂方块 ' + ((pokeblockState.counts && pokeblockState.counts.valid) || 0) + ' 只 · 点卡片查看彩虹方块命中与培养方案。';
    }
    renderPokeblockDetail();
  }
  function pbMilestoneText(m) {
    if (!m) return '';
    var parts = [];
    if (m.p15 != null) parts.push('15% 第 ' + m.p15 + ' 颗');
    if (m.p18 != null) parts.push('18% 第 ' + m.p18 + ' 颗');
    if (m.p20 != null) parts.push('20% 第 ' + m.p20 + ' 颗');
    return parts.join(' · ');
  }
  function renderPokeblockDetail() {
    var el = document.getElementById('pcp-ts-detail');
    if (!el) return;
    var d = pokeblockState && pokeblockState.detail;
    if (!d || (pbIgnoreFinished && pokeblockState.rows.some(r=>r.uid===d.uid && r.finished))) { el.innerHTML = ''; return; }
    var html = '<div class="pcp-ts-plan"><b>' + monName(d) + ' Lv.' + d.level + '</b> · ' + esc(d.tasteText) + ' · ' + esc(d.nature || '') + '<br>';
    html += '目标：' + (d.mode === 'exact' ? '负面 -' : '只要求负面 -') + (STAT_ZH[d.hate] || d.hate) +
      (d.mode === 'exact' ? '，正面 +' + (STAT_ZH[d.like] || d.like) : '') + '<br>';
    if (d.current) html += '当前口味已符合目标。<br>';
    if (d.hits && d.hits.length) {
      html += '未来命中：' + d.hits.map(function (h) {
        return '第 ' + h.step + ' 颗（' + esc(h.nature || '?') + '：+' + (STAT_ZH[h.like] || h.like || '?') + ' / -' + (STAT_ZH[h.hate] || h.hate) + '）';
      }).join('；') + '<br>';
    } else {
      html += '未来 200 颗彩虹方块内没有命中目标性格。<br>';
    }
    if (d.bestBp) html += '正面堆到 +20%：' + esc(pbPlanText(d.bestBp)) + (pbMilestoneText(d.bestBp.milestones) ? ' · ' + esc(pbMilestoneText(d.bestBp.milestones)) : '') + '<br>';
    html += '</div>';
    el.innerHTML = paintNature(html);
  }

  function renderTable() {
    var wrap = document.getElementById('pcp-wrap');
    if (!wrap) return;
    const keepTop=wrap.scrollTop,keepLeft=wrap.scrollLeft;
    if (targetState) { renderTarget(); return; }
    if (targetBusy) return;
    if (!rows.length) {
      renderNextBox();
      wrap._table=null;
      wrap.innerHTML = '<div class="pcp-empty">' + (computing ? '计算中…' : '还没有结果，点“计算”。') + '</div>';
      renderFoot();
      return;
    }
    renderNextBox();
    var q = searchText.toLowerCase();
    const timing = planTiming(planMeta, summary);
    const distNow = timing.distance;
    var list = rows.filter(function (r) {
      if (rarityPick) {
        if (rarityPick === 'ultra') { if (!isUltraRare(r)) return false; }
        else if (!r.rarity || r.rarity.key !== rarityPick) return false;
      }
      if (catchOnly && !isCatchable(r)) return false;
      if (!timing.visible(r, showLate)) return false;
      if (!q) return true;
      return (r.name + ' ' + r.place + ' ' + r.chapter + ' ' + ((r.condList && r.condList.length) ? r.condList.join(' ') : condText(r))).toLowerCase().indexOf(q) >= 0;
    });
    list.sort(function (a, b) { return (a.town ? 1 : 0) - (b.town ? 1 : 0) || timing.remaining(a) - timing.remaining(b) || a.ch - b.ch || a.start - b.start; });
    var mergeMap = {};
    var merged = [];
    list.forEach(function (r) {
      var lr = timing.remaining(r);
      var key = [r.ch, r.region, r.placeRaw, r.id, r.level, r.nanab].join('|');
      var g = mergeMap[key];
      if (!g) {
        g = Object.assign({}, r, { rMin: lr, rMax: lr, condList: [], condMap: {}, liveR: lr });
        g.current = r.current || { phase: r.phase, weather: r.weather };
        mergeMap[key] = g;
        merged.push(g);
      } else {
        g.rMin = Math.min(g.rMin, lr);
        g.rMax = Math.max(g.rMax, lr);
      }
      g.liveR = g.rMin;
      var ck = condText(r);
      if (!g.condMap[ck]) { g.condMap[ck] = 1; g.condList.push(ck); }
      if (r.start < g.start) {
        g.start = r.start; g.end = r.end;
        g.phase = r.phase; g.weather = r.weather;
      }
    });
    list = merged;
    list.sort(function (a, b) { return (a.town ? 1 : 0) - (b.town ? 1 : 0) || a.rMin - b.rMin || a.ch - b.ch || a.start - b.start; });
    var shown = list.slice(0, MAX_ROWS);
    var now = Date.now();
    var head = '<table class="pcp-table"><colgroup><col class="c-r"><col class="c-ch"><col class="c-place"><col class="c-cond"><col class="c-mon"><col class="c-catch"></colgroup><thead><tr><th>剩余</th><th>章节</th><th>地点</th><th>条件</th><th>闪光</th><th>捕获</th></tr></thead><tbody>';
    markRows = {};
    const rowHTML = shown.map(function (r) {
      var rTxt = entryRange(r);
      var late = planMeta && distNow != null && r.rMin > distNow;
      var catchTxt = catchCell(r);
      var title = '最近窗口（' + condText(r) + '）' + fmtWindow(r.start, r.end) + (late ? '；本次闪光只剩 ' + distNow + ' 次，赶不上这个节点' : (planMeta ? '；等倒计时到 ' + rTxt + ' 再进本章' : '')) + (r.evo ? '；该等级可进化，实际有概率是进化型（捕获率更低）' : '');
      return '<tr'+tile.scene(r.ch,r.placeRaw,late?'late':'')+' title="' + esc(title) + '">' +
        '<td class="r">' + esc(rTxt) + markButton({...r, index:planMeta.index, k:1}, planMeta, late || stale) + '</td>' +
        '<td><div class="ch-name">第' + (r.num || '') + '章 ' + esc(r.chapter) + '</div><small>' + esc(r.regionName || '') + '</small></td>' +
        '<td>' + esc(r.place) + eventTag(r) + '</td>' +
        '<td class="cond">' + condCell(r) + '</td>' +
        '<td class="mon">' + iconImg(r.id,'mc-inline',true)+monName(r) + ' <small>Lv.' + r.level + (r.evo ? ' · 可进化' : '') + '</small></td>' +
        '<td>' + catchTxt + '<br>' + nanabTag(r) + '</td>' +
        '</tr>';
    });
    const more=list.length-shown.length;
    const current=wrap._table;
    if(current&&current.node===wrap.firstElementChild&&current.rows.length===rowHTML.length&&current.more===more){
      const children=current.node.tBodies[0].rows;
      for(let i=0;i<rowHTML.length;i++)if(current.rows[i]!==rowHTML[i])children[i].outerHTML=rowHTML[i];
      current.rows=rowHTML;
    }else{
      wrap.innerHTML=head+rowHTML.join('')+'</tbody></table>'+(more?'<div class="pcp-empty">还有 '+more+' 条，用搜索缩小范围。</div>':'');
      wrap._table={node:wrap.firstElementChild,rows:rowHTML,more};
      wrap.scrollTop=keepTop;wrap.scrollLeft=keepLeft;
    }
    renderFoot(list.length);
  }

  function renderFoot(total) {
    var el = document.getElementById('pcp-foot');
    if (!el) return;
    if(!planMeta||targetState)el._snapshot=null;
    if (targetState) { el.textContent = '未来闪搜索：' + targetState.query + (targetState.res && targetState.res.matches ? ' · 找到 ' + targetState.res.matches.length + ' 个' : ''); return; }
    if (!planMeta) { el.textContent = ''; return; }
    var live = planTiming(planMeta, summary).distance;
    var liveTxt = (live != null && live !== planMeta.distance) ? '（已实时扣减 ' + Math.max(0, planMeta.distance - live) + '）' : '';
    var phenomTxt = (planMeta.phenomItems && planMeta.phenomItems.length) ? ' · 本区现象道具 ' + planMeta.phenomItems.length + ' 个不占遭遇' : '';
    updateIndicator(el,fruitIcons((planMeta.berry ? '【星桃果方案】' : '【无星桃果】') + '  表中“剩余”为进章时的目标次数，悬浮条显示实际倒计时。同一次闪光可改选目标。索引 ' + planMeta.index + ' · 当前计数 ' + ((summary && summary.ok) ? summary.wildN : planMeta.wildN) + ' · 显示 ' + (total == null ? rows.length : total) + ' / ' + rows.length + ' 条' + liveTxt + phenomTxt));
  }

  function fmtWindow(start, end) {
    var d = new Date(start), e = new Date(end);
    var p = function (n) { return String(n).padStart(2, '0'); };
    const day = x => (x.getMonth() + 1) + '/' + x.getDate() + ' ';
    const time = x => p(x.getHours()) + ':' + p(x.getMinutes());
    return day(d) + time(d) + '–' + (d.toDateString() === e.toDateString() ? '' : day(e)) + time(e);
  }

  /* ---------------- boot / polling ---------------- */

  function attachUI() {
    if (document.getElementById('pcp-hud')) return;
    buildUI();
  }

  function poll() {
    if (document.hidden) return;
    const s = readSave();
    const ui=document.getElementById('pcp-panel'),atHome=ui?.classList.contains('hub-at-home');
    if(ui&&!ui.hidden){
      if(atHome)hub?.profile(s);
      if(openTabs.offline)offPanel?.refresh();
    }
    renderMarks(s, true);
    syncOwner(s);
    if (!s) {
      if (saveData || summary) clearSummary('没有找到本地存档，请先进入游戏。');
      return;
    }


    if(!ui?.hidden&&!atHome){

      if(openTabs.skills)ui.refreshSkills(s);
      if(openTabs.family)familyPanel.refresh();
      if(openTabs.friends&&Date.now()-friendsAt>5000){friendsAt=Date.now();friendsPanel.refresh()}
      if(openTabs.casino&&Date.now()-casinoAt>1300){casinoAt=Date.now();casinoPanel.refresh()}
      if(openTabs.trade&&Date.now()-tradeAt>2000){tradeAt=Date.now();tradePanel.refresh()}
      if(openTabs.mine&&Date.now()-mineAt>950){mineAt=Date.now();minePanel.refresh()}
      if(openTabs.mega&&!megaBusy&&megaStamp!==megaKey(s))computeMega();
    }
    if ((openTabs.eggs || openTabs.tower || openTabs.training) && !ui?.hidden && !atHome) {
      growthPanel.poll(s, openTabs.eggs ? 'eggs' : openTabs.tower ? 'tower' : 'training');
    }
    if (summaryPending || routeTask.busy || Date.now() < retryAt) return;
    if (summary && Date.now() - lastSummaryAt < 15000) {
      if (s === saveData) return;
      const a = s.adv, prev = saveData.adv;
      if (!trainerChanged(s, saveData) && wildCounter(s) === wildCounter(saveData) && a.chapter === prev.chapter &&
          s.buffs?.shiny?.until === saveData.buffs?.shiny?.until && s.buffs?.rare?.until === saveData.buffs?.rare?.until &&
          s.items?.['starf-berry'] === saveData.items?.['starf-berry'] && s.items?.['nanab-berry'] === saveData.items?.['nanab-berry'] &&
          s.items?.['golden-razz-berry'] === saveData.items?.['golden-razz-berry'] &&
          s.buffs?.capture?.key === saveData.buffs?.capture?.key && s.buffs?.capture?.until === saveData.buffs?.capture?.until &&
          a.unlocked === prev.unlocked && a.node === prev.node &&
          !!a.battle === !!prev.battle && ['event', 'zone', 'league', 'tower'].every(k => !!a[k] === !!prev[k])) return;
    }
    refreshSummary(s);
  }

  var pollTimer = null;
  function schedulePoll() {
    clearTimeout(pollTimer);
    var ui = document.getElementById('pcp-panel');
    var idle = (!ui || ui.hidden) && !marks.length;
    pollTimer = setTimeout(pollLoop, idle ? 2000 : 500);
  }
  function pollLoop() {
    poll();
    schedulePoll();
  }
  function init() {
    if (!document.body) { setTimeout(init, 300); return; }
    attachUI();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); schedulePoll(); } });
    pollLoop();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

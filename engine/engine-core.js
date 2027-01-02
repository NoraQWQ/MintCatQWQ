// Register the local module only on the dedicated offline sandbox page.
// Other contexts (including the static user script) initialize it normally.
(function(load){
  if(Array.isArray(globalThis.PCPWorkerParts)&&typeof document!=='undefined'&&document.currentScript?.hasAttribute('data-offline-module'))
    globalThis.PCPWorkerParts.push('('+load.toString()+')();');
  else load();
})(function(){
/* PokeCatch Route-Shiny Planner - offline engine core.
 *
 * Runs a private copy of the game bundle in a stubbed environment (no DOM, no
 * storage, no network) so encounters can be predicted with the game's own code.
 * Nothing here touches the live page; the page's save is passed in as data.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PCCEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* pokeblock.js is loaded as a separate sandbox script and expects PCC.rng /
   * PCC.util to exist at parse time. Seed those here; pokeblock() below only
   * mutates them, so the module's captured references stay valid. */
  if (typeof window !== 'undefined') {
    window.PCC = window.PCC || {};
    window.PCC.rng = window.PCC.rng || {
      hasTrainer: function () { return false; },
      roll: function () { return 0; }
    };
    window.PCC.util = window.PCC.util || {
      arr: function (v) { return Array.isArray(v) ? v : (v == null ? [] : [v]); }
    };
  }

  function getRuntime() {
    if (globalThis.PCPGameRuntime) return globalThis.PCPGameRuntime;
    if (typeof require === 'function') return require('./game-runtime.js');
    throw new Error('缺少共享运行时 game-runtime.js');
  }
  function clone(v) {
    return typeof v === 'string' ? JSON.parse(v) : getRuntime().clone(v);
  }
  function boot(src, langSrc, frozenAt, extra) {
    return getRuntime().bootGame(src, Object.assign({
      langSrc: langSrc || null,
      frozenAt: frozenAt,
      userAgent: 'PCCPlanEngine',
      requireStory: true,
      slotName: '__pccSlot',
    }, extra || null));
  }

  function seedOf(ns) {
    try { return ns.CONFIG.SHINY_RATE; } catch (e) { return null; }
  }

  function summary(booted, save, opts) {
    var ns = booted.ns, G = ns.Game, S = ns.STORY;
    var state = clone(save);
    var out = { ok: false };
    var tr = function (s) { try { return ns._t ? ns._t(s) : s; } catch (e) { return s; } };
    try {
      G.sandbox(state, function () {
        // Daily spots use Game.time (not Game.now); make it follow the simulated clock.
        try { G.time = function () { return G.now(); }; } catch (e) {}
        var adv = G.S.adv;
        if (!adv) { out = { ok: false, error: '存档里没有冒险进度。' }; return; }
        if (adv.event || adv.zone || adv.league || adv.tower) {
          out = { ok: false, error: '请先回到普通冒险路线。', special: true };
          return;
        }
        var region = S.regionOf(adv.chapter);
        if (!region || !region.key) { out = { ok: false, error: '找不到当前章节的地区。' }; return; }
        var wildN = Number.isFinite(G.S.wildN) ? G.S.wildN : Math.max(0, Math.floor(Number(G.S.stats && G.S.stats.battles) || 0));
        var battle = adv.battle;
        var shinyNow = false;
        try { shinyNow = !!(battle && battle.kind === 'wild' && !battle.roam && (battle.enemies || []).some(function (m) { return m && m.shiny && m.wk === wildN - 1; })); } catch (e) {}
        var rate = G.shinyRate(region.key);
        var berry = ns.CONFIG.BUFF_BERRIES && ns.CONFIG.BUFF_BERRIES['starf-berry'];
        var berryMult = berry && berry.mult > 1 ? berry.mult : 1;
        var berryRate = Math.min(1, rate * berryMult);
        // Both modes use the same deterministic roll at a given wild index.
        var I = null, IB = null, baseRoll, berryRoll;
        for (var idx = wildN; idx < wildN + 400000; idx++) {
          var roll = G.fixedRoll('wild', idx);
          if (IB == null && roll < berryRate) { IB = idx; berryRoll = roll; }
          if (roll < rate) { I = idx; baseRoll = roll; break; }
        }
        var buff = null;
        try { buff = G.buff('shiny'); } catch (e) {}
        var berryActive = !!(buff && buff.key === 'starf-berry');
        var berryMinutes = berryActive ? Math.max(0, Math.ceil((buff.until - G.now()) / 60000)) : 0;
        var berryStock = 0;
        try { berryStock = G.itemCount('starf-berry'); } catch (e) {}
        var rareCfg = ns.CONFIG.BUFF_BERRIES && ns.CONFIG.BUFF_BERRIES['nanab-berry'];
        var rareMult = rareCfg && rareCfg.mult > 1 ? rareCfg.mult : 1;
        var rareBuff = null;
        try { rareBuff = G.buff('rare'); } catch (e) {}
        var rareActive = !!(rareBuff && rareBuff.key === 'nanab-berry');
        var rareMinutes = rareActive ? Math.max(0, Math.ceil((rareBuff.until - G.now()) / 60000)) : 0;
        var rareStock = 0;
        try { rareStock = G.itemCount('nanab-berry'); } catch (e) {}
        var chapters = [];
        var last = Math.max(Number(adv.chapter) || 0, Math.min(Number(adv.unlocked) || 0, S.CHAPTERS.length - 1));
        var rates = new Map([[region.key, rate]]);
        for (var ch = 0; ch <= last; ch++) {
          var reg = S.regionOf(ch);
          if (!reg) continue;
          if (!rates.has(reg.key)) rates.set(reg.key, G.shinyRate(reg.key));
          var nums = S.chaptersOf(reg.key);
          chapters.push({
            ch: ch, region: reg ? reg.key : 'kanto', num: nums.indexOf(ch) + 1,
            name: tr(S.CHAPTERS[ch].name), raw: S.CHAPTERS[ch].name,
            shiny: I != null && baseRoll < rates.get(reg.key),
            shinyBerry: IB != null && berryRoll < Math.min(1, rates.get(reg.key) * berryMult)
          });
        }
        var names;
        if (!opts?.compact) {
          names = {};
          for (var did in G.DEX) {
            if (!G.DEX[did]) continue;
            names[did] = ns.I18N_DATA?.['zh-Hans']?.pokemon?.[did]?.[0] || G.DEX[did].name || String(did);
          }
        }
        out = {
          ok: true, wildN: wildN, shinyNow: shinyNow, names: names,
          shinyIds: [...getRuntime().shinyDexIndex(ns, G.S.dex||{}).keys()],
          heldShiny: G.ownedMons().filter(m=>m.shiny&&!m.lent).map(m=>m.id),
          index: I, distance: I == null ? null : I - wildN + 1,
          berryIndex: IB, berryDistance: IB == null ? null : IB - wildN + 1,
          berryRate: berryRate, berryMult: berryMult, berryActive: berryActive,
          berryMinutes: berryMinutes, berryStock: berryStock,
          rareMult: rareMult, rareActive: rareActive, rareMinutes: rareMinutes, rareStock: rareStock,
          buffMin: Number(ns.CONFIG.BUFF_MIN) || 60, buffStack: Number(ns.CONFIG.BUFF_STACK) || 8,
          chapter: adv.chapter, region: region.key, rate: rate,
          ...(opts?.berryRates ? {
            regionRates: Object.fromEntries(rates),
            razzMult: Number(ns.CONFIG.BUFF_BERRIES?.['razz-berry']?.mult) || 1
          } : {}),
          room: (function () { try { return G.hasRoom(); } catch (e) { return true; } })(),
          chapters: chapters
        };
      });
    } finally {}
    return out;
  }

  // “超稀有”是叠加档：不改变 Game.tierOf 原本的稀有度，只在展示/筛选中多挂一个标记。
  // 含洛托姆五种形态；ID 与游戏图鉴一致。
  var ULTRA_RARE = {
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

  function rarityOf(ns, id) {
    try {
      var t = ns.Game.tierOf(id);
      if (!t) return null;
      var out = { key: t.key, label: t.label, color: t.color };
      if (ULTRA_RARE[id]) out.ultra = true;
      return out;
    } catch (e) { return null; }
  }

  /* 蕉香果三态：需=目标本身是稀有档；不吃=目标非稀有，但同地点同时段有稀有档（吃果会稀释目标）；不需=两者都不是。 */
  function nanabHint(ns, node, id, phase, weather) {
    var r = rarityOf(ns, id);
    if (!r) return 'neutral';
    if (r.key === 'rare') return 'need';
    var key = node && (node.habitat || (node.name && node.areas && node.areas.length ? node.name + '|' + node.areas.join('+') : null));
    var tab = key && ns.HABITATS && ns.HABITATS[key];
    if (!tab || typeof tab !== 'object') return 'neutral';
    var merged = {};
    function use(k) {
      if (!k || !tab[k] || typeof tab[k] !== 'object') return;
      for (var sid in tab[k]) {
        if (!/^\d+$/.test(sid)) continue;
        var w = Number(tab[k][sid]);
        if (w > 0) merged[sid] = w;
        else delete merged[sid];
      }
    }
    use('base');
    use(phase);
    use(weather);
    for (var wid in merged) {
      if (+wid === +id) continue;
      var o = rarityOf(ns, +wid);
      if (o && o.key === 'rare') return 'avoid';
    }
    return 'neutral';
  }

  function catchInfo(ns, G, enemy, index, regionKey) {
    var C = ns.CONFIG || {};
    var dex = (G.DEX && (G.DEX[enemy.id] || G.DEX[Math.floor(enemy.id / 100)])) || {};
    var cr = Number(dex.captureRate) || 0;
    var bonus = Number(C.CAPTURE_BONUS) || 0.6;
    var cap = Number(C.CAPTURE_MAX) || 0.6;
    var berries = C.BUFF_BERRIES || {};
    var goldMul = berries['golden-razz-berry'] && berries['golden-razz-berry'].mult > 1 ? berries['golden-razz-berry'].mult : 1.5;
    var raw = cr * bonus / 255;
    var base = Math.min(cap, raw);
    var gold = Math.min(cap * goldMul, raw * goldMul);
    var rolls = [0, 1, 2, 3].map(function (i) { return G.fixedRoll('wildcatch', index, i); });
    var maxRoll = Math.max.apply(null, rolls);
    var need = Math.pow(maxRoll, 4);
    function pass(p) { return p > 0 && Math.pow(p, 0.25) > maxRoll; }
    var dup = false;
    try { dup = G.isDup(enemy, regionKey); } catch (e) {}
    var auto = !!dup && !(G.S.adv && G.S.adv.capture && G.S.adv.capture.on === false);
    var okBase = pass(base), okGold = pass(gold);
    var best = auto ? 'dup' : okBase ? 'base' : okGold ? 'gold' : 'none';
    var stock = { gold: 0 };
    try { stock.gold = G.itemCount('golden-razz-berry'); } catch (e) {}
    var owned = { normal: 0, shiny: 0 };
    try {
      var coll = G.collection(regionKey) || [];
      var fam = G.candyFamily(enemy.id);
      coll.forEach(function (m) {
        if (G.candyFamily(m.id) !== fam) return;
        if (m.shiny) owned.shiny++; else owned.normal++;
      });
    } catch (e) {}
    return {
      need: need, maxRoll: maxRoll, base: base, razz: 0, gold: gold, prob: base,
      dup: dup, auto: auto, okBase: okBase, okRazz: false, okGold: okGold,
      ok: best !== 'none', best: best, stock: stock, owned: owned, rolls: rolls
    };
  }

  // Advance the simulated clock and apply the selected scenario to the private
  // copy only. A forecast describes taking the berries at encounter time.
  function berryScenario(ns, opts) {
    const G = ns.Game;
    const mult = ns.CONFIG.BUFF_BERRIES?.['starf-berry']?.mult;
    const berryMult = mult > 1 ? mult : 1;
    const useBerry = !!opts.berry && berryMult > 1;
    const duration = (Number(ns.CONFIG.BUFF_MIN) || 60) * 60000;
    function applyAt(time, rare = opts.nanab) {
      const buffs = G.S.buffs || (G.S.buffs = {});
      const until = time + duration;
      if (useBerry) buffs.shiny = { key: 'starf-berry', until };
      else if (buffs.shiny?.key === 'starf-berry') delete buffs.shiny;
      if (rare) buffs.rare = { key: 'nanab-berry', until };
      else if (rare === false && buffs.rare?.key === 'nanab-berry') delete buffs.rare;
    }
    return { berryMult, useBerry, applyAt };
  }

  // Cache phases once per forecast. Weather still depends on the individual node.
  function forecastSlots(ns, now, hours) {
    const G = ns.Game, D = ns.DAYTIME, W = ns.WEATHER;
    const hour = 3600000;
    const duration = Number(ns.CONFIG.WEATHER?.SLOT_MS) || hour;
    const slotMs = Number.isFinite(duration) && duration >= 60000 ? duration : hour;
    const first = Math.floor(now / slotMs) * slotMs;
    const slots = [], phases = new Map();
    const stop = first + hours * hour;
    // Short searches may still need a chapter build for a phase outside the window.
    for (let t = first; t < stop || (phases.size < 3 && t < first + 72 * hour); t += slotMs) {
      const clock = Math.min(t + slotMs - 1, Math.max(now, t + 60000));
      G.setClock(clock);
      const phase = D.phase().key;
      if (!phases.has(phase)) phases.set(phase, clock);
      if (t < stop) slots.push({ start: t, end: Math.min(t + slotMs, stop), clock, phase });
    }
    G.setClock(now);
    function forNode(node, requiredPhase) {
      const combos = new Map();
      for (const slot of slots) {
        if (requiredPhase && slot.phase !== requiredPhase) continue;
        G.setClock(slot.clock);
        const weather = W.current(node) || 'none';
        const key = slot.phase + '|' + weather;
        const prev = combos.get(key);
        // Keep the nearest continuous interval. A later repeat after a gap is
        // another window, even if its weather and phase have the same names.
        if (!prev) combos.set(key, { ...slot, weather });
        else if (prev.end === slot.start) prev.end = slot.end;
      }
      return combos;
    }
    return { forNode, phaseStart: phase => phases.get(phase) ?? now };
  }

  // Replay the same route node in the offline simulation, with the wild roll held fixed.
  function simulateEncounter(booted, applyAt, ch, nodes, ni, idx, clock, forceWx, rare) {
    const { env, ns } = booted, { Game: G, Adventure: A, WEATHER: W } = ns;
    G.setClock(clock);
    applyAt(clock, rare);
    if (forceWx !== undefined) { try { W.force(forceWx || 'clear'); } catch {} }
    Object.assign(G.S.adv, { chapter: ch, nodes, node: ni, battle: null, pending: null });
    G.S.wildN = idx;
    env?.setRandom?.(() => 0);
    try {
      for (let k = 0; k < 4; k++) {
        const ev = A.step().find(e => e.type === 'battleStart' && e.kind === 'wild');
        if (!ev) continue;
        const group = ev.enemies?.filter(Boolean) || [];
        const enemy = group.find(x => x.shiny) || ev.enemy || group[0];
        if (!enemy) continue;
        if (group.length > 1) enemy.__pccHorde = group.length;
        try { delete enemy.status; delete enemy.confused; delete enemy.sleep; } catch {}
        return enemy;
      }
    } catch {} finally {
      env?.setRandom?.(null);
      if (forceWx !== undefined) { try { W.force(null); } catch {} }
    }
    return null;
  }

  function fruitInfo(booted, opts, applyAt, ch, nodes, ni, idx, combo, enemy, region) {
    const { ns } = booted;
    if (!opts.compareBerries || !opts.nanab) {
      return { nanab: nanabHint(ns, nodes[ni], enemy.id, combo.phase, combo.weather) };
    }
    const roll = ns.Game.fixedRoll('wild', idx);
    const needsStar = roll >= ns.Game.shinyRate(region);
    const without = simulateEncounter(booted, applyAt, ch, nodes, ni, idx, combo.clock, undefined, false);
    applyAt(combo.clock);
    const nanab = !without ? 'unknown' :
      without.shiny && without.id === enemy.id && without.level === enemy.level ? 'neutral' : 'need';
    return { nanab, needsStar, roll };
  }

  function plan(booted, save, opts) {
    opts = opts || {};
    var ns = booted.ns, G = ns.Game, A = ns.Adventure, S = ns.STORY, W = ns.WEATHER, D = ns.DAYTIME;
    // Each chapter gets its own mutable state from the shared immutable snapshot.
    var state = clone(save);
    var env = booted.env;
    var t0 = Date.now();
    function zhName(id) {
      try { return ns.I18N_DATA['zh-Hans'].pokemon[id][0]; } catch (e) { return (G.DEX[id] && G.DEX[id].name) || String(id); }
    }
    function tr(s) { try { return ns._t ? ns._t(s) : s; } catch (e) { return s; } }
    var REGION_ZH = { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯', alola: '阿罗拉', galar: '伽勒尔', paldea: '帕底亚' };
    var result = { ok: false };
    try {
      if (env && env.setRandom) env.setRandom(function () { return 0; });
      G.sandbox(state, function () {
        // Daily spots use Game.time (not Game.now); make it follow the simulated clock.
        try { G.time = function () { return G.now(); }; } catch (e) {}
        var adv = G.S.adv;
        if (!adv) { result = { ok: false, error: '存档里没有冒险进度。' }; return; }
        if (adv.event || adv.zone || adv.league || adv.tower) {
          result = { ok: false, error: '请先回到普通冒险路线。' };
          return;
        }
        var region = S.regionOf(adv.chapter);
        if (!region || !region.key) { result = { ok: false, error: '找不到当前章节的地区。' }; return; }
        var wildN = Number.isFinite(G.S.wildN) ? G.S.wildN : Math.max(0, Math.floor(Number(G.S.stats && G.S.stats.battles) || 0));
        const { berryMult, useBerry, applyAt } = berryScenario(ns, opts);
        applyAt(G.now());
        function rateFor(key) {
          var r = G.shinyRate(key);
          return useBerry ? Math.min(1, r * berryMult) : r;
        }
        function scanIdx(rate) {
          var idx = wildN;
          for (var n = 0; n < 400000; n++, idx++) if (G.fixedRoll('wild', idx) < rate) return idx;
          return null;
        }
        var I = scanIdx(rateFor(region.key));
        if (I == null) { result = { ok: false, error: '找不到下一次闪光。' }; return; }
        var dist = I - wildN + 1;
        var now = G.now ? G.now() : Date.now();
        var finalCache = {};
        function finalOf(id) {
          if (finalCache[id]) return finalCache[id];
          var leaves = [];
          (function walk(x, depth) {
            var kids = [];
            try { kids = (ns.EVOLUTIONS[x] || []).filter(function (e) { return e && e.to != null; }); } catch (e) {}
            if (!kids.length || depth > 5) { leaves.push(x); return; }
            kids.forEach(function (e) { walk(e.to, depth + 1); });
          })(id, 0);
          if (!leaves.length) leaves = [id];
          var best = null, bestRank = -1;
          leaves.forEach(function (fid) {
            var rr = rarityOf(ns, fid);
            var rank = !rr ? 0 : rr.key === 'unique' ? 5 : rr.key === 'legendary' ? 4 : rr.key === 'rare' ? 3 : rr.key === 'uncommon' ? 2 : 1;
            if (rank > bestRank) { bestRank = rank; best = { id: fid, name: zhName(fid), rarity: rr }; }
          });
          finalCache[id] = best || { id: id, name: zhName(id), rarity: rarityOf(ns, id) };
          return finalCache[id];
        }
        var maxR = Math.max(1, Math.min(80, Number(opts.maxR) || 50));
        var hours = Math.max(12, Math.min(120, Number(opts.hours) || 72));
        var wanted = Array.isArray(opts.regions) && opts.regions.length ? opts.regions : [region.key];
        var only = Array.isArray(opts.chapters) && opts.chapters.length ? opts.chapters : null;
        var rows = [];
        var chapters = [];
        var itemPhenoms = [];
        var exactChapters = [];
        var lastCh = Math.max(Number(adv.chapter) || 0, Math.min(Number(adv.unlocked) || 0, S.CHAPTERS.length - 1));
        function mulberry32(a) {
          return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          };
        }
        const forecast = forecastSlots(ns, now, hours);
        const initialChapter = Number(adv.chapter) || 0;
        const initialNode = Number(adv.node) || 0;
        const savedNodes = Array.isArray(adv.nodes) && adv.nodes.length ? adv.nodes : null;
        var PHASE_KEYS = ['morning', 'day', 'night'];
        for (var ch = 0; ch <= lastCh; ch++) {
          if (only && only.indexOf(ch) < 0) continue;
          var reg = S.regionOf(ch);
          if (!reg || wanted.indexOf(reg.key) < 0) continue;
          var rate = rateFor(reg.key);
          if (!(G.fixedRoll('wild', I) < rate)) continue;
          var num = S.chaptersOf(reg.key).indexOf(ch) + 1;
          // 当前章节：直接用存档里真实存在的节点表（含合众“现象”是否被替换成道具、
          // 五群遭遇等），不再用固定随机种子重建。其它章节仍用重建做近似。
          const actualNodes = ch === initialChapter && savedNodes ? clone(savedNodes) : null;
          var builds = [];
          if (actualNodes) {
            var pkNow = 'day';
            try { G.setClock(now); pkNow = D.phase().key; } catch (e) {}
            builds.push({ phase: pkNow, nodes: actualNodes, exact: true });
          } else {
            for (var bi = 0; bi < PHASE_KEYS.length; bi++) {
              var pk = PHASE_KEYS[bi];
              var bt = forecast.phaseStart(pk);
              G.setClock(bt);
              if (env && env.setRandom) env.setRandom(mulberry32(0x51ed + ch * 97 + bi * 13));
              var built = true;
              try { A.buildChapter(ch, true); } catch (e) { built = false; }
              if (env && env.setRandom) env.setRandom(null);
              if (!built) continue;
              builds.push({ phase: pk, nodes: (G.S.adv.nodes || []).slice() });
            }
          }
          for (var bj = 0; bj < builds.length; bj++) {
            var build = builds[bj];
            var nodes = build.nodes;
            var r = 0;
            var pastWild = 0;
            if (build.exact) {
              exactChapters.push(ch);
              // adv.node 之前的野生节点已经打过：当前章节的剩余要从现在这个节点算，而不是从章节开头算。
              var upto = Math.max(0, Math.min(nodes.length, initialNode));
              for (var pw = 0; pw < upto; pw++) {
                if (nodes[pw] && nodes[pw].type === 'wild') pastWild++;
              }
              for (var pn = 0; pn < nodes.length; pn++) {
                var pnode = nodes[pn];
                if (pnode && pnode.phenom && pnode.type === 'item') {
                  itemPhenoms.push({ ch: ch, num: num, place: tr(pnode.name), placeRaw: pnode.name, kind: pnode.phenom });
                }
              }
            }
            for (var ni = 0; ni < nodes.length; ni++) {
              var node = nodes[ni];
              if (node.type !== 'wild') continue;
              r++;
              if (r <= pastWild) continue;
              if (r - pastWild > maxR) break;
              G.setClock(now);
              var honeyNode = false, phenomNode = !!node.phenom, townNode = !!node.special;
              try { honeyNode = !!(A.honeyAt && A.honeyAt(node)); } catch (e) { honeyNode = false; }
              var curPhase = 'day', curWx = 'none';
              try { curPhase = D.phase().key; } catch (e) {}
              try { curWx = W.current(node) || 'none'; } catch (e) {}
              var currentCond = { phase: curPhase, weather: curWx };
              var combos = forecast.forNode(node, build.exact ? null : build.phase);
              combos.forEach(function (combo) {
                const enemy = simulateEncounter(booted, applyAt, ch, nodes, ni, I, combo.clock);
                if (!enemy?.shiny) return;
                var catchObj = catchInfo(ns, G, enemy, I, reg.key);
                var canEvo = false;
                try { canEvo = (ns.EVOLUTIONS[enemy.id] || []).some(function (ev) { return ev.level && ev.level <= enemy.level; }); } catch (e) {}
                var finalObj = finalOf(enemy.id);
                var ok = catchObj.ok;
                rows.push({
                  ch: ch,
                  num: num,
                  chapter: tr(S.CHAPTERS[ch].name),
                  chapterRaw: S.CHAPTERS[ch].name,
                  region: reg.key,
                  regionName: REGION_ZH[reg.key] || reg.key,
                  r: r - pastWild,
                  place: tr(node.name),
                  placeRaw: node.name,
                  phase: combo.phase,
                  weather: combo.weather,
                  current: currentCond,
                  start: combo.start,
                  end: combo.end,
                  id: enemy.id,
                  name: zhName(enemy.id),
                  level: enemy.level,
                  rarity: rarityOf(ns, enemy.id),
                  finalId: finalObj.id, finalName: finalObj.name, finalRarity: finalObj.rarity,
                  shiny: true,
                  evo: canEvo,
                  horde: !!(enemy.__pccHorde > 1),
                  hordeSize: enemy.__pccHorde || 1,
                  honey: honeyNode, phenom: phenomNode, town: townNode,
                  catch: catchObj,
                  ...fruitInfo(booted, opts, applyAt, ch, nodes, ni, I, combo, enemy, reg.key)
                });
              });
            }
          }
          chapters.push(ch);
        }
        result = {
          ok: true, wildN: wildN, index: I, distance: dist, mode: useBerry ? 'berry' : 'base',
          berryMult: berryMult, chapter: initialChapter, region: region.key,
          regionName: REGION_ZH[region.key] || region.key, rate: rateFor(region.key),
          room: (function () { try { return G.hasRoom(); } catch (e) { return true; } })(),
          exactChapters: exactChapters,
          phenomItems: itemPhenoms,
          rows: rows, chapters: chapters, ms: Date.now() - t0
        };
      });
    } finally {
      if (env && env.setRandom) env.setRandom(null);
      G.setClock(null);
    }
    return result;
  }

  /* 静态索引：每个物种可能出现的章节/地点只从 CHAPTERS/HABITATS/ENCOUNTERS 扫一次。
   * 搜索某个物种时直接取对应章节，不再每次遍历全部章节。 */
  function buildSourceIndex(ns) {
    var S = ns.STORY, HAB = ns.HABITATS || {}, ENC = ns.ENCOUNTERS || {};
    var REGION_ZH = { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯', alola: '阿罗拉', galar: '伽勒尔', paldea: '帕底亚' };
    var wildById = {}, specialById = {}, honeyById = {};
    function tr(s) { try { return ns._t ? ns._t(s) : s; } catch (e) { return s; } }
    function isWildMethod(m) {
      m = String(m || '');
          if (/static|gift|egg|event|raid|honey-tree/.test(m)) return false;
      return /walk|surf|rod|spots|grass|sky|flower|headbutt|rock-smash|cave|bridge/.test(m);
    }
    function habitatKey(step) {
      if (step.habitat) return step.habitat;
      if (step.areas && step.areas.length) return step.name + '|' + step.areas.join('+');
      return null;
    }
    function habitatSpecies(H) {
      var out = {};
      if (!H) return out;
      for (var k in H) {
        if (k === 'lv' || k === 'allow') continue;
        var entry = H[k];
        if (!entry || typeof entry !== 'object') continue;
        var quest = k.indexOf('quest:') === 0;
        for (var idol in entry) {
          if (!(Number(entry[idol]) > 0)) continue;
          var id = +idol;
          var o = out[id] || (out[id] = { weights: [], quests: [] });
          if (quest) o.quests.push(k.slice(6));
          else o.weights.push(k);
        }
      }
      return out;
    }
    function add(map, id, obj) {
      var arr = map[id] || (map[id] = []);
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].ch === obj.ch && arr[i].placeRaw === obj.placeRaw && arr[i].kind === obj.kind) return;
      }
      arr.push(obj);
    }
    for (var ch = 0; ch < S.CHAPTERS.length; ch++) {
      var reg = S.regionOf(ch);
      if (!reg) continue;
      var num = S.chaptersOf(reg.key).indexOf(ch) + 1;
      var chapter = tr(S.CHAPTERS[ch].name);
      var steps = S.CHAPTERS[ch].steps || [];
      for (var si = 0; si < steps.length; si++) {
        var step = steps[si];
        var base = {
          ch: ch, num: num, chapter: chapter, region: reg.key, regionName: REGION_ZH[reg.key] || reg.key,
          place: tr(step.name), placeRaw: step.name, areas: step.areas || null, kind: step.kind
        };
        if (Number(step.wild) > 0) {
          var map = habitatSpecies(HAB[habitatKey(step)]);
          if (step.areas) {
            step.areas.forEach(function (a) {
              (ENC[a] || []).forEach(function (e) {
                if (isWildMethod(e[4])) {
                  var eid = +e[0];
                  if (!map[eid]) map[eid] = { weights: [], quests: [] };
                }
              });
            });
          }
          if (step.species) step.species.forEach(function (eid) { if (!map[eid]) map[eid] = { weights: [], quests: [] }; });
          for (var wid in map) {
            add(wildById, +wid, Object.assign({}, base, { weights: map[wid].weights, quests: map[wid].quests }));
          }
          if (step.areas) {
            var honeyIds = {};
            step.areas.forEach(function (a) {
              (ENC[a] || []).forEach(function (e) {
                if (/honey-tree/.test(String(e[4] || ''))) honeyIds[+e[0]] = 1;
              });
            });
            for (var hid in honeyIds) add(honeyById, +hid, Object.assign({}, base, { kind: 'honey' }));
          }
        }
        if (step.kind === 'static' && step.id != null) {
          add(specialById, +step.id, Object.assign({}, base, { kind: 'static', once: step.once || '', needs: step.needs || '', needN: step.needN || null }));
        }
        if (step.loot) {
          for (var lk in step.loot) {
            if (lk.indexOf('egg:') === 0) add(specialById, +lk.slice(4), Object.assign({}, base, { kind: 'egg', note: '蛋（培育屋）' }));
          }
        }
        if (step.gift && step.gift.choices) {
          step.gift.choices.forEach(function (eid) { add(specialById, +eid, Object.assign({}, base, { kind: 'gift', note: '剧情赠送' })); });
        }
      }
    }
    // Daily rare spots (CONFIG.DAILY_SPOTS): a species joins one rotating zone per day.
    var dailySeen = {};
    try {
      ((ns.CONFIG && ns.CONFIG.DAILY_SPOTS) || []).forEach(function (spot) {
        if (!spot) return;
        var ids = spot.id != null ? [+spot.id] : Object.keys(spot.pool || {}).map(Number).filter(function (n) { return n > 0 && isFinite(n); });
        if (!ids.length) return;
        (spot.zones || []).forEach(function (zone) {
          if (typeof zone !== 'string') return;
          var bar = zone.indexOf('|');
          var place = bar >= 0 ? zone.slice(0, bar) : zone;
          var areas = bar >= 0 ? zone.slice(bar + 1).split('+').filter(Boolean) : [];
          for (var ch2 = 0; ch2 < S.CHAPTERS.length; ch2++) {
            var reg2 = S.regionOf(ch2); if (!reg2) continue;
            var steps2 = S.CHAPTERS[ch2].steps || [];
            for (var si2 = 0; si2 < steps2.length; si2++) {
              var st2 = steps2[si2];
              if (!(Number(st2.wild) > 0)) continue;
              var match;
              if (areas.length && st2.areas && st2.areas.length) match = st2.areas.some(function (a) { return areas.indexOf(a) >= 0; });
              else match = st2.name === place || (st2.habitat && st2.habitat === zone);
              if (!match && !areas.length) match = st2.name === place;
              if (!match) continue;
              var base2 = { ch: ch2, num: S.chaptersOf(reg2.key).indexOf(ch2) + 1, chapter: tr(S.CHAPTERS[ch2].name),
                region: reg2.key, regionName: REGION_ZH[reg2.key] || reg2.key,
                place: tr(st2.name), placeRaw: st2.name, areas: (st2.areas || areas).slice(), kind: spot.honey ? 'honey' : 'daily-spot',
                daily: true, honey: !!spot.honey, zone: zone, weights: [spot.honey ? 'honey' : 'daily-spot'] };
              ids.forEach(function (eid) { add(wildById, eid, Object.assign({}, base2)); dailySeen[eid] = 1; });
            }
          }
        });
      });
    } catch (e) {}
    // Encounter-table-only entries are not in the real battle pool; drop them for daily-spot species.
    Object.keys(dailySeen).forEach(function (id) {
      if (!wildById[id]) return;
      wildById[id] = wildById[id].filter(function (s) { return s.kind === 'daily-spot' || (s.weights && s.weights.length); });
    });
    return { wild: wildById, special: specialById, honey: honeyById };
  }

  function targetSearch(booted, save, query, opts) {
    opts = opts || {};
    var ns = booted.ns, G = ns.Game, A = ns.Adventure, S = ns.STORY, W = ns.WEATHER, D = ns.DAYTIME;
    var state = clone(save);
    var env = booted.env;
    var t0 = Date.now();
    var timedOut = false;
    var budget = Math.max(5000, Math.min(90000, Number(opts.budgetMs) || 45000));
    var allWeather = !!opts.allWeather;
    var WX_KEYS = Object.keys((ns.CONFIG && ns.CONFIG.WEATHER && ns.CONFIG.WEATHER.TYPES) || {});
    function overBudget() {
      if (!timedOut && Date.now() - t0 > budget) timedOut = true;
      return timedOut;
    }
    var REGION_ZH = { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯', alola: '阿罗拉', galar: '伽勒尔', paldea: '帕底亚' };
    function zh(id) {
      try { return ns.I18N_DATA['zh-Hans'].pokemon[id][0]; } catch (e) { return (G.DEX[id] && G.DEX[id].name) || String(id); }
    }
    function tr(s) { try { return ns._t ? ns._t(s) : s; } catch (e) { return s; } }
    var q = String(query == null ? '' : query).trim();
    var id = null;
    if (/^\d+$/.test(q)) id = +q;
    else if (q) {
      var data = (ns.I18N_DATA && ns.I18N_DATA['zh-Hans'] && ns.I18N_DATA['zh-Hans'].pokemon) || {};
      var best = null;
      for (var key in data) {
        var nm = data[key][0];
        if (nm === q) { id = +key; break; }
        if (id == null && best == null && nm.indexOf(q) >= 0) best = +key;
      }
      if (id == null && best != null) id = best;
      if (id == null) {
        for (var did in G.DEX) if (G.DEX[did] && G.DEX[did].name === q) { id = +did; break; }
      }
    }
    if (id == null) return { ok: false, error: '没有找到名为「' + q + '」的精灵。' };
    var advGifts = (state.adv && state.adv.gifts) || {};
    var idx = booted.sourceIndex || (booted.sourceIndex = buildSourceIndex(ns));
    var wild = (idx.wild[id] || []).map(function (s) {
      var locked = false;
      for (var qi = 0; qi < (s.quests || []).length; qi++) if (!advGifts[s.quests[qi]]) locked = true;
      return Object.assign({}, s, { locked: locked });
    });
    var special = (idx.special[id] || []).slice();
    var honey = (idx.honey[id] || []).slice();
    var result = {
      ok: true, id: id, name: zh(id), wild: wild, special: special, honey: honey, matches: [], any: [],
      locked: wild.length > 0 && wild.every(function (s) { return s.locked; })
    };
    if (!wild.length) {
      result.kind = honey.length ? 'honey' : 'special';
      if (honey.length) result.special = special.concat(honey);
      result.ms = Date.now() - t0;
      return result;
    }
    result.kind = 'wild';

    try {
      if (env && env.setRandom) env.setRandom(function () { return 0; });
      G.sandbox(state, function () {
        // Daily spots use Game.time (not Game.now); make it follow the simulated clock.
        try { G.time = function () { return G.now(); }; } catch (e) {}
        var adv = G.S.adv;
        if (!adv) return;
        var wildN = Number.isFinite(G.S.wildN) ? G.S.wildN : Math.max(0, Math.floor(Number(G.S.stats && G.S.stats.battles) || 0));
        var now = G.now ? G.now() : Date.now();
        var hours = Math.max(12, Math.min(120, Number(opts.hours) || 72));
        var look = Math.max(10, Math.min(1200, Number(opts.look) || 1000));
        var perSource = Math.max(1, Math.min(12, Number(opts.perSource) || 10));
        var maxR = Math.max(1, Math.min(120, Number(opts.maxR) || 60));
        const { berryMult, useBerry, applyAt } = berryScenario(ns, opts);
        applyAt(now);
        const forecast = forecastSlots(ns, now, hours);
        var lists = {};
        function shinyList(regionKey) {
          if (lists[regionKey]) return lists[regionKey];
          var rate = Math.min(1, G.shinyRate(regionKey) * (useBerry ? berryMult : 1)), arr = [], idx = wildN, guard = 0;
          while (arr.length < look && guard++ < 2000000) {
            if (G.fixedRoll('wild', idx) < rate) arr.push(idx);
            idx++;
          }
          lists[regionKey] = arr;
          return arr;
        }
        var mulberry32 = function (a) {
          return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          };
        };
        const encounterAt = simulateEncounter.bind(null, booted, applyAt);
        var matches = [];
        var byChapter = {};
        wild.forEach(function (s) { (byChapter[s.ch] = byChapter[s.ch] || []).push(s); });
        Object.keys(byChapter).forEach(function (chKey) {
          if (overBudget()) return;
          var ch = +chKey;
          var sources = byChapter[chKey];
          if (sources.every(function (s) { return s.locked; })) return;
          var reg = S.regionOf(ch);
          if (!reg) return;
          var list = shinyList(reg.key);
          if (!list.length) return;
          var builds = [];
          ['morning', 'day', 'night'].forEach(function (pk, pi) {
            var bt = forecast.phaseStart(pk);
            G.setClock(bt);
            if (env && env.setRandom) env.setRandom(mulberry32(0x51ed + ch * 97 + pi * 13));
            var built = true;
            try { A.buildChapter(ch, true); } catch (e) { built = false; }
            if (env && env.setRandom) env.setRandom(null);
            if (built) builds.push({ phase: pk, nodes: (G.S.adv.nodes || []).slice() });
          });
          var anyKeys = result.__anyKeys || (result.__anyKeys = {});
          builds.forEach(function (build) {
            if (overBudget()) return;
            var nodes = build.nodes, r = 0;
          var anySeen = {};
            for (var ni = 0; ni < nodes.length; ni++) {
              var node = nodes[ni];
              if (node.type !== 'wild') continue;
              r++;
              if (r > maxR) break;
              G.setClock(now);
              var honeyNode = false, phenomNode = !!node.phenom, townNode = !!node.special;
              try { honeyNode = !!(A.honeyAt && A.honeyAt(node)); } catch (e) { honeyNode = false; }
              var curPhase = 'day', curWx = 'none';
              try { curPhase = D.phase().key; } catch (e) {}
              try { curWx = W.current(node) || 'none'; } catch (e) {}
              var currentCond = { phase: curPhase, weather: curWx };
              var src = sources.find(function (s) {
                if (s.placeRaw !== node.name) return false;
                if (!s.areas || !node.areas) return true;
                return s.areas.some(function (a) { return node.areas.indexOf(a) >= 0; });
              });
              if (!src) continue;
              var combos = forecast.forNode(node, build.phase);
              combos.forEach(function (combo) {
                if (overBudget()) return;
                var hits = 0;
                for (var li = 0; li < list.length; li++) {
                  if (li % 20 === 0 && overBudget()) return;
                  var idx = list[li];
                  var enemy = encounterAt(ch, nodes, ni, idx, combo.clock);
                  // 与主表一致：只统计真正闪光的遭遇，普通遭遇不能混进“未来闪”。
                  if (!enemy || !enemy.shiny || enemy.id !== id) continue;
                  var catchObj = catchInfo(ns, G, enemy, idx, reg.key);
                  matches.push({
                    daily: !!src.daily,
                    k: li + 1, index: idx, distance: idx - wildN + 1, r: r,
                    ch: ch, chapter: tr(S.CHAPTERS[ch].name), num: S.chaptersOf(reg.key).indexOf(ch) + 1,
                    region: reg.key, regionName: REGION_ZH[reg.key] || reg.key,
                    place: tr(node.name), placeRaw: node.name,
                    honey: !!src.honey, phenom: !!node.phenom, town: !!node.special,
                    horde: !!(enemy.__pccHorde > 1), hordeSize: enemy.__pccHorde || 1,
                    phase: combo.phase, weather: combo.weather, current: currentCond, start: combo.start, end: combo.end,
                    id: enemy.id, name: zh(enemy.id), level: enemy.level, rarity: rarityOf(ns, enemy.id),
                    ...fruitInfo(booted, opts, applyAt, ch, nodes, ni, idx, combo, enemy, reg.key),
                    catch: catchObj
                  });
                  hits++;
                  if (hits >= perSource) break;
                }
              });
              if (allWeather && !overBudget()) {
                var anyHAB = null;
                try { anyHAB = (ns.HABITATS || {})[A.habitatKey(node)]; } catch (e) { anyHAB = null; }
                if (anyHAB && anyHAB.base && anyHAB.base[id] > 0) anyHAB = null;
                ['morning', 'day', 'night'].forEach(function (pk) {
                  WX_KEYS.forEach(function (wx) {
                    if (overBudget()) return;
                    if (result.any.length >= 60) return;
                    if (combos.has(pk + '|' + wx)) return;
                    if (!anyHAB || !anyHAB[wx] || !(anyHAB[wx][id] > 0)) return;
                    var key = pk + '|' + wx;
                    var ak = ch + '|' + node.name + '|' + key;
                    if (anyKeys[ak]) return;
                    if (anySeen[key]) return;
                    var phaseT = forecast.phaseStart(pk);
                    for (var li = 0; li < list.length; li++) {
                      if (li % 40 === 0 && overBudget()) return;
                      var enemy = encounterAt(ch, nodes, ni, list[li], phaseT, wx);
                      if (!enemy || !enemy.shiny || enemy.id !== id) continue;
                      var catchObj = catchInfo(ns, G, enemy, list[li], reg.key);
                      anySeen[key] = 1;
                      anyKeys[ak] = 1;
                      result.any.push({
                        synthetic: true, daily: !!src.daily,
                        k: li + 1, index: list[li], distance: list[li] - wildN + 1, r: r,
                        ch: ch, chapter: tr(S.CHAPTERS[ch].name), num: S.chaptersOf(reg.key).indexOf(ch) + 1,
                        region: reg.key, regionName: REGION_ZH[reg.key] || reg.key,
                        place: tr(node.name), placeRaw: node.name,
                        honey: !!src.honey, phenom: !!node.phenom, town: !!node.special,
                        horde: !!(enemy.__pccHorde > 1), hordeSize: enemy.__pccHorde || 1,
                        phase: pk, weather: wx,
                        id: enemy.id, name: zh(enemy.id), level: enemy.level, rarity: rarityOf(ns, enemy.id),
                        nanab: nanabHint(ns, node, enemy.id, pk, wx),
                        catch: catchObj
                      });
                      break;
                    }
                  });
                });
              }
            }
          });
        });
        matches.sort(function (a, b) { return a.index - b.index || a.ch - b.ch || a.r - b.r; });
        var seen = {};
        // 未来闪结果上限 1000 条（原 400）；扫描深度仍由 look 控制（1000 次路闪）。
        result.matches = matches.filter(function (m) {
          var k = m.index + '|' + m.ch + '|' + m.r + '|' + m.phase + '|' + m.weather;
          if (seen[k]) return false;
          seen[k] = 1;
          return true;
        }).slice(0, Math.max(40, Math.min(1000, Number(opts.maxMatches) || (perSource * 100))));
        result.wildN = wildN;
        result.look = look;
      });
    } finally {
      if (env && env.setRandom) env.setRandom(null);
      G.setClock(null);
    }
    result.mode = opts.berry ? 'berry' : 'base';
    result.timedOut = timedOut;
    result.budget = budget;
    result.ms = Date.now() - t0;
    return result;
  }

  /* 口味（taste）：喂「彩虹方块」（mystery-candy）会重掷一只宝可梦的口味。
   *
   * 游戏里这一掷是 fixedRoll("taste", `${uid}:${td}`, i)，其中 td 是这只宝可梦
   * 已经吃过的彩虹方块数，i 从 0 开始、每掷一次加一。REROLL 恰好用两次 roll：
   * 第一次选新的「讨厌」属性，第二次选新的「喜欢」属性，所以整条链只依赖
   * 当前的 taste.h，可以逐颗往前推。
   */
  function taste(booted, save, opts) {
    opts = opts || {};
    var ns = booted.ns, G = ns.Game, T = ns.TASTES;
    var steps = Math.max(1, Math.min(30, Number(opts.steps) || 5));
    var maxMons = Math.max(1, Math.min(5000, Number(opts.max) || 5000));
    var state = clone(save);
    var out = { ok: false, steps: steps };
    function itemCount(id) {
      try { return Number(G.itemCount(id)) || 0; } catch (e) { return 0; }
    }
    function zh(id) {
      try { return ns.I18N_DATA['zh-Hans'].pokemon[id][0]; } catch (e) { return (G.DEX && G.DEX[id] && G.DEX[id].name) || String(id); }
    }
    function natureOf(t) {
      if (!t) return null;
      try {
        var n = T.natureOf(t);
        if (!n || !n.dn) return null;
        return { key: n.key || null, up: n.up || null, dn: n.dn || null };
      } catch (e) { return null; }
    }
    try {
      G.sandbox(state, function () {
        // Daily spots use Game.time (not Game.now); make it follow the simulated clock.
        try { G.time = function () { return G.now(); }; } catch (e) {}
        var S = G.S;
        var team = Array.isArray(S.team) ? S.team.slice() : [];
        var mons = Array.isArray(S.mons) ? S.mons.slice() : [];
        var pension = (S.pension && Array.isArray(S.pension.mons))
          ? S.pension.mons.map(function (e) { return e && e.mon; }).filter(Boolean) : [];
        var all = mons.concat(pension);
        var unova = false;
        try { unova = !!ns.STORY.regionUnlocked('unova', S.adv); } catch (e) { unova = false; }
        var rows = [];
        for (var i = 0; i < all.length && rows.length < maxMons; i++) {
          var m = all[i];
          if (!m || !m.uid) continue;
          var cur = (m.taste && m.taste.h) ? m.taste : null;
          var td = Math.max(0, Math.floor(Number(m.td) || 0));
          var chain = [], h = cur ? cur.h : null, failed = false;
          for (var k = 0; k < steps; k++) {
            var slot = String(m.uid) + ':' + (td + k);
            var rollIdx = 0;
            var t;
            try {
              t = T.draw({ h: h }, function () { return G.fixedRoll('taste', slot, rollIdx++); });
            } catch (e) { failed = true; break; }
            if (!t || !t.h) { failed = true; break; }
            var n = natureOf(t);
            if (!n) { failed = true; break; }
            var upValue = (n.up && t.up && Number.isFinite(t.up[n.up])) ? Math.round(t.up[n.up] * 1e6) / 1e6 : null;
            chain.push({ up: n.up, dn: n.dn, key: n.key, upValue: upValue });
            h = t.h;
          }
          rows.push({
            uid: m.uid, id: m.id, name: zh(m.id), level: m.level,
            shiny: !!m.shiny, rarity: rarityOf(ns, m.id), td: td, team: team.indexOf(m.uid) >= 0,
            current: natureOf(cur), chain: chain, failed: failed
          });
        }
        var order = {};
        team.forEach(function (u, idx) { order[u] = idx; });
        rows.sort(function (a, b) {
          var oa = order[a.uid], ob = order[b.uid];
          if (oa != null || ob != null) {
            if (oa == null) return 1;
            if (ob == null) return -1;
            return oa - ob;
          }
          return (a.id - b.id) || String(a.uid).localeCompare(String(b.uid));
        });
        out = {
          ok: true, steps: steps, total: all.length, shown: rows.length,
          candy: itemCount('mystery-candy'),
          candyItem: 'mystery-candy',
          unova: unova,
          base: Math.round(T.BASE() * 1e6) / 1e6,
          flavors: (ns.CONFIG.TASTES && ns.CONFIG.TASTES.FLAVORS) || null,
          maxTaste: (ns.CONFIG.TASTES && ns.CONFIG.TASTES.MAX) || 25,
          rows: rows
        };
      });
    } catch (e) {
      out = { ok: false, error: '口味预测失败：' + ((e && e.message) || e) };
    }
    if (!out.ok && !out.error) out.error = '口味预测失败：引擎没有返回结果。';
    return out;
  }

  /* 特殊相遇：一次性、且对天气/时段有要求的定点，外加“洛托姆/燃烧虫”这类
   * 稀有天气野生。全部离线计算：只读存档，按小时模拟游戏自己的 WEATHER/DAYTIME。
   */
  function special(booted, save, opts) {
    opts = opts || {};
    var ns = booted.ns, G = ns.Game, S = ns.STORY, W = ns.WEATHER, D = ns.DAYTIME, HAB = ns.HABITATS || {};
    var hours = Math.max(24, Math.min(168, Number(opts.hours) || 72));
    var state = clone(save);
    var out = { ok: false, hours: hours, statics: [], extras: [] };
    var REGION_ZH = { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯', alola: '阿罗拉', galar: '伽勒尔', paldea: '帕底亚' };
    // 特殊相遇页的中文地名/章节名；未收录的保留游戏原文。
    var CHAPTER_ZH = {
      'Badge Forêt': '森林徽章', 'Badge Pavé': '圆石徽章', 'Badge Palustre': '湿地徽章',
      'Badge Glaçon': '冰河徽章', 'Mont Abrupt': '严酷山', 'Désert Délassant': '荒野名胜区'
    };
    var PLACE_ZH = {
      'Télé du Vieux Château': '旧宅电视', 'Jardin Trophée': '奖杯花园',
      'Route 213': '213号道路', 'Route 227': '227号道路', 'Route 217': '217号道路',
      'Les Éoliennes': '山谷发电厂', 'Désert Délassant': '荒野名胜区', 'Tour Sacrée': '灵魂之塔'
    };
    function chapterZh(name) { return CHAPTER_ZH[name] || name; }
    function placeZh(name) { return PLACE_ZH[name] || name; }
    var ROTOM_FORM_ZH = {
      479: '洛托姆', 47901: '洛托姆（加热形态）', 47902: '洛托姆（清洗形态）',
      47903: '洛托姆（结冰形态）', 47904: '洛托姆（旋转形态）', 47905: '洛托姆（切割形态）'
    };
    var ROTOM_ONCE = ['rotom-tv', 'rotom-mow', 'rotom-wash', 'rotom-heat', 'rotom-frost', 'rotom-fan'];
    function zh(id) {
      try { return ns.I18N_DATA['zh-Hans'].pokemon[id][0]; } catch (e) { return (G.DEX && G.DEX[id] && G.DEX[id].name) || String(id); }
    }
    function regionOf(ch) {
      try { var r = S.regionOf(ch); return r ? { key: r.key, name: r.name, zh: REGION_ZH[r.key] || r.name } : null; } catch (e) { return null; }
    }
    function label(skies) {
      var WX = { sun: '晴天', rain: '下雨', storm: '雷暴', snow: '下雪', blizzard: '暴风雪', sand: '沙暴', ash: '火山灰', fog: '雾' };
      return (skies || []).map(function (k) { return WX[k] || k; }).join('/');
    }
    function condOf(step) {
      var p = [];
      if (step.night) p.push('夜晚');
      else if (step.day) p.push('白天');
      if (step.skies && step.skies.length) p.push(label(step.skies));
      return p.join(' + ') || '任意天气';
    }
    try {
      G.sandbox(state, function () {
        try { G.time = function () { return G.now(); }; } catch (e) {}
        var now = G.now ? G.now() : Date.now();
        function okAt(step, t) {
          G.setClock(t);
          var phase = 'day';
          try { phase = D.phase().key; } catch (e) {}
          if (step.night && phase !== 'night') return null;
          if (step.day && phase !== 'day') return null;
          var wx = null;
          try { wx = W.current(step) || null; } catch (e) {}
          if (step.skies && step.skies.length && step.skies.indexOf(wx) < 0) return null;
          return { phase: phase, weather: wx };
        }
        function windowsFor(step) {
          var wins = [];
          // 游戏天气按整点换槽（WEATHER.SLOT_MS = 3600000），每个整点单独成段，
          // 不再把连续满足条件的多个小时合并成一个区间。起点对齐到整点。
          var hourNow = Math.floor(now / 3600000) * 3600000;
          for (var h = 0; h < hours; h++) {
            var t = hourNow + h * 3600000;
            var hit = okAt(step, t);
            if (!hit) continue;
            wins.push({ start: t, end: t + 3600000, phase: hit.phase, weather: hit.weather });
          }
          return wins;
        }
        var statics = [];
        var rotomSeen = [];
        var gifts = (state.adv && state.adv.gifts) || {};
        for (var ch = 0; ch < S.CHAPTERS.length; ch++) {
          var chapter = S.CHAPTERS[ch];
          var steps = chapter.steps || [];
          for (var si = 0; si < steps.length; si++) {
            var step = steps[si];
            if (!step || step.kind !== 'static' || !step.once) continue;
            if (!step.skies && !step.day && !step.night) continue;
            var ids = Array.isArray(step.id) ? step.id : [step.id];
            for (var ii = 0; ii < ids.length; ii++) {
              var id = ids[ii];
              if (!id) continue;
              var stepW = Object.assign({}, step, { ch: ch });
              if (ROTOM_ONCE.indexOf(String(step.once)) >= 0) {
                rotomSeen.push({ step: step, ch: ch, chapter: chapter, id: id });
              }
              var locked = !!(step.caught && !step.caught.every(function (cid) { return !!(state.dex && state.dex[cid]); }));
              // 已完成的一次性定点不再显示；Rotom 的 rotomSeen 先记录，完成后仍会生成下面的野生池卡片。
              var done = !!gifts[step.once];
              if (done) continue;
              statics.push({
                id: id, name: ROTOM_FORM_ZH[id] || zh(id), chapter: ch, chapterName: chapter.name, chapterZh: chapterZh(chapter.name), region: regionOf(ch),
                place: step.name || chapter.name, placeZh: placeZh(step.name || chapter.name), level: step.level || null,
                once: String(step.once), kind: 'static', requirement: condOf(step), rarity: rarityOf(ns, id),
                skies: step.skies || null, day: !!step.day, night: !!step.night,
                need: locked && step.caught ? ('先捕捉 ' + step.caught.map(zh).join(' / ')) : (step.need || ''),
                text: step.text || '', chance: step.chance || null,
                done: done,
                locked: locked,
                windows: windowsFor(stepW)
              });
            }
          }
        }
        statics.sort(function (a, b) {
          if (a.done !== b.done) return a.done ? 1 : -1;
          if (a.locked !== b.locked) return a.locked ? 1 : -1;
          var wa = a.windows.length ? a.windows[0].start : Infinity;
          var wb = b.windows.length ? b.windows[0].start : Infinity;
          return wa - wb || a.chapter - b.chapter;
        });
        var extras = [];
        // 燃烧虫：合众荒野名胜区的大晴天野生池（没有一次性定点，蛋解锁后才会进池）。
        var desertStep = null, desertCh = -1;
        for (var ci = 0; ci < S.CHAPTERS.length && !desertStep; ci++) {
          var sts = S.CHAPTERS[ci].steps || [];
          for (var sj = 0; sj < sts.length; sj++) {
            if (sts[sj] && sts[sj].name === 'Désert Délassant' && sts[sj].climate) {
              desertStep = sts[sj]; desertCh = ci; break;
            }
          }
        }
        if (desertStep) {
          var fake = { climate: desertStep.climate, bg: desertStep.bg, name: desertStep.name, ch: desertCh, skies: ['sun'] };
          extras.push({
            id: 636, name: zh(636), chapter: desertCh, chapterName: S.CHAPTERS[desertCh].name,
            chapterZh: chapterZh(S.CHAPTERS[desertCh].name), region: regionOf(desertCh),
            place: desertStep.name, placeZh: placeZh(desertStep.name), level: S.CHAPTERS[desertCh].lv || null,
            once: null, kind: 'wild', requirement: '大晴天（野生池）', skies: ['sun'], rarity: rarityOf(ns, 636),
            need: '先在合众荒野名胜区拿到蛋/解锁后再刷', text: '燃烧虫只在荒野名胜区的大晴天野生池出现，权重约 1%。',
            chance: null, windows: windowsFor(fake), done: false, locked: false
          });
        }
        // 洛托姆及五种形态：一次性相遇完成后，各自地点的野生池会重新出现它们。
        // 天气/时段直接沿用对应一次性定点的条件（基础形态：旧宅夜晚；切割：白天等）。
        var rotomOrder = { 'rotom-tv': 0, 'rotom-wash': 1, 'rotom-mow': 2, 'rotom-heat': 3, 'rotom-frost': 4, 'rotom-fan': 5 };
        rotomSeen.sort(function (a, b) {
          return (rotomOrder[a.step.once] || 0) - (rotomOrder[b.step.once] || 0);
        }).forEach(function (r) {
          if (!gifts[r.step.once]) return;
          var s = r.step;
          var nm = ROTOM_FORM_ZH[r.id] || zh(r.id);
          var cname = chapterZh(r.chapter.name);
          var pname = placeZh(s.name || r.chapter.name);
          var fakeRotom = Object.assign({}, s, { ch: r.ch });
          extras.push({
            id: r.id, name: nm, chapter: r.ch, chapterName: r.chapter.name, chapterZh: cname,
            region: regionOf(r.ch), place: s.name || r.chapter.name, placeZh: pname,
            level: r.chapter.lv || null, once: null, kind: 'wild',
            requirement: '', rarity: rarityOf(ns, r.id),
            skies: s.skies || null, day: !!s.day, night: !!s.night,
            need: '一次性相遇已完成；之后可在' + pname + '的' + condOf(s) + '野生池继续刷',
            text: '完成' + pname + '的一次性相遇后，' + pname + '的' + condOf(s) + '野生池会出现' + nm + '，权重约 5%。',
            chance: 5, windows: windowsFor(fakeRotom), done: false, locked: false
          });
        });
        var fete200 = null;
        try {
          var FE = ns.Fete, nowMs = Date.now();
          if (FE && typeof FE.open === 'function' && FE.open(nowMs)) {
            var fRegs = (typeof FE.regions === 'function' ? FE.regions() : []).map(function (r) {
              var rk = r.key, st = FE.state(rk), g = FE.got ? FE.got(rk) : null;
              var ranked = (typeof FE.pool === 'function' ? FE.pool(rk) : []).map(function (id) {
                return [G.fixedRoll('fete200', rk + ':' + id), id];
              }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
              var tierList = (ns.Tower && typeof ns.Tower.firstTier === 'function' ? ns.Tower.firstTier(ranked) : null) || ranked;
              var drawId = FE.draw ? FE.draw(rk) : (tierList[0] || null);
              var next = tierList.filter(function (id) { return id !== drawId; }).slice(0, 2).map(function (id) {
                return { id: id, name: zh(id) };
              });
              return {
                region: rk,
                regionName: REGION_ZH[rk] || r.name || rk,
                state: st,
                got: g && g.id ? { id: g.id, name: zh(g.id) } : null,
                draw: drawId ? { id: drawId, name: zh(drawId) } : null,
                next: next
              };
            }).filter(function (x) { return x.state !== 'hidden'; });
            if (fRegs.length) {
              fete200 = { open: true, msLeft: Number(FE.msLeft ? FE.msLeft(nowMs) : 0) || 0, regions: fRegs };
            }
          }
        } catch (e) {}
        out.fete200 = fete200;
        out.statics = statics;
        out.extras = extras;
        out.ok = true;
      });
    } catch (e) {
      out = { ok: false, hours: hours, statics: [], extras: [], error: '特殊相遇计算失败：' + ((e && e.message) || e) };
    } finally {
      G.setClock(null);
    }
    if (!out.ok && !out.error) out.error = '特殊相遇计算失败：引擎没有返回结果。';
    return out;
  }

  /* Mega 石获取方式：直接读游戏自己的 Mega/MegaChapters 数据，避免把版本细节抄死。 */
  /* 图鉴：只读存档里的 dex 标记，按异色是否解锁排序。 */
  function dex(booted, save) {
    var out = { ok: false, rows: [], regions: [] };
    var ns = booted.ns, G = ns.Game, S = ns.STORY;
    function zh(id) {
      try { return ns.I18N_DATA['zh-Hans'].pokemon[id][0]; }
      catch (e) { return (G.DEX && G.DEX[id] && G.DEX[id].name) || ('#' + id); }
    }
    try {
      var state = clone(save || {});
      G.sandbox(state, function () {
        var d = G.S.dex || {};
        var SD = (ns.CONFIG && ns.CONFIG.SHINY_DEX) || {};
        var SD_STEPS = Number(SD.STEPS) || 10;
        var SD_MAX = Number(SD.MAX) || 0.2;
        var shiny = getRuntime().shinyDexIndex(ns, d);
        var quest = new Set(((ns.CONFIG && ns.CONFIG.ONLINE_TRADE) || {}).QUEST || []);
        var pokedex = ns.POKEDEX || (G.DEX ? Object.keys(G.DEX).map(function (id) { return G.DEX[id]; }) : []);
        var regions = (S.REGIONS || []).filter(function (r) { return r && r.dex; }).map(function (r) {
          var lo = Number(r.dex[0]), hi = Number(r.dex[1]);
          var ids = G.shinyDexIds ? G.shinyDexIds(r) : (pokedex || []).filter(function (p) {
            return p && p.id >= lo && p.id <= hi && !p.legendary && !p.mythical && !quest.has(p.id);
          }).map(function (p) { return Number(p.id); });
          var n = ids.filter(function (id) { return shiny.has(id); }).length;
          var all = ids.length || 1;
          var step = Math.min(SD_STEPS, Math.floor(n * SD_STEPS / all));
          var per = SD_MAX / SD_STEPS;
          var need = step < SD_STEPS ? Math.ceil((step + 1) * all / SD_STEPS) - n : 0;
          return {
            key: r.key, dex: [lo, hi],
            shiny: { step: step, steps: SD_STEPS, per: per, bonus: step * per, need: Math.max(0, need), n: n, all: ids.length, max: SD_MAX }
          };
        });
        // Match the game's non-boss dex. Status moves need an implemented
        // effect. Sort on effective power, not the displayed multi-hit label.
        const moves=Object.create(null), blocked=new Set(ns.CONFIG?.MOVE_BLACKLIST||[]);
        for(const [key,m] of Object.entries(ns.MOVES||{})){
          if(blocked.has(key))continue;
          const power=G.movePower?.(key)??m.power??0, effect=ns.STATUS?.MOVES?.[key];
          if(power<=0&&!effect)continue;
          const cap=effect?(ns.STATUS.capOf?.(key)??100):100;
          moves[key]={
            name:m.name, type:m.type, cat:power<=0?'status':m.cat==='phys'?'phys':'spec',
            power, label:power>0?(G.powerLabel?.(key)??String(power)):'—',
            acc:power<=0?Math.min(m.acc||effect[1],cap):Math.round(G.moveAcc?.(key)??m.acc??100),
            fx:effect?.[0], chance:effect&&Math.min(effect[1],cap)
          };
        }
        function movesOf(base){
          const learned=[], seen=new Set();
          for(const [level,key,from] of G.learnAllOf?.(base)||base.learnAll||base.learn||[]){
            if(!moves[key]||seen.has(key))continue;
            seen.add(key);
            const evo=level===0;
            learned.push([evo?(G.PREVO?.[from]?.level||0):level,key,from,evo]);
          }
          return learned.sort((a,b)=>a[0]-b[0]||moves[b[1]].power-moves[a[1]].power);
        }
        const held=new Set(), heldShiny=new Set();
        for(const m of G.ownedMons())if(!m.lent)(m.shiny?heldShiny:held).add(+m.id);
        var rows = Object.keys(G.DEX || {}).map(Number).filter(function (id) { return id > 0; })
          .sort(function (a, b) { return a - b; })
          .map(function (id) {
            var e = d[id], base = G.DEX[id] || {};
            var reg = null;
            for (var i = 0; i < regions.length; i++) {
              if (id >= regions[i].dex[0] && id <= regions[i].dex[1]) { reg = regions[i].key; break; }
            }
            return {
              id: id, name: zh(id), num: Number(base.num) || id, region: G.regionOfDex?.(id)||reg||'',
              stats:base.stats, learn:movesOf(base), held:held.has(id), heldShiny:heldShiny.has(id),
              rarity: (typeof rarityOf === 'function' ? rarityOf(ns, id) : null),
              normal: !!(e === true || (e && (e.caught > 0 || e.n > 0))),
              shiny: shiny.has(id),
              shinySource: shiny.has(id) && shiny.get(id) !== id ? zh(shiny.get(id)) : '',
              legendary: !!base.legendary, mythical: !!base.mythical,
              form: id > 10000
            };
          });
        out = {
          ok: true, rows: rows, regions: regions,
          moves,
          total: rows.length,
          caught: rows.filter(function (r) { return r.normal; }).length,
          // The overall form count matches the home card. A variant that
          // unlocks a regional species is still just one recorded form.
          shiny: rows.filter(function (r) { return r.shiny && !r.shinySource; }).length
        };
      });
    } catch (e) {
      out = { ok: false, error: '图鉴读取失败：' + ((e && e.message) || e) };
    }
    return out;
  }

  /* 宝可方块/性格规划：把传说精英 v1.38.4 的算法模块挂到当前存档上。 */
  function pokeblock(booted, save, opts) {
    opts = opts || {};
    var PB = window.PCC && window.PCC.pokeblock;
    if (!PB) return { ok: false, error: '宝可方块模块没有加载。' };
    // fixedRoll reads the active trainer from Game.S. Use the same save as taste().
    var state = clone(save || {});
    var result;
    booted.ns.Game.sandbox(state, function () {
      result = planPokeblock(booted, state, opts, PB);
    });
    return result;
  }

  function planPokeblock(booted, state, opts, PB) {
    window.PCC.rng.hasTrainer = function (s) { return !!(s && s.trainer); };
    window.PCC.rng.roll = function (s, kind, key, sub) { return booted.ns.Game.fixedRoll(kind, key, sub); };
    var mode = opts.mode === 'exact' ? 'exact' : 'hate';
    var like = PB.META[opts.like] ? opts.like : '';
    var hate = PB.META[opts.hate] ? opts.hate : '';
    if (hate && like === hate) like = '';
    var target = like || (PB.META[opts.target] ? opts.target : 'atk');
    var hates = (hate ? [hate] : (opts.hates || [])).filter(function (k) { return !!PB.META[k] && k !== target; });
    var rule = { mode: mode, like: mode === 'exact' ? like : '', hates: hate ? [hate] : [] };
    var mons = Array.isArray(state.mons) ? state.mons.filter(Boolean) : [];
    if (opts.detailOnly) {
      mons = mons.filter(function (m) { return String(m.uid) === String(opts.uid); });
      if (!mons.length) return { ok: false, error: '仓库已更新，请刷新性格列表。' };
    }
    var G0 = booted.ns.Game;
    var DEX0 = (G0 && G0.DEX) || {};
    function zh(id) {
      try { return booted.ns.I18N_DATA['zh-Hans'].pokemon[id][0]; }
      catch (e) {
        var D = booted.ns.Game.DEX || {};
        return (D[id] && D[id].name) || ('#' + id);
      }
    }
    function fmtNature(t) {
      var nat = PB.natureOf(t);
      return nat && nat.name ? nat.name : '';
    }
    function brief(best) {
      if (!best) return null;
      return {
        kind: best.kind, rainbow: best.rainbow, color: best.color, totalBp: best.totalBp,
        hate: best.hate, like: best.like, nature: best.nature, exact: !!best.exact,
        milestones: best.milestones || null
      };
    }
    var rows = mons.map(function (mon) {
      var t = mon && mon.taste;
      var out = {
        uid: mon && mon.uid, id: mon && mon.id, num: Number((DEX0[mon && mon.id] || {}).num) || (mon && mon.id), name: zh(mon && mon.id), level: (mon && mon.level) || 0,
        shiny: !!(mon && mon.shiny),
        legendary: !!(DEX0[mon && mon.id] && (DEX0[mon.id].legendary || DEX0[mon.id].mythical)),
        rarity: (typeof rarityOf === 'function' ? rarityOf(booted.ns, mon && mon.id) : null),
        taste: t || null, tasteText: t ? PB.formatTaste(t) : '未喂宝可方块',
        nature: t ? fmtNature(t) : '', valid: !!(t && PB.valid(t)), best: null, direct: null,
        current: false, hit: null, hits: 0, scanned: 0
      };
      var curLike = t && PB.valid(t) ? ((PB.ups(t) || [])[0] || '') : '';
      out.finished = !!(curLike && PB.ups(t).some(k=>PB.eff(t.up[k]) > 0.1));
      out.current = !!(t && PB.valid(t) && PB.matches({ hate: t.h, like: curLike }, rule));
      var fm = PB.findMatches(state, mon, rule, 200, 3, true);
      out.scanned = fm.scanned;
      out.hits = fm.hits.length;
      if (fm.hits.length) out.hit = { step: fm.hits[0].step, nature: fm.hits[0].nature || '', like: fm.hits[0].like || '', hate: fm.hits[0].hate || '' };
      if (like && like !== hate) {
        var cmp = PB.comparePlans(state, mon, like, [hate], 40);
        out.best = brief(cmp.bestBp);
        out.direct = brief(cmp.direct);
      }
      return out;
    });
    rows.sort(function (a, b) {
      return (a.current === b.current ? 0 : (a.current ? -1 : 1)) ||
        ((a.hit ? a.hit.step : 1e9) - (b.hit ? b.hit.step : 1e9)) ||
        (b.level - a.level) || (a.id - b.id);
    });
    var detail = null;
    var row = rows.find(function (r) { return String(r.uid) === String(opts.uid); }) || rows[0];
    if (row) {
      var mon = mons.find(function (m) { return String(m.uid) === String(row.uid); });
      if (mon) {
        var fm = PB.findMatches(state, mon, rule, 200, 5, true);
        var cmp = (like && like !== hate) ? PB.comparePlans(state, mon, like, [hate], 60) : { bestBp: null };
        detail = {
          uid: mon.uid, name: zh(mon.id), level: mon.level || 0,
          rarity: (typeof rarityOf === 'function' ? rarityOf(booted.ns, mon.id) : null),
          tasteText: mon.taste ? PB.formatTaste(mon.taste) : '未喂宝可方块', nature: mon.taste ? fmtNature(mon.taste) : '',
          mode: mode, like: like, hate: hate, current: !!row.current,
          bestBp: brief(cmp.bestBp), scanned: fm.scanned,
          hits: fm.hits.map(function (h) {
            return { step: h.step, nature: h.nature || '', like: h.like || '', hate: h.hate || '' };
          })
        };
      }
    }
    return {
      ok: true, mode: mode, like: like, hate: hate, target: target, hates: hates, inventory: PB.inventory(state),
      counts: { mons: rows.length, valid: rows.filter(function (r) { return r.valid; }).length },
      rows: rows, detail: detail
    };
  }

  function megaInfo(booted) {
    var ns = booted.ns;
    var M = ns.Mega, MC = ns.MegaChapters;
    if (!M || !M.GEMS) return { ok: false, error: '这个版本没有 Mega 数据。' };
    var REGION_ZH = { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯', alola: '阿罗拉', galar: '伽勒尔', paldea: '帕底亚' };
    var WX_ZH = { rain: '雨天', storm: '雷暴', snow: '下雪', blizzard: '暴风雪', sun: '晴天', fog: '雾', sand: '沙暴', gale: '强风', ash: '火山灰', breeze: '微风', night: '夜晚', day: '白天' };
    function tr(s) { try { return ns._t ? ns._t(s) : s; } catch (e) { return s; } }
    function zhName(id) {
      try { return ns.I18N_DATA['zh-Hans'].pokemon[id][0]; } catch (e) {
        try { return ns.Game.DEX[id].name; } catch (e2) { return String(id); }
      }
    }
    function whenZh(w) { return w ? (WX_ZH[w] || w) : ''; }
    function pct(r) { return (Math.round(Number(r) * 1000) / 10) + '%'; }
    function place(x) { return tr(String(x).replace(/^[a-z-]+:/, '')); }
    var gems = [], by = {};
    for (var i = 0; i < M.GEMS.length; i++) {
      var g = M.GEMS[i];
      var dex = null;
      try { dex = ns.Game.DEX[g.mega]; } catch (e) {}
      var base = dex ? (dex.base != null ? dex.base : (dex.num != null ? dex.num : null)) : null;
      var item = { key: g.key, mega: g.mega, base: base, name: base != null ? zhName(base) : '', sources: [] };
      gems.push(item); by[g.key] = item;
    }
    function add(key, src) {
      var item = by[key];
      if (item) item.sources.push(src);
    }
    function addMany(keys, src) { (keys || []).forEach(function (k) { add(k, src); }); }

    addMany(['venusaurite', 'charizardite-x', 'charizardite-y', 'blastoisinite'], {
      kind: '剧情礼物', text: '卡洛斯研究所的御三家礼物，妙蛙种子线给妙蛙花石，小火龙线按分支给 X/Y 喷火龙石，杰尼龟线给水箭龟石。同一存档只走一条线。'
    });
    try {
      var ug = ns.CONFIG.UNDERGROUND.MEGA_STONES;
      addMany(ug.KEYS || [], {
        kind: '地下晶洞', rate: ug.RATE,
        text: '通关卡洛斯后开启至尊晶洞，' + pct(ug.RATE) + ' 概率出一颗；普通/异色都未拥有时优先给没拿到的。'
      });
    } catch (e) {}
    add('alakazite', {
      kind: '游戏厅', text: '推币机首次获得胡地石时随机决定颜色。次数按拿到的 Mega 奖励计算，无法预测投币次数。'
    });

    (M.DROPS || []).forEach(function (d) {
      var keys = [].concat(d.gem);
      keys.forEach(function (key) {
        var fam = (d.fam || []).map(zhName).join(' / ');
        var at = (d.at || []).map(place).join('、');
        var txt = '野生 ' + fam + ' 携带，' + pct(d.rate) + (at ? '；' + at : '；该家族全图可掉') + (d.when ? '；' + whenZh(d.when) : '') + '；卡洛斯解锁后生效。';
        add(key, { kind: '野生携带', rate: d.rate, text: txt });
      });
    });
    (M.SPOTS || []).forEach(function (sp) {
      add(sp.gem, {
        kind: '定点', rate: M.SPOT_RATE,
        text: '定点 ' + place(sp.at) + '：队伍里带 ' + (sp.team || []).map(zhName).join(' / ') + '，' + pct(M.SPOT_RATE) + ' 概率；同一颗石 ' + (M.SPOT_GAP ?? 15) + ' 场战斗冷却' + (sp.when ? '；' + whenZh(sp.when) : '') + '。'
      });
    });
    Object.keys(M.RANK_GEMS || {}).forEach(function (baseId) {
      add(M.RANK_GEMS[baseId], {
        kind: '升阶', text: '达到 5 阶时，按 ' + zhName(+baseId) + ' 是否异色发放（普通/异色分开）。'
      });
    });
    if (M.TOWER_GEM) {
      add(M.TOWER_GEM.key, { kind: '爬塔', text: '战斗塔 ' + M.TOWER_GEM.floor + ' 层给普通，' + M.TOWER_GEM.shiny + ' 层给异色。' });
    }
    add('kangaskhanite', { kind: '孵蛋', text: '袋兽（115）孵蛋时给。' });
    add('audinite', { kind: '孵蛋', text: '培育屋放入差不多娃娃（531）后孵蛋，普通/异色各累计 ' + M.NURSE_EGGS + ' 枚时给。' });

    var chRate = null;
    try { chRate = ns.CONFIG.MEGA_CHAPTER; } catch (e) {}
    (MC && MC.RAIDS || []).forEach(function (r) {
      add(r.key, {
        kind: 'Mega 团本', rate: r.gem ?? chRate?.GEM,
        text: 'Mega 团本篇：' + (REGION_ZH[r.reg] || r.reg) + '「' + tr(r.chapter) + '」，' + (r.at || []).map(place).join(' / ') + (r.when ? '；' + whenZh(r.when) : '') + '；胜利 ' + (chRate ? pct(r.gem ?? chRate.GEM) : '5%') + ' 出石、' + (chRate ? pct(r.shiny?1:chRate.SHINY) : '10%') + ' 异色' + (r.trainer ? '；训练家 ' + r.trainer : '') + (r.shiny ? '；这颗固定异色' : '') + '。'
      });
    });

    var shinyFirst = M.SHINY_FIRST != null ? M.SHINY_FIRST : 0.1;
    var legend=(M.legendMegas?.()||[]).map(id=>({key:id,name:ns.Game.DEX[id]?.name||zhName(id)}));
    return {
      ok: true, gems: gems, legend: legend,
      shinyFirst: shinyFirst,
      note: '次数从现在起算，假设持续满足条件并领取每次掉落。共享奖池同步推进，不含找怪、等天气和战败。'
    };
  }


  function tradeSources(booted){
    const idx=booted.sourceIndex||(booted.sourceIndex=buildSourceIndex(booted.ns));
    const result={};
    for(const [id,sources] of Object.entries(idx.wild)){
      const first=sources.find(x=>!x.daily&&x.weights?.length)||sources.find(x=>x.daily);
      if(first)result[id]=first.regionName+' · 第'+first.num+'章'+(first.daily?' · 定点':'');
    }
    return result;
  }
  return { tradeSources, boot: boot, summary: summary, plan: plan, targetSearch: targetSearch, taste: taste, special: special, dex: dex, pokeblock: pokeblock, megaInfo: megaInfo, seedOf: seedOf, nanabHint: nanabHint };
});

});

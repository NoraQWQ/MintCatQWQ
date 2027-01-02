// Register the local module only on the dedicated offline sandbox page.
// Other contexts (including the static user script) initialize it normally.
(function(load){
  if(Array.isArray(globalThis.PCPWorkerParts)&&typeof document!=='undefined'&&document.currentScript?.hasAttribute('data-offline-module'))
    globalThis.PCPWorkerParts.push('('+load.toString()+')();');
  else load();
})(function(){
/* Disposable game instance. Never calls gameplay methods on the live tab. */
(function (root) {
  'use strict';
  const tiers = ['普通', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', '异色'];
  const clone = (x) => structuredClone(x);
  const key = (m) => String(m.uid);
  const signature = (list) => JSON.stringify(list.map(String).sort());

  function installEliteAccel(ns) {
    const G = ns.Game;
    const C = ns.CONFIG;
    if (typeof G.stopSaving === 'function') G.stopSaving();

    const memo1 = (fn) => {
      const cache = new Map();
      return (arg) => {
        let val = cache.get(arg);
        if (val === undefined && !cache.has(arg)) {
          val = fn(arg);
          cache.set(arg, val);
        }
        return val;
      };
    };

    if (ns.STORY) {
      const S = ns.STORY;
      for (const k of ['regionOf', 'chaptersOf', 'leagueOf', 'bandOf', 'aceOf', 'capOf']) {
        if (typeof S[k] === 'function') S[k] = memo1(S[k].bind(S));
      }
      if (typeof S.levelCap === 'function') {
        const origCap = S.levelCap.bind(S);
        let capLen = -1;
        let capLast;
        let capVal = 0;
        S.levelCap = (sv) => {
          const badges = sv?.badges;
          const len = badges ? badges.length : 0;
          const last = len ? badges[len - 1] : undefined;
          if (len === capLen && last === capLast) return capVal;
          capLen = len;
          capLast = last;
          capVal = origCap(sv);
          return capVal;
        };
      }
      if (typeof S.regionCap === 'function') {
        const origRegCap = S.regionCap.bind(S);
        let rLen = -1;
        let rLast;
        let rMap = null;
        S.regionCap = (sv, reg) => {
          const badges = sv?.badges;
          const len = badges ? badges.length : 0;
          const last = len ? badges[len - 1] : undefined;
          if (len !== rLen || last !== rLast) {
            rLen = len;
            rLast = last;
            rMap = new Map();
          }
          let val = rMap.get(reg);
          if (val === undefined) {
            val = origRegCap(sv, reg);
            rMap.set(reg, val);
          }
          return val;
        };
      }
    }

    if (ns.DAYTIME && typeof ns.DAYTIME.indoorNode === 'function') {
      const origIndoor = ns.DAYTIME.indoorNode.bind(ns.DAYTIME);
      const indoorCache = new WeakMap();
      ns.DAYTIME.indoorNode = (node) => {
        if (!node || typeof node !== 'object') return origIndoor(node);
        let val = indoorCache.get(node);
        if (val === undefined) {
          val = origIndoor(node);
          indoorCache.set(node, val);
        }
        return val;
      };
    }

    if (ns.FORMS) {
      const F = ns.FORMS;
      for (const k of ['baseOf', 'isMega', 'regionOf', 'seasonOf', 'hourOf']) {
        if (typeof F[k] === 'function') F[k] = memo1(F[k].bind(F));
      }
    }

    for (const k of ['candyFamily', 'singleOf', 'regionOfDex', 'isLegend', 'homeKey']) {
      if (typeof G[k] === 'function') G[k] = memo1(G[k].bind(G));
    }

    if (typeof G.movePower === 'function') {
      const origPow = G.movePower.bind(G);
      const powNormal = new Map();
      const powLearn = new Map();
      G.movePower = (moveKey, mon) => {
        const map = mon?.learn ? powLearn : powNormal;
        let val = map.get(moveKey);
        if (val === undefined) {
          val = origPow(moveKey, mon);
          map.set(moveKey, val);
        }
        return val;
      };
    }
    if (typeof G.moveAcc === 'function') {
      const origAcc = G.moveAcc.bind(G);
      const accNormal = new Map();
      const accLearn = new Map();
      G.moveAcc = (moveKey, mon) => {
        const map = mon?.learn ? accLearn : accNormal;
        let val = map.get(moveKey);
        if (val === undefined) {
          val = origAcc(moveKey, mon);
          map.set(moveKey, val);
        }
        return val;
      };
    }

    const foeStats = new Map();
    const foeMaxHp = new Map();
    const allyStats = new Map();
    const allyMaxHp = new Map();
    const atkPlain = new Map();
    const atkBan = new Map();
    const cardCache = new Map();
    const bestMoveCache = new Map();
    const towerFloorCache = new Map();
    const resetCallbacks = [];

    if (C.TOWER && typeof C.TOWER.LOG_EVERY === 'number') C.TOWER.LOG_EVERY = 1e9;

    if (typeof G.statsOf === 'function' && typeof G.maxHp === 'function') {
      const origStatsOf = G.statsOf.bind(G);
      const origMaxHp = G.maxHp.bind(G);

      G.statsOf = (mon, raw) => {
        const adv = G.S.adv;
        const lvCap = raw ? 0 : (adv?.event?.level ?? adv?.zone?.level ?? 0);
        const lv = mon.level;
        const rk = mon.rank || 0;
        const sm = mon.statMult || 1;
        const sh = mon.shiny ? 1 : 0;
        const rw = raw ? 1 : 0;
        const taste = mon.taste;
        if (mon.foe) {
          if (lv >= 0 && lv < 512 && (lv | 0) === lv && rk >= 0 && rk < 16) {
            const fk = (((mon.id * 512 + lv) * 16 + rk) * 2 + sh) * 2 + rw;
            const e = foeStats.get(fk);
            if (e && e.sm === sm && e.taste === taste) return e.v;
            const v = origStatsOf(mon, raw);
            if (!e) {
              if (foeStats.size > 16000) foeStats.clear();
              foeStats.set(fk, { sm, taste, v });
            } else if (sm === 1 && !taste) {
              e.sm = sm; e.taste = taste; e.v = v;
            }
            return v;
          }
          return origStatsOf(mon, raw);
        }
        if (mon.uid) {
          const elite = raw ? 0 : (adv?.zone?.elite || adv?.league?.tier || 0);
          const e = allyStats.get(mon.uid);
          if (e && e.id === mon.id && e.lv === lv && e.rk === rk && e.sm === sm &&
              e.sh === sh && e.rw === rw && e.taste === taste && e.lvCap === lvCap && e.elite === elite) {
            return e.v;
          }
          const v = origStatsOf(mon, raw);
          if (allyStats.size > 8000) allyStats.clear();
          allyStats.set(mon.uid, { id: mon.id, lv, rk, sm, sh, rw, taste, lvCap, elite, v });
          return v;
        }
        return origStatsOf(mon, raw);
      };

      G.maxHp = (mon) => {
        const adv = G.S.adv;
        const lvCap = adv?.event?.level ?? adv?.zone?.level ?? 0;
        const hb = adv?.zone && !adv.zone.mch ? 0 : 1;
        const lv = mon.level;
        const rk = mon.rank || 0;
        const sm = mon.statMult || 1;
        const hm = mon.hpMult || 1;
        const sh = mon.shiny ? 1 : 0;
        const taste = mon.taste;
        if (mon.foe) {
          if (lv >= 0 && lv < 512 && (lv | 0) === lv && rk >= 0 && rk < 16) {
            const fk = (((mon.id * 512 + lv) * 16 + rk) * 2 + sh) * 2 + hb;
            const e = foeMaxHp.get(fk);
            if (e && e.sm === sm && e.hm === hm && e.taste === taste) return e.v;
            const v = origMaxHp(mon);
            if (!e) {
              if (foeMaxHp.size > 16000) foeMaxHp.clear();
              foeMaxHp.set(fk, { sm, hm, taste, v });
            } else if (sm === 1 && hm === 1 && !taste) {
              e.sm = sm; e.hm = hm; e.taste = taste; e.v = v;
            }
            return v;
          }
          return origMaxHp(mon);
        }
        if (mon.uid) {
          const elite = adv?.zone?.elite || adv?.league?.tier || 0;
          const e = allyMaxHp.get(mon.uid);
          if (e && e.id === mon.id && e.lv === lv && e.rk === rk && e.sm === sm && e.hm === hm &&
              e.sh === sh && e.taste === taste && e.lvCap === lvCap && e.elite === elite && e.hb === hb) {
            return e.v;
          }
          const v = origMaxHp(mon);
          if (allyMaxHp.size > 8000) allyMaxHp.clear();
          allyMaxHp.set(mon.uid, { id: mon.id, lv, rk, sm, hm, sh, taste, lvCap, elite, hb, v });
          return v;
        }
        return origMaxHp(mon);
      };

      G.curHp = (mon) => {
        const m = G.maxHp(mon);
        return mon.hp == null ? m : (mon.hp < m ? mon.hp : m);
      };
    }

    if (typeof G.attacksOf === 'function') {
      const origAttacksOf = G.attacksOf.bind(G);
      G.attacksOf = (mon) => {
        const ban = mon.ban;
        const lv = mon.level;
        if (!ban || !ban.length) {
          if (ban !== undefined || !(mon.uid && (mon.uid[0] === 't' || mon.uid[0] === 'c') && mon.uid[1] === ':' && mon.src)) {
            if (lv >= 0 && lv < 512 && (lv | 0) === lv) {
              const pk = mon.id * 512 + lv;
              let v = atkPlain.get(pk);
              if (v === undefined) {
                v = origAttacksOf(mon);
                atkPlain.set(pk, v);
              }
              return v;
            }
          }
        } else if (mon.uid) {
          const e = atkBan.get(mon.uid);
          if (e && e.id === mon.id && e.lv === lv && e.ban === ban) return e.v;
          const v = origAttacksOf(mon);
          if (atkBan.size > 4000) atkBan.clear();
          atkBan.set(mon.uid, { id: mon.id, lv, ban, v });
          return v;
        }
        return origAttacksOf(mon);
      };
    }

    if (typeof G.cardStats === 'function') {
      const origCardStats = G.cardStats.bind(G);
      G.cardStats = (mon) => {
        if (!mon?.uid) return origCardStats(mon);
        const e = cardCache.get(mon.uid);
        const rk = mon.rank || 0;
        const sh = mon.shiny ? 1 : 0;
        const sm = mon.statMult || 1;
        const hm = mon.hpMult || 1;
        if (e && e.id === mon.id && e.lv === mon.level && e.rk === rk && e.sh === sh && e.taste === mon.taste && e.sm === sm && e.hm === hm) {
          return e.v;
        }
        const v = origCardStats(mon);
        if (cardCache.size > 4000) cardCache.clear();
        cardCache.set(mon.uid, { id: mon.id, lv: mon.level, rk, sh, taste: mon.taste, sm, hm, v });
        return v;
      };
    }

    if (typeof G.bestMoveAgainst === 'function') {
      const origBestMove = G.bestMoveAgainst.bind(G);
      G.bestMoveAgainst = (mon, types) => {
        if (!mon || !Array.isArray(types)) return origBestMove(mon, types);
        const ban = Array.isArray(mon.ban) && mon.ban.length ? mon.ban.join(',') : '';
        const mk = `${mon.id}|${mon.level}|${ban}|${types.join(',')}`;
        let v = bestMoveCache.get(mk);
        if (v === undefined) {
          v = origBestMove(mon, types);
          if (bestMoveCache.size > 6000) bestMoveCache.clear();
          bestMoveCache.set(mk, v);
        }
        return v;
      };
    }

    function wrapTower(mod, cfgKey) {
      if (!mod || !mod.run || !mod.team || !mod.left || !mod.fit || !C[cfgKey]) return;
      if (typeof mod.weekKey === 'function') {
        const origWeek = mod.weekKey.bind(mod);
        const weekCache = new Map();
        mod.weekKey = (t = G.time()) => {
          const day = Math.floor(t / 86400000);
          let v = weekCache.get(day);
          if (v === undefined) {
            v = origWeek(t);
            weekCache.set(day, v);
          }
          return v;
        };
      }
      if (typeof mod.levelOf === 'function') {
        mod.levelOf = memo1(mod.levelOf.bind(mod));
      }
      let cachedRun = null;
      let cachedFloor = -1;
      let within = null;
      let above = null;
      let banDone = null;
      let tplSig = '';
      let floorIdxCache = new Map();
      resetCallbacks.push(() => {
        cachedRun = null;
        cachedFloor = -1;
        within = null;
        above = null;
        banDone = null;
        tplSig = '';
        floorIdxCache.clear();
      });
      function prepare(run) {
        const mons = run.mons || [];
        if (banDone !== run) {
          banDone = run;
          const banByUid = new Map();
          for (const m of G.S.mons || []) {
            if (m.ban?.length) banByUid.set(m.uid, m.ban);
          }
          if (banByUid.size) {
            for (const m of mons) {
              if (m.ban === undefined) m.ban = (m.src && banByUid.get(m.src)) || [];
            }
          } else {
            for (const m of mons) {
              if (m.ban === undefined) m.ban = [];
            }
          }
        }
        const fl = run.floor;
        if (cachedRun === run && cachedFloor === fl) return;
        cachedRun = run;
        cachedFloor = fl;
        const len = mons.length;
        const sig = len > 0 ? `${len}|${mons[0].uid}|${mons[len - 1].uid}` : '0';
        if (sig !== tplSig) {
          tplSig = sig;
          floorIdxCache.clear();
        }
        let pair = floorIdxCache.get(fl);
        if (!pair) {
          const cfg = C[cfgKey];
          const floorLv = mod.levelOf(fl);
          const minLv = cfg.MARGIN == null ? -Infinity : floorLv - cfg.MARGIN;
          const maxLv = cfg.ABOVE == null ? Infinity : floorLv + cfg.ABOVE;
          const seen = new Set();
          const wIdx = [];
          const aIdx = [];
          for (let idx = 0; idx < len; idx++) {
            const m = mons[idx];
            if (G.DEX[m.id]?.unique) continue;
            const singleKey = G.singleOf(m.id) || m.id;
            if (seen.has(singleKey)) continue;
            seen.add(singleKey);
            if (m.level < minLv) continue;
            if (m.level <= maxLv) wIdx.push(idx);
            else aIdx.push(idx);
          }
          if (aIdx.length > 1) {
            const scores = new Map();
            for (const idx of aIdx) {
              const st = G.statsOf(mons[idx]);
              scores.set(idx, st.hp + st.atk + st.def + st.spa + st.spd + st.spe);
            }
            aIdx.sort((a, b) => mons[a].level - mons[b].level || scores.get(a) - scores.get(b));
          }
          pair = [Int32Array.from(wIdx), Int32Array.from(aIdx)];
          floorIdxCache.set(fl, pair);
        }
        within = pair[0];
        above = pair[1];
      }
      const alive = (m) => m.hp == null || m.hp > 0;
      const teamSize = C[cfgKey].TEAM || C.TEAM_SIZE || 6;
      mod.team = () => {
        const r = mod.run();
        if (!r) return [];
        prepare(r);
        const mons = r.mons;
        const out = [];
        for (let i = 0; i < within.length; i++) {
          const m = mons[within[i]];
          if (alive(m)) {
            out.push(m.uid);
            if (out.length >= teamSize) return out;
          }
        }
        for (let i = 0; i < above.length; i++) {
          const m = mons[above[i]];
          if (alive(m)) {
            out.push(m.uid);
            if (out.length >= teamSize) return out;
          }
        }
        return out;
      };
      mod.left = () => {
        const r = mod.run();
        if (!r) return 0;
        prepare(r);
        const mons = r.mons;
        let count = 0;
        for (let i = 0; i < within.length; i++) if (alive(mons[within[i]])) count++;
        for (let i = 0; i < above.length; i++) if (alive(mons[above[i]])) count++;
        return count;
      };
      mod.fit = () => {
        const r = mod.run();
        if (!r) return 0;
        prepare(r);
        return within.length + above.length;
      };
    }
    wrapTower(ns.Tower, 'TOWER');
    if (ns.CandyRun && typeof ns.CandyRun.levelOf === 'function') {
      ns.CandyRun.levelOf = memo1(ns.CandyRun.levelOf.bind(ns.CandyRun));
    }

    if (ns.Tower && typeof ns.Tower.floorOf === 'function') {
      const origFloorOf = ns.Tower.floorOf.bind(ns.Tower);
      ns.Tower.floorOf = (fl, wk) => {
        const week = wk ?? ns.Tower.weekKey();
        const k = week + '|' + fl;
        let v = towerFloorCache.get(k);
        if (v === undefined) {
          v = origFloorOf(fl, week);
          if (towerFloorCache.size > 1200) towerFloorCache.clear();
          towerFloorCache.set(k, v);
        }
        return v;
      };
    }

    return function resetSaveCaches() {
      foeStats.clear();
      foeMaxHp.clear();
      allyStats.clear();
      allyMaxHp.clear();
      atkPlain.clear();
      atkBan.clear();
      cardCache.clear();
      bestMoveCache.clear();
      towerFloorCache.clear();
      for (const fn of resetCallbacks) fn();
    };
  }

  let cached = null;
  // Only the isolated simulator uses this snapshot. The game reads these two
  // methods during each damage calculation, after the live UI has gone away.
  function setEncounter(eng,opts){
    const w=eng.ns.WorldBoss;
    if(!w?.trio)return;
    if(!eng.worldFns)eng.worldFns={trio:w.trio,trioHp:w.trioHp};
    const trio=opts.mode==='world_boss'&&opts.tier&&opts.plates?.length===3?opts.plates:null;
    const hp=trio&&Array.isArray(opts.hp)&&opts.hp.length===4&&opts.hp.every(n=>Number.isFinite(n)&&n>0)?opts.hp:null;
    const key=JSON.stringify([trio,hp]);
    if(key===eng.encounterKey)return;
    eng.encounterKey=key;
    w.trio=()=>trio;
    w.trioHp=()=>hp||eng.worldFns.trioHp({});
    eng.resetCaches();
  }

  function getEngine(api, rules, raw) {
    if (!cached || cached.build !== rules.build || cached.src !== rules.src || cached.lang !== rules.lang) {
      const booted = api.boot(rules.src, rules.lang, Date.now(), { mutable: true });
      const resetCaches = installEliteAccel(booted.ns);
      cached = { build:rules.build, src:rules.src, lang:rules.lang, ns: booted.ns, env: booted.env, resetCaches, raw: null, save: null };
    }
    if (raw != null && cached.raw !== raw) {
      const s = JSON.parse(raw);
      cached.env.store.set(cached.ns.CONFIG.SAVE_KEY, raw);
      cached.ns.Game.load();
      if (!s.trainer?.id || String(cached.ns.Game.S.trainer?.id) !== String(s.trainer.id)) {
        throw Error('模拟副本加载失败。');
      }
      cached.resetCaches();
      cached.raw = raw;
      cached.save = s;
      cached.roster = cached.index = null;
    }
    return cached;
  }

  function makeBattleState(save, team, u, nodes, teamKey, zoneId) {
    const mons = new Array(team.length);
    for (let i = 0; i < team.length; i++) mons[i] = { ...team[i] };
    const nodeCopies = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) nodeCopies[i] = { ...nodes[i] };
    let eliteCopy = save.elite ? { ...save.elite } : {};
    if (zoneId != null && eliteCopy[zoneId]) eliteCopy[zoneId] = clone(eliteCopy[zoneId]);
    return {
      ...save,
      mons,
      team: u.slice(),
      road: [],
      teamAway: {},
      eventTeams: teamKey ? { [teamKey]: u.slice() } : {},
      stats: save.stats ? { ...save.stats } : {},
      items: save.items ? { ...save.items } : {},
      zoneWins: save.zoneWins ? { ...save.zoneWins } : {},
      elite: eliteCopy,
      tower: save.tower ? { ...save.tower, run: null } : {},
      candy: save.candy ? { ...save.candy, run: null } : {},
      adv: {
        ...save.adv,
        event: null,
        zone: null,
        tower: null,
        league: null,
        pending: null,
        battle: null,
        node: 0,
        nodes: nodeCopies,
      },
    };
  }

  function previous(s, id, history) {
    const out = {};
    for (let t = 0; t <= 6; t++) {
      const rows = history?.[t]?.filter?.((r) => Array.isArray(r.u) && r.u.length);
      if (rows?.length) out[t] = rows;
    }
    const add = (t, v) => {
      if (!v?.length || !Number.isInteger(t) || t < 0 || t > 6) return;
      const u = v.map((x) => x?.uid ?? x).filter((x) => typeof x === 'string' || typeof x === 'number').map(String);
      if (u.length && !(out[t] || []).some((r) => signature(r.u) === signature(u))) (out[t] ??= []).push({ u, n: 1, w: 1 });
    };
    const e = s.elite?.[id];
    add(0, s.zoneWins?.[id]?.mons);
    add(e?.r?.t ?? e?.t, e?.r?.team ?? e?.team);
    add(6, e?.cx?.team);
    return out;
  }

  function target(ns, opts, tier) {
    const { LegendZones: L, Game: G, CONFIG: C, STORY: X } = ns;
    if (opts.mode === 'league_elite') {
      const reg = opts.region;
      const nodes = [];
      for (const ch of X.chaptersOf(reg).filter((i) => X.CHAPTERS[i].league)) {
        const steps = X.CHAPTERS[ch].steps;
        const gym = steps.find((v) => v.kind === 'gym');
        const heal = steps.find((v) => v.kind === 'heal');
        if (!gym?.team) continue;
        const f = { ch, name: gym.name, bg: gym.bg, fallback: gym.fallback, scene: gym.scene };
        if (heal && tier) nodes.push({ ...f, name: heal.name, type: 'heal', bg: 'pokecenter', fallback: heal.bg });
        nodes.push({
          ...f,
          type: 'gym',
          gym: { ...gym, badge: null, keep: false, power: (gym.power || 1) * (C.ELITE.LEAGUE.POWER[tier] ?? 1) },
          leagueElite: tier,
          team: gym.team.map(([id, lv]) => [id, tier ? C.MAX_LEVEL : lv]),
        });
      }
      if (!nodes.length) throw Error('当前游戏没有该地区的联盟关卡。');
      return { id: reg, reg, foes: [...new Set(nodes.flatMap((x) => x.team?.map((v) => v[0]) || []))], tier, rank: tier, nodes, teamKey: 'league:' + reg, title: '联盟 · ' + tiers[tier] + (tier ? '' : '连战') };
    }
    const world=opts.mode==='world_boss', plates=world&&tier?opts.plates||[]:[];
    if(world&&tier&&![1,3].includes(plates.length)||plates.some(t=>!Object.hasOwn(ns.TYPES,t)))throw Error('请核对阿尔宙斯属性。');
    const [id, foe] = world ? [493, plates.length===1 ? ns.FORMS.plateForm(plates[0])??493 : 493] : String(opts.boss).split(':').map(Number);
    const z = L.get(id);
    if (!z || !G.DEX[foe] || !Number.isInteger(tier) || !tiers[tier]) throw Error('本次游戏规则未识别该目标，请刷新后重选。');
    const chroma = tier === 6;
    const rank = chroma ? 5 : z.mega && !tier ? 1 : tier;
    const level = rank ? C.MAX_LEVEL : z.level;
    const zone = { id, foe, level, ...(rank ? { elite: rank } : {}), ...(chroma ? { chroma: 2 } : {}), ...(!tier && z.mega ? { mcap: true } : {}) };
    const node = {
      name: z.zone,
      bg: z.bg,
      fallback: z.fallback,
      scene: z.scene,
      sky: z.sky,
      habitat: z.habitat,
      ...('weather' in z ? { weather: z.weather } : {}),
      ...(z.weatherDamage ? { weatherDamage: z.weatherDamage } : {}),
      type: 'static',
      id: foe,
      level,
      zone: id,
      ...(rank ? { elite: rank } : {}),
      ...(chroma ? { chroma: 2, shiny: true } : {}),
      ...(z.mega ? { where: ns.MegaRaid.PLACE } : {}),
    };
    return { id, foes: plates.length===3?plates.map(t=>ns.FORMS.plateForm(t)??493):[foe], tier, rank, zone, nodes: [node], teamKey: 'zone:' + id, title: G.DEX[foe].name + ' · ' + tiers[tier] + (chroma || !tier ? '捕捉战' : '') };
  }

  function encounter(ns, save, t, team, seed, u=team.map(m=>m.uid)) {
    const { Game: G, Adventure: A } = ns;
    const state = makeBattleState(save, team, u, t.nodes, t.teamKey, t.zone ? t.id : null);
    return G.sandbox(state, () => {
      const a = state.adv;
      if (t.zone) {
        a.zone = { ...t.zone, back: a.chapter, won: true };
        a.nodes[0].ch = a.chapter;
      }
      if (t.reg) a.league = { reg: t.reg, tier: t.tier, back: a.chapter, tries: 1, team: [...u] };
      G.setDice(G.awayDice(seed));
      try {
        G.healTeam();
        if(state.road.length!==u.length || !u.every(id=>state.road.includes(id)))return null;
        let lastTurn = 0;
        let rounds = 0;
        let damage = 0;
        let hp = 0;
        let power = 0;
        let totalHP = 0;
        for (let j = 0; j < 4000; j++) {
          const before = a.battle;
          const events = A.step();
          if (a.battle && before !== a.battle) {
            lastTurn = 0;
            power = a.battle.power;
            hp = a.battle.enemies?.reduce((v, x) => v + (x.hp || 0), 0) || 0;
            totalHP += hp;
          }
          const b = before || a.battle;
          if (!j && t.zone && a.zone) delete a.zone.won;
          if (b) {
            rounds += Math.max(0, (b.turn || 0) - lastTurn);
            lastTurn = b.turn || 0;
          }
          for (const ev of events) {
            if (ev.type === 'attack' && ev.side === 'ally') damage += ev.damage || 0;
            const meter = ev.type === 'meter' && t.zone;
            const lost = ev.type === 'defeat' || ev.type === 'fled' || ev.type === 'leagueLose';
            if (meter || lost || ev.type === 'leagueWin' || (ev.type === 'victory' && (t.zone || !a.league || a.node >= t.nodes.length))) {
              const won = meter ? !!ev.won : !lost;
              if (meter) damage = ev.rows.reduce((n, row) => n + (row.dealt || 0), 0);
              return { won, rounds: rounds || j + 1, left: won ? state.mons.slice(0, u.length).filter((m) => m.hp > 0).length : 0, power, hp, damage: damage / Math.max(1, totalHP) };
            }
          }
          if (t.reg && !a.league) return { won: state.mons.some((m) => m.hp > 0), rounds: rounds || j + 1, left: state.mons.filter((m) => m.hp > 0).length, power, hp, damage };
          if (t.zone && j && !a.battle) break;
        }
        throw Error('当前游戏的战斗结算格式已改变，未生成胜率。');
      } finally {
        G.setDice(null);
      }
    });
  }

  function candidates(ns, save, t, pool, old) {
    const { Game: G, Adventure: A, EliteTeam: E, FightSearch: F, CONFIG: C } = ns;
    const candState = {
      ...save,
      mons: pool,
      eventTeams: { ...(save.eventTeams || {}) },
    };
    return G.sandbox(candState, () => {
      const legal = t.zone ? new Set((G.S.eventTeams[t.teamKey] = pool.map((x) => x.uid), G.zoneTeam(t.id)).map(String)) : null;
      const list = pool.filter((m) => !legal || legal.has(key(m)));
      const arena = F && t.zone ? ns.FightSim.arena({zone:t.id,foe:t.zone.foe,elite:t.rank,chroma:!!t.zone.chroma}) : null;
      const subset = F ? F.thin(list,t.rank,!t.rank) : t.zone && E.has(t.foes[0], !t.rank) && E.has(t.foes[0], false) && list.length > 140 ? E.near(list, t.foes[0], t.rank, 108) : list;
      const foeObjs = t.foes.map((foe) => ({ id: foe, level: C.MAX_LEVEL, boss: !!t.zone, ...(t.rank ? { rank: t.rank, elite: t.rank } : {}) }));
      const hasWorth = t.foes.map((foe) => !!(t.zone && E?.has(foe, !t.rank)));
      const ranked = subset.map((m) => {
        let w = 0;
        let alt = 0;
        for (let fi = 0; fi < t.foes.length; fi++) {
          const foe = t.foes[fi];
          const c = A.counterParts(m, foeObjs[fi], C.MAX_LEVEL);
          const v = Math.log(Math.max(1, c.value)) + Math.min(2, (c.dot || 0) + (c.para || 0));
          alt += v;
          w += hasWorth[fi] ? E.worth(m, foe, t.rank) : v;
        }
        const value=arena?F.worth(arena,m):NaN;
        return { m, w:Number.isFinite(value)?value:w/t.foes.length, alt:alt/t.foes.length };
      }).filter((x) => Number.isFinite(x.w) && Number.isFinite(x.alt)).sort((a, b) => b.w - a.w);
      const max = C.TEAM_SIZE || 6;
      const seen = new Set();
      const teams = [];
      const add = (team) => {
        if (!team.length) return;
        const sig = JSON.stringify(team.map(key));
        if (!seen.has(sig)) {
          seen.add(sig);
          teams.push(team);
        }
      };
      function selectTeam(rows){
        if(!F)return E.team(rows,max,!t.rank).map(x=>x.m);
        const sorted=rows.slice().sort((a,b)=>b.w-a.w);
        const legal=F.rules(sorted,!t.rank,t.rank?C.ELITE.LEGENDS||Infinity:Infinity,[]);
        const chosen=[];
        for(let i=0;i<sorted.length&&chosen.length<max;i++)if(legal(chosen,i))chosen.push(i);
        return chosen.map(i=>sorted[i].m);
      }
      if(arena){
        const cap=t.rank?C.ELITE.LEGENDS||Infinity:Infinity;
        const match=F.run(F.search({arena,mons:list,size:max,free:!t.rank,tier:t.rank,cap,effort:0.35,ms:500}));
        if(match?.team?.length)add(match.team);
      }
      function build(fn) {
        const ranked2 = ranked.map((x, i) => ({ m: x.m, w: fn(x, i) }));
        return selectTeam(ranked2);
      }
      const base = build((x) => x.w);
      add(base);
      add(build((x) => x.alt));
      add([...base].reverse());
      if (t.zone && base.length) {
        const focused = base.map((m) => {
          const ban = new Set(m.ban || []);
          const types = G.DEX[t.foes[0]].types;
          const preferred = G.bestMoveAgainst(m, types)?.key;
          if (!preferred) return m;
          for (const [lvl, id] of G.learnOf(m)) {
            const mv = ns.MOVES[id];
            if (lvl > m.level || id === preferred || !mv || !G.movePower(id, m) || C.MOVE_BLACKLIST.includes(id)) continue;
            const eff = types.reduce((x, y) => x * (ns.TYPE_CHART[mv.type]?.[y] ?? 1), 1);
            if (eff < 1) ban.add(id);
          }
          return { ...m, ban: [...ban] };
        });
        if (focused.some((m, i) => m.ban?.length > (base[i].ban?.length || 0))) teams.push(focused);
      }
      const allUsed = new Set(Object.values(old).flatMap((rows) => rows.flatMap((x) => x.u)));
      if (allUsed.size) add(build((x) => x.w - (allUsed.has(key(x.m)) ? 10 : 0)));
      const byKey = new Map(list.map((m) => [key(m), m]));
      const past = [save.eventTeams?.[t.teamKey], save.team, ...(old[t.tier] || []).slice(0, 2).map((v) => v.u)];
      for (const ids of past) {
        if (ids?.length) {
          const sub = ids.map((k) => byKey.get(String(k))).filter(Boolean);
          if (sub.length === base.length && selectTeam(sub.map((m) => ({ m, w: 1 }))).length === sub.length) add(sub);
        }
      }
      for (const m of base) add(build((x) => x.w - (key(x.m) === key(m) ? 1e4 : 0)));
      if (!t.rank) add(build((x) => x.w + (x.m.shiny ? 5 : 0)));
      return teams;
    });
  }

  function catalog(ns, build) {
    const { LegendZones: L, Game: G, STORY: X, CONFIG: C } = ns;
    const list = (zones) => zones.flatMap((z) => (z.forms || [z.id]).filter((id) => G.DEX[id]).map((id) => ({
      name: G.DEX[id].name,
      region: z.region || 'kalos',
      key: z.id + ':' + id,
      drive: !!z.chromaOf,
      chroma: !!C.ELITE.CHROMA,
    })));
    const keys = ['normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'];
    const labels = '一般 火 水 草 电 冰 格斗 毒 地面 飞行 超能力 虫 岩石 幽灵 龙 恶 钢 妖精'.split(' ');
    return {
      version: build,
      legendBosses: list(L.ZONES),
      megaZoneBosses: list(L.MEGA_ZONES),
      hasArceusBattle: !!L.get(493),
      leagueRegions: X.REGIONS.filter((x) => x.key).map((x) => ({
        key: x.key,
        name: ({ kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯' })[x.key] || x.key,
        rooms: L.leagueMembers(x.key).length,
      })).filter((x) => x.rooms),
      typeNames: Object.fromEntries(keys.map((k, i) => [k, labels[i]])),
      tasteNames: { ...(C.BLOC_BOSS.MULTI ? {[C.BLOC_BOSS.MULTI.TASTE]:'多彩 · 周末'} : {}), atk: '辣', def: '酸', spa: '涩', spd: '苦', spe: '甜' },
      blocNames: Object.fromEntries(C.BLOC_BOSS.BOSSES.filter((id) => G.DEX[id]).map((id) => [id, G.DEX[id].name])),
    };
  }

  function packTeam(ns, map, team) {
    return team.map((m) => {
      const banKeys = Array.isArray(m.ban) ? m.ban : [];
      return {
        id: m.id,
        level: m.level,
        name: ns.Game.DEX[m.id].name,
        shiny: !!m.shiny,
        rank: m.rank || 0,
        boxIndex: map.get(key(m)).index,
        banKeys,
        ban: banKeys.map((k) => ns.MOVES[k]?.name || k),
      };
    });
  }

  // One roster per isolated snapshot, shared by preparation, trials and
  // the final report. Ordering matters for exclusion and formation slots.
  function buildPool(eng, keys) {
    const last=eng.roster;
    if(last && keys.length===last.keys.length && keys.every((k,i)=>k===last.keys[i]))return last;
    const {ns,save}=eng,G=ns.Game;
    const index=eng.index??=new Map([...save.mons,...(save.under?.slots||[]).flatMap(x=>x?.mons||[])].map(m=>[key(m),m]));
    const map=new Map(),pool=[],members=new Map();
    for(let i=0;i<keys.length;i++){
      const k=keys[i],m=index.get(k);
      map.set(k,{index:i,id:m?.id});
      if(!m||!G.DEX[m.id]||m.lent)continue;
      pool.push(m);members.set(k,m);
    }
    return eng.roster={index,map,pool,members,keys:keys.slice()};
  }

  function runSpecialTrial(ns, s, opts, team, seed, node, floor, limit) {
    const { Game: G, Adventure: A, Tower: T, CandyRun: C, BlocBoss: B, CONFIG: cfg } = ns;
    const candy = opts.mode === 'candy';
    const bloc = opts.mode === 'bloc';
    const climb = opts.towerSubMode === 'climb';
    const single = !candy && !bloc && !climb;
    const U = candy ? C : T;
    if (bloc) {
      const state = makeBattleState(s, team, team.slice(0, cfg.TEAM_SIZE).map((m) => m.uid), [], null, null);
      return G.sandbox(state, () => {
        G.setDice(G.awayDice(seed));
        try {
          const p = B.plan(team, { day: B.dayKey(), boss: opts.blocBossId, taste: opts.blocTaste }, seed);
          return { v: p.step, h: p.dmg };
        } finally {
          G.setDice(null);
        }
      });
    }
    const state = makeBattleState(s, team, team.slice(0, cfg.TEAM_SIZE).map((m) => m.uid), [], null, null);
    return G.sandbox(state, () => {
      G.setDice(G.awayDice(seed));
      try {
        const a = state.adv;
        const run = candy
          ? (C.state().run = {
              day: C.dayKey(),
              type: opts.candyType,
              from: 1,
              floor: 1,
              ms: 0,
              at: G.time(),
              got: {},
              skipPaid: true,
              mons: state.mons.map((m) => ({ uid: 'c:' + m.uid, src: m.uid, id: m.id, level: Math.min(m.level, 100), xp: 0, shiny: !!m.shiny, rank: m.rank, taste: m.taste, ban: m.ban })),
            })
          : T.newRun();
        if (!run?.mons?.length) throw Error('没有可出战的成员。');
        run.floor = floor;
        Object.assign(a, { tower: { back: a.chapter, ...(candy ? { kind: 'candy' } : {}) }, nodes: [single ? { ...node } : U.floorNode(floor)] });
        let rounds = 0;
        const lead = U.team().map((uid) => run.mons.find((m) => m.uid === uid)?.src).filter(Boolean);
        for (let j = 0; j < 180000; j++) {
          const b = a.battle;
          const oldTurn = b?.turn || 0;
          A.step();
          if (b) rounds += Math.max(0, b.turn - oldTurn);
          if (run.floor > limit || !U.run() || !a.tower) {
            return { v: single ? +(run.floor > limit) : Math.min(limit, run.floor - 1), h: rounds, left: run.mons.filter((x) => x.hp > 0).length, lead, n: run.mons.length };
          }
        }
        throw Error('关卡超出模拟步数上限，已中止本次试算。');
      } finally {
        G.setDice(null);
      }
    });
  }

  function prepare(api, rules, raw, input, progress = () => {}) {
    const opts = input.options;
    const eng = getEngine(api, rules, opts.mode === 'catalog' ? null : raw);
    const ns = eng.ns;
    const G = ns.Game;
    if (opts.mode === 'catalog') return { done: true, result: catalog(ns, rules.build) };
    setEncounter(eng,opts);
    const s = eng.save;
    if (!['candy', 'bloc'].includes(opts.mode) && opts.towerSubMode !== 'climb' && ![100, 300, 1000].includes(opts.runs) || (!ns.FightSearch?.rules && !ns.EliteTeam?.team) || !ns.Adventure?.step) {
      throw Error('游戏战斗接口或场数不符合预期。');
    }
    const { map, pool } = buildPool(eng, input.keys);

    if (['tower', 'bloc', 'candy'].includes(opts.mode)) {
      const { Adventure: A, Tower: T, CandyRun: C, BlocBoss: B, CONFIG: cfg } = ns;
      const candy = opts.mode === 'candy';
      const bloc = opts.mode === 'bloc';
      const climb = opts.towerSubMode === 'climb';
      const single = !candy && !bloc && !climb;
      const totalRuns = single ? opts.runs : climb ? 80 : 100;
      const floor = single ? opts.towerFloor : 1;
      const limit = candy ? 120 : climb ? opts.towerMaxFloor : floor;
      const tasteMap = { ...(cfg.BLOC_BOSS.MULTI ? { [cfg.BLOC_BOSS.MULTI.TASTE]: '多彩 · 周末' } : {}), atk: '辣', def: '酸', spa: '涩', spd: '苦', spe: '甜' };
      const title = bloc ? '宝可方块 · ' + G.DEX[opts.blocBossId].name + (tasteMap[opts.blocTaste] ? ' · ' + tasteMap[opts.blocTaste] : '') : candy ? '糖果工厂' : climb ? '对战塔 · 全盒接力' : '对战塔 · F' + floor;
      progress({ tier: title, i: 0, n: totalRuns, total: 1, part: 1 });
      let node = null;
      const choices = G.sandbox(makeBattleState(s, pool, [], [], null, null), () => {
        if (climb) return [pool];
        let foes;
        let cap = cfg.TEAM_SIZE;
        if (bloc) {
          foes = [opts.blocBossId];
          cap = cfg.BLOC_BOSS.TEAM;
        } else if (candy) {
          foes = C.poolOf(opts.candyType).map((x) => x.id);
          cap = cfg.CANDY_RUN.TEAM;
        } else {
          const want = [opts.towerTheme1, opts.towerTheme2].sort().join('/');
          if (opts.towerTheme1 === opts.towerTheme2) throw Error('请选择两种不同属性。');
          node = T.floorNode(floor);
          if (node.theme.slice().sort().join('/') !== want) {
            let data;
            for (let i = 0; i < 4096; i++) {
              const week = 'practice-' + i;
              if (T.themeOf(floor, week).slice().sort().join('/') === want) {
                data = T.floorOf(floor, week);
                break;
              }
            }
            if (!data) throw Error('当前游戏无法生成这组对战塔属性。');
            Object.assign(node, { theme: data.theme, team: data.team, statMult: data.statMult });
          }
          foes = node.team.map((v) => v[0]);
        }
        if (!foes?.length) throw Error('游戏未提供该活动的对手。');
        const allowed = pool.filter((m) => (bloc ? B.allowed(m) : candy ? C.allowed(m) : true));
        const foeObjs = foes.map((id) => ({ id, boss: bloc, level: 100 }));
        const sorted = allowed.map((m) => {
          let sum = 0;
          for (let fi = 0; fi < foeObjs.length; fi++) sum += Math.log1p(A.counterParts(m, foeObjs[fi], 100).value);
          return { m, w: sum / foeObjs.length };
        }).sort((a, b) => b.w - a.w);
        const select = (rows) => {
          const out = [];
          for (const { m } of rows) {
            if (!out.some((x) => G.beingOf(x) === G.beingOf(m) || G.teamApart(x, m) || (G.isMegaMon(x) && G.isMegaMon(m)))) {
              out.push(m);
              if (out.length === cap) break;
            }
          }
          return out;
        };
        const first = select(sorted);
        const teams = [first];
        for (const m of first.slice(0, bloc ? 8 : 3)) teams.push(select(sorted.filter((x) => x.m !== m)));
        teams.push([...first].reverse());
        return teams.filter((tm) => tm.length);
      });
      if (!choices.length) throw Error('没有可参战的成员。');
      let bestTeam;
      if (choices.length === 1) {
        bestTeam = choices[0];
      } else {
        const shortN = candy ? 2 : single ? 8 : 20;
        const ranked = choices.map((tm) => {
          let sv = 0;
          let sh = 0;
          let sl = 0;
          for (let i = 0; i < shortN; i++) {
            const st = runSpecialTrial(ns, s, opts, tm, 5000 + i, node, floor, limit);
            sv += st.v || 0;
            sh += st.h || 0;
            sl += st.left || 0;
          }
          return { team: tm, v: sv / shortN, h: sh / shortN, left: sl / shortN };
        }).sort((a, b) => b.v - a.v || (bloc ? b.h - a.h : b.left - a.left));
        bestTeam = ranked[0].team;
      }
      return {
        done: false,
        kind: 'special',
        title,
        progressTier: title,
        totalRuns,
        offset: 13000,
        floor,
        limit,
        node,
        count: pool.length,
        omitted: map.size - pool.length,
        teamSpec: climb ? null : bestTeam.map((m) => ({ uid: key(m), ban: Array.isArray(m.ban) ? m.ban : null })),
        climb,
      };
    }

    const tier = opts.tier || 0;
    const t = target(ns, opts, tier);
    const old = t.zone ? previous(s, t.id, input.history) : {};
    progress({ tier: tiers[tier], i: 0, n: opts.runs, part: 1, total: 1 });
    const choices = candidates(ns, s, t, pool, old);
    function evalShort(team, n, offset, cutoff) {
      const u=team.map(m=>m.uid);
      let wins = 0;
      let alive = 0;
      let rounds = 0;
      let damage = 0;
      for (let i = 0; i < n; i++) {
        // Even winning every remaining battle cannot beat this shortlist.
        // Keep exact ties for the damage and speed tie-breakers.
        if (cutoff) {
          const left = n - i, bestWins = wins + left;
          if (opts.speedFarm) {
            const fastest = (rounds + left) / bestWins;
            if (bestWins / n / fastest < cutoff.score[0]) return null;
          } else if (bestWins < cutoff.wins ||
              (bestWins === cutoff.wins && alive + left * team.length < cutoff.alive)) return null;
        }
        const trial = encounter(ns, s, t, team, offset + i,u);
        if (!trial) return null;
        if (trial.won) {
          wins++;
          rounds += trial.rounds;
          alive += trial.left;
        }
        damage += trial.damage;
      }
      const speed = wins ? rounds / wins : Infinity;
      const rate = wins / n;
      const score = opts.speedFarm ? [wins ? rate / speed : 0, rate, damage / n, alive] : [rate, alive / n, damage / n, -speed];
      return { team, score, wins, alive };
    }
    const compare = (a, b) => {
      for (let i = 0; i < a.score.length; i++) if (a.score[i] !== b.score[i]) return b.score[i] - a.score[i];
      return 0;
    };
    const shortlist=[];
    for(const team of choices){
      const result=evalShort(team,6,1000,shortlist[2]);
      if(!result)continue;
      shortlist.push(result);shortlist.sort(compare);
      if(shortlist.length>3)shortlist.pop();
    }
    let best;
    for(const {team} of shortlist){
      const r=evalShort(team,24,3000,best);
      if(r&&(!best||compare(r,best)<0))best=r;
    }
    if(!best)throw Error('未找到符合当前游戏出战限制的队伍，请检查排除项。');
    return {
      done: false,
      kind: 'search',
      title: t.title,
      tier,
      progressTier: tiers[tier],
      totalRuns: opts.runs,
      offset: 9000,
      count: pool.length,
      omitted: map.size - pool.length,
      old,
      teamSpec: best.team.map((m) => ({ uid: key(m), ban: Array.isArray(m.ban) ? m.ban : null })),
    };
  }

  function resolveTeamSpec({pool,members}, job) {
    if (job.climb || !job.teamSpec) return pool;
    return job.teamSpec.map((spec) => {
      const m = members.get(spec.uid);
      if (!m) throw Error('团队成员解析失败。');
      if (spec.ban && spec.ban !== m.ban) return { ...m, ban: spec.ban };
      return m;
    });
  }

  function evalSlice(api, rules, raw, input, job, startIdx, endIdx, onDelta = () => {}) {
    const opts = input.options;
    const eng = getEngine(api, rules, raw);
    setEncounter(eng,opts);
    const ns = eng.ns;
    const s = eng.save;
    const team = resolveTeamSpec(buildPool(eng,input.keys),job);

    if (job.kind === 'special') {
      const single = opts.mode === 'tower' && opts.towerSubMode !== 'climb';
      const bloc = opts.mode === 'bloc';
      const step = single || bloc ? 10 : 1;
      const stats = [];
      let reported = 0;
      for (let i = startIdx; i < endIdx; i++) {
        stats.push(runSpecialTrial(ns, s, opts, team, job.offset + i, job.node, job.floor, job.limit));
        const done = i - startIdx + 1;
        if (done - reported >= step || i === endIdx - 1) {
          onDelta(done - reported);
          reported = done;
        }
      }
      return { stats };
    }

    const t = target(ns, opts, job.tier),uids=team.map(m=>m.uid);
    let wins = 0;
    let alive = 0;
    let rounds = 0;
    let damage = 0;
    let reported = 0;
    for (let i = startIdx; i < endIdx; i++) {
      const trial = encounter(ns, s, t, team, job.offset + i,uids);
      if (!trial) throw Error('未找到符合当前游戏出战限制的队伍，请检查排除项。');
      if (trial.won) {
        wins++;
        rounds += trial.rounds;
        alive += trial.left;
      }
      damage += trial.damage;
      const done = i - startIdx + 1;
      if (done - reported >= 10 || i === endIdx - 1) {
        onDelta(done - reported);
        reported = done;
      }
    }
    return { wins, alive, rounds, damage, count: endIdx - startIdx };
  }

  function finish(api, rules, raw, input, job, slices) {
    const opts = input.options;
    const eng = getEngine(api, rules, raw);
    setEncounter(eng,opts);
    const ns = eng.ns;
    const s = eng.save;
    const roster=buildPool(eng,input.keys),{index,map,pool}=roster;
    const team = resolveTeamSpec(roster, job);

    if (job.kind === 'special') {
      const candy = opts.mode === 'candy';
      const bloc = opts.mode === 'bloc';
      const climb = opts.towerSubMode === 'climb';
      const single = !candy && !bloc && !climb;
      const stats = slices.flatMap((sl) => sl.stats);
      const runs = job.totalRuns;
      const avg = (k) => stats.reduce((v, r) => v + (r[k] || 0), 0) / runs;
      const rV = avg('v');
      const rH = avg('h');
      const rL = avg('left');
      const first = stats[0];
      const summary = {
        runs,
        ...(bloc
          ? { avgProgressSteps: rV, avgTotalDamage: rH }
          : single
            ? { winRate: rV, avgRounds: rH, avgSurvivors: rL }
            : {
                avgFloor: rV,
                maxFloor: Math.max(...stats.map((x) => x.v)),
                fullBoxCount: first.n,
                milestones: Object.fromEntries(
                  [30, 60, 90, 120, 150, 200, 250].filter((f) => f <= job.limit).map((f) => ['F' + f, stats.filter((x) => x.v >= f).length / runs])
                ),
              }),
      };
      const members = candy || bloc ? team : first.lead.map((k) => team.find((m) => m.uid === k)).filter(Boolean);
      return {
        build: rules.build,
        plans: [{ mode: opts.mode, count: job.count, omitted: job.omitted, title: job.title, summary, past: [], team: packTeam(ns, map, members) }],
      };
    }

    let wins = 0;
    let alive = 0;
    let rounds = 0;
    for (const sl of slices) {
      wins += sl.wins;
      alive += sl.alive;
      rounds += sl.rounds;
    }
    const n = job.totalRuns;
    const summary = {
      runs: n,
      winRate: wins / n,
      avgSurvivors: wins ? alive / wins : 0,
      avgRounds: wins ? rounds / wins : null,
    };
    const sig = signature(team.map(key));
    const old = job.old || {};
    const reused = Object.keys(old).filter((k) => old[k].some((x) => signature(x.u) === sig)).map((k) => tiers[k]);
    const past = Object.entries(old).map(([k, rows]) => ({
      tier: +k,
      n: rows.reduce((a, r) => a + r.n, 0),
      w: rows.reduce((a, r) => a + r.w, 0),
      same: reused.includes(tiers[k]),
      members: rows[0].u.map((u) => map.get(u)?.id).filter(Boolean),
    }));
    const packed = packTeam(ns, map, team);
    const plan = {
      mode: opts.mode,
      title: job.title,
      tier: job.tier,
      count: job.count,
      omitted: job.omitted,
      summary,
      past,
      reused,
      team: packed,
      adjusted: packed.some((m) => JSON.stringify(m.banKeys) !== JSON.stringify(index.get(input.keys[m.boxIndex])?.ban || [])),
    };
    return { build: rules.build, plans: [plan] };
  }

  function run(api, rules, raw, input, progress = () => {}) {
    const job = prepare(api, rules, raw, input, progress);
    if (job.done) return job.result;
    let done = 0;
    const slice = evalSlice(api, rules, raw, input, job, 0, job.totalRuns, (delta) => {
      done += delta;
      progress({ tier: job.progressTier, i: Math.min(done, job.totalRuns), n: job.totalRuns, part: 1, total: 1 });
    });
    return finish(api, rules, raw, input, job, [slice]);
  }

  function warm(api,rules,raw){
    getEngine(api,rules,raw);
  }
  root.PCPNativeElite = { run, warm, prepare, evalSlice, finish, encounter, target, previous };
})(globalThis);

});

// Register the local module only on the dedicated offline sandbox page.
// Other contexts (including the static user script) initialize it normally.
(function(load){
  if(Array.isArray(globalThis.PCPWorkerParts)&&typeof document!=='undefined'&&document.currentScript?.hasAttribute('data-offline-module'))
    globalThis.PCPWorkerParts.push('('+load.toString()+')();');
  else load();
})(function(){
(function (root) {
  'use strict';

  const yieldTick = () => new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') return setTimeout(resolve, 0);
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      ch.port2.close();
      resolve();
    };
    ch.port2.postMessage(0);
  });

  function bossForecast(ns, save, allowTower = false) {
    const { Game, CONFIG, Adventure, LegendZones, MegaRaid, Raids } = ns;
    if (save.adv?.tower && !allowTower) return null;
    if (!/bosscatch/.test(String(Adventure.tryCapture)) || typeof Game.fixedRoll !== 'function') {
      return { error: '当前客户端没有可核对的首领捕获序列。' };
    }
    const startK = Number(save.bossN ?? 0);
    if (!Number.isSafeInteger(startK) || startK < 0 || startK > Number.MAX_SAFE_INTEGER - 20000) {
      return { error: '无法读取首领投球计数，已暂停节点预测。' };
    }
    const zone = save.adv?.zone;
    const ev = save.adv?.event;
    const raid = ev?.raid ? ev : null;
    const foeId = zone?.foe ?? zone?.id;
    const zoneCfg = zone && LegendZones?.get?.(zone.id);
    const goldMult = CONFIG.BUFF_BERRIES['golden-razz-berry'].mult;
    const raidRate = CONFIG.RAID.CATCH;
    const chromaRate = CONFIG.ELITE.CHROMA.CATCH;
    const worldBossRate = CONFIG.WORLDBOSS.CATCH;
    const legRate = CONFIG.LEGENDARY_CAPTURE_RATE / 255;
    const pityGain = (tries, pity) => (pity ? Math.max(0, tries - pity.FROM + 1) * pity.STEP : 0);

    const choices = [];
    function addChoice(label, rate, canFruit) {
      if (Number.isFinite(rate) && rate > 0) {
        choices.push({ label, rate, fruit: canFruit ? rate * goldMult : rate });
      }
    }
    addChoice('阿尔宙斯', worldBossRate, false);
    addChoice('异色神兽', chromaRate, false);
    addChoice('超级团体战（普／异）', chromaRate, false);
    addChoice('每日异色', raidRate, true);
    addChoice('普通神兽', legRate, true);

    const roamGroups = CONFIG.ROAMING?.GROUPS;
    const roamIds = Array.isArray(roamGroups) && roamGroups.every((g) => Array.isArray(g?.ids) && g.ids.length)
      ? roamGroups.flatMap((g) => g.ids)
      : [];
    const caughtRoamers = new Set(Array.isArray(save.roam?.caught) ? save.roam.caught.map(String) : []);
    const roamComplete = roamIds.length > 0 && roamIds.every((id) => caughtRoamers.has(String(id)));
    if (!roamComplete) addChoice('游走神兽', CONFIG.ROAMING?.CATCH, true);

    let target = null;
    if (!roamComplete && save.adv?.battle?.roam) {
      const hasMaster = Game.itemCount('master-ball') > 0;
      target = { label: '游走神兽', rate: hasMaster ? 1 : CONFIG.ROAMING.CATCH, fruit: !hasMaster, master: hasMaster };
    } else if (raid) {
      const pityCount = Raids.pity(raid.reg, raid.date);
      target = { label: '每日异色', rate: raidRate, fruit: true, guaranteed: Math.max(1, CONFIG.RAID.PITY - pityCount) };
    } else if (zone && !zone.riddle && (!zone.elite || zone.chroma || zone.mcap)) {
      if (zoneCfg?.wb) {
        target = { label: '阿尔宙斯', rate: worldBossRate };
      } else if (zone.mcap || zoneCfg?.mega || MegaRaid?.isBoss?.(foeId)) {
        const isChroma = !!zone.chroma;
        const tries = +(save.elite?.[zone.id]?.[isChroma ? 'cx' : 'mc']?.tries || 0);
        target = {
          label: isChroma ? '超级异色' : '超级普通',
          rate: MegaRaid.odds(zone.id, isChroma),
          base: chromaRate,
          tries,
          pity: CONFIG.MEGA_RAID.PITY,
        };
      } else if (zone.chroma) {
        target = { label: '异色神兽', rate: chromaRate };
      } else if (zoneCfg && (Game.DEX[foeId]?.legendary || Game.DEX[foeId]?.mythical)) {
        const tries = +(save.legTries?.[foeId] || 0);
        const base = save.adv.battle?.zone && save.adv.battle.rate != null
          ? save.adv.battle.rate / 255
          : legRate;
        target = {
          label: '普通神兽',
          rate: Math.min(CONFIG.CAPTURE_MAX, base + pityGain(tries, CONFIG.LEGEND_PITY)),
          fruit: true,
          tries,
          base,
          pity: CONFIG.LEGEND_PITY,
        };
      }
    }
    if (target) {
      const targetId = save.adv?.battle?.roam ? save.adv.battle.enemies?.[0]?.id : (raid?.id || foeId);
      target.name = Game.DEX[targetId]?.name || target.label;
    }

    const rows = [];
    const hits = {};
    let rareCount = 0;
    for (let step = 1; step <= 20000; step++) {
      const k = startK + step;
      let roll = 0;
      for (let i = 0; i < 4; i++) roll = Math.max(roll, Game.fixedRoll('bosscatch', k, i));
      const passes = (rate) => roll < Math.pow(rate, 0.25);
      const free = [];
      const berry = [];
      for (const ch of choices) {
        if (passes(ch.rate)) free.push(ch.label);
        else if (passes(ch.fruit)) berry.push(ch.label);
      }
      const current = target && (target.guaranteed === 1 || passes(target.rate) ? 1 : (target.fruit && passes(target.rate * goldMult) ? 2 : 0));
      if (target) {
        let rateAtStep = target.pity
          ? Math.min(target.fruit ? CONFIG.CAPTURE_MAX : 1, target.base + pityGain(target.tries + step - 1, target.pity))
          : target.rate;
        if (step === 1) rateAtStep = target.rate;
        if (!hits.free && (step >= target.guaranteed || passes(rateAtStep))) hits.free = step;
        if (!hits.gold && (step >= target.guaranteed || passes(rateAtStep * (target.fruit ? goldMult : 1)))) hits.gold = step;
        if (!hits.swap && current) hits.swap = { step, berry: current === 2 };
      }
      const isRare = free.includes('阿尔宙斯');
      if (
        (free.length || berry.length || current) &&
        (rows.length < 32 || (isRare && rareCount < 12) || (!rows.some((r) => r.current) && current))
      ) {
        if (isRare) rareCount++;
        rows.push({ step, k, free, berry, current, min: Math.pow(roll, 4) });
      }
      if (rows.length >= 32 && rareCount >= 12 && (!target || (hits.free && hits.swap))) {
        break;
      }
    }

    const capBuff = save.buffs?.capture;
    const roamers = roamIds
      .filter((id) => !caughtRoamers.has(String(id)) && ns.Roaming?.free(id))
      .map((id) => Game.DEX[id]?.name)
      .filter(Boolean);

    return {
      start: startK,
      rows,
      choices,
      target,
      hits,
      gold: goldMult,
      roamers,
      roamComplete,
      master: roamComplete ? 0 : Game.itemCount('master-ball'),
      active: capBuff?.key === 'golden-razz-berry' && capBuff.until > save.lastTick ? capBuff.until : 0,
    };
  }

  function installOfflineAccel(ns) {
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

    // Cache pure static lookups on STORY, FORMS, DAYTIME, and Game.
    if (ns.STORY) {
      const S = ns.STORY;
      for (const key of ['regionOf', 'chaptersOf', 'leagueOf', 'bandOf', 'aceOf', 'capOf']) {
        if (typeof S[key] === 'function') S[key] = memo1(S[key].bind(S));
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
      for (const key of ['baseOf', 'isMega', 'regionOf', 'seasonOf', 'hourOf']) {
        if (typeof F[key] === 'function') F[key] = memo1(F[key].bind(F));
      }
    }

    for (const key of ['candyFamily', 'singleOf', 'regionOfDex', 'isLegend', 'homeKey']) {
      if (typeof G[key] === 'function') G[key] = memo1(G[key].bind(G));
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

    let dexVer = 0;
    let monsVer = 0;
    if (typeof G.registerDex === 'function') {
      const origRegDex = G.registerDex.bind(G);
      G.registerDex = (...args) => {
        dexVer++;
        return origRegDex(...args);
      };
    }
    if (typeof G.gainXp === 'function') {
      const origGainXp = G.gainXp.bind(G);
      G.gainXp = (...args) => {
        const res = origGainXp(...args);
        if (res?.evolve) {
          monsVer++;
          dexVer++;
        }
        return res;
      };
    }
    if (typeof G.evolveMon === 'function') {
      const origEvolve = G.evolveMon.bind(G);
      G.evolveMon = (...args) => {
        monsVer++;
        dexVer++;
        return origEvolve(...args);
      };
    }

    // Zero-allocation caches for statsOf, maxHp, curHp, and attacksOf.
    if (typeof G.statsOf === 'function' && typeof G.maxHp === 'function') {
      const origStatsOf = G.statsOf.bind(G);
      const origMaxHp = G.maxHp.bind(G);
      const foeStats = new Map();
      const foeMaxHp = new Map();
      const monStats = new Map();
      const monMaxHp = new Map();

      G.statsOf = (mon, raw) => {
        const adv = G.S.adv;
        const lvCap = raw ? 0 : (adv?.event?.level ?? adv?.zone?.level ?? 0);
        const lv = mon.level;
        if (mon.foe && !mon.shiny && !mon.taste && !mon.rank && !mon.statMult && !lvCap && lv >= 0 && lv < 512 && (lv | 0) === lv) {
          const key = mon.id * 512 + lv;
          let st = foeStats.get(key);
          if (st === undefined) {
            st = origStatsOf(mon, raw);
            foeStats.set(key, st);
          }
          return st;
        }
        if (mon.uid) {
          const elite = raw ? 0 : (mon.foe ? 0 : (adv?.zone?.elite || adv?.league?.tier || 0));
          const rk = mon.rank || 0;
          const sm = mon.statMult || 1;
          const sh = !!mon.shiny;
          const fo = !!mon.foe;
          const rw = !!raw;
          const entry = monStats.get(mon.uid);
          if (entry && entry.id === mon.id && entry.lv === lv && entry.rk === rk && entry.sm === sm &&
              entry.sh === sh && entry.fo === fo && entry.rw === rw && entry.taste === mon.taste &&
              entry.dv === dexVer && entry.lvCap === lvCap && entry.elite === elite) {
            return entry.v;
          }
          const v = origStatsOf(mon, raw);
          if (monStats.size > 4000) monStats.clear();
          monStats.set(mon.uid, { id: mon.id, lv, rk, sm, sh, fo, rw, taste: mon.taste, dv: dexVer, lvCap, elite, v });
          return v;
        }
        return origStatsOf(mon, raw);
      };

      G.maxHp = (mon) => {
        const adv = G.S.adv;
        const lvCap = adv?.event?.level ?? adv?.zone?.level ?? 0;
        const hb = adv?.zone && !adv.zone.mch ? 0 : 1;
        const lv = mon.level;
        if (mon.foe && !mon.shiny && !mon.taste && !mon.rank && !mon.statMult && !mon.hpMult && !lvCap && lv >= 0 && lv < 512 && (lv | 0) === lv) {
          const key = (mon.id * 512 + lv) * 2 + hb;
          let v = foeMaxHp.get(key);
          if (v === undefined) {
            v = origMaxHp(mon);
            foeMaxHp.set(key, v);
          }
          return v;
        }
        if (mon.uid) {
          const elite = mon.foe ? 0 : (adv?.zone?.elite || adv?.league?.tier || 0);
          const rk = mon.rank || 0;
          const sm = mon.statMult || 1;
          const hm = mon.hpMult || 1;
          const sh = !!mon.shiny;
          const fo = !!mon.foe;
          const entry = monMaxHp.get(mon.uid);
          if (entry && entry.id === mon.id && entry.lv === lv && entry.rk === rk && entry.sm === sm &&
              entry.hm === hm && entry.sh === sh && entry.fo === fo && entry.taste === mon.taste &&
              entry.dv === dexVer && entry.lvCap === lvCap && entry.elite === elite && entry.hb === hb) {
            return entry.v;
          }
          const v = origMaxHp(mon);
          if (monMaxHp.size > 4000) monMaxHp.clear();
          monMaxHp.set(mon.uid, { id: mon.id, lv, rk, sm, hm, sh, fo, taste: mon.taste, dv: dexVer, lvCap, elite, hb, v });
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
      const atkPlain = new Map();
      const atkBan = new Map();
      G.attacksOf = (mon) => {
        const ban = mon.ban;
        const lv = mon.level;
        if (!ban || !ban.length) {
          if (ban !== undefined || !(mon.uid && (mon.uid[0] === 't' || mon.uid[0] === 'c') && mon.uid[1] === ':' && mon.src)) {
            if (lv >= 0 && lv < 512 && (lv | 0) === lv) {
              const key = mon.id * 512 + lv;
              let v = atkPlain.get(key);
              if (v === undefined) {
                v = origAttacksOf(mon);
                atkPlain.set(key, v);
              }
              return v;
            }
          }
        } else if (mon.uid) {
          const entry = atkBan.get(mon.uid);
          if (entry && entry.id === mon.id && entry.lv === lv && entry.ban === ban) return entry.v;
          const v = origAttacksOf(mon);
          atkBan.set(mon.uid, { id: mon.id, lv, ban, v });
          return v;
        }
        return origAttacksOf(mon);
      };
    }

    // Battle Tower & Candy Run per-floor roster cache + ban materialization.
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
      function prepare(run) {
        if (banDone !== run) {
          banDone = run;
          const banByUid = new Map();
          for (const m of G.S.mons || []) {
            if (m.ban?.length) banByUid.set(m.uid, m.ban);
          }
          for (const m of run.mons || []) {
            if (m.ban === undefined) m.ban = (m.src && banByUid.get(m.src)) || [];
          }
        }
        const fl = run.floor;
        if (cachedRun === run && cachedFloor === fl) return;
        cachedRun = run;
        cachedFloor = fl;
        const cfg = C[cfgKey];
        const floorLv = mod.levelOf(fl);
        const minLv = cfg.MARGIN == null ? -Infinity : floorLv - cfg.MARGIN;
        const maxLv = cfg.ABOVE == null ? Infinity : floorLv + cfg.ABOVE;
        const seen = new Set();
        within = [];
        above = [];
        for (const m of run.mons || []) {
          if (G.DEX[m.id]?.unique) continue;
          const singleKey = G.singleOf(m.id) || m.id;
          if (seen.has(singleKey)) continue;
          seen.add(singleKey);
          if (m.level < minLv) continue;
          if (m.level <= maxLv) within.push(m);
          else above.push(m);
        }
        if (above.length > 1) {
          const scores = new Map();
          for (const m of above) {
            const st = G.statsOf(m);
            scores.set(m, st.hp + st.atk + st.def + st.spa + st.spd + st.spe);
          }
          above.sort((a, b) => a.level - b.level || scores.get(a) - scores.get(b));
        }
      }
      const alive = (m) => m.hp == null || m.hp > 0;
      const teamSize = C.TEAM_SIZE || 6;
      mod.team = () => {
        const r = mod.run();
        if (!r) return [];
        prepare(r);
        const out = [];
        for (const m of within) {
          if (alive(m)) {
            out.push(m.uid);
            if (out.length >= teamSize) return out;
          }
        }
        for (const m of above) {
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
        let count = 0;
        for (const m of within) if (alive(m)) count++;
        for (const m of above) if (alive(m)) count++;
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
    wrapTower(ns.CandyRun, 'CANDY_RUN');

    // Family / duplicate / collection lookup caches + O(family) duplicate receive path.
    if (typeof G.receive === 'function' && typeof G.isDup === 'function' && typeof G.feedFamily === 'function') {
      const origReceive = G.receive.bind(G);
      const origIsDup = G.isDup.bind(G);
      const origFits = typeof G.fitsFamily === 'function' ? G.fitsFamily.bind(G) : null;
      const origOver = typeof G.overRoom === 'function' ? G.overRoom.bind(G) : null;
      const origOwnsHere = typeof G.ownsHere === 'function' ? G.ownsHere.bind(G) : null;
      const origGetMon = typeof G.getMon === 'function' ? G.getMon.bind(G) : null;
      let syncedLen = -1;
      let syncedVer = -1;
      let syncedLink;
      let famByKey = null;
      let dupCache = null;
      let fitsCache = null;
      let overCache = null;
      let ownsCache = null;
      let uidMap = null;

      function syncCollection() {
        const mons = G.S.mons;
        const side = G.S.link?.side;
        if (mons.length === syncedLen && monsVer === syncedVer && side === syncedLink && famByKey) return;
        syncedLen = mons.length;
        syncedVer = monsVer;
        syncedLink = side;
        famByKey = new Map();
        dupCache = new Map();
        fitsCache = new Map();
        overCache = new Map();
        ownsCache = new Map();
        uidMap = new Map();
        for (const m of mons) uidMap.set(m.uid, m);
        for (const m of G.ownedMons()) {
          const key = G.groupOf(m.reg) + '|' + G.candyFamily(m.id);
          let arr = famByKey.get(key);
          if (!arr) {
            arr = [];
            famByKey.set(key, arr);
          }
          arr.push(m);
        }
      }

      if (origGetMon) {
        G.getMon = (uid) => {
          if (typeof uid === 'string' && uid[1] !== ':') {
            syncCollection();
            const m = uidMap.get(uid);
            if (m !== undefined) return m;
          }
          return origGetMon(uid);
        };
      }
      G.isDup = (mon, reg) => {
        if (!mon) return false;
        syncCollection();
        const key = G.groupOf(reg ?? mon.reg ?? G.homeHere()) + '|' + mon.id + '|' + (mon.shiny ? 1 : 0);
        let r = dupCache.get(key);
        if (r === undefined) {
          r = origIsDup(mon, reg);
          dupCache.set(key, r);
        }
        return r;
      };
      if (origFits) {
        G.fitsFamily = (mon, reg) => {
          if (!mon) return false;
          syncCollection();
          const key = G.groupOf(reg ?? mon.reg ?? G.homeHere()) + '|' + mon.id + '|' + (mon.shiny ? 1 : 0);
          let r = fitsCache.get(key);
          if (r === undefined) {
            r = origFits(mon, reg);
            fitsCache.set(key, r);
          }
          return r;
        };
      }
      if (origOver) {
        G.overRoom = (mon, reg) => {
          if (!mon) return false;
          syncCollection();
          const key = G.groupOf(reg ?? mon.reg ?? G.homeHere()) + '|' + mon.id + '|' + (mon.shiny ? 1 : 0);
          let r = overCache.get(key);
          if (r === undefined) {
            r = origOver(mon, reg);
            overCache.set(key, r);
          }
          return r;
        };
      }
      if (origOwnsHere) {
        G.ownsHere = (id) => {
          syncCollection();
          const key = G.groupOf(G.homeHere()) + '|' + id;
          let r = ownsCache.get(key);
          if (r === undefined) {
            r = origOwnsHere(id);
            ownsCache.set(key, r);
          }
          return r;
        };
      }
      G.receive = (mon, opts = {}) => {
        const { home, candies = C.DUPLICATE_CANDIES, rise = true, byLevel = true, caught = false } = opts;
        if (mon) {
          const dex = G.DEX[mon.id];
          const reg = G.homeKey(
            ns.FORMS?.regionOf(mon.id) || home || mon.reg ||
            ((dex?.legendary || dex?.mythical) && G.regionOfDex(mon.id)) || G.homeHere()
          );
          const prevReg = mon.reg;
          mon.reg = reg;
          if (G.isDup(mon) && G.S.dex[mon.id]) {
            const fam = G.candyFamily(mon.id);
            const pool = famByKey.get(G.groupOf(reg) + '|' + fam) || [];
            let hasRise = false;
            if (rise) {
              for (const m of pool) {
                if (m.id === mon.id && !m.shiny === !mon.shiny && m.uid !== mon.uid &&
                    !(m.rank > 0) && mon.level > m.level && !G.capped(m)) {
                  hasRise = true;
                  break;
                }
              }
            }
            if (!hasRise) {
              delete mon.nature;
              delete mon.taste;
              delete mon.ban;
              const fedRes = G.feedFamily(fam, candies, pool, byLevel ? mon.level : null, byLevel && caught ? mon.id : null);
              if (fedRes.fed?.some((x) => x.evolve)) {
                monsVer++;
                dexVer++;
              }
              return { mon, dup: { mon, duplicate: true, ...fedRes } };
            }
          }
          mon.reg = prevReg;
        }
        monsVer++;
        dexVer++;
        return origReceive(mon, opts);
      };
    }
  }

  async function simulate(engine, rules, rawSave, fast, onProgress = () => {}, cancelled = () => false) {
    const parsed = JSON.parse(rawSave);
    const tick = Number(parsed.lastTick);
    if (!parsed.adv || !parsed.trainer || !Number.isSafeInteger(tick) || tick <= 0) {
      throw Error('存档缺少训练家或有效的最后保存时间。');
    }

    const fullWindow = 8 * 3600000;
    const { ns, env } = engine.boot(rules.src, rules.lang, tick + fullWindow, { mutable: true });
    const duration = Math.min(fullWindow, Number(ns.CONFIG.OFFLINE_MAX_MS ?? fullWindow));
    if (!(duration > 0)) throw Error('当前规则未开放离线结算。');
    if (duration < fullWindow && typeof env.setNow === 'function') {
      env.setNow(tick + duration);
    }

    const Game = ns.Game;
    env.store.set(ns.CONFIG.SAVE_KEY, rawSave);
    Game.load();
    if (!Game.S?.trainer || String(Game.S.trainer.id) !== String(parsed.trainer.id)) {
      throw Error('存档副本加载失败。');
    }
    installOfflineAccel(ns);

    const zone = parsed.adv.zone;
    const raid = parsed.adv.event?.raid ? parsed.adv.event : null;
    const tower = parsed.adv.tower;
    const towerKind = tower?.kind === 'candy' ? 'candy' : 'tower';
    const towerRun = (towerKind === 'candy' ? parsed.candy : parsed.tower)?.run;
    const isMega = !!zone && (zone.mcap || ns.MegaRaid?.isBoss?.(zone.foe ?? zone.id) || ns.LegendZones?.get?.(zone.id)?.mega);
    const isShinyTarget = !!raid || !!zone?.chroma;
    const targetId = Number(raid?.id || zone?.foe || zone?.id);

    let activity = tower
      ? { kind: towerKind, from: towerRun?.floor || 1, title: towerKind === 'candy' ? '糖果工厂' : '对战塔' }
      : (raid || zone)
        ? {
            kind: raid ? 'raid' : (isMega ? 'mega' : 'legend'),
            id: targetId,
            shiny: isShinyTarget,
            title: (raid ? '每日异色团体战' : (isMega ? '周二超级团体战' : (zone.mch ? '超级章节' : '传说精英'))) + (isShinyTarget ? ' · 异色捕捉' : ' · 普通捕捉'),
            blocked: !!zone?.riddle || !!(zone?.elite && !zone.chroma && !zone.mcap),
            fromThrows: parsed.stats?.throws || 0,
          }
        : null;

    if (!tower && !Game.teamMons().length) {
      throw Error('当前队伍为空，游戏不会结算离线冒险。');
    }
    if (Number(Game.S.lastTick) !== tick || Math.abs(Game.time() - tick - duration) > 1) {
      throw Error('未能核对离线时长，请刷新游戏后重新试算。');
    }

    const monName = (id) => Game.DEX[id]?.name || '#' + id;
    const zones = [];
    const LZ = ns.LegendZones;
    for (const z of LZ?.ZONES || []) {
      let can = false;
      let tier = +Game.S.elite?.[z.id]?.t || 0;
      try {
        tier = LZ.eliteBest?.(z.id) ?? tier;
        can = LZ.eliteNext ? !!(LZ.eliteNext(z.id) && LZ.eliteOpen(z)) : !!LZ.eliteCan(z);
      } catch {}
      if (can || tier) zones.push({ id: z.id, name: monName(z.id), region: z.region, tier, can });
    }
    zones.sort((a, b) => Number(b.can) - Number(a.can) || b.tier - a.tier);

    let randomAt = null;
    let run;
    env.setRandom(() => {
      if (randomAt === null) randomAt = Math.round(duration * (run?.progress || 0));
      return Math.random();
    });

    run = ns.Adventure.offline(duration);
    const sum = run.sum;
    const events = [];
    let seenCaptures = 0;

    const onPrizeHook = () => {
      if (typeof run.mark === 'function') run.mark();
      if (typeof env.setBreak === 'function') env.setBreak(true);
    };
    run.onPrize = onPrizeHook;

    let lastYield = performance.now();
    let early = false;
    let sliceCount = 0;
    const stepByStep = !!activity?.blocked;
    const sliceMs = fast ? 20 : 35;

    do {
      if (cancelled()) return null;
      if (typeof env.setBreak === 'function') env.setBreak(false);
      run.run(stepByStep ? 0 : performance.now() + sliceMs);
      if (typeof env.setBreak === 'function') env.setBreak(false);
      const captures = sum.captures || [];
      if (activity && !activity.done) {
        const at = Math.round(duration * run.progress);
        if (tower) {
          const tSum = sum.tower;
          if (tSum) {
            activity.floor = tSum.floor || activity.from;
            activity.floors = tSum.floors || 0;
            activity.ended = !!tSum.ended;
            activity.week = !!tSum.week;
            activity.got = tSum.got || {};
          }
          if (tSum?.ended || !Game.S.adv?.tower || run.done) {
            activity.done = true;
            activity.at = at;
          }
        } else {
          const zSum = raid ? sum.raid : sum.legend;
          const hit = captures.slice(seenCaptures).find((c) => Number(c.id) === targetId && (!isShinyTarget || c.shiny));
          const activeSlot = raid ? Game.S.adv?.event?.raid : Game.S.adv?.zone;
          activity.balls = Number.isSafeInteger(Game.S.bossN)
            ? Math.max(0, Game.S.bossN - (parsed.bossN || 0))
            : Math.max(0, (Game.S.stats?.throws || 0) - activity.fromThrows);
          if (zSum?.caught || hit || activity.blocked || zSum?.over || !activeSlot || run.done) {
            activity.caught = !!(zSum?.caught || hit) && !activity.blocked;
            activity.shiny = !!(hit?.shiny ?? zSum?.shiny ?? activity.shiny);
            activity.name = monName(targetId);
            activity.expired = !!(zSum?.week || zSum?.shut || zSum?.over);
            activity.at = at;
            activity.done = true;
          }
        }
        if (fast && activity.done) early = true;
      }

      while (seenCaptures < captures.length) {
        const cap = captures[seenCaptures++];
        const id = Number(cap.id);
        const where = String(cap.where || '');
        const isRaidCap = /raid|团体战|团本|boss/i.test(where) || (sum.raid?.id === id && sum.raid?.caught);
        const isLegCap = !!Game.isLegend(id) || /l[eé]gend|传说|神兽/i.test(where);
        if (isLegCap || isRaidCap || cap.shiny || id >= 70000) {
          const tag = isRaidCap ? '团本' : (isLegCap ? '传说' : (id >= 70000 ? '特殊形态' : ''));
          events.push({
            id,
            name: monName(id),
            at: Math.round(duration * run.progress),
            legendary: isLegCap,
            raid: !!isRaidCap,
            tag,
            shiny: !!cap.shiny,
            level: cap.level,
            ch: cap.ch,
          });
          if (fast && !activity && (isLegCap || isRaidCap)) early = true;
        }
      }

      if (++sliceCount > 205000 || (sum.steps || 0) > 205000 || run.failed) {
        throw Error('模拟未正常结束，未将部分结果作为整段预测。');
      }
      if (performance.now() - lastYield > 45) {
        onProgress(run.progress);
        if (typeof WorkerGlobalScope === 'undefined') await yieldTick();
        lastYield = performance.now();
      }
    } while (!run.done && !early);

    if (cancelled()) return null;
    return {
      ok: true,
      tick,
      duration,
      elapsed: Math.round(run.progress * duration),
      early: early && !run.done,
      events,
      randomAt,
      activity,
      zones: zones.slice(0, 3),
      steps: sum.steps || 0,
      battles: sum.battles || 0,
      captures: seenCaptures,
      fled: sum.shinyFled || 0,
      full: sum.shinyFull || 0,
      money: run.done ? sum.money : null,
    };
  }

  root.PCPOffline = { simulate, bossForecast };
})(globalThis);

});

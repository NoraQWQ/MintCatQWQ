/* Runs against a private game copy. The content script can also read a basic
 * roster with this adapter if the local game engine is unavailable. */
(function (root) {
  'use strict';
  const clone = v => globalThis.PCPGameRuntime ? globalThis.PCPGameRuntime.clone(v) : (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  const regions = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'];
  const stats = ['atk', 'def', 'spa', 'spd', 'spe'];
  const num = value => Number.isFinite(value) ? value : 0;
  function optional(fn) {
    try { return fn(); } catch { return undefined; }
  }

  function taste(t) {
    if (!stats.includes(t?.h)) return null;
    const up = {};
    for (const k of stats) if (num(t.up?.[k]) > 0) up[k] = t.up[k];
    return {h:t.h, up, n:num(t.n)};
  }

  // Local demo modes may randomly generate their own daily targets.
  function today(activity) {
    return optional(() => {
      if (activity?.isLocal?.()) return;
      const day = activity?.today?.();
      if (day && (!activity.dayKey || day.day === activity.dayKey())) return day;
    });
  }

  function collect(save, ns) {
    const game = ns?.Game;
    const bonus = {}, entries = [], seen = new Set();
    // shinyDex() can read the pre-sandbox state. Use the game's eligible
    // species list, but count base forms and variants on this snapshot.
    const cfg = ns?.CONFIG?.SHINY_DEX;
    if (cfg && typeof game?.shinyDexIds === 'function') {
      const runtime = root.PCPGameRuntime || (typeof require === 'function' && require('./game-runtime.js'));
      const shiny = runtime.shinyDexIndex(ns, save.dex);
      for (const region of ns.STORY.REGIONS) {
        if (!region.dex || !regions.includes(region.key)) continue;
        const ids = game.shinyDexIds(region);
        if (!ids.length) continue;
        const n = ids.filter(id => shiny.has(id)).length, steps = cfg.STEPS || 10;
        bonus[region.key] = Math.floor(n * steps / ids.length) * ((cfg.MAX || 0.2) / steps);
      }
    } else {
      for (const region of regions) {
        const value = optional(() => game?.shinyDex?.(region)?.bonus);
        if (Number.isFinite(value)) bonus[region] = value;
      }
    }
    const name = id => ns?.I18N_DATA?.['zh-Hans']?.pokemon?.[id]?.[0] || game?.DEX?.[id]?.name || '#' + id;
    function add(mon, mining) {
      if (!Number.isSafeInteger(mon?.id) || mon.id < 1) return;
      const key = mon.uid == null || mon.uid === '' ? '' : String(mon.uid);
      if (key && seen.has(key)) return;
      if (key) seen.add(key);
      const rank = optional(() => game?.rankOf?.(mon));
      const entry = {
        key, mining, name:name(mon.id), id:mon.id, level:num(mon.level),
        rank:num(rank ?? mon.rank), shiny:!!mon.shiny, taste:taste(mon.taste)
      };
      entries.push(entry);
    }
    for (const mon of save.mons || []) add(mon, false);
    for (const slot of save.under?.slots || []) {
      for (const mon of slot?.mons || []) add(mon, true);
    }
    const candy = today(ns?.CandyRun), bloc = today(ns?.BlocBoss);
    return {
      ok:true, entries, bonus, basic:!game,
      candyType:candy?.type || '', blocBossId:Number(bloc?.boss) || 0, blocTaste:bloc?.taste || ''
    };
  }

  function fromEngine(engine, save) {
    const {ns} = engine;
    let result;
    ns.Game.sandbox(clone(save), () => { result = collect(ns.Game.S, ns); });
    return result;
  }

  // The order also maps box-N results back to a single original individual.
  function prepare(box, {includeMining, excluded}) {
    const local = box.entries.filter(m => (includeMining || !m.mining) && !excluded.has(m.key));
    if (!local.length) throw Error('没有可参战的宝可梦，请检查仓库和排除设置。');
    const bonus = {};
    for (const region of regions) {
      if (Number.isFinite(box.bonus?.[region])) bonus[region] = box.bonus[region];
    }
    const mons = local.map(m => ({
      id:m.id, level:num(m.level), rank:num(m.rank), shiny:!!m.shiny, taste:taste(m.taste)
    }));
    return {local, count:local.length, payload:{mons, bonus}};
  }
  root.PCPEliteBox = Object.freeze({collect, fromEngine, prepare});
})(globalThis);

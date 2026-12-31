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
      if (
        (free.length || berry.length || current) &&
        (rows.length < 32 || (!rows.some((r) => r.free.includes('阿尔宙斯')) && free.includes('阿尔宙斯')) || (!rows.some((r) => r.current) && current))
      ) {
        rows.push({ step, k, free, berry, current, min: Math.pow(roll, 4) });
      }
      if (rows.length >= 32 && rows.some((r) => r.free.includes('阿尔宙斯')) && (!target || (hits.free && hits.swap))) {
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

  async function simulate(engine, rules, rawSave, fast, onProgress = () => {}, cancelled = () => false) {
    const parsed = JSON.parse(rawSave);
    const tick = Number(parsed.lastTick);
    if (!parsed.adv || !parsed.trainer || !Number.isSafeInteger(tick) || tick <= 0) {
      throw Error('存档缺少训练家或有效的最后保存时间。');
    }

    const fullWindow = 8 * 3600000;
    let { ns, env } = engine.boot(rules.src, rules.lang, tick + fullWindow);
    const duration = Math.min(fullWindow, Number(ns.CONFIG.OFFLINE_MAX_MS ?? fullWindow));
    if (!(duration > 0)) throw Error('当前规则未开放离线结算。');
    if (duration < fullWindow) {
      ({ ns, env } = engine.boot(rules.src, rules.lang, tick + duration));
    }

    const Game = ns.Game;
    env.store.set(ns.CONFIG.SAVE_KEY, rawSave);
    Game.load();
    if (!Game.S?.trainer || String(Game.S.trainer.id) !== String(parsed.trainer.id)) {
      throw Error('存档副本加载失败。');
    }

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
    if (typeof run.mark === 'function') run.onPrize = () => run.mark();

    let seenCaptures = 0;
    let lastYield = performance.now();
    let early = false;
    let stepsCount = 0;

    do {
      if (cancelled()) return null;
      run.run(0);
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

      if (++stepsCount > 205000 || run.failed) {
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

/* Pure arithmetic. No storage, page or engine dependencies. */
(function (root) {
  'use strict';
  const sum = list => list.reduce((x,y) => x+y,0);
  const total = (counts, values) => sum(counts.map((n,i) => n*values[i]));
  function routes(data, options) {
    const mult = (options.active ? data.activeMult : 1) * (options.buddy ? data.buddyMult : 1) *
      (options.buff ? data.buff : 1);
    return data.routes.map(({ch,region,xp,count,battles,samples}) => {
      const earned = sum(xp.map(([amount,n]) => Math.round(amount*mult)*n));
      return {ch,region, perKO:Math.max(1,Math.round(earned/count)), perLap:Math.round(earned/samples),
        foes:count/samples, battles:battles/samples};
    }).sort((a,b) => b.perKO-a.perKO || b.perLap-a.perLap);
  }

  // Each rare candy removes one suffix level. The game's marginal XP costs
  // increase with level. Taking the largest remaining suffix across ranks
  // minimizes the raw XP budget, including a partially filled first level.
  function stagesFor(data, start, rare) {
    const stages = [];
    for (let rank=start.rank; rank<=5; rank++) {
      const level = rank===start.rank ? start.level : 5;
      const xp = rank===start.rank ? start.xp : 0;
      const need = Array(101).fill(0);
      for (let l=level; l<100; l++) {
        const step = data.costs[rank][l] - (l===level ? xp : 0);
        if (!(step > 0)) throw Error('当前经验与升级曲线不符，请刷新仓库。');
        need[l+1] = need[l] + step;
      }
      stages.push({rank, level, xp, need, raw:need[100], stop:100});
    }
    for (let n=0; n<rare; n++) {
      let best = null, gain = 0;
      for (const stage of stages) {
        const {stop, need, level} = stage;
        if (stop <= level) continue;
        const value = need[stop] - need[stop-1];
        if (value > gain) { gain = value; best = stage; }
      }
      if (!best) break;
      best.stop--;
    }
    return stages;
  }

  // Advance by whole KO cycles within one level. On the boundary the game
  // first grants combat XP, then checks the buddy goal at the NEW level.
  function fight(stage, threshold, perKO, goals, gifts, ko) {
    const {need} = stage;
    let level = stage.level, xp = 0, hits = 0, bonus = 0, triggers = 0;
    while (xp < threshold && level < 100) {
      const gap = Math.min(threshold,need[level+1]) - xp;
      if (goals && !ko) {
        const period = goals[level], gain = period*perKO + gifts[level];
        const cycles = Math.floor((gap-1)/gain);
        if (cycles > 0) {
          hits += cycles*period;
          triggers += cycles;
          xp += cycles*gain;
          bonus += cycles*gifts[level];
          continue;
        }
      }
      let batch = Math.ceil(gap/perKO);
      if (goals) batch = Math.min(batch,Math.max(1,goals[level]-ko));
      hits += batch;
      xp += batch*perKO;
      while (level<100 && xp>=need[level+1]) level++;
      if (goals && (ko+=batch)>=goals[level]) {
        ko = 0;
        if (level < 100) {
          triggers++;
          bonus += gifts[level];
          xp += gifts[level];
          while (level<100 && xp>=need[level+1]) level++;
        }
      }
    }
    return {hits, xp, level, bonus, ko, triggers};
  }

  function pack(budget, stock, values, roundUp) {
    let left = budget;
    const used = stock.map((n,i) => {
      const take = Math.min(n, Math.floor(left / values[i]));
      left -= take*values[i];
      return take;
    });
    if (roundUp && left > 0) {
      for (let i=stock.length-1; i>=0; i--) {
        if (used[i]<stock[i]) { used[i]++; break; }
      }
    }
    return used;
  }

  function better(a,b) {
    return !b || a.hits<b.hits || (a.hits===b.hits &&
      (a.rare<b.rare || (a.rare===b.rare && a.fixed<b.fixed)));
  }

  function calculate(data, start, options) {
    const {perKO, buddy, stock, rare} = options;
    const values = data.candies.map(c => c.xp);
    if (!Number.isSafeInteger(perKO) || perKO<1 || perKO>1e9) throw Error('每只对手的平均经验应为正整数。');
    if (stock.length!==values.length || [...stock,rare].some(n=>!Number.isSafeInteger(n)||n<0||n>1e7) ||
        values.some(x=>!(x>0))) throw Error('请检查糖果数量和单颗经验。');
    if (!Number.isInteger(start.level) || start.level<1 || start.level>100 || !Number.isInteger(start.rank) ||
        start.rank<0 || start.rank>5) throw Error('初始等级应在 1–100 之间，阶级应在 0–5 之间。');
    const goals = buddy ? data.goals[start.goal] : null;
    if (buddy && !goals?.slice(1).every(n=>Number.isInteger(n)&&n>0)) throw Error('未读到伙伴奖励规则。');
    const stages = stagesFor(data,start,rare);
    const raw = sum(stages.map(s=>s.raw));
    const lowerXP = Math.max(0, sum(stages.map(s=>s.need[s.stop])) - total(stock,values));

    // Fixed items are indivisible and rank-ups discard surplus. Compare
    // allocations in both directions, starting at each rank, with and without
    // one extra candy on a boundary. Never spend an item twice.
    // Different item allocations often require the same battle segment.
    // Cache only within this calculation, keyed by starting buddy counter.
    const segments = new Map();
    function evaluate(order, roundUp) {
      const left = stock.slice(), allocations = [];
      for (const i of order) {
        const s = stages[i];
        allocations[i] = pack(s.need[s.stop],left,values,roundUp);
        allocations[i].forEach((n,k)=>{left[k]-=n;});
      }
      let ko = buddy ? start.ko || 0 : 0;
      const rows = stages.map((s,i) => {
        const allotted = allocations[i];
        const threshold = Math.max(0, s.need[s.stop]-total(allotted,values));
        const key = [s.rank,threshold,ko].join('/');
        if (!segments.has(key)) segments.set(key,fight(s,threshold,perKO,goals,data.gifts,ko));
        const battle = segments.get(key);
        ko = battle.ko;
        const used = pack(Math.max(0,s.need[s.stop]-battle.xp),allotted,values,true);
        const fixed = total(used,values);
        let end = battle.level;
        while (end<100 && s.need[end+1]<=battle.xp+fixed) end++;
        if (end<s.stop) throw Error('糖果分配不足，请重新计算。');
        return {rank:s.rank, from:s.level, raw:s.raw, hits:battle.hits, bonus:battle.bonus,
          triggers:battle.triggers, battleLevel:battle.level, battleXP:battle.xp,
          used, fixed, rare:100-end, end,
          // Earliest safe point to spend these items, without relying on the
          // overshoot of the last estimated KO.
          minLevelXP:Math.max(0, s.need[end]-fixed-s.need[battle.level]+(battle.level===s.level ? s.xp : 0)),
          levelCost:data.costs[s.rank][battle.level] || 0};
      });
      const sumKey = key=>sum(rows.map(r=>r[key]));
      return {raw,lowerXP,rows,hits:sumKey('hits'),rare:sumKey('rare'),fixed:sumKey('fixed'),
        bonus:sumKey('bonus'),used:values.map((_,i)=>sum(rows.map(r=>r.used[i])))};
    }

    const ids = stages.map((_,i)=>i);
    const orders = [];
    for (let i=0;i<(stock.some(Boolean)?ids.length:1);i++) {
      const order = ids.slice(i).concat(ids.slice(0,i));
      orders.push(order);
      if (stock.some(Boolean)) orders.push(order.slice().reverse());
    }
    let best;
    function search() {
      let selected;
      for (const order of orders) {
        for (const up of stock.some(Boolean) ? [false,true] : [false]) {
          const candidate = evaluate(order,up);
          if (better(candidate,selected)) selected=candidate;
        }
      }
      return selected;
    }
    best = search();
    // An extra KO may cross a level or trigger a buddy reward. Try transferring
    // a rare candy at a time to improve the discrete KO count.
    for (let pass=0; pass<4 && rare>0 && best.hits; pass++) {
      let move;
      for (const from of stages) for (const to of stages) {
        if (from===to || from.stop===100 || to.stop===to.level) continue;
        from.stop++; to.stop--;
        const candidate = search();
        if (better(candidate,best)) { best=candidate; move={from,to}; }
        from.stop--; to.stop++;
      }
      if (!move) break;
      move.from.stop++; move.to.stop--;
    }
    return best;
  }
  root.PCPTraining = Object.freeze({routes,calculate,fight,stagesFor});
})(globalThis);

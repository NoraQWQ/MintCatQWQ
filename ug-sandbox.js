(() => {
  'use strict';

  const sharedRuntimeFactory =
    typeof globalThis.createPCPGameRuntime === 'function'
      ? globalThis.createPCPGameRuntime
      : typeof require === 'function'
        ? require('./engine/game-runtime.js').createPCPGameRuntime
        : null;

  function createEngineRuntime(rtFactory) {
    const rt = typeof rtFactory === 'function' ? rtFactory() : globalThis.PCPGameRuntime;
    if (!rt) throw new Error('缺少共享运行时 game-runtime.js');


    // Required Notice: Copyright (c) 2026 kumomoe and contributors (https://github.com/kumomoe/kumo-pokecatch_helper_Hybrid)
    // Adapted ug-swift, hookFast and makeFast. PolyForm Noncommercial 1.0.0, see NOTICE.txt.
  function expose(code, slot) {
    const W = '[\\w$]+';
    const sim = new RegExp('async function ' + W + '\\(' + W + ',' + W + ',' + W + '=1,(' + W + ')=null\\)\\{const (' + W + ')=' + W + '\\(\\1\\),' + W + '=\\2\\?' + W
      + '\\.awayDice\\(`under\\|\\$\\{\\1\\}\\|fight`\\):null,' + W + '=' + W + '\\.Adventure,' + W + '=(' + W + ')\\((' + W + '),(' + W + ')\\(\\4\\),' + W + ',\\2\\?' + W
      + '\\.awayDice\\(`under\\|\\$\\{\\1\\}\\|plan`\\):Math\\.random\\),' + W + '=(' + W + ')\\(' + W + ',\\4\\),').exec(code);
    const loot = sim && new RegExp('loot:(' + W + ')\\(' + W + ',' + W + ',' + W + ',\\$?' + W + '\\),foes:').exec(code.slice(sim.index, sim.index + 12000));
    return loot ? code.slice(0, sim.index) + slot + '.inner={plan:' + sim[3] + ',foes:' + sim[5] + ',state:' + sim[6] + ',loot:' + loot[1] + '};' + code.slice(sim.index) : code;
  }

  // 拿到游戏的模块表，并且不让这份副本封口（要能临时改它的规则）。v0.6.35 起各模块放在一个普通对象里，认不出时原样返回，由调用处换别的办法
  function openTable(code, slot) {
    return code.replace(/([\w$]+)=function\(\)\{Object\.isFrozen\(([\w$]+)\)\|\|\(\["ART_STILL"/, (all, name, ns) =>
      name + '=function(){' + slot + '.ns=' + ns + ';return;Object.isFrozen(' + ns + ')||(["ART_STILL"');
  }

  // ---- 直接推演：照游戏的规则自己算一趟 ----
  // 游戏每走一步都要整理存档、生成给画面用的事件，一趟几百层很费时间，而推演只要知道胜负、层数和用时。
  // 能力值、招式、经验、路线、掉落仍向游戏要，这里只重写「一回合怎么打」，掷骰子的次数和先后与游戏完全相同。
  // 每次计算前都和游戏原本的算法逐场比对，有一场不同就整个停用。
  function create(ns, { plan, foes: foesOf, state: stateOf, loot: lootOf }) {
    const G = ns.Game, C = ns.CONFIG, U = C.UNDERGROUND, FX = C.STATUS_FX, RESIST = C.STATUS_RESIST;
    const DITTO = 132, NAMES = [null, 'burn', 'poison', 'sleep', 'freeze', 'paralysis'], CODE = { burn: 1, poison: 2, sleep: 3, freeze: 4, paralysis: 5, confusion: 6 };
    const BURN = 1, POISON = 2, SLEEP = 3, FREEZE = 4, PARALYSIS = 5, CONFUSION = 6;
    const TRI = ['burn', 'paralysis', 'freeze'], FOE_CUT = C.ENEMY_DAMAGE.trainer ?? 1;
    const slow = NAMES.map((name) => FX.STAT[name] || ['', 1]);
    const cut = (stat) => slow.map(([name, mult]) => (name === stat ? mult : 1)), ATK = cut('atk'), SPA = cut('spa'), DEF = cut('def'), SPD = cut('spd');
    const hard = NAMES.map((name) => RESIST.ON.includes(name));
    const eff = (type, types, raw) => {
      let value = 1;
      for (const t of types) value *= ns.TYPE_CHART[type]?.[t] ?? 1;
      return raw ? value : Math.min(C.TYPE_EFF_MAX, Math.max(C.TYPE_EFF_MIN, value));
    };
    let base, road, coins, themes, routes, loots, books, kins, profiles, foeKinds, serial, scenes, scene, pairs, pairCount;

    const reset = () => {
      base = null;
      themes = new Map(); routes = new Map(); loots = new Map(); books = new Map(); kins = new Map(); profiles = new Map(); foeKinds = new Map(); scenes = new Map();
      serial = pairCount = 0;
    };

    // 招式表：同一种精灵、同一等级、同样的禁用招式只整理一次
    function bookOf(mon) {
      const name = mon.id + '|' + mon.level + '|' + (mon.ban ? JSON.stringify(mon.ban) : '');
      let book = books.get(name);
      if (book) return book;
      book = { moves: [], tricks: [], against: [] };
      for (const [level, key] of G.learnOf(mon)) {
        const move = ns.MOVES[key];
        if (level > mon.level || !move) continue;
        const effect = ns.STATUS.MOVES[key];
        if (effect && !(G.movePower(key) > 0)) book.tricks.push({ type: move.type, status: CODE[effect[0]], chance: Math.min(move.acc || effect[1], ns.STATUS.capOf(key)) });
        if (C.MOVE_BLACKLIST.includes(key)) continue;
        const power = G.movePower(key, mon);
        if (power > 0) book.moves.push(moveOf(key, move, power, G.moveAcc(key, mon), G.minPower(key)));
      }
      books.set(name, book);
      return book;
    }
    function moveOf(key, { type, cat }, power, acc, min, typeless) {
      const multi = typeless ? null : C.MULTI_HIT[key], effect = ns.STATUS.MOVES[key];
      return {
        type, phys: cat === 'phys', power, acc, min, typeless: !!typeless, fire: type === 'fire',
        multi: multi == null ? 0 : multi === '2-5' ? -1 : multi, each: ns.MOVES[key]?.power || 0,
        tri: effect?.[0] === 'tri', status: effect ? CODE[effect[0]] || 0 : 0, chance: effect ? Math.min(effect[1], ns.STATUS.capOf(key)) : 0, drain: C.DRAIN?.[key] || 0,
      };
    }
    // 招式表对某种属性的对手：克制、本系和天气加成都是固定的
    function listOf(a, b) {
      const at = scene.n * 512 + b.kin;
      let list = a.book.against[at];
      if (list) return list;
      const moves = a.book.moves.map((move, order) => {
        const bonus = (a.types.includes(move.type) ? 1.5 : 1) * weather(move.type);
        return { move, order, bonus, worth: eff(move.type, b.types), aim: move.acc / 100 * (a.types.includes(move.type) ? 1.5 : 1) * weather(move.type) };
      });
      return a.book.against[at] = {
        moves,
        // 能稳定打倒对手时的挑选顺序：命中高的先，再看威力
        finish: moves.filter((x) => x.worth !== 0).sort((x, y) => y.move.acc - x.move.acc || y.move.power - x.move.power || x.order - y.order),
        tricks: a.book.tricks.filter((x) => eff(x.type, b.types, true) !== 0 && !b.immune[x.status]).reverse(),
      };
    }

    // 一只精灵在推演里会用到的全部数值。同样的精灵只算一次
    function profileOf(mon, name) {
      const known = profiles.get(name);
      if (known) return known;
      const types = G.DEX[mon.id].types, breed = types.join();
      if (!kins.has(breed)) kins.set(breed, { n: kins.size, immune: NAMES.map((status, code) => code > 0 && !ns.STATUS.canGet({ id: mon.id }, status)).concat(false) });
      const { n: kin, immune } = kins.get(breed);
      const profile = { id: mon.id, mon: { ...mon }, name, n: ++serial, kin, foe: !!mon.foe, level: G.lvl(mon), stats: G.statsOf(mon), max: G.maxHp(mon), types, immune, book: bookOf(mon), xp: 0 };
      profiles.set(name, profile);
      return profile;
    }
    const nameOf = (m) => JSON.stringify([m.id, m.level, m.rank || 0, m.shiny ? [m.uid, m.src] : 0, m.taste ?? 0, m.statMult ?? 1, m.hpMult ?? 1, !!m.foe, m.ban || 0, !!m.lent]);
    const turned = (profile, id) => (profile.id === DITTO && id !== DITTO ? profileOf({ ...profile.mon, id }, profile.name + '>' + id) : profile);
    const weather = (type) => (scene.mult[type] ??= ns.WEATHER?.damageMult(scene.node, type) ?? 1);
    const gaps = [];
    const gapOf = (a, b) => (gaps[a.level - b.level + 200] ??= C.LEVEL_GAP ** (a.level - b.level));

    // 一招打出去的固定部分；之后只差会心和浮动
    function hitOf(a, b, sa, sb, move, bonus, worth) {
      const force = move.phys ? a.stats.atk * ATK[sa] : a.stats.spa * SPA[sa], guard = move.phys ? b.stats.def * DEF[sb] : b.stats.spd * SPD[sb], gap = gapOf(a, b);
      const baseOf = (power) => ((2 * a.level / 5 + 2) * power * force / guard / 50 + 2) * bonus * worth * gap;
      const { multi } = move;
      return { move, nothing: !(move.power > 0), acc: move.acc, worth, base: baseOf(move.power), hits: Array.isArray(multi) ? multi.map(baseOf) : multi, each: multi && !Array.isArray(multi) ? baseOf(move.each) : 0 };
    }
    // 甲打乙时平时选哪一招：期望伤害最高的
    function bestOf(a, b, sa, sb) {
      const { moves } = listOf(a, b), base = 2 * a.level / 5 + 2;
      const atk = a.stats.atk * ATK[sa], spa = a.stats.spa * SPA[sa], def = Math.max(1, b.stats.def * DEF[sb]), spd = Math.max(1, b.stats.spd * SPD[sb]);
      let top = 0, best = null;
      for (let i = 0; i < moves.length; i++) {
        const x = moves[i], { move } = x;
        const value = (base * move.power * (move.phys ? atk : spa) / (move.phys ? def : spd) / 50 + 2) * x.aim * x.worth;
        if (value > top) { top = value; best = x; }
      }
      if (best) return hitOf(a, b, sa, sb, best.move, best.bonus, best.worth);
      if (moves.length) return hitOf(a, b, sa, sb, moveOf('struggle', ns.MOVES.struggle, G.movePower('struggle'), G.moveAcc('struggle'), 0, true), 1, 1);
      const { key, power, acc, typeless } = G.bestMoveAgainst(a.mon, b.types), move = ns.MOVES[key] || {};
      return hitOf(a, b, sa, sb, moveOf(key, move, power, acc, 0, typeless), typeless ? 1 : (a.types.includes(move.type) ? 1.5 : 1) * weather(move.type), typeless ? 1 : eff(move.type, b.types));
    }
    // 能稳定打倒对手时改用命中最高的一招。按挑选顺序留下「伤害比前面都高」的几招，用时取第一个够的
    function killsOf(a, b, sa, sb) {
      const { finish } = listOf(a, b), base = 2 * a.level / 5 + 2, gap = gapOf(a, b), list = [];
      const atk = a.stats.atk * ATK[sa], spa = a.stats.spa * SPA[sa], def = b.stats.def * DEF[sb], spd = b.stats.spd * SPD[sb];
      let reach = 0;
      for (let i = 0; i < finish.length; i++) {
        const x = finish[i], { move } = x;
        let least = Math.max(1, Math.floor((base * move.min * (move.phys ? atk : spa) / (move.phys ? def : spd) / 50 + 2) * x.bonus * x.worth * gap * .85));
        if (a.foe) least = Math.max(1, Math.round(least * FOE_CUT));
        if (least > reach) { reach = least; list.push({ least, hit: hitOf(a, b, sa, sb, move, x.bonus, x.worth) }); }
      }
      return { reach, list };
    }
    function pairOf(a, b) {
      let row = pairs.get(a.n);
      if (!row) pairs.set(a.n, row = new Map());
      let pair = row.get(b.n);
      if (!pair) {
        row.set(b.n, pair = { as: turned(a, b.id), best: [], kills: [], match: null });
        pairCount++;
      }
      return pair;
    }
    const bestIn = (pair, b, s) => (pair.best[s] ??= bestOf(pair.as, b, s >> 3, s & 7));
    const killsIn = (pair, b, s) => (pair.kills[s] ??= killsOf(pair.as, b, s >> 3, s & 7));
    // 换人看的对阵分：双方各要几下打倒对手
    const turnsOf = (a, b) => {
      const hit = bestIn(pairOf(a, b), b, 0);
      const damage = hit.nothing || !hit.worth ? 0 : Math.max(1, Math.floor(hit.base * 1 * .925)) * (hit.acc ?? 100) / 100;
      return damage > 0 ? Math.max(1, b.max / damage) : 1e3;
    };
    const matchOf = (a, b) => (pairOf(a, b).match ??= Math.log2(turnsOf(b, a) / turnsOf(a, b)));

    function foeOf(node) {
      const [id, level, rank] = node.team[0], mult = node.statMult > 1 ? node.statMult : 1, key = id + '|' + level + '|' + (rank || 0) + '|' + mult;
      let kind = foeKinds.get(key);
      if (!kind) {
        const mon = { uid: 'foe', id, level: Math.min(C.MAX_LEVEL, Math.max(1, level)), xp: 0, shiny: false, foe: true, hpMult: 1 };
        if (rank) mon.rank = rank;
        if (mult > 1) mon.statMult = mult;
        const low = C.XP_LOW, ref = C.XP_BASE_REF;
        kind = profileOf(mon, 'foe|' + key);
        kind.xp = (low && mon.level < low.BELOW ? 1 + (low.MAX - 1) * Math.min(1, (low.BELOW - mon.level) / (low.BELOW - 2)) : 1) * G.levelXp(mon.level) / C.XP_WINS_PER_LEVEL * Math.sqrt((ns.BASE_EXP[id] || ref) / ref) * 1.5;
        foeKinds.set(key, kind);
      }
      return kind;
    }

    // 推演时游戏用的是一份只有三只队员的临时存档，整次计算共用这一份
    function open(mons, theme) {
      if (!base) {
        base = stateOf(mons, theme);
        const adv = G.S.adv, link = base.link && JSON.parse(JSON.stringify(base.link));
        G.sandbox(base, () => {
          const own = ns.Adventure.ensure();
          G.S.team = [];
          G.S.link = link;
          Object.assign(own, { unlocked: adv?.unlocked || 0, badges: [...(adv?.badges || [])], chapter: adv?.chapter || 0 });
          Object.assign(own, { nodes: [], node: 0, battle: null, pending: null, event: null, zone: null, tower: null });
          const region = ns.STORY.regionOf(own.chapter)?.key;
          coins = C.CASINOS.some((x) => x.regions.includes(region) && own.badges.includes(x.after));
        });
        road = Array.isArray(base.road);
      }
      // 游戏按「是不是同一份存档」记住哪些精灵属于玩家（影响异色加成），所以每趟都换一个新的外壳
      const own = mons.map(({ hp, status, ...mon }) => JSON.parse(JSON.stringify(mon))), uids = own.map((m) => m.uid);
      base.adv.node = 0;
      return { ...base, mons: own, team: uids, road: [...uids] };
    }

    // full 为真时连同逐层记录、对手名单一起给出，字段和游戏自己的结果同名
    function run(mons, theme, start, seed, full) {
      const routeKey = seed + '|' + start + '|' + theme.key;
      let route = routes.get(routeKey);
      if (!route) {
        if (!themes.has(theme.key)) themes.set(theme.key, foesOf(theme));
        route = plan(theme, themes.get(theme.key), start, G.awayDice(`under|${seed}|plan`));
        if(route.nodes.some(n=>n.team?.length>1))throw Error('multiple foes');
        route.kinds = [];
        if (route.nodes.some((n) => n.weatherDamage)) throw new Error('未知地形');
      }
      routes.delete(routeKey);
      routes.set(routeKey, route);
      if (routes.size > 6) routes.delete(routes.keys().next().value);
      const out = G.sandbox(open(mons, theme), () => fightOn(route, start, G.awayDice(`under|${seed}|fight`), full));
      // 主题只影响掉的是哪种石板，数量和其余掉落都一样，所以各主题共用一份
      const lootKey = theme.key + '|' + seed + '|' + start, floors = out.floors;
      let loot = loots.get(lootKey);
      if (!loot || loot.length < floors) loots.set(lootKey, loot = lootOf(Math.max(floors, Math.min(U.FLOORS, floors + 30)), theme, start, seed));
      const upTo = (map) => Object.fromEntries(Object.entries(map).filter(([floor]) => +floor <= floors + 1));
      return { ...out, loot: loot.slice(0, floors), ...full ? { foes: route.foes.slice(0, floors + 1), gfoes: upTo(route.gfoes), camps: route.camps.filter((floor) => floor <= floors + 1) } : {} };
    }

    function fightOn(route, start, rng, full) {
      const { nodes, floorAt } = route, adv = G.S.adv;
      adv.nodes = nodes;
      const sky = ns.DAYTIME.phase().key + '|' + ns.WEATHER.current(nodes[0]);
      scene = scenes.get(sky);
      if (!scene) scenes.set(sky, scene = { n: scenes.size, node: nodes[0], mult: {}, pairs: new Map() });
      pairs = scene.pairs;
      // 对阵表较占内存，太大就清掉重来
      if (pairCount > 60000) { for (const other of scenes.values()) other.pairs.clear(); pairCount = 0; }
      if (G.activeTeam().length !== G.S.team.length) throw new Error('有队员不能参加');
      const xpBuff = G.buffMult('xp');
      const team = G.S.team.map((uid) => {
        const mon = { ...G.getMon(uid) }, profile = profileOf(mon, nameOf(mon));
        delete mon.hp;
        return { mon, p: profile, max: profile.max, hp: profile.max, status: 0, sleep: 0, bit: 0, confused: 0, missed: false, sr: 0, lent: !!mon.lent, open: !G.capped(mon), gained: 0 };
      });
      let order = [...team], line = road ? [...team] : null;
      const shuffle = (list) => {
        const out = [...list];
        for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
        return out;
      };
      const mix = () => { order = shuffle(order); line = line ? shuffle(line) : [...order]; };
      const resist = (m) => Math.max(RESIST.FLOOR, RESIST.STEP ** m.sr);
      const canGet = (m, code) => (code === CONFUSION ? !m.confused : !m.status && !m.p.immune[code]);
      const inflict = (m, code) => {
        if (code === CONFUSION) { m.confused = 2 + Math.floor(rng() * 4); return; }
        m.status = code; m.bit = 0;
        if (code === SLEEP) m.sleep = 1 + Math.floor(rng() * 3);
        if (hard[code]) m.sr++;
      };
      const roll = (base) => Math.max(1, Math.floor(base * (rng() < C.CRIT_CHANCE ? C.CRIT_MULT : 1) * (.85 + rng() * .15)));

      let steps = 0, node = 0, floors = 0, extra = 0, last = 0, calm = 0;
      let guards = 0, lost = null;
      const at = [], xp = Object.fromEntries(team.map((m) => [m.mon.uid, []]));
      // 从很深的地方起，每层用时另算（v0.6.35 起：250 层以后）
      const deepFrom = U.WALL_DEEP?.FROM ?? Infinity, wallsAt = (floor) => [0, 1, 2, 3].map((n) => ns.Underground.wallMs(n, start, floor) / U.STEP_MS);
      const wall = wallsAt(1), deepWall = deepFrom < Infinity ? wallsAt(deepFrom) : wall;
      let standing = team.length;
      const climb = (to) => {
        for (; floors < to; floors++) {
          if (floors + 1 >= start) {
            extra += U.FLOOR_EXTRA + (floors + 1 >= deepFrom ? deepWall : wall)[Math.min(3, standing)];
            last = Math.round(steps + extra);
          }
          // 借来的精灵不在临时存档里，游戏总当它还站着
          if (floors + 1 >= start) { standing = 0; for (const m of team) if (m.lent || Math.round(m.hp / m.max * 100) / 100 > 0) standing++; }
          if (full) { at.push(floors + 1 < start ? 0 : last); for (const m of team) xp[m.mon.uid].push(floors + 1 < start ? 0 : m.gained); }
        }
      };

      // 一场对战；返回 false 表示全队倒下
      const battle = (spot) => {
        rng();   // 给对手编号
        const kind = route.kinds[node] ||= foeOf(spot);
        const foe = { p: kind, max: kind.max, hp: kind.max, status: 0, sleep: 0, bit: 0, confused: 0, missed: false, sr: 0 };
        for (const m of team) { m.confused = 0; m.sr = 0; }
        // 出场顺序：对阵分高的先上，同分照原来的先后
        const ready = [];
        for (const m of line) {
          if (!(m.hp > 0)) continue;
          m.edge = matchOf(m.p, kind);
          let i = ready.length;
          while (i && ready[i - 1].edge < m.edge) { ready[i] = ready[i - 1]; i--; }
          ready[i] = m;
        }
        let at = 0, ally = ready[0], first = null, second = null, turn = 0;
        calm = 0;
        const speed = (m) => m.p.stats.spe * (m.status === PARALYSIS ? .25 : 1);
        const won = (fled) => {
          node++;
          if (spot.guard) guards++;
          if (fled) return true;
          for (const m of team) {
            if (!m.open) continue;
            const amount = kind.xp * (m === ally ? C.XP_ACTIVE_BONUS : 1) * xpBuff;
            m.gained += Math.round(amount);
            if (m.lent) continue;
            m.mon.hp = m.hp;
            if (G.gainXp(m.mon, amount).levels) {
              m.p = profileOf(m.mon, nameOf(m.mon)); m.max = m.p.max; m.hp = Math.min(m.mon.hp, m.max); m.open = !G.capped(m.mon);
            }
          }
          if (coins && rng() < C.COINS.trainerChance) rng();
          return true;
        };
        for (;;) {
          if (++steps > 2e5) return false;
          if (ally.hp <= 0) {
            // 倒下后换下一只要占一步
            ally = ready[++at];
            if (first && first !== foe) first = null;
            if (second && second !== foe) second = null;
            continue;
          }
          if (!first && !second) {
            turn++;
            if (++calm > C.STALL_ROUNDS || turn > C.MAX_ROUNDS) {
              const ours = team.reduce((n, m) => n + m.hp, 0) / (team.reduce((n, m) => n + m.max, 0) || 1);
              return won(!(ours > foe.hp / foe.max));
            }
            const lead = [ally, foe], pace = [speed(ally), speed(foe)];
            if (pace[0] === pace[1]) lead.sort(() => rng() - .5);
            else if (pace[1] > pace[0]) lead.reverse();
            [first, second] = lead;
          }
          const me = first || second, you = me === foe ? ally : foe;
          if (first) first = null; else second = null;
          // 行动前：睡眠、冰冻、麻痹、混乱
          let skip = false;
          if (me.status === SLEEP) { if (me.sleep > 0) { me.sleep--; skip = true; } else me.status = 0; }
          else if (me.status === FREEZE) { if (rng() >= C.THAW_CHANCE) skip = true; else me.status = 0; }
          else if (me.status === PARALYSIS) { me.bit++; if (rng() < C.FULL_PARA_CHANCE) skip = true; }
          if (!skip && me.confused) {
            if (--me.confused <= 0) me.confused = 0;
            else if (rng() < C.CONFUSION_SELF_HIT) {
              const s = me.p.stats;
              calm = 0; skip = true;
              me.hp = Math.max(0, me.hp - Math.max(1, Math.floor((2 * me.p.level / 5 + 2) * 40 * s.atk / s.def / 50 + 2)));
            }
          }
          if (!skip) {
            rng();   // 选目标
            const pair = pairOf(me.p, you.p), s = me.status * 8 + you.status, kills = killsIn(pair, you.p, s);
            let hit = null, trick = null;
            if (kills.reach >= you.hp) hit = kills.list.find((k) => k.least >= you.hp).hit;
            else for (const x of listOf(me.p, you.p).tricks) if (canGet(you, x.status)) { trick = x; break; }
            if (trick && (rng() < C.STATUS_MOVE_CHANCE || bestIn(pair, you.p, s).move.typeless)) {
              if (!(rng() * 100 >= trick.chance * (hard[trick.status] ? resist(you) : 1))) { inflict(you, trick.status); calm = 0; }
            } else {
              hit ||= bestIn(pair, you.p, s);
              let damage = 0;
              if (!hit.nothing) {
                if (me.missed) me.missed = false;
                else if (rng() * 100 > hit.acc) { me.missed = true; hit = null; }
                if (hit && hit.worth) {
                  if (hit.hits) {
                    let count = hit.hits;
                    if (count === -1) { count = 2; for (let r = rng(), i = 0; i < C.MULTI_HIT_ODDS.length && (r -= C.MULTI_HIT_ODDS[i]) > 0; i++) count = i + 3; }
                    for (let i = 0, n = count.length || count; i < n; i++) {
                      const one = roll(count.length ? count[i] : hit.each);
                      damage += me === foe ? Math.max(1, Math.round(one * FOE_CUT)) : one;
                    }
                  } else {
                    damage = roll(hit.base);
                    if (me === foe) damage = Math.max(1, Math.round(damage * FOE_CUT));
                  }
                }
              }
              if (damage) {
                calm = 0;
                const before = you.hp;
                you.hp = Math.max(0, before - damage);
                if (hit.move.drain) me.hp += Math.min(me.max - me.hp, Math.max(1, Math.ceil(me.max * hit.move.drain)));
                if (you.hp > 0) {
                  if (you.status === FREEZE && hit.move.fire) you.status = 0;
                  const { status, tri, chance } = hit.move;
                  if (status || tri) {
                    const code = tri ? CODE[TRI[Math.floor(rng() * 3)]] : status;
                    if (rng() * 100 < chance * (hard[code] ? resist(you) : 1) && canGet(you, code)) inflict(you, code);
                  }
                }
              }
            }
          }
          if (foe.hp <= 0) return won(false);
          if (ally.hp <= 0 && at + 1 >= ready.length) return false;
          // 行动后：麻痹到期、灼伤和中毒扣血
          if (me.hp > 0) {
            if (me.status === PARALYSIS) { if (FX.PARA_TURNS && me.bit >= FX.PARA_TURNS) { me.status = 0; me.bit = 0; } }
            else if (me.status === BURN || me.status === POISON) {
              calm = 0;
              me.hp = Math.max(0, me.hp - Math.max(1, Math.floor(me.max / 8)));
              me.bit++;
              if (foe.hp <= 0) return won(false);
              if (ally.hp <= 0 && at + 1 >= ready.length) return false;
              if (FX.DOT_TURNS && me.bit >= FX.DOT_TURNS && me.hp > 0) { me.status = 0; me.bit = 0; }
            }
          }
        }
      };

      for (;;) {
        mix();
        steps++;
        const spot = nodes[node];
        if (spot.type === 'heal') {
          for (const m of team) { m.hp = m.max; m.status = m.sleep = m.confused = m.bit = 0; }
          line = [...order];
          node++;
        } else {
          climb((floorAt[node] ?? U.FLOORS + 1) - 1);
          if (!battle(spot)) { lost = spot.guard ? 'guard' : 'wild'; break; }
        }
        climb((floorAt[node] ?? U.FLOORS + 1) - 1);
        if (node >= nodes.length) return { floors, end: last, steps, guards, lost, at, xp };
        if (steps > 2e5) break;
      }
      return { floors, end: Math.max(last, Math.round(steps + extra)), steps, guards, lost, at, xp };
    }

    reset();
    return { reset, run };
  }

    function hookFast(code) {
      const W = '[\\w$]+';
      const detour = (hook, f, a, b, head) => 'function ' + f + '(' + a + ',' + b + '){return __ugSlot.' + hook
        + '?__ugSlot.' + hook + '(' + f + '__ug,' + a + ',' + b + '):' + f + '__ug(' + a + ',' + b + ')}'
        + head.replace('function ' + f + '(', () => 'function ' + f + '__ug(');
      return code
        // 每步开头的存档整理
        .replace(new RegExp('function ' + W + '\\(\\)\\{(' + W + ')\\.S\\.adv\\|\\|\\(\\1\\.S\\.adv=' + W + '\\(\\),' + W + '\\(0\\)\\);const '),
          (m, n) => m.replace('{', () => '{if(__ugSlot.tidy&&__ugSlot.tidy(' + n + '.S.adv))return ' + n + '.S.adv;'))
        // 对某个对手的最佳招式
        .replace(new RegExp('function (' + W + ')\\((' + W + '),(' + W + ')\\)\\{Array\\.isArray\\(\\3\\)\\|\\|\\(\\3=\\[\\3\\]\\);const '),
          (m, f, a, b) => detour('best', f, a, b, m))
        // 换人时的对阵评分
        .replace(new RegExp('function (' + W + ')\\((' + W + '),(' + W + ')\\)\\{const (' + W + ')=' + W + '\\(\\)\\?\\.battle;' + W + '\\.b!==\\4&&'),
          (m, f, a, b) => detour('match', f, a, b, m))
        // 同一趟每层会遇到什么也与队伍无关
        .replace(new RegExp('=(' + W + '\\((' + W + '),' + W + '\\(\\2\\),(' + W + '),' + W + '\\?' + W + '\\.awayDice\\(`under\\|\\$\\{(' + W + ')\\}\\|plan`\\):Math\\.random\\))'),
          (m, call, theme, start, seed) => '=(__ugSlot.route?__ugSlot.route(()=>' + call + ',' + [theme, start, seed].join() + '):' + call + ')')
        // 同一趟的掉落与队伍无关，按到达层数截取即可
        .replace(new RegExp('loot:(' + W + ')\\((' + W + '),(' + W + '),(' + W + '),(' + W + ')\\),foes:'),
          (m, f, a, b, c, d) => 'loot:__ugSlot.loot?__ugSlot.loot(' + [f, a, b, c, d].join() + '):' + f + '(' + [a, b, c, d].join() + '),foes:');
    }

    function makeFast(ns, slot) {
      const G = ns.Game, story = ns.STORY, weather = ns.WEATHER;
      const fast = { on: false, dead: false };
      let stats, hps, learns, keys, names, scenes, loots, routes, scene, cave, tidied, tidyCount;
      fast.reset = () => {
        stats = new WeakMap(); hps = new WeakMap(); learns = new WeakMap(); keys = new WeakMap();
        names = new Map(); scenes = new Map(); loots = new Map(); routes = new Map();
        fast.begin();
      };
      fast.begin = () => { scene = cave = tidied = null; tidyCount = 0; };
      const undo = [];
      const wrap = (owner, key, make) => {
        const native = owner?.[key];
        if (typeof native !== 'function') throw new Error('缺少 ' + key);
        owner[key] = make(native);
        undo.push(() => { owner[key] = native; });
      };
      fast.off = () => {
        fast.on = false;
        fast.dead = true;
        for (const restore of undo) restore();
        slot.tidy = slot.best = slot.match = slot.route = slot.loot = null;
      };
      const same = (c, m) => c && c.id === m.id && c.level === m.level && c.rank === m.rank && c.mult === m.statMult
        && c.hpMult === m.hpMult && c.taste === m.taste && c.shiny === m.shiny && c.foe === m.foe && c.ban === m.ban;
      const note = (m, value) => ({ id: m.id, level: m.level, rank: m.rank, mult: m.statMult, hpMult: m.hpMult, taste: m.taste, shiny: m.shiny, foe: m.foe, ban: m.ban, value });
      const perMon = (cache, m, make) => {
        const seen = cache().get(m);
        if (same(seen, m)) return seen.value;
        const value = make();
        cache().set(m, note(m, value));
        return value;
      };
      try {
        let cap = null;
        wrap(story, 'levelCap', (native) => function (adv) {
          if (!fast.on || !adv) return native.call(this, adv);
          const count = adv.badges?.length || 0;
          if (!cap || cap.badges !== adv.badges || cap.count !== count || cap.unlocked !== adv.unlocked) {
            cap = { badges: adv.badges, count, unlocked: adv.unlocked, value: native.call(this, adv) };
          }
          return cap.value;
        });
        wrap(G, 'statsOf', (native) => (m, raw) => (!fast.on || raw ? native(m, raw) : perMon(() => stats, m, () => native(m, raw))));
        wrap(G, 'maxHp', (native) => (m) => (fast.on ? perMon(() => hps, m, () => native(m)) : native(m)));
        wrap(G, 'curHp', (native) => (m) => {
          if (!fast.on) return native(m);
          const max = G.maxHp(m);
          return m.hp == null ? max : Math.min(m.hp, max);
        });
        wrap(G, 'learnOf', (native) => (m) => (fast.on ? perMon(() => learns, m, () => native(m).filter(([level]) => level <= m.level)) : native(m)));
        for (const key of ['movePower', 'moveAcc', 'minPower']) wrap(G, key, (native) => {
          const seen = new Map();
          return (move, m) => {
            if (!fast.on || m?.learn) return native(move, m);
            let value = seen.get(move);
            if (value === undefined) seen.set(move, value = native(move, m));
            return value;
          };
        });

        // 下面几项按「谁对谁」记：同样的两只精灵在不同队伍、不同场次里结果相同。
        // 天气和昼夜会影响伤害，分开存放；地下通道的节点同属一处场景，遇到例外就照原样算。
        const inCave = () => {
          const adv = G.S.adv, node = adv?.nodes?.[adv.node];
          if (!node || node.weatherDamage || adv.zone || adv.event) return false;
          if (cave) return node === cave || (node.name === cave.name && node.scene === cave.scene && node.bg === cave.bg);
          const id = ns.DAYTIME.phase().key + '|' + weather.current(node);
          cave = node;
          scene = scenes.get(id);
          if (!scene) scenes.set(id, scene = { best: new Map(), match: new Map(), mult: new Map() });
          return true;
        };
        const keyOf = (m) => {
          const seen = keys.get(m);
          if (same(seen, m)) return seen.value;
          const name = JSON.stringify([m.id, m.level, m.rank || 0, m.shiny ? [m.uid, m.src] : 0, m.taste ?? 0, m.statMult ?? 1, m.hpMult ?? 1, !!m.foe,
            m.ban || 0, /^[tc]:/.test(m.uid || '') ? m.uid : 0]);
          let id = names.get(name);
          if (id === undefined) names.set(name, id = names.size + 1);
          keys.set(m, note(m, id));
          return id;
        };
        const pairOf = (a, b) => keyOf(a) * 2097152 + keyOf(b);
        const ailments = [];
        const ailment = (m) => {
          if (!m.status) return 0;
          const at = ailments.indexOf(m.status);
          return at < 0 ? ailments.push(m.status) : at + 1;
        };
        const recall = (map, key, make) => {
          let value = map.get(key);
          if (value === undefined) map.set(key, value = make());
          return value;
        };
        wrap(weather, 'damageMult', (native) => function (node, type) {
          return fast.on && inCave() ? recall(scene.mult, type, () => native.call(this, node, type)) : native.call(this, node, type);
        });
        slot.best = (native, a, b) => (fast.on && !Array.isArray(b) && inCave()
          ? recall(scene.best, (pairOf(a, b) * 16 + ailment(a)) * 16 + ailment(b), () => Object.freeze(native(a, b))) : native(a, b));
        slot.match = (native, a, b) => (fast.on && inCave() ? recall(scene.match, pairOf(a, b), () => native(a, b)) : native(a, b));
        // 存档整理做过几遍后不会再有变化
        slot.tidy = (adv) => {
          if (!fast.on || !adv) return false;
          if (tidied !== adv) { tidied = adv; tidyCount = 0; }
          return ++tidyCount > 3;
        };
        slot.route = (make, theme, start, seed) => {
          if (!fast.on || !theme?.key || seed == null) return make();
          const key = seed + '|' + start + '|' + theme.key, route = routes.get(key) || make();
          // 路线较占内存，只留最近几条
          routes.delete(key);
          routes.set(key, route);
          if (routes.size > 6) routes.delete(routes.keys().next().value);
          return route;
        };
        slot.loot = (native, floors, theme, start, seed) => {
          if (!fast.on || !theme?.key) return native(floors, theme, start, seed);
          const key = seed + '|' + start + '|' + theme.key;
          let list = loots.get(key);
          if (!list || list.length < floors) loots.set(key, list = native(Math.max(floors, Math.min(ns.CONFIG.UNDERGROUND.FLOORS, floors + 30)), theme, start, seed));
          return list.slice(0, floors);
        };
        fast.reset();
      } catch {
        fast.off();
      }
      return fast;
    }


    // End of adapted code. Only the sandbox copy of the client is instrumented.
    let level=0, fast, swift;
    function bootGame(src) {
      fast=swift=undefined;level=0;
      let slot={},game;
      const opts={slot,lang:'zh-Hans',userAgent:'SpiderUGSandbox',requireStory:false,requireUnderground:true,slotName:'__ugSlot'};
      if(typeof rt.compiled==='function'){
        game=rt.bootGame(null,{...opts,compiled:rt.compiled,mutable:true});
        if(slot.inner)swift=create(game.ns,slot.inner);
        return game;
      }
      try{
        game=rt.bootGame(openTable(hookFast(expose(src,'__ugSlot')),'__ugSlot'),opts);
        fast=makeFast(game.ns,slot);slot.best=slot.match=slot.tidy=null;
        if(slot.inner)swift=create(game.ns,slot.inner);
      }catch{
        if(!game)game=rt.bootGame(src,{...opts,slot:{}});
      }
      return game;
    }
    let booted = null;
    let bootedBundle = '';
    let loaded = false;
    let loans = new Map();

    function loadSave(saveJson) {
      if (!booted) throw new Error('沙盒未启动');
      const { ns, env } = booted;
      env.store.clear();
      const { pcpLoans = [], ...save } = typeof saveJson === 'string' ? JSON.parse(saveJson) : saveJson;
      loans = new Map(pcpLoans.filter((m) => m?.lent && String(m.uid).startsWith('f:')).map((m) => [m.uid, m]));
      loaded = false;
      env.store.set(ns.CONFIG.SAVE_KEY, JSON.stringify(save));
      ns.Game.load();
      // The new client freezes FriendLend. Seed only its private save copy.
      if (loans.size && ns.FriendLend) {
        const fl = ns.Game.S.fl ??= {};
        const copies = fl.copies ??= {};
        for (const [uid, mon] of loans) copies[uid] = mon;
      }
      fast?.reset();swift?.reset();level=0;
      loaded = true;
      return { ok: true };
    }

    async function runSim(uids, themeKey, start, seed, withLoot = false, sky=null, raw=false) {
      if (!booted || !loaded) throw new Error('沙盒未就绪');
      const { ns, env } = booted;
      const G = ns.Game, UG = ns.Underground;
      if (new Set(uids).size !== uids.length || uids.filter((u) => String(u).startsWith('f:')).length > 1) {
        throw Error('借用队伍无效');
      }
      const mons = uids.map((u) => (String(u).startsWith('f:') ? loans.get(u) : G.getMon(u))).filter(Boolean);
      if (mons.some((m) => m.lent) && !ns.FriendLend) throw Error('当前规则不支持好友借用');
      if (mons.length !== uids.length) throw new Error('队伍成员未找到');
      env.state.timers = true;
      try {
        if(sky)ns.DAYTIME?.force?.(sky);
        if(fast){fast.on=level===1;fast.begin()}
        let r;
        try{
          r=level===2?swift.run(mons,UG.themeOf(themeKey),start,seed,true):await UG.simulate(mons,UG.themeOf(themeKey),start,seed);
        }catch(e){
          if(raw||!level)throw e;
          level=0;if(fast)fast.on=false;
          r=await UG.simulate(mons,UG.themeOf(themeKey),start,seed);
        }
        if(raw)return r;
        const floors = Math.max(0, Math.floor(+r?.floors || 0));
        if (!withLoot) return floors;
        return rt.dayRewards(ns, r, start, undefined, true);
      } finally {
        if(fast)fast.on=false;
        if(sky)ns.DAYTIME?.force?.(null);
        env.state.timers = false;
      }
    }

    function boot(src, bundle) {
      if (!booted || (bundle && bundle !== bootedBundle)) {
        booted = bootGame(src);
        bootedBundle = bundle || '';
        loaded = false;
      }
      return { bundle: bootedBundle };
    }

    async function check(tests, onStep) {
      level=0;
      if(tests.length<3)return 0;
      const run=async a=>JSON.stringify(await runSim(a.uids,a.themeKey,a.start,a.seed,true,a.sky,true),(_,v)=>
        v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
      const totalSteps=tests.length*3;
      let doneSteps=0;
      const oracle=[];
      for(const a of tests){
        oracle.push(await run(a));
        onStep?.(++doneSteps,totalSteps);
      }
      for(const k of [2,1]){
        if(k===2?!swift:!fast||fast.dead){doneSteps+=tests.length;onStep?.(doneSteps,totalSteps);continue}
        level=k;let ok=true;
        for(let i=0;i<tests.length;i++){
          try{if(await run(tests[i])===oracle[i]){onStep?.(++doneSteps,totalSteps);continue}}catch{}
          ok=false;break;
        }
        if(ok){onStep?.(totalSteps,totalSteps);return k;}
      }
      onStep?.(totalSteps,totalSteps);
      return level=0;
    }
    return { bootGame, boot, loadSave, runSim, check, setLevel(k){level=k===2&&swift?2:k===1&&fast&&!fast.dead?1:0;return level} };
  }


  // Front end for the scheduler. No game or DOM references. All estimates
  // order jobs only; they never certify an unplayed battle or unknown draw.
  async function frontier(input, batch, onProgress) {
    'use strict';
    const {party, trips, themes, shown, base, sky, weights, mu, mode, banned}=input;
    const muMs=Number(input.muMs)>0?Number(input.muMs):(mu?36000000:0);
    const weighted=mode==='points', n=trips.length, top=party.length;
    const value=g=>g[4]*weights[0]+g[3]*weights[1]+g[9]*weights[2]+g[2]*(weights[3]||0)+g[1]*(weights[4]||0)+g[0]*(weights[5]||0);
    const options=trips.map(list=>{
      const a=list.slice().sort((x,y)=>weighted?value(y.goods)-value(x.goods)||x.start-y.start:
        y.supreme-x.supreme||y.legend-x.legend||y.start-x.start);
      const head=a[0];
      if(weighted)return a.slice(0,2);
      if(head.supreme)return a.filter(x=>x.supreme===head.supreme);
      return a.slice(0,2);
    });
    const order=options.map((_,i)=>i).sort((i,j)=>weighted?value(options[j][0].goods)-value(options[i][0].goods):
      options[j][0].supreme-options[i][0].supreme||options[j][0].legend-options[i][0].legend);
    const teams=[], words=Math.ceil(top/32);
    for(let a=0;a<top;a++)for(let b=a+1;b<top;b++)if(!banned[a][b])
      for(let c=b+1;c<top;c++)if(!banned[a][c]&&!banned[b][c]){
        const ids=[a,b,c],mask=new Int32Array(words);
        for(const k of ids)mask[k>>5]|=1<<(k&31);
        teams.push({ids,mask,p:ids.reduce((v,k)=>v+party[k].power,0)/Math.max(1,3*party[0].power)});
      }
    const overlaps=(x,y)=>{for(let i=0;i<words;i++)if(x[i]&y[i])return true;return false};
    const merge=(x,y)=>{const m=new Int32Array(x);for(let i=0;i<words;i++)m[i]|=y[i];return m};
    const empty=()=>new Int32Array(words);
    const byTheme=themes.map(t=>{
      const slot=[];
      for(const team of teams){
        const [a,b,c]=team.ids, avg=(party[a].fit[t]+party[b].fit[t]+party[c].fit[t])/3;
        const x=[1,team.p,Math.min(3,avg),Math.min(...team.ids.map(k=>party[k].fit[t]))];
        const q=team.p*(.79+.14*x[2]+.07*x[3]);
        // Keep a small diverse shortlist without sorting the Cartesian product.
        if(slot.length===64&&q<=slot[63].q)continue;
        let j=slot.length;
        while(j&&slot[j-1].q<q)j--;
        slot.splice(j,0,{team,x,q});if(slot.length>64)slot.pop();
      }
      return slot;
    });
    if(!teams.length)return {rows:[],path:[]};
    const actual=new Map(), rows=[], table=options.map(()=>[]), draws=shown.length?shown:themes;
    const key=a=>JSON.stringify([a.uids,a.themeKey,a.start,a.seed,a.sky]);
    const task=(i,t,o,p)=>({i,t,p,team:p.team,a:{uids:p.team.ids.map(k=>party[k].uid),themeKey:t,start:o.start,seed:base+i,sky}});
    const list=t=>byTheme[themes.indexOf(t)];
    async function play(jobs, phase, baseDone=0, phaseTotal=0){
      const queue=[];
      for(const j of jobs){
        const k=key(j.a);if(actual.has(k))continue;
        actual.set(k,null);queue.push(j);
      }
      if(!queue.length)return 0;
      const total=phaseTotal||baseDone+queue.length;
      if(phase)onProgress?.({phase,done:baseDone,total});
      const results=await batch(queue.map(x=>x.a),phase?(done=>onProgress?.({phase,done:baseDone+done,total})):undefined);
      for(let i=0;i<queue.length;i++){
        const j=queue[i], r=results[i];
        if(!r||r.invalid||!r.loot||!(r.duration>0)||r.depth<j.a.start)continue;
        actual.set(key(j.a),r);rows.push({a:j.a,r});
        j.r=r;j.score=weighted?[value(r.loot),r.loot[4],r.loot[3],r.loot[9],-r.duration]:
          [r.loot[4],r.loot[3]-(muMs>0?r.duration/muMs:0),r.loot[9],-r.duration];
        table[j.i].push(j);
      }
      if(phase)onProgress?.({phase,done:baseDone+queue.length,total});
      return queue.length;
    }
    // Grades A/B/C accrue to individuals, independently of later reservation.
    const grades=new Int32Array(top);
    for(const t of draws)for(const [idx,p] of list(t).slice(0,3).entries())for(const k of p.team.ids)grades[k]+=3-idx;
    const stars=p=>p.team.ids.reduce((v,k)=>v+grades[k],0);
    let used=empty();
    const seed=[],original=[],available=new Set(draws);
    for(const i of order){
      if(!available.size)for(const t of draws)available.add(t);
      let best=null;
      for(const t of available)for(const p of list(t)){
        if(overlaps(used,p.team.mask))continue;
        const v=p.q+(weighted?.016*stars(p):0);
        if(!best||v>best.v)best={p,t,v};
      }
      if(!best){
        const team=teams.find(x=>!overlaps(used,x.mask));if(!team)break;
        best={p:{team,x:[1,team.p,1,1],q:team.p},t:[...available][0]};
      }
      used=merge(used,best.p.team.mask);available.delete(best.t);
      original[i]=task(i,best.t,options[i][0],best.p);
      seed.push(original[i]);
      if(!weighted){
        // For 4 open bays sample all 3 other bays; when planning across all 12
        // unknown themes rotate 3 other themes per trip so the 4-param floor
        // regression still sees every theme without wasting 80 pilot battles.
        const others=draws.filter(t=>t!==best.t);
        const limit=Math.min(others.length,3);
        const stride=Math.max(1,Math.floor(others.length/Math.max(1,limit)));
        for(let k=0;k<limit;k++){
          const t=others[(i*2+k*stride)%others.length];
          seed.push(task(i,t,options[i][0],list(t)[(i*3+1)%list(t).length]));
        }
      }
    }
    await play(seed,'seed');
    // Ridge least squares learns from the pilot battles, with prior strength
    // for short samples and singular feature matrices.
    const mat=[80,180,32,12].map((v,i)=>[0,0,0,0,v].map((x,j)=>j===i?1:x));
    for(const j of table.flat()){
      const x=j.p.x;
      for(let k=0;k<4;k++)for(let l=0;l<=4;l++)mat[k][l]+=x[k]*(l===4?j.r.depth:x[l]);
    }
    for(let i=0;i<4;i++){
      const d=mat[i][i];for(let j=i;j<5;j++)mat[i][j]/=d;
      for(let k=0;k<4;k++)if(k!==i){const f=mat[k][i];for(let j=i;j<5;j++)mat[k][j]-=f*mat[i][j]}
    }
    for(const list of byTheme)for(const p of list)p.floor=p.x.reduce((v,x,k)=>v+x*mat[k][4],0);
    const price=new Float64Array(top), jobs=[];
    const rounds=weighted?1:draws.length>6?2:4;
    for(let round=0;round<rounds;round++){
      const demand=new Int32Array(top);
      for(const i of order){
        if(!original[i])continue;
        const opts=options[i],o=opts[round%Math.min(2,opts.length)];
        const focus=weighted?[original[i].t]:draws;
        for(const t of focus){
          let chosen=null,best=-Infinity;
          for(const p of list(t)){
            const reach=p.floor, g=o.supremeFloors.filter(f=>f<=reach).length;
            const v=weighted?p.q+.02*stars(p):reach+50*p.q+35*g-p.team.ids.reduce((sum,k)=>sum+price[k],0);
            if(v>best){best=v;chosen=p}
          }
          for(const k of chosen.team.ids)demand[k]++;
          const complete=table[i].some(j=>j.t===t&&j.r.supreme>=opts[0].supreme&&j.r.legend>=opts[0].legend&&j.a.start>=o.start&&j.team===chosen.team);
          if(complete&&!weighted)continue;
          jobs.push(task(i,t,o,chosen));
        }
        if(weighted||!original[i].r){
          const j=original[i],o=opts[1]||trips[i].find(x=>x.start===1);
          if(o)jobs.push(task(i,j.t,o,j.p));
        }
      }
      for(let k=0;k<top;k++)price[k]=Math.max(0,price[k]+12*(demand[k]-1)/Math.sqrt(round+1));
    }
    const cmp=(x,y)=>{for(let k=0;k<x.length;k++)if(x[k]!==y[k])return y[k]-x[k];return 0};
    const sum=(a,b)=>a.map((x,k)=>x+b[k]);
    const zero=()=>Array(weighted?5:4).fill(0);
    // This exact subproblem concerns currently open, distinct bays only.
    // Random future themes are handled by the joint distribution scheduler.
    function solve(){
      if(n>draws.length)return null;
      for(const list of table)list.sort((a,b)=>cmp(a.score,b.score));
      let best=null,nodes=0;
      const suffix=[...table.map(zero),zero()];
      for(let i=n-1;i>=0;i--)suffix[i]=sum(suffix[i+1],table[i][0]?.score||zero());
      const extend=(v,j)=>({score:sum(v.score,j.score),used:merge(v.used,j.team.mask),bays:v.bays|1<<draws.indexOf(j.t),path:v.path.concat(j)});
      const ok=(v,j)=>!(v.bays&1<<draws.indexOf(j.t))&&!overlaps(v.used,j.team.mask);
      const init={score:zero(),used:empty(),bays:0,path:[]};
      let beam=[init];
      for(const list of table)beam=beam.flatMap(v=>list.filter(j=>ok(v,j)).map(j=>extend(v,j))).sort((a,b)=>cmp(a.score,b.score)).slice(0,24);
      best=beam[0];
      function walk(v){
        if(++nodes>50000)return;
        const i=v.path.length;
        if(best&&cmp(best.score,sum(v.score,suffix[i]))<=0)return;
        if(i===n){best=v;return}
        for(const j of table[i])if(ok(v,j))walk(extend(v,j));
      }
      walk(init);return best;
    }
    let best=solve();
    // Price only actions on an improving, roster-compatible path. A partial
    // preview is never allowed to cap a battle that might go beyond it.
    const waiting=new Map();
    for(const j of jobs){
      const k=key(j.a);
      if(actual.has(k)||waiting.has(k))continue;
      const g=trips[j.i].find(x=>x.start===j.a.start)?.goods;
      j.upper=!input.fullDepth||!g?[Infinity,...zero().slice(1)]:
        weighted?[value(g),g[4],g[3],g[9],0]:[g[4],g[3],g[9],0];
      waiting.set(k,j);
    }
    const priceTotal=Math.max(1,waiting.size);
    let priceDone=0;
    if(input.uncertain||n>draws.length||input.verify||!best){
      // The proof solver can wait for a different field and must retain
      // candidates that are infeasible under the current draw alone.
      await play([...waiting.values()],'price',0,priceTotal);
    }else while(waiting.size){
      const byTrip=table.map(list=>list.slice());
      for(const j of waiting.values())byTrip[j.i].unshift(j);
      const suffix=[...table.map(zero),zero()];
      for(let i=n-1;i>=0;i--){
        byTrip[i].sort((a,b)=>cmp(a.score||a.upper,b.score||b.upper));
        const h=byTrip[i][0];
        suffix[i]=sum(suffix[i+1],h.score||h.upper);
      }
      const needed=new Set(),path=[];
      const visit=(i,used,bays,score)=>{
        if(needed.size>=24||cmp(best.score,sum(score,suffix[i]))<=0)return;
        if(i===n){for(const j of path)if(!j.r)needed.add(j);return}
        for(const j of byTrip[i]){
          if(needed.size>=24)break;
          const bit=1<<draws.indexOf(j.t);
          if(bays&bit||overlaps(used,j.team.mask))continue;
          path.push(j);visit(i+1,merge(used,j.team.mask),bays|bit,sum(score,j.score||j.upper));path.pop();
        }
      };
      visit(0,empty(),0,zero());
      if(!needed.size)break;
      for(const j of needed)waiting.delete(key(j.a));
      priceDone+=await play([...needed],'price',priceDone,priceTotal);best=solve();
    }
    onProgress?.({phase:'price',done:priceTotal,total:priceTotal});
    best=solve();
    if(!best&&n<=draws.length){
      await play(original.filter(Boolean).map(j=>task(j.i,j.t,{start:1},j.p)),'fill');best=solve();
    }
    const path=(best?.path||original.filter(Boolean)).map(j=>j.a);
    const speed=mode==='speed';
    const full=input.uncertain||n>draws.length;
    // A reroll affects only the currently free bays. Never substitute an
    // unobserved theme into the schedule or credit it to today's forecast.
    const fallback=[],targets=[],fill=[],first=new Set([...shown,...input.refreshThemes||[]]);
    for(const j of original.filter(Boolean)){
      const i=j.i, live=i===0&&shown.length?shown:themes;
      const possible=i===0&&shown.length?[...first]:themes;
      const highest=trips[i].reduce((a,b)=>a.start>b.start?a:b);
      if(full||speed)for(const t of live){
        fill.push(task(i,t,{start:j.a.start},j.p));
        if(speed||input.sprinters?.[i]){
          if(speed)fill.push(task(i,t,highest,j.p));
          const uids=input.sprinters?.[i];
          if(uids){
            const alt=task(i,t,speed?highest:options[i][0],j.p);
            alt.a.uids=uids;
            fill.push(alt);
            // A reserve can fail the high starting floor in just one theme.
            // Supply a legal floor-one fallback for every possible draw.
            if(speed&&highest.start!==1)fallback.push(alt);
          }
        }
      }
      // Keep alternatives that clear a deep drop even if another start
      // shows more unreachable geodes. Test sparsely before widening.
      const deep=trips[i].filter(o=>o.supremeFloors?.some(f=>f>=300));
      const floors=[...new Set(deep.flatMap(o=>o.supremeFloors.filter(f=>f>=300)))].sort((a,b)=>b-a);
      const starts=new Set();
      if(i===0&&input.refreshThemes?.length)starts.add(options[i][0]);
      for(const floor of floors){
        const opts=deep.filter(o=>o.supremeFloors.includes(floor)).sort((a,b)=>b.supreme-a.supreme||b.start-a.start);
        starts.add(opts[0]);
        if(floor>=370){
          for(const o of opts)if(o.start===50||o.start===75||o.start===100||o.start===150)starts.add(o);
        }
      }
      for(const t of possible)for(const o of starts){
        const pool=list(t);
        const p=pool[0];
        if(!p)continue;
        const f=Math.max(...o.supremeFloors||[]);
        const test=task(i,t,o,p);
        fill.push(test);
        if(f>=370)targets.push({test,f,o,pool});
      }
    }
    await play(fill,'fill');
    if(fallback.length)await play(fallback.filter(j=>!actual.get(key(j.a)))
      .map(j=>({...j,a:{...j.a,start:1}})),'fill');
    const retry=[];
    for(const {test,f,o,pool} of targets){
      const r=actual.get(key(test.a));
      if(r?.depth>=f||!input.verify&&r?.depth<f-48)continue;
      // Select different trios, not just permutations of the same team.
      const width=input.verify?6:2;
      for(let j=1;j<=width&&j<pool.length;j++)retry.push(task(test.i,test.t,o,pool[j]));
    }
    await play(retry,'fill');
    // When only a few floors are missing, vary the lead and retain
    // alternatives with different attackers on the nearest starts.
    const close=[];
    for(let i=0;i<n;i++){
      const near=table[i].filter(j=>j.r&&j.a.uids[0]===party[j.team.ids[0]].uid)
        .map(j=>({j,f:Math.max(...(trips[i].find(o=>o.start===j.a.start)?.supremeFloors||[]))}))
        .filter(({j,f})=>f>=380&&f>j.r.depth&&f-j.r.depth<=20)
        .sort((a,b)=>(a.f-a.j.r.depth)-(b.f-b.j.r.depth));
      const seen=new Set();
      for(const {j,f} of near){
        if(seen.size>=(input.verify?6:3))break;
        if(seen.has(j.t)||table[i].some(k=>k.t===j.t&&k.r?.supremeFloors?.includes(f)))continue;
        seen.add(j.t);
        const pool=list(j.t);
        for(const p of pool.slice(0,input.verify?22:10)){
          close.push(task(i,j.t,j.a,p));
          if(pool.indexOf(p)>=(input.verify?8:3))continue;
          const [a,b,c]=p.team.ids;
          for(const ids of [[b,a,c],[c,b,a]]){
            close.push(task(i,j.t,j.a,{...p,team:{...p.team,ids}}));
          }
        }
      }
    }
    await play(close,'fill');
    // Spend the last probes where the short list actually approached a
    // high target. A longer tail often contains an underpriced partner.
    const tail=[];
    for(let i=0;i<n;i++){
      const best=new Map();
      for(const j of table[i]){
        const o=trips[i].find(x=>x.start===j.a.start);
        for(const f of o?.supremeFloors||[]){
          if(f<380||j.r.depth<f-9)continue;
          if(!best.has(f)||best.get(f).r.depth<j.r.depth)best.set(f,j);
        }
      }
      for(const [f,j] of best)if(j.r.depth<f){
        const pList=list(j.t);
        for(const p of pList)tail.push(task(i,j.t,j.a,p));
        for(const p of pList.slice(0,input.verify?16:12)){
          const [a,b,c]=p.team.ids;
          for(const ids of [[b,a,c],[c,b,a]])tail.push(task(i,j.t,j.a,{...p,team:{...p.team,ids}}));
        }
      }
    }
    const keepList=Array.isArray(input.keeps)?input.keeps:(input.keep?[input.keep]:[]);
    for(const kp of keepList){
      if(!kp||!Array.isArray(kp.uids)||kp.uids.length!==3||!(kp.i>=0&&kp.i<n))continue;
      for(const t of themes){
        const baseP=list(t)[0];
        if(!baseP)continue;
        const alt=task(kp.i,t,{start:kp.start},baseP);
        alt.a.uids=kp.uids;
        tail.push(alt);
      }
    }
    await play(tail,'fill');
    // If a locked team failed to reach its chosen start on some non-target theme,
    // also replay it from floor 1 on those themes so full-day & proof models stay valid.
    if(keepList.length){
      const keepFallback=[];
      for(const kp of keepList){
        if(!kp||!(kp.start>1)||!Array.isArray(kp.uids)||kp.uids.length!==3||!(kp.i>=0&&kp.i<n))continue;
        for(const t of themes){
          const k=key({uids:kp.uids,themeKey:t,start:kp.start,seed:base+kp.i,sky});
          if(actual.get(k))continue;
          const baseP=list(t)[0];
          if(!baseP)continue;
          const alt=task(kp.i,t,{start:1},baseP);
          alt.a.uids=kp.uids;
          keepFallback.push(alt);
        }
      }
      if(keepFallback.length)await play(keepFallback,'fill');
    }
    // Probe the intermediate starts separately. A deeper launch can miss an
    // earlier drop and the strongest three may be needed on the next run.
    const protectedIds=new Set(keepList.flatMap(k=>k.uids));
    const fixed=new Set(keepList.map(k=>k.i));
    const pilot=[],targetsByTrip=[];
    for(let i=0;i<n;i++){
      if(fixed.has(i))continue;
      const starts=trips[i].filter(o=>o.supremeFloors?.some(f=>f>=370));
      const focus=starts.filter(o=>o.start===75||o.start===100||o.start===50);
      if(!starts.length){
        // Keep diverse choices for the opening bay, without spending a core
        // attacker just to increase depth on a trip with no Supreme.
        if(i===0)for(const t of shown){
          const opts=[options[i][0],trips[i].at(-1)];
          for(const p of list(t).slice(0,6))for(const o of opts)pilot.push(task(i,t,o,p));
        }
        continue;
      }
      for(const t of themes){
        const group=list(t).filter(p=>!p.team.ids.some(k=>protectedIds.has(party[k].uid)));
        if(!group.length)continue;
        const local=group.filter(p=>p.team.ids.every(k=>!party[k].lent));
        const pool=[...new Set([...group.slice(0,8),...local,...group])];
        const probes=focus.length?focus:[starts[0]];
        for(const o of probes){
          for(const p of new Set([...pool.slice(0,4),...local.slice(0,4)]))pilot.push(task(i,t,o,p));
          targetsByTrip.push({i,t,o,pool,goal:Math.max(...o.supremeFloors)});
        }
      }
    }
    const probeStart=rows.length,discarded=[];
    await play(pilot,'fill');
    const expand=[];
    for(const x of targetsByTrip){
      let peak=0;
      for(const p of x.pool.slice(0,14)){
        const r=actual.get(key(task(x.i,x.t,x.o,p).a));
        if(r)peak=Math.max(peak,r.depth);
      }
      const gap=x.goal-peak;
      if(gap>(input.verify?28:17))continue;
      x.near=gap<=10;
      // Fast mode widens promising starts in two passes. Keep the full
      // verification budget and every alternative that was actually simulated.
      const depth=input.verify?(gap<=10?60:28):(x.near?12:7);
      for(const p of x.pool.slice(0,depth))expand.push(task(x.i,x.t,x.o,p));
    }
    await play(expand,'fill');
    if(!input.verify){
      const more=[];
      for(const x of targetsByTrip){
        const sample=x.pool.slice(0,12).map(p=>actual.get(key(task(x.i,x.t,x.o,p).a))).filter(Boolean);
        const gap=x.goal-Math.max(0,...sample.map(r=>r.depth));
        if(!x.near&&gap>5)continue;
        const hits=sample.filter(r=>r.supremeFloors?.includes(x.goal)).length;
        // Leave room for a rare single-team hit. On near misses search
        // deeper, then stop widening starts that already have several hits.
        const extent=hits>=4?16:hits>=2?24:gap<=3?44:32;
        for(const p of x.pool.slice(0,extent))more.push(task(x.i,x.t,x.o,p));
      }
      await play(more,'fill');
    }
    // Avoid passing hundreds of losing probes into the exact solver.
    for(let k=rows.length-1;k>=probeStart;k--){
      const {a,r}=rows[k];
      if(!r.loot[4]&&!(a.seed===base&&shown.includes(a.themeKey)))discarded.push(...rows.splice(k,1));
    }
    // Complete a few mutually disjoint alternatives for the probability
    // solver. The comparison view keeps even single-theme hits.
    const coverage=[];
    for(let i=0;i<n;i++){
      if(fixed.has(i))continue;
      const hits=table[i].filter(j=>j.r?.supremeFloors?.some(f=>f>=370)&&!j.a.uids.some(u=>protectedIds.has(u))&&j.a.uids.every((u,k)=>u===party[j.team.ids[k]].uid))
        .sort((x,y)=>y.r.loot[4]-x.r.loot[4]||y.r.loot[3]-x.r.loot[3]||x.r.duration-y.r.duration);
      const seen=new Set();
      for(const j of hits){
        if(seen.has(j.t))continue;
        seen.add(j.t);
        for(const t of themes)coverage.push(task(i,t,j.a,j.p));
        if(seen.size>=3)break;
      }
    }
    await play(coverage,'fill');
    // A genuinely successful deep trio needs a complete distribution
    // before it can compete on an unknown draw. Only expand actual hits.
    const cover=[];
    if(full)for(let i=1;i<n;i++){
      const hit=table[i].filter(j=>j.r?.supremeFloors?.some(f=>f>=370))
        .sort((a,b)=>b.r.loot[4]-a.r.loot[4]||b.r.depth-a.r.depth)[0];
      if(hit)for(const t of themes)cover.push(task(i,t,{start:hit.a.start},hit.p));
    }
    await play(cover,'fill');
    onProgress?.({phase:'solve',done:1,total:1});
    return {rows,discarded,path,grades:[...grades],tested:actual.size,teams:teams.length};
  }


  function dispatchPlanner(frontier){
    self.onmessage=async({data,ports})=>{
      const {input}=data;
      let hits=0,played=0,lastEmit=0,lastPhase='';
      const emit=p=>{
        const now=performance.now();
        if(p.phase===lastPhase&&p.done<p.total&&now-lastEmit<90)return;
        lastEmit=now;lastPhase=p.phase;
        self.postMessage({progress:{front:true,...p,played,hits}});
      };
      const run=async(jobs,onBatch)=>{
        const results=[],work=[];
        let done=0;
        jobs.forEach((a,i)=>{
          const k=JSON.stringify([a.uids,a.themeKey,a.start,a.seed,a.sky]);
          if(input.cache.has(k)){results[i]=input.cache.get(k);hits++;done++}else work.push(i);
        });
        if(done)onBatch?.(done);
        // Keep slices small so workers stay balanced and progress stays smooth.
        let cursor=0;
        async function drain(port){
          while(cursor<work.length){
            const size=Math.min(12,Math.max(1,Math.ceil((work.length-cursor)/(ports.length*3))));
            const ids=work.slice(cursor,cursor+=size);
            const r=await new Promise((resolve,reject)=>{
              port.onmessage=({data:d})=>d.error?reject(Error(d.error)):resolve(d.out);
              port.postMessage(ids.map(i=>jobs[i]));
            });
            ids.forEach((i,k)=>{results[i]=r[k]});played+=ids.length;done+=ids.length;
            onBatch?.(done);
          }
        }
        await Promise.all(ports.map(drain));
        return results;
      };
      try{const plan=await frontier(input,run,emit);self.postMessage({plan,played,hits})}
      catch(e){self.postMessage({error:String(e)})}
      finally{ports.forEach(p=>p.close())}
    };
  }
  let cancelFront;
  async function pipeline(input, onProgress){
    clearIdleTimer();
    if(!usePool||!workers.length){
      let hits=0,played=0,lastEmit=0,lastPhase='';
      const emit=p=>{
        const now=perfNow();
        if(p.phase===lastPhase&&p.done<p.total&&now-lastEmit<90)return;
        lastEmit=now;lastPhase=p.phase;
        onProgress?.({front:true,...p,played,hits});
      };
      const plan=await frontier(input,async(jobs,onBatch)=>{
        const out=[];let done=0;
        for(const a of jobs){
          const k=JSON.stringify([a.uids,a.themeKey,a.start,a.seed,a.sky]);
          if(input.cache?.has(k)){out.push(input.cache.get(k));hits++;}
          else{await breathe();out.push(await localRuntime.runSim(a.uids,a.themeKey,a.start,a.seed,true,a.sky));played++;}
          onBatch?.(++done);
        }
        return out;
      },emit);
      return {plan,played,hits};
    }
    const url=URL.createObjectURL(new Blob(['('+dispatchPlanner+')('+frontier+')'],{type:'application/javascript'}));
    let solver;
    try{
      solver=new Worker(url);
      const ports=workers.map(slot=>{
        const channel=new MessageChannel();
        slot.worker.postMessage({type:'connect'},[channel.port2]);return channel.port1;
      });
      return await new Promise((resolve,reject)=>{
        cancelFront=()=>reject(Error('cancelled'));
        solver.onmessage=({data})=>{
          if(data.progress){onProgress?.(data.progress);return}
          if(data.error)reject(Error(data.error));
          else resolve(data);
        };
        solver.onerror=cancelFront;solver.postMessage({input},ports);
      });
    }finally{cancelFront=null;solver?.terminate();URL.revokeObjectURL(url);scheduleIdleReclaim()}
  }
  function workerEntry(rtFactorySource, factorySource) {
    'use strict';
    const rtFactory = (0, eval)('(' + rtFactorySource + ')');
    const runtime = (0, eval)('(' + factorySource + ')')(rtFactory);
    self.addEventListener('unhandledrejection', (e) => { try { e.preventDefault(); } catch {} });
    self.onmessage = async (event) => {
      const msg = event.data || {};
      const { id, type } = msg;
      try {
        if(type==='connect'){
          const port=event.ports[0];
          port.onmessage=async({data:jobs})=>{
            try{
              const out=[];
              for(const a of jobs)out.push(await runtime.runSim(a.uids,a.themeKey,a.start,a.seed,true,a.sky));
              port.postMessage({out});
            }catch(e){port.postMessage({error:String(e)})}
          };
          return;
        }
        if(type==='check'||type==='level'){
          const level=type==='check'?await runtime.check(msg.tests,(done,total)=>self.postMessage({id,progress:{done,total}})):runtime.setLevel(msg.level);
          self.postMessage({id,ok:true,data:{level}});return;
        }
        if (type === 'boot') {
          const data = runtime.boot(msg.src, msg.bundle);
          self.postMessage({ id, ok: true, data });
        } else if (type === 'sync') {
          const data = runtime.loadSave(msg.saveJson);
          self.postMessage({ id, ok: true, data });
        } else if (type === 'sim') {
          const res = await runtime.runSim(msg.uids, msg.themeKey, msg.start, msg.seed, !!msg.withLoot,msg.sky);
          const data = typeof res === 'object' && res !== null ? res : { floors: res };
          self.postMessage({ id, ok: true, data });
        } else {
          self.postMessage({ id, ok: false, error: 'unknown type' });
        }
      } catch (e) {
        self.postMessage({ id, ok: false, error: String(e?.message || e) });
      }
    };
  }

  // ---- Multi-core Web Worker pool with idle reclamation and single-thread fallback ----
  const localRuntime = createEngineRuntime(sharedRuntimeFactory);
  let workers = [];
  let workerBlobUrl = '';
  let poolBundle = '';
  let usePool = false;
  let workerSeq = 0;
  let activePort = null;
  let idleTimer = null;
  const taskQueue = [];
  let localQueue = Promise.resolve();

  const maxPoolWorkers = 16;
  const POOL_IDLE_MS = 300000;
  function targetWorkerCount() {
    const nav=globalThis.navigator,cores=Math.floor(Number(nav?.hardwareConcurrency)||1);
    const portable=nav?.maxTouchPoints>0||/Android|Mobile/i.test(nav?.userAgent||'');
    const memory=Number(nav?.deviceMemory);
    const limit=memory&&memory<=2?2:portable||memory&&memory<=4?4:maxPoolWorkers;
    return Math.max(1,Math.min(limit,cores-2));
  }

  function clearIdleTimer() {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function scheduleIdleReclaim() {
    clearIdleTimer();
    if (!usePool || !workers.length || taskQueue.length) return;
    if (workers.some((slot) => slot.busy || slot.pending.size > 0)) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!usePool || taskQueue.length || workers.some((slot) => slot.busy || slot.pending.size > 0)) return;
      destroyPool();
      poolBundle = '';
      try { activePort?.postMessage({ type: 'idle-reset' }); } catch {}
    }, POOL_IDLE_MS);
  }

  function callWorker(slot, payload, timeoutMs, onProgress) {
    clearIdleTimer();
    return new Promise((resolve, reject) => {
      const id = ++workerSeq;
      const timer = setTimeout(() => {
        slot.pending.delete(id);
        reject(new Error('worker timeout'));
      }, timeoutMs);
      slot.pending.set(id, {
        progress: onProgress,
        resolve: (data) => { clearTimeout(timer); resolve(data); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      });
      try {
        slot.worker.postMessage({ ...payload, id });
      } catch (e) {
        clearTimeout(timer);
        slot.pending.delete(id);
        reject(e);
      }
    });
  }

  function destroyPool() {
    clearIdleTimer();
    for (const slot of workers) {
      try { slot.worker.terminate(); } catch {}
      for (const cb of slot.pending.values()) cb.reject(new Error('pool reset'));
      slot.pending.clear();
    }
    workers = [];
    usePool = false;
    if (workerBlobUrl) {
      try { URL.revokeObjectURL(workerBlobUrl); } catch {}
      workerBlobUrl = '';
    }
  }

  function spawnPool() {
    if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function' || !sharedRuntimeFactory) {
      return false;
    }
    destroyPool();
    const rtSrc = sharedRuntimeFactory.toString();
    const factorySrc = createEngineRuntime.toString();
    const code = '(' + workerEntry.toString() + ')(' + JSON.stringify(rtSrc) + ',' + JSON.stringify(factorySrc) + ');';
    const blob = new Blob([code], { type: 'application/javascript' });
    workerBlobUrl = URL.createObjectURL(blob);
    const count = targetWorkerCount();
    try {
      for (let i = 0; i < count; i++) {
        const worker = new Worker(workerBlobUrl);
        const slot = { worker, busy: false, pending: new Map() };
        worker.onmessage = (event) => {
          const msg = event.data || {};
          const cb = slot.pending.get(msg.id);
          if (!cb) return;
          if (msg.progress) { cb.progress?.(msg.progress); return; }
          slot.pending.delete(msg.id);
          if (msg.ok) cb.resolve(msg.data);
          else cb.reject(new Error(msg.error || 'worker error'));
        };
        worker.onerror = (err) => {
          cancelFront?.();
          const error = new Error(err?.message || 'worker crash');
          for (const cb of slot.pending.values()) cb.reject(error);
          slot.pending.clear();
        };
        workers.push(slot);
      }
      return workers.length > 0;
    } catch {
      destroyPool();
      return false;
    }
  }

  function pumpQueue() {
    if (!usePool) return;
    if (!taskQueue.length) {
      scheduleIdleReclaim();
      return;
    }
    clearIdleTimer();
    for (const slot of workers) {
      if (slot.busy || !taskQueue.length) continue;
      const task = taskQueue.shift();
      slot.busy = true;
      callWorker(slot, task.payload, 20000)
        .then(task.resolve, task.reject)
        .finally(() => {
          slot.busy = false;
          pumpQueue();
        });
    }
  }

  function dispatchSim(payload) {
    clearIdleTimer();
    return new Promise((resolve, reject) => {
      taskQueue.push({ payload, resolve, reject });
      pumpQueue();
    });
  }

  const perfNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
  let sliceAt = perfNow();
  const breatheQ = [];
  const breatheCh = typeof MessageChannel === 'function' ? new MessageChannel() : null;
  if (breatheCh) {
    breatheCh.port1.onmessage = () => {
      sliceAt = perfNow();
      const fns = breatheQ.splice(0, breatheQ.length);
      for (const fn of fns) fn();
    };
  }
  const breathe = () => {
    const elapsed = perfNow() - sliceAt;
    if (elapsed < 12) return Promise.resolve();
    if (!breatheCh) return new Promise((resolve) => setTimeout(() => { sliceAt = perfNow(); resolve(); }, 0));
    return new Promise((resolve) => {
      breatheQ.push(resolve);
      if (breatheQ.length === 1) breatheCh.port2.postMessage(null);
    });
  };

  let runningProof;
  // A worker can process controls only between slices. Pausing retains
  // the branch stack, bounds, seen states and best route in this worker.
  function proofWorker(search){
    // Keep the generator and its exact incumbent inside this worker. Neither
    // the idle threshold nor reporting depends on the panel being visible.
    const idleLimit=5*60*1000;
    let it,report,pump,pausedAt=null,waited=0,autoPause=true;
    let lastGain=null,resumed=0,sampleAt=0,sampleStates=0,speed=0;
    const active=()=> (pausedAt??performance.now())-waited;
    function stats(states){
      const now=active(),elapsed=now-sampleAt;
      if(elapsed>=1000){
        speed=Math.round((states-sampleStates)*1000/elapsed);
        sampleAt=now;sampleStates=states;
      }
      return {speed,idleMs:lastGain===null?null:Math.max(0,now-lastGain)};
    }
    function pause(automatic){
      if(pausedAt!==null||!report)return;
      clearTimeout(pump);pausedAt=performance.now();
      const result=report();
      result.ms=Math.max(0,result.ms-waited);
      result.manual=true;
      postMessage({p:{...stats(result.states),paused:true,automatic,result}});
    }
    function step(){
      if(pausedAt!==null)return;
      try{
        const next=it.next();
        if(next.done){
          next.value.ms=Math.max(0,next.value.ms-waited);
          postMessage({result:next.value});return;
        }
        if(autoPause&&lastGain!==null&&active()-Math.max(lastGain,resumed)>=idleLimit){
          pause(true);return;
        }
        pump=setTimeout(step,0);
      }catch{postMessage({failed:true})}
    }
    self.onmessage=({data})=>{
      if(data==='pause'){
        try{pause(false)}catch{postMessage({failed:true})}
      }else if(data==='resume'||data?.resume){
        if(pausedAt!==null){
          if(typeof data.autoPause==='boolean')autoPause=data.autoPause;
          waited+=performance.now()-pausedAt;pausedAt=null;
          resumed=active();step();
        }
      }else{
        autoPause=data.autoPause!==false;
        sampleAt=active();
        it=search(data,{
          progress:p=>postMessage({p:{...p,...stats(p.states)}}),
          onGain:()=>{lastGain=active()},
          onPauseReport:fn=>{report=fn}
        });
        step();
      }
    };
  }
  function solveInline(problem, reply, progress) {
    runningProof?.();
    const search = globalThis.createMineSolver().search;
    const idleLimit = 5 * 60 * 1000;
    let it, report, pump = null, pausedAt = null, waited = 0, autoPause = problem.autoPause !== false;
    let lastGain = null, resumed = 0, sampleAt = 0, sampleStates = 0, speed = 0, done = false;
    const active = () => (pausedAt ?? perfNow()) - waited;
    function stats(states) {
      const now = active(), elapsed = now - sampleAt;
      if (elapsed >= 1000) {
        speed = Math.round((states - sampleStates) * 1000 / elapsed);
        sampleAt = now; sampleStates = states;
      }
      return { speed, idleMs: lastGain === null ? null : Math.max(0, now - lastGain) };
    }
    const finish = (result, aborted = false) => {
      if (done || runningProof !== cancel) return;
      done = true;
      runningProof = null;
      clearTimeout(pump); clearTimeout(timer);
      reply(!!result || aborted, result, result || aborted ? '' : 'solver unavailable');
      scheduleIdleReclaim();
    };
    function pause(automatic) {
      if (done || pausedAt !== null || !report) return;
      clearTimeout(pump); pausedAt = perfNow();
      const result = report();
      result.ms = Math.max(0, result.ms - waited);
      result.manual = true;
      progress({ ...stats(result.states), paused: true, automatic, result });
    }
    function step() {
      if (done || pausedAt !== null) return;
      try {
        const next = it.next();
        if (next.done) {
          next.value.ms = Math.max(0, next.value.ms - waited);
          finish(next.value);
          return;
        }
        if (autoPause && lastGain !== null && active() - Math.max(lastGain, resumed) >= idleLimit) {
          pause(true);
          return;
        }
        pump = setTimeout(step, 0);
      } catch {
        finish(null);
      }
    }
    const cancel = () => finish(null, true);
    cancel.control = (command) => {
      if (done) return;
      if (command === 'pause') {
        try { pause(false); } catch { finish(null); }
      } else if (command === 'resume' || command?.resume) {
        if (pausedAt !== null) {
          if (typeof command.autoPause === 'boolean') autoPause = command.autoPause;
          waited += perfNow() - pausedAt; pausedAt = null;
          resumed = active(); step();
        }
      }
    };
    const timer = problem.unlimited ? null : setTimeout(cancel, 8000);
    runningProof = cancel;
    sampleAt = active();
    try {
      it = search(problem, {
        progress: (p) => { if (!done) progress({ ...p, ...stats(p.states) }); },
        onGain: () => { lastGain = active(); },
        onPauseReport: (fn) => { report = fn; },
      });
      pump = setTimeout(step, 0);
    } catch {
      finish(null);
    }
  }
  function solveInWorker(problem, reply, progress) {
    if (typeof globalThis.PCPGameRuntime?.compiled === 'function' || typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function') {
      solveInline(problem, reply, progress);
      return;
    }
    runningProof?.();
    const source='('+proofWorker.toString()+')(('+globalThis.createMineSolver.toString()+')().search)';
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    let worker;
    try { worker = new Worker(url); }
    catch {
      URL.revokeObjectURL(url);
      solveInline(problem, reply, progress);
      return;
    } finally { URL.revokeObjectURL(url); }
    const finish = (result,aborted=false) => {
      if (runningProof !== cancel) return;
      runningProof = null; worker.terminate(); clearTimeout(timer);
      reply(!!result||aborted, result, result||aborted ? '' : 'solver unavailable');
      scheduleIdleReclaim();
    };
    const cancel = () => finish(null,true);
    cancel.control=command=>worker.postMessage(command);
    const timer = problem.unlimited?null:setTimeout(cancel,8000);
    runningProof = cancel; worker.onerror = ()=>finish(null);
    worker.onmessage = ({data})=>{
      if(data.p)progress(data.p);
      else finish(data.result);
    };
    worker.postMessage(problem);
  }

  async function handleMessage(port, msg) {
    const { id, type } = msg || {};
    const reply = (ok, data, error) => port.postMessage({ id, ok, data, error });
    if(type==='pause-proof'||type==='resume-proof'){runningProof?.control(type==='pause-proof'?'pause':{resume:true,autoPause:msg.autoPause});return}
    if(type==='front'){
      try{reply(true,await pipeline(msg.input,p=>port.postMessage({id,proofProgress:p})))}catch(e){reply(false,null,String(e))}return;
    }
    if (type === 'cancel-proof') { cancelFront?.();runningProof?.(); return; }
    if (type === 'proof') {
      clearIdleTimer();
      try { solveInWorker(msg.problem, reply, (p) => port.postMessage({ id, proofProgress: p })); }
      catch { reply(false, null, 'worker unavailable'); }
      return;
    }
    if (type === 'boot') {
      clearIdleTimer();
      try {
        const wantCount = targetWorkerCount();
        if (usePool && workers.length === wantCount && msg.bundle && msg.bundle === poolBundle) {
          scheduleIdleReclaim();
          reply(true, { bundle: poolBundle, workers: workers.length });
          return;
        }
        if (spawnPool()) {
          try {
            await Promise.all(workers.map((slot) => callWorker(slot, { type: 'boot', src: msg.src, bundle: msg.bundle }, 60000)));
            poolBundle = msg.bundle || '';
            usePool = true;
            scheduleIdleReclaim();
            reply(true, { bundle: poolBundle, workers: workers.length });
            return;
          } catch {
            destroyPool();
          }
        }
        const res = localRuntime.boot(msg.src, msg.bundle);
        poolBundle = res.bundle;
        usePool = false;
        reply(true, { bundle: res.bundle, workers: 1 });
      } catch (e) {
        reply(false, null, String(e?.message || e));
      }
      return;
    }
    if (type === 'sync') {
      clearIdleTimer();
      const sendSync=(done,total,stage)=>port.postMessage({id,proofProgress:{sync:true,done,total,stage}});
      if (usePool && workers.length) {
        try {
          sendSync(0,10,'同步模拟环境');
          await Promise.all(workers.map((slot) => callWorker(slot, { type: 'sync', saveJson: msg.saveJson }, 15000)));
          sendSync(2,10,'对照原生战斗，校验逐层记录');
          scheduleIdleReclaim();
          const {level}=await callWorker(workers[0],{type:'check',tests:msg.tests||[]},45000,({done,total})=>{
            sendSync(2+7*(done/Math.max(1,total)),10,'对照原生战斗，校验逐层记录');
          });
          await Promise.all(workers.map(slot=>callWorker(slot,{type:'level',level},10000)));
          sendSync(10,10,'对照原生战斗，校验逐层记录');
          reply(true, { ok: true, level, workers: workers.length });
        } catch (e) {
          reply(false, null, String(e?.message || e));
        }
        return;
      }
      localQueue = localQueue.then(async () => {
        try {
          sendSync(1,10,'同步模拟环境');
          const res = localRuntime.loadSave(msg.saveJson);
          sendSync(2,10,'对照原生战斗，校验逐层记录');
          const level=await localRuntime.check(msg.tests||[],(done,total)=>{
            sendSync(2+8*(done/Math.max(1,total)),10,'对照原生战斗，校验逐层记录');
          });
          reply(true, { ...res, level, workers: 1 });
        } catch (e) {
          reply(false, null, String(e?.message || e));
        }
      });
      return;
    }
    if (type === 'sim') {
      if (usePool && workers.length) {
        dispatchSim({ type: 'sim', uids: msg.uids, themeKey: msg.themeKey, start: msg.start, seed: msg.seed, withLoot: !!msg.withLoot,sky:msg.sky })
          .then((data) => reply(true, data))
          .catch((e) => reply(false, null, String(e?.message || e)));
        return;
      }
      localQueue = localQueue.then(async () => {
        try {
          await breathe();
          const res = await localRuntime.runSim(msg.uids, msg.themeKey, msg.start, msg.seed, !!msg.withLoot,msg.sky);
          reply(true, typeof res === 'object' && res !== null ? res : { floors: res });
        } catch (e) {
          reply(false, null, String(e?.message || e));
        }
      });
    }
  }

  if (typeof globalThis.PCPUgHost === 'object' && globalThis.PCPUgHost) {
    globalThis.PCPUgHost.connect = (port) => {
      activePort = port;
      port.onmessage = (e) => { void handleMessage(port, e.data); };
      port.postMessage({ type: 'ready' });
    };
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('unhandledrejection', (e) => { try { e.preventDefault(); } catch {} });
    window.addEventListener('message', (event) => {
      if (event.source === parent && /^https:\/\/pokecatch-online\.(app|netlify\.app|pages\.dev)$/.test(event.origin) && event.data?.type === 'spider-ug-sandbox:connect' && event.ports?.[0]) {
        const port = event.ports[0];
        activePort = port;
        port.onmessage = (e) => { void handleMessage(port, e.data); };
        port.postMessage({ type: 'ready' });
      }
    });
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = { frontier,createEngineRuntime,localRuntime, bootGame: localRuntime.bootGame, loadSave: localRuntime.loadSave, runSim: localRuntime.runSim };
  }
})();

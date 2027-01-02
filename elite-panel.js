/* Elite simulator UI. All game data comes from a read-only save snapshot. */
(function (root) {
  'use strict';
  const modes = {
    legend_elite:'传说精英', league_elite:'精英联盟', world_boss:'世界首领',
    mega_raid:'传说团体战', candy:'糖果工厂', bloc:'宝可方块首领', tower:'对战塔'
  };
  const html = `
    <div class="el-scroll">
      <div class="el-reference">游戏战斗引擎 · 每次模拟前核对版本</div>
      <fieldset id="pcp-el-config" disabled>
        <div class="el-row el-top">
          <select id="pcp-el-mode" aria-label="模拟模式"></select>
          <select id="pcp-el-runs" aria-label="复测场数"><option value="100">100 场</option><option value="300" selected>300 场</option><option value="1000">1000 场</option></select>
          <span id="pcp-el-fixed"></span>
        </div>
        <div id="pcp-el-fields" class="el-row"></div>
        <div id="pcp-el-tier" class="el-row" aria-label="精英难度"></div>
        <div id="pcp-el-style" class="mint-grid" aria-label="配队偏好" hidden>
          <button type="button" data-speed="0" aria-pressed="true">稳定</button>
          <button type="button" data-speed="1" aria-pressed="false">速杀</button>
        </div>
        <div id="pcp-el-hint" class="el-note"></div>
        <div class="el-row el-filters">
          <label><input id="pcp-el-mining" type="checkbox">纳入挖矿中</label>
        </div>
        <details id="pcp-el-details">
          <summary id="pcp-el-count">仓库与排除名单</summary>
          <div class="el-row">
            <input type="search" id="pcp-el-search" placeholder="搜索名称或图鉴编号" aria-label="搜索仓库">
            <button type="button" id="pcp-el-clear">清空排除</button>
          </div>
          <div class="el-note">只按仓库当前形态配队。勾选后排除对应个体。</div>
          <div id="pcp-el-choices" class="mc-grid"></div>
          <button type="button" id="pcp-el-more">显示更多</button>
        </details>
      </fieldset>
      <div class="el-row el-actions">
        <button type="button" id="pcp-el-run" disabled>模拟</button>
        <button type="button" id="pcp-el-stop" hidden>停止</button>
        <button type="button" id="pcp-el-refresh">刷新仓库</button>
        <button type="button" id="pcp-el-reload">重载本地引擎</button>
      </div>
      <div id="pcp-el-status" role="status" aria-live="polite"></div>
      <div id="pcp-el-result"></div>
      <div class="el-note el-source">游戏引擎实测 · 原界面参考 Shiao Quranni0225<br>本机配队与复测，仓库和候选名单不上传。</div>
    </div>`;

  function mount({readSave, bootEngine, call, esc, iconImg, regions}) {
    const boxApi = root.PCPEliteBox;
    const $ = name => document.getElementById('pcp-el-' + name);
    const mode = () => $('mode').value;
    const value = name => $(name)?.value || '';
    const climb = () => mode() === 'tower' && value('sub') === 'climb';

    let catalog, box, busy = false, assembling = false, pointer = 19000, generation = 0, owner = '', tier = 0;
    let speedFarm=false,dailyTicket=0;
    let excluded = new Set(), limit = 60, copyText = '';
    const ownerOf = save => save ? JSON.stringify([save.trainer?.id, save.trainer?.since]) : '';
    function status(message, bad = false) {
      $('status').textContent = message;
      $('status').classList.toggle('el-error', bad);
    }
    function forgetResult() {
      $('result').replaceChildren();
      copyText = '';
    }
    function prefs(next) {
      if (owner === next) return;
      owner = next;
      let saved;
      try { saved = JSON.parse(localStorage.getItem('pcp-elite-v1-' + owner)); } catch {}
      excluded = new Set(Array.isArray(saved?.keys) ? saved.keys : []);
      $('mining').checked = !!saved?.mining;
      $('search').value = '';
      $('details').open = false;
      limit = 60;
    }
    function savePrefs() {
      if (!owner) return;
      try {
        localStorage.setItem('pcp-elite-v1-' + owner, JSON.stringify({
          keys:[...excluded], mining:$('mining').checked
        }));
      } catch { status('设置仅在本页生效，浏览器未保存排除名单。', true); }
    }
    function settings() {
      return {includeMining:$('mining').checked, excluded};
    }
    function options(items, selected) {
      return items.map(([id, name]) => '<option value="' + esc(id) + '"' +
        (String(id) === String(selected) ? ' selected' : '') + '>' + esc(name) + '</option>').join('');
    }
    function select(id, title, items, selected) {
      return '<select id="pcp-el-' + id + '" aria-label="' + title + '" title="' + title + '">' + options(items, selected) + '</select>';
    }
    function numberField(id, title, min, start) {
      return '<label>' + title + ' <input id="pcp-el-' + id + '" type="number" min="' + min + '" max="250" step="1" value="' + start + '"></label>';
    }
    const fights = () => (mode() === 'legend_elite' ? catalog.legendBosses : catalog.megaZoneBosses) || [];
    function filterBosses(previous) {
      const list = fights().filter(b => !value('region') || b.region === value('region'));
      $('boss').innerHTML = options(list.map(b => [b.key, b.name || b.key]), previous);
      tiers();
    }
    function tiers() {
      const chosen = fights().find(b => b.key === value('boss'));
      if(chosen?.drive && mode()==='legend_elite'){
        if(tier!==0||!chosen.chroma)tier=chosen.chroma?6:0;
        const buttons=chosen.chroma?[[0,'普通捕捉'],[6,'异色捕捉 ★']]:[[0,'普通捕捉']];
        $('tier').innerHTML=buttons.map(([n,label])=>'<button type="button" data-tier="'+n+'" aria-pressed="'+(tier===n)+'">'+label+'</button>').join('');
        return;
      }
      const maximum = mode() === 'world_boss' ? 6 : mode() === 'league_elite' ? 5 : chosen?.chroma ? 6 : 5;
      tier=Math.min(tier,maximum);
      $('tier').innerHTML = Array.from({length:maximum+1}, (_, index) => {
        const n = index;
        return '<button type="button" data-tier="' + n + '" aria-pressed="' + (tier === n) + '">' +
          (n === 6 ? '异色 ★' : ['普通','I','II','III','IV','V'][index]) + '</button>';
      }).join('');
      syncWorldPlates();
    }
    function syncWorldPlates() {
      if (mode() !== 'world_boss') return;
      const off = !tier;
      for (let i = 0; i < 3; i++) {
        const sel = $('plate' + i);
        if (!sel) continue;
        sel.disabled = off;
        sel.classList.toggle('el-plate-off', off);
      }
    }
    function fields(keep = false) {
      $('style').hidden=!['league_elite','legend_elite','world_boss','mega_raid'].includes(mode());
      const prev = key => keep ? value(key) : '';
      const list = catalog || {};
      const types = Object.entries(list.typeNames || {});
      let inputs = '', help = '', fixed = 0;
      const oldBoss = prev('boss');
      $('tier').replaceChildren();
      if (!keep) tier = 0;
      switch (mode()) {
        case 'legend_elite':
        case 'mega_raid': {
          const keys = [...new Set(fights().map(b => b.region).filter(Boolean))];
          inputs = select('region','地区',[['','全部地区'], ...keys.map(k => [k,regions[k] || k])],prev('region')) +
            select('boss','首领',[]);
          if (!fights().length) help = '本地引擎暂未提供这个模式的首领。';
          break;
        }
        case 'league_elite': {
          const areas = list.leagueRegions || [];
          inputs = select('region','联盟地区',areas.map(a => [a.key,a.name + ' · ' + a.rooms + ' 关']),prev('region') || 'sinnoh');
          help = areas.length ? '按所选地区连续挑战联盟关卡。' : '本地引擎暂无联盟关卡。';
          break;
        }
        case 'world_boss':
          if(list.hasArceusBattle){
            const wb=box?.world, cycle=wb?.types||[];
            const options=[['','未指定'],...types];
            inputs=[0,1,2].map(i=>select('plate'+i,'阿尔宙斯属性 '+(i+1),options,
              keep&&$('plate'+i)?prev('plate'+i):cycle[i]||(!i?wb?.type:'')||'')).join('');
            help='阿尔宙斯 · 普通捕捉用一般形态。精英和异色按所选属性模拟，可选 1 或 3 项。'+
              (cycle.length?'本期三属性已读取，战斗中随机切换。':wb?.type?'本期属性已读取。':'未读到本期属性，请按游戏核对。');
          }else help='本地引擎暂无阿尔宙斯正式战。';
          break;
        case 'candy':
          inputs = select('type','糖果属性',[['','选择属性'], ...types],prev('type') || box?.candyType);
          fixed = 100;
          help = 'F1–120 · ' + (box?.candyType && list.typeNames?.[box.candyType] ? '已读取今日属性，可调整。' : '请按游戏活动页选择今日属性。');
          break;
        case 'bloc':
          inputs = select('bloc','方块首领',[['','选择首领'],...Object.entries(list.blocNames || {})],prev('bloc') || box?.blocBossId) +
            select('taste','首领口味',[['','选择口味'],...Object.entries(list.tasteNames || {})],prev('taste') || box?.blocTaste);
          fixed = 100;
          help = '10 人队伍 · ' + (box?.blocBossId && box?.blocTaste ? '已读取今日首领和口味，可核对并调整目标。' : '请按游戏活动页选择今日首领和口味。');
          if (!Object.keys(list.blocNames || {}).length || !Object.keys(list.tasteNames || {}).length) help = '本地引擎暂无首领或口味数据。';
          break;
        case 'tower': {
          const sub = prev('sub') || 'single';
          inputs = select('sub','对战塔模式',[['single','单层挑战'],['climb','全盒冲层']],sub);
          if (sub === 'climb') {
            fixed = 80;
            inputs += numberField('max','最高层',10,prev('max') || 200);
            help = '10–250 层 · 候选全员接力，仅按当前形态入塔。';
          } else {
            inputs += numberField('floor','层数',1,prev('floor') || 80) +
              select('theme1','第一属性',types,prev('theme1') || 'dragon') +
              select('theme2','第二属性',types,prev('theme2') || 'ice');
            help = '1–250 层 · 选择两种主题属性。';
          }
          break;
        }
      }
      $('fields').innerHTML = inputs;
      if ($('boss')) filterBosses(oldBoss);
      else if (mode() === 'league_elite'||mode()==='world_boss') tiers();
      $('runs').hidden = !!fixed;
      $('fixed').textContent = fixed ? '固定 ' + fixed + ' 场' : '';
      $('hint').textContent = help;
      sync();
    }

    async function daily(kind,store){
      if(!['candy','bloc','world_boss'].includes(kind)||!store)return;
      const d=await root.PCPMine?.dailyBoss?.(kind);
      if(kind==='world_boss')store.world=d?.types?d:{types:[]};
      else if(kind==='candy')store.candyType=d?.type||'';
      else{
        const last=readSave()?.bloc?.last;
        const day=d?.day||new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(Date.now());
        const played=last?.day===day;
        store.blocBossId=d?.boss||(played?last.boss:0);
        store.blocTaste=d?.taste||(played?last.taste:'');
      }
      store.dailyKey=d?.day||'';
    }
    async function refreshDay(){
      const ticket=++dailyTicket,kind=mode(),current=box;
      if(!['candy','bloc','world_boss'].includes(kind)||!current||busy)return;
      $('hint').textContent='正在核对游戏当天的活动…';
      const copy={};
      await daily(kind,copy);
      if(ticket!==dailyTicket||kind!==mode()||current!==box||busy)return;
      const changed=kind==='world_boss'&&JSON.stringify(copy.world)!==JSON.stringify(box.world)||copy.dailyKey!==box.dailyKey||copy.candyType!==box.candyType&&kind==='candy'||
        kind==='bloc'&&(copy.blocBossId!==box.blocBossId||copy.blocTaste!==box.blocTaste);
      Object.assign(box,copy);fields(!changed);
      if(changed)forgetResult();
    }
    $('style').onclick=e=>{
      const b=e.target.closest('[data-speed]');
      if(!b||busy)return;
      speedFarm=b.dataset.speed==='1';
      for(const el of $('style').children)el.setAttribute('aria-pressed',String(el===b));
      changed();
    };
    function target() {
      const base = {mode:mode(),speedFarm, runs:Number(value('runs'))};
      switch (base.mode) {
        case 'legend_elite': case 'mega_raid':
          {
            const chosen=fights().find(x=>x.key===value('boss'));
            return chosen&&{...base,boss:chosen.key,tier,chroma:!!chosen.chroma,drive:!!chosen.drive};
          }
        case 'league_elite':
          return value('region') && {...base, region:value('region'), tier};
        case 'world_boss': {
          const plates=tier?[0,1,2].map(i=>value('plate'+i)).filter(Boolean):[];
          if(tier&&![1,3].includes(plates.length))return null;
          const hp=JSON.stringify(plates)===JSON.stringify(box?.world?.types)?box.world.hp:null;
          return catalog?.hasArceusBattle&&{...base,tier,plates,hp};
        }
        case 'candy': return value('type') && {mode:'candy', candyType:value('type')};
        case 'bloc': return value('bloc') && value('taste') && {mode:'bloc', blocBossId:Number(value('bloc')), blocTaste:value('taste')};
        case 'tower':
          if (climb()) return {mode:'tower', towerSubMode:'climb', towerMaxFloor:Number(value('max'))};
          return value('theme1') && value('theme2') && {...base, towerSubMode:'single', towerFloor:Number(value('floor')),
            towerTheme1:value('theme1'), towerTheme2:value('theme2')};
      }
    }
    function roster() {
      const list = (box?.entries || []).filter(m => !m.mining || $('mining').checked);
      const banned = list.filter(m => excluded.has(m.key));
      $('count').textContent = '仓库与排除名单 · 可用 ' + (list.length - banned.length) + ' 只 · 已排除 ' + banned.length;
      $('clear').disabled = !excluded.size;
      if (!$('details').open) return;
      const query = value('search').trim().toLowerCase();
      const visible = [...banned, ...list.filter(m => !excluded.has(m.key))].filter(m =>
        [m.name, m.id].join(' ').toLowerCase().includes(query));
      $('choices').innerHTML = visible.slice(0,limit).map(m =>
        '<label class="mc-tile"'+globalThis.PCPTiles.style(m.id)+'>'+globalThis.PCPTiles.top(m.id)+iconImg(m.id,'mc-art',!!m.shiny)+'<input type="checkbox" aria-label="排除 '+esc(m.name)+'" value="' + esc(m.key) + '"' + (!m.key ? ' disabled' : excluded.has(m.key) ? ' checked' : '') +
        '><span>' + esc(m.name) + (m.shiny ? ' ★' : '') + (m.mining ? ' · 挖矿中' : '') +
        (!m.key ? ' · 无个体编号' : '') + '</span><small>Lv.' + m.level + ' · ' + m.rank + '阶</small></label>'
      ).join('') || '<div class="el-note">没有匹配的成员</div>';
      $('more').hidden = visible.length <= limit;
    }
    function sync() {
      $('config').disabled = busy || !catalog;
      $('refresh').disabled = busy || !catalog;
      $('reload').disabled = busy;
      $('stop').hidden = !busy;
      const req = catalog ? target() : null;
      $('run').disabled = busy || !catalog || !req;
      if (!busy && catalog && mode() === 'world_boss' && tier > 0 && !req) {
        status('阿尔宙斯精英或异色战请选择 1 个或 3 个属性。', true);
      }
    }
    function changed() {
      forgetResult();
      status('设置已更改，点“模拟”重新计算。');
      sync();
    }
    function note() {
      if (box?.basic) return '本地引擎未就绪，使用基础仓库，未计算图鉴加成。';
      if (!box) return '未读取到存档，请进入游戏后刷新仓库。';
      if (!Object.keys(box.bonus).length) return '当前版本未提供地区闪光加成。';
      return '';
    }
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    async function waitFor(fn, reason, tries = 24, step = 35) {
      for (let i = 0; i < tries; i++) {
        const v = fn();
        if (v) return v;
        await sleep(step);
      }
      throw Error(reason);
    }
    const isVisible = el => !!(el && el.isConnected && !el.disabled && el.getClientRects().length > 0);
    const sameSet = (a, b) => {
      const sa = new Set(a || []), sb = new Set(b || []);
      if (sa.size !== sb.size) return false;
      for (const x of sa) if (!sb.has(x)) return false;
      return true;
    };
    async function lookupGameNames(items) {
      const map = {};
      try {
        const res = await root.PCPMine?.monNames?.([...new Set(items.map(x => x.id))]);
        if (res?.ok && res.names) Object.assign(map, res.names);
      } catch {}
      return map;
    }
    function resolveTeamEntries(result, prepared) {
      const save = readSave();
      const monByUid = new Map((save?.mons || []).map(m => [String(m.uid), m]));
      return (result.team || []).map(mon => {
        const source = prepared.local[mon.boxIndex];
        const uid = source?.key ? String(source.key) : '';
        const live = uid ? monByUid.get(uid) : null;
        return {
          uid,
          id: mon.id,
          name: mon.name || source?.name || ('#' + mon.id),
          mining: !!source?.mining,
          banKeys: Array.isArray(mon.banKeys) ? mon.banKeys : [],
          banNames: Array.isArray(mon.ban) ? mon.ban : [],
          liveBan: Array.isArray(live?.ban) ? live.ban : [],
          exists: !!live
        };
      });
    }
    function findTeamOpenButton(result, request) {
      const pick = sels => {
        for (const sel of sels) {
          const el = [...document.querySelectorAll(sel)].find(isVisible);
          if (el) return el;
        }
        return null;
      };
      const z = result.zoneId;
      switch (request.mode) {
        case 'legend_elite': {
          const sels = [];
          if (z != null) {
            if (request.tier === 6) sels.push('[data-lz-team="' + z + '"][data-lz-chroma="1"]');
            else if (request.tier >= 1 && request.tier <= 5) sels.push('[data-lz-team="' + z + '"][data-lz-tier="' + request.tier + '"]');
            else if (request.tier === 0) sels.push('[data-lz-team="' + z + '"]:not([data-lz-tier])');
            sels.push('[data-lz-team="' + z + '"]');
            if (Number(z) === 493) sels.push('[data-wbz-team]');
          }
          return pick(sels);
        }
        case 'league_elite':
          return pick(result.region ? ['[data-lg-team="' + result.region + '"]'] : []);
        case 'mega_raid': {
          const sels = [];
          if (z != null) {
            if (request.tier === 6) sels.push('[data-mr-team="' + z + '"][data-mr-tier="6"]');
            else if (request.tier === 0) sels.push('[data-mr-team="' + z + '"][data-mr-tier="7"]', '[data-mr-team="' + z + '"][data-mr-tier="1"]');
            else if (request.tier >= 1) sels.push('[data-mr-team="' + z + '"][data-mr-tier="' + request.tier + '"]');
            sels.push('[data-mr-team="' + z + '"]', '[data-lz-team="' + z + '"]');
          }
          return pick(sels);
        }
        case 'world_boss':
          return pick(['[data-wbz-team]', '[data-lz-team="493"]']);
        case 'candy':
          return pick(['[data-cr-team]']);
        case 'bloc':
          return pick(['[data-bb-team]']);
        default:
          return null;
      }
    }
    // Simulate genuine user clicks on the game's Team/PC -> Mon Card -> Moves Drawer -> .mvd-mv rows.
    async function applyMoveBans(entries, expectedOwner, onProgress) {
      const checkOwner = () => {
        if (!expectedOwner || ownerOf(readSave()) !== expectedOwner) throw Error('存档已切换，已停止禁技能。');
      };
      checkOwner();
      const needWork = entries.filter(e => e.uid && e.exists && !sameSet(e.liveBan, e.banKeys));
      if (!needWork.length) return { changed: 0, skipped: entries.filter(e => !e.exists).length };
      if (document.querySelector('#modal-root.open, .mvd-root')) {
        throw Error('请先关闭游戏中已打开的弹窗或技能列表，再执行一键组队。');
      }
      const gameNames = await lookupGameNames(needWork);
      const prevScreenEl = document.querySelector('.screen.active');
      const prevScreen = prevScreenEl?.id?.startsWith('screen-') ? prevScreenEl.id.slice(7) : '';
      const clickScreen = name => {
        const btn = [...document.querySelectorAll('[data-screen="' + name + '"]')].find(isVisible);
        if (btn) { btn.click(); return true; }
        return false;
      };
      if (prevScreen !== 'team') {
        if (!clickScreen('team')) throw Error('未找到游戏内的「队伍/PC」入口按钮，请先切到队伍页后重试。');
        await waitFor(() => document.querySelector('#screen-team.active'), '未能切换到游戏的队伍/PC 页面。', 30, 40);
        await sleep(140);
        // Dismiss the harmless first-visit screen guide tip (.gd-tip-modal) if the game opened it on entering #screen-team.
        for (let g = 0; g < 3; g++) {
          const tip = document.querySelector('#modal-root.open .gd-tip-modal');
          if (!tip) break;
          (tip.querySelector('.gd-ok, .dc-x') || document.querySelector('#modal-root.open .dc-x'))?.click();
          await waitFor(() => !document.querySelector('#modal-root.open .gd-tip-modal'), '', 15, 30).catch(() => {});
          await sleep(60);
        }
        if (document.querySelector('#modal-root.open')) {
          throw Error('切到队伍页时游戏弹出了提示窗，请先关闭后再点「一键组队」。');
        }
      }
      const pcSearch = document.getElementById('pc-search');
      const oldSearch = pcSearch ? pcSearch.value : '';
      const oldShiny = !!document.getElementById('pc-shiny')?.classList.contains('on');
      const oldFav = !!document.getElementById('pc-fav')?.classList.contains('on');
      const setPcQuery = q => {
        if (!pcSearch) return;
        pcSearch.value = q;
        pcSearch.dispatchEvent(new Event('input', { bubbles: true }));
      };
      let changed = 0;
      try {
        const clearAll = document.querySelector('#pc-active [data-clear="all"]');
        if (clearAll && isVisible(clearAll)) { clearAll.click(); await sleep(60); }
        else {
          if (oldShiny) document.getElementById('pc-shiny')?.click();
          if (oldFav) document.getElementById('pc-fav')?.click();
          if (oldShiny || oldFav) await sleep(60);
        }
        for (let idx = 0; idx < needWork.length; idx++) {
          checkOwner();
          const item = needWork[idx];
          const displayName = gameNames[item.id] || item.name;
          onProgress?.('正在模拟点击设置禁招（' + (idx + 1) + '/' + needWork.length + '）：' + item.name + '…');
          let cell = document.querySelector('#team-slots .slot.filled[data-uid="' + item.uid + '"]');
          if (!cell || !cell.getClientRects().length) {
            setPcQuery(displayName);
            cell = await waitFor(
              () => document.querySelector('#pc-grid .pc-cell[data-uid="' + item.uid + '"]'),
              '', 22, 45
            ).catch(() => null);
            if (!cell && displayName !== item.name) {
              setPcQuery(item.name);
              cell = await waitFor(
                () => document.querySelector('#pc-grid .pc-cell[data-uid="' + item.uid + '"]'),
                '', 18, 45
              ).catch(() => null);
            }
            if (!cell) {
              setPcQuery('');
              cell = await waitFor(
                () => document.querySelector('#pc-grid .pc-cell[data-uid="' + item.uid + '"]'),
                '在游戏 PC 中未找到「' + item.name + '」，请检查筛选条件或是否正在挖矿/培育中。', 18, 45
              );
            }
          }
          if (document.querySelector('#modal-root.open')) {
            throw Error('游戏中出现未关闭的弹窗，已暂停禁技能，请关闭后重试。');
          }
          cell.click();
          const card = await waitFor(() => document.querySelector('#modal-root.open .mon-card'), '未能打开「' + item.name + '」的宝可梦详情窗。', 35, 40);
          const moveBtn = card.querySelector('.dc-move');
          if (!moveBtn) throw Error('未能找到「' + item.name + '」的技能列表入口。');
          moveBtn.click();
          const drawer = await waitFor(() => document.querySelector('.mvd-root .mvd.own'), '未能打开「' + item.name + '」的技能列表。');
          const wantedSet = new Set(item.banKeys);
          // Step A: Unban moves not in recommendation first so the game never rejects banning due to "0 damaging moves left".
          for (let guard = 0; guard < 40; guard++) {
            const extraRow = [...document.querySelectorAll('.mvd-root .mvd-row.done.ban')].find(r => !wantedSet.has(r.dataset.k));
            if (!extraRow) break;
            const mv = extraRow.querySelector('.mvd-mv');
            if (!mv) break;
            const key = extraRow.dataset.k;
            mv.click();
            await waitFor(() => {
              const cur = document.querySelector('.mvd-root .mvd-row.done[data-k="' + key + '"]');
              return cur && !cur.classList.contains('ban');
            }, '取消禁用技能「' + key + '」未生效。', 15, 25);
          }
          // Step B: Ban recommended moves that are currently unbanned.
          for (const key of item.banKeys) {
            const row = document.querySelector('.mvd-root .mvd-row.done[data-k="' + key + '"]');
            if (!row || row.classList.contains('ban')) continue;
            const mv = row.querySelector('.mvd-mv');
            if (!mv) continue;
            mv.click();
            await waitFor(() => {
              const cur = document.querySelector('.mvd-root .mvd-row.done[data-k="' + key + '"]');
              return cur && cur.classList.contains('ban');
            }, '「' + item.name + '」禁用技能「' + key + '」未生效（可能已无其他攻击技能）。', 15, 25);
          }
          const closeDrawer = drawer.querySelector('.dc-x');
          if (closeDrawer) closeDrawer.click();
          await waitFor(() => !document.querySelector('.mvd-root'), '关闭技能列表超时。', 20, 35);
          const closeCard = document.querySelector('#modal-root.open .mon-card .dc-x');
          if (closeCard) closeCard.click();
          await waitFor(() => !document.querySelector('#modal-root.open'), '关闭宝可梦详情窗超时。', 15, 30);
          await sleep(30);
          changed++;
        }
      } finally {
        if (document.querySelector('.mvd-root .dc-x')) document.querySelector('.mvd-root .dc-x').click();
        if (document.querySelector('#modal-root.open .mon-card .dc-x')) document.querySelector('#modal-root.open .mon-card .dc-x').click();
        if (pcSearch && document.querySelector('#screen-team.active')) {
          setPcQuery(oldSearch);
          if (oldShiny && !document.getElementById('pc-shiny')?.classList.contains('on')) document.getElementById('pc-shiny')?.click();
          if (oldFav && !document.getElementById('pc-fav')?.classList.contains('on')) document.getElementById('pc-fav')?.click();
        }
        if (prevScreen && prevScreen !== 'team') {
          clickScreen(prevScreen);
          await waitFor(() => document.querySelector('#screen-' + prevScreen + '.active'), '', 20, 35).catch(() => {});
        }
      }
      return { changed, skipped: entries.filter(e => !e.exists).length };
    }
    // Use only the game's own EventTeam picker modal. Never mutate save or start battles.
    async function pickEliteTeam(result, prepared, request, expectedOwner, withBans, onProgress) {
      const checkOwner = () => {
        if (!expectedOwner || ownerOf(readSave()) !== expectedOwner) throw Error('存档已切换，请刷新仓库后重新模拟。');
      };
      checkOwner();
      const entries = resolveTeamEntries(result, prepared);
      if (!entries.length) throw Error('当前没有可编队的推荐阵容。');
      const missing = entries.find(e => !e.uid || !e.exists);
      if (missing) {
        throw Error(missing.mining
          ? '「' + missing.name + '」正在挖矿中，无法入队。请先收回或取消「纳入挖矿中」后重新模拟。'
          : '仓库中找不到「' + missing.name + '」，请刷新仓库后重新模拟。');
      }
      const wanted = entries.map(e => e.uid);
      if (new Set(wanted).size !== wanted.length) throw Error('推荐阵容存在重复个体编号，请刷新仓库后重试。');

      const alreadyOpen = document.querySelector('#evt-pick.open');
      if (alreadyOpen && (alreadyOpen.querySelector('.ug-leg') || alreadyOpen.querySelector('#evt-pick-head img[src*="friend-ball"]'))) {
        throw Error('请先关闭游戏中打开的地下通道/借出选队窗口。');
      }

      // If move bans are requested and #evt-pick is NOT already open, apply bans BEFORE opening #evt-pick
      // so the final state leaves the freshly assembled #evt-pick modal open for the player to inspect!
      let banReport = null;
      const shouldBanNow = withBans && entries.some(e => !sameSet(e.liveBan, e.banKeys));
      if (shouldBanNow && !alreadyOpen) {
        banReport = await applyMoveBans(entries, expectedOwner, onProgress);
        await sleep(60);
      }

      let modal = document.querySelector('#evt-pick.open');
      if (!modal) {
        onProgress?.('正在打开游戏选队窗口…');
        const openBtn = findTeamOpenButton(result, request);
        if (!openBtn) {
          const hint = '请先在游戏里打开对应「' + (modes[request.mode] || '挑战') + '」页面（或手动点开游戏的选队窗口），再点一键组队。';
          if (banReport?.changed) throw Error('已先完成 ' + banReport.changed + ' 只宝可梦的禁技能，但' + hint);
          throw Error(hint);
        }
        openBtn.click();
        modal = await waitFor(() => document.querySelector('#evt-pick.open'), '未能打开游戏的选队窗口。');
      }
      const maxSlots = modal.querySelectorAll('#evt-team .slot').length;
      if (maxSlots < wanted.length) {
        throw Error('当前打开的选队窗口只有 ' + maxSlots + ' 个位置，与本阵容 ' + wanted.length + ' 只不匹配，请切到对应挑战再试。');
      }
      const search = modal.querySelector('#evt-search');
      if (!search) throw Error('未找到游戏选队窗口的搜索框。');
      const gameNames = await lookupGameNames(entries);

      function guard() {
        checkOwner();
        if (!modal.matches('.open') || modal.querySelector('.ug-leg')) {
          throw Error('选队窗口已关闭或发生变化，已停止操作。');
        }
      }
      const oldSearch = search.value;
      const oldTab = modal.querySelector('#evt-seg [data-tab].on')?.dataset.tab;
      const shinyBtn = modal.querySelector('#evt-shiny');
      const oldShiny = !!shinyBtn?.classList.contains('on');
      const switchTab = t => modal.querySelector('#evt-seg [data-tab="' + t + '"]:not(.on)')?.click();
      const setQuery = q => { search.value = q; search.dispatchEvent(new Event('input', { bubbles: true })); };
      const slots = () => [...modal.querySelectorAll('#evt-team .slot.filled[data-uid]')];
      const ids = () => slots().map(s => s.dataset.uid);
      const tap = el => {
        guard();
        if (!el?.isConnected || !el.getClientRects().length || el.matches('.evt-lock,.ug-out,[disabled],[aria-disabled=true]')) {
          throw Error('队员当前不可选（可能受地区/传说数量/休息限制），请检查游戏提示。');
        }
        const opt = { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', pointerId: ++pointer, isPrimary: true };
        el.dispatchEvent(new PointerEvent('pointerdown', { ...opt, buttons: 1 }));
        el.dispatchEvent(new PointerEvent('pointerup', opt));
      };
      async function locate(uid) {
        guard();
        switchTab('pc');
        const entry = entries.find(e => e.uid === uid);
        const name = gameNames[entry.id] || entry.name;
        setQuery(name);
        let el = await waitFor(
          () => [...modal.querySelectorAll('#evt-pc .pc-cell[data-uid]')].find(x => x.dataset.uid === uid && x.getClientRects().length),
          '', 14, 30
        ).catch(() => null);
        if (!el && name !== entry.name) {
          setQuery(entry.name);
          el = await waitFor(
            () => [...modal.querySelectorAll('#evt-pc .pc-cell[data-uid]')].find(x => x.dataset.uid === uid && x.getClientRects().length),
            '', 12, 30
          ).catch(() => null);
        }
        if (!el) {
          const clr = modal.querySelector('#evt-active [data-clear="all"]');
          if (clr && isVisible(clr)) clr.click();
          setQuery(name);
          el = await waitFor(
            () => [...modal.querySelectorAll('#evt-pc .pc-cell[data-uid]')].find(x => x.dataset.uid === uid && x.getClientRects().length),
            '在选队窗口找不到「' + entry.name + '」，请检查是否满足该模式的等级/地区/占用条件。', 18, 35
          );
        }
        if (el.matches('.evt-lock,.ug-out,[disabled],[aria-disabled=true]')) {
          throw Error('「' + entry.name + '」当前被游戏锁定或不可用。');
        }
        return el;
      }

      onProgress?.('正在模拟点击编队（共 ' + wanted.length + ' 只）…');
      try {
        switchTab('pc');
        if (oldShiny) shinyBtn.click();
        const before = ids();
        for (const uid of wanted) if (!before.includes(uid)) await locate(uid);
        if (ids().join() !== before.join()) throw Error('选队期间队伍发生变化，已停止操作。');
        // Clear any away/ghost placeholders blocking slots
        for (let g = 0; g < 12; g++) {
          const gone = modal.querySelector('#evt-team .slot.evt-gone');
          if (!gone) break;
          gone.click();
          await sleep(30);
        }
        let keep = 0;
        while (keep < before.length && before[keep] === wanted[keep]) keep++;
        for (let i = before.length - 1; i >= keep; i--) {
          tap(slots()[i]);
          if (ids().join() !== before.slice(0, i).join()) throw Error('移除原有队员未生效，请手动核对当前选队。');
        }
        for (let i = keep; i < wanted.length; i++) {
          tap(await locate(wanted[i]));
          if (ids().join() !== wanted.slice(0, i + 1).join()) throw Error('选中第 ' + (i + 1) + ' 位队员未生效（可能受传说数量或模式规则限制）。');
        }
        guard();
        if (ids().join() !== wanted.join()) throw Error('组队结果未生效，请手动核对。');
      } finally {
        if (ownerOf(readSave()) === expectedOwner && modal.matches('.open') && !modal.querySelector('.ug-leg')) {
          if (oldShiny && !shinyBtn?.classList.contains('on')) shinyBtn.click();
          if (oldTab) switchTab(oldTab);
          setQuery(oldSearch);
        }
      }

      // If #evt-pick was already open before we started AND bans were requested, close #evt-pick and apply bans now!
      if (shouldBanNow && alreadyOpen) {
        const closeBtn = modal.querySelector('[data-evt-close]');
        if (closeBtn) closeBtn.click();
        await waitFor(() => !document.querySelector('#evt-pick.open'), '', 15, 30).catch(() => {});
        banReport = await applyMoveBans(entries, expectedOwner, onProgress);
      }

      const banMsg = banReport?.changed
        ? '，并已模拟手点同步 ' + banReport.changed + ' 只宝可梦的禁招'
        : (withBans ? '（所有队员禁招均已一致）' : '');
      return '已选好 ' + wanted.length + ' 只队员' + banMsg + '。请核对后手动开战。';
    }

    function render(result, prepared, request) {
      const stats = result?.summary;
      if (!stats || !Array.isArray(result.team) || result.mode !== request.mode) throw Error('本地引擎返回数据不完整，请重载。');
      const pct = n => (n * 100).toFixed(1) + '%';
      const metrics = [];
      let primary, explanation = '';
      if (request.mode === 'candy' || climb()) {
        primary = '平均 F' + stats.avgFloor.toFixed(1);
        if (Number.isFinite(stats.maxFloor)) metrics.push('最高 F' + stats.maxFloor);
        for (const [key, rate] of Object.entries(stats.milestones || {})) {
          if (Number.isFinite(rate)) metrics.push(key + ' 达标 ' + pct(rate));
        }
        if (climb()) explanation = '全盒共 ' + stats.fullBoxCount + ' 只入塔。' +
          (stats.bannedCount ? '仅列出需要禁招的 ' + stats.bannedCount + ' 只。' : '沿用现有禁招，展示前排成员。');
      } else if (request.mode === 'bloc') {
        primary = '平均 ' + stats.avgProgressSteps.toFixed(2) + ' 档';
        metrics.push('平均总伤 ' + Math.round(stats.avgTotalDamage).toLocaleString('zh-CN'));
      } else {
        primary = '胜率 ' + pct(stats.winRate);
        if (Number.isFinite(stats.avgSurvivors)) metrics.push('平均存活 ' + stats.avgSurvivors.toFixed(1) + ' 只');
        if (Number.isFinite(stats.avgRounds)) metrics.push('平均 ' + stats.avgRounds.toFixed(1) + ' 回合');
      }
      metrics.push(stats.runs + ' 场');
      const title = result.title || modes[request.mode];
      const lines = [title, [primary, ...metrics].join(' · ')];
      if (explanation) lines.push(explanation);
      const rows = result.team.map((mon, i) => {
        const source = prepared.local[mon.boxIndex];
        const bans = mon.ban?.length ? mon.ban.join(' / ') : '—';
        const label = (mon.name || '#' + mon.id) + (mon.shiny ? ' ★' : '');
        const detail = 'Lv.' + mon.level + ' · ' + (mon.rank || 0) + '阶' +
          (source?.mining ? ' · 挖矿中' : '');
        lines.push((i + 1) + '. ' + label + ' ' + detail + '  禁招 ' + bans);
        return '<div class="mc-tile"'+globalThis.PCPTiles.style(mon.id)+'>'+globalThis.PCPTiles.top(mon.id)+iconImg(mon.id,'mc-art',!!mon.shiny) +
          '<span>' + esc(label) + '<small>' + esc(detail) + '</small></span><span>' + esc(bans) + '</span></div>';
      }).join('');
      const counts = '参选 ' + prepared.count + ' 只 · 本地引擎识别 ' + result.count + ' 项' +
        (result.omitted ? ' · 未识别 ' + result.omitted + ' 项' : '') + '。' + note();
      copyText = lines.join('\n');
      const canAssemble = request.mode !== 'tower';
      const snapEntries = resolveTeamEntries(result, prepared);
      const diffBans = snapEntries.filter(e => e.exists && !sameSet(e.liveBan, e.banKeys)).length;
      const resultOwner = owner;
      $('result').innerHTML =
        '<div class="el-score"><strong>' + esc(primary) + '</strong><span>' + esc(metrics.join(' · ')) + '</span></div>' +
        '<div class="el-row el-title"><b>' + esc(title) + '</b><span class="el-title-acts">' +
          (canAssemble ? '<button type="button" id="pcp-el-assemble" class="el-act-primary" title="在游戏选队窗口按顺序点选推荐队员，确认开战由你完成">一键组队</button>' : '') +
          '<button type="button" id="pcp-el-copy">复制阵容</button>' +
        '</span></div>' +
        (canAssemble ? '<div class="el-row el-autoban-row"><label><input type="checkbox" id="pcp-el-autoban" checked>一键组队时同步模拟手点禁技能' + (diffBans ? '（' + diffBans + ' 只待调）' : '（当前均已一致）') + '</label></div>' : '') +
        '<div id="pcp-el-act-status" class="el-note" role="status"></div>' +
        '<div class="el-note">' + esc(explanation || '推荐阵容') + ' <span>建议禁用技能</span></div>' +
        '<div class="mc-grid">'+rows+'</div><div class="el-note">' + esc(counts) + '</div>';

      const setActStatus = (txt, err = false) => {
        const el = $('act-status');
        if (!el) return;
        el.textContent = txt || '';
        el.classList.toggle('el-error', err);
      };
      const setActBusy = on => {
        assembling = on;
        if(assembleBtn)assembleBtn.disabled=on||busy;
      };
      const assembleBtn = $('assemble');
      if (assembleBtn) {
        assembleBtn.onclick = async () => {
          if (assembling || busy) return;
          setActBusy(true);
          setActStatus('正在准备一键组队…');
          try {
            const withBans = !!$('autoban')?.checked;
            const msg = await pickEliteTeam(result, prepared, request, resultOwner, withBans, t => setActStatus(t));
            setActStatus(msg);
          } catch (err) {
            setActStatus(err?.message || '一键组队失败，请检查游戏窗口。', true);
          } finally {
            setActBusy(false);
          }
        };
      }
      $('copy').onclick = async () => {
        const text = copyText, button = $('copy');
        try {
          await navigator.clipboard.writeText(text);
          button.textContent = '已复制';
        } catch {
          if (button !== $('copy')) return;
          const area = document.createElement('textarea');
          area.readOnly = true;
          area.value = text;
          $('result').append(area);
          area.select();
          button.textContent = '请手动复制';
          button.onclick = () => area.select();
        }
      };
      $('details').open = false;
    }

    async function readBox(save) {
      if (!save) return null;
      try {
        await bootEngine();
        const {res} = await call('eliteBox', {save}, 25000);
        if (res?.ok && Array.isArray(res.entries)) return res;
      } catch {}
      return boxApi.collect(save);
    }
    let abortNative=null,poolFrame=null,poolPort=null,poolReady=null,poolSeq=0;
    function closePool(){
      try{poolPort?.postMessage({type:'dispose'})}catch{}
      try{poolPort?.close()}catch{}
      try{poolFrame?.remove()}catch{}
      poolFrame=poolPort=poolReady=null;
    }
    function ensurePool(){
      if(poolReady&&poolFrame?.isConnected)return poolReady;
      closePool();
      poolReady=new Promise((resolve,reject)=>{
        const frame=document.createElement('iframe'),ch=new MessageChannel();
        const bootTimer=setTimeout(()=>{closePool();reject(new Error('未能打开隔离模拟器。'))},15000);
        poolFrame=frame;poolPort=ch.port1;
        if(chrome.runtime.ios)frame.setAttribute('sandbox','allow-scripts');
        frame.hidden=true;frame.src=chrome.runtime.getURL('engine/offline.html');
        frame.onload=()=>{
          clearTimeout(bootTimer);
          try{
            frame.contentWindow.postMessage({type:'pcp-elite-pool',singleWorker:!!chrome.runtime.ios},'*',[ch.port2]);
            resolve(ch.port1);
          }catch(e){closePool();reject(e)}
        };
        frame.onerror=()=>{clearTimeout(bootTimer);closePool();reject(new Error('未能打开隔离模拟器。'))};
        document.body.append(frame);
      });
      return poolReady;
    }
    function runGame(save,options,prepared,rules,history){
      return new Promise((resolve,reject)=>{
        const reqId='el-'+(++poolSeq);
        let timer,done=false;
        function end(err,data,dropPool=false){
          if(done)return;
          done=true;
          clearTimeout(timer);
          if(poolPort)poolPort.onmessage=null;
          abortNative=null;
          if(dropPool)closePool();
          if(err)reject(new Error(err));else resolve(data);
        }
        const timed=()=>{clearTimeout(timer);timer=setTimeout(()=>end('引擎长时间未响应，已停止模拟。',null,true),120000)};
        abortNative=()=>end('已停止模拟。',null,true);
        timed();
        const elite={options,history,keys:prepared.local.map(x=>x.key)};
        function progress({tier,i,n,part,total}){
          if(done)return;
          timed();
          status('游戏规则 '+rules.build+' · '+(total>1?part+'/'+total+' · ':'')+tier+' · '+(i?'复测 '+i+'/'+n:'筛选阵容…'));
        }
        if(chrome.runtime.scriptEngine){
          chrome.runtime.scriptEngine.elite(rules.build,JSON.stringify(save),elite,progress,()=>done)
            .then(result=>end(null,result),e=>end(e?.message||'模拟失败'));
          return;
        }
        ensurePool().then(port=>{
          if(done)return;
          port.onmessage=({data})=>{
            if(!data||data.reqId!==reqId)return;
            timed();
            if(data.error)return end(data.error,null,false);
            if(data.result)return end(null,data.result,false);
            if(data.progress)progress(data.progress);
          };
          port.postMessage({reqId,rules,raw:JSON.stringify(save),elite});
        }).catch(e=>end(e?.message||'未能打开隔离模拟器。',null,true));
      });
    }
    function showPlan(data,prepared,options){
      const labels=['普通','Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','异色'];
      const plans=data.plans;
      function show(plan){
        render(plan,prepared,{...options,tier:plan.tier});
        const card=document.createElement('div');
        card.className='mc-game-plan';
        if(plans.length>1){
          const nav=document.createElement('div');nav.className='mc-plans';
          for(const other of plans){
            const b=document.createElement('button');
            b.type='button';b.setAttribute('aria-pressed',String(other===plan));
            b.textContent=labels[other.tier]+' '+(other.summary.winRate*100).toFixed(1)+'%';
            b.onclick=()=>{if(!assembling)show(other)};nav.append(b);
          }
          card.append(nav);
        }
        const tip=document.createElement('div');tip.className='el-note';
        tip.textContent='游戏引擎 '+data.build+' · '+(['candy','bloc','tower'].includes(options.mode)?'按当前活动规则试算，保留已有禁招。':(options.speedFarm?'速杀，按单位回合胜场筛选':'稳定，优先胜率和存活')+'。胜率指战斗获胜，不含投球判定。'+(plan.adjusted?'本队有建议禁招，可在组队前核对。':'沿用已有禁招。'));
        card.append(tip);
        if(options.boss){
          const history=document.createElement('details'),summary=document.createElement('summary');
          summary.textContent=plan.past.length?'出战记录 · '+plan.past.map(r=>labels[r.tier]).join(' / ')+(plan.reused.length?' · 推荐队曾用于 '+plan.reused.join('、'):''):'当前存档和本机未读到出战记录';
          history.append(summary);
          for(const record of plan.past){
            const line=document.createElement('div');line.className='mc-history';
            line.textContent=labels[record.tier]+' · '+record.w+' 胜 / '+record.n+' 场 ';
            for(const id of record.members){
              const cell=document.createElement('span');cell.innerHTML=iconImg(id,'mc-inline',false);line.append(cell);
            }
            history.append(line);
          }
          const fine=document.createElement('small');fine.textContent='每档展示最近阵容中可识别的成员，同队按个体编号核对，顺序不限。当前未发现重复使用队伍的额外惩罚。';
          history.append(fine);card.append(history);
        }
        $('result').prepend(card);
      }
      show(plans[0]);
    }
    function stop(clear = false) {
      ++generation;
      busy = false;
      abortNative?.();
      closePool();
      forgetResult();
      if (clear) {
        box = null;
        prefs('');
        $('choices').replaceChildren();
        roster();
        if (catalog) fields();
      }
      status(clear ? '存档已变化，请刷新仓库。' : '已停止，可重新模拟。');
      sync();
    }
    async function execute(action) {
      if (busy) return;
      busy = true;
      const current = ++generation;
      const save = readSave(), who = ownerOf(save);
      const fresh = () => {
        if (generation !== current) return false;
        if (ownerOf(readSave()) === who) return true;
        stop(true);
        return false;
      };
      const run = action === 'run';
      const options = run && target();
      const switched = owner !== who;
      prefs(who);
      forgetResult();
      if (action === 'reload') { catalog = null; closePool(); }
      sync();
      try {
        status(!catalog ? '正在载入本地引擎并读取仓库…' : '正在读取本地仓库…');
        const rules=run||!catalog?await root.PCPRules.check():null;
        if(!fresh())return;
        if(run&&!rules.live)throw Error('未能核对游戏版本，请联网后重试。');
        const newCatalog=rules&&catalog?.version!==rules.build;
        const [data,snapshot]=await Promise.all([newCatalog?runGame(save,{mode:'catalog'},{local:[]},rules,{}):catalog,readBox(save)]);
        await daily(mode(),snapshot);
        if (!fresh()) return;
        if (!data?.legendBosses || !Array.isArray(data.legendBosses)) throw Error('本地引擎列表格式已变化，请重载。');
        const dailyChanged = mode()==='world_boss' ? JSON.stringify(box?.world)!==JSON.stringify(snapshot?.world) : mode() === 'candy' ? box?.candyType !== snapshot?.candyType :
          mode() === 'bloc' && (box?.blocBossId !== snapshot?.blocBossId || box?.blocTaste !== snapshot?.blocTaste);
        catalog = data;
        box = snapshot;
        roster();
        if (!run || switched || dailyChanged || newCatalog) fields(!switched && !dailyChanged);
        if (!run) {
          status('本地引擎 ' + (catalog.version || '') + ' 已就绪。' + note());
          return;
        }
        if (!box) throw Error('还没读到本地存档，请进入游戏后刷新仓库。');
        if (switched || dailyChanged) throw Error('存档或每日目标已变化，请核对设置后重新模拟。');
        if (!options) throw Error('请先选择模拟目标。');
        const prepared = boxApi.prepare(box, settings());
        const label=root.PCPRules.label(rules)+rules.build;
        status(label+' · '+prepared.count+' 只参选');
        const history=options.boss?await root.PCPMine?.eliteHistory?.(Number(options.boss.split(':')[0])):{};
        if(!fresh())return;
        const result=await runGame(save,options,prepared,rules,history);
        if(!fresh())return;
        showPlan(result,prepared,options);
        status(label+' · '+'游戏复测完成。' + (readSave() !== save ? '存档有更新，结果基于开始时的仓库。' : ''));
      } catch (error) {
        if (fresh()) status((error.message || String(error)) + (catalog ? '' : ' 请重新加载扩展后重载本地引擎。'), true);
      } finally {
        if (current === generation) { busy = false; sync(); }
      }
    }

    $('mode').innerHTML = options(Object.entries(modes));
    $('config').addEventListener('change', e => {
      const input = e.target;
      if (input === $('search')) return;
      if(input===$('mode')){fields();void refreshDay()}
      if (input === $('sub')) fields(true);
      if (input === $('region') && $('boss')) filterBosses();
      if (input === $('boss')) tiers();
      changed();
      if (input.type === 'checkbox') {
        if ($('choices').contains(input)) {
          if (input.checked) excluded.add(input.value);
          else excluded.delete(input.value);
        }
        savePrefs();
        roster();
      }
    });
    $('fields').addEventListener('input', e => { if (e.target.type === 'number') changed(); });
    $('tier').onclick = e => {
      const btn = e.target.closest('[data-tier]');
      if (!btn || busy) return;
      tier = Number(btn.dataset.tier);
      tiers();
      changed();
    };
    $('details').ontoggle = roster;
    $('search').oninput = () => { limit = 60; roster(); };
    $('more').onclick = () => { limit += 60; roster(); };
    $('clear').onclick = () => { excluded.clear(); changed(); savePrefs(); roster(); };
    $('run').onclick = () => {
      const floor = $('floor') || $('max');
      if (floor && (!floor.value || !floor.checkValidity())) {
        status('请输入 ' + floor.min + '–250 之间的整数层数。', true);
        return;
      }
      execute('run');
    };
    $('reload').onclick = () => execute('reload');
    $('refresh').onclick = () => execute('refresh');
    $('stop').onclick = () => stop();
    sync();
    return {
      open() { if (!catalog || !box || owner !== ownerOf(readSave())) execute('open');else void refreshDay(); },
      clear() { stop(true); }
    };
  }
  root.PCPElitePanel = Object.freeze({html, mount});
})(globalThis);

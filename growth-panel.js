/* Read-only nursery and training tools mounted in the existing panel. */
(function (root) {
  'use strict';
  const html = `
  <div class="pcp-body pcp-growth" id="pcp-eggs" hidden>
    <div class="pg-scroll">
      <div class="pg-line">
        <b>从下一枚起 500 枚</b>
        <button type="button" id="pg-egg-refresh">刷新</button>
      </div>
      <div id="pg-egg-status" class="pg-note" role="status"></div>
      <div id="pg-egg-body"></div>
    </div>
  </div>
  <div class="pcp-body pcp-growth" id="pcp-tower" hidden>
    <div class="pg-scroll">
      <div class="pg-line">
        <b>对战塔异色蛋</b>
        <button type="button" id="pg-tw-refresh">刷新</button>
      </div>
      <div id="pg-tw-status" class="pg-note" role="status"></div>
      <div id="pg-tw-body"></div>
    </div>
  </div>
  <div class="pcp-body pcp-growth" id="pcp-training" hidden>
    <div class="pg-scroll">
      <div class="pg-line"><b>升到 5 阶 Lv.100</b><button type="button" id="pg-refresh">重读存档</button></div>
      <div id="pg-train-status" class="pg-note" role="status"></div>
      <div id="pg-batch" hidden></div>
      <fieldset id="pg-controls" hidden>
        <div class="pg-line"><input type="search" id="pg-search" placeholder="名称 / 编号" aria-label="查找进阶对象">
          <select id="pg-mon" aria-label="进阶对象"></select></div>
        <div class="pg-line"><select id="pg-start" aria-label="起点">
          <option value="zero">从 0 阶开始</option><option value="actual">从存档进度开始</option></select>
          <label id="pg-level-wrap">初始等级 <input type="number" min="1" max="100" id="pg-level" value="5"></label>
          <span id="pg-start-note"></span></div>
        <div class="pg-line">
          <label><input type="checkbox" id="pg-buddy" checked>伙伴标识</label>
          <label><input type="checkbox" id="pg-active" checked>每场出战</label>
          <label id="pg-buff-label" hidden><input type="checkbox" id="pg-buff">持续经验加成</label>
        </div>
        <div class="pg-line"><select id="pg-route" aria-label="进阶章节"></select>
          <label id="pg-custom-label" hidden>每只经验 <input type="number" id="pg-custom" min="1" max="1000000000" value="10000"></label>
        </div>
        <details id="pg-candy-box">
          <summary id="pg-stock-label">糖果预算</summary>
          <div class="pg-note">默认读取背包，可改数量试算。每种糖果下方是单颗效果。</div>
          <div id="pg-candies"></div>
          <div class="pg-line"><button type="button" id="pg-inventory">用背包数量</button><button type="button" id="pg-none">不用糖果</button></div>
        </details>
        <button type="button" id="pg-plan">计算进阶路线</button>
      </fieldset>
      <div id="pg-results" aria-live="polite"></div>
    </div>
  </div>`;
  const fmt = n => n.toLocaleString('zh-CN');
  const pct = n => +(n * 100).toFixed(5) + '%';
  const candyName = {'exp-candy-s':'S','exp-candy-m':'M','exp-candy-xl':'XL','exp-candy-big':'特大'};
  function mount({readSave,bootEngine,call,esc,iconImg,regions,chapterName}) {
    const $ = name => document.getElementById('pg-' + name);
    const training = root.PCPTraining;
    const squad = root.PCPSquad.mount({esc,regions,chapterName,readSave,query});
    let eggSeq = 0, twSeq = 0, trainSeq = 0, eggSignature, twSignature, data, timer, owner, snapshot, twPoolQuery = '', twLastData = null, twCloudOnline = null;
    const identity = s => s ? JSON.stringify([s.trainer?.id,s.trainer?.since]) : '';
    const signature = s => JSON.stringify([identity(s),s?.pension?.laid,s?.pension?.bx,s?.items?.['belue-berry'],
      s?.pension?.eggs?.map(e=>[e.id,e.k,e.so,e.shiny]),s?.pension?.mons?.map(m=>[m.mon?.uid,m.mon?.id,m.mon?.shiny,m.mon?.reg]),
      s?.stats?.hatched,s?.adv?.chapter,s?.travel?.to,s?.pension?.wait,s?.dex?.[17201]]);
    const towerSig = s => JSON.stringify([identity(s),s?.tower?.eggs,s?.tower?.best,s?.tower?.paid,s?.tower?.top,
      s?.adv?.badges?.length,s?.travel?.to,Object.keys(s?.dex||{}).length,
      (s?.mons||[]).filter(m=>m?.shiny).length]);
    function clear() {
      squad.clear();
      ++eggSeq; ++twSeq; ++trainSeq;
      data = snapshot = eggSignature = twSignature = twLastData = owner = null;
      clearTimeout(timer);
      $('controls').hidden = true;
      $('route').replaceChildren();
      $('mon').replaceChildren();
      $('candies').replaceChildren();
      $('search').value = '';
      $('results').replaceChildren();
      $('egg-body').replaceChildren();
      $('tw-body').replaceChildren();
      $('train-status').textContent = $('egg-status').textContent = $('tw-status').textContent = '存档已变化，请刷新。';
      $('refresh').disabled = false;
    }
    async function query(type,save,opts) {
      if (!save) throw Error('请先进入游戏并读取存档。');
      await bootEngine();
      const {res} = await call(type,{save,opts},type==='pace'?120000:45000);
      if (!res?.ok) throw Error(res?.error || '未能读取游戏数据。');
      return res;
    }
    function showEggs(d) {
      const {rows,rates,next,special:s} = d;
      const parent=p=>p?('第 '+(p.position||'?')+' 位 '+(p.shiny?'★':'')+p.name):'—';
      $('egg-status').textContent='下一枚 k='+next+' · 靛莓果 '+d.stock+' 颗 · 剩余果效 '+d.fed+' 枚'+
        (d.queued?' · '+d.queued+' 枚待入栏先占序号，入栏后请复核':'')+(d.reason?' · '+d.reason+'，下表仅试算闪光':'');
      const position=n=>n?'第 '+n.toLocaleString()+' 颗蛋':'未来 '+s.limit?.toLocaleString()+' 颗内未命中';
      const tip=s.reason||('刺刺耳皮丘 · '+position(s.next));
      const names=['普通','普通＋果','闪光','闪光＋果'];
      const heads=names.map((v,i)=>'<th>'+v+'<small>'+(d.mixed?'随地区':pct(rates[i]))+'</small></th>').join('');
      const stats=names.map((v,i)=>{
        const hits=rows.filter(r=>r.hits[i]);
        return '<div><span>'+v+'</span><b>'+hits.length+' 闪</b><small>'+(hits.length?'首闪第 '+(hits[0].k-next+1)+' 枚':'本段未中')+'</small></div>';
      }).join('');
      const html=rows.map((r,i)=>'<tr'+(r.spike?' class="pg-spike"':i?'':' class="pg-now"')+'><th>'+(i+1)+'<small>k='+r.k+'</small></th><td>'+
        esc(r.queued?'排队蛋':parent(r.parent))+(r.spike?'<b> 刺刺耳</b>':'')+'</td>'+
        r.hits.map(hit=>hit?'<td class="pg-hit">★ 闪</td>':'<td>普</td>').join('')+'</tr>').join('');
      $('egg-body').innerHTML='<div class="pg-pick"><b>'+iconImg(25,'mc-inline',false)+'固定皮卡丘亲代 · 关都</b><strong>'+iconImg(17201,'mc-inline',false)+esc(tip)+'</strong>'+
        (s.reason?'':'<strong>'+iconImg(17201,'mc-inline',true)+'闪光刺刺耳皮丘 · '+position(s.shiny)+'</strong><span>闪光目标按闪光皮卡丘亲代计算</span><small>从下颗蛋起算，含排队占位，仅计已有果效。无需放亲本即可试算，实际产蛋仍需满足游戏条件。</small>')+
        (s.stock.length||s.owned?'<span>'+esc([s.stock.length?'现有蛋位 '+s.stock.join('、'):'',s.owned?'已持有，再孵出会转家族经验':''].filter(Boolean).join(' · '))+'</span>':'')+'</div>'+
        '<div class="pg-metrics">'+stats+'</div><p class="pg-note">位置按当前培育屋顺序，★ 表示闪光亲本。四列为亲本和靛莓果组合试算，排队蛋不由亲本产出。实际以服务器判定为准。</p>'+
        '<div class="egg-list"><table><thead><tr><th>第几枚</th><th>亲本位置</th>'+heads+'</tr></thead><tbody>'+html+'</tbody></table></div>';
    }
    async function loadEggs() {
      const id = ++eggSeq, save = readSave(), sig = signature(save);
      eggSignature = sig;
      $('egg-body').replaceChildren();
      try {
        $('egg-status').textContent = '正在读取培育屋…';
        const result = await query('eggs',save,{});
        if (id!==eggSeq || identity(readSave())!==identity(save)) return;
        showEggs(result);
      } catch (e) { if (id===eggSeq) $('egg-status').textContent = e.message; }
    }
    $('egg-refresh').onclick = loadEggs;

    function showTower(d) {
      twLastData = d;
      const monIcon = id => iconImg ? iconImg(id, 'tw-egg-sprite', true) : '';
      const regName = r => regions[r] || r || '';
      const eggCard = (item, badge, extra = '') =>
        '<div class="tw-egg-card' + (extra ? ' ' + extra : '') + '">' +
          monIcon(item.id) +
          '<div class="tw-egg-info">' +
            '<strong>★ ' + esc(item.name) + '</strong>' +
            '<small>#' + esc(item.id) + (item.region ? ' · ' + esc(regName(item.region)) : '') + ' · 池内 ' + item.poolSize + ' 种</small>' +
          '</div>' +
          '<span class="tw-egg-badge">' + esc(badge) + '</span>' +
        '</div>';

      $('tw-status').textContent =
        '本周 ' + d.week + ' · 最高 F' + (d.bestFloor || 0) + '（历史 F' + (d.topFloor || 0) + '） · ' +
        d.poolTier + '（' + d.poolSize + ' 种）' +
        (d.waiting.length ? ' · 待开启 ' + d.waiting.length + ' 枚' : '') +
        (!d.unlocked ? ' · 对战塔尚未解锁（需先通关丰缘联盟）' : '');

      const parts = [];
      if (twCloudOnline) {
        parts.push('<div class="pg-warn">当前处于联网模式：实际开蛋时游戏会向服务器请求随机抽取（从下方当前候选池内选出）。以下单只结果为本地固定序列预测，候选池与游戏规则完全一致。</div>');
      } else {
        parts.push('<div class="pg-note">按游戏内置规则 <code>fixedRoll("tower", 周日期:层数)</code> 与当前候选池计算；若联网游玩，开蛋由服务器从下方候选池内抽取。解锁新异色图鉴会改变候选池与结果。</div>');
      }

      if (d.waiting.length) {
        parts.push('<div class="tw-sec-h">待开启的对战塔异色蛋（按队列顺序）</div>');
        parts.push('<div class="tw-egg-grid">' + d.waiting.map((w, i) =>
          eggCard({ ...w, region: (regName(w.region) ? regName(w.region) + ' · ' : '') + w.w }, '#' + (i + 1) + ' · F' + w.f, 'is-wait')
        ).join('') + '</div>');
      } else {
        parts.push('<div class="pg-pick"><b>待开启的异色蛋</b><strong>暂无库存</strong><span>达到对战塔 ' + d.eggFloors.map(f => 'F' + f).join(' / ') + ' 层可获得异色蛋</span></div>');
      }

      const weekLabels = ['本周', '下周', '第 3 周', '第 4 周'];
      for (const wk of d.weeks) {
        parts.push('<div class="tw-sec-h">' + esc(weekLabels[wk.offset] || ('+' + wk.offset + ' 周')) + ' · ' + esc(wk.week) + '</div>');
        parts.push('<div class="tw-egg-grid">' + wk.eggs.map(e => {
          const st = e.inBag ? 'F' + e.f + ' · 待开启' : (e.opened ? 'F' + e.f + ' · 已领取' : 'F' + e.f + ' · 达标可得');
          const cls = e.inBag ? 'is-wait' : (e.opened ? 'is-done' : '');
          return eggCard(e, st, cls);
        }).join('') + '</div>');
      }

      const q = twPoolQuery.trim().toLowerCase();
      const filteredPool = (d.pool || []).filter(p => !q || String(p.id).includes(q) || p.name.toLowerCase().includes(q) || regName(p.region).toLowerCase().includes(q));
      const poolHtml = '<details class="tw-pool-fold"' + (q ? ' open' : '') + '>' +
        '<summary>当前候选池（' + d.poolSize + ' 种 · ' + esc(d.poolTier) + '）</summary>' +
        '<div class="pg-line tw-pool-bar"><input type="search" id="pg-tw-pool-q" value="' + esc(twPoolQuery) + '" placeholder="筛选候选宝可梦 / 编号 / 地区"></div>' +
        '<div class="tw-pool-grid">' + (filteredPool.map(p =>
          '<span class="tw-pool-chip" title="' + esc(p.name + ' #' + p.id + ' · ' + regName(p.region)) + '">' +
            (iconImg ? iconImg(p.id, 'tw-pool-ic', true) : '') + '<span>' + esc(p.name) + '</span>' +
          '</span>'
        ).join('') || '<span class="pg-note">没有匹配的候选宝可梦</span>') + '</div></details>';
      parts.push(poolHtml);

      $('tw-body').innerHTML = parts.join('');
      const qInput = $('tw-pool-q');
      if (qInput) {
        qInput.oninput = () => {
          twPoolQuery = qInput.value || '';
          const pos = qInput.selectionStart;
          showTower(twLastData);
          const next = $('tw-pool-q');
          if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
        };
      }
    }

    async function loadTower() {
      const id = ++twSeq, save = readSave(), sig = towerSig(save);
      twSignature = sig;
      $('tw-body').replaceChildren();
      try {
        $('tw-status').textContent = '正在计算对战塔异色蛋…';
        let result = await root.PCPMine?.towerEggs?.().catch(() => null);
        if (!result?.ok) {
          const [fallback, cs] = await Promise.all([
            query('towerEggs', save, {}),
            root.PCPMine?.cloudState?.().catch(() => null)
          ]);
          result = fallback;
          twCloudOnline = !!cs?.eggServer;
        } else {
          twCloudOnline = !!result.eggServer;
        }
        if (id !== twSeq || identity(readSave()) !== identity(save)) return;
        showTower(result);
      } catch (e) { if (id === twSeq) $('tw-status').textContent = e.message; }
    }
    $('tw-refresh').onclick = loadTower;

    const mon = () => data?.mons[$('mon').value];
    const option = (value,name) => '<option value="' + esc(value) + '">' + esc(name) + '</option>';
    function mons(preferred) {
      const query = $('search').value.trim().toLowerCase();
      const list = data.mons.map((m,i) => ({...m,i})).filter(m =>
        String(m.id).includes(query) || m.name.toLowerCase().includes(query));
      $('mon').innerHTML = list.map(m => option(m.i,(m.buddy ? '伙伴 · ' : '') + m.name + (m.shiny?' ★':'') +
        ' · ' + m.rank + '阶 Lv.' + m.level)).join('');
      const selected = list.find(m=>m.uid===preferred) || list.find(m=>m.buddy);
      if (selected) $('mon').value = selected.i;
      if (!list.length) $('mon').innerHTML = '<option value="">未找到成员</option>';
      showStart();
    }
    function showStart() {
      const actual = $('start').value==='actual', m = mon();
      const picker=$('mon');
      picker.previousElementSibling?.matches('.mc-inline')&&picker.previousElementSibling.remove();
      if(m)picker.insertAdjacentHTML('beforebegin',iconImg(m.id,'mc-inline',!!m.shiny));
      $('level-wrap').hidden = actual;
      $('start-note').textContent = actual && m ? m.rank + '阶 Lv.' + m.level + ' · 已有 ' + fmt(m.xp) + ' XP' : '';
    }
    const label = r => (regions[r.region] || r.region) + ' · ' + chapterName(r.ch);
    function settings() {
      return {active:$('active').checked, buddy:$('buddy').checked, buff:$('buff').checked};
    }
    function routes() {
      const current = $('route').value;
      const ranked = training.routes(data,settings());
      $('route').innerHTML = (ranked.length ? option('best','自动推荐 · 每只经验最高') : '') +
        option('manual','手填每只对手的实测经验') + ranked.map(r=>option(r.ch,label(r) + ' · ' + fmt(r.perKO) + '/只')).join('');
      if ([...$('route').options].some(o=>o.value===current)) $('route').value = current;
      $('custom-label').hidden = $('route').value!=='manual';
    }
    function fillStock(zero=false) {
      const items = [...data.candies,{key:'rare',stock:data.rare}];
      $('candies').innerHTML = items.map((c,i) => {
        const name = c.xp ? candyName[c.key] || c.name : '神奇';
        return '<label>' + globalThis.PCPTiles.item(c.xp?c.key:'rare-candy',name) + '<input aria-label="' + esc(name) + '糖果数量" id="pg-c' + i +
          '" type="number" min="0" max="10000000" value="' + (zero?0:c.stock) + '"><small>' +
          (c.xp ? fmt(c.xp) + ' XP' : '升 1 级') + '</small></label>';
      }).join('');
      stockLabel();
    }
    function stockLabel() {
      const controls = [...$('candies').querySelectorAll('input')];
      const rare = controls.pop().valueAsNumber;
      const count = controls.reduce((s,c)=>s+c.valueAsNumber,0);
      $('stock-label').innerHTML='糖果预算 · '+globalThis.PCPTiles.item('exp-candy-big','经验糖果')+' '+(count||0)+' 颗 · '+globalThis.PCPTiles.item('rare-candy','神奇糖果')+' '+(rare||0)+' 颗';
    }
    function invalidate() {
      clearTimeout(timer);
      $('results').textContent = '参数已更改，请重新计算。';
    }
    function drawPlan() {
      const current = mon();
      if (!current) throw Error('请先选择进阶对象。');
      const actual = $('start').value==='actual';
      const start = actual ? current : {...current,level:$('level').valueAsNumber,rank:0,xp:0,ko:0};
      const flags = settings(), ranking = training.routes(data,flags);
      const chosen = $('route').value;
      const r = chosen==='best' ? ranking[0] : ranking.find(item=>String(item.ch)===chosen);
      const perKO = r ? r.perKO : $('custom').valueAsNumber;
      const stock = data.candies.map((_,i)=>$('c'+i).valueAsNumber);
      const rare = $('c'+stock.length).valueAsNumber;
      const plan = training.calculate(data,start,{...flags,perKO,stock,rare});
      const noCandy = training.calculate(data,start,{...flags,perKO,stock:stock.map(()=>0),rare:0});
      const candy = used => used.map((n,i)=>n ? globalThis.PCPTiles.item(data.candies[i].key,candyName[data.candies[i].key] || data.candies[i].name) +
        '×' + fmt(n) : '').filter(Boolean).join('、');
      const title = r ? '<span'+globalThis.PCPTiles.scene(r.ch)+'>'+esc(label(r))+'</span>' : '按实测经验估算';
      const cap = start.cap<100 && plan.raw ? '<div class="pg-warn">当前上限 Lv.' + start.cap + '，需推进剧情解锁 Lv.100。以下按当前地区经验曲线预估，换区后请重算。</div>' : '';
      const stages=training.stagesFor(data,start,0);
      const rows=plan.rows.map((row,i)=>{
        const s=stages[i],fixed=candy(row.used),h=String(row.rank)+' 阶';
        const target='Lv.'+row.battleLevel;
        const progress=row.minLevelXP&&row.hits&&fixed?'，本级至少 '+fmt(row.minLevelXP)+' / '+fmt(row.levelCost)+' XP':'';
        const cutoff=Math.max(0,s.need[row.end]-row.fixed);
        const path=[];
        path.push('<b>对战</b> '+(row.hits?'从 Lv.'+row.from+' 刷到 '+target+progress+'（约 '+fmt(row.hits)+' 次击倒）':'跳过'));
        path.push('<b>'+globalThis.PCPTiles.item('exp-candy-big','固定经验糖')+'</b> '+(fixed?target+' 时使用 '+fixed+'，到 Lv.'+row.end+' · 共 '+fmt(row.fixed)+' XP':'本阶不使用'));
        path.push('<b>'+globalThis.PCPTiles.item('rare-candy','神奇糖果')+'</b> '+(row.rare?'从 Lv.'+row.end+' 开始逐颗吃 '+row.rare+' 颗，升到 Lv.100':'本阶不使用'));
        path.push('<strong>'+(row.rank<5?'满级后使用 '+(row.rank+1)+' 颗'+globalThis.PCPTiles.gems(current)+'升阶宝石，回到 Lv.5':'5 阶满级，完成')+'</strong>');
        return '<article class="hub-route"><strong>'+h+'　Lv.'+row.from+' → 100</strong><p>'+path.join('</p><p>')+'</p><small>本阶尚需 '+fmt(row.raw)+' XP，先从对战和伙伴累计至少 '+fmt(cutoff)+' XP。伙伴预计贡献 '+fmt(row.bonus)+' XP。</small></article>';
      }).join('');
      const alt = ranking.slice(0,5).map(route=>'<tr><td'+globalThis.PCPTiles.scene(route.ch)+'>' + esc(label(route)) + '</td><td>' +
        fmt(route.perKO) + '</td><td>' + fmt(route.perLap) + '</td></tr>').join('');
      const buddy = flags.buddy ? (r ? '伙伴 ×' + data.buddyMult + '，' : '') + '高等级每 ' + start.goal + ' 次击倒追加一次奖励，已按升级后的等级逐次计入。' : '未计入伙伴倍率和累计击倒奖励。';
      const extra = !r ? '手填值按实际单只经验使用，不再叠乘出战和伙伴倍率。请勿把累计奖励算进手填值。' :
        (flags.active ? '按全程出战 ×' + data.activeMult : '按全程在队未出战') + (flags.buff ? '，经验加成持续 ×' + data.buff : '') + '。';
      $('results').innerHTML = cap + '<div class="pg-pick"><b>' + title + '</b><strong>约 ' + fmt(plan.hits) + ' 次击倒</strong>' +
        '<span>平均 ' + fmt(perKO) + ' XP / 只' +
        (r ? ' · 约 ' + fmt(Math.ceil(plan.hits*r.battles/r.foes)) + ' 场 / ' + fmt(Math.ceil(plan.hits/r.foes)) + ' 轮' : '') +
        '<br>比不用糖果少 ' + fmt(noCandy.hits-plan.hits) + ' 次击倒</span></div>' +
        '<p>总需求 ' + fmt(plan.raw) + ' XP · 累计伙伴奖励约 ' + fmt(plan.bonus) + ' XP</p>' +
        '<p>预计用糖 ' + (candy(plan.used) || '无经验糖果') + ' · '+globalThis.PCPTiles.item('rare-candy','神奇')+'×' + fmt(plan.rare) + '</p>' +
        '<div class="pg-note">先对战，再用经验糖果，最后逐级用神奇糖果。击倒数按均值估算，实际以等级和本级经验为准，升阶会清空经验。</div>' +
        '<h3>各阶用糖时机</h3>'+rows+
        '<div class="pg-note">' + extra + buddy + '按当前预算比较分配方案，优先减少击倒数。未计入获取升阶宝石的时间。</div>' +
        (alt ? '<details><summary>经验最高的普通章节</summary><table><thead><tr><th>章节</th><th>每只 XP</th><th>每轮 XP</th></tr></thead><tbody>' + alt + '</tbody></table></details>' : '') +
        '<p class="pg-note">每章采样 3 轮普通冒险野怪、训练家和道馆，假设全胜。对手、速度、进化、限时增益和可通关性都会影响实测。精英、活动、对战塔与离线奖励不计入。' +
        (data.skipped ? '有 ' + data.skipped + ' 章缺少样本。' : '') + (data.linked?'跨区时仅列当前地区。':'') + '</p>';
    }
    function calculate() {
      if (!data) return;
      if (owner!==identity(readSave())) { clear(); return; }
      clearTimeout(timer);
      $('results').textContent = '正在比较路线与糖果分配…';
      timer = setTimeout(() => {
        try { drawPlan(); }
        catch(e) { $('results').textContent = e.message; }
      },15);
    }
    async function loadTraining() {
      squad.clear();
      const id = ++trainSeq, save = readSave(), selected = mon()?.uid;
      clearTimeout(timer);
      $('refresh').disabled = true;
      $('controls').hidden = true;
      $('results').replaceChildren();
      $('train-status').textContent = '正在读取升级曲线并采样已解锁章节…';
      try {
        const result = await query('training',save);
        if (id!==trainSeq || identity(save)!==identity(readSave())) return;
        data=result; owner=identity(save); snapshot=save;
        $('train-status').textContent = (regions[data.region] || '当前地区') + '经验曲线 · 已采样 ' + data.routes.length + ' 章。重读存档会恢复背包数量。';
        $('buff-label').hidden = !(data.buff>1);
        if (!(data.buff>1)) $('buff').checked = false;
        mons(selected); routes(); fillStock();
        $('controls').hidden = false;
        squad.load(data,save);
        calculate();
      } catch (e) { if (id===trainSeq) { data=null; $('train-status').textContent = e.message; } }
      finally { if (id===trainSeq) $('refresh').disabled=false; }
    }
    $('controls').addEventListener('input',e=>{
      if (e.target===$('search')) mons(mon()?.uid);
      if ($('candies').contains(e.target)) stockLabel();
      invalidate();
    });
    $('controls').addEventListener('change',e=>{
      if (e.target===$('start') || e.target===$('mon')) showStart();
      if (e.target===$('route') || e.target.type==='checkbox') routes();
    });
    $('refresh').onclick = loadTraining;
    $('inventory').onclick = () => { fillStock(); invalidate(); };
    $('none').onclick = () => { fillStock(true); invalidate(); };
    $('plan').onclick = calculate;
    return {
      clear,
      open(name) {
        if (name==='eggs') loadEggs();
        if (name==='tower') loadTower();
        if (name==='training' && !$('refresh').disabled && (!data || owner!==identity(readSave()))) loadTraining();
      },
      poll(save,name) {
        if (name==='eggs' && eggSignature!==signature(save)) loadEggs();
        if (name==='tower' && twSignature!==towerSig(save)) loadTower();
        if (name==='training' && data && snapshot!==save && !$('refresh').disabled) {
          const m=mon(), now=m && save.mons?.find(n=>n.uid===m.uid);
          if (m && (!now || now.level!==m.level || (now.xp||0)!==m.xp || (now.rank||0)!==m.rank || save.buddy?.uid!==snapshot.buddy?.uid || save.adv?.unlocked!==snapshot.adv?.unlocked ||
              data.candies.some(c=>(save.items?.[c.key]||0)!==c.stock) || (save.items?.['rare-candy']||0)!==data.rare)) {
            $('train-status').textContent = '进度或库存已变化。当前为之前的试算，点“重读存档”更新。';
          }
          snapshot=save;
        }
      }
    };
  }
  root.PCPGrowthPanel = Object.freeze({html,mount});
})(globalThis);
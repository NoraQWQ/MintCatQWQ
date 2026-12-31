/* Read-only Friends & Daily Gifts inspector mounted in the panel. */
(function (root) {
  'use strict';
  const html = `
  <div class="pcp-body pcp-growth" id="pcp-friends" hidden>
    <div class="pg-scroll">
      <div class="fr-head-row">
        <div class="fr-head-title">
          <img class="fr-head-ic" alt="">
          <div>
            <b>好友与每日礼物</b>
            <small id="pcp-fr-sub">正在读取好友礼物状态…</small>
          </div>
        </div>
        <button type="button" id="pcp-fr-refresh">刷新好友</button>
      </div>
      <div id="pcp-fr-status" class="pg-note" role="status"></div>
      <div id="pcp-fr-cards" class="fr-cards"></div>
      <div class="fr-tools">
        <input type="search" id="pcp-fr-search" placeholder="搜索好友昵称 / 备注 / #编号" aria-label="搜索好友">
      </div>
      <div id="pcp-fr-filters" class="fr-filters" role="group" aria-label="按礼物状态筛选"></div>
      <div id="pcp-fr-list"></div>
      <div class="pg-note">每日礼物于巴黎时间 00:00 重置。点一次「全部发送」会给当时可送的所有好友发出礼物，对方次日收到。如果某位好友今天还没回礼、尚未领取你发出的礼物，或是在你今天全发后才新加的好友，都能在这里直接按状态筛选核对。本模块只读取好友状态，不会代为发送、领取或删除好友。</div>
    </div>
  </div>`;

  function fmtReset(mins) {
    if (!Number.isFinite(mins) || mins <= 0) return '即将重置';
    const h = Math.floor(mins / 60), m = mins % 60;
    return h ? h + ' 小时 ' + String(m).padStart(2, '0') + ' 分后重置' : m + ' 分钟后重置';
  }

  function fmtSeen(iso) {
    if (!iso) return '从未上线';
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return '—';
    const hrs = (Date.now() - ts) / 3600000;
    if (hrs < 0.05) return '刚刚在线';
    if (hrs < 1) return Math.max(1, Math.floor(hrs * 60)) + ' 分钟前';
    if (hrs < 24) return Math.floor(hrs) + ' 小时前';
    return Math.floor(hrs / 24) + ' 天前';
  }

  function mount({ readSave, esc }) {
    const panel = document.getElementById('pcp-friends');
    const subEl = document.getElementById('pcp-fr-sub');
    const statusEl = document.getElementById('pcp-fr-status');
    const cardsEl = document.getElementById('pcp-fr-cards');
    const searchEl = document.getElementById('pcp-fr-search');
    const filtersEl = document.getElementById('pcp-fr-filters');
    const listEl = document.getElementById('pcp-fr-list');
    const refreshBtn = document.getElementById('pcp-fr-refresh');
    const headIc = panel.querySelector('.fr-head-ic');
    if (headIc) headIc.src = chrome.runtime.getURL('icons/heart-mail.png');

    let data = null, busy = false, filter = 'issue', query = '', seq = 0;

    const isNoReceive = f => !f.gin && !f.gsoon; // 对方没送（既无待领，也无明天送达）
    const isNotSent = f => !f.gday;              // 我这边今天还没发出去
    const isPendingOut = f => !!f.gout;          // 我发出的礼物对方待领 / 在途
    const isIssue = f => isNoReceive(f) || isNotSent(f) || f.gin;

    function issueWeight(f) {
      let w = 0;
      if (isNotSent(f)) w += 40;
      if (isNoReceive(f)) w += 30;
      if (f.gin) w += 20;
      if (isPendingOut(f)) w += 10;
      return w;
    }

    function filterList(friends) {
      const q = query.trim().toLowerCase();
      return friends.filter(f => {
        if (filter === 'issue' && !isIssue(f)) return false;
        if (filter === 'no_receive' && !isNoReceive(f)) return false;
        if (filter === 'not_sent' && !isNotSent(f)) return false;
        if (filter === 'gout' && !isPendingOut(f)) return false;
        if (filter === 'gin' && !f.gin) return false;
        if (filter === 'gsoon' && !f.gsoon) return false;
        if (q) {
          const hay = (f.name + '#' + f.tag + ' ' + (f.note || '')).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).sort((a, b) =>
        issueWeight(b) - issueWeight(a) ||
        (Number(b.gin) - Number(a.gin)) ||
        (Number(isNoReceive(b)) - Number(isNoReceive(a))) ||
        (Number(isNotSent(b)) - Number(isNotSent(a))) ||
        (b.pts - a.pts) ||
        a.name.localeCompare(b.name, 'zh-Hans')
      );
    }

    function render() {
      if (!data) return;
      if (data.error) {
        subEl.textContent = '暂未读取到好友数据';
        statusEl.textContent = data.error;
        cardsEl.replaceChildren();
        filtersEl.replaceChildren();
        listEl.innerHTML = '<div class="pcp-empty">' + esc(data.error) + '</div>';
        return;
      }
      if (!data.signedIn) {
        subEl.textContent = '未登录游戏账号';
        statusEl.textContent = '好友与每日礼物需要登录游戏账号后才会加载。';
        cardsEl.replaceChildren();
        filtersEl.replaceChildren();
        listEl.innerHTML = '<div class="pcp-empty">当前未登录在线账号，无法读取好友列表。</div>';
        return;
      }
      const friends = data.friends || [];
      if (!data.loaded && !friends.length) {
        subEl.textContent = '游戏尚未载入好友列表';
        statusEl.textContent = '点右上角「刷新好友」拉取，或先打开一次游戏里的「好友」页面。';
        cardsEl.replaceChildren();
        filtersEl.replaceChildren();
        listEl.innerHTML = '<div class="pcp-empty">好友列表尚未加载。点击「刷新好友」即可同步。</div>';
        return;
      }

      const noReceiveN = friends.filter(isNoReceive).length;
      const notSentN = friends.filter(isNotSent).length;
      const goutN = friends.filter(isPendingOut).length;
      const ginFriends = friends.filter(f => f.gin);
      const ginTotal = ginFriends.reduce((s, f) => s + (f.gn || 1), 0);
      const gsoonN = friends.filter(f => f.gsoon).length;
      const issueN = friends.filter(isIssue).length;

      const sendSummary = data.sentToday
        ? (notSentN ? '今日已用完群发 · ' + notSentN + ' 位未发（明日可发）' : '今日礼物已全部发出')
        : (notSentN ? '今日还有 ' + notSentN + ' 位可发送' : '今日无需补发');
      subEl.textContent = '共 ' + friends.length + ' 位好友 · ' + sendSummary + ' · ' + fmtReset(data.resetMins);

      const notes = [];
      if (data.refreshErr) notes.push('刷新提示：' + data.refreshErr);
      if (data.incomingReqs) notes.push('有 ' + data.incomingReqs + ' 条待处理好友申请');
      if (data.sentToday && notSentN > 0) {
        notes.push('今天已点过群发，以下 ' + notSentN + ' 位未发送好友需等巴黎时间 00:00 后再发。');
      } else if (!data.sentToday && notSentN === 0 && friends.length > 0 && goutN > 0) {
        notes.push('当前全部好友都已有待收/已发记录，需等对方领取或明日重置后再送。');
      }
      statusEl.textContent = notes.join(' · ');

      const cards = [
        { k: 'no_receive', label: '对方未送', n: noReceiveN, sub: noReceiveN ? '今日尚未回礼' : '全员已送', cls: noReceiveN ? 'is-warn' : 'is-good' },
        { k: 'not_sent', label: '今日未发', n: notSentN, sub: data.sentToday ? '明日重置后可发' : (notSentN ? '当前可发' : '均已发送'), cls: notSentN ? 'is-warn' : '' },
        { k: 'gin', label: '可领取', n: ginTotal, sub: ginFriends.length ? ginFriends.length + ' 位好友送达' : '暂无待领', cls: ginTotal ? 'is-gold' : '' },
        { k: 'gsoon', label: '明天送达', n: gsoonN, sub: gsoonN ? '对方今日已送' : '暂无明天送达', cls: gsoonN ? 'is-accent' : '' }
      ];
      cardsEl.innerHTML = cards.map(c =>
        '<button type="button" class="fr-card ' + c.cls + '" data-fr-filter="' + c.k + '" aria-pressed="' + (filter === c.k) + '">' +
          '<span>' + esc(c.label) + '</span><strong>' + c.n + '</strong><small>' + esc(c.sub) + '</small>' +
        '</button>'
      ).join('');

      const filterDefs = [
        ['issue', '需关注 (' + issueN + ')'],
        ['no_receive', '对方未送 (' + noReceiveN + ')'],
        ['not_sent', '今日未发 (' + notSentN + ')'],
        ['gout', '已发待领 (' + goutN + ')'],
        ['gin', '可领取 (' + ginFriends.length + ')'],
        ['gsoon', '明天送达 (' + gsoonN + ')'],
        ['all', '全部 (' + friends.length + ')']
      ];
      filtersEl.innerHTML = filterDefs.map(([k, label]) =>
        '<button type="button" data-fr-filter="' + k + '" aria-pressed="' + (filter === k) + '">' + esc(label) + '</button>'
      ).join('');

      const shown = filterList(friends);
      if (!friends.length) {
        listEl.innerHTML = '<div class="pcp-empty">当前还没有已添加的好友。</div>';
        return;
      }
      if (!shown.length) {
        const emptyText = filter === 'issue'
          ? '太棒了！所有好友今天都已互送礼物，没有漏领或未送。'
          : '当前筛选条件下没有匹配的好友。';
        listEl.innerHTML = '<div class="pcp-empty">' + esc(emptyText) + '</div>';
        return;
      }

      const lvNames = data.levelNames || ['好朋友', '超级朋友', '极好朋友', '最好的朋友'];
      const ballUrl = chrome.runtime.getURL('icons/friend-ball.png');
      listEl.innerHTML = '<div class="fr-rows">' + shown.map(f => {
        const lvName = f.level > 0 ? (lvNames[f.level - 1] || ('Lv.' + f.level)) : '新好友';
        const ptsText = f.nextTarget != null ? (f.pts + '/' + f.nextTarget) : (f.pts + ' (满级)');

        let outBadge;
        if (!f.gday) {
          outBadge = data.sentToday
            ? '<span class="fr-tag warn" title="你今天已经用过每日群发，需等巴黎时间明天 00:00 后再发">我→TA：未发（明日可发）</span>'
            : '<span class="fr-tag warn" title="今天尚未向这位好友发出礼物">我→TA：未发送</span>';
        } else if (f.gout) {
          outBadge = '<span class="fr-tag info" title="你已发出礼物，对方尚未领取或待次日送达">我→TA：已发待领</span>';
        } else {
          outBadge = '<span class="fr-tag ok" title="今天已发送礼物">我→TA：已发送</span>';
        }

        let inBadge;
        if (f.gin) {
          inBadge = '<span class="fr-tag gold" title="对方送来的礼物已到账，可在游戏好友页领取">TA→我：可领 ×' + f.gn + '</span>';
        } else if (f.gsoon) {
          inBadge = '<span class="fr-tag ok" title="对方今天已经发出礼物，巴黎时间明天 00:00 送达">TA→我：明天送达</span>';
        } else {
          inBadge = '<span class="fr-tag bad" title="对方今天还没有给你送礼物">TA→我：未送礼物</span>';
        }

        const rowCls = (isNoReceive(f) || isNotSent(f)) ? 'fr-item is-alert' : (f.gin ? 'fr-item is-ready' : 'fr-item');
        return '<article class="' + rowCls + '">' +
          '<div class="fr-item-top">' +
            '<div class="fr-who"><strong>' + esc(f.name) + '</strong>' +
              (f.tag ? '<small class="fr-tag-id">#' + esc(f.tag) + '</small>' : '') +
              (f.note ? '<span class="fr-note-chip" title="游戏内备注">' + esc(f.note) + '</span>' : '') +
            '</div>' +
            '<span class="fr-lv-pill">♥ ' + esc(lvName) + ' · ' + esc(ptsText) + '</span>' +
          '</div>' +
          '<div class="fr-badges">' + outBadge + inBadge + '</div>' +
          '<div class="fr-meta-line">' +
            '<span>上线：' + esc(fmtSeen(f.seen)) + '</span>' +
            (f.lendCount ? '<span><img class="fr-mini-ic" src="' + ballUrl + '" alt=""> 借出 ' + f.lendCount + ' 只</span>' : '<span>未设置借出</span>') +
          '</div>' +
        '</article>';
      }).join('') + '</div>';
    }

    let previousList;
    async function load(forceRefresh = false) {
      if (busy && !forceRefresh) return;
      const ticket = ++seq;
      busy = true;
      refreshBtn.disabled = true;
      if (forceRefresh) statusEl.textContent = '正在从游戏同步好友列表…';
      try {
        const res = await root.PCPMine?.friends?.({ refresh: !!forceRefresh });
        if (ticket !== seq) return;
        data = res || { error: '暂未连接到游戏页，请刷新游戏后重试。' };
        // Auto-trigger a single server refresh if signed in but list not loaded yet
        if (!forceRefresh && data.ok && data.signedIn && !data.loaded && !data.friends?.length) {
          const res2 = await root.PCPMine?.friends?.({ refresh: true });
          if (ticket !== seq) return;
          if (res2) data = res2;
        }
        const key=JSON.stringify(data,(k,v)=>k==='now'?undefined:v);
        if(forceRefresh||key!==previousList)render();
        previousList=key;
      } catch (err) {
        previousList=null;
        if (ticket === seq) {
          data = { error: err?.message || '读取好友数据失败。' };
          render();
        }
      } finally {
        if (ticket === seq) {
          busy = false;
          refreshBtn.disabled = false;
        }
      }
    }

    panel.addEventListener('click', e => {
      const btn = e.target.closest('[data-fr-filter]');
      if (!btn) return;
      const next = btn.dataset.frFilter;
      if (next === filter && btn.classList.contains('fr-card')) filter = 'all';
      else filter = next;
      render();
    });
    searchEl.addEventListener('input', () => {
      query = searchEl.value || '';
      render();
    });
    refreshBtn.onclick = () => { void load(true); };

    return {
      open() { void load(false); },
      refresh() { if (!panel.hidden && !busy) void load(false); },
      clear() { data = null; listEl.replaceChildren(); cardsEl.replaceChildren(); }
    };
  }

  root.PCPFriends = Object.freeze({ html, mount });
})(globalThis);

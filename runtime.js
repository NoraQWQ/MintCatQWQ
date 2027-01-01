/* Loaded in the extension's isolated world before content.js. */
(function (root) {
  'use strict';

  // Only cache the most recent value, including a failed parse. Never write game data.
  function createSaveReader(getRaw) {
    let previous, value = null;
    return function readSave() {
      let raw;
      try { raw = getRaw(); } catch { raw = null; }
      if (raw === previous) return value;
      previous = raw;
      value = null;
      if (raw) {
        try {
          const save = JSON.parse(raw);
          if (save && save.adv && typeof save.adv === 'object') value = save;
        } catch { /* A later valid write will be parsed as usual. */ }
      }
      return value;
    };
  }

  // At most one job is running and one (the newest request) is waiting.
  function latestTask() {
    let current = 0, pending, active = false;
    async function run(job) {
      pending = job;
      ++current;
      if (active) return;
      active = true;
      try {
        while (pending) {
          const work = pending, id = current;
          pending = null;
          await work(() => current === id);
        }
      } finally {
        active = false;
      }
    }
    return {
      run,
      cancel() { ++current; pending = null; },
      get busy() { return active; }
    };
  }

  function createEngineClient(setStatus) {
    if(chrome.runtime.scriptEngine)return chrome.runtime.scriptEngine.client();
    let frame, booting, ready, seq = 0, gameBuild = '';
    const waiting = new Map();

    window.addEventListener('message', event => {
      if (!frame || event.source !== frame.contentWindow || event.origin !== 'null') return;
      const msg = event.data;
      if (!msg || msg.pcc !== 1) return;
      if (msg.type === 'ready') { if (ready) ready(); return; }
      const item = waiting.get(msg.id);
      if (!item) return;
      if (item.type === 'boot' ? !['booted','bootfail'].includes(msg.type) : item.type !== msg.type) return;
      waiting.delete(msg.id);
      clearTimeout(item.timer);
      item.resolve(msg);
    });

    function ensureFrame() {
      if (frame && frame.isConnected) return;
      return new Promise((resolve, reject) => {
        frame = document.createElement('iframe');
        frame.id = 'pcp-engine-frame';
        frame.hidden = true;
        frame.setAttribute('aria-hidden', 'true');
        frame.setAttribute('tabindex', '-1');
        if(chrome.runtime.ios)frame.setAttribute('sandbox','allow-scripts');
        frame.src = chrome.runtime.getURL('engine/engine.html');
        const timer = setTimeout(() => {
          frame.remove();
          frame = ready = null;
          reject(new Error('沙盒页面没有响应'));
        }, 8000);
        ready = () => { clearTimeout(timer); ready = null; resolve(); };
        (document.body || document.documentElement).appendChild(frame);
      });
    }

    function call(type, payload, timeoutMs = 20000) {
      return new Promise((resolve, reject) => {
        if (!frame || !frame.contentWindow) return reject(new Error('引擎未就绪'));
        const id = ++seq;
        const timer = setTimeout(() => {
          waiting.delete(id);
          reject(new Error('引擎响应超时'));
        }, timeoutMs);
        waiting.set(id, { type, resolve, timer });
        try {
          // The extension sandbox document has an opaque origin.
          frame.contentWindow.postMessage({ ...payload, pcc: 1, type, id }, '*');
        } catch (err) {
          waiting.delete(id);
          clearTimeout(timer);
          reject(err);
        }
      });
    }

    async function start() {
      await ensureFrame();
      const {src,lang,build}=await globalThis.PCPLocal.rules();
      gameBuild=build;
      setStatus('正在启动离线引擎…');
      var res = await call('boot', { src: src, lang: lang }, 120000);
      if (res.type !== 'booted') throw new Error(res.error || '引擎启动失败');
      return gameBuild;
    }

    function boot() {
      if (!booting || !frame?.isConnected) {
        booting = start().catch(error => { booting = null; throw error; });
      }
      return booting;
    }
    return { boot, call };
  }

  // Only current-chapter nodes move with the player's progress. Every chapter
  // must still be reachable before the same global countdown expires.
  function planTiming(plan, summary) {
    const same = plan && summary?.ok && summary.chapter === plan.chapter;
    const delta = same ? Math.max(0, summary.wildN - plan.wildN) : 0;
    const distance = plan?.distance == null ? null : Math.max(0, plan.distance - delta);
    function remaining(row) {
      return same && row.ch === plan.chapter ? Math.max(0, row.r - delta) : row.r;
    }
    function visible(row, showLate = false) {
      const n = remaining(row);
      return n > 0 && (showLate || distance == null || n <= distance);
    }
    return { distance, remaining, visible };
  }

  function activeFruit(save, slot, now = Date.now()) {
    const buff = save?.buffs?.[slot];
    return buff?.until > now && !(buff.side === 'from' && save.link?.side === 'to') ? buff : null;
  }
  function captureFruit(c, save, summary, now = Date.now()) {
    const buff = activeFruit(save, 'capture', now);
    if (buff?.key === 'golden-razz-berry') return '金莓';
    if (buff?.key === 'razz-berry' && Math.pow(c.base * (summary?.razzMult || 1), 0.25) > c.maxRoll) return '普通蔓莓果';
    return '';
  }

  // The chapter entry count is unrelated to the live wild encounter countdown.
  function trackShiny(m, wildN, save, summary, now = Date.now()) {
    const remain = Number.isSafeInteger(wildN) ? Math.max(0, m.index - wildN + 1) : null;
    const rate = summary?.regionRates?.[m.region];
    const checked = Number.isFinite(rate) && Number.isFinite(m.roll);
    const invalid = wildN == null || wildN < m.baseN ||
      (checked && m.roll >= Math.min(1, rate * (m.berry ? summary.berryMult : 1)));
    const star = checked ? m.roll >= rate : m.needsStar;
    const required = [], actions = [], details = [];
    const near = !invalid && remain > 0 && remain <= 50;
    function fruit(slot, id, label) {
      const buff = activeFruit(save, slot, now);
      const active = slot === 'capture' ? captureFruit(m.capture, save, summary, now) : buff?.key === id ? label : '';
      required.push(active || label);
      if (active) {
        details.push(active + '已生效，剩 ' + Math.ceil((buff.until - now) / 60000) + ' 分');
      } else {
        const stock = Number(save?.items?.[id]) || 0;
        const text = stock > 0 ? '请吃' + label : label + '缺货';
        details.push(stock > 0 ? text + '（库存 ' + stock + '）' : text);
        if (near && !m.legacy) actions.push(text);
      }
    }
    if (star) fruit('shiny', 'starf-berry', '星桃果');
    if (m.nanab === 'need') fruit('rare', 'nanab-berry', '蕉香果');
    const capture = m.capture;
    if (capture?.best === 'gold' && !capture.dup && summary?.room !== false) fruit('capture', 'golden-razz-berry', '金莓');
    let note = near ? details.join(' · ') : required.length ? '需要' + required.join('、') : '';
    if (capture?.dup || capture?.best === 'none' || summary?.room === false) {
      const reason = capture?.dup ? '异色已满仓' : summary?.room === false ? '电脑已满，请先腾出空间' : '金莓也无法捕获';
      note = reason + (note ? ' · ' + note : '');
    }
    if (m.nanab === 'unknown') note += (note ? ' · ' : '') + '蕉香果需求待核对';
    if (!note) note = '无需星桃果、蕉香果和金莓';
    if (m.legacy) note = '旧标记，请重新标记以核对用果';
    if (invalid) note = '预测已变化，请重新计算';
    if (remain === 0) note = '本次遭遇已到或已过';
    return { m, remain, invalid, note, alert: actions.join(' · ') };
  }

  root.PCPRuntime = Object.freeze({ createSaveReader, createEngineClient, latestTask, planTiming, trackShiny, activeFruit, captureFruit });
})(globalThis);

/* Local extension frame with a disposable worker. */
(function (root) {
  'use strict';
  const url = chrome.runtime.getURL('elite.html');
  const origin = chrome.runtime.ios ? location.origin : url.slice(0,url.lastIndexOf('/'));

  function createEliteClient(onProgress) {
    let frame, token, pending, ready = false, seq = 0;
    function finish(error, result) {
      if (!pending) return;
      const item = pending;
      pending = null;
      clearTimeout(item.timer);
      if (error) item.reject(error);
      else item.resolve(result);
    }
    function reset(reason = '已停止模拟。') {
      finish(new Error(reason));
      if (frame) {
        const blank = frame.cloneNode(false);
        blank.src = 'about:blank';
        frame.replaceWith(blank);
      }
      frame = token = null;
      ready = false;
    }
    window.addEventListener('message', event => {
      if (!pending || !frame || event.source !== frame.contentWindow || event.origin !== origin) return;
      const msg = event.data;
      if (msg?.type !== 'spider-elite-result' || msg.id !== pending.id || msg.token !== token) return;
      if (msg.progress != null) { onProgress(String(msg.progress)); return; }
      if (msg.error) finish(new Error(msg.error));
      else finish(null, msg.result);
    });

    function request(op, options) {
      if (pending) return Promise.reject(new Error('上一项操作尚未完成。'));
      return new Promise((resolve, reject) => {
        const id = 'pcc-el-' + (++seq);
        function timeout(ms) {
          return setTimeout(() => reset(op === 'run' ? '模拟超时，请减少候选后重试。' : '本地引擎连接超时，请重载。'), ms);
        }
        pending = { id, resolve, reject, timer:timeout(30000) };
        function send() {
          if (pending?.id !== id) return;
          ready = true;
          clearTimeout(pending.timer);
          pending.timer = timeout(op === 'run' ? 180000 : 32000);
          try {
            frame.contentWindow.postMessage({type:'spider-elite-request', id, token, op, options}, origin);
          } catch (error) { reset(error.message); }
        }
        if (ready) return send();
        try {
          const old = document.getElementById('pcp-el-frame');
          if (!old) throw new Error('本地引擎容器未就绪。');
          frame = old.cloneNode(false);
          token = crypto.randomUUID();
          frame.addEventListener('load', send, {once:true});
          frame.src = url;
          old.replaceWith(frame);
        } catch (error) { reset(error.message); }
      });
    }
    return {
      list(reload) {
        if (reload) reset();
        return request('list', {});
      },
      simulate(target, prepared) {
        const {mons, bonus} = prepared.payload;
        return request('run', {...target, mons, bonus});
      },
      reset
    };
  }
  root.PCPElite = Object.freeze({createEliteClient});
})(globalThis);

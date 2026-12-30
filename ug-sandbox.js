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

    function bootGame(src) {
      return rt.bootGame(src, {
        lang: 'zh-Hans',
        userAgent: 'SpiderUGSandbox',
        requireStory: false,
        requireUnderground: true,
        slotName: '__ugSlot',
      });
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
      loaded = true;
      return { ok: true };
    }

    async function runSim(uids, themeKey, start, seed, withLoot = false) {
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
        const r = await UG.simulate(mons, UG.themeOf(themeKey), start, seed);
        const floors = Math.max(0, Math.floor(+r?.floors || 0));
        if (!withLoot) return floors;
        return rt.dayRewards(ns, r, start, undefined, true);
      } finally {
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

    return { bootGame, boot, loadSave, runSim };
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
        if (type === 'boot') {
          const data = runtime.boot(msg.src, msg.bundle);
          self.postMessage({ id, ok: true, data });
        } else if (type === 'sync') {
          const data = runtime.loadSave(msg.saveJson);
          self.postMessage({ id, ok: true, data });
        } else if (type === 'sim') {
          const res = await runtime.runSim(msg.uids, msg.themeKey, msg.start, msg.seed, !!msg.withLoot);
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

  const maxPoolWorkers = 8;
  const POOL_IDLE_MS = 300000;
  function targetWorkerCount() {
    const nav=globalThis.navigator,cores=Math.floor(Number(nav?.hardwareConcurrency)||1);
    const portable=nav?.maxTouchPoints>0||/Android|Mobile/i.test(nav?.userAgent||'');
    const memory=Number(nav?.deviceMemory);
    const limit=memory&&memory<=2?2:portable||memory&&memory<=4?4:maxPoolWorkers;
    return Math.max(1,Math.min(limit,cores-1));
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

  function callWorker(slot, payload, timeoutMs) {
    clearIdleTimer();
    return new Promise((resolve, reject) => {
      const id = ++workerSeq;
      const timer = setTimeout(() => {
        slot.pending.delete(id);
        reject(new Error('worker timeout'));
      }, timeoutMs);
      slot.pending.set(id, {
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
          slot.pending.delete(msg.id);
          if (msg.ok) cb.resolve(msg.data);
          else cb.reject(new Error(msg.error || 'worker error'));
        };
        worker.onerror = (err) => {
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

  const perfNow = () => (globalThis.performance && typeof performance.now === 'function' ? performance.now() : Date.now());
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
    let it,report,pump,paused=false,pausedAt=0,waited=0;
    function step(){
      if(paused)return;
      try{
        const next=it.next();
        if(!next.done){pump=setTimeout(step,0);return}
        next.value.ms=Math.max(0,next.value.ms-waited);
        postMessage({result:next.value});
      }catch{postMessage({failed:true})}
    }
    self.onmessage=({data})=>{
      if(data==='pause'){
        if(!paused&&report){
          clearTimeout(pump);paused=true;pausedAt=performance.now();
          try{
            const result=report();
            result.ms=Math.max(0,result.ms-waited);
            postMessage({p:{paused:true,result}});
          }catch{postMessage({failed:true})}
        }
      }else if(data==='resume'){
        if(paused){waited+=performance.now()-pausedAt;paused=false;step()}
      }else{
        it=search(data,{progress:p=>postMessage({p}),onPauseReport:fn=>{report=fn}});
        step();
      }
    };
  }
  function solveInWorker(problem, reply, progress) {
    runningProof?.();
    const source='('+proofWorker.toString()+')(('+globalThis.createMineSolver.toString()+')().search)';
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    let worker;
    try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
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
    if(type==='pause-proof'||type==='resume-proof'){runningProof?.control(type.split('-')[0]);return}
    if (type === 'cancel-proof') { runningProof?.(); return; }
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
      if (usePool && workers.length) {
        try {
          await Promise.all(workers.map((slot) => callWorker(slot, { type: 'sync', saveJson: msg.saveJson }, 15000)));
          scheduleIdleReclaim();
          reply(true, { ok: true, workers: workers.length });
        } catch (e) {
          reply(false, null, String(e?.message || e));
        }
        return;
      }
      localQueue = localQueue.then(() => {
        try {
          const res = localRuntime.loadSave(msg.saveJson);
          reply(true, { ...res, workers: 1 });
        } catch (e) {
          reply(false, null, String(e?.message || e));
        }
      });
      return;
    }
    if (type === 'sim') {
      if (usePool && workers.length) {
        dispatchSim({ type: 'sim', uids: msg.uids, themeKey: msg.themeKey, start: msg.start, seed: msg.seed, withLoot: !!msg.withLoot })
          .then((data) => reply(true, data))
          .catch((e) => reply(false, null, String(e?.message || e)));
        return;
      }
      localQueue = localQueue.then(async () => {
        try {
          await breathe();
          const res = await localRuntime.runSim(msg.uids, msg.themeKey, msg.start, msg.seed, !!msg.withLoot);
          reply(true, typeof res === 'object' && res !== null ? res : { floors: res });
        } catch (e) {
          reply(false, null, String(e?.message || e));
        }
      });
    }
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
    module.exports = { bootGame: localRuntime.bootGame, loadSave: localRuntime.loadSave, runSim: localRuntime.runSim };
  }
})();

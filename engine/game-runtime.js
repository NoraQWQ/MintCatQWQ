// Register the local module only on the dedicated offline sandbox page.
// Other contexts (including the static user script) initialize it normally.
(function(load){
  if(typeof document!=='undefined'&&document.currentScript?.hasAttribute('data-offline-module'))
    (globalThis.PCPWorkerParts=[]).push('('+load.toString()+')();');
  else load();
})(function(){
/* Shared isolated game-bundle runtime used by engine-core, ug-sandbox, and off-worker. */
function createPCPGameRuntime() {
  'use strict';

  const NULL_PROPS = new Set([
    'nextSibling', 'previousSibling', 'parentNode', 'parentElement', 'firstChild', 'lastChild',
    'firstElementChild', 'lastElementChild', 'nextElementSibling', 'previousElementSibling', 'offsetParent',
  ]);
  const NULL_CALLS = new Set(['nextNode', 'previousNode', 'closest']);

  const BUILTINS = [
    'Object', 'Function', 'Array', 'Number', 'Boolean', 'String', 'Symbol', 'BigInt', 'Date', 'Promise',
    'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'EvalError', 'ReferenceError', 'URIError',
    'JSON', 'Math', 'Intl', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView',
    'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array',
    'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
    'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'Proxy', 'Reflect',
    'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent',
    'encodeURI', 'decodeURI', 'escape', 'unescape', 'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder',
    'AbortController', 'AbortSignal', 'Blob', 'MessageChannel', 'EventTarget', 'structuredClone',
    'atob', 'btoa', 'crypto', 'Infinity', 'NaN', 'undefined',
  ];

  function makeStub() {
    const nil = () => null;
    const stub = new Proxy(function () {}, {
      get(_t, k) {
        if (k === Symbol.toPrimitive) return () => '';
        if (k === 'then' || k === 'catch' || k === 'finally') return undefined;
        if (k === Symbol.iterator) return function* () {};
        if (k === 'length' || k === 'size') return 0;
        if (k === 'hidden') return true;
        if (k === 'matches') return false;
        if (k === 'toString' || k === 'valueOf') return () => '';
        // The game reads template.content.firstElementChild while building its title screen.
        if (k === 'content') return { firstElementChild: templateRoot };
        if (NULL_PROPS.has(k)) return null;
        if (NULL_CALLS.has(k)) return nil;
        return stub;
      },
      apply: () => stub,
      construct: () => stub,
      set: () => true,
      has: () => true,
      deleteProperty: () => true,
    });
    // Give queried template children one parent, without creating cycles for tree walks.
    const child = new Proxy(stub, { get: (t, k) => (k === 'parentNode' ? stub : t[k]) });
    const templateRoot = new Proxy(stub, {
      get: (t, k) => (k === 'querySelector' ? () => child : t[k]),
    });
    return stub;
  }

  function makeCrypto(hostCrypto) {
    const randomBytes = (arr) => {
      if (hostCrypto && typeof hostCrypto.getRandomValues === 'function') {
        return hostCrypto.getRandomValues(arr);
      }
      for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
      return arr;
    };
    return {
      getRandomValues: randomBytes,
      randomUUID: () => {
        if (hostCrypto && typeof hostCrypto.randomUUID === 'function') return hostCrypto.randomUUID();
        const b = randomBytes(new Uint8Array(16));
        b[6] = (b[6] & 15) | 64;
        b[8] = (b[8] & 63) | 128;
        const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
        return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
      },
      subtle: hostCrypto ? hostCrypto.subtle : undefined,
    };
  }

  function makeEnv(real, opts) {
    const cfg = opts || {};
    const lang = cfg.lang || 'zh-Hans';
    const userAgent = cfg.userAgent || 'PCCPlanEngine';
    const stub = makeStub();
    const store = new Map();
    const state = { timers: false };
    const noop = () => 0;
    const ctor = function () { return stub; };
    const localStorage = {
      getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
      setItem: (k, v) => { store.set(String(k), String(v)); },
      removeItem: (k) => { store.delete(String(k)); },
      clear: () => { store.clear(); },
      key: (i) => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; },
    };
    const g = {};
    for (let i = 0; i < BUILTINS.length; i++) {
      const k = BUILTINS[i];
      if (real[k] !== undefined) g[k] = real[k];
    }
    if (cfg.mutable) {
      const BaseObject = real.Object;
      const SandboxObject = function Object(v) { return BaseObject(v); };
      SandboxObject.prototype = BaseObject.prototype;
      for (const k of BaseObject.getOwnPropertyNames(BaseObject)) {
        if (k === 'length' || k === 'name' || k === 'prototype') continue;
        SandboxObject[k] = BaseObject[k];
      }
      SandboxObject.freeze = (x) => x;
      SandboxObject.defineProperty = (target, key, desc) => {
        if (desc && desc.writable === false && desc.configurable === false && !('value' in desc) && !('get' in desc) && !('set' in desc)) {
          return target;
        }
        return BaseObject.defineProperty(target, key, desc);
      };
      g.Object = SandboxObject;
    }
    const rng = { fn: null };
    let stopClock = false;
    g.Math = Object.create(real.Math, {
      random: { value: function () { return rng.fn ? rng.fn() : real.Math.random(); } },
    });
    // Dedicated blob: workers may lack crypto.randomUUID; expose a full isolated interface.
    g.crypto = makeCrypto(real.crypto);
    Object.assign(g, {
      console: { log: noop, info: noop, debug: noop, warn: noop, error: noop, table: noop, group: noop, groupEnd: noop, trace: noop },
      document: stub, localStorage, sessionStorage: localStorage,
      navigator: { language: 'zh-CN', languages: ['zh-CN'], userAgent, onLine: false, maxTouchPoints: 0, clipboard: stub },
      location: {
        origin: 'https://pokecatch-online.app', href: 'https://pokecatch-online.app/', protocol: 'https:',
        host: 'pokecatch-online.app', hostname: 'pokecatch-online.app', pathname: '/', hash: '', search: '',
        reload: noop, replace: noop, assign: noop,
      },
      history: stub, screen: { width: 1280, height: 800, orientation: stub }, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
      setTimeout: (fn, ms, ...a) => {
        if (state.timers && !(ms > 0)) {
          Promise.resolve().then(() => { try { fn(...a); } catch {} });
        }
        return 0;
      },
      clearTimeout: noop, setInterval: noop, clearInterval: noop, requestAnimationFrame: noop, cancelAnimationFrame: noop,
      requestIdleCallback: noop, cancelIdleCallback: noop,
      queueMicrotask: (fn) => Promise.resolve().then(fn),
      performance: { now: () => (stopClock ? 1e18 : (real.performance ? real.performance.now() : Date.now())), mark: noop, measure: noop, getEntriesByType: () => [] },
      matchMedia: () => ({ matches: false, media: '', addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
      addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, postMessage: noop,
      fetch: () => new Promise(() => {}), XMLHttpRequest: ctor, WebSocket: ctor, EventSource: ctor, BroadcastChannel: ctor,
      Worker: undefined, SharedWorker: undefined, indexedDB: undefined, caches: undefined, Notification: undefined,
      visualViewport: undefined, alert: noop, confirm: () => false, prompt: () => null, open: noop, close: noop, focus: noop,
      blur: noop, scrollTo: noop, scroll: noop, scrollBy: noop, print: noop, getComputedStyle: () => stub, getSelection: () => stub,
      Image: ctor, Audio: ctor, AudioContext: undefined, webkitAudioContext: undefined, OffscreenCanvas: undefined, Path2D: ctor,
      ResizeObserver: ctor, MutationObserver: ctor, IntersectionObserver: ctor, PerformanceObserver: ctor, FileReader: ctor,
      DOMParser: ctor, XMLSerializer: ctor, FontFace: ctor,
      Node: function Node() {}, Element: function Element() {}, HTMLElement: function HTMLElement() {},
      HTMLImageElement: function HTMLImageElement() {}, HTMLCanvasElement: function HTMLCanvasElement() {},
      SVGElement: function SVGElement() {}, Event: function Event() {}, CustomEvent: function CustomEvent() {},
      KeyboardEvent: function KeyboardEvent() {}, PointerEvent: function PointerEvent() {}, File: function File() {},
      NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, CSS: { escape: (s) => String(s), supports: () => false },
      supabase: stub, onbeforeunload: null, isSecureContext: true,
      LANG_PICK: { pref: lang, lang, LANGS: ['fr', 'en', 'es', 'de', 'zh-Hans', 'zh-Hant', 'ko', 'ja'] },
      LANG_FILES: {}, ADMIN_FILES: [], I18N_DATA: {}, GAME_INTRO: '', CDN: 'https://pokecatch-online.app/',
      BUILD: 'sandbox', ONLINE: 0, SPREAD: 0, LEAVE: 0, SW_REG: undefined, BOOT_FAIL: noop,
      Theme: { PREFS: ['dark', 'light', 'auto'], pref: 'dark', resolved: () => 'dark', set: noop },
    });
    g.window = g.self = g.top = g.parent = g.frames = g.globalThis = g;
    return { g, store, state, stub, setRandom: (fn) => { rng.fn = fn || null; }, setBreak: (v) => { stopClock = !!v; } };
  }

  function runInEnv(env, code, slot, slotName) {
    const names = Object.keys(env.g);
    const fn = new Function(...names, slotName || '__pccSlot', code);
    return fn(...names.map((k) => env.g[k]), slot);
  }

  // Shared by the extension sandbox and the static user-script build.
  function prepareGameSource(src, slotName) {
    let code = String(src || '');
    let hooked = 0;
    // Recent bundles populate a plain module table before freezing it.
    // Keep a reference in this isolated copy without changing its lifecycle.
    const table = /\b(?:const|let|var)\s+([\w$]+)\s*=\s*(?=\{(?:[\w$]+:void 0,?)+\})/.exec(code.slice(0, 16384));
    if (table) {
      const pos = table.index + table[0].length;
      const fields = code.slice(pos, code.indexOf('}', pos) + 1);
      if (['Adventure','CONFIG','Game','Underground','STORY'].every(k => fields.includes(k + ':void 0'))) {
        code = code.slice(0, pos) + slotName + '.ns=' + code.slice(pos);
        hooked++;
      }
    }
    if (!hooked) code = code.replace(/__seal\s*:\s*function\s*\(\s*\)\s*\{/, () => {
      hooked++;
      return '__seal:function(){' + slotName + '.ns=this;return;';
    });
    if (!hooked) {
      let anchor = code.indexOf('get Adventure(){');
      if (anchor < 0) anchor = code.indexOf('get Game(){');
      if (anchor >= 0) {
        const head = code.slice(Math.max(0, anchor - 16384), anchor);
        let nsName = null, m;
        const re = /([A-Za-z_$][\w$]*)=\{get [A-Za-z_$][\w$]*\(\)\{/g;
        while ((m = re.exec(head))) nsName = m[1];
        if (nsName) {
          const tail = code.slice(anchor, anchor + 32768);
          const gt = /,([A-Za-z_$][\w$]*)=globalThis,/.exec(tail);
          if (gt) {
            const pos = anchor + gt.index;
            code = code.slice(0, pos) + ',' + gt[1] + '=(' + slotName + '.ns=' + nsName + ',globalThis),' + code.slice(pos + gt[0].length);
            hooked++;
          }
        }
      }
    }
    if (!hooked) throw new Error('无法识别游戏脚本模块入口');
    return code;
  }

  function bootGame(src, opts) {
    const cfg = opts || {};
    const real = typeof globalThis !== 'undefined' ? globalThis : self;
    const env = makeEnv(real, cfg);
    if (Number.isFinite(cfg.frozenAt)) {
      let instant = cfg.frozenAt;
      env.setNow = (n) => { instant = n; };
      env.g.Date = class extends real.Date {
        constructor(...args) { super(...(args.length ? args : [instant])); }
        static now() { return instant; }
      };
    }
    const slot = cfg.slot || { ns: null };
    const slotName = cfg.slotName || '__pccSlot';
    if (cfg.compiled) {
      cfg.compiled(env.g, slot);
      if (!slot.ns?.Game || !slot.ns.Adventure || !slot.ns.CONFIG || !slot.ns.STORY) throw Error('内置计算规则未就绪');
      return {ns:slot.ns,env,error:null};
    }
    const code = prepareGameSource(src,slotName);
    if (cfg.langSrc) {
      try { runInEnv(env, cfg.langSrc, slot, slotName); } catch {}
    }
    let error = null;
    try { runInEnv(env, code, slot, slotName); } catch (e) { error = e; }
    const ns = slot.ns;
    const needStory = cfg.requireStory !== false;
    const needUnder = !!cfg.requireUnderground;
    if (!ns || !ns.Game || !ns.Adventure || !ns.CONFIG || (needStory && !ns.STORY) || (needUnder && !ns.Underground)) {
      throw new Error('游戏副本启动失败' + (error ? '：' + (error.message || error) : ''));
    }
    return { ns, env, error };
  }

  // Match settlement's minimum elapsed ticks at the actual floor, including
  // the shorter walls at and beyond WALL_DEEP.FROM. at[] uses absolute floors.
  function checkedDepth(ns, r, from, cap) {
    const C = ns.CONFIG.UNDERGROUND, at = Array.isArray(r?.at) ? r.at : [];
    const top = Math.max(0, Math.min(Math.floor(+r?.floors || 0), C.FLOORS, at.length, cap ?? Infinity));
    const fastest = C.WALL_SLOW.indexOf(Math.min(...C.WALL_SLOW));
    const gap = f => Math.floor(C.FLOOR_EXTRA + ns.Underground.wallMs(fastest, from, f) / C.STEP_MS);
    let min = gap(from);
    for (let f = from; f <= top; f++) {
      if (f === C.WALL_DEEP?.FROM) min = gap(f);
      if (!(at[f - 1] - (f > from ? at[f - 2] : 0) >= min)) return f - 1;
    }
    return top;
  }
  function dayRewards(ns, r, from, cap, withTrace) {
    const floors = Math.max(0, Math.floor(+r.floors || 0));
    const G = ns.Game, C = ns.CONFIG.UNDERGROUND, U = G.S.under;
    const candies = ['exp-candy-s', 'exp-candy-m', 'exp-candy-xl', 'exp-candy-big', 'rare-candy'];
    const at = r.at || [];
    const depth = checkedDepth(ns, r, from, cap);
    const loot = Array(10).fill(0), mega = !!ns.Mega?.open?.();
    const supremeFloors = [];
    let other = 0, shards = 0;
    for (let f = from; f <= depth; f++) {
      for (const e of r.loot?.[f - 1] || []) {
        if (e.k === 'shards') { shards += Number(e.n) || 0; continue; }
        let i = -1;
        if (e.k === 'geode' || e.k === 'plate' && (U.plates?.[e.type] || ns.FORMS?.plateForm && (G.ownsAs?.(ns.FORMS.plateForm(e.type),false)??G.owns?.(ns.FORMS.plateForm(e.type))))) i = e.t;
        if (e.k === 'item') { const k = candies.indexOf(e.id); if (k >= 0) i = k + 5; }
        if (i >= 0 && i < 10 && (i !== 4 || mega)) { loot[i]++; if (i === 4) supremeFloors.push(f); }
        else if (e.k === 'item' || e.k === 'fossil' || e.k === 'plate') other++;
      }
    }
    const duration = (Math.max(r.end ?? 0, at.at(-1) ?? r.steps ?? 0) + 1) * C.STEP_MS;
    const out = {
      floors, depth, loot, other, shards, duration, supremeFloors,
      supreme: loot[4], legend: loot[3], invalid: !floors && r.steps > 200000,
    };
    if (withTrace) {
      const trace = [];
      for (let f = from; f <= depth; f += f < from + 4 ? 1 : 25) {
        const foe = r.foes?.[f - 1];
        trace.push([f, Number.isInteger(foe) ? foe : null, at[f - 1]]);
      }
      out.trace = trace;
    }
    return out;
  }

  // Read the supplied snapshot. Game.shinyGot may use the outer game's
  // save during sandbox(), and the Unown alphabet is separate from FORMS.
  function shinyDexIndex(ns, dex) {
    const sources = new Map();
    for (const [key, entry] of Object.entries(dex || {})) {
      if (entry === true || entry?.shiny > 0 || entry?.s > 0) sources.set(+key, +key);
    }
    const include = (base, id) => {
      if (!sources.has(base) && sources.get(id) === id) sources.set(base, id);
    };
    for (const f of ns.FORMS?.LIST || []) include(f.base, f.id);
    for (const id of ns.UNOWN?.ids || []) include(201, id);
    return sources;
  }

  function clone(value) {
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch {}
    }
    return JSON.parse(JSON.stringify(value));
  }

  return { makeStub, makeCrypto, makeEnv, prepareGameSource, runInEnv, bootGame, dayRewards, shinyDexIndex, clone };
}
if (typeof module === 'object' && module.exports) {
  module.exports = Object.assign(createPCPGameRuntime(), { createPCPGameRuntime });
} else {
  globalThis.createPCPGameRuntime = createPCPGameRuntime;
  globalThis.PCPGameRuntime = createPCPGameRuntime();
}

});

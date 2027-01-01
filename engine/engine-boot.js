/* Sandboxed engine. Keep one immutable plan snapshot across chapter requests. */
function createPCPEngineHandlers(window,engine) {
  'use strict';
  const api=window.PCCEngine;
  let snapshot=null;
  function plan(msg) {
    if (msg.planId == null) return api.plan(engine, msg.save, msg.opts);
    if (typeof msg.snapshot === 'string') snapshot = { id: msg.planId, raw: msg.snapshot };
    if (!snapshot || snapshot.id !== msg.planId) throw new Error('计算进度已失效，请重新计算。');
    try {
      return api.plan(engine, snapshot.raw, msg.opts);
    } finally {
      if (msg.last) snapshot = null;
    }
  }

  function yieldToBrowser() {
    return new Promise(done => {
      const {port1,port2} = new MessageChannel();
      port1.onmessage = () => { port1.close(); port2.close(); done(); };
      port2.postMessage(null);
    });
  }

  const handlers = new Map([
    ['skillLabels',({ids,keys})=>{
      const {Game,MOVES}=engine.ns;
      const labels=(dict,list)=>Object.fromEntries(list.map(k=>[k,Object.hasOwn(dict,k)?dict[k]?.name||k:k]));
      return {mons:labels(Game.DEX,ids),moves:labels(MOVES,keys)};
    }],
    ['pachiShop',m=>{
      const {Game:G,CONFIG:cfg,ITEM_NAMES:names}=engine.ns;
      let result;
      G.sandbox(m.save,()=>{
        const kinds=Object.keys(cfg.EXP_CANDIES),candies={};
        for(let i=0;i<kinds.length;i++){
          let n=i;while(n>0&&!G.shopUnlocked({id:kinds[n]}))n--;
          candies[kinds[i]]=kinds[n];
        }
        result={candies,stones:G.shopStones(),names:{...names}};
      });
      return result;
    }],
    ['summary', m => api.summary(engine, m.save, m.opts)],
    ['targetSearch', m => api.targetSearch(engine, m.save, m.query, m.opts)],
    ['plan', plan],
    ['taste', m => api.taste(engine, m.save, m.opts)],
    ['mega', m => window.PCPForecast.mega(engine, m.save, api.megaInfo(engine))],
    ['family', m => window.PCPForecast.family(engine, m.save)],
    ['eggs', m => window.PCPGrowth.eggs(engine, m.save, m.opts)],
    ['towerEggs', m => window.PCPGrowth.towerEggs(engine, m.save)],
    ['pace', m => window.PCPGrowth.pace(engine, m.save, m.opts, yieldToBrowser)],
    ['training', m => window.PCPGrowth.training(engine, m.save, yieldToBrowser)],
    ['eliteBox', m => window.PCPEliteBox.fromEngine(engine, m.save)],
    ['tradeSources',()=>api.tradeSources(engine)],
    ['dex', m => api.dex(engine, m.save)],
    ['pokeblock', m => api.pokeblock(engine, m.save, m.opts)],
    ['special', m => api.special(engine, m.save, m.opts)]
  ]);

  return handlers;
}

if (typeof module==='object' && module.exports) module.exports=createPCPEngineHandlers;
else (function () {
  'use strict';
  const api = window.PCCEngine;
  const parentWin = window.parent;
  const origins = new Set([
    'https://pokecatch-online.app',
    'https://pokecatch-online.pages.dev',
    'https://pokecatch-online.netlify.app'
  ]);
  let handlers = null;

  window.addEventListener('message', event => {
    if (event.source !== parentWin || !origins.has(event.origin)) return;
    const msg = event.data;
    if (!msg || msg.pcc !== 1 || !Number.isSafeInteger(msg.id)) return;
    const { type, id } = msg;
    const send = reply => parentWin.postMessage({ pcc: 1, id, ...reply }, event.origin);
    if (type === 'boot') {
      handlers = null;
      try {
        handlers = createPCPEngineHandlers(window, api.boot(msg.src, msg.lang || null));
        send({ type: 'booted' });
      } catch (e) {
        send({ type: 'bootfail', error: String(e?.message || e) });
      }
      return;
    }
    const handler = handlers?.get(type);
    if (!handler) return;
    const fail = e => send({type, res:{ok:false, error:String(e?.message || e)}});
    try {
      const result = handler(msg);
      if (typeof result?.then === 'function') result.then(res => send({type,res})).catch(fail);
      else send({type, res:result});
    } catch (e) { fail(e); }
  });

  parentWin.postMessage({ pcc: 1, type: 'ready' }, '*');
})();

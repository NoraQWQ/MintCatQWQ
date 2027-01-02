/* The iframe has an opaque origin. A private port carries the snapshot and the result. */
const allowedOrigin=/^(https:\/\/pokecatch-online\.(app|netlify\.app|pages\.dev)|chrome-extension:\/\/[a-p]{32})$/;
let started=false;
function startElitePool(port,singleWorker){
  let blob='',workers=[],activeReq=0,closed=false;
  const maxPool=singleWorker?1:Math.min(Math.max(1,(navigator.hardwareConcurrency||4)-1),6);
  const ensureBlob=()=>{if(!blob)blob=URL.createObjectURL(new Blob([offlineRunner],{type:'text/javascript'}));return blob};
  const getWorker=i=>{
    while(workers.length<=i)workers.push(new Worker(ensureBlob()));
    return workers[i];
  };
  const killAll=()=>{
    closed=true;++activeReq;
    for(const w of workers){try{w.terminate()}catch{}}
    workers=[];
    if(blob){try{URL.revokeObjectURL(blob)}catch{}blob=''}
  };
  const callWorker=(w,msg,onEvent)=>new Promise((resolve,reject)=>{
    const onMsg=({data})=>{
      if(data.id!==msg.id)return;
      if(data.error){done();reject(new Error(data.error));return}
      if(data.progress||data.delta){onEvent?.(data);return}
      done();resolve(data);
    };
    const onErr=err=>{done();reject(new Error(err?.message||'引擎工作线程异常'))};
    const done=()=>{w.removeEventListener('message',onMsg);w.removeEventListener('error',onErr)};
    w.addEventListener('message',onMsg);
    w.addEventListener('error',onErr);
    w.postMessage(msg);
  });
  port.onmessage=async({data})=>{
    if(closed)return;
    if(data?.type==='dispose'){killAll();port.close();return}
    const {reqId,rules,raw,elite}=data||{};
    if(!reqId||!rules||!elite)return;
    const ticket=++activeReq;
    const alive=()=>!closed&&ticket===activeReq;
    const send=payload=>{if(alive())try{port.postMessage({reqId,...payload})}catch{}};
    try{
      const w0=getWorker(0);
      const isCatalog=elite.options?.mode==='catalog';
      const wantPool=!isCatalog&&maxPool>1&&elite.options?.mode!=='bloc';
      // Start the sibling engines while the first worker ranks teams.
      // Send the large rule bundle and save just once to each worker.
      const init={rules,raw,elite,ticket};
      const ready=[callWorker(w0,{id:'p:'+reqId,...init,eliteAction:'prepare'},ev=>{
        if(ev.progress)send({progress:ev.progress});
      })];
      if(wantPool)for(let i=1;i<maxPool;i++)
        ready.push(callWorker(getWorker(i),{id:'w:'+reqId+':'+i,...init,eliteAction:'warm'}));
      const [prepRes]=await Promise.all(ready);
      if(!alive())return;
      const job=prepRes.prepared;
      if(job.done){send({result:job.result});return}
      const total=job.totalRuns;
      const count=wantPool&&total>=60?Math.min(maxPool,total):1;
      let completed=0;
      const tasks=[];
      for(let i=0;i<count;i++){
        const startIdx=Math.floor(i*total/count);
        const endIdx=Math.floor((i+1)*total/count);
        if(endIdx<=startIdx)continue;
        const w=getWorker(i);
        tasks.push(callWorker(w,{id:'s:'+reqId+':'+i,ticket,eliteAction:'slice',job,startIdx,endIdx},ev=>{
          if(ev.delta){
            completed+=ev.delta;
            send({progress:{tier:job.progressTier,i:Math.min(completed,total),n:total,part:1,total:1}});
          }
        }).then(r=>r.slice));
      }
      const slices=await Promise.all(tasks);
      if(!alive())return;
      const finRes=await callWorker(w0,{id:'f:'+reqId,ticket,eliteAction:'finish',job,slices});
      if(!alive())return;
      send({result:finRes.result});
    }catch(err){
      const text=typeof err?.message==='string'&&err.message.trim()?err.message.trim().slice(0,200):'游戏规则暂不兼容，未生成预测。';
      send({error:text});
    }
  };
  window.addEventListener('pagehide',killAll,{once:true});
}
function onMessage(e){
  if(started||e.source!==parent||!allowedOrigin.test(e.origin)||!e.ports[0])return;
  if(e.data?.type==='pcp-elite-pool'){
    started=true;
    window.removeEventListener('message',onMessage);
    startElitePool(e.ports[0],!!e.data.singleWorker);
    return;
  }
  if(e.data?.type!=='pcp-run-offline')return;
  started=true;
  window.removeEventListener('message',onMessage);
  const port=e.ports[0],{raw,rules,fast,elite,catchOnly}=e.data;
  let worker,blob='';
  const release=()=>{if(blob){try{URL.revokeObjectURL(blob)}catch{}blob=''}};
  const fail=msg=>{
    const text=typeof msg==='string'&&msg.trim()?msg.trim().slice(0,200):'游戏规则暂不兼容，未生成预测。';
    release();
    port.postMessage({error:text});
    worker?.terminate();
    port.close();
  };
  try{
    blob=URL.createObjectURL(new Blob([offlineRunner],{type:'text/javascript'}));
    worker=new Worker(blob);
    worker.onerror=err=>fail(err?.message);
    worker.onmessage=({data})=>{
      release();
      if(data.error)return fail(data.error);
      port.postMessage(data);
      if(data.result){worker.terminate();port.close()}
    };
    worker.postMessage({raw,rules,fast,elite,catchOnly});
  }catch(err){fail(err?.message)}
}
window.addEventListener('message',onMessage);

// Share the four packaged modules with the isolated offline worker.
// Only parser-loaded local modules participate. Never import network code.
function runOffline(){
let session;
self.onmessage=async({data})=>{
 const {id,fast,catchOnly,eliteAction,job,startIdx,endIdx,slices,ticket}=data;
 try{
 if(eliteAction==='warm'||eliteAction==='prepare')session={ticket,rules:data.rules,raw:data.raw,elite:data.elite};
 if(eliteAction&&(!session||ticket!==session.ticket))throw Error('本轮试算已结束，请重新计算。');
 const {rules,raw,elite}=eliteAction?session:data;
 if(eliteAction==='warm'){
   PCPNativeElite.warm(PCCEngine,rules,raw);
   postMessage({id,ready:true});return;
 }
 if(catchOnly){
   const {ns,env}=PCCEngine.boot(rules.src,rules.lang,Date.now());
   const s=JSON.parse(raw);
   env.store.set(ns.CONFIG.SAVE_KEY,raw);ns.Game.load();
   if(!s.trainer?.id||String(ns.Game.S.trainer?.id)!==String(s.trainer.id))throw Error('训练家信息未能核对。');
   const result=PCPOffline.bossForecast(ns,s,true);
   postMessage({id,result});return;
 }
 if(eliteAction==='prepare'){
   const prepared=PCPNativeElite.prepare(PCCEngine,rules,raw,elite,progress=>postMessage({id,progress}));
   postMessage({id,prepared});return;
 }
 if(eliteAction==='slice'){
   const slice=PCPNativeElite.evalSlice(PCCEngine,rules,raw,elite,job,startIdx,endIdx,delta=>postMessage({id,delta}));
   postMessage({id,slice});return;
 }
 if(eliteAction==='finish'){
   const result=PCPNativeElite.finish(PCCEngine,rules,raw,elite,job,slices);
   postMessage({id,result});return;
 }
 if(elite){postMessage({id,result:PCPNativeElite.run(PCCEngine,rules,raw,elite,progress=>postMessage({id,progress}))});return}
 const result=await PCPOffline.simulate(PCCEngine,rules,raw,fast,v=>postMessage({id,pct:Math.floor(v*100)}),()=>false);
 postMessage({id,result});
 }catch(e){postMessage({id,error:String(e?.message||e||'规则暂不兼容').slice(0,200)})}
};
}
const offlineRunner=["if(!self.crypto.randomUUID)self.crypto.randomUUID=()=>{const a=self.crypto.getRandomValues(new Uint8Array(16));a[6]=64|a[6]&15;a[8]=128|a[8]&63;return Array.from(a,(x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('')};",...globalThis.PCPWorkerParts,'('+runOffline.toString()+')();'].join('\n;\n');
delete globalThis.PCPWorkerParts;

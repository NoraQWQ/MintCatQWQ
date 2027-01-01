// Appended inside the private script-engine closure by the build tool.
const nextFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
function client(){
  let handlers,ready;
  function boot(){
    if(!ready)ready=nextFrame().then(()=>{
      handlers=createPCPEngineHandlers(local,local.PCCEngine.boot());
      return build;
    }).catch(e=>{ready=null;throw e});
    return ready;
  }
  async function call(type,payload){
    await boot();
    const handle=handlers.get(type);
    if(!handle)throw Error('未知计算请求');
    // Mirror postMessage's copy boundary, including the save and result objects.
    const copy=local.PCPGameRuntime.clone;
    try{
      if(type==='plan'||type==='targetSearch')await nextFrame();
      const res=await handle(copy(payload));
      return {type,res:res==null?res:copy(res)};
    }catch(error){return {type,res:{ok:false,error:String(error?.message||error)}}}
  }
  return {boot,call};
}
function check(version){
  if(version!==build)throw Error('游戏规则已更新，请更新脚本后重新试算。');
}
async function simulate(version,raw,fast,progress,stopped){
  check(version);
  await nextFrame();
  if(stopped())return;
  return local.PCPOffline.simulate(local.PCCEngine,{build},raw,fast,progress,stopped);
}
async function elite(version,raw,input,progress,stopped){
  check(version);
  const E=local.PCPNativeElite,api=local.PCCEngine,rules={build};
  await nextFrame();
  if(stopped())return;
  const job=E.prepare(api,rules,raw,input,progress);
  if(job.done)return job.result;
  const slices=[];
  for(let i=0;i<job.totalRuns;){
    await nextFrame();
    if(stopped())return;
    const end=Math.min(i+8,job.totalRuns);
    slices.push(E.evalSlice(api,rules,raw,input,job,i,end));
    i=end;
    progress({tier:job.progressTier,i,n:job.totalRuns,part:1,total:1});
  }
  return E.finish(api,rules,raw,input,job,slices);
}
function bossForecast(version,raw){
  check(version);
  const {ns,env}=local.PCCEngine.boot();
  const s=JSON.parse(raw);
  env.store.set(ns.CONFIG.SAVE_KEY,raw);
  ns.Game.load();
  if(!s.trainer?.id||String(ns.Game.S.trainer?.id)!==String(s.trainer.id))throw Error('训练家信息未能核对。');
  return local.PCPOffline.bossForecast(ns,s,true);
}
function ugConnect(port){
  if(typeof local.PCPUgHost?.connect!=='function')throw Error('地下通道内置引擎未就绪。');
  local.PCPUgHost.connect(port);
}
return {client,simulate,elite,bossForecast,ugConnect};
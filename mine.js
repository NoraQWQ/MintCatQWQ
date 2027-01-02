(()=>{
"use strict";

  let sbFrame=null,sbPort=null,sbBooting=null,sbBundle='',sbSeq=0;
  const sbPending=new Map();

  function bindSandboxPort(port,onReady){
    port.onmessage=e=>{
      const msg=e.data;
      if(!msg)return;
      if(msg.type==='ready'){
        sbPort=port;
        onReady?.(port);
        return;
      }
      if(msg.type==='idle-reset'){
        sbBundle='';
        portToGame.postMessage({poolIdle:true});
        return;
      }
      const cb=sbPending.get(msg.id);
      if(cb){
        if(msg.proofProgress){cb.progress?.(msg.proofProgress);return}
        sbPending.delete(msg.id);
        if(msg.ok)cb.resolve(msg.data);
        else cb.reject(new Error(msg.error||'sandbox error'));
      }
    };
  }

  function openSandbox(){
    if(chrome?.runtime?.scriptEngine?.ugConnect){
      if(sbPort)return Promise.resolve(sbPort);
      return new Promise((resolve,reject)=>{
        try{
          const ch=new MessageChannel();
          bindSandboxPort(ch.port1,resolve);
          chrome.runtime.scriptEngine.ugConnect(ch.port2);
        }catch(err){reject(err)}
      });
    }
    if(sbPort&&sbFrame?.isConnected)return Promise.resolve(sbPort);
    return new Promise((resolve,reject)=>{
      const url=chrome?.runtime?.getURL?.('ug-sandbox.html');
      if(!url)return reject(new Error('no sandbox url'));
      if(sbFrame){sbPort?.close();sbPort=null;sbBundle='';try{sbFrame.remove();}catch{}sbFrame=null;}
      const iframe=document.createElement('iframe');
      if(chrome.runtime.ios)iframe.setAttribute('sandbox','allow-scripts');
        iframe.src=url;
      iframe.style.cssText='position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px;top:-9999px;';
      const timer=setTimeout(()=>{try{iframe.remove();}catch{}sbFrame=null;reject(new Error('sandbox timeout'));},15000);
      iframe.addEventListener('load',()=>{
        try{
          const ch=new MessageChannel();
          bindSandboxPort(ch.port1,port=>{clearTimeout(timer);resolve(port);});
          iframe.contentWindow.postMessage({type:'spider-ug-sandbox:connect'},'*',[ch.port2]);
        }catch(err){
          clearTimeout(timer);
          try{iframe.remove();}catch{}
          sbFrame=null;
          reject(err);
        }
      },{once:true});
      iframe.addEventListener('error',()=>{clearTimeout(timer);try{iframe.remove();}catch{}sbFrame=null;reject(new Error('sandbox load error'));},{once:true});
      (document.documentElement||document.body).appendChild(iframe);
      sbFrame=iframe;
    });
  }

  function sbCall(payload,timeoutMs=25000,progress){
    return new Promise((resolve,reject)=>{
      if(!sbPort)return reject(new Error('sandbox disconnected'));
      const id=++sbSeq;
      const timer=timeoutMs==null?null:setTimeout(()=>{sbPending.delete(id);reject(new Error('sandbox call timeout'));},timeoutMs);
      sbPending.set(id,{
        progress,
        resolve:data=>{clearTimeout(timer);resolve(data);},
        reject:err=>{clearTimeout(timer);reject(err);}
      });
      sbPort.postMessage({...payload,id});
    });
  }

  async function ensureSandbox(){
    if(chrome?.runtime?.scriptEngine?.ugConnect){
      const build=globalThis.PCPLocal?.build||'';
      const bundle=chrome.runtime.getManifest().version+':'+build+':static';
      if(sbPort&&sbBundle===bundle)return true;
      if(sbBooting)return sbBooting;
      sbBooting=(async()=>{
        await openSandbox();
        await sbCall({type:'boot',src:'',bundle},90000);
        sbBundle=bundle;
        return true;
      })().finally(()=>{sbBooting=null;});
      return sbBooting;
    }
    const {src,build}=await globalThis.PCPLocal.rules();
    const bundle=chrome.runtime.getManifest().version+':'+build+':'+src.length;
    if(sbPort&&sbFrame?.isConnected&&sbBundle===bundle)return true;
    if(sbBooting)return sbBooting;
    sbBooting=(async()=>{
      await openSandbox();
      await sbCall({type:'boot',src,bundle},90000);
      sbBundle=bundle;

      return true;
    })().finally(()=>{sbBooting=null;});
    return sbBooting;
  }


  const who=()=>{try{return globalThis.PCPCommon?globalThis.PCPCommon.trainerKey(getSave()):(t=>t?t.since+':'+t.id:'')(getSave()?.trainer)}catch{return ''}};
  let getSave=()=>JSON.parse(localStorage.getItem('gachamon-save-v1'));
  let trainer='';const preferenceKey=k=>'pcp-'+k+'-'+trainer;
  const prefs={
    async get(keys){const out={};for(const k of keys){try{const v=localStorage.getItem(preferenceKey(k));if(v!=null)out[k]=JSON.parse(v)}catch{}}return out},
    async set(data){for(const [k,v] of Object.entries(data))localStorage.setItem(preferenceKey(k),JSON.stringify(v))}
  };
  const {port1:port,port2}=new MessageChannel(),pending=new Map();
  const portToGame=port;
  let seq=0;
  port.onmessage=async({data:m})=>{
    if(m.ready)return;
    if(m.proofControl==='pause'||m.proofControl==='resume'){sbPort?.postMessage({type:m.proofControl+'-proof',autoPause:m.autoPause});return}
    if(m.cancelProof){sbPort?.postMessage({type:'cancel-proof'});return}
    if(!m.sim){pending.get(m.id)?.(m.data);return}
    try{
      const task={...m.data,type:m.front?'front':m.proof?'proof':m.boot?'sync':'sim'};
      let data;
      if(m.boot){
        // Recreate a stale simulation context once, before scheduling any jobs.
        for(let attempt=0;attempt<2;attempt++){
          try{await ensureSandbox();data=await sbCall(task,90000,p=>port.postMessage({simReply:m.sim,proofProgress:p}));break}
          catch(err){
            sbBundle='';
            sbPort?.close();sbPort=null;
            sbFrame?.remove();sbFrame=null;
            if(attempt)throw err;
          }
        }
      }else data=await sbCall(task,m.proof||m.front?null:25000,
        p=>port.postMessage({simReply:m.sim,proofProgress:p}));
      port.postMessage({...data,ok:true,simReply:m.sim});
    }catch(err){console.warn('[薄荷猫QWQ] 隔离模拟启动失败：'+(err?.message||err));port.postMessage({ok:false,simReply:m.sim})}
  };
  window.postMessage({type:'pcp-mine-port'},location.origin,[port2]);
  function send(type,payload){
    return new Promise(resolve=>{
      const id=++seq,op=type.slice('mega-mine-'.length);
      function done(value){pending.delete(id);clearTimeout(t);resolve(value)}
      const t=setTimeout(()=>done({error:'连接未就绪，请刷新游戏页面。'}),4500);
      pending.set(id,done);port.postMessage({...payload,id,op});
    });
  }
function mount(readSave,iconImg){
  if(readSave)getSave=readSave;
  'use strict';
  const byId=id=>document.getElementById(id);
  const module=byId('pcp-mine'),results=byId('mine-results'),status=byId('mine-status');
  const stopButton=byId('mine-stop'),progress=byId('mine-progress');

  const progressRow=byId('mine-progress-row'),percent=byId('mine-percent'),elapsed=byId('mine-elapsed');
  const defaultScanDepth=420;
  const scanDepthKey='mineScanDepthV2',scanTripsKey='mineScanTrips',foldKey='mineFoldStates';
  const completedTime=byId('mine-completed-time'),finished=byId('mine-finished');
  const tiers=['常见','少见','稀有','传说','至尊'];
  const geodeKeys=['common','uncommon','rare','legendary','mega'];
  const count=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:2});
  const monLabel=mon=>(mon.shiny?'✦ ':'')+mon.name+
    (mon.level?' Lv.'+mon.level:'')+(mon.rank?' '+mon.rank+' 阶':'');
  const nameTeam=team=>(team||[]).map(monLabel).join('、');
  function create(tag,value,className){
    const el=document.createElement(tag);
    if(value!=null)el.textContent=value;
    if(className)el.className=className;
    return el;
  }
  function geodeIcon(tierIndex,cls='mine-geode-ic'){
    const img=create('img',null,cls);
    const key=geodeKeys[tierIndex]||'mega';
    img.src=chrome.runtime.getURL('icons/geode-'+key+'.png');
    img.alt=tiers[tierIndex]||'晶洞';
    img.title=(tiers[tierIndex]||'')+'晶洞';
    return img;
  }
  function teamIcons(team,{compact=false,counters=null}={}){
    const wrap=create('div',null,'mine-team-icons'+(compact?' is-compact':''));
    const list=Array.isArray(team)?team:[];
    if(!list.length){wrap.textContent='队伍未显示';return wrap}
    const counterNames=new Set((counters||[]).map(c=>typeof c==='string'?c:c?.name).filter(Boolean));
    const friendBallUrl=chrome.runtime.getURL('icons/friend-ball.png');
    for(const mon of list){
      const label=monLabel(mon);
      const isCounter=counterNames.has(mon.name);
      const chip=create('span',null,'mine-mon-chip'+(mon.shiny?' is-shiny':'')+(isCounter?' is-counter':''));
      chip.title=label+(isCounter?' · 属性占优':'');
      if(mon.id&&typeof iconImg==='function'){
        const spr=create('span',null,'mine-mon-spr');
        spr.innerHTML=iconImg(mon.id,'mine-mon-ic',mon.shiny);
        chip.append(spr);
      }else{
        chip.append(create('span',mon.name,'mine-mon-fallback'));
      }
      if(mon.shiny)chip.append(create('i','✦','mine-mon-star'));
      if(mon.rank>0)chip.append(create('i','R'+mon.rank,'mine-mon-rank'));
      if(isCounter)chip.append(create('i','▲','mine-mon-up'));
      if(mon.lent){
        const fb=create('img',null,'mine-mon-lent');
        fb.src=friendBallUrl;fb.alt='借';fb.title=mon.lent.name?'借自 '+mon.lent.name:'好友借出';
        chip.append(fb);
      }
      if(mon.level&&!compact)chip.append(create('small','Lv.'+mon.level,'mine-mon-lv'));
      wrap.append(chip);
    }
    return wrap;
  }
  function section(title){
    const card=create('section',null,'casino-block');
    card.append(create('h3',title));
    return card;
  }
  const foldStates=new Map();
  function saveFoldStates(){
    try{void prefs.set({[foldKey]:Object.fromEntries(foldStates)}).catch(()=>{});}catch{}
  }
  function foldSection(title,hint,key,defaultOpen=false){
    const k=key||String(title||'').replace(/\d+/g,'#');
    const card=create('details',null,'casino-block mine-fold');
    if(foldStates.has(k)?foldStates.get(k):defaultOpen)card.open=true;
    card.addEventListener('toggle',()=>{
      if(card.isConnected&&trainer===who()&&foldStates.get(k)!==card.open){
        foldStates.set(k,card.open);
        saveFoldStates();
      }
    });
    const sum=create('summary',null,'mine-fold-summary');
    sum.append(create('span',title));
    if(hint)sum.append(create('span',hint,'mine-fold-hint'));
    card.append(sum);
    return card;
  }
  function row(label,sub){
    const out=create('div',null,'mine-row');
    out.append(create('strong',label));
    if(sub)out.append(create('span',sub));
    return out;
  }
  function geodes(values,estimated=false){
    return (values||[]).flatMap((n,i)=>n>=(estimated ? .05 : 1)?[tiers[i]+'晶洞 '+(estimated?'≈ ':'×')+count(n)]:[]).reverse();
  }
  function chips(values){
    const list=create('div',null,'mine-values');

    for(const value of values){
      const label=typeof value==='string'?value:value.label;
      const i=tiers.findIndex(t=>label.startsWith(t+'晶洞'));
      const tier=value&&typeof value==='object'&&Number.isInteger(value.tier)?value.tier:i;
      const chip=create('span',label,tier>=0?'hub-g'+tier:'');
      const id=value&&typeof value==='object'?value.id:null,src=i>=0?chrome.runtime.getURL('icons/geode-'+['common','uncommon','rare','legendary','mega'][i]+'.png'):
        id&&/^[a-z0-9-]+$/.test(id)?'/assets/'+(['berry-oran','berry-pecha','berry-sitrus','berry-leppa'].includes(id)?'ui':'items')+'/'+id+'.png':'';
      if(src){
        const img=create('img',null,'mint-drop');img.alt='';img.loading='lazy';img.onerror=()=>img.remove();img.src=src;chip.prepend(img);
      }
      list.append(chip);
    }
    return list;
  }
  function loot(loot){
    const fossil={138:'helix-fossil',140:'dome-fossil',142:'old-amber',345:'root-fossil',347:'claw-fossil',408:'skull-fossil',410:'armor-fossil',564:'cover-fossil',566:'plume-fossil',696:'jaw-fossil',698:'sail-fossil'};
    return [...geodes(loot.geodes),...loot.plates,...loot.fossils.map((label,i)=>({label,id:fossil[loot.fossilIds?.[i]]})),
      ...loot.items.map(item=>({id:item.id,label:item.name+' ×'+count(item.count)})),
      ...(loot.shards?[{id:'event-shard',label:'活动碎片 ×'+count(loot.shards)}]:[]),...(loot.money?['₽ '+count(loot.money)]:[])];
  }
  function setup(send){
    let quality=4,type='',other=false;
    const elementNames={normal:'一般',fire:'火',water:'水',electric:'电',grass:'草',ice:'冰',fighting:'格斗',poison:'毒',ground:'地面',flying:'飞行',psychic:'超能力',bug:'虫',rock:'岩石',ghost:'幽灵',dragon:'龙',dark:'恶',steel:'钢',fairy:'妖精'};
    const goalName=(q,t)=>(q===-1?'全部':tiers[q])+'晶洞 · '+(t?t.split(',').map(k=>elementNames[k]).join('、')+'属性':'不限属性');
    const grade=(i,v)=>create('span',v,'hub-g'+i);
    function gemBadge(g,origTier,hit=false){
      const tName=elementNames[g.type]||'未知';
      const upgraded=origTier!=null&&g.to!==origTier;
      const tip=(upgraded?'升阶↑':'')+(tiers[g.to]||'')+' · '+tName+'晶石';
      if(!Object.hasOwn(elementNames,g.type)){
        const fallback=grade(g.to,(upgraded?'↑':'')+tName);
        fallback.title=tip;
        if(hit)fallback.classList.add('hub-hit');
        return fallback;
      }
      const badge=create('span',null,'mine-gem-ic t'+g.to+(upgraded?' is-up':'')+(hit?' hub-hit':''));
      badge.title=tip;
      const img=create('img',null,'mine-gem-img');
      img.src=chrome.runtime.getURL('icons/gem-'+g.type+'.png');
      img.alt=tName;
      badge.append(img);
      if(upgraded)badge.append(create('i','↑','mine-gem-up hub-g'+g.to));
      return badge;
    }
    function geodeGrade(tierIndex,text,extra=''){
      const wrap=create('span',null,'mine-geode-tag'+(extra?' '+extra:''));
      wrap.append(geodeIcon(tierIndex),grade(tierIndex,text));
      return wrap;
    }
    function gemList(items,filter=-1){
      const box=create('div',null,'hub-types');
      const selectedTypes=type?type.split(','):[];
      for(let t=4;t>=0;t--){
        const group=items.filter(x=>x.t===t);
        if(!group.length||filter>=0&&filter!==t)continue;
        const line=create('div',null,'mine-gem-row');
        line.append(geodeGrade(t,'×'+group.length));
        const start=group[0].n;
        line.append(create('small','#'+start+(group.length>1?'–'+group.at(-1).n:''),'mine-gem-seq'));
        const strip=create('span',null,'mine-gem-strip');
        group.forEach(g=>{
          const isHit=selectedTypes.includes(g.type)&&(quality<0||quality===t);
          strip.append(gemBadge(g,t,isHit));
        });
        line.append(strip);
        box.append(line);
      }
      return box;
    }
    function valuesBox(a,all=true){
      const box=create('span',null,'hub-values');
      for(let i=4;i>=0;i--)if(all||i===quality||i===4)box.append(grade(i,tick(a[i])+tiers[i]));
      if(all)box.append(create('span',tick(sumLoot(a,5))+'糖果','hub-sweets'));
      return box;
    }

    const colors=['#b0ad9a','#f78459','#62adff','#f4cf46','#6acc73','#6adbe0','#dc6655','#bf74e0','#dfb569','#9eaafe','#fe6896','#b7cb42','#d7bf7b','#a992da','#937ffa','#b29994','#a7bdcf','#ff9acc'];
    function choice(parent,title,on,running,action,color){
      const b=create('button',title,'mint-choice');
      b.type='button';b.disabled=running;b.setAttribute('aria-pressed',String(on));
      if(color)b.style.setProperty('--choice',color);
      b.onclick=action;parent.append(b);
    }
    function filters(card,running,box){
      const selected=new Set(type?type.split(','):[]);
      function save(){
        type=box.checked?'':[...selected].sort().join(',');
        if(box.checked)quality=4;
        goal=box.checked?'supreme':quality===-1&&!type?'balanced':'pick';
        void prefs.set({mineSupremeOnly:box.checked,gemQuality:quality,gemType:type}).catch(()=>{});
        stamp='';void perform('filter');
      }
      box.onchange=save;
      if(box.checked)return;
      const tier=create('div',null,'mint-grid'),attr=create('div',null,'mint-grid');
      tier.id='hub-quality';attr.id='hub-type';
      for(const q of [4,3,2,1,0,-1])choice(tier,q<0?'全部品质':tiers[q]+'晶洞',quality===q,running,()=>{quality=q;save()});
      Object.entries(elementNames).forEach(([k,v],i)=>choice(attr,v,selected.has(k),running,()=>{
        if(selected.has(k))selected.delete(k);else selected.add(k);save();
      },colors[i]));
      card.append(create('b','倾向品质'),tier,create('b','开出属性 · 多选，不选即全部'),attr);
    }
    const tierHint='先比全天至尊和传说，再保双至尊、尽量每趟有晶洞，之后比较稀有、少见、常见和其他物品。';
    const shardText=r=>'直掉 '+count(Math.round(r.shards))+' · 含晶洞估值约 '+count(Math.round(r.shardEq))+' 碎片';
    let strategy='price',cutoff='23:00',weights=[2000,100,100,0,0,0],mu=false,muLegend=1;
    let goal='supreme';
    let verify='off',autoPause=true;
    const locks=new Map();
    let lockNotice='';
    const proofHint='依次比较至尊、传说、稀有、少见、常见，再看糖果和其他物品。';
    const clampMuLegend=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(Math.max(.1,Math.min(10,n))*10)/10:1};
    const lockPayload=()=>[...locks.values()].sort((a,b)=>a.seed-b.seed).map(({uids,i,start,seed,key,floor})=>({uids,i,start,seed,key,floor}));
    function toggleLock(entry){
      const existing=locks.get(entry.seed);
      const same=existing&&existing.key===entry.key&&existing.start===entry.start&&existing.uids.join(',')===entry.uids.join(',');
      if(same){
        locks.delete(entry.seed);
        lockNotice='';
        if(jointView)jointView.msg='';
        if(lastData)render(lastData,true,true);
        return {ok:true,locked:false};
      }
      for(const other of locks.values()){
        if(other.seed===entry.seed)continue;
        const hit=entry.uids.filter(u=>other.uids.includes(u));
        if(hit.length){
          const names=hit.map(u=>entry.team?.find((_,idx)=>entry.uids[idx]===u)?.name||u).join('、');
          lockNotice='与第 '+other.index+' 趟已锁定队员冲突（'+names+'），请先取消第 '+other.index+' 趟锁定后再选。';
          status.textContent=lockNotice;
          if(jointView)jointView.msg=lockNotice;
          if(lastData)render(lastData,true,true);
          return {ok:false,error:lockNotice};
        }
      }
      locks.set(entry.seed,entry);
      lockNotice='';
      if(jointView)jointView.msg='';
      if(lastData)render(lastData,true,true);
      return {ok:true,locked:true};
    }

    function verificationControls(card,running,calculating){
      const mode=create('div',null,'mint-grid');mode.id='mine-verification';mode.setAttribute('aria-label','求解方式');
      for(const [k,title] of [['off','快速规划'],['sample','候选验证']])
        choice(mode,title,verify===k,running,()=>{verify=k;stamp='';void perform('filter')});
      if(goal==='supreme'){
        const strategyBox=create('div',null,'mint-grid mine-strategy');
        for(const [k,title] of [['price','定价'],['points','积分'],['speed','速通']])
          choice(strategyBox,title,strategy===k,running,()=>{strategy=k;stamp='';void perform('filter')});
        card.append(strategyBox);
        if(strategy==='speed'){
          const line=create('label',null,'mine-speed-line'),field=create('input');
          field.type='time';field.id='mine-cutoff';field.value=cutoff;field.disabled=running;
          field.oninput=()=>{if(field.value){cutoff=field.value;stamp=''}};
          field.onchange=()=>{field.value=cutoff;void perform('filter')};
          line.append(create('b','全部派出截止'),field,create('span','设备时间'));
          card.append(line,create('div','有空栏就派，最多四队并行。先排满次数，再比收益。最后一队可稍后收回。','day-note'));
          return;
        }
        const muBtn=create('button','省时折算 · 每省 10 小时抵 '+muLegend+' 传说','mint-choice mine-mu-btn'+(strategy==='points'?' is-dim':''));
        muBtn.id='mine-mu-toggle';muBtn.type='button';muBtn.disabled=running;
        muBtn.setAttribute('aria-pressed',String(strategy==='price'&&mu));
        muBtn.title='开启后可自定义每省 10 小时折算多少颗传说晶洞';
        muBtn.onclick=()=>{
          if(strategy==='points'){strategy='price';mu=true}
          else mu=!mu;
          void prefs.set({mineMu:mu,mineMuLegend:muLegend}).catch(()=>{});
          stamp='';void perform('filter');
        };
        if(strategy==='price'){
          card.append(muBtn);
          if(mu){
            const muRow=create('div',null,'mine-mu-custom');
            const lab=create('label',null,'mine-mu-input-wrap');
            const inp=create('input');
            inp.id='mine-mu-legend';inp.type='number';inp.min='0.1';inp.max='10';inp.step='0.1';
            inp.value=String(muLegend);inp.disabled=running;inp.inputMode='decimal';
            inp.setAttribute('aria-label','每省10小时折算传说晶洞数');
            const commitMu=()=>{
              const v=clampMuLegend(inp.value);
              inp.value=String(v);
              if(v!==muLegend){
                muLegend=v;
                void prefs.set({mineMu:true,mineMuLegend:muLegend}).catch(()=>{});
                stamp='';void perform('filter');
              }
            };
            inp.onchange=commitMu;
            inp.onblur=commitMu;
            inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commitMu();inp.blur()}};
            lab.append(create('span','每省 10 小时抵'),inp,create('span','传说'));
            const presets=create('div',null,'mine-mu-presets');
            for(const p of [.5,1,2,3]){
              const pb=create('button',p+' 传说','mine-mu-preset');
              pb.type='button';pb.disabled=running;pb.setAttribute('aria-pressed',String(Math.abs(muLegend-p)<.01));
              pb.onclick=()=>{
                muLegend=p;
                void prefs.set({mineMu:true,mineMuLegend:muLegend}).catch(()=>{});
                stamp='';void perform('filter');
              };
              presets.append(pb);
            }
            muRow.append(lab,presets);
            card.append(muRow);
          }
        }
        card.append(create('div',strategy==='points'?'积分按各项数量乘分值求和，先给高分趟次分配队员。分值填 0 不计分，同分再比较至尊和传说。':'定价优先比较至尊，再比较传说。计算主力被占用的代价，把抢手队员留给更需要他们的趟次。','day-note'));
        if(strategy==='points'){
          const bar=create('div',null,'mine-weights');
          ['至尊','传说','神奇糖果','稀有','少见','常见'].forEach((t,i)=>{
            const label=create('label',t),el=create('input');el.type='number';el.min=0;el.max=99999;el.step=1;el.disabled=running;
            el.value=weights[i];el.onchange=()=>{el.value=weights[i]=Math.min(99999,Math.max(0,Math.round(Number(el.value)||0)));stamp='';void perform('filter')};
            label.append(el);bar.append(label);
          });
          card.append(bar);
        }
      }
      card.append(mode);
      if(verify==='sample'){
        const policy=create('div',null,'mint-grid mine-policy');
        policy.setAttribute('role','group');policy.setAttribute('aria-label','候选验证暂停条件');
        for(const [on,text] of [[true,'5 分钟无提升自动暂停'],[false,'不限时']]){
          choice(policy,text,autoPause===on,calculating,()=>{
            autoPause=on;
            for(const [i,btn] of [...policy.children].entries())btn.setAttribute('aria-pressed',String(autoPause===(i===0)));
          });
        }
        card.append(policy,create('div','暂停后可保存或继续。支持多队锁定后再做候选验证，刷新只保留已保存的方案。','day-note'));
      }
    }
    function proofPanel(p,stale){
      const card=create('div',null,'mine-proof');
      if(p.error){card.append(create('div',p.error+' 以下仅为快速规划，尚无上界。','day-warn'));return card}
      const scope=p.lockedCount?'带锁候选表（'+p.lockedCount+' 趟已锁）':'候选表';
      const head=create('div',null,'mine-proof-head');
      head.append(create('b',scope+(p.exact?' · 模型内最优':' · 当前可行解')),
        create('span',p.exact?'差距 0':'尚未证优',p.exact?'day-gain':'day-warn'));
      card.append(head);
      const metrics=['至尊','传说','稀有','少见','常见','糖果及物品','糖果','有晶洞趟数','有收益趟数','派遣趟数','逐趟保底至尊','逐趟保底传说','收齐时间','时长','战力'];
      if(p.preference===3)metrics.unshift('积分');if(p.preference===4)metrics.unshift('至尊','折算传说');if(p.preference===1)metrics.unshift('晶洞与糖果');if(p.preference===2)metrics.unshift('偏好命中','所选品质');
      const f=x=>Number(x.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3});
      const offset=p.preference===3?1:p.preference===4?2:(p.preference||0);
      const i=p.first;
      if(!p.exact&&i>=0&&i<12+offset){
        if(i>0)card.append(create('div',metrics.slice(0,Math.min(i,5)).join('、')+'已达模型上界。','day-gain'));
        card.append(create('div',metrics[i]+'可行值 '+f(p.lower[i])+'，上界 '+f(p.upper[i])+'，最多差 '+f(p.gap)+'。','day-note'));
      }else if(!p.exact)card.append(create('div','各档收益已达上界，尚未证明耗时和战力最优。','day-note'));
      const detail=create('details',null,'day-totals');
      detail.append(create('summary','查看验证依据 · '+count(p.states)+' 个搜索状态'));
      const grid=create('div',null,'mine-proof-grid');
      for(const h of ['目标','初始','可行','上界'])grid.append(create('b',h));
      for(const k of metrics.map((_,i)=>i).filter(i=>i<=7+offset&&i!==5+offset))for(const txt of [metrics[k],f(p.baseline[k]),f(p.lower[k]),f(p.upper[k])])grid.append(create('span',txt));
      detail.append(grid,create('div','各项按优先级排序。上界以优先目标不受损为前提，不同项的上界未必能同时达到。','day-meta'),
        create('div',count(p.actions)+' 个动作 · 新模拟 '+count(p.sims)+' 次 · 缓存命中 '+count(p.cache)+' 次','day-meta'),
        create('div','上界计算 '+count(p.packStates)+' 个状态 · 全程 '+f(p.totalMs/1000)+' 秒','day-meta'),
        create('div','剪枝 '+count(p.cuts)+' 次 · 重复状态 '+count(p.hits)+' 次 · 搜索 '+p.ms+' 毫秒','day-meta'),
        create('div','同一只队员当天只用一次。每趟预留所有备选队员，按最慢分支排时间。自选偏好按累计开洞顺序估算，验证范围限候选队伍和起点。','day-note'),
        create('div','按可抽主题等概率计算，按时收回。上界仅针对本次动作表和预留方式。未覆盖所有临场改派。初始列为重新核对后可行的快速方案或其前缀。','day-note'));
      if(!stale){
        const button=create('button','导出匿名验证数据');button.type='button';button.id='mine-export-proof';
        button.onclick=async()=>{
          const data=await send('mega-mine-benchmark',{});
          if(data?.problem?.schema!==1){button.textContent='数据已变化，请重新规划';return}
          const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
          const link=create('a');link.href=url;link.download='mine-benchmark.json';link.click();
          setTimeout(()=>URL.revokeObjectURL(url),30000);
        };
        detail.append(button);
      }
      if(p.failed)card.append(create('div',count(p.failed)+' 个模拟结果无效，已从候选表排除。','day-warn'));
      card.append(detail);
      return card;
    }

    function stepper(id,title,value,min,max,commit){
      const wrap=create('div',null,'mint-step'),input=create('input');
      const label=create('label',title);label.htmlFor=id;
      Object.assign(input,{id,type:'text',value,inputMode:'numeric',autocomplete:'off',pattern:'[0-9]*'});
      input.setAttribute('role','spinbutton');
      for(const [k,v] of Object.entries({min,max,now:value}))input.setAttribute('aria-value'+k,v);
      input.title='输入整数 '+min+'–'+max+'，回车确认。当前计算沿用原参数。';
      input.setAttribute('aria-label',title);
      wrap.append(label,input);
      let repeat,held=false;
      const normalize=()=>Math.min(max,Math.max(min,Math.trunc(Number(input.value))));
      const finish=()=>{
        clearTimeout(repeat);held=false;
        window.removeEventListener('blur',finish);
        const raw=input.value.trim();
        const n=raw!==''&&Number.isFinite(normalize())?normalize():value;
        input.value=String(n);input.setAttribute("aria-valuenow",n);
        if(n!==value&&wrap.isConnected){value=n;commit(n);stamp='';if(!lastData?.dailyRunning&&progressRow.hidden)void perform('filter')}
      };
      wrap.addEventListener('click',e=>e.stopPropagation());
      label.addEventListener('click',e=>{
        e.preventDefault();e.stopPropagation();
        if(!input.disabled){input.focus();try{input.select()}catch{}}
      });
      input.addEventListener('pointerdown',e=>e.stopPropagation());
      input.addEventListener('mousedown',e=>e.stopPropagation());
      input.addEventListener('focus',()=>{try{input.select()}catch{}});
      input.oninput=()=>{if(!input.isComposing)input.value=input.value.normalize('NFKC').replace(/[^0-9]/g,'')};
      input.addEventListener('keyup',e=>e.stopPropagation());
      input.addEventListener('keypress',e=>e.stopPropagation());
      input.onblur=finish;
      input.onkeydown=e=>{
        e.stopPropagation();
        if(e.key==='Enter'){e.preventDefault();input.blur()}
        else if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();input.value=String(Math.min(max,Math.max(min,normalize()+(e.key==='ArrowUp'?1:-1))))}
        else if(e.key==='Escape'){e.preventDefault();input.value=String(value);input.blur()}
      };
      for(const d of [1,-1]){
        const b=create('button',d>0?'▲':'▼');b.type='button';
        b.setAttribute('aria-label',(d>0?'增加':'减少')+title);
        const step=()=>{input.value=String(Math.min(max,Math.max(min,(Number.isFinite(normalize())?normalize():value)+d)))};
        b.onpointerdown=e=>{
          if(!e.isPrimary||e.button!==0||held)return;
          e.stopPropagation();e.preventDefault();b.setPointerCapture(e.pointerId);held=true;step();
          window.addEventListener('blur',finish);
          repeat=setTimeout(function tick(){
            if(!held||!wrap.isConnected)return finish();
            step();repeat=setTimeout(tick,48);
          },340);
        };
        b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{if(held)finish()};
        b.onclick=e=>{e.stopPropagation();if(e.detail===0){step();finish()}};
        wrap.append(b);
      }
      wrap.isHeld=()=>held;
      return wrap;
    }
    const branchState=new Map();
    const tick=n=>Number.isInteger(n)?String(n):n.toFixed(1);
    const sumLoot=(a,k)=>a.slice(k,k+5).reduce((x,y)=>x+y,0);
    function dayLoot(a){
      const names=['常见','少见','稀有','传说','至尊','S','M','XL','特大','神奇'];
      const bits=ix=>ix.filter(i=>a[i]).map(i=>names[i]+' '+tick(a[i])).join(' · ');
      const geos=bits([4,3,2,1,0]),sweets=bits([9,8,7,6,5]);
      return [geos&&'晶洞　'+geos,sweets&&'糖果　'+sweets].filter(Boolean).join('\n')||'预计无晶洞或糖果';
    }
    function dayClock(e,d,stale){
      if(!stale&&!d.projected&&e.at<=d.anchor)return '现在';
      const dt=new Date(e.at);
      return (dt.toDateString()!==new Date(d.anchor).toDateString()?'次日 ':'')+
        [dt.getHours(),dt.getMinutes(),dt.getSeconds()].map(x=>String(x).padStart(2,'0')).join(':');
    }
    const minutes=ms=>ms<60000?Math.ceil(ms/1000)+' 秒':Math.ceil(ms/60000)+' 分钟';
    function spanTime(ms){
      const n=Math.round(ms/60000),h=Math.floor(n/60);
      if(!h)return n?n+' 分钟':'不到 1 分钟';
      return h+' 小时'+(n%60?' '+n%60+' 分钟':'');
    }
    function dayTiming(d,stale){
      const box=create('div',null,'day-timing'),end=d.late?.length?d.events.filter(e=>!e.active).at(-1):d.events.at(-1);
      let active=d.events.filter(e=>e.active&&e.at>d.anchor).length,peak=active,first=0;
      for(const e of d.events){
        if(e.back){if(e.at>d.anchor)active--}
        else{
          if(e.at===d.anchor)first++;
          peak=Math.max(peak,++active);
        }
      }
      const line=create('div');
      line.append(create('b',(d.late?.length?'新派收齐 ':'预计收齐 ')+dayClock(end,d,stale)),create('span','约 '+spanTime(end.at-d.anchor)));
      box.append(line,create('div','首批新派 '+first+' 栏 · 最多 '+peak+' 栏并行','day-meta'));
      const held=d.events.filter(e=>!e.back&&e.known&&e.at>d.anchor&&e.loot[4]>0&&!d.events.some(x=>x.active&&x.bay===e.bay));
      if(held.length)box.append(create('div',held.map(e=>(e.bay+1)+' 号栏'+e.theme+'留到第 '+e.index+' 趟，预计至尊 ×'+tick(e.loot[4])).join('。'),'day-meta'));
      if(d.timeSaved>=60000)box.append(create('div','保留晶洞收益，提前 '+spanTime(d.timeSaved)+' 收齐','day-gain'));
      const overnight=d.events.filter(e=>e.back&&!e.active&&e.at>=d.deadline).length;
      if(overnight)box.append(create('div',overnight+' 趟跨游戏日收回，计入出发当天的派遣次数。','day-meta'));
      return box;
    }
    function branchRow(b,showNext){
      const card=create('div',null,'pcp-day-case'+(b.loot?.[4]?' has-supreme':''));
      card.dataset.theme=b.key;
      const title=create('div',null,'pcp-day-case-title');
      title.append(create('b',b.theme));
      if(!b.team){
        title.append(create('span','未找到可用队伍','day-warn'));
        card.append(title);return card;
      }
      const gems=sumLoot(b.loot,0),best=b.loot.slice(0,5).findLastIndex(n=>n>0);
      if(best>=0)title.append(geodeGrade(best,'×'+b.loot[best]+(best===4&&b.supremeFloors.length?' · 第 '+b.supremeFloors.join('、')+' 层':'')));
      else title.append(create('strong','预计无晶洞','day-warn'));
      card.append(title,teamIcons(b.team,{counters:b.counterMons||b.counters}));
      card.append(create('div',b.start+' 层起 · '+(b.depth>=b.start?'预计到 '+b.depth+' 层':'可能未过起点')+' · 约 '+minutes(b.duration)+' · 糖果 '+sumLoot(b.loot,5)+' 颗'+(b.other?' · 其他物品 '+b.other+' 件':''),'day-meta'));
      if(b.counterMons?.length){
        const cRow=create('div',null,'day-gain mine-counter-row');
        cRow.append(create('span','属性占优 '),teamIcons(b.counterMons,{compact:true}));
        card.append(cRow);
      }else if(b.counters?.length)card.append(create('div','属性占优 · '+b.counters.join('、'),'day-gain'));
      if(b.target?.length>=2&&b.depth<b.target[1])card.append(create('div','双至尊在 '+b.target.slice(0,2).join('、')+' 层，距第二个还差 '+(b.target[1]-b.depth)+' 层。','day-warn'));
      card.append(create('div',shardText(b),'day-meta'));
      if(best>=0&&gems>b.loot[best]){
        const grades=create('span',null,'hub-values');
        for(let i=best-1;i>=0;i--)if(b.loot[i])grades.append(geodeGrade(i,'×'+b.loot[i]));
        card.append(grades);
      }
      if(showNext&&b.nextThemes?.length)card.append(create('div','派出后该栏可抽到　'+b.nextThemes.join('、'),'pcp-day-next'));
      return card;
    }
    // Use only the game's own expedition controls. Never activate its
    // launch button, collect an expedition or write to the game save.
    let assembling=false,pointer=9000;
    async function pickTeam(e,d){
      const owner=trainer;
      const bay=document.querySelector('#ug-root [data-ug-bays] .ug-bay[data-bay="'+e.bay+'"]');
      const open=bay?.querySelector('[data-ug-slot^="'+e.bay+'."]');
      const scene=bay?.querySelector('.ug-scene');
      const branch=e.branches.find(x=>scene?.classList.contains('t-'+x.key));
      const check=()=>{
        const u=getSave()?.under;
        if(!owner||owner!==who()||owner!==trainer||!u||u.day!==d.day)throw Error('存档或日期已变，请重新规划。');
        if((u.n??0)!==e.run)throw Error('请按计划顺序组队，当前应派第 '+((u.sent||0)+1)+' 趟。');
        if(u.slots?.some(s=>s?.bay===e.bay))throw Error('请先手动收回这栏的队伍。');
        if(!open||open.disabled||!open.getClientRects().length)throw Error('请先打开游戏的地下通道派遣页，确认该栏空闲。');
        if(!branch?.uids||branch.uids.length!==3||new Set(branch.uids).size!==3)throw Error('当前矿道与计划不符，请重新规划。');
      };
      check();
      if(document.querySelector('#evt-pick.open'))throw Error('请先关闭游戏中已打开的选队窗口。');
      open.click();
      const wait=async (fn,reason)=>{
        for(let i=0;i<20;i++){
          const v=fn();if(v)return v;
          await new Promise(r=>setTimeout(r,35));
        }
        throw Error(reason);
      };
      const modal=await wait(()=>document.querySelector('#evt-pick.open:has(.ug-leg)'),'未打开地下通道选队窗口。');
      const select=()=>modal.querySelector('#evt-go [data-ug-from]');
      function guard(){
        const u=getSave()?.under;
        if(owner!==who()||owner!==trainer||u?.day!==d.day||(u.n??0)!==e.run||!modal.matches('.open')||
           !modal.querySelector('.ug-leg')||modal.querySelectorAll('#evt-team .slot').length!==3||
           (select()&&select().dataset.ugFrom!==String(e.bay)))throw Error('选队窗口或存档已变化，已停止操作。');
        if(!select()?branch.start!==1:![...select().options].some(o=>!o.disabled&&Number(o.value)===branch.start))
          throw Error('游戏当前不允许这个起点，请重新规划。');
      }
      guard();
      const search=modal.querySelector('#evt-search');
      if(!search)throw Error('未找到游戏的队员搜索框。');
      const old=search.value,tab=modal.querySelector('#evt-seg [data-tab].on')?.dataset.tab;
      const switchTab=t=>modal.querySelector('#evt-seg [data-tab="'+t+'"]:not(.on)')?.click();
      const query=name=>{search.value=name;search.dispatchEvent(new Event('input',{bubbles:true}))};
      const slots=()=>[...modal.querySelectorAll('#evt-team .slot.filled[data-uid]')];
      const ids=()=>slots().map(s=>s.dataset.uid);
      const wanted=branch.uids;
      const tap=el=>{
        guard();
        if(!el?.isConnected||!el.getClientRects().length||el.matches('.evt-lock,.ug-out,[disabled],[aria-disabled=true]'))throw Error('队员当前不可选，请检查占用和筛选条件。');
        const opt={bubbles:true,cancelable:true,button:0,pointerType:'mouse',pointerId:++pointer,isPrimary:true};
        el.dispatchEvent(new PointerEvent('pointerdown',{...opt,buttons:1}));
        el.dispatchEvent(new PointerEvent('pointerup',opt));
      };
      async function locate(uid){
        guard();
        const t=uid.startsWith('f:')?'lend':'pc';
        switchTab(t);
        const name=branch.names[wanted.indexOf(uid)];
        query(name);
        const el=await wait(()=>[...modal.querySelectorAll('#evt-'+t+' .pc-cell[data-uid]')].find(x=>x.dataset.uid===uid&&x.getClientRects().length),
          '找不到指定的 '+name+'，请检查好友、队员占用或搜索筛选。');
        if(el.matches('.evt-lock,.ug-out,[disabled],[aria-disabled=true]'))throw Error(name+' 当前不可用。');
        return el;
      }
      try{
        const before=ids();
        for(const uid of wanted)if(!before.includes(uid))await locate(uid);
        if(ids().join()!==before.join())throw Error('选队期间队员已变动，已停止。');
        let keep=0;
        while(keep<before.length&&before[keep]===wanted[keep])keep++;
        for(let i=before.length-1;i>=keep;i--){
          tap(slots()[i]);
          if(ids().join()!==before.slice(0,i).join())throw Error('移除队员未生效，请检查当前选队。');
        }
        for(let i=keep;i<wanted.length;i++){
          tap(await locate(wanted[i]));
          if(ids().join()!==wanted.slice(0,i+1).join())throw Error('游戏未按计划选中队员，请检查当前选队。');
        }
        guard();
        const floor=select();
        if(floor&&Number(floor.value)!==branch.start){
          floor.value=String(branch.start);
          floor.dispatchEvent(new Event('change',{bubbles:true}));
        }
        if(Number(select()?.value||1)!==branch.start||ids().join()!==wanted.join())throw Error('组队或起点未生效，请手动核对。');
        return '已选好 '+branch.theme+' 队伍，从 '+branch.start+' 层出发。请核对后手动派遣。';
      }finally{
        if(owner===who()&&modal.matches('.open')&&modal.querySelector('.ug-leg')){
          if(tab)switchTab(tab);
          query(old);
        }
      }
    }
    // Large snapshots live in a separate IndexedDB store, so they cannot
    // exhaust the game's localStorage budget. Serialize each owner's edits.
    const planNames=['方案一','方案二','方案三','方案四','方案五'];
    let plans=[],viewId='',writing=false;
    function planStore(owner,edit){
      return new Promise((resolve,reject)=>{
        if(!owner){reject(Error('请先载入存档'));return}
        const open=indexedDB.open('mintcat-underground',1);
        open.onupgradeneeded=()=>open.result.createObjectStore('routes');
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
          const db=open.result;
          const tx=db.transaction('routes',edit?'readwrite':'readonly');
          const store=tx.objectStore('routes'),request=store.get(owner);
          let list=[];
          tx.oncomplete=()=>{db.close();resolve(list)};
          tx.onabort=()=>{db.close();reject(tx.error)};
          request.onsuccess=()=>{
            list=(Array.isArray(request.result)?request.result:[]).filter(x=>x?.plan?.day&&Array.isArray(x.plan.events)).slice(0,5);
            if(edit){edit(list);store.put(list,owner)}
          };
        };
      });
    }
    async function changePlan(plan,removeId){
      const owner=trainer;
      if(writing||owner!==who())return;
      writing=true;
      const id=crypto.randomUUID();
      try{
        const updated=await planStore(owner,list=>{
          if(removeId){
            const i=list.findIndex(x=>x.id===removeId);
            if(i!==-1)list.splice(i,1);
          }else if(list.length<5)list.push({id,plan});
        });
        if(owner!==trainer||owner!==who())return;
        plans=updated;
        if(viewId&&!plans.some(x=>x.id===viewId))viewId='';
        if(lastData)render(lastData,true,true);
        status.textContent=removeId?'已删除方案。':plans.some(x=>x.id===id)?'已保存到本机，点击方案按钮可查看，再点一次返回。':'已保存五个方案，请先删除一个。';
      }catch{if(owner===trainer)status.textContent='无法保存或删除方案，请检查浏览器是否允许本地存储。'}
      finally{if(owner===trainer)writing=false}
    }
    const chance=p=>p<.0001?'<0.01%':(100*p).toFixed(2).replace(/\.?0+$/,'')+'%';
    function rollPanel(r,plan,stale,selected,tomorrow,hasJoint){
      const box=create('details',null,'day-totals mine-roll');
      box.dataset.key='roll';
      const head=create('summary'),balance=create('span',null,'mine-shards');
      const icon=create('img');icon.src='/assets/items/event-shard.png';icon.alt='碎片';icon.width=20;icon.height=20;icon.className='mc-shard-ic';
      balance.append(icon,create('b',count(r.balance)));
      head.append(create('strong','主题刷新'),balance);
      const b=plan?.budget;
      if(b&&!stale&&!selected){
        const badgeCls=b.status==='self'||b.status==='none'?'is-good':b.status==='surge'?'is-gold':'is-warn';
        head.append(create('span',b.label,'mine-roll-badge '+badgeCls));
      }
      head.append(create('span',!r.enabled?'未开放':!r.ready?'暂无可抽栏位':'下次 '+count(r.cost)+(r.balance<r.cost?' · 不足':''),'mine-roll-cost '+(r.balance<r.cost?'day-warn':'day-meta')));
      box.append(head);
      if(b&&!stale&&!selected){
        const bBox=create('div',null,'mine-budget-box is-'+b.status);
        const topLine=create('div',null,'mine-budget-top');
        topLine.append(
          create('b','每日直掉预算 · 约 '+count(b.dailyDirect)+' 碎片（不含晶洞）'),
          create('span','已刷 '+b.rrToday+' 次（'+count(b.spentToday)+'） · 覆盖上限 '+b.selfMaxRolls+' 次（多至尊日 '+b.surgeMaxRolls+' 次）','day-meta')
        );
        const ratio=b.dailyDirect>0?Math.min(1.35,b.projectedTotalCost/b.dailyDirect):0;
        const bar=create('div',null,'mine-budget-bar'),fill=create('i');
        fill.style.width=Math.min(100,Math.round(ratio*100))+'%';
        bar.append(fill);
        bBox.append(topLine,bar,create('div',b.detail,'day-meta'));
        box.append(bBox);
      }else if(r.enabled){
        if(!hasJoint)box.append(create('div',(r.rrToday?'今日已刷 '+r.rrToday+' 次（花 '+count(r.spentToday)+' 碎片）。':'')+'点「规划今日」后按当日自然直掉碎片（不含晶洞）评估高层至尊刷新建议。','day-meta mine-roll-tip'));
      }
      if(plan&&!stale&&!selected){
        const adv=create('div',null,'mine-roll-advice');
        if(plan.currentNoNeed&&!plan.targets.length){
          adv.append(create('div','当前无需刷新：'+(tomorrow?'明日':'本趟')+'现有条件已拿到全部可达至尊'+(plan.currentCurSup?'（'+plan.currentCurSup+' 颗）':'')+'，层数或普通奖励小幅差异无需消耗碎片。','day-gain mine-roll-calm'));
        }else{
          if(plan.currentNoNeed&&!tomorrow){
            adv.append(create('div','第 '+plan.currentIndex+' 趟当前空栏已覆盖全部可达至尊，本趟无需刷新；以下为后续稀缺高层至尊的刷新建议：','day-meta'));
          }
          for(const t of plan.targets){
            const card=create('div',null,'mine-roll-card is-'+t.kind+(t.tier==='tight'?' is-tight':''));
            const ch=create('div',null,'mine-roll-card-head');
            const title=t.kind==='now'
              ?'第 '+t.index+' 趟（本趟可刷）· 可多拿 +'+t.gainSup+' 至尊'+(t.floor?'（F'+t.floor+'）':'')
              :'第 '+t.index+' 趟 · F'+t.floor+' 至尊 · 仅 '+t.hits+'/'+t.totalThemes+' 主题可达';
            ch.append(create('strong',title));
            const tierLabel=t.tier==='self'?'直掉预算内':t.tier==='surge'?'多至尊日弹性':'预算偏紧·择优';
            ch.append(create('span',tierLabel,'mine-roll-tier is-'+t.tier));
            if(t.locked)ch.append(create('span','已锁定','mine-roll-tier is-lock'));
            card.append(ch);
            const tChips=create('div',null,'mine-roll-targets');
            tChips.append(create('span','建议刷到：','day-meta'));
            for(const th of t.themes){
              const pill=create('span',th.name+' F'+th.start+'→'+th.depth,'mine-roll-pill');
              tChips.append(pill);
            }
            card.append(tChips);
            if(t.blockedThemes?.length){
              card.append(create('div','提示：'+t.blockedThemes.map(x=>x.name+'（'+x.bay+'号栏探险中）').join('、')+'，收回该栏前刷新无法抽到。','day-warn'));
            }
            if(t.kind==='now'){
              if(t.stats&&!t.stats.impossible){
                card.append(create('div','同栏循环去重 · 单次命中 '+chance(t.stats.p1)+' · 预计 '+t.stats.avgRolls+' 次（约 '+count(t.stats.avgCost)+' 碎片）· 轮空上限约 '+t.stats.maxRolls+' 次（'+count(t.stats.maxCost)+' 碎片）','day-meta'));
              }else if(t.stats?.blockedByBusy){
                card.append(create('div','全部目标主题均在探险中，请先等对应栏位归来收回后再决定是否刷新。','day-warn'));
              }
              if(t.fullIdleStats&&t.stats&&!t.stats.impossible&&t.fullIdleStats.avgCost+20<t.stats.avgCost){
                card.append(create('div','省碎片技巧：等齐 '+t.fullIdleStats.idleCount+' 个空栏同刷，平均仅需 '+t.fullIdleStats.avgRolls+' 次（约 '+count(t.fullIdleStats.avgCost)+' 碎片）。','day-gain'));
              }
            }else if(t.stats){
              card.append(create('div','届时自然出现率约 '+chance(t.stats.naturalHit)+'；若未自然出现，预计补刷 '+t.stats.avgRolls+' 次（约 '+count(t.stats.avgCost)+' 碎片，最差约 '+t.stats.maxRolls+' 次）','day-meta'));
            }
            if(t.themes[0]?.team?.length)card.append(teamIcons(t.themes[0].team,{compact:true}));
            adv.append(card);
          }
          if(plan.wideCount>0){
            adv.append(create('div','另有 '+plan.wideCount+' 颗高层至尊超过半数主题可达，自然派遣即可，无需消耗碎片刷新。','day-meta'));
          }
        }
        box.append(adv);
      }
      if(!r.ready){
        box.append(create('div','请先打开游戏地下通道，确认空栏主题，结算完毕后再查看单次刷新概率。','day-meta mine-roll-tip'));
        return box;
      }
      const probWrap=create('details',null,'mine-roll-sub');
      probWrap.dataset.key='roll-probs';
      probWrap.append(create('summary','单次重抽全部空栏概率明细（'+r.idleCount+' 空栏 · '+r.chances.length+' 种可能主题）'));
      probWrap.append(create('div','一次重抽所有空栏，每栏按历史已抽去重循环。下方为单次刷新至少一栏抽到该主题的概率。','day-meta mine-roll-tip'));
      const grid=create('div',null,'mine-roll-grid');
      for(const t of r.chances){
        const cell=create('div');cell.append(create('span',t.name),create('b',chance(t.p)));grid.append(cell);
      }
      probWrap.append(grid);
      const bays=create('div',null,'mine-roll-bays');
      for(const by of r.bays){
        const row=create('div',null,'mine-roll-bay');
        const groups=new Map();
        for(const t of by.options){
          const k=chance(t.p);
          if(!groups.has(k))groups.set(k,[]);
          groups.get(k).push(t.name);
        }
        row.append(create('b',(by.bay+1)+' 号栏'));
        const list=create('div',null,'mine-roll-bay-list');
        for(const [p,names] of groups){
          const line=create('div',null,'mine-roll-bay-line');
          line.append(create('span',names.join('、')),create('em','各 '+p));
          list.append(line);
        }
        row.append(list);
        bays.append(row);
      }
      probWrap.append(bays);
      box.append(probWrap);
      return box;
    }
    // Conditional plans use only replayed triples. Never mutate the actual
    // schedule, its expected value, or the solver's proof when browsing.
    const jointCmp=(a,b)=>{
      for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>1e-8)return b[i]-a[i];
      return 0;
    };
    function jointModel(j){
      const names=new Map(j.themes.map(x=>[x.key,x.label]));
      const busy=new Map(j.bays.filter(x=>x.active).map(x=>[x.active,x.until]));
      const shown=new Set(j.bays.filter(x=>!x.active).map(x=>x.next));
      const groups=j.groups.map((g,i)=>{
        const choices=g.choices.map((r,id)=>{
          const team=r.team.map(k=>j.people[k]),uids=team.map(m=>m.uid),l=r.loot;
          const points=[4,3,9,2,1,0].reduce((s,k,q)=>s+l[k]*(j.weights?.[q]||0),0);
          const score=[l[4],r.floors.filter(f=>f>=370).length,
            i===0&&shown.has(r.key)?1:0,-Number(busy.has(r.key)),
            l[3]-(j.mu?r.ms/j.mu:0),l[9],r.shards,l[2],l[1],l[0],r.other,-r.ms];
          if(j.mode==='points')score.unshift(points);
          const mask=r.team.reduce((m,k)=>m|(1n<<BigInt(k)),0n);
          return {...r,id,i,team,uids,mask,points,score,theme:names.get(r.key),seed:g.seed,index:g.index};
        });
        return {...g,choices,sorted:choices.slice().sort((a,b)=>jointCmp(a.score,b.score))};
      });
      return {j,groups,shown,busy,names};
    }
    const matchLock=(r,lk)=>r&&lk&&lk.key===r.key&&lk.start===r.start&&r.uids.every((u,i)=>u===lk.uids[i]);
    function itinerary(m,picks){
      const slots=m.j.bays.map(x=>x.until),used=new Map(m.busy),times=[];
      let now=0;
      for(const r of picks){
        if(!r)continue;
        now=Math.max(now,Math.min(...slots),used.get(r.key)||0);
        const i=slots.indexOf(Math.min(...slots));
        slots[i]=now+r.ms;used.set(r.key,slots[i]);times.push(now);
      }
      return {times,late:m.j.at+now>=m.j.deadline};
    }
    // Place scarce assignments first. Bound the beam and reserve locked
    // individuals before choosing a single unlocked crew.
    function jointBest(m,pins,force=null){
      const fixed=[],free=[];
      let reserved=0n;
      for(const g of m.groups){
        const lock=pins.get(g.seed);
        const r=lock?g.choices.find(x=>matchLock(x,lock)):null;
        if(lock&&!r)return null;
        if(!r){free.push(g);continue}
        if((reserved&r.mask)!==0n)return null;
        reserved|=r.mask;fixed[r.i]=r;
      }
      const options=free.map(g=>{
        const list=g.sorted.filter(r=>!(r.mask&reserved)&&(g.seed!==force?.seed||r.key===force.key&&r.loot[4]>=force.min));
        const top=list[0]?.loot[4]||0;
        return {g,list,top,hits:list.filter(x=>x.loot[4]===top).length};
      }).sort((a,b)=>b.top-a.top||a.hits-b.hits);
      let beam=[{used:reserved,path:fixed,score:[]}];
      for(const {list} of options){
        const grown=[];
        for(const b of beam){
          let accepted=0;const rosters=new Set();
          for(const r of list){
            if(r.mask&b.used||rosters.has(r.mask))continue;
            const path=b.path.slice();path[r.i]=r;
            if(itinerary(m,path).late)continue;
            rosters.add(r.mask);
            const score=r.score.map((v,k)=>v+(b.score[k]||0));
            grown.push({path,used:b.used|r.mask,score});
            if(++accepted===18)break;
          }
        }
        grown.sort((a,b)=>jointCmp(a.score,b.score));
        const unique=new Set();beam=[];
        for(const b of grown){
          if(unique.has(b.used))continue;
          unique.add(b.used);beam.push(b);
          if(beam.length>=56)break;
        }
        if(!beam.length)return null;
      }
      return beam.find(b=>!itinerary(m,b.path).late)?.path||null;
    }
    // Try whole itineraries for alternative high-floor themes, never a
    // single crew on its own. One result per theme, respecting manual pins.
    function jointVariants(m,pins,plan){
      const variants=[];
      if(!plan)return variants;
      for(const r of plan){
        if(pins.has(r.seed)||!r.floors.some(f=>f>=370))continue;
        const keys=[...new Set(m.groups[r.i].sorted.filter(x=>x.loot[4]>=r.loot[4]&&x.floors.some(f=>f>=370)).map(x=>x.key))];
        if(keys.length<2)continue;
        for(const key of [r.key,...keys.filter(k=>k!==r.key)]){
          const path=key===r.key?plan:jointBest(m,pins,{seed:r.seed,key,min:r.loot[4]});
          if(!path)continue;
          variants.push({path,key,i:r.i,trip:r.index,total:path.reduce((s,x)=>s+x.loot[4],0)});
          if(variants.length===3)break;
        }
        if(variants.length>1)break;
        variants.length=0;
      }
      return variants;
    }
    const clashes=(picks,r)=>picks.filter(x=>x&&x.i!==r.i&&(x.mask&r.mask)!==0n);
    const newLock=(r,d)=>({uids:r.uids,i:r.i,index:r.index,start:r.start,seed:r.seed,key:r.key,theme:r.theme,floor:Math.max(0,...r.floors),team:r.team,day:d.day});
    let jointView=null;
    function jointState(d,selected){
      const key=[trainer,d.day,d.joint.id,selected?.id||'live'].join(':');
      if(jointView?.key===key)return jointView;
      const m=jointModel(d.joint),pins=selected?new Map():locks;
      const saved=d.selection;
      const initial=jointBest(m,pins);
      const picks=m.groups.map((g,i)=>g.choices[saved?.choices?.[i]]||initial?.[i]||g.sorted.find(r=>matchLock(r,pins.get(g.seed)))||g.sorted.find(r=>r.primary&&r.key===g.shown)||g.sorted[0]);
      jointView={key,m,picks,rolls:saved?.rolls,open:-1,mc:null,initial,pinKey:JSON.stringify([...pins])};
      return jointView;
    }
    function jointSave(d){
      if(!d?.joint)return d;
      const v=jointState(d,null);
      return {...d,selection:{choices:v.picks.map(x=>x?.id),rolls:v.rolls}};
    }
    // Sample the game's without-replacement cycle. An unfilled gap is
    // conditional on that prefix, never silently treated as four idle bays.
    function drawWindows(m,picks,pins,rolls,rr,unit){
      const {j,groups}=m;
      const bits=new Map(j.themes.map((x,i)=>[x.key,1<<i])),bit=k=>bits.get(k)||0;
      const index=picks.findIndex(r=>r?.floors.some(f=>f>=250));
      if(index<0)return {note:'没有高层至尊目标，建议保留碎片。'};
      const prefix=picks.slice(0,index);
      const targets=[];
      let candidates=0n;
      for(let i=index;i<Math.min(index+2,picks.length);i++){
        const r=picks[i];
        if(!r?.floors.some(f=>f>=250))break;
        const opts=groups[i].sorted.filter(x=>x.floors.length>=r.floors.length&&r.floors.every(f=>x.floors.includes(f))&&
          (!pins.has(r.seed)||matchLock(x,pins.get(r.seed)))&&!(x.mask&candidates)&&!clashes(picks,x).length);
        const routes=new Map();
        for(const x of [r,...opts])if(!routes.has(x.key))routes.set(x.key,x);
        targets.push([...routes.values()]);
        for(const x of routes.values())candidates|=x.mask;
      }
      const title=targets.map(opts=>'第 '+opts[0].index+' 趟 '+opts.map(r=>r.theme).join(' / ')).join(' → ');
      const all=(1<<j.themes.length)-1;
      let state=1013+j.base;
      const pick=(a,b=0,c=0,d=0,e=0)=>{
        let mask=all;
        for(const ban of [a,b,c,d,e]){
          if(!(mask&~ban))break;
          mask&=~ban;
        }
        let n=0;
        for(let x=mask;x;x&=x-1)n++;
        state=(Math.imul(1664525,state)+1013904223)>>>0;
        let k=Math.floor(state/4294967296*n);
        while(k-->0)mask&=mask-1;
        return mask&-mask;
      };
      const base=j.bays.map(b=>({now:bit(b.active),next:bit(b.next),seen:b.seen.reduce((s,t)=>s|bit(t),0),end:b.until}));
      if(!j.enabled||j.themes.length>30||!base.every(b=>b.next))return {title,note:'矿道未显示完整，请打开游戏地下通道后再规划。'};
      const send=(bays,b,r,at)=>{
        let busy=0,queue=0;
        for(const slot of bays)if(slot!==b){busy|=slot.now||slot.next;queue|=slot.next}
        b.now=b.next;b.seen=0;b.end=at+r.ms;b.next=pick(b.now,busy,queue);
      };
      function collect(bays,t){
        for(const b of bays)if(b.now&&b.end<=t)b.now=0;
        let busy=0,queue=0;
        for(const b of bays){busy|=b.now;if(b.now)queue|=b.next}
        for(const b of bays)if(!b.now){
          if(busy&b.next)b.next=pick(busy,queue|bays.reduce((m,s)=>s===b?m:m|s.next,0));
          busy|=b.next;
        }
      }
      function refresh(bays){
        let busy=0,queue=0,old=0;
        for(const b of bays)if(b.now){busy|=b.now;queue|=b.next}else old|=b.next;
        for(const b of bays)if(!b.now){
          const k=pick(b.next,busy,old,b.seen,queue);
          b.seen=b.seen&k?b.next:b.seen|b.next;
          b.next=k;busy|=k;
        }
      }
      const start=()=>base.map(b=>({...b}));
      const prep=bays=>{
        collect(bays,0);
        for(const r of prefix){
          const b=bays.find(x=>!x.now&&x.next===bit(r.key));
          if(!b)return false;
          send(bays,b,r,0);
        }
        return true;
      };
      const fixture=start();
      if(!prep(fixture))return {title,note:'先完成前面的趟次。下次刷新会重抽全部空栏，届时再按实际栏位估算。'};
      const waits=[...new Set([0,...fixture.map(b=>b.end)])].sort((a,b)=>a-b);
      const windows=[];
      const sample=1200;
      for(const delay of waits){
        const idle=fixture.filter(b=>!b.now||b.end<=delay).length;
        if(idle<targets.length||j.at+delay>=j.deadline)continue;
        const time=itinerary(m,picks).times;
        if(j.mode==='speed'&&time.at(-1)+delay+j.at>=j.deadline)continue;
        let hits=0,spent=0;
        for(let trial=0;trial<sample;trial++){
          const bays=start();prep(bays);collect(bays,delay);
          let cost=0,q=0;
          for(;;){
            if(q===targets.length){hits++;break}
            const next=targets[q].find(x=>bays.some(b=>!b.now&&b.next===bit(x.key)));
            if(next){
              const bay=bays.find(b=>!b.now&&b.next===bit(next.key));
              send(bays,bay,next,delay);q++;continue;
            }
            if(cost>=rolls)break;
            refresh(bays);spent+=(rr+(++cost))*unit;
          }
        }
        windows.push({delay,idle,p:hits/sample,price:Math.round(spent/sample)});
      }
      if(!windows.length)return {title,note:'截止前空栏不足，建议先按现有矿道派遣。'};
      const best=windows.reduce((a,b)=>b.p>a.p+.025?b:a);
      return {title,windows,best};
    }
    function jointPanel(d,selected,stale,running,save,data,tomorrow){
      const v=jointState(d,selected),{m}=v,{j,groups}=m;
      const root=create('section',null,'mc-joint');
      const pins=selected?new Map():locks;
      const initiallyDisabled=save.disabled;
      const pinKey=JSON.stringify([...pins]);
      if(v.pinKey!==pinKey){v.initial=jointBest(m,pins);v.presets=null;v.pinKey=pinKey}
      const presets=v.presets??=jointVariants(m,pins,v.initial);
      const sameDay=!!(d&&data&&(tomorrow?d.day>data.day&&data.left===0:d.day===data.day&&data.left>0));
      const lockOff=running||!!selected||!sameDay;
      const sentBefore=tomorrow?0:(data.perDay-data.left);
      const label=t=>create('span',t,'jc-sub');
      const btn=(t,action,off=false,cls='')=>{
        const el=create('button',t,'jc-btn '+cls);el.type='button';el.disabled=off;el.onclick=action;return el;
      };
      const clock=ms=>new Date(ms).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
      const resource=(grade,n)=>{
        const el=create('span',null,'jc-amount'),ic=grade<0?create('img'):geodeIcon(grade);
        if(grade<0){ic.src='/assets/items/event-shard.png';ic.alt='直掉碎片';ic.title='直掉碎片'}
        el.append(ic,create('b',count(n)));return el;
      };
      const team=(r,small=false)=>{
        const line=create('div',null,small?'jc-team jc-small':'jc-team');
        const conflicts=clashes(v.picks,r);
        for(const [k,mon] of r.team.entries()){
          const bad=conflicts.some(x=>x.uids.includes(r.uids[k]));
          const cell=create('div',null,'jc-member'+(bad?' jc-bad':''));
          const icons=teamIcons([mon],{compact:true});
          cell.append(icons,create('span',mon.name));
          if(bad)cell.title='与第 '+conflicts.filter(x=>x.uids.includes(r.uids[k])).map(x=>x.index).join('、')+' 趟冲突';
          line.append(cell);
        }
        return line;
      };
      function redraw(){
        const {picks}=v;
        const bad=picks.filter(r=>r&&clashes(picks,r).length);
        const broken=picks.some(x=>!x)||picks.length!==groups.length;
        const late=itinerary(m,picks).late;
        const valid=!bad.length&&!broken&&!late;
        const totals=fn=>picks.reduce((s,r)=>s+(r?fn(r):0),0);
        const target=picks.filter(r=>r?.floors.length);
        const head=create('div',null,'jc-head'),intro=create('div');
        const best=target.slice().sort((a,b)=>b.floors.length-a.floors.length||b.depth-a.depth)[0];
        intro.append(label((j.mode==='speed'?'速通':j.mode==='points'?'积分':'定价')+' · 多趟配队 · '+(selected?'已保存':stale?'上次试算':'条件方案')),
          create('strong',bad.length?'先解决队员冲突':broken?'部分趟次暂无组合':late?'预计超过出发截止时间':best?'优先保留第 '+best.index+' 趟 '+best.theme:'已按可用队员组合'),
          label('按抽中所选主题汇总 · 不计入下方未刷新排程'));
        head.append(intro);
        if(valid){
          const nums=create('div',null,'jc-nums');
          for(const [grade,name,n] of [[4,'至尊',totals(r=>r.loot[4])],[3,'传说',totals(r=>r.loot[3])],[-1,'直掉',totals(r=>r.shards)]]){const el=create('div');el.append(resource(grade,n),label(name));nums.append(el)}
          head.append(nums);
        }
        const bar=create('div',null,'jc-bar'),tools=create('div',null,'jc-tools');
        const repair=()=>{
          const win=v.initial?.slice();
          if(!win){v.msg='当前锁定或时间限制下未找到完整组合。请调整锁队或重新规划。'}
          else{v.picks=win;v.msg='';v.open=-1}
          redraw();
        };
        const lockableTarget=target.filter(r=>r.index>sentBefore);
        const allTargetLocked=lockableTarget.length>0&&lockableTarget.every(r=>matchLock(r,pins.get(r.seed)));
        const batch=btn(allTargetLocked?'✓ 已锁目标队':'锁定目标队',()=>{
          const nextSeeds=new Set(lockableTarget.map(r=>r.seed));
          for(const r of lockableTarget){
            for(const other of pins.values()){
              if(nextSeeds.has(other.seed))continue;
              const hit=r.uids.filter(u=>other.uids.includes(u));
              if(hit.length){
                const names=hit.map(u=>r.team?.find((_,idx)=>r.uids[idx]===u)?.name||u).join('、');
                v.msg=lockNotice='第 '+r.index+' 趟与第 '+other.index+' 趟已锁定队员冲突（'+names+'），请先取消冲突锁定。';
                status.textContent=lockNotice;redraw();return;
              }
            }
          }
          for(const r of lockableTarget)pins.set(r.seed,newLock(r,d));
          lockNotice='';v.msg='';v.open=-1;render(lastData,true,true);
        },lockOff||!valid||!lockableTarget.length||allTargetLocked,'mine-lock-btn'+(allTargetLocked?' is-locked':''));
        tools.append(btn('推荐组合',repair,false,'jc-recommend'));
        if(!selected)tools.append(batch);
        const start=groups[0].index,end=groups.at(-1).index;
        bar.append(create('b',start===end?'第 '+start+' 趟':'第 '+start+'–'+end+' 趟联排'),tools);
        const grid=create('div',null,'jc-grid');
        const statusBox=create('div',null,'jc-status'+(!valid||v.msg?' jc-warn':''));
        const lockMismatch=picks.some(r=>r&&pins.has(r.seed)&&!matchLock(r,pins.get(r.seed)));
        if(lockMismatch)batch.disabled=true;
        save.disabled=initiallyDisabled||lockMismatch||!valid;
        const row=create('div',null,'jc-tools jc-presets');
        if(presets.length){
          row.append(label('第 '+presets[0].trip+' 趟'));
          for(const {path,key,i,total} of presets){
            const opt=btn(m.names.get(key)+'优先 · '+total+' 至尊',()=>{
              v.picks=path.slice();v.open=-1;v.msg='';redraw();
            },false,'jc-preset');
            opt.setAttribute('aria-pressed',String(path.every((x,k)=>x===picks[k])));
            opt.title='按此主题重选整组队伍，保留已锁项。第 '+path[i].index+' 趟可达 '+path[i].depth+' 层';
            row.append(opt);
          }
        }
        if(v.msg)statusBox.append(create('span',v.msg));
        else if(bad.length||lockMismatch){
          const names=[...new Set(bad.flatMap(r=>r.team.filter((_,k)=>clashes(picks,r).some(x=>x.uids.includes(r.uids[k]))).map(x=>x.name)))];
          statusBox.append(create('span',bad.length?'重复占用 · '+names.join('、'):'部分选项与已锁队伍不同'),btn('解决冲突',repair,false,'jc-resolve'));
        }else if(late||broken)statusBox.append(create('span','请缩短用时或换队后再比较。'));
        else{
          statusBox.append(create('span','✓ 队员无重复'+(pins.size&&!selected?' · 已锁 '+pins.size+' 趟':'')+' · '+(j.mode==='points'?count(totals(r=>r.points))+' 分 · ':'')+'糖果 '+count(totals(r=>daySweets(r)))+' · 其他物品 '+count(totals(r=>r.other))+' 件'));
          if(pins.size&&!lockOff){
            const quickRun=btn('带锁重排',()=>{
              quickRun.disabled=true;viewId='';
              void perform('daily',{tomorrow:!!tomorrow,keeps:lockPayload()});
            },false,'jc-resolve');
            statusBox.append(quickRun);
          }
        }
        root.replaceChildren(head,bar,...(presets.length?[row]:[]),statusBox,grid);
        for(const [i,g] of groups.entries()){
          const r=picks[i];if(!r)continue;
          const box=create('article',null,'jc-trip');box.dataset.trip=g.index;
          const first=create('div',null,'jc-line'),theme=create('div',null,'jc-line jc-theme');
          const busy=m.busy.has(r.key),now=m.shown.has(r.key)&&!picks.slice(0,i).some(x=>x?.key===r.key);
          const frozen=pins.get(g.seed),locked=matchLock(r,frozen);
          first.append(create('b','第 '+g.index+' 趟'),label(locked?'已锁定':busy?'占用至 '+clock(j.at+m.busy.get(r.key)):now?'空栏已显示':'需确认主题'));
          theme.append(create('strong',r.theme),label(r.start+' → '+r.depth+' 层'));
          const hit=create('div',null,'jc-hit');
          if(r.floors.length)hit.append(geodeIcon(4),create('span',r.floors.join(' / ')+' 层'));
          else hit.append(label('无需为普通奖励刷新'));
          const loot=create('div',null,'jc-loot');
          loot.append(resource(3,r.loot[3]),resource(-1,r.shards),label('约 '+Math.round(r.ms/60000)+' 分'));
          const same=g.choices.filter(x=>x.key===r.key),fits=same.filter(x=>!clashes(picks,x).length);
          const actions=create('div',null,'jc-actions');
          const change=btn((v.open===i?'收起':'换队或主题')+' · '+fits.length+'/'+same.length,()=>{v.open=v.open===i?-1:i;redraw()},false,'jc-swap');
          change.title='当前主题与其他趟兼容的队伍数 / 当前主题候选数';change.setAttribute('aria-expanded',String(v.open===i));
          actions.append(change);
          if(!selected){
            const tripLockOff=lockOff||g.index<=sentBefore;
            const lock=btn(locked?'✓ 已锁定':'锁定此队',()=>{toggleLock(newLock(r,d))},tripLockOff,'mine-lock-btn'+(locked?' is-locked':''));
            lock.title=locked?'点击取消锁定这支队伍':tripLockOff?'该趟已出发或跨日，请先重新规划':'锁定这支队伍，用于带锁重排';
            lock.setAttribute('aria-pressed',String(!!locked));actions.append(lock);
          }
          box.append(first,theme,hit,team(r),loot,label('糖果 '+daySweets(r)+'（神奇 '+r.loot[9]+'） · 其他物品 '+r.other),actions);
          grid.append(box);
          if(v.open!==i)continue;
          const picker=create('section',null,'jc-picker'),top=create('div',null,'jc-line');
          top.append(create('strong','第 '+r.index+' 趟 · '+g.choices.length+' 个候选'),btn('关闭',()=>{v.open=-1;redraw()}));
          picker.append(top,label(frozen?'本趟已锁，先解锁再换队。':'可选择冲突队查看影响，解决后再锁定。'));
          const allKeys=new Set([r.key,...g.sorted.map(x=>x.key)]);
          for(const k of allKeys){
            const items=g.sorted.filter(x=>x.key===k).sort((a,b)=>Number(!!clashes(picks,a).length)-Number(!!clashes(picks,b).length));
            const set=create('details',null,'jc-set'),ok=items.filter(x=>!clashes(picks,x).length).length;
            set.append(create('summary',m.names.get(k)+'　'+ok+' / '+items.length+' 兼容　最多 '+Math.max(...items.map(x=>x.loot[4]))+' 至尊'));
            const populate=()=>{
              if(set.childElementCount>1)return;
              for(const choice of items){
                const conflict=clashes(picks,choice);
                const choose=btn(null,()=>{
                  v.picks[i]=choice;v.open=-1;v.msg='';redraw();
                  root.querySelector('[data-trip="'+g.index+'"] .jc-swap')?.focus({preventScroll:true});
                },!!frozen,'jc-option');
                choose.dataset.theme=choice.key;choose.dataset.depth=choice.depth;
                choose.setAttribute('aria-pressed',String(choice===r));
                choose.append(team(choice,true),label(choice.start+' → '+choice.depth+' 层 · 至尊 '+choice.loot[4]+(choice.floors.length?'（'+choice.floors.join('/')+'）':'')+' · 传说 '+choice.loot[3]+' · 直掉 '+choice.shards+' · 糖果 '+daySweets(choice)+' · 其他物品 '+choice.other+' · '+Math.round(choice.ms/60000)+' 分'));
                if(conflict.length)choose.append(create('span','与第 '+conflict.map(x=>x.index).join('、')+' 趟重复','jc-conflict'));
                set.append(choose);
              }
            };
            set.ontoggle=()=>{if(set.open)populate()};
            if(k===r.key){set.open=true;populate()}
            picker.append(set);
          }
          grid.append(picker);
        }
        if(!valid||lockMismatch||!d.refreshPlan?.budget)return;
        const b={...d.refreshPlan.budget};
        const known=b.activeShards+totals(r=>r.shards);
        const active=j.bays.filter(x=>x.active).length;
        b.dailyDirect=Math.round(known*(1+Math.max(0,start-1-active)/(picks.length+active)));
        const covered=Math.floor((Math.sqrt(1+8*b.dailyDirect/b.unitCost)-1)/2);
        b.surgeMaxRolls=covered+2;
        b.remainSelfRolls=Math.max(0,covered-b.rrToday);
        const budget=create('div',null,'jc-budget'),side=create('div'),right=create('div'),sl=create('div',null,'jc-slider');
        const rr=b.rrToday,unit=b.unitCost,stock=b.balance;
        let max=Math.max(0,b.surgeMaxRolls-rr);
        const cost=n=>unit*n*(2*rr+n+1)/2;
        while(max&&cost(max)>stock)max--;
        const field=create('input');field.type='range';field.min=0;field.max=max;field.step=1;
        field.value=v.rolls=Math.min(max,v.rolls??b.remainSelfRolls);
        field.setAttribute('aria-label','最多再刷次数');
        const out=create('div',null,'jc-line'),title=create('div',null,'jc-line');
        title.append(create('strong','今日碎片预算'),resource(-1,stock));
        if(d.projected)title.firstChild.textContent='明日碎片预算';
        const meter=create('div',null,'jc-track'),spent=create('i'),extra=create('b');
        meter.append(spent,extra);
        const info=create('div',null,'jc-sub');
        const minus=btn('−',()=>{field.stepDown();update()}),plus=btn('+',()=>{field.stepUp();update()});
        sl.append(minus,field,plus);
        side.append(title,out,sl,label('已刷 '+rr+' 次 · 已花 '+count(b.spentToday)+' · 直掉估算 '+count(b.dailyDirect)),meter,info);
        budget.append(side,right);root.append(budget);
        let pending;
        function update(){
          const n=v.rolls=+field.value,total=cost(n)+b.spentToday,balance=b.dailyDirect-total;
          minus.disabled=n<=0;plus.disabled=n>=max;
          out.replaceChildren(create('b','最多再刷 '+n+' 次'),label('下次 '+unit*(rr+1)));
          const scale=Math.max(1,total,b.dailyDirect)/100;
          spent.style.width=b.spentToday/scale+'%';extra.style.width=cost(n)/scale+'%';
          extra.classList.toggle('jc-over',balance<0);
          info.textContent='最多再花 '+count(cost(n))+' · 累计 '+count(total)+' · '+(balance<0?'超直掉 ':'余 ')+count(Math.abs(balance))+' 碎片（不含晶洞）';
          clearTimeout(pending);
          right.replaceChildren(create('strong','刷新时机'),label('正在估算可用空栏…'));
          pending=setTimeout(()=>{
            if(!right.isConnected)return;
            const sig=[...picks.map(r=>r.id),...[...pins.entries()].map(([k,lk])=>k+':'+lk.key+':'+lk.start),n].join('/');
            if(v.mc?.sig!==sig)v.mc={sig,result:drawWindows(m,picks,pins,n,rr,unit)};
            const {title,windows,best,note}=v.mc.result;
            right.replaceChildren(create('strong','等几个空栏再刷合适？'));
            if(title)right.append(label(title));
            if(note){right.append(label(note));return}
            for(const w of windows){
              const row=create('div',null,'jc-window'),track=create('div',null,'jc-track'),val=create('b');
              val.style.width=100*w.p+'%';track.append(val);if(w===best)row.classList.add('jc-best');
              row.append(label(w.idle+' 栏 · '+(w.delay?clock(j.at+w.delay):'出发后')),track,create('b',(100*w.p).toFixed(1)+'%'));right.append(row);
            }
            right.append(label(best.p===1&&best.price===0?'可直接用现有主题，无需刷新。':(best.p?'预计平均再花 '+count(best.price)+' 碎片':'本轮未命中')+' · 仅估算凑齐上方主题的机会。刷新会换掉所有空栏，已达标就停。'));
          },85);
        }
        field.oninput=update;update();
      }
      const daySweets=r=>r.loot.slice(5,10).reduce((s,n)=>s+n,0);
      redraw();return root;
    }
    function dailyPanel(data){
      const calculating=data.progress!=null, running=calculating||data.paused;
      const selected=plans.find(x=>x.id===viewId),d=selected?.plan||data.daily;
      const tomorrow=d?.projected&&d.day>data.day;
      const only=(d?.goal||goal)==='supreme',stale=selected?d.day!==data.day&&!tomorrow:data.dailyStale;
      const title=selected?planNames[plans.indexOf(selected)]+' · '+d.day:stale?'上次排程':(calculating?data.tomorrow:tomorrow)?'明日排程':'今日排程';
      const card=foldSection(title,d?'已排 '+d.n+' 趟 · '+d.events.length+' 步':'全仓库配队 · 最多 '+data.perDay+' 趟','day-route',true);
      card.classList.add('day-panel');
      const tools=create('div',null,'day-tools'),label=create('label',null,'pcp-day-switch'),box=create('input');
      box.id='mine-supreme-only';box.type='checkbox';box.checked=goal==='supreme';box.disabled=running;box.setAttribute('role','switch');
      label.append(box,create('span','至尊优先'));
      const save=create('button','保存方案','day-save');
      save.id='mine-save';save.type='button';
      save.disabled=calculating||!!selected||!d?.n||plans.length>=5;
      save.title=plans.length>=5?'已保存五个方案，请先删除一个':'保存当前排程到本机';
      save.onclick=()=>void changePlan(jointSave(d));
      tools.append(label,save);
      const shelf=create('div',null,'mine-saved');
      for(const [i,x] of plans.entries()){
        const pair=create('div',null,'mine-slot');
        const show=create('button',planNames[i]),del=create('button','×');
        show.type=del.type='button';show.title=x.plan.day+' · '+x.plan.n+' 趟';
        show.disabled=calculating;show.setAttribute('aria-pressed',String(x===selected));
        show.onclick=()=>{viewId=x===selected?'':x.id;render(lastData,true,true)};
        del.setAttribute('aria-label','删除'+planNames[i]);del.onclick=()=>void changePlan(null,x.id);
        pair.append(show,del);shelf.append(pair);
      }
      if(plans.length)tools.append(shelf);
      const actions=create('div',null,'mine-dates');
      for(const next of [true,false]){
        const button=create('button',calculating&&!!data.tomorrow===next?'正在规划…':next?'规划明日':'规划今日','primary');
        button.type='button';button.id=next?'mine-tomorrow':'mine-day-plan';
        button.disabled=running||(next?data.left!==0:data.left===0);
        if(next)button.title='今日派遣次数用完后即可预排下一游戏日，无需等队伍收回';
        button.onclick=()=>{
          button.disabled=true;viewId='';
          const kps=only&&locks.size?lockPayload():[];
          void perform('daily',{tomorrow:next,...(kps.length?{keeps:kps}:{})});
        };
        actions.append(button);
      }
      tools.append(actions);card.append(tools);filters(card,running,box);verificationControls(card,running,calculating);
      // Prune locks belonging to another day
      const targetDay=tomorrow?d.day:data.day;
      if(!selected)for(const [seed,lk] of locks)if(!tomorrow&&lk.index<=data.perDay-data.left)locks.delete(seed);
      for(const [seed,lk] of [...locks])if(lk.day&&lk.day!==targetDay)locks.delete(seed);
      if(only&&!selected&&(locks.size||lockNotice)){
        const lBar=create('div',null,'mine-locks-bar');
        lBar.id='mine-locks-bar';
        const lHead=create('div',null,'mine-locks-head');
        lHead.append(create('strong','已锁定队伍（'+locks.size+' 趟）'));
        const lBtns=create('div',null,'mine-locks-acts');
        if(locks.size){
          const clearBtn=create('button','清空锁定','day-save');
          clearBtn.id='mine-locks-clear';clearBtn.type='button';clearBtn.disabled=running;
          clearBtn.onclick=()=>{locks.clear();lockNotice='';render(lastData,true,true)};
          const runBtn=create('button','带锁重排 · '+(strategy==='speed'?'速通':verify==='sample'?'候选验证':'快速规划'),'primary');
          runBtn.id='mine-locks-run';runBtn.type='button';runBtn.disabled=running||(tomorrow?data.left!==0:data.left===0);
          runBtn.onclick=()=>{
            runBtn.disabled=true;viewId='';
            void perform('daily',{tomorrow:!!tomorrow,keeps:lockPayload()});
          };
          lBtns.append(clearBtn,runBtn);
        }
        lHead.append(lBtns);
        lBar.append(lHead);
        if(lockNotice)lBar.append(create('div',lockNotice,'day-warn'));
        const lItems=create('div',null,'mine-locks-list');
        for(const lk of [...locks.values()].sort((a,b)=>a.index-b.index)){
          const item=create('div',null,'mine-lock-item');
          const meta=create('div',null,'mine-lock-meta');
          meta.append(create('b','第 '+lk.index+' 趟'+(lk.floor?' · F'+lk.floor:'')),create('span',lk.theme+' · '+lk.start+'层起','day-meta'));
          const rm=create('button','×','mine-lock-rm');
          rm.type='button';rm.disabled=running;rm.setAttribute('aria-label','取消第 '+lk.index+' 趟锁定');
          rm.onclick=()=>{locks.delete(lk.seed);lockNotice='';render(lastData,true,true)};
          item.append(meta,teamIcons(lk.team,{compact:true}),rm);
          lItems.append(item);
        }
        if(locks.size)lBar.append(lItems);
        card.append(lBar);
      }
      const hasJoint=only&&d?.joint?.groups?.length&&d.joint.groups.every(g=>g.choices.length);
      if(hasJoint)card.append(jointPanel(d,selected,stale,running,save,data,tomorrow));
      if(data.refresh)card.append(rollPanel(data.refresh,hasJoint?null:d?.refreshPlan,stale,!!selected,!!tomorrow,hasJoint));
      const note=(s,cls='day-note')=>card.append(create('div',s,cls));
      if(d?.engine){
        const {level,mode,played,hits,teams,weights:w}=d.engine;
        note((mode==='points'?'积分 · '+(d.loot[4]*w[0]+d.loot[3]*w[1]+d.loot[9]*w[2]+d.loot[2]*(w[3]||0)+d.loot[1]*(w[4]||0)+d.loot[0]*(w[5]||0)).toFixed(1)+' 分':mode==='speed'?'速通':'定价')+' · '+['原生','缓存','同步'][level]+' · '+teams+' 队 · 实测 '+played+' · 复用 '+hits,'day-meta');
      }
      if(selected)note('正在查看已保存的排程，时间和队员以保存时为准。再次点击所选方案可返回。','day-meta');
      if(tomorrow)note('预排 '+d.day+' · 按游戏日重置并收回在途队伍后出发。按当前仓库和好友估算，届时请核对矿道、队员及掉落。','day-meta');
      if(data.cloud)note('联网派遣可能使用服务器随机值。可达楼层和掉落为本地估算，出发后请看在途记录。');
      note(data.loanCount?'已纳入 '+data.loanCount+' 只好友宝可梦，每队最多借 1 只。好友加成只影响金币、道具和碎片，排程按基础收益计算。':
        data.friendsLoaded?'暂无符合条件的好友宝可梦。':'好友列表尚未载入。想借用时，请先打开游戏好友页，再点规划。');
      note('派遣次数以出发时的游戏日为准，跨日收回不额外扣次数。');
      const comparisons=data.active.filter(a=>a.note);
      if(comparisons.length){
        const review=create('div',null,'pcp-day-review');
        review.append(create('b','派遣核对'));
        for(const a of comparisons){
          const diff=a.depth-a.note.planned;
          review.append(create('div',(a.bay+1)+' 号栏 · '+a.theme+' · 计划 '+a.note.planned+' 层 → 出发记录 '+a.depth+' 层'+(diff?'（'+(diff>0?'+':'')+diff+'）':'（一致）')));
          if(a.note.why)review.append(create('div',a.note.why,'day-warn'));
        }
        card.append(review);
      }
      if(stale){
        card.classList.add('pcp-schedule-stale');
        note(d?.baseline!=null?'本方案按验证开始时的条件计算。当前状态有变化，派遣前请核对。':'状态或设置已变，请按当前游戏日重新规划。','day-warn');
      }
      if(!d){
        if(only)note('优先试算透视范围内 250 层及以上的至尊，再比较全天收益。当前模拟到 '+scanDepth+' 层。');
        note(data.dailyRunning?'正在隔离副本中计算各矿道的队伍与起点。': 
          !data.left?'今日派遣次数已用完。':strategy==='speed'&&only?'点规划按钮开始计算。':(goal==='supreme'&&strategy==='points'?'按自定义积分优先。':goal==='pick'?'优先 '+goalName(quality,type)+'。':only?(verify==='off'?tierHint:proofHint):'按晶洞和糖果总数选队。')+'仅点击按钮时规划。');
        return card;
      }
      if(d.baseline!=null)note('按 '+d.day+' 的出发时间估算，继续计算沿用原队员和矿道。','day-meta');
      if(d.proof)card.append(proofPanel(d.proof,stale||!!selected||data.paused));
      if(d.goal==='pick')note(goalName(d.quality,d.type)+' · 按新派遣均值估计命中 '+tick(d.desired)+' 个，属性按开洞序列推算。');
      const sends=d.events.filter(e=>!e.back);
      const lastGem=sends.findLastIndex(e=>sumLoot(e.loot,0)>0);
      if(d.n){
        card.append(dayTiming(d,stale||!!selected));
        if(only&&!d.cutoff)note(d.engine?.mode==='points'?'先比自定总分，同分优先至尊、传说。':d.engine?.mu?'先比至尊，再按每省 10 小时抵 '+(d.engine.muLegend||1)+' 传说折算。':d.proof&&!d.proof.error?proofHint:tierHint);
        if(lastGem+1<sends.length)note('第 '+sends[lastGem+1].index+' 趟起预计都没有晶洞。只收晶洞可省下 '+(sends.length-lastGem-1)+' 次派遣，已出发的队伍仍需收回。','day-warn');
        if(lastGem>0&&sends.slice(0,lastGem).some(e=>!sumLoot(e.loot,0)))note('中途有预计无晶洞的趟次。跳过会改变后续掉落顺序，请重新规划。','day-warn');
      }
      if(d.n&&d.skipped?.length)note('本次留空　'+d.skipped.join('、')+'。无需派遣这几栏。');
      if(d.keptList?.length)note('已锁定 '+d.keptList.length+' 趟重排：'+d.keptList.map(k=>'第 '+k.index+' 趟 '+k.theme+' '+k.start+' 层起'+(k.floor?'（F'+k.floor+'）':'')).join('；')+'。其余趟次已自动避开这些队员，到达目标层需实际抽到对应主题。','day-gain');
      else if(d.kept)note('已为第 '+d.kept.index+' 趟留队 · '+d.kept.theme+' · '+d.kept.start+' 层起。目标 '+d.kept.floor+' 层需实际抽到该主题。再次规划可取消预留。','day-gain');
      if(d.cutoff)note('截止 '+new Date(d.cutoff).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})+' 前派出 '+d.n+' 趟 · 请及时收队','day-gain');
      if(d.reason)note(d.reason,'day-warn');
      if(!hasJoint&&d.reroutes?.length&&!stale&&!selected&&!calculating&&!tomorrow){
        const box=create('details',null,'day-totals mine-alts');
        box.dataset.key='reroutes';
        box.append(create('summary','本趟可刷出更多至尊 · '+d.reroutes.length+' 种主题'));
        box.append(create('div','仅列能比当前排程首趟多拿至尊的主题。刷新会重抽所有空栏，抽中后请重新规划。','day-meta'));
        for(const r of d.reroutes){
          const item=create('div',null,'mine-alt-item');
          const top=create('div',null,'mine-alt-head');
          top.append(create('strong',r.name+(r.gainSup?' · +'+r.gainSup+' 至尊':'')),create('span','单次 '+chance(r.p),'mine-alt-prob'));
          item.append(top,create('div',r.start+' 层起 → '+r.depth+' 层 · 至尊 '+r.supreme+(r.supremeFloors?.length?'（F'+r.supremeFloors.join('/F')+'）':'')+' · 传说 '+r.legend+' · 糖果 '+r.candy,'day-meta'),teamIcons(r.team,{compact:true}));
          box.append(item);
        }
        card.append(box);
      }
      for(const c of d.deepChecks||[]){
        if(hasJoint&&c.hits)continue;
        const title='第 '+c.index+' 趟 · '+c.floor+' 层至尊';
        if(!c.hits){
          const warn=create('div',null,'day-warn mine-deep-warn');
          warn.append(create('span',title+' · 试算 '+c.trials+' 组，单趟最高到 '+c.max+' 层'+(c.peak?'（'+c.peak.theme+'，从 '+c.peak.start+' 层出发）':'')+'。暂未找到能拿到这颗的队伍。'));
          if(c.peak?.team?.length)warn.append(teamIcons(c.peak.team,{compact:true}));
          card.append(warn);
        }
        else if(!c.matched){
          const hint=create('div',title+' · 单趟有 '+c.hits+' 种矿道能拿到，当前排程未排入。','day-warn');
          card.append(hint);
        }
        else if(c.matched<c.branches)note(title+' · '+c.branches+' 种可能矿道中有 '+c.matched+' 种能拿到，抽到矿道后请重新规划。','day-warn');
        else note(title+' · 已排入，单趟模拟有 '+c.hits+' 种矿道能拿到。','day-gain');
        if(c.routes?.length){
          const box=create('details',null,'day-totals');
          box.dataset.key='drop:'+c.index+':'+c.floor;
          box.append(create('summary','单趟达标队伍 · '+c.routes.length+' 种矿道'));
          box.append(create('div','可同时锁定多个趟次的达标队伍，再到上方「已锁定队伍」点带锁重排（支持快速规划与候选验证）。','day-meta'));
          for(const r of c.routes){
            const possible=!stale&&!selected&&!tomorrow&&c.index===data.perDay-data.left+1&&data.refresh?.chances?.find(t=>t.key===r.key);
            const row=create('div',null,'mine-deep-row');
            row.append(create('div',r.theme+' · '+r.start+' 层起 → '+r.depth+' 层'+(possible?' · 刷新命中 '+chance(possible.p):''),'day-meta'),teamIcons(r.team,{compact:true}));
            const i=c.index-(tomorrow?0:data.perDay-data.left)-1;
            if(i>=0&&r.uids&&!running&&!selected&&only){
              const existing=locks.get(r.seed);
              const isLocked=!!(existing&&existing.key===r.key&&existing.start===r.start&&existing.uids.join(',')===r.uids.join(','));
              const pin=create('button',isLocked?'✓ 已锁定':'锁定此队','day-save mine-lock-btn'+(isLocked?' is-locked':''));
              pin.type='button';
              pin.setAttribute('aria-pressed',String(isLocked));
              pin.title=isLocked?'点击取消锁定这支队伍':'加入多队锁定清单，可继续锁定其他趟次后再统一重排或候选验证';
              pin.onclick=()=>toggleLock({uids:r.uids,i,index:c.index,start:r.start,seed:r.seed,key:r.key,theme:r.theme,floor:c.floor,team:r.team,day:d.day});
              row.append(pin);
            }
            box.append(row);
          }
          card.append(box);
        }
      }
      if(!d.mega&&only)note('当前尚未开放至尊晶洞。','day-warn');
      if(hasJoint)card.append(create('strong','未刷新排程 · 按实际矿道与抽取概率估算','jc-base-title'));
      const top=create('div',null,'day-stats');
      const stats=only?[['预计至尊',d.loot[4]],['预计传说',d.loot[3]],d.until?['预计糖果',sumLoot(d.loot,5)]:['透视至尊',d.possibleSup]]:
        [['至尊',d.loot[4]],['传说',d.loot[3]],['晶洞总数',sumLoot(d.loot,0)],['糖果总数',sumLoot(d.loot,5)]];
      if(only)top.classList.add('pcp-day-supreme');
      for(const [title,value] of stats){
        const cell=create('div');const gr=only?(title==='预计糖果'?-1:title==='预计传说'?3:4):tiers.indexOf(title);cell.append(create('strong',tick(value),gr<0?'':'hub-g'+gr),create('span',title,gr<0?'':'hub-g'+gr));top.append(cell);
      }
      if(d.n){
        card.append(top);
        note('预计有晶洞 '+tick(d.productive)+' / '+d.n+' 趟 · 碎片估值约 '+count(Math.round(d.shardEq)),'day-gain');
        const bonus=create('details',null,'day-totals');
        bonus.append(create('summary','预计晶洞 '+tick(sumLoot(d.loot,0))+' 个 · 糖果 '+tick(sumLoot(d.loot,5))+' 颗'),
          ...[4,3,2,1,0].map(i=>create('div',tiers[i]+' '+tick(d.loot[i])+' · 已知 '+tick(d.knownLoot[i])+' · 待抽均值 '+tick(d.loot[i]-d.knownLoot[i]),'day-loot hub-g'+i)),
          create('div','预计直掉 '+count(d.shards)+' 碎片 · 晶洞估值约 '+count(Math.round(d.gemValue))+' 碎片','day-loot'),
          create('div','沿用传说精英的五折估值，含开洞升阶概率。只有直掉碎片计入实际所得。待抽矿道按概率取均值。','day-meta'),
          create('div','其他物品约 '+tick(d.other||0)+' 件','day-loot'),
          create('div','神奇 '+tick(d.loot[9])+' · 特大 '+tick(d.loot[8])+' · XL '+tick(d.loot[7])+' · M '+tick(d.loot[6])+' · S '+tick(d.loot[5]),'day-loot'));
        card.append(bonus);
        if(only&&!d.until)note('透视假定每趟从最佳起点都能到 '+d.scanDepth+' 层。排程验证使用模拟可达层数。');
        note(d.pool+' 只参选 · 核对 '+d.samples+' 组 · 已知 '+d.known+' 趟 / 待抽 '+(d.n-d.known)+' 趟。'+
          (d.cloud?'服务器可能参与抽取，以下为本地模拟。':'按抽取时的在场主题排重。'));
      }
      if(d.events.length){
        const order=create('details',null,'day-totals');
        order.append(create('summary','查看完整操作顺序 · '+d.events.length+' 步'));
        const strip=create('div',null,'day-sequence');
        for(const e of d.events){
          const entry=create('span',(e.back?'收回':'派')+(e.bay+1)+'号'+(e.active||e.known?'':'*'),e.back?'is-back':'');
          entry.title=dayClock(e,d,stale||!!selected)+' · '+e.theme;strip.append(entry);
        }
        order.append(strip,create('div','* 表示矿道待抽取。只执行实际矿道对应的一行，归来后再收回。','day-note'));
        card.append(order);
        const list=create('ol',null,'day-list');
        for(const [idx,e] of d.events.entries()){
          const line=create('li',null,'day-step'+(e.back?' is-back':'')+(!e.known&&!e.active?' is-est':''));
          const h=create('div',null,'day-head');
          h.append(create('strong',(idx===0&&!stale?'下一步 · ':'')+(e.back?'收回':'派遣')+' '+(e.bay+1)+' 号栏'),
            create('span',e.active?'已出发':('第 '+e.index+' 趟')+(e.known?'':' · 待抽')),
            create('time',dayClock(e,d,stale||!!selected)));
          if(!e.back&&e.branches?.length){
            const actions=create('div',null,'day-actions'),button=create('button','一键组队','day-assemble');
            button.type='button';button.disabled=calculating||d.day!==data.day;
            button.title='在游戏派遣页选择队员和起点，确认派遣由你完成';
            const msg=create('div',null,'day-meta');
            msg.setAttribute('role','status');
            button.onclick=async()=>{
              if(assembling)return;
              button.disabled=assembling=true;
              try{msg.textContent=await pickTeam(e,d)}
              catch(err){msg.textContent=err.message||'选队失败，请检查游戏窗口。'}
              finally{button.disabled=assembling=false}
            };
            actions.append(h.querySelector('time'),button);
            h.append(actions,msg);
          }
          line.append(h);
          if(!e.back&&e.offset!==e.index)line.append(create('div','未来第 '+e.offset+' 趟 · 对应透视今日第 '+e.index+' 趟','day-meta'));
          if(!e.back&&!sumLoot(e.loot,0))line.append(create('div',sends.indexOf(e)>lastGem?
            '可选 · 从这趟起只剩其他物品，只收晶洞可停止派遣。':'推进趟次 · 后面还有晶洞，跳过这趟会改变掉落顺序。','day-warn'));
          if(!e.back&&e.known)line.append(branchRow(e.branches[0],e.index<data.perDay));
          if(!e.back&&!e.known){
            const choices=create('details',null,'pcp-day-branches'),key=d.day+'|'+e.run+'|'+e.bay;
            choices.open=!!branchState.get(key);
            choices.ontoggle=()=>{if(choices.isConnected)branchState.set(key,choices.open)};
            const best=e.loot.slice(0,5).findLastIndex(n=>n>0);
            const hit=e.branches.filter(b=>b.loot?.[best]).length;
            const n=e.branches.length;
            const title='按抽到的矿道选队 · '+n+' 种可能 · '+(hit?hit+' 种预计有'+tiers[best]:'本趟预计无晶洞');
            choices.append(create('summary',title));
            choices.append(create('div',e.conditional?'仅列符合筛选的矿道。如抽到已排除的矿道，请手动重算。':'只选实际抽到的那一队。已离场的主题可能在后续抽取中再次出现。','day-note'));
            for(const b of e.branches)choices.append(branchRow(b,false));
            line.append(choices);
          }
          if(!e.back&&only&&e.bestSup>0&&e.branches.every(b=>(b.loot?.[4]||0)<e.bestSup))line.append(create('div','透视上限 '+e.bestSup+' 个至尊，当前排程最多拿到 '+Math.max(...e.branches.map(b=>b.loot?.[4]||0))+' 个。','day-warn'));
          if(!e.back&&e.bestSup>=2&&e.branches.every(b=>b.target?.length<2))line.append(create('div','透视双至尊起点为 '+e.goalStart+' 层，需挖到 '+e.goalFloors[1]+' 层。','day-meta'));
          if(e.active){
            const actWrap=create('div',null,'mine-active-step');
            actWrap.append(create('div',e.theme+' · 出发记录 '+e.depth+' 层','day-meta'),teamIcons(e.team,{compact:true}));
            line.append(actWrap,valuesBox(e.loot,true));
          }
          list.append(line);
        }
        card.append(list);
        note('时间按正常归来估算。相同时刻按列表从上到下操作，矿道变化后可手动重新规划。');
      }
      return card;
    }
    let request=0,reading=false,stamp='',selectedDay='',scanDepth=defaultScanDepth,scanTrips=10,settingsReady=false;
    let lastData=null;

    const expandedXray=new Set();


    let startedAt=null,clock=null,fastPoll=null,shownPct=0,targetPct=0,pctFrame=0;
    function stopProgressAnim(){
      if(pctFrame){cancelAnimationFrame(pctFrame);pctFrame=0}
      shownPct=targetPct=0;
    }
    function setProgressSmooth(next){
      const clamped=Math.max(0,Math.min(100,Number(next)||0));
      if(clamped<targetPct&&clamped<=5)shownPct=clamped;
      targetPct=Math.max(targetPct,clamped);
      if(!shownPct&&targetPct>0)shownPct=Math.min(1,targetPct);
      if(!pctFrame){
        const tick=()=>{
          const diff=targetPct-shownPct;
          if(Math.abs(diff)<=.15){
            shownPct=targetPct;
            progress.value=shownPct;
            percent.textContent=Math.round(shownPct)+'%';
            pctFrame=0;
            return;
          }
          shownPct+=diff*.24;
          progress.value=shownPct;
          percent.textContent=Math.round(shownPct)+'%';
          pctFrame=requestAnimationFrame(tick);
        };
        pctFrame=requestAnimationFrame(tick);
      }
    }
    function setFastPoll(on){
      if(on){
        if(!fastPoll)fastPoll=setInterval(()=>{if(!module.hidden)void perform('status',{passive:true})},300);
      }else if(fastPoll){
        clearInterval(fastPoll);fastPoll=null;
      }
    }
    function showTime(element,milliseconds){
      const seconds=Math.floor(Math.max(0,milliseconds)/1000);
      const pad=n=>String(n).padStart(2,'0');
      const hours=Math.floor(seconds/3600);
      const minutes=pad(Math.floor(seconds/60)%60);
      const label=(hours?hours+':':'')+minutes+':'+pad(seconds%60);
      if(element.textContent!==label)element.textContent=label;
      element.dateTime='PT'+seconds+'S';
    }
    function showElapsed(){
      if(!module.hidden&&startedAt!==null)showTime(elapsed,Date.now()-startedAt);
    }
    function setClock(at){
      startedAt=Number.isFinite(at)?at:null;
      if(startedAt===null){
        if(clock!==null)clearInterval(clock);
        clock=null;
      }else{
        if(clock===null)clock=setInterval(showElapsed,1000);
        showElapsed();
      }
    }

    const validScanDepth=v=>Number.isInteger(v)?Math.max(0,Math.min(1000,v)):defaultScanDepth;
    const validScanTrips=v=>Number.isInteger(v)&&v>=5&&v<=50?v:10;

    function loadTrainer(){
      plans=[];viewId='';writing=false;jointView=null;locks.clear();lockNotice='';
      trainer=who();request++;stamp='';reading=false;lastData=null;selectedDay='';detailState.clear();
      foldStates.clear();expandedXray.clear();setClock(null);
      results.replaceChildren();status.textContent='';settingsReady=false;
      const owner=trainer;
      scanTrips=10;verify='off';autoPause=true;scanDepth=defaultScanDepth;quality=4;type='';goal='supreme';mu=false;muLegend=1;
      return Promise.all([prefs.get(['gemQuality','gemType','mineScanDepth',scanDepthKey,scanTripsKey,foldKey,'mineSupremeOnly','mineMu','mineMuLegend']),planStore(owner).catch(()=>[])]).then(([data,saved])=>{
      if(owner!==trainer)return;
      plans=saved;viewId=plans.at(-1)?.id||'';
      if(typeof data.mineMu==='boolean')mu=data.mineMu;
      if(data.mineMuLegend!=null)muLegend=clampMuLegend(data.mineMuLegend);

      if(data.mineSupremeOnly===false){
        quality=[-1,0,1,2,3,4].includes(data.gemQuality)?data.gemQuality:-1;
        type=String(data.gemType||'').split(',').filter(k=>Object.hasOwn(elementNames,k)).join(',');
        goal=quality<0&&!type?'balanced':'pick';
      }
      branchState.clear();
      // Upgrade the old ceiling once. Subsequent explicit choices, including 400, win.
      scanDepth=validScanDepth(data[scanDepthKey]??(Number(data.mineScanDepth)===400?defaultScanDepth:data.mineScanDepth));
      scanTrips=validScanTrips(data[scanTripsKey]);

      if(data[foldKey]&&typeof data[foldKey]==='object'){
        for(const [k,v] of Object.entries(data[foldKey]))foldStates.set(k,Boolean(v));
      }
    }).catch(()=>{}).finally(()=>{
      if(owner!==trainer)return;settingsReady=true;


      });
    }
    const detailState=new Map();
    let settings=loadTrainer();
    const accept=create('button','采用当前最优','primary');
    accept.id='mine-accept';accept.hidden=true;accept.type='button';
    accept.onclick=()=>{accept.disabled=true;viewId='';void perform(lastData?.paused?'resume':'pause')};
    stopButton.before(accept);
    const scroll=module.querySelector('.pg-scroll');
    let touching=false,pressing=false,lastMotion=0;
    scroll.addEventListener('scroll',()=>lastMotion=performance.now(),{passive:true});
    scroll.addEventListener('touchstart',()=>{touching=true;lastMotion=performance.now()},{passive:true});
    for(const ev of ['touchend','touchcancel'])scroll.addEventListener(ev,()=>{touching=false;lastMotion=performance.now()},{passive:true});
    scroll.addEventListener('pointerdown',()=>{pressing=true;lastMotion=performance.now()},{passive:true});
    for(const ev of ['pointerup','pointercancel'])scroll.addEventListener(ev,()=>{pressing=false;lastMotion=performance.now()},{passive:true});
    // Keep the same row under the reader's finger when a trip changes above it.
    function bookmark(){
      const top=scroll.getBoundingClientRect().top;
      if(scroll.scrollTop<=1)return;
      for(const selector of ['.mine-xray-item','.day-step','.mine-ov-row','#mine-results > *']){
        const list=scroll.querySelectorAll(selector);
        for(let i=0;i<list.length;i++){
          const box=list[i].getBoundingClientRect();
          if(box.height&&box.bottom>top&&box.top<top+scroll.clientHeight)
            return {selector,i,y:box.top-top};
        }
      }
    }
    const searchInfo=create('div',null,'mine-search-info');
    searchInfo.id='mine-search-info';searchInfo.hidden=true;
    const bestScore=create('strong'),meter=create('span'),since=create('time');
    searchInfo.append(bestScore,meter,since);progressRow.after(searchInfo);
    function renderSearch(stats){
      searchInfo.hidden=!stats;
      if(!stats)return;
      const labels=goal!=='supreme'?[goal==='balanced'?'晶洞与糖果':'偏好命中','']:strategy==='points'?['积分','至尊']:['至尊',mu?'折算传说':'传说'];
      const line=labels.map((label,i)=>label?label+' '+count(stats.lower[i]):'').filter(Boolean);
      if(stats.upper[0]>stats.lower[0])line.push(labels[0]+'上界 '+count(stats.upper[0]));
      bestScore.textContent='当前最优 · '+line.join(' · ');
      meter.textContent='已搜 '+count(stats.states)+' 个状态 · '+count(stats.speed)+' 个/秒';
      since.hidden=stats.idleMs==null;
      if(!since.hidden){
        const n=Math.floor(stats.idleMs/1000);
        since.textContent='距上次提升 '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
      }
    }
    function render(data,passive=false,force=false){
      const mark=passive?bookmark():null;
      accept.hidden=!(data?.sampling&&(data?.ready||data?.paused));accept.disabled=!!data?.pausing;
      accept.textContent=data?.paused?'继续计算':data?.pausing?'正在暂停…':'暂停并采用当前最优';
      stopButton.textContent=data?.paused?'结束验证':data?.sampling?'暂停计算':'停止计算';
      stopButton.disabled=!!data?.pausing;
      renderSearch(data?.searchStats);
      if(!data?.progressOnly)lastData=data;
      if(data?.error||!data){
        status.textContent=data?.error||'还没连接到游戏页。';
        stopButton.hidden=progressRow.hidden=true;
        setClock(null);setFastPoll(false);stopProgressAnim();
        completedTime.hidden=true;
        results.replaceChildren();
        return;
      }
      const running=data.progress!=null;
      const runModeNote=running?(data.workers>1?data.workers+' 核并行精准计算中…':'精准计算中…'):'';
      status.textContent=[
        data.dailyRunning?(data.dailyStage||"准备十趟规划")+"…":runModeNote,data.notice].filter(Boolean).join(' ');
      if(data.paused)status.textContent=data.daily?
        (data.autoPaused?'连续 5 分钟收益未提升，已自动暂停。':'已暂停。')+'可保存当前最优方案，或从原进度继续。':
        '已暂停，还没有可用方案。点击继续计算。';
      progressRow.hidden=!running;
      let deepHint=module.querySelector('#mine-deep-hint');
      if(!deepHint){deepHint=create('div','','mine-deep-hint');deepHint.id='mine-deep-hint';progressRow.after(deepHint)}
      deepHint.hidden=!(data.deepHint&&(running||data.paused));
      deepHint.textContent=data.deepHint||'';
      stopButton.hidden=!data.paused&&(!running||data.sampling&&data.ready);
      setClock(running?data.startedAt:null);
      setFastPoll(running);
      completedTime.hidden=running||!Number.isFinite(data.elapsedMs);
      if(!completedTime.hidden)showTime(finished,data.elapsedMs);
      progress.hidden=!!data.searchStats;
      if(running&&!data.searchStats)setProgressSmooth(data.progress);
      else{
        stopProgressAnim();
        percent.textContent=data.searchStats?'候选验证':'';
      }
      if(data.progressOnly)return;
      const {daily,...rest}=data;
      const modelKey=JSON.stringify([daily?.joint?.id,daily?.n,daily?.proof,daily&&!daily.joint?daily:null,rest],(k,v)=>k==='now'||k==='elapsedMs'?undefined:v);
      if(passive&&!force&&results.firstChild&&modelKey===results._key)return;
      results._key=modelKey;
      const savedLeft=module.querySelector('.mine-saved')?.scrollLeft;
      const prevScroll=module.querySelector('.pg-scroll').scrollTop;


      const overview=create('section',null,'casino-block mine-overview-compact');
      const ovHead=create('div',null,'mine-ov-head');
      ovHead.append(create('h3','今日探险 · 剩 '+data.left+'／'+data.perDay+' 次'),create('span','本期纪录 '+data.best+' 层','mine-ov-best'));
      overview.append(ovHead);
      const starts=data.starts||[1];
      overview.append(create('div','历史最深 '+(data.deepest??data.best)+' 层 · '+(starts.length>1?'可从 '+starts.join(' / ')+' 层出发':'目前仅可从第 1 层出发'),'hub-caption'));
      for(const bay of data.bays){
        const parts=[bay.status];
        if(bay.floor!=null)parts.push('第 '+bay.floor+'／'+bay.endFloor+' 层');
        if(bay.mins!=null)parts.push('剩 '+bay.mins+' 分钟');
        if(bay.next)parts.push('下一条 '+bay.next);
        const line=create('div',null,'mine-ov-row');
        line.append(create('strong','栏位 '+(bay.bay+1)+' · '+bay.theme),create('span',parts.join(' · ')));
        overview.append(line);
      }

      const away=foldSection('探险结果',data.active.length?data.active.length+' 队进行/待领':'无','mine-away-fold',true);
      away.id='mine-active-results';
      if(data.active.length)away.append(create('small','按预计归来先后，先开背包库存。# 为各品质累计开启序号，↑ 表示开出更高品质宝石。提前收回、改变开启顺序或宝石池会影响对应结果。','hub-caption'));
      for(const entry of data.active){
        const card=row('栏位 '+(entry.bay+1)+' · '+entry.theme,
          (entry.back?'归来可领':'已到')+' '+entry.current+'／'+entry.depth+' 层');
        card.append(teamIcons(entry.team));
        if(entry.types?.length){card.append(create('p','本趟全部晶洞 · 预计开出顺序'),gemList(entry.types))}
        if(entry.valuable.length)card.append(chips(entry.valuable.map(v=>({label:v.floor+' 层 · '+tiers[v.tier]+'级奖励',tier:v.tier}))));
        if(entry.note)card.append(create('p','原计划 '+entry.note.planned+' 层 · 出发记录 '+entry.depth+' 层'+(entry.note.why?' · '+entry.note.why:''),'day-note'));
        const rewards=loot(entry.loot);
        card.append(create('div',shardText(entry.loot),'day-meta'));
        card.append(create('p',entry.back?'本次奖励':'剩余楼层已定奖励'),
          rewards.length?chips(rewards):create('span','没有记录到奖励'));
        away.append(card);
      }
      if(!data.active.length)away.append(create('p','当前没有在外或待领取的探险。'));
      const fossils=foldSection('化石异色预测',data.fossils?('已复活 '+data.fossils.n+' 次'):'');
      if(data.fossils){
        fossils.append(create('p','已复活 '+data.fossils.n+' 次 · 已出发队伍运回的化石 '+data.fossils.out+' 个'));
        for(const group of data.fossils.groups){
          fossils.append(row('再复活 '+group.k+' 个遇到异色',
            group.regs.join('、')+' · 单次概率 '+count(group.rate*100)+'%'+(group.k<=data.fossils.out?' · 已出发队伍可能带回':'')));
        }
      }else fossils.append(create('p','当前没有可确认的化石异色结果。'));
      const days=data.log.days, index=days.indexOf(data.log.day);
      const history=foldSection('挖矿记录',days.length?days.length+' 天记录':'暂无');
      if(index>=0){
        const page=create('div',null,'mine-pages'),older=create('button','上一游戏日'),newer=create('button','下一游戏日');
        older.type=newer.type='button';older.disabled=index>=days.length-1;newer.disabled=index===0;
        older.onclick=()=>{selectedDay=days[index+1];void perform('status');};
        newer.onclick=()=>{selectedDay=days[index-1];void perform('status');};
        page.append(older,create('span',data.log.day),newer);history.append(page);
        for(const run of data.log.runs){
          const time=run.at?new Date(run.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
          const card=row(run.theme+' · '+run.depth+' 层',[run.from+' 层起步',time].filter(Boolean).join(' · '));
          card.append(teamIcons(run.team,{compact:true}),chips(geodes(run.geodes)));
          history.append(card);
        }
      }else history.append(create('p','还没有可以显示的记录。'));
      let xraySec=null;
      if(data.xray?.trips?.length){
        const xrayOpen=foldStates.has('mine-xray-fold')?foldStates.get('mine-xray-fold'):true;
        xraySec=create('section',null,'casino-block mine-fold mine-xray-fold'+(xrayOpen?' is-open':''));
        const head=create('div',null,'mine-xray-head');
        const toggle=create('button','晶洞透视','mine-xray-toggle');
        toggle.type='button';toggle.setAttribute('aria-expanded',String(xrayOpen));
        toggle.title='展开或收起晶洞透视（当前 '+data.xray.trips.length+' 趟）';
        const body=create('div',null,'mine-xray-body');
        body.hidden=!xrayOpen;
        toggle.onclick=()=>{
          const next=body.hidden;
          body.hidden=!next;
          xraySec.classList.toggle('is-open',next);
          toggle.setAttribute('aria-expanded',String(next));
          if(trainer===who()){foldStates.set('mine-xray-fold',next);saveFoldStates();}
        };
        const tripWrap=stepper('mine-xray-trips','透视趟数',scanTrips,5,50,n=>{
          scanTrips=n;void prefs.set({[scanTripsKey]:n}).catch(()=>{});
        });
        const depthWrap=stepper('mine-xray-depth','模拟层数',scanDepth,0,1000,n=>{
          scanDepth=n;void prefs.set({[scanDepthKey]:n}).catch(()=>{});
        });
        const more=create('button','其他物品','hub-other');more.type='button';more.id='mine-xray-other';more.setAttribute('aria-pressed',String(other));more.onclick=e=>{e.stopPropagation();e.preventDefault();other=!other;render(lastData)};
        head.append(toggle,tripWrap,depthWrap,more);
        xraySec.append(head,body);
        body.append(create('div','从下一趟起按每天用完次数估算，透视趟数不影响今日排程。假设每趟挖到所选层数，开洞顺序先计库存和在途。','hub-caption'));
        const bands=data.xray.bands||[],rate=x=>+(100*x).toFixed(4)+'%';
        if(bands.length){
          const boost=create('div',null,'mc-mine-rate');
          boost.append(create('b','至尊概率 · 单次掉落抽取'));
          for(const b of bands)boost.append(create('div','F'+b.from+' 起　墙壁 '+rate(b.wall)+'　守卫 '+rate(b.guard)));
          boost.append(create('small','按当前掉落池归一化。每层可能抽取多次，起点加成影响抽取次数。'));
          body.append(boost);
        }
        if(data.cloud)body.append(create('div','联网派遣时，晶洞的层数、数量和品质可能与透视不同。','hub-caption'));
        const list=create('div',null,'mine-xray-list');
        for(const t of data.xray.trips){
          const isOpen=expandedXray.has(t.runN);
          const itemWrap=create('div',null,'mine-xray-item');
          const rowEl=create('button',null,'mine-xray-row is-clickable'+(t.supreme>0?' has-supreme':'')+(t.isToday?'':' is-nextday')+(isOpen?' is-open':''));
          rowEl.type='button';rowEl.setAttribute('aria-expanded',String(isOpen));rowEl.title='点击展开/收起该趟全部起步层明细';
          const leftEl=create('span',null,'mine-xray-idx');
          leftEl.append(
            create('span',isOpen?'▾':'▸','mine-xray-caret'),
            create('b','第 '+t.dayIndex+' 趟'),create('small','k='+t.runN),
            create('small',t.isToday?'今日':t.dayOffset===1?'次日':'+'+t.dayOffset+'天','mine-xray-day')
          );
          const midEl=create('span',t.bestStart+'层起','mine-xray-start');
          const rightEl=create('span',null,'mine-xray-loot');
          if(other)rightEl.append(valuesBox(t.goods));
          else{
            const viewed=quality<0?4:quality,items=t.types.filter(g=>g.t===viewed);
            const selectedTypes=type?type.split(','):[];
            const summary=create('span',null,'mine-xray-icons');
            summary.append(geodeGrade(viewed,'×'+items.length));
            if(items.length){
              const strip=create('span',null,'mine-gem-strip');
              items.forEach(g=>strip.append(gemBadge(g,viewed,selectedTypes.includes(g.type)&&(quality<0||quality===viewed))));
              summary.append(strip);
            }
            if(viewed===4&&t.supremeFloors.length){
              summary.append(create('span','F'+t.supremeFloors.join('/F'),'mine-xray-floors'));
            }
            rightEl.append(summary);
          }
          rowEl.append(leftEl,midEl,rightEl);
          rowEl.onclick=()=>{
            if(expandedXray.has(t.runN))expandedXray.delete(t.runN);
            else expandedXray.add(t.runN);
            stamp='';
            if(lastData)render(lastData);results.querySelectorAll('.mine-xray-row')[t.offset]?.focus({preventScroll:true});
          };
          itemWrap.append(rowEl);
          if(isOpen&&Array.isArray(t.byStart)&&t.byStart.length){
            const detail=create('div',null,'mine-xray-detail');
            detail.append(create('div','从下一趟起算第 '+(t.offset+1)+' 趟','day-meta'));
            for(const opt of t.byStart){
              const cell=create('div',null,'mine-xray-cell'+(opt.start===t.bestStart?' is-best':'')+(opt.supreme>0?' has-supreme':''));
              cell.append(create('b',opt.start+'层起'));
              const val=create('span',null,'mine-xray-cell-val');
              val.append(valuesBox(opt.goods),gemList(opt.types),create('span',shardText(opt),'day-meta'));if(opt.supremeFloors.length)val.append(geodeGrade(4,'F'+opt.supremeFloors.join('/F')));
              cell.append(val);
              detail.append(cell);
            }
            itemWrap.append(detail);
          }
          list.append(itemWrap);
        }
        body.append(list);
      }

      const detailKey=el=>el.dataset.key||el.querySelector('summary')?.textContent.split(/[·（#\d]/)[0].trim();
      for(const el of results.querySelectorAll('details.day-totals,details.mine-roll-sub'))detailState.set(detailKey(el),el.open);
      results.replaceChildren(...[dailyPanel(data),overview,xraySec,away,fossils,history].filter(Boolean));
      for(const el of results.querySelectorAll('details.day-totals,details.mine-roll-sub'))el.open=!!detailState.get(detailKey(el));

      // Collapse help before measuring. The global observer would otherwise
      // resize everything above the viewport one microtask later.
      module.closest('#pcp-panel')?.pcpFoldNotes?.(results);
      const target=mark&&scroll.querySelectorAll(mark.selector)[mark.i];
      const shelf=module.querySelector('.mine-saved');
      if(shelf&&savedLeft)shelf.scrollLeft=savedLeft;
      scroll.scrollTop=target&&target.getClientRects().length?
        scroll.scrollTop+target.getBoundingClientRect().top-scroll.getBoundingClientRect().top-mark.y:prevScroll;
    }
    async function perform(op,options={}){
      if(trainer!==who()){settings=loadTrainer();op='status'}
      if(!settingsReady)await settings;
      const account=trainer;

      if(module.hidden||op==='status'&&(touching||pressing||performance.now()-lastMotion<450&&stamp&&options.passive||assembling||reading||[...results.querySelectorAll('.mint-step')].some(el=>el.isHeld?.())||document.activeElement?.closest('.mint-step,.mine-weights,.mine-speed-line,.mine-mu-custom,.jc-slider')))return;
      const ticket=++request;
      reading=true;
      let response;
      const force=op!=='status'||!lastData||!stamp;
      try{response=await send('mega-mine-'+(op==='filter'?'status':op),{goal,day:selectedDay,quality,type,scanDepth,scanTrips,verify,strategy,cutoff,weights,mu,muLegend,autoPause,force,...options});}
      finally{if(ticket===request)reading=false;}
      if(ticket!==request||module.hidden||account!==who())return;
      if(response?.unchanged)return;
      stamp=response?.error?'':'ok';
      if(!response?.progressOnly&&((op==='filter'||op==='status')&&document.activeElement?.closest('.mint-step')||options.passive&&(touching||pressing||performance.now()-lastMotion<450))){stamp='';return}
      render(response,!!options.passive);
    }
    stopButton.onclick=()=>void perform(lastData?.sampling&&!lastData.paused?'pause':'stop');
    return {refresh:()=>perform('status',{passive:true})};
  }
  return setup(send);
}
globalThis.PCPMine={mount,eliteHistory:zoneId=>send('mega-mine-eliteHistory',{zoneId}),dailyBoss:mode=>send('mega-mine-dailyBoss',{mode}),trade:payload=>send('mega-mine-trade',payload),friends:payload=>send('mega-mine-friends',payload||{}),cloudState:()=>send('mega-mine-cloudState',{}),monNames:ids=>send('mega-mine-monNames',{ids}),towerEggs:()=>send('mega-mine-towerEggs',{}),spriteMeta:()=>send('mega-mine-spriteMeta',{}),html:"<div id=\"pcp-mine\" class=\"pcp-body pcp-growth\" hidden>\n  <div class=\"pg-scroll\">\n    <div class=\"mine-tools\">\n      <button id=\"mine-stop\" type=\"button\" hidden>停止计算</button>\n      <span id=\"mine-completed-time\" class=\"mine-timer\" hidden>已用时 <time id=\"mine-finished\">00:00</time></span>\n    </div>\n    <div id=\"mine-progress-row\" class=\"mine-progress-row\" hidden>\n      <progress id=\"mine-progress\" max=\"100\" aria-label=\"配队模拟进度\"></progress>\n      <span id=\"mine-percent\" aria-hidden=\"true\"></span>\n      <span class=\"mine-timer\">用时 <time id=\"mine-elapsed\">00:00</time></span>\n    </div>\n<p id=\"mine-status\" role=\"status\"></p>\n    <div id=\"mine-results\"></div>\n  </div>\n</div>"};
})();

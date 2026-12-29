/* Shared, read-only multi-member training projection. */
(function(root){
  'use strict';
  const T=root.PCPTraining;
  const fmt=n=>n.toLocaleString('zh-CN');
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const names={'exp-candy-big':'特大','exp-candy-xl':'XL','exp-candy-m':'M','exp-candy-s':'S'};
  const white=m=>m.id===64602 && m.rank===5 && m.shiny;
  function compare(data,opts) {
    const {members,buddy,stock,rare,seconds,drops,active}=opts;
    if(!members.length || members.length>5 || new Set(members.map(m=>m.uid)).size!==members.length)
      throw Error('请选择 1–5 只不同的进阶成员。');
    const pace=opts.pace;
    const auto=!!pace && seconds==null;
    const buy=opts.buy && pace?.shop?.[0];
    if(opts.buy&&!buy)throw Error('没有可购买的经验糖果。');
    const buyIndex=buy?data.candies.findIndex(c=>c.key===buy.key):-1;
    if(!auto && (!Number.isFinite(seconds)||seconds<1||seconds>86400))throw Error('请输入有效的每轮秒数。');

    const plain=T.routes(data,{active,buddy:false}),boost=T.routes(data,{active,buddy:true});
    const boosted=new Map(boost.map(r=>[r.ch,r.perKO]));
    const raw=new Map(data.routes.map(r=>[r.ch,r]));
    const pool=members.map(m=>{
      const stages=T.stagesFor(data,m,0);
      const weight=m.uid===buddy?data.buddyMult:1;
      return {m,stages,weight,remaining:sum(stages.map(s=>s.raw))};
    });
    // Spend a rare candy on the current slowest member's most costly suffix.
    for(let i=0;i<rare;i++) {
      let best=null,score=0;
      for(const p of pool) {
        if(p.remaining/p.weight<=score)continue;
        let choice,price=0;
        for(const s of p.stages) {
          const value=s.stop>s.level?s.need[s.stop]-s.need[s.stop-1]:0;
          if(value>price){price=value;choice=s;}
        }
        if(choice){score=p.remaining/p.weight;best={p,choice,price};}
      }
      if(!best)break;
      best.choice.stop--;best.p.remaining-=best.price;
    }
    const values=data.candies.map(c=>c.xp);
    const targets=[];
    for(const route of plain){
      const ch=route.ch;
      if(opts.ch!=null&&opts.ch!==ch)continue;
      const timing=pace?.times[ch];
      if(auto&&(!timing||timing.failed))continue;
      let r=route, base=auto?timing.base:seconds, coins=timing?.coins||0;
      let losses=timing?.losses||0, samples=timing?.samples||0;
      // League loop buttons replay the complete block, not just its champion.
      if(auto&&timing.league?.length){
        const parts=timing.league.map(id=>plain.find(x=>x.ch===id));
        if((opts.ch==null&&ch!==timing.league[0])||parts.some(x=>!x||!pace.times[x.ch]?.base))continue;
        base=sum(parts.map(x=>pace.times[x.ch].base));
        coins=sum(parts.map(x=>pace.times[x.ch].coins));
        losses=sum(parts.map(x=>pace.times[x.ch].losses));
        samples=sum(parts.map(x=>pace.times[x.ch].samples));
        const foes=sum(parts.map(x=>x.foes)), perLap=sum(parts.map(x=>x.perLap));
        r={...route,block:true,foes,perLap,perKO:Math.round(perLap/foes),
          buddyKO:Math.round(sum(parts.map(x=>boosted.get(x.ch)*x.foes))/foes)};
      }
      const {towns,odds}=raw.get(ch);
      const extra=auto?timing.extra:0;
      const cooldown=Math.max(1,Math.ceil((data.cooldown-extra)/base));
      const secondsPerLap=base+extra/cooldown;
      const townMoney=timing?.townMoney||0;
      const rates=data.candies.map(c=>drops?2*(towns||0)*(odds[c.key]||0):0);
      const candyXP=sum(rates.map((x,i)=>x*values[i]))/cooldown;
      const income=coins+townMoney/cooldown;
      const cashXP=buy?income*buy.xp/buy.price:0;
      const score=(r.perLap+(candyXP+cashXP)/members.length)/secondsPerLap;
      targets.push({...r,towns,rates,candyXP,score,coins,townMoney,base,extra,cooldown,losses,samples,
        seconds:secondsPerLap,income,hasMoney:!!timing?.base});
    }
    targets.sort((a,b)=>b.score-a.score);
    const selected=new Set([...targets.slice(0,10),...targets.slice().sort((a,b)=>b.perLap/b.seconds-a.perLap/a.seconds).slice(0,4),
      ...targets.filter(r=>[65,83,101].includes(r.ch))]);
    function project(r) {
      const cooldown=r.cooldown;
      let gross=0,purchased=0;
      const units=pool.map(p=>({...p,hit:p.m.uid===buddy?(r.buddyKO||boosted.get(r.ch)):r.perKO,
        goals:p.m.uid===buddy?data.goals[p.m.goal]:null,ko:p.m.ko||0,bonus:0,
        step:0,level:p.m.level,x:0,used:stock.map(()=>0),rare:0,history:[],done:null,events:null}));
      const left=stock.slice(),earned=stock.map(()=>0);
      function advance(u) {
        while(u.step<u.stages.length) {
          const s=u.stages[u.step];
          while(u.level<100&&u.x>=s.need[u.level+1])u.level++;
          if(u.level<s.stop)return;
          u.rare+=100-u.level;
          u.history.push({rank:s.rank,rare:100-u.level,at:lap,start:s.level,
            begin:u.history.at(-1)?.at||0,events:u.events});u.events=null;
          u.step++;u.level=5;u.x=0;
        }
        u.done=lap;
      }
      function battle(u,n) {
        const s=u.stages[u.step];
        if(!u.goals){u.x+=n*u.hit;advance(u);return;}
        while(n>0&&u.level<s.stop){
          const k=Math.min(n,Math.max(1,u.goals[u.level]-u.ko),
            Math.ceil((s.need[u.level+1]-u.x)/u.hit));
          u.x+=k*u.hit;u.ko+=k;n-=k;
          while(u.level<100&&u.x>=s.need[u.level+1])u.level++;
          if(u.ko>=u.goals[u.level]){
            u.ko=0;u.bonus+=data.gifts[u.level];u.x+=data.gifts[u.level];
            while(u.level<100&&u.x>=s.need[u.level+1])u.level++;
          }
        }
        advance(u);
      }
      function feed() {
        for(const [i,xp] of values.entries()){
          while(left[i]>0){
            let pick,top=0;
            for(const u of units)if(u.done==null){
              let need=-u.x;
              for(let j=u.step;j<u.stages.length;j++)need+=u.stages[j].need[u.stages[j].stop];
              const score=need/u.hit;
              if(score>top){top=score;pick=u;}
            }
            if(!pick)return;
            const u=pick,s=u.stages[u.step],gap=s.need[s.stop]-u.x;
            // Prefer smaller pieces for the remainder, without blocking the last level.
            if(gap<xp&&left.some((n,j)=>j>i&&n>0))break;
            const n=Math.min(left[i],Math.max(1,Math.floor(gap/xp)),Math.ceil(left[i]/units.length));
            const log=u.events??={first:lap,from:u.level,used:stock.map(()=>0)};
            log.used[i]+=n;log.last=lap;log.level=u.level;
            left[i]-=n;u.used[i]+=n;u.x+=xp*n;advance(u);
          }
        }
      }
      let lap=0;
      for(const u of units)advance(u);
      feed();
      while(units.some(u=>u.done==null)&&lap<100000){
        const count=Math.round((lap+1)*r.foes)-Math.round(lap*r.foes);
        lap++;
        for(const u of units)if(u.done==null)battle(u,count);
        if((lap-1)%cooldown===0){
          const events=1+Math.floor((lap-1)/cooldown);
          r.rates.forEach((rate,i)=>{
            const amount=Math.floor(rate*events+1e-9);
            left[i]+=amount-earned[i];earned[i]=amount;
          });
        }
        if(units.some(u=>u.done==null)&&left.some(n=>n))feed();
        gross+=r.coins+((lap-1)%cooldown===0?r.townMoney:0);
        if(buy && buyIndex>=0 && units.some(u=>u.done==null)){
          const count=Math.floor(gross/buy.price)-purchased;
          if(count>0){
            purchased+=count;left[buyIndex]+=count;
            feed();
            // Do not claim purchases of unneeded candy on the last lap.
            const spare=Math.min(count,left[buyIndex]);
            purchased-=spare;left[buyIndex]-=spare;
          }
        }
      }
      return {...r,units,earned,left,lap,gross:Math.floor(gross),purchased,spent:buy?purchased*buy.price:0,
        elapsed:lap*r.base+Math.ceil(lap/cooldown)*r.extra,complete:units.every(u=>u.done!=null)};
    }
    return [...selected].map(project).sort((a,b)=>Number(b.complete)-Number(a.complete)||a.elapsed-b.elapsed||b.score-a.score);
  }
  function mount({esc,regions,chapterName,readSave,query}) {
    const host=document.getElementById('pg-batch');
    const $=id=>host.querySelector('#sq-'+id);
    const opt=(key,text)=>'<option value="'+esc(key)+'">'+esc(text)+'</option>';
    const aliases={65:'严酷山',83:'巨人洞窟',101:'打败联盟后'};
    const label=r=>(regions[r.region]||r.region)+' · '+(r.block?'联盟全段':aliases[r.ch]||chapterName(r.ch));
    const old=on=>{
      document.getElementById('pg-controls').hidden=!on;
      document.getElementById('pg-results').hidden=!on;
    };
    let job=0, generation=0;
    function clear(){job++;generation++;host.hidden=true;host.replaceChildren();old(true);}
    function load(data,save) {
      clear();
      const carry=data.mons.find(white);
      const team=data.team.map(uid=>data.mons.find(m=>m.uid===uid)).filter(Boolean);
      const choices=data.mons.filter(m=>m!==carry&&!(m.rank===5&&m.level===100));
      const initial=team.filter(m=>choices.includes(m)).slice(0,5);
      const entries=choices.map((m,i)=>opt(i,m.name+(m.shiny?' ★':'')+' · '+m.rank+'阶 Lv.'+m.level+' · #'+(i+1))).join('');
      const tile=globalThis.PCPTiles;
      const keys=data.candies.map(c=>names[c.key]||c.key);
      const list=counts=>counts.map((n,i)=>n?tile.item(data.candies[i].key,keys[i])+'×'+fmt(n):'').filter(Boolean).join('、')||'无';
      const routes=data.routes.slice().sort((a,b)=>Number(!!aliases[b.ch])-Number(!!aliases[a.ch]));
      host.innerHTML='<div class="pg-line"><select id="sq-mode" aria-label="进阶方式">'+
        opt('multi','一带五 · 循环刷糖')+opt('single','单只 · 精细用糖规划')+'</select></div>'+
        '<div id="sq-body"><div class="pg-note">'+(carry?tile.mon(carry.id,true)+'带队 · 5 阶异色焰白酋雷姆 Lv.'+carry.level+
        (team[0]===carry?'（当前首位）':'（按首位带队试算）'):'未识别到 5 阶异色焰白酋雷姆。按带队者能全胜试算。')+
        ' 选择实际同行的 1–5 只，按存档进度起算。</div>'+
        '<div id="sq-slots">'+Array.from({length:5},(_,i)=>'<label>队员 '+(i+1)+'<select aria-label="队员 '+(i+1)+'">'+
          opt('','空位')+entries+'</select></label>').join('')+'</div>'+
        '<div class="pg-line"><label>伙伴<select id="sq-buddy" aria-label="伙伴"></select></label>'+
        '<label><input type="checkbox" id="sq-auto" checked>自动计时</label>'+
        '<label id="sq-manual" hidden>每轮秒数<input type="number" id="sq-sec" value="'+data.cooldown+'" min="1" max="86400"></label></div>'+
        '<div class="pg-line"><select id="sq-route" aria-label="循环章节">'+opt('','自动比较 · 全员完成用时')+
          routes.map(r=>opt(r.ch,label(r))).join('')+'</select></div>'+
        '<div class="pg-line"><label><input type="checkbox" id="sq-drops" checked>计入掉糖</label>'+
        '<label><input type="checkbox" id="sq-stock" checked>使用背包糖果</label>'+
        '<label><input type="checkbox" id="sq-buy" disabled>金币买糖</label>'+
        '<label><input type="checkbox" id="sq-active">队员也全程出战</label></div>'+
        '<div class="pg-note" id="sq-pace"></div><details id="sq-info" hidden><summary>全部章节 · 计时与金币</summary><div id="sq-times"></div></details>'+
        '<div class="pg-note">按 Lv.100 的 5 阶异色焰白酋雷姆单独作战估时。出战选项仅影响队员经验。共享城镇冷却，收益按自动循环估算。</div>'+
        '<button type="button" id="sq-run">计算全队路线</button><div id="sq-out" role="status"></div></div>';
      host.hidden=false;
      const slots=[...$('slots').querySelectorAll('select')];
      initial.forEach((m,i)=>slots[i].value=choices.indexOf(m));
      function buddies(first=false){
        slots.forEach(slot=>{
          const m=choices[slot.value];
          slot.parentNode.querySelector('.mc-inline')?.remove();
          if(m)slot.insertAdjacentHTML('beforebegin',tile.mon(m.id,!!m.shiny));
        });
        const prev=$('buddy').value;
        $('buddy').innerHTML=opt('','无 / 带队者')+slots.map((s,i)=>s.value===''?'':opt(s.value,(i+1)+' · '+choices[s.value].name)).join('');
        const pick=first?String(choices.findIndex(m=>m.buddy)):prev;
        if(slots.some(s=>s.value===pick))$('buddy').value=pick;
      }
      buddies(true);
      $('mode').value=carry?'multi':'single';
      let pace, loading=false;
      const session=generation;
      async function measure(){
        if(loading || pace)return;
        loading=true;
        $('run').disabled=true;
        $('pace').textContent='正在逐章试跑，统计耗时、失败重跑和金币…';
        try{
          const result=await query('pace',save,{chapters:routes.map(r=>r.ch)});
          if(session!==generation)return;
          pace=result;
          const shop=pace.shop[0], valid=Object.values(pace.times).filter(t=>t.base);
          $('pace').textContent='成功试跑 '+valid.length+'/'+routes.length+' 章 · 有效速度 ×'+(valid[0]?.speed||1)+'。'+
            (shop?'勾选后只用新增金币购买'+(names[shop.key]||shop.key)+'糖，每颗 '+fmt(shop.price)+' 金币，获得 '+fmt(shop.xp)+' XP。':'没有可购买的经验糖果。');
          $('buy').disabled=!shop;
          $('info').hidden=false;
          $('times').innerHTML='<p class="pg-note">逐章展示通关样本和失败重试。联盟在自动比较时按整段累计。每小时收益不含临时增益。</p>'+
            '<table><thead><tr><th>章节</th><th>秒/轮</th><th>金币/轮</th><th>金币/时</th><th>胜/败</th></tr></thead><tbody>'+
            routes.map(r=>{
              const t=pace.times[r.ch];
              if(!t?.base)return '<tr><td'+tile.scene(r.ch)+'>'+esc(label(r))+'</td><td colspan="4">未通关或无数据</td></tr>';
              const interval=Math.max(1,Math.ceil((data.cooldown-t.extra)/t.base));
              const time=t.base+t.extra/interval, amount=t.coins+t.townMoney/interval;
              return '<tr><td'+tile.scene(r.ch)+'>'+esc(label(r))+'</td><td>'+time.toFixed(1)+'</td><td>'+fmt(Math.round(amount))+
                '</td><td>'+fmt(Math.round(amount*3600/time))+'</td><td>'+t.samples+'/'+t.losses+'</td></tr>';
            }).join('')+'</tbody></table>';
        }catch(e){
          if(session!==generation)return;
          $('auto').checked=false;$('manual').hidden=false;
          $('pace').textContent='计时失败，已切换为手填秒数。'+e.message;
        }finally{
          if(session===generation){
            loading=false;$('run').disabled=false;
            if(slots.some(s=>s.value!==''))run();
          }
        }
      }
      function switchMode(){
        const solo=$('mode').value==='single';
        old(solo);$('body').hidden=solo;
        if(!solo)measure();
      }
      switchMode();
      $('mode').onchange=switchMode;
      $('body').oninput=e=>{
        if(slots.includes(e.target))buddies();
        if(e.target===$('auto')){
          $('manual').hidden=$('auto').checked;
          if($('auto').checked&&!pace)measure();
        }
        job++;$('out').textContent='设置已变化，请重新计算。';
      };
      function run(){
        const ticket=++job;
        $('out').textContent='正在比较多轮经验和掉糖…';
        setTimeout(()=>{
          if(ticket!==job)return;
          try {
            const now=readSave();
            if(!now||now.trainer?.id!==save.trainer?.id||now.trainer?.since!==save.trainer?.since)
              throw Error('存档已切换，请重读。');
            const members=slots.filter(s=>s.value!=='').map(s=>choices[s.value]);
            const stock=data.candies.map(c=>$('stock').checked?c.stock:0);
            const runs=compare(data,{members,stock,rare:$('stock').checked?data.rare:0,
              buddy:choices[$('buddy').value]?.uid,pace,buy:$('buy').checked,seconds:$('auto').checked?null:$('sec').valueAsNumber,drops:$('drops').checked,
              active:$('active').checked,ch:$('route').value===''?null:Number($('route').value)});
            const r=runs[0];
            if(!r)throw Error('单核试跑未能完成该章节或联盟全段。请核对战力，或取消自动计时并填入实测秒数。');
            const bought=pace?.shop[0];
            const currency=r.hasMoney?'每轮平均 '+fmt(Math.round(r.income))+' 金币 · 全程约 '+fmt(r.gross)+' 金币':'未能统计本章金币';
            const purchase=$('buy').checked&&bought&&r.hasMoney?
              '<p>预计买入 '+esc(names[bought.key]||bought.key)+'糖×'+fmt(r.purchased)+'，折合 '+fmt(r.purchased*bought.xp)+' XP。花费 '+fmt(r.spent)+'，余 '+fmt(r.gross-r.spent)+' 金币。</p>':'';
            const laps=x=>x.complete?fmt(x.lap):'超过 10 万';
            $('out').innerHTML=(members.some(m=>m.cap<100)?'<div class="pg-warn">有队员尚未解锁 100 级，按解除上限后估算。</div>':'')+
              '<div class="pg-pick"><b'+tile.scene(r.ch)+'>'+esc(label(r))+'</b><strong>'+laps(r)+' 轮</strong><span>'+
              (r.complete?'约 '+(r.elapsed/3600).toFixed(1)+' 小时 · ':'')+'平均 '+r.seconds.toFixed(1)+' 秒/轮'+(r.towns?' · 每 '+r.cooldown+' 轮计一次城镇机会':'')+'</span></div>'+
              '<p>'+currency+'</p>'+purchase+
              '<div class="pg-note">章节试跑共 '+r.samples+' 次通关，'+r.losses+' 次失败。失败只计耗时。未计临时增益、其他开销和升阶时间。</div>'+
              '<p>本段预计掉落 '+list(r.earned)+'。已与背包合并，全队共享。</p>'+
              '<table><thead><tr><th>队员</th><th>每只 XP</th><th>完成轮次</th><th>分配用糖</th></tr></thead><tbody>'+
              r.units.map(u=>'<tr><th>'+tile.mon(u.m.id,!!u.m.shiny)+esc(u.m.name)+(u.m.shiny?' ★':'')+(u.goals?' · 伙伴':'')+'<small>'+u.m.rank+'阶 Lv.'+u.m.level+'</small></th><td>'+fmt(u.hit)+
                '</td><td>'+fmt(u.done??'未完成')+'</td><td>'+list(u.used)+'<small>'+tile.item('rare-candy','神奇')+'×'+u.rare+'</small></td></tr>').join('')+
              '</tbody></table><h3>各阶对战与用糖时机</h3>'+
              r.units.map((u,i)=>'<details class="hub-fold" '+(!i?'open':'')+'><summary>'+tile.mon(u.m.id,!!u.m.shiny)+esc(u.m.name)+' · '+u.history.length+' 个阶段</summary>'+
                u.history.map(h=>{
                  const ev=h.events,round=n=>n?'第 '+n+' 轮':'出发前';
                  const usage=ev?round(ev.first)+(ev.first!==ev.last?' 至 '+round(ev.last):'')+'（Lv.'+ev.from+(ev.level!==ev.from?'–'+ev.level:'')+'）分配 '+list(ev.used):'本阶不使用';
                  return '<article class="hub-route"><strong>'+h.rank+' 阶 '+tile.gems(u.m)+'　Lv.'+h.start+' → 100</strong><p><b>对战</b> '+(h.at===h.begin?'无需额外刷取':'第 '+(h.begin+1)+'–'+h.at+' 轮，期间按掉落用糖')+'</p><p><b>'+tile.item('exp-candy-big','固定经验糖')+'</b> '+usage+'</p><p><b>'+tile.item('rare-candy','神奇糖果')+'</b> '+(h.rare?round(h.at)+'，从 Lv.'+(100-h.rare)+' 起吃 '+h.rare+' 颗':'本阶不使用')+'</p></article>';
                }).join('')+'</details>').join('')+
              '<table><thead><tr><th>候选章节</th><th>秒/轮</th><th>金币/轮</th><th>每百轮掉糖</th><th>轮数 / 小时</th></tr></thead><tbody>'+
              runs.map(x=>'<tr><td'+tile.scene(x.ch)+'>'+esc(label(x))+'</td><td>'+x.seconds.toFixed(1)+'</td><td>'+(x.hasMoney?fmt(Math.round(x.income)):'—')+'</td><td>'+
                (x.towns==null?'未知':list(x.rates.map(v=>Math.round(v*100/x.cooldown*10)/10)))+'</td><td>'+laps(x)+(x.complete?'<br>'+(x.elapsed/3600).toFixed(1)+' h':'')+'</td></tr>').join('')+
              '</tbody></table><div class="pg-note">战斗经验按每只队员独立获得，伙伴另计倍率和累计奖励。按均值累计城镇掉落，整颗后分给预计剩余击倒较多的成员。按普通自动循环估算，使用游戏每步默认时长和当前速度，实际动画与操作可能不同。联盟自动计时按全段。只比较高收益候选及已解锁的指定章节。掉落随机，按实际库存重算。</div>';
          } catch(e){$('out').textContent=e.message;}
        },10);
      }
      $('run').onclick=run;

    }
    return {load,clear};
  }
  root.PCPSquad=Object.freeze({mount,compare});
})(globalThis);

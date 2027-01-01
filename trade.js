(()=>{
  'use strict';
  const html='<div class="pcp-body pcp-growth" id="pcp-trade" hidden><div class="pg-scroll">'+
    '<div class="pcp-swap-bar"><strong>交换预测</strong><label><input id="pcp-swap-shiny" type="checkbox" checked>只看异色</label></div><section class="casino-block" id="pcp-swap-current"></section>'+
    '<details id="pcp-swap-ranks" class="hub-fold"><summary>挂出方排行 · 找异色图鉴</summary><div id="pcp-swap-rank-tabs" class="hub-switch"></div><div class="pcp-swap-tools"><select id="pcp-swap-rank-scope"><option value="missing">图鉴未解锁</option><option value="absent">已解锁但未拥有</option><option value="all">全部同档目标</option></select><button id="pcp-swap-rank-refresh">重算</button></div><label class="hub-only"><input id="pcp-swap-wild" type="checkbox" checked> 只看有野生来源的挂出方</label><input type="search" id="pcp-swap-rank-filter" placeholder="筛选挂出方名称或编号"><p class="hub-caption">按平均个体值估算，对同档可选目标等权平均，排除同种。先比时限内匹配率，再比时限内可匹配占比和等待时间。找闪可查具体章节、天气和解锁条件。实际个体请看下方。</p><div id="pcp-swap-rank-body"></div></details>'+
    '<section class="casino-block"><h3>发布前预测</h3><div class="pcp-swap-note">按「图鉴未解锁」或「已解锁但未拥有」自动匹配同档仓库挂出方，点目标卡片可查看全部候选。匹配机会不含额度、栏位和余额限制。</div><div id="pcp-swap-tiers" role="group" aria-label="三档交换"></div>'+
    '<div id="pcp-swap-scopes" class="hub-switch" role="group" aria-label="目标筛选"><button type="button" data-scope="missing" aria-pressed="true">图鉴未解锁</button><button type="button" data-scope="absent" aria-pressed="false">已解锁但未拥有</button></div>'+
    '<div class="pcp-swap-tools"><input id="pcp-swap-query" type="search" placeholder="筛选目标或挂出方名称 / 编号" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" aria-label="筛选交换目标或挂出方">'+
    '<button type="button" id="pcp-swap-update">刷新预测</button></div>'+
    '<div id="pcp-swap-preview"><div id="pcp-swap-summary"></div><div class="pcp-swap-tools" id="pcp-swap-filters" hidden>'+
    '<label><input type="checkbox" id="pcp-swap-safe">只看时限内可匹配</label></div>'+
    '<div id="pcp-swap-list"></div></div></section><details class="casino-block pcp-swap-help"><summary>为什么挂出去又退回？</summary><div id="pcp-swap-explain"></div></details></div></div>';
  const el=(tag,v,cl)=>{const x=document.createElement(tag);if(v!=null)x.textContent=v;if(cl)x.className=cl;return x};
  const money=x=>Math.ceil(x).toLocaleString('zh-CN')+' ₽';
  const mins=n=>n.toFixed(1).replace(/\.0$/,'');
  const clock=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  function mount(ask,readSave,icon,find,wildSources){
    const $=k=>document.getElementById('pcp-swap-'+k);
    const query=$('query'),shiny=$('shiny'),summary=$('summary'),list=$('list'),current=$('current'),scopes=$('scopes');
    let lastData=null,items=[],rows=[],limit=20,detailWant=0,scopeMode='missing',request=0,owner='',stamp='',busy=false;
    const labels=['常见','少见','稀有'];
    const scopeLabels={missing:'图鉴未解锁',absent:'已解锁但未拥有'};
    let focusTier=0;
    const rate=x=>x==null?'未知':x===0?'0%':x===1?'可匹配':x<.001?'<0.1%':x>.999?'>99.9%':Math.round(x*1000)/10+'%';
    const normalize=s=>s.normalize('NFKC').toLowerCase().trim().replace(/^#?(?=\d+$)0*(?=\d)/,'');
    function matches(id,name,q){
      return !q||(/^\d+$/.test(q)?String(id).startsWith(q):String(name||'').toLowerCase().includes(q));
    }
    function tradeCard(node,id){
      node.classList.add('mc-tile');
      node.style.setProperty('--region',globalThis.PCPTiles.color(id));
      node.insertAdjacentHTML('afterbegin',globalThis.PCPTiles.top(id));
    }
    function iconOf(id,sh){
      const out=el('span',null,'pcp-swap-icon');out.innerHTML=icon(id,'pcp-swap-mon',sh);return out;
    }
    function renderScopes(group){
      const counts=group?.counts||{missing:0,absent:0};
      for(const btn of scopes.querySelectorAll('button[data-scope]')){
        const key=btn.dataset.scope;
        btn.setAttribute('aria-pressed',String(key===scopeMode));
        btn.textContent=scopeLabels[key]+(group?'（'+counts[key]+'）':'');
      }
    }
    function focus(idx){
      focusTier=idx;detailWant=0;limit=20;
      query.value='';$('safe').checked=false;
      if(lastData?.groups?.length)renderPreview(lastData);
      else void refresh(true);
    }
    function setScope(nextScope){
      if(scopeMode===nextScope&&!detailWant)return;
      scopeMode=nextScope;detailWant=0;limit=20;
      query.value='';$('safe').checked=false;
      void refresh(true);
    }
    scopes.onclick=e=>{
      const btn=e.target.closest('button[data-scope]');
      if(btn)setScope(btn.dataset.scope);
    };
    function renderTiers(groups){
      $('tiers').replaceChildren(...groups.map(g=>{
        const btn=el('button'),top=g.items?.[0],best=top?.best;
        btn.type='button';btn.dataset.tier=String(g.idx);btn.setAttribute('aria-pressed',String(g.idx===focusTier));
        btn.append(el('b',labels[g.idx]),el('span',(scopeMode==='missing'?'未解锁 ':'未拥有 ')+g.items.length+' 种'));
        if(!g.items.length){
          btn.append(el('strong',scopeMode==='missing'?'已全解锁':'均已持有','pcp-swap-ok'));
        }else if(g.certainTargets>0){
          btn.append(el('strong',g.certainTargets+' 种可匹配',g.warn?'pcp-swap-warn':'pcp-swap-ok'));
          if(g.warn){btn.title=g.warn;btn.append(el('small','额度受限','pcp-swap-warn'))}
          else if(best)btn.append(el('small',best.name+' → '+top.name));
        }else if(g.warn){
          btn.title=g.warn;
          btn.append(el('strong',best&&!best.short?rate(best.chance):'暂受限制','pcp-swap-warn'),el('small','额度受限','pcp-swap-warn'));
        }else if(best){
          btn.append(el('strong',best.short?'余额不足':rate(best.chance),best.chance===1&&!best.short?'pcp-swap-ok':''));
          btn.append(el('small',best.name+' → '+top.name));
        }else{
          btn.append(el('strong','无候选'));
        }
        btn.onclick=()=>focus(g.idx);
        return btn;
      }));
    }

    let sources=null,rankTab=0,rankTicket=0,rankLimit=16,rankData=null,rankKey='';
    const ranks=$('ranks'),rankBody=$('rank-body'),rankScope=$('rank-scope');
    function renderRank(){
      rankBody.replaceChildren();
      if(!rankData?.ranks?.length){
        rankBody.append(el('p',rankData?.error||'该档暂无可比较目标，可切换上方筛选范围。','pcp-swap-note'));return;
      }
      const {ranks:ordered,n,shiny:sh}=rankData;
      const term=normalize($('rank-filter').value),filtered=ordered.filter(p=>!$('wild').checked||!sources||sources[p.id]).map((p,i)=>({...p,no:i+1})).filter(p=>matches(p.id,p.name,term));
      rankBody.append(el('p',labels[rankTab]+' · '+n+' 个目标 · '+filtered.length+' 种挂出方','pcp-swap-note'));
      if(!sources)rankBody.append(el('small','野生索引暂不可用，列出全部种类。'));
      else if(!filtered.length)rankBody.append(el('small','未找到匹配的挂出方，试试取消筛选。'));
      const grid=el('div',null,'mc-grid');rankBody.append(grid);
      for(const p of filtered.slice(0,rankLimit)){
        const line=el('div',null,'hub-rank'),info=el('div'),jump=el('button','找闪');
        info.append(el('strong',p.name+(p.owned?' · 已有':'')),el('small','可匹配 '+p.certain+' / '+p.total));
        if(sources?.[p.id])info.append(el('small',sources[p.id]));
        jump.onclick=()=>find(p.name);
        tradeCard(line,p.id);line.append(el('b','第 '+p.no+' 名'),iconOf(p.id,sh),info,el('b',rate(p.chance),'pcp-swap-ok'),jump);grid.append(line);
      }
      if(filtered.length>rankLimit){const more=el('button','再看 16 种');more.onclick=()=>{rankLimit+=16;renderRank()};rankBody.append(more)}
    }
    async function loadRank(force=false){
      if(!ranks.open)return;
      const ticketKey=[Math.floor(Date.now()/60000),who(),shiny.checked,rankScope.value,rankTab].join('|');
      if(!force&&ticketKey===rankKey)return;
      const passive=!force&&!!rankData;
      rankKey=ticketKey;
      if(!passive){rankLimit=16;rankData=null}
      const ticket=++rankTicket;
      if(!passive)rankBody.textContent='正在按同档目标计算…';
      $('rank-tabs').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===rankTab)));
      const data=await ask({ranking:true,idx:rankTab,scope:rankScope.value,missing:rankScope.value==='missing',shiny:shiny.checked});
      if(!sources)try{sources=await wildSources()}catch{}
      if(ticket!==rankTicket||!ranks.open)return;
      if(passive&&JSON.stringify(data)===JSON.stringify(rankData))return;
      rankData=data;renderRank();
    }
    labels.forEach((label,idx)=>{const b=el('button',label);b.onclick=()=>{rankTab=idx;$('rank-filter').value='';void loadRank(true)};$('rank-tabs').append(b)});
    ranks.ontoggle=()=>{if(ranks.open)void loadRank(true);else rankTicket++};
    $('wild').onchange=()=>{rankLimit=16;renderRank()};
    rankScope.onchange=()=>loadRank(true);$('rank-filter').oninput=()=>{rankLimit=16;renderRank()};
    $('rank-refresh').onclick=()=>loadRank(true);

    function donorMetaText(r){
      return r.chance==null?'规则未识别':r.demand!=null?['无需求','低需求','有需求','高需求'][r.demand]+(r.delay?' · 均约 '+mins(r.delay)+' 分钟':''):r.chance===0?'超过时限':mins(r.min)+'–'+mins(r.high)+' 分钟';
    }
    function renderTargetList(){
      const filter=normalize(query.value);
      const show=items.filter(t=>{
        if($('safe').checked&&!(t.best&&t.best.chance===1&&!t.best.short))return false;
        if(!filter)return true;
        return matches(t.want,t.name,filter)||(t.best&&matches(t.best.id,t.best.name,filter));
      });
      list.replaceChildren();
      if(!show.length){
        if(items.length)list.append(el('div','没有符合筛选条件的目标。','pcp-swap-note'));
        return;
      }
      const grid=el('div',null,'mc-grid');list.append(grid);
      for(const t of show.slice(0,limit)){
        const card=el('button',null,'pcp-swap-row pcp-swap-target-card'),bio=el('div'),result=el('div',null,'pcp-swap-result');
        card.type='button';card.dataset.want=String(t.want);
        bio.append(el('strong',(t.shiny?'✦ ':'')+t.name));
        if(t.best){
          const b=t.best;
          const donorLine='挂出 '+(b.shiny?'✦ ':'')+b.name+' Lv.'+b.level+(b.rank?' · '+b.rank+'阶':'');
          const extra=[b.iv!=null?'个体 '+b.iv:'',b.short?'余额差 '+money(b.short):'费 '+money(b.fee),t.certain?'可匹配 '+t.certain+' 只':'共 '+t.total+' 只候选'].filter(Boolean);
          bio.append(el('div',donorLine,'pcp-swap-note'),el('div',extra.join(' · '),b.short?'pcp-swap-warn':'pcp-swap-note'));
          const ok=b.chance===1&&!b.short,fail=b.chance===0;
          result.append(el('strong',b.short?'余额不足':rate(b.chance),ok?'pcp-swap-ok':fail?'pcp-swap-bad':'pcp-swap-warn'),el('div',donorMetaText(b),'pcp-swap-note'));
        }else{
          bio.append(el('div','仓库暂无可用同档挂出方','pcp-swap-note'));
          result.append(el('strong','无候选','pcp-swap-note'));
        }
        tradeCard(card,t.want);card.append(iconOf(t.want,t.shiny),bio,result);
        card.onclick=()=>{detailWant=t.want;limit=20;query.value='';$('safe').checked=false;void refresh(true)};
        grid.append(card);
      }
      if(show.length>limit){
        const more=el('button','再看 '+Math.min(20,show.length-limit)+' 种');more.type='button';
        more.onclick=()=>{limit+=20;renderTargetList()};list.append(more);
      }
    }
    function renderDonorRows(){
      const filter=normalize(query.value);
      const show=rows.filter(m=>(!$('safe').checked||m.chance===1)&&matches(m.id,m.name,filter));
      list.replaceChildren();
      if(!show.length){if(rows.length)list.append(el('div','没有符合筛选条件的候选。','pcp-swap-note'));return}
      const grid=el('div',null,'mc-grid');list.append(grid);
      for(const r of show.slice(0,limit)){
        const line=el('div',null,'pcp-swap-row'),bio=el('div'),result=el('div',null,'pcp-swap-result');
        bio.append(el('strong',(r.shiny?'✦ ':'')+r.name+'　Lv.'+r.level+(r.rank?' · '+r.rank+' 阶':'')));
        const info=['#'+r.id,r.iv!=null?'个体均值 '+r.iv:'',r.team?'在队伍中':'',r.short?'余额差 '+money(r.short):''].filter(Boolean);
        bio.append(el('div',info.join(' · '),r.short?'pcp-swap-warn':'pcp-swap-note'));
        const ok=r.chance===1,fail=r.chance===0;
        const chance=r.short?'余额不足':rate(r.chance);
        result.append(el('strong',chance,ok&&!r.short?'pcp-swap-ok':fail?'pcp-swap-bad':'pcp-swap-warn'),el('div',donorMetaText(r),'pcp-swap-note'));
        tradeCard(line,r.id);line.append(iconOf(r.id,r.shiny),bio,result);grid.append(line);
      }
      if(show.length>limit){
        const more=el('button','再看 '+Math.min(20,show.length-limit)+' 只');more.type='button';
        more.onclick=()=>{limit+=20;renderDonorRows()};list.append(more);
      }
    }
    function renderPreview(data){
      const {max,market}=data;
      const g=data.groups?.[focusTier];
      summary.replaceChildren();list.replaceChildren();rows=[];items=[];$('filters').hidden=true;
      renderScopes(g);
      renderTiers(data.groups||[]);
      if(detailWant&&data.detail?.summary?.want===detailWant){
        const d=data.detail;
        rows=d.rows;const n=rows.filter(r=>r.chance===1&&!r.short).length;
        if(d.warn)summary.append(el('div',d.warn,'pcp-swap-warn'));
        const title=el('div',null,'pcp-swap-title');
        const back=el('button','← 返回列表','pcp-swap-back');back.type='button';
        back.onclick=()=>{detailWant=0;limit=20;query.value='';$('safe').checked=false;renderPreview(lastData)};
        title.append(back,iconOf(d.summary.want,shiny.checked),el('strong','想换到 '+d.summary.name),
          el('span',rows.length+' 只可选 · '+n+' 只可匹配'));
        summary.append(title);
        if(rows.length){
          summary.append(el('div','发布费 '+money(rows[0].fee)+' · 仅估算 '+(market?.life||max)+' 分钟内的匹配机会，异色另看额度。','pcp-swap-note'));
          if(rows.every(r=>r.short))summary.append(el('div','当前余额不足。候选仅供比较。','pcp-swap-warn'));
        }else summary.append(el('div','仓库中没有符合当前目标的候选。请确认稀有度、异色和地区限制。','pcp-swap-note'));
        if(d.blocks?.length)summary.append(el('div','已跳过　'+d.blocks.map(([msg,c])=>msg+' ×'+c).join('　'),'pcp-swap-note'));
        $('filters').hidden=!rows.length;
        query.placeholder='筛选挂出方名称 / 编号';
        renderDonorRows();
        return;
      }
      detailWant=0;
      query.placeholder='筛选目标或挂出方名称 / 编号';
      if(!g)return;
      items=g.items||[];
      if(g.warn)summary.append(el('div',g.warn,'pcp-swap-warn'));
      const title=el('div',null,'pcp-swap-title');
      title.append(el('strong',labels[g.idx]+' · '+scopeLabels[scopeMode]+' '+items.length+' 种'),
        el('span',g.certainTargets+' 种可匹配 · 仓库 '+g.donors+' 只可用'));
      summary.append(title);
      if(!items.length){
        summary.append(el('p',scopeMode==='missing'
          ?'当前档位所有可交换'+(shiny.checked?'异色':'普通')+'宝可梦图鉴已全部解锁。'
          :'当前档位已解锁的可交换'+(shiny.checked?'异色':'普通')+'宝可梦均已持有。','pcp-swap-note'));
        return;
      }
      if(!g.donors){
        summary.append(el('div','仓库中没有可用的同档'+(shiny.checked?'异色':'普通')+'挂出方。请确认稀有度、异色和地区限制。','pcp-swap-note'));
      }else{
        summary.append(el('div','每张卡片显示当前仓库最优挂出方，点卡片可展开全部候选 · 仅估算 '+(market?.life||max)+' 分钟内的匹配机会。','pcp-swap-note'));
      }
      if(g.blocks?.length)summary.append(el('div','已跳过　'+g.blocks.map(([msg,c])=>msg+' ×'+c).join('　'),'pcp-swap-note'));
      $('filters').hidden=false;
      renderTargetList();
    }
    function display(data){
      lastData=data;
      $('tiers').replaceChildren();
      current.replaceChildren(el('h3','发布后预测'));
      summary.replaceChildren();rows=[];items=[];list.replaceChildren();$('filters').hidden=true;
      if(!data||data.error){
        current.append(el('div',data?.error||'游戏读取失败，请刷新重试。','pcp-swap-warn'));
        $('explain').textContent='只有游戏启用世界交换时才能估计，其他玩家的决定无法预判。';
        return;
      }
      const {active,max,jitter,occupied,limit:cap,left,booked,market}=data;
      current.firstChild.textContent+='　'+(shiny.checked?'异色':'普通')+' '+active.length+' 笔 · 栏位 '+occupied+'/'+cap;
      if(market){
        const state=['冷清','平稳','活跃','火热'][market.level]||'当前';
        current.append(el('div',market.speed?'市场 '+state+' ×'+market.speed+' · 下个整点 ×'+(market.next||'未知')+' · 有效期 '+market.life+' 分钟':'市场速度暂不可读，分轮预测待确认。','pcp-swap-quota'));
      }
      if(!active.length)current.append(el('div','暂无'+(shiny.checked?'异色':'普通')+'挂单。'+(occupied?'切换上方开关可查看另一种挂单。':'发布后自动更新预计结果。'),'pcp-swap-note'));
      const posted=el('div',null,'mc-grid');if(active.length)current.append(posted);
      for(const e of active){
        const item=el('div',null,'pcp-swap-row'),bio=el('div'),right=el('div',null,'pcp-swap-result');
        const [state,label,when,reason]=({
          ready:['pcp-swap-ok','预计成功',e.ready,(e.forecast?'根据当前收藏和神秘异色规则推算，收藏变化会影响结果。':e.rounds==null?'游戏已记录匹配时间。':'按当前挂单和市场速度推算。')+(e.shiny?'结算仍需满足额度条件。':'')],
          return:['pcp-swap-bad','预计退回',e.end,e.forecast?'按当前收藏推算，神秘异色到期前可能无法匹配。':'本地记录显示未匹配或已拒绝，预计期满退回。'],
          tomorrow:['pcp-swap-warn','跨日待确认',e.ready,'已安排匹配，需看下个游戏日的异色额度。'],
          limit:['pcp-swap-bad','预计退回',e.ready,'本档异色额度已用完，预计结算时退回。'],
          compete:['pcp-swap-warn','可能退回',e.ready,'同档挂单共用额度，其他挂单可能先用完。'],
          quota:['pcp-swap-warn','额度待确认',e.ready,'已安排匹配，当前无法读取异色额度。'],
          unknown:['pcp-swap-note','尚无法判断',null,'缺少有效的本地匹配记录，请以游戏内结果为准。']
        })[e.kind];
        item.classList.add('pcp-swap-posted');
        item.dataset.outcome=e.kind;
        bio.append(el('strong',(e.shiny?'✦ ':'')+e.give+' → '+e.want));
        if(when)bio.append(el('div',(e.due?'已到结算时间 · ':e.kind==='return'?'预计到期 ':e.rounds!=null?'推算匹配 ':'预计结算 ')+clock(when),'pcp-swap-note'));
        right.append(el('strong',label,state));
        tradeCard(item,e.id);item.append(iconOf(e.id,e.shiny),bio,right,el('div',e.rounds!=null?(e.kind==='return'?'预计 '+e.rounds+' 轮均未匹配，期满退回。':'预计第 '+e.rounds+' 轮匹配。'+reason):reason,'pcp-swap-reason'));posted.append(item);
      }
      if(shiny.checked&&left.length)current.append(el('div','今日异色剩余额度　'+left.map((x,i)=>['常见','少见','稀有'][i]+' '+x+(booked[i]?'（待结算 '+booked[i]+'）':'')).join(' · '),'pcp-swap-quota'));
      if(data.unavailable){summary.append(el('div',data.unavailable,'pcp-swap-note'));$('explain').textContent=data.unavailable;return}
      $('explain').replaceChildren(...[
        '指定目标时，世界交换根据双方种类和你挂出这只的个体值计算基础等待时间。时间戳还参与神秘异色的目标抽选，不能据此选出指定交换的必中时刻。',
        market?'按需求分档，首轮等待有随机浮动。各轮间隔按当时市场速度调整，到期前 5 分钟停止常规尝试。均时包含未匹配时等待退回的时间。': '基础等待超过 '+max+' 分钟时没有匹配。否则等待会随机浮动 ±'+Math.round(jitter*100)+'%。只有实际等待严格短于 '+max+' 分钟才来得及。区间包含超时的部分，百分比只表示时限内匹配的可能性。',
        '发布后按本地挂单逐轮推算，已有匹配或拒绝记录优先。异色还要等结算时有剩余额度，多笔交换可能争用同一档额度。可用性和结算以游戏为准。这里只做本地预测，不替你发布、撤销或重试。'
      ].map(t=>el('p',t)));
      if(!data.groups?.length)return;
      void loadRank();
      renderPreview(data);
    }
    function who(){const t=readSave()?.trainer;return t?t.since+':'+t.id:''}
    async function refresh(force=false){
      const key=who(),changed=key!==owner;
      if(changed){rankTicket++;rankKey='';rankData=sources=null;rankBody.replaceChildren();owner=key;detailWant=0;focusTier=0;scopeMode='missing';$('tiers').replaceChildren();rows=[];items=[];lastData=null;shiny.checked=true;$('safe').checked=false;query.value='';limit=20;stamp='';current.replaceChildren();summary.replaceChildren();list.replaceChildren();renderScopes(null)}
      if(!force&&!changed&&busy)return;
      const ticket=++request;busy=true;
      const data=await ask({shiny:shiny.checked,scope:scopeMode,want:detailWant});
      if(ticket!==request)return;
      busy=false;if(key!==who())return;
      const next=JSON.stringify(data);
      if(stamp!==next||force){stamp=next;display(data)}else if(ranks.open)void loadRank()
    }
    $('update').onclick=()=>void refresh(true);
    shiny.onchange=()=>{detailWant=0;limit=20;query.value='';$('safe').checked=false;void refresh(true)};
    query.oninput=$('safe').onchange=()=>{limit=20;if(detailWant)renderDonorRows();else renderTargetList()};
    return {refresh};
  }
  globalThis.PCPTrade={html,mount};
})();

/* Read-only nursery and training tools mounted in the existing panel. */
(function (root) {
  'use strict';
  const html = `
  <div class="pcp-body pcp-growth" id="pcp-eggs" hidden>
    <div class="pg-scroll">
      <div class="pg-line">
        <button type="button" id="pg-eggs-tab" aria-pressed="true">蛋闪预测</button>
        <button type="button" id="pg-support-tab" aria-pressed="false">辅助精灵</button>
        <button type="button" id="pg-wish-tab" aria-pressed="false">基拉祈</button>
        <button type="button" id="pg-egg-refresh">刷新</button>
      </div>
      <div id="pg-egg-status" class="pg-note" role="status"></div>
      <div id="pg-eggs-view">
        <div class="pg-line"><b id="pg-egg-live"></b></div>
        <div id="pg-egg-body"></div>
      </div>
      <div id="pg-support-view" hidden>
        <div id="pg-support-now" class="pg-note"></div>
        <div id="pg-support-groups" class="mc-groups"></div>
        <div id="pg-support-rank" class="mc-rates"></div>
        <div class="mc-support-bar"><div id="pg-support-mode" class="mc-switch"></div><output id="pg-support-label" aria-live="polite"></output></div>
        <div id="pg-support-body"></div>
      </div>
    </div>
  </div>
  <div class="pcp-body pcp-growth" id="pcp-tower" hidden>
    <div class="pg-scroll">
      <div class="pg-line">
        <b>对战塔异色蛋</b>
        <button type="button" id="pg-tw-refresh">刷新</button>
      </div>
      <div id="pg-tw-status" class="pg-note" role="status"></div>
      <div id="pg-tw-body"></div>
    </div>
  </div>
  <div class="pcp-body pcp-growth" id="pcp-training" hidden>
    <div class="pg-scroll">
      <div class="pg-line"><b>升到 5 阶 Lv.100</b><button type="button" id="pg-refresh">重读存档</button></div>
      <div id="pg-train-status" class="pg-note" role="status"></div>
      <div id="pg-batch" hidden></div>
      <fieldset id="pg-controls" hidden>
        <div class="pg-line"><input type="search" id="pg-search" placeholder="名称 / 编号" aria-label="查找进阶对象">
          <select id="pg-mon" aria-label="进阶对象"></select></div>
        <div class="pg-line"><select id="pg-start" aria-label="起点">
          <option value="zero">从 0 阶开始</option><option value="actual">从存档进度开始</option></select>
          <label id="pg-level-wrap">初始等级 <input type="number" min="1" max="100" id="pg-level" value="5"></label>
          <span id="pg-start-note"></span></div>
        <div class="pg-line">
          <label><input type="checkbox" id="pg-buddy" checked>伙伴标识</label>
          <label><input type="checkbox" id="pg-active" checked>每场出战</label>
          <label id="pg-buff-label" hidden><input type="checkbox" id="pg-buff">持续经验加成</label>
        </div>
        <div class="pg-line"><select id="pg-route" aria-label="进阶章节"></select>
          <label id="pg-custom-label" hidden>每只经验 <input type="number" id="pg-custom" min="1" max="1000000000" value="10000"></label>
        </div>
        <details id="pg-candy-box">
          <summary id="pg-stock-label">糖果预算</summary>
          <div class="pg-note">默认读取背包，可改数量试算。每种糖果下方是单颗效果。</div>
          <div id="pg-candies"></div>
          <div class="pg-line"><button type="button" id="pg-inventory">用背包数量</button><button type="button" id="pg-none">不用糖果</button></div>
        </details>
        <button type="button" id="pg-plan">计算进阶路线</button>
      </fieldset>
      <div id="pg-results" aria-live="polite"></div>
    </div>
  </div>`;
  const fmt = n => n.toLocaleString('zh-CN');
  const pct = n => +(n * 100).toFixed(5) + '%';
  const candyName = {'exp-candy-s':'S','exp-candy-m':'M','exp-candy-xl':'XL','exp-candy-big':'特大'};
  function mount({readSave,bootEngine,call,esc,iconImg,regions,chapterName}) {
    const $ = name => document.getElementById('pg-' + name);
    const training = root.PCPTraining;
    const squad = root.PCPSquad.mount({esc,regions,chapterName,readSave,query});
    let eggSeq = 0, twSeq = 0, trainSeq = 0, eggSignature, twSignature, data, timer, owner, snapshot, twPoolQuery = '', twLastData = null, twCloudOnline = null;
    const identity = s => s ? JSON.stringify([s.trainer?.id,s.trainer?.since]) : '';
    // The save reader returns a new object only when the serialized save changes.
    const cachedSignature=fn=>{
      let prev,value;
      return s=>{if(s&&s===prev)return value;value=fn(s);prev=s;return value};
    };
    const signature = cachedSignature(s => JSON.stringify([identity(s),s?.pension?.laid,s?.pension?.bx,s?.items?.['belue-berry'],
      s?.pension?.eggs?.map(e=>[e.id,e.k,e.so,e.shiny]),s?.pension?.mons?.map(m=>[m.mon?.uid,m.mon?.id,m.mon?.shiny,m.mon?.reg,m.mon?.rank,m.sup]),s?.pension?.pts,s?.pension?.open,s?.wish?.n,s?.wish?.at,s?.pension?.prep?.wishes,s?.pension?.prep?.wishAt,
      s?.mons?.filter(m=>m.id===385).map(m=>[m.uid,m.rank,m.shiny]),s?.dexLastSh,s?.adv?.badges,s?.adv?.unlocked,
      s?.stats?.hatched,s?.adv?.chapter,s?.travel?.to,s?.pension?.wait,s?.dex?.[17201],s?.mons?.length]));
    const towerSig = cachedSignature(s => JSON.stringify([identity(s),s?.tower?.eggs,s?.tower?.best,s?.tower?.paid,s?.tower?.top,
      s?.adv?.badges?.length,s?.travel?.to,Object.keys(s?.dex||{}).length,
      (s?.mons||[]).filter(m=>m?.shiny).length]));
    const stages=['0','Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','Ⅵ'];
    let nurseryPage='eggs',supportGroup=0,compareRanks=true,focusRank=5,wishFocusRank=5,wishRankTouched=false,polish=false,eggData=null,eggOwner='';
    const tabs=['蛋与孵化','树果','经验','糖果与金钱','晶洞','幻兽','最优搭配'];
    const geodeNames=['常见','少见','稀有','传说','至尊'];
    function selectBar(node,labels,selected,change){
      const key=JSON.stringify(labels);
      if(node.dataset.set===key&&node.children.length===labels.length){
        [...node.children].forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===selected));b.onclick=()=>change(i)});
        return;
      }
      node.dataset.set=key;
      const buttons=labels.map((name,i)=>{
        const b=document.createElement('button');b.type='button';b.textContent=name;
        b.setAttribute('aria-pressed',String(i===selected));b.onclick=()=>change(i);
        return b;
      });
      node.replaceChildren(...buttons);
    }
    function nurseryTabs(){
      const eggs=nurseryPage==='eggs';
      $('eggs-view').hidden=!eggs;$('support-view').hidden=eggs;
      $('egg-status').hidden=!eggs&&!!eggData&&eggSignature!==null;
      for(const key of ['eggs','support','wish'])$(key+'-tab').setAttribute('aria-pressed',String(nurseryPage===key));
      if(!eggs&&eggData)renderSupports(eggData.support);
    }
    function resetNursery(){
      delete $('support-body').dataset.selection;
      eggData=null;eggOwner='';supportGroup=0;focusRank=5;wishFocusRank=5;wishRankTouched=false;polish=false;
      for(const id of ['egg-live','support-body','support-groups','support-now','support-rank'])$(id).replaceChildren();
    }
    for(const key of ['eggs','support','wish'])$(key+'-tab').onclick=()=>{
      nurseryPage=key;nurseryTabs();if(!eggData)loadEggs();
    };
    function showMultiplier(d){
      const a=d.support,tag=a.eggRank==null?(a.hasDitto?'普通百变怪':'未放百变怪'):'异色百变怪 '+stages[a.eggRank]+' 阶';
      $('egg-live').textContent='当前培育屋：'+tag+' · 实际 ×'+a.auto;
    }
    function renderSupports(a){
      const {S,names,items,open}=a;
      const wishing=nurseryPage==='wish',columns=wishing?stages.slice(0,a.gifts.length):stages;
      const preferred=wishing?(!wishRankTouched?(a.wishRank??wishFocusRank):wishFocusRank):focusRank;
      const rank=Math.min(preferred,columns.length-1),series=fn=>columns.map((_,i)=>fn(i));
      const digits=n=>+n.toFixed(5),per=n=>digits(n*100)+'%',hrs=n=>mins(n*60),
        mins=n=>[n>=60?Math.floor(n/60)+'时':'',n%60?n%60+'分':''].join(''),
        money=n=>n.toLocaleString('zh-CN'),who=ids=>ids.map(id=>names[id]+(!open[id]?'⁎':'')).join(' ');
      const shortMoney=n=>n>=10000?+(n/10000).toFixed(2)+'万':money(n);
      const groups=$('support-groups'),rankBar=$('support-rank'),out=$('support-body');
      groups.hidden=wishing;
      if(!wishing)selectBar(groups,tabs,supportGroup,i=>{supportGroup=i;renderSupports(a)});
      rankBar.style.gridTemplateColumns='repeat('+columns.length+',minmax(0,1fr))';
      selectBar(rankBar,columns.map(x=>x+'阶'),rank,i=>{
        if(wishing){wishFocusRank=i;wishRankTouched=true}else focusRank=i;
        renderSupports(a);
      });
      const local=name=>typeof chrome!=='undefined'&&chrome.runtime?.getURL?chrome.runtime.getURL('icons/'+name+'.png'):'icons/'+name+'.png';
      const icons=new Map();
      const chip=(label,html,kind='')=>'<button type="button" class="mc-chip '+kind+'" data-mc-label="'+esc(label)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+html+'</button>';
      const monIcon=(id,shiny=false,name=names[id])=>chip((shiny?'异色':'')+name,iconImg(Number(id),'mc-inline',shiny)+(shiny?'<i>★</i>':''),'mc-mon');
      function itemIcon(key,name,asset){
        const src=asset?local(asset):'/assets/'+(['berry-oran','berry-pecha','berry-sitrus','berry-leppa'].includes(key)?'ui':'items')+'/'+encodeURIComponent(key)+'.png';
        return chip(name,'<img loading="lazy" width="24" height="24" src="'+esc(src)+'" alt="'+esc(name)+'">','mc-object');
      }
      for(const [id,name] of Object.entries(names))if(id!=='765')icons.set(name,monIcon(id));
      icons.set('异色百变怪',monIcon(132,true));
      for(const x of a.xp){
        icons.set((x.shiny?'★':'')+x.name,monIcon(x.id,x.shiny,x.name));
      }
      for(const [k,name] of Object.entries(items))if(name&&name!==k)icons.set(name,itemIcon(k,name,k==='rare-candy'?k:null));
      icons.set('金钱','<span class="mc-currency" role="img" title="宝可梦币" aria-label="宝可梦币">₽</span>');
      for(const [name,asset] of [['异色蛋','mystery-egg'],['晶洞','geode-common']])icons.set(name,itemIcon('',name,asset));
      icons.set('经验糖果',itemIcon('exp-candy-'+S.candy.size[rank],'经验糖果'));
      for(const [i,name] of geodeNames.entries()){
        const label=name+'晶洞';
        icons.set(label,itemIcon('',label,'geode-'+['common','uncommon','rare','legendary','mega'][i]));
      }
      const keys=[...icons.keys()].filter(Boolean).sort((x,y)=>y.length-x.length);
      function rich(text){
        text=String(text);
        let out='',start=0;
        for(let i=0;i<text.length;){
          const found=keys.find(x=>text.startsWith(x,i));
          if(!found){i++;continue}
          out+=esc(text.slice(start,i))+icons.get(found);
          i+=found.length;start=i;
        }
        return out+esc(text.slice(start));
      }
      const mode=$('support-mode');
      selectBar(mode,['只看本阶','对比全阶'],+compareRanks,i=>{compareRanks=!!i;renderSupports(a)});
      mode.hidden=!wishing&&supportGroup===6;
      $('support-label').textContent='轻点图标查看名称';
      $('support-view').onclick=e=>{
        const chip=e.target.closest('[data-mc-label]');
        if(!chip)return;
        $('support-label').textContent=chip.dataset.mcLabel;
        for(const btn of $('support-view').querySelectorAll('.mc-chip[aria-pressed]'))btn.removeAttribute('aria-pressed');
        chip.setAttribute('aria-pressed','true');
        const cell=chip.closest('td,th,.mc-pair,.mc-lead,.pg-note');
        if(cell){
          $('support-view').querySelector('.mc-caption')?.remove();
          const tag=document.createElement('span');tag.className='mc-caption';tag.textContent=chip.dataset.mcLabel;chip.after(tag);
        }
      };
      $('support-now').hidden=wishing;
      const current='辅助位 '+a.active.length+' / '+a.slots+'　'+(a.active.map(x=>monIcon(x.id,x.shiny,x.name)+(typeof S[x.key]?.v==='object'?' '+stages[x.rank]+'阶':'')).join(' ＋ ')||'暂无辅助精灵');
      if(!wishing&&(!$('support-now').firstChild||$('support-now')._last!==current)){
        $('support-now')._last=current;$('support-now').innerHTML=current;
      }
      let title=wishing?'基拉祈':tabs[supportGroup],note='',rows=[],lead='',after='',extra='',customTable='';
      const row=(label,values)=>rows.push([label,values]),v=(k,format,label)=>row(who(S[k].mons)+' · '+label,S[k].v.map(format));
      const xpNames={bug:'虫',grass:'草',poison:'毒',fighting:'格斗',psychic:'超能',steel:'钢',fairy:'妖精',normal:'一般',dragon:'龙',water:'水',ice:'冰',flying:'飞行',rock:'岩石',fire:'火',ground:'地面',ghost:'幽灵',dark:'恶',electric:'电'};
      const cell=(tag,text,i)=>!compareRanks&&i!==rank?'':'<'+tag+(i===rank?' class="mc-focus"':'')+'>'+rich(text)+'</'+tag+'>';
      if(wishing){
          const names2={money:'金钱',geode:'晶洞',hatch:'全蛋即孵',levels:'全体寄养升级',egg:'异色蛋'};
          const wishLeftMin=a.wishLeft!=null?Math.ceil(a.wishLeft/60000):null;
          const waitText=wishLeftMin==null?'暂无可许愿的基拉祈':(wishLeftMin<=0?'当前可立即许愿':'距下次许愿 '+mins(wishLeftMin));
          const wishCell=(pick,i)=>{
            if(!compareRanks&&i!==rank)return '';
            const cls=[i===rank?'mc-focus':'',pick.key==='egg'?'mc-wish-egg':'',pick.key==='geode'&&pick.t>=3?'mc-wish-geode':''].filter(Boolean).join(' ');
            let inner='';
            if(pick.key==='egg'){
              inner=pick.eggId!=null
                ?monIcon(pick.eggId,true,'异色蛋 · '+pick.eggName)+'<span class="mc-wish-amt">'+esc(pick.eggName)+'</span>'
                :(icons.get('异色蛋')||'')+'<span class="mc-wish-amt">异色蛋</span>';
            }else if(pick.key==='geode'){
              const gLabel=(geodeNames[pick.t]||'')+'晶洞';
              inner=(icons.get(gLabel)||icons.get('晶洞')||'')+'<span class="mc-wish-amt">'+esc(geodeNames[pick.t]||'')+'</span>';
            }else if(pick.key==='money'){
              inner=(icons.get('金钱')||'')+'<span class="mc-wish-amt">'+esc(shortMoney(pick.n))+'</span>';
            }else if(pick.key==='hatch'){
              inner='<span class="mc-wish-amt">全蛋即孵</span>';
            }else if(pick.key==='levels'){
              inner='<span class="mc-wish-amt">寄养+'+esc(String(pick.n))+'级</span>';
            }else{
              const label=items[pick.key]||names2[pick.key]||pick.key;
              const ic=icons.get(label)||itemIcon(pick.key,label,pick.key==='rare-candy'?pick.key:null);
              inner=ic+'<span class="mc-wish-amt">×'+esc(String(pick.n))+'</span>';
            }
            return '<td'+(cls?' class="'+cls+'"':'')+'>'+inner+'</td>';
          };
          if(a.wishRows?.length){
            customTable='<div class="mc-grid-wrap'+(compareRanks?'':' mc-solo')+'"><table class="mc-rank-table mc-wish-table"><thead><tr><th>未来 10 次</th>'+
              columns.map((x,i)=>cell('th',x+'阶',i)).join('')+'</tr></thead><tbody>'+
              a.wishRows.map(w=>'<tr><th>第 '+w.step+' 次<small class="mc-wish-k">k='+w.k+'</small></th>'+w.picks.map(wishCell).join('')+'</tr>').join('')+
              '</tbody></table></div>';
          }
          const oddsRows=[];
          for(const k of a.wishKeys)oddsRows.push([names2[k]||items[k],series(i=>{
            const g=a.gifts[i][k];if(!g)return '—';
            return (k==='geode'?geodeNames[g.t]+'晶洞×1':k==='hatch'?'全蛋即孵':k==='money'?'金钱 '+shortMoney(g.n):money(g.n))+' · '+per(g.p);
          })]);
          after='<details class="mc-game-plan"><summary>各阶奖池概率与数量</summary><div class="mc-grid-wrap'+(compareRanks?'':' mc-solo')+'"><table class="mc-rank-table"><thead><tr><th>奖励项</th>'+
            columns.map((x,i)=>cell('th',x+'阶',i)).join('')+'</tr></thead><tbody>'+
            oddsRows.map(([label,values])=>'<tr><th>'+rich(label)+'</th>'+values.map((s,i)=>cell('td',s,i)).join('')+'</tr>').join('')+
            '</tbody></table></div></details>';
          lead=waitText+' · 已许愿 '+a.wishes+' 次'+(a.wishRank==null?'':' · 当前 '+stages[a.wishRank]+' 阶')+'。';
          note='每天可许愿一次，按持有的最高阶基拉祈计算，不占辅助位。'+(a.wishHasRoom?'异色蛋按当前候选池预测，图鉴变化后请重算。':'仓库已满，暂时无法抽到异色蛋。');
      }else switch(supportGroup){
        case 0:
          v('eggs',n=>'×'+n,'异色百变怪 · 蛋闪');
          v('hatch',mins,'孵化用时');row('同组 · 双蛋率',S.hatch.two.map(n=>n+'%'));
          v('level',n=>'Lv.'+n,'出生等级');
          lead='冲蛋闪用异色百变怪＋比克提尼。想多出蛋可换成吉利蛋组，双蛋会占两个序号。';
          note='普通百变怪为 ×1。表中 0 阶指未升阶的异色百变怪。自然最高 Ⅴ 阶，Ⅵ 阶需要比克提尼。';break;
        case 1:
          v('juice',n=>'+'+per(n),'果汁时间加成');
          v('find',mins,'随机树果间隔');
          row('常见／少见／稀有（%）',S.find.odds.map(x=>x.join('/')));
          row('其中异色果机会',S.find.shiny.map(x=>x+'%'));
          for(const [item,values] of Object.entries(S.seek.v)){
            const ids=S.seek.mons.filter(id=>S.seek.of[id]===item);
            row(who(ids)+' · '+items[item],values.map(mins));
          }
          lead='定向找果可配梦幻。果汁每 '+S.juice.every+' 分钟攒 1 份，上限 '+S.juice.max+' 份。';
          note='异色果从常见档中分出，需已解锁。时间按每只辅助单独计算。';break;
        case 2:
          v('xp',n=>'+'+per(n),'全部寄养精灵');
          for(const id of S.typexp.mons)row(who([id])+' · '+S.typexp.of[id].map(x=>xpNames[x]).join('/'),S.typexp.v.map(n=>'+'+per(n)));
          lead='每 '+a.minutes+' 分钟结算一次。异色寄养精灵基础 ×'+a.xpMult+'，同类经验加成相加。';
          note='当前寄养　'+(a.xp.map(x=>(x.shiny?'★':'')+x.name+' ×'+digits(x.rate)).join(' · ')||'暂无')+'。每只寄养精灵按自身属性计算。';break;
        case 3:
          v('sweet',hrs,'神奇糖果间隔');
          v('candy',(n,i)=>mins(n)+'·'+({m:'中',xl:'XL',big:'特大'}[S.candy.size[i]]),'经验糖果间隔与规格');
          v('money',money,'每小时金钱');
          lead='同一来源可用梦幻复制。经验糖果同时看规格和间隔，金钱每 '+S.money.every+' 分钟结算。';break;
        case 4:
          v('geode',hrs,'每个晶洞间隔');row('前两次逐级升级率',S.geode.up.map(per));
          geodeNames.forEach((name,j)=>row('每次带回 · '+name+'晶洞',series(i=>per(a.geodes[i][+polish][j]))));
          row('每 24 时预计至尊数',series(i=>digits(24/S.geode.v[i]*a.geodes[i][+polish][4])));

          lead=(a.geodeOpen?'已解锁森林徽章':'尚缺森林徽章，采矿表展示解锁后的概率')+'。'+(a.mega?'当前最高至尊。':'当前最高传说。');
          note='每档均为最终概率。前两次按等阶独立判定，稀有升传说 '+per(S.geode.top[0])+'，传说升至尊 '+per(S.geode.top[1])+'。蒂安希只把常见升至少见、少见升至稀有。';
          extra='<div id="pg-polish" class="mc-switch"></div>';break;
        case 5:
          row('梦幻 · 复制可叠加效果',series(()=>'×2'));row('时拉比 · 离线时长上限',series(()=>'+'+S.away.v+'时'));
          row('比克提尼 · 另一只等阶',series(()=>'+1阶'));row('蒂安希 · 晶洞品质',series(()=>'+1档'));
          v('spare',mins,'自动喂果间隔');row('谢米 · 最高树果档',S.spare.gives.map(x=>'第'+x+'档'));

          lead='梦幻可复制找果、糖果、金钱、晶洞与经验。蒂安希需要采矿辅助，谢米需要百变怪。';
          note=Object.entries(S).filter(([,v])=>v.hold).map(([key,v])=>({eggs:'蛋闪',hatch:'孵化',level:'出生等级',lift:'比克提尼',polish:'蒂安希'}[key]||who(v.mons))+' '+v.hold+' 小时').join('、')+'。其余辅助可随时取回，取回后重置进度。';break;
        case 6:{
          const r=Math.min(5,rank),u=r+1,g=S.geode;
          function best(a,b){return b>a?'比克提尼':'梦幻'}
          const candy=i=>a.candyXP[i]*60/S.candy.v[i],sweet=i=>24/S.sweet.v[i];
          const pair=(label,body)=>'<div class="mc-pair"><b>'+rich(label)+'</b><span>'+rich(body)+'</span></div>';
          const combos=[
            ['蛋闪率最高','异色百变怪＋比克提尼，×'+S.eggs.v[u]+'。'],
            ['持续孵蛋','百变怪＋吉利蛋组，孵化 '+mins(S.hatch.v[r])+'，双蛋 '+S.hatch.two[r]+'%。只清已有蛋可用吉利蛋组＋比克提尼。'],
            ['出生等级','百变怪＋大奶罐组，出生 Lv.'+S.level.v[r]+'。自动喂果用百变怪＋谢米。'],
            ['果汁与离线','热带龙组＋比克提尼，果汁加成 '+per(S.juice.v[u])+'。长时间离线可用时拉比配合寄养或收集。'],
            ['随机找果','蛇纹熊组＋梦幻，每 '+mins(S.find.v[r])+' 取两份。定向找果用目标精灵＋梦幻。'],
            ['寄养经验','差不多娃娃＋梦幻，全体加成 '+per(2*S.xp.v[r])+'。单一属性用对应属性组＋梦幻，加成 '+per(2*S.typexp.v[r])+'。'],
            ['金钱','喵喵组＋'+best(2*S.money.v[r],S.money.v[u])+'，每小时 '+money(Math.max(2*S.money.v[r],S.money.v[u]))+'。'],
            ['神奇糖果','大舌头组＋'+best(2*sweet(r),sweet(u))+'，预计每天 '+digits(Math.max(2*sweet(r),sweet(u)))+' 颗。'],
            ['经验糖果','绵绵泡芙组＋'+best(2*candy(r),candy(u))+'，每小时约 '+money(Math.round(Math.max(2*candy(r),candy(u))))+' 经验。已计入规格与间隔。'],
            ['采矿数量','地鼠组＋梦幻，每 '+hrs(g.v[r])+' 两个。想减少低品级可配蒂安希。'],
          ];
          for(const [item,times] of Object.entries(S.seek.v)){
            const found=S.seek.mons.filter(id=>S.seek.of[id]===item);
            const x=2880/times[r],y=1440/times[u];
            combos.push([items[item],who(found)+'＋'+best(x,y)+'，每天约 '+digits(Math.max(x,y))+' 颗。']);
          }
          for(const id of S.typexp.mons)combos.push([S.typexp.of[id].map(k=>xpNames[k]).join('/')+'经验',who([id])+'＋梦幻，加成 '+per(2*S.typexp.v[r])+'。']);
          const supreme=[['梦幻',48/g.v[r]*a.geodes[r][0][4]],['比克提尼',24/g.v[u]*a.geodes[u][0][4]]].sort((x,y)=>y[1]-x[1]);
          combos.push(['至尊期望',a.mega?'地鼠组＋'+supreme[0][0]+'，预计 '+digits(supreme[0][1])+' 个／天。配'+supreme[1][0]+' 为 '+digits(supreme[1][1])+' 个／天。':'当前未开放至尊晶洞。'],
            ['每日许愿','基拉祈单独许愿，可同时使用两只采矿辅助。']);
          lead='按两个辅助位、基础 '+stages[r]+' 阶且队员已解锁比较。梦幻可由同等阶、可叠加的同类辅助替代。';
          after=combos.map(x=>pair(...x)).join('');
          note='Ⅵ 阶只用于比克提尼提升后的数值。各目标分开比较，采矿按持续工作 24 小时折算，未计锁定或离线中断。';break;
        }
      }
      const table=customTable||(rows.length?'<div class="mc-grid-wrap'+(compareRanks?'':' mc-solo')+'"><table class="mc-rank-table"><thead><tr><th>精灵与效果</th>'+columns.map((x,i)=>cell('th',x+'阶',i)).join('')+'</tr></thead><tbody>'+
        rows.map(([label,values])=>'<tr><th>'+rich(label)+'</th>'+values.map((s,i)=>cell('td',s,i)).join('')+'</tr>').join('')+'</tbody></table></div>':'');
      const selection=(wishing?'wish':'s'+supportGroup)+':'+rank+':'+compareRanks;
      const overview='<div class="mc-lead"><b>'+esc(title)+'</b>　'+rich(lead)+'</div>'+extra+table+after+'<p class="pg-note">'+rich(note)+'</p>'+
        (rows.some(([l])=>l.includes('⁎'))?'<small>⁎ 当前存档或版本尚不可用。</small>':'');
      if(!out.firstChild||out._last!==overview){
        const keep=out.dataset.selection===selection;
        const left=keep?out.querySelector('.mc-grid-wrap')?.scrollLeft:0;
        const expanded=keep&&out.querySelector('.mc-game-plan[open]');
        out.innerHTML=overview;out._last=overview;out.dataset.selection=selection;
        if(expanded)out.querySelector('.mc-game-plan')?.setAttribute('open','');
        const wrap=out.querySelector('.mc-grid-wrap');
        if(wrap){
          const focus=wrap.querySelector('thead .mc-focus');
          if(keep)wrap.scrollLeft=left||0;
          else if(focus&&wrap.scrollWidth>wrap.clientWidth){
            const delta=focus.getBoundingClientRect().right-wrap.getBoundingClientRect().right;
            if(delta>0)wrap.scrollLeft=Math.ceil(delta);
          }
        }
      }
      if($('polish'))selectBar($('polish'),['标准采矿','品质提升 +1'],+polish,i=>{polish=!!i;renderSupports(a)});
    }
    function clear() {
      resetNursery();
      squad.clear();
      ++eggSeq; ++twSeq; ++trainSeq;
      data = snapshot = eggSignature = twSignature = twLastData = owner = null;
      clearTimeout(timer);
      $('controls').hidden = true;
      $('route').replaceChildren();
      $('mon').replaceChildren();
      $('candies').replaceChildren();
      $('search').value = '';
      $('results').replaceChildren();
      $('egg-body').replaceChildren();
      $('tw-body').replaceChildren();
      $('egg-status').hidden=false;
      $('train-status').textContent = $('egg-status').textContent = $('tw-status').textContent = '存档已变化，请刷新。';
      $('refresh').disabled = false;
    }
    async function query(type,save,opts) {
      if (!save) throw Error('请先进入游戏并读取存档。');
      await bootEngine();
      const {res} = await call(type,{save,opts},type==='pace'?120000:45000);
      if (!res?.ok) throw Error(res?.error || '未能读取游戏数据。');
      return res;
    }
    function showEggs(d) {
      eggData=d;showMultiplier(d);nurseryTabs();
      const {rows,rates,next,special:s} = d;
      const tiers=d.support?.tiers||[1];
      const tierName=t=>(t-1)+'阶闪百';
      const parent=p=>p?('第 '+(p.position||'?')+' 位 '+(p.shiny?'★':'')+p.name):'—';
      $('egg-status').textContent='未来 500 枚 · 下一枚 k='+next+' · 靛莓果 '+d.stock+' 颗 · 剩余果效 '+d.fed+' 枚'+
        (d.queued?' · '+d.queued+' 枚待入栏先占序号，入栏后请复核':'')+(d.reason?' · '+d.reason+'，下表仅试算闪光':'');
      const position=n=>n?'第 '+n.toLocaleString()+' 颗蛋':'未来 '+s.limit?.toLocaleString()+' 颗内未命中';
      const tip=s.reason||('刺刺耳皮丘 · '+position(s.next));
      const names=['普通','普通＋果','闪光','闪光＋果'];
      const heads=names.map((v,i)=>'<th>'+v+'<small>'+(d.mixed?'随地区':pct(rates[i]))+'</small></th>').join('');
      const stats=names.map((v,i)=>{
        const hits=rows.filter(r=>r.hits[i]);
        const any=rows.filter(r=>(r.minTiers?r.minTiers[i]>=0:r.hits[i]));
        const extra=any.length-hits.length;
        const sub=hits.length
          ?'首闪第 '+(hits[0].k-next+1)+' 枚'+(extra?' · 满阶+'+extra:'')
          :(any.length?'满阶首闪第 '+(any[0].k-next+1)+' 枚':'本段未中');
        return '<div><span>'+v+'</span><b>'+hits.length+' 闪</b><small>'+sub+'</small></div>';
      }).join('');
      const tierBadge=(t,hit,tag)=>{
        const mult=tiers[t];
        const desc=t===0?'普通百变怪即可出闪（×1）':(t-1)+'阶及以上异色百变怪可出闪'+(t===7?'（5阶＋比克提尼）':'')+(mult?' · ×'+mult:'');
        const cls=t===0?'pg-hit':hit?'pg-hit pg-hit-ditto':'pg-hit-need';
        return '<'+tag+' class="'+cls+'" title="'+esc(desc)+'">'+(t===0?'★ 闪':tierName(t))+'</'+tag+'>';
      };
      const eggCell=(t,hit)=>t<0?'<td>普</td>':tierBadge(t,hit,'td');
      const spikeLine=(label,n,t)=>'<strong class="pg-spike-line">'+iconImg(17201,'mc-inline',true)+
        '<span class="pg-spike-pos">'+label+' · '+esc(position(n))+'</span>'+(n&&t>=0?tierBadge(t,s.sd>=tiers[t],'b'):'')+'</strong>';
      const shinyTip=s.reason?'':spikeLine('闪光刺刺耳皮丘',s.shiny,s.shinyTier)+
        (s.boostShiny&&s.boostShiny!==s.shiny?spikeLine(!s.shiny||s.boostShiny<s.shiny?'闪百可提前':'闪百加成',s.boostShiny,s.boostTier):'');
      const html=rows.map((r,i)=>'<tr'+(r.spike?' class="pg-spike"':i?'':' class="pg-now"')+'><th>'+(i+1)+'<small>k='+r.k+'</small></th><td>'+
        esc(r.queued?'排队蛋':parent(r.parent))+(r.spike?'<b> 刺刺耳</b>':r.second?'<b> 双蛋②</b>':r.locked?' · 锁闪':'')+'</td>'+
        r.hits.map((hit,c)=>eggCell(r.minTiers?r.minTiers[c]:(hit?0:-1),hit)).join('')+'</tr>').join('');
      const markup='<div class="pg-pick"><b>'+iconImg(25,'mc-inline',false)+'固定皮卡丘亲代 · 关都</b><strong>'+iconImg(17201,'mc-inline',false)+esc(tip)+'</strong>'+
        (s.reason?'':shinyTip+'<span>当前百变怪 ×'+s.sd+' · 出形态 '+pct(s.rate)+' · 闪光亲代判闪 '+pct(s.sparkRate)+(d.fed?'（果效内 '+pct(s.berryRate)+'）':'')+'</span><small>按闪光皮卡丘亲代试算，从下颗蛋起计入排队占位和已有果效。请在产蛋前放入所需的百变怪。</small>')+
        (s.stock.length||s.owned?'<span>'+esc([s.stock.length?'现有蛋位 '+s.stock.join('、'):'',s.owned?'已持有，再孵出会转家族经验':''].filter(Boolean).join(' · '))+'</span>':'')+'</div>'+
        '<div class="pg-metrics">'+stats+'</div><p class="pg-note">「★ 闪」无需闪百即可出闪；「N阶闪百」代表放入 N 阶及以上异色百变怪可出闪（6阶需 5阶＋比克提尼），金色表示当前培育屋已达标。实际以服务器判定为准。</p>'+
        '<div class="egg-list"><table><thead><tr><th>第几枚</th><th>亲本位置</th>'+heads+'</tr></thead><tbody>'+html+'</tbody></table></div>';
      const body=$('egg-body');
      if(!body.firstChild||body._eggs!==markup){
        const list=body.querySelector('.egg-list'),pos=[list?.scrollTop||0,list?.scrollLeft||0];
        body.innerHTML=markup;body._eggs=markup;
        const target=body.querySelector('.egg-list');if(target)target.scrollTo(pos[1],pos[0]);
      }
    }
    async function loadEggs() {
      const id = ++eggSeq, save = readSave(), sig = signature(save);
      if(eggOwner!==identity(save)){resetNursery();eggOwner=identity(save)}
      eggSignature = sig;
      try {
        if(!eggData){$('egg-status').hidden=false;$('egg-status').textContent='正在读取培育屋…'}
        const result = await query('eggs',save,{});
        if (id!==eggSeq || identity(readSave())!==identity(save)) return;
        showEggs(result);
      } catch (e) { if (id===eggSeq){eggSignature=null;$('egg-status').hidden=false;$('egg-status').textContent = e.message;} }
    }
    $('egg-refresh').onclick = loadEggs;

    function showTower(d) {
      twLastData = d;
      const monIcon = id => iconImg ? iconImg(id, 'tw-egg-sprite', true) : '';
      const regName = r => regions[r] || r || '';
      const eggCard = (item, badge, extra = '') =>
        '<div class="tw-egg-card' + (extra ? ' ' + extra : '') + '">' +
          monIcon(item.id) +
          '<div class="tw-egg-info">' +
            '<strong>★ ' + esc(item.name) + '</strong>' +
            '<small>#' + esc(item.id) + (item.region ? ' · ' + esc(regName(item.region)) : '') + ' · 池内 ' + item.poolSize + ' 种</small>' +
          '</div>' +
          '<span class="tw-egg-badge">' + esc(badge) + '</span>' +
        '</div>';

      $('tw-status').textContent =
        '本周 ' + d.week + ' · 最高 F' + (d.bestFloor || 0) + '（历史 F' + (d.topFloor || 0) + '） · ' +
        d.poolTier + '（' + d.poolSize + ' 种）' +
        (d.waiting.length ? ' · 待开启 ' + d.waiting.length + ' 枚' : '') +
        (!d.unlocked ? ' · 对战塔尚未解锁（需先通关丰缘联盟）' : '');

      const parts = [];
      if (twCloudOnline) {
        parts.push('<div class="pg-warn">当前处于联网模式：实际开蛋时游戏会向服务器请求随机抽取（从下方当前候选池内选出）。以下单只结果为本地固定序列预测，候选池与游戏规则完全一致。</div>');
      } else {
        parts.push('<div class="pg-note">按游戏内置规则 <code>fixedRoll("tower", 周日期:层数)</code> 与当前候选池计算；若联网游玩，开蛋由服务器从下方候选池内抽取。解锁新异色图鉴会改变候选池与结果。</div>');
      }

      if (d.waiting.length) {
        parts.push('<div class="tw-sec-h">待开启的对战塔异色蛋（按队列顺序）</div>');
        parts.push('<div class="tw-egg-grid">' + d.waiting.map((w, i) =>
          eggCard({ ...w, region: (regName(w.region) ? regName(w.region) + ' · ' : '') + w.w }, '#' + (i + 1) + ' · F' + w.f, 'is-wait')
        ).join('') + '</div>');
      } else {
        parts.push('<div class="pg-pick"><b>待开启的异色蛋</b><strong>暂无库存</strong><span>达到对战塔 ' + d.eggFloors.map(f => 'F' + f).join(' / ') + ' 层可获得异色蛋</span></div>');
      }

      const weekLabels = ['本周', '下周', '第 3 周', '第 4 周'];
      for (const wk of d.weeks) {
        parts.push('<div class="tw-sec-h">' + esc(weekLabels[wk.offset] || ('+' + wk.offset + ' 周')) + ' · ' + esc(wk.week) + '</div>');
        parts.push('<div class="tw-egg-grid">' + wk.eggs.map(e => {
          const st = e.inBag ? 'F' + e.f + ' · 待开启' : (e.opened ? 'F' + e.f + ' · 已领取' : 'F' + e.f + ' · 达标可得');
          const cls = e.inBag ? 'is-wait' : (e.opened ? 'is-done' : '');
          return eggCard(e, st, cls);
        }).join('') + '</div>');
      }

      const q = twPoolQuery.trim().toLowerCase();
      const filteredPool = (d.pool || []).filter(p => !q || String(p.id).includes(q) || p.name.toLowerCase().includes(q) || regName(p.region).toLowerCase().includes(q));
      const poolHtml = '<details class="tw-pool-fold"' + (q ? ' open' : '') + '>' +
        '<summary>当前候选池（' + d.poolSize + ' 种 · ' + esc(d.poolTier) + '）</summary>' +
        '<div class="pg-line tw-pool-bar"><input type="search" id="pg-tw-pool-q" value="' + esc(twPoolQuery) + '" placeholder="筛选候选宝可梦 / 编号 / 地区"></div>' +
        '<div class="tw-pool-grid">' + (filteredPool.map(p =>
          '<span class="tw-pool-chip" title="' + esc(p.name + ' #' + p.id + ' · ' + regName(p.region)) + '">' +
            (iconImg ? iconImg(p.id, 'tw-pool-ic', true) : '') + '<span>' + esc(p.name) + '</span>' +
          '</span>'
        ).join('') || '<span class="pg-note">没有匹配的候选宝可梦</span>') + '</div></details>';
      parts.push(poolHtml);

      const body=$('tw-body'),markup=parts.join('');
      if(body._last===markup&&body.firstChild)return;
      const wasOpen=body.querySelector('.tw-pool-fold')?.open;
      body.innerHTML=markup;body._last=markup;
      if(wasOpen)body.querySelector('.tw-pool-fold').open=true;
      const qInput = $('tw-pool-q');
      if (qInput) {
        qInput.oninput = () => {
          twPoolQuery = qInput.value || '';
          const pos = qInput.selectionStart;
          showTower(twLastData);
          const next = $('tw-pool-q');
          if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
        };
      }
    }

    async function loadTower() {
      const id = ++twSeq, save = readSave(), sig = towerSig(save);
      twSignature = sig;
      try {
        if(!$('tw-body').firstChild)$('tw-status').textContent = '正在计算对战塔异色蛋…';
        let result = await root.PCPMine?.towerEggs?.().catch(() => null);
        if (!result?.ok) {
          const [fallback, cs] = await Promise.all([
            query('towerEggs', save, {}),
            root.PCPMine?.cloudState?.().catch(() => null)
          ]);
          result = fallback;
          twCloudOnline = !!cs?.eggServer;
        } else {
          twCloudOnline = !!result.eggServer;
        }
        if (id !== twSeq || identity(readSave()) !== identity(save)) return;
        showTower(result);
      } catch (e) { if (id === twSeq) $('tw-status').textContent = e.message; }
    }
    $('tw-refresh').onclick = loadTower;

    const mon = () => data?.mons[$('mon').value];
    const option = (value,name) => '<option value="' + esc(value) + '">' + esc(name) + '</option>';
    function mons(preferred) {
      const query = $('search').value.trim().toLowerCase();
      const list = data.mons.map((m,i) => ({...m,i})).filter(m =>
        String(m.id).includes(query) || m.name.toLowerCase().includes(query));
      $('mon').innerHTML = list.map(m => option(m.i,(m.buddy ? '伙伴 · ' : '') + m.name + (m.shiny?' ★':'') +
        ' · ' + m.rank + '阶 Lv.' + m.level)).join('');
      const selected = list.find(m=>m.uid===preferred) || list.find(m=>m.buddy);
      if (selected) $('mon').value = selected.i;
      if (!list.length) $('mon').innerHTML = '<option value="">未找到成员</option>';
      showStart();
    }
    function showStart() {
      const actual = $('start').value==='actual', m = mon();
      const picker=$('mon');
      picker.previousElementSibling?.matches('.mc-inline')&&picker.previousElementSibling.remove();
      if(m)picker.insertAdjacentHTML('beforebegin',iconImg(m.id,'mc-inline',!!m.shiny));
      $('level-wrap').hidden = actual;
      $('start-note').textContent = actual && m ? m.rank + '阶 Lv.' + m.level + ' · 已有 ' + fmt(m.xp) + ' XP' : '';
    }
    const label = r => (regions[r.region] || r.region) + ' · ' + chapterName(r.ch);
    function settings() {
      return {active:$('active').checked, buddy:$('buddy').checked, buff:$('buff').checked};
    }
    function routes() {
      const current = $('route').value;
      const ranked = training.routes(data,settings());
      $('route').innerHTML = (ranked.length ? option('best','自动推荐 · 每只经验最高') : '') +
        option('manual','手填每只对手的实测经验') + ranked.map(r=>option(r.ch,label(r) + ' · ' + fmt(r.perKO) + '/只')).join('');
      if ([...$('route').options].some(o=>o.value===current)) $('route').value = current;
      $('custom-label').hidden = $('route').value!=='manual';
    }
    function fillStock(zero=false) {
      const items = [...data.candies,{key:'rare',stock:data.rare}];
      $('candies').innerHTML = items.map((c,i) => {
        const name = c.xp ? candyName[c.key] || c.name : '神奇';
        return '<label>' + globalThis.PCPTiles.item(c.xp?c.key:'rare-candy',name) + '<input aria-label="' + esc(name) + '糖果数量" id="pg-c' + i +
          '" type="number" min="0" max="10000000" value="' + (zero?0:c.stock) + '"><small>' +
          (c.xp ? fmt(c.xp) + ' XP' : '升 1 级') + '</small></label>';
      }).join('');
      stockLabel();
    }
    function stockLabel() {
      const controls = [...$('candies').querySelectorAll('input')];
      const rare = controls.pop().valueAsNumber;
      const count = controls.reduce((s,c)=>s+c.valueAsNumber,0);
      $('stock-label').innerHTML='糖果预算 · '+globalThis.PCPTiles.item('exp-candy-big','经验糖果')+' '+(count||0)+' 颗 · '+globalThis.PCPTiles.item('rare-candy','神奇糖果')+' '+(rare||0)+' 颗';
    }
    function invalidate() {
      clearTimeout(timer);
      $('results').textContent = '参数已更改，请重新计算。';
    }
    function drawPlan() {
      const current = mon();
      if (!current) throw Error('请先选择进阶对象。');
      const actual = $('start').value==='actual';
      const start = actual ? current : {...current,level:$('level').valueAsNumber,rank:0,xp:0,ko:0};
      const flags = settings(), ranking = training.routes(data,flags);
      const chosen = $('route').value;
      const r = chosen==='best' ? ranking[0] : ranking.find(item=>String(item.ch)===chosen);
      const perKO = r ? r.perKO : $('custom').valueAsNumber;
      const stock = data.candies.map((_,i)=>$('c'+i).valueAsNumber);
      const rare = $('c'+stock.length).valueAsNumber;
      const plan = training.calculate(data,start,{...flags,perKO,stock,rare});
      const noCandy = training.calculate(data,start,{...flags,perKO,stock:stock.map(()=>0),rare:0});
      const candy = used => used.map((n,i)=>n ? globalThis.PCPTiles.item(data.candies[i].key,candyName[data.candies[i].key] || data.candies[i].name) +
        '×' + fmt(n) : '').filter(Boolean).join('、');
      const title = r ? esc(label(r)) : '按实测经验估算';
      const cap = start.cap<100 && plan.raw ? '<div class="pg-warn">当前上限 Lv.' + start.cap + '，需推进剧情解锁 Lv.100。以下按当前地区经验曲线预估，换区后请重算。</div>' : '';
      const stages=training.stagesFor(data,start,0);
      const rows=plan.rows.map((row,i)=>{
        const s=stages[i],fixed=candy(row.used),h=String(row.rank)+' 阶';
        const target='Lv.'+row.battleLevel;
        const progress=row.minLevelXP&&row.hits&&fixed?'，本级至少 '+fmt(row.minLevelXP)+' / '+fmt(row.levelCost)+' XP':'';
        const cutoff=Math.max(0,s.need[row.end]-row.fixed);
        const path=[];
        path.push('<b>对战</b> '+(row.hits?'从 Lv.'+row.from+' 刷到 '+target+progress+'（约 '+fmt(row.hits)+' 次击倒）':'跳过'));
        path.push('<b>'+globalThis.PCPTiles.item('exp-candy-big','固定经验糖')+'</b> '+(fixed?target+' 时使用 '+fixed+'，到 Lv.'+row.end+' · 共 '+fmt(row.fixed)+' XP':'本阶不使用'));
        path.push('<b>'+globalThis.PCPTiles.item('rare-candy','神奇糖果')+'</b> '+(row.rare?'从 Lv.'+row.end+' 开始逐颗吃 '+row.rare+' 颗，升到 Lv.100':'本阶不使用'));
        path.push('<strong>'+(row.rank<5?'满级后使用 '+(row.rank+1)+' 颗'+globalThis.PCPTiles.gems(current)+'升阶宝石，回到 Lv.5':'5 阶满级，完成')+'</strong>');
        return '<article class="hub-route"><strong>'+h+'　Lv.'+row.from+' → 100</strong><p>'+path.join('</p><p>')+'</p><small>本阶尚需 '+fmt(row.raw)+' XP，先从对战和伙伴累计至少 '+fmt(cutoff)+' XP。伙伴预计贡献 '+fmt(row.bonus)+' XP。</small></article>';
      }).join('');
      const alt = ranking.slice(0,5).map(route=>'<tr'+globalThis.PCPTiles.scene(route.ch)+'><td>' + esc(label(route)) + '</td><td>' +
        fmt(route.perKO) + '</td><td>' + fmt(route.perLap) + '</td></tr>').join('');
      const buddy = flags.buddy ? (r ? '伙伴 ×' + data.buddyMult + '，' : '') + '高等级每 ' + start.goal + ' 次击倒追加一次奖励，已按升级后的等级逐次计入。' : '未计入伙伴倍率和累计击倒奖励。';
      const extra = !r ? '手填值按实际单只经验使用，不再叠乘出战和伙伴倍率。请勿把累计奖励算进手填值。' :
        (flags.active ? '按全程出战 ×' + data.activeMult : '按全程在队未出战') + (flags.buff ? '，经验加成持续 ×' + data.buff : '') + '。';
      $('results').innerHTML = cap + '<div'+globalThis.PCPTiles.scene(r?.ch,null,'pg-pick')+'><b>' + title + '</b><strong>约 ' + fmt(plan.hits) + ' 次击倒</strong>' +
        '<span>平均 ' + fmt(perKO) + ' XP / 只' +
        (r ? ' · 约 ' + fmt(Math.ceil(plan.hits*r.battles/r.foes)) + ' 场 / ' + fmt(Math.ceil(plan.hits/r.foes)) + ' 轮' : '') +
        '<br>比不用糖果少 ' + fmt(noCandy.hits-plan.hits) + ' 次击倒</span></div>' +
        '<p>总需求 ' + fmt(plan.raw) + ' XP · 累计伙伴奖励约 ' + fmt(plan.bonus) + ' XP</p>' +
        '<p>预计用糖 ' + (candy(plan.used) || '无经验糖果') + ' · '+globalThis.PCPTiles.item('rare-candy','神奇')+'×' + fmt(plan.rare) + '</p>' +
        '<div class="pg-note">先对战，再用经验糖果，最后逐级用神奇糖果。击倒数按均值估算，实际以等级和本级经验为准，升阶会清空经验。</div>' +
        '<h3>各阶用糖时机</h3>'+rows+
        '<div class="pg-note">' + extra + buddy + '按当前预算比较分配方案，优先减少击倒数。未计入获取升阶宝石的时间。</div>' +
        (alt ? '<details><summary>经验最高的普通章节</summary><table><thead><tr><th>章节</th><th>每只 XP</th><th>每轮 XP</th></tr></thead><tbody>' + alt + '</tbody></table></details>' : '') +
        '<p class="pg-note">每章采样 3 轮普通冒险野怪、训练家和道馆，假设全胜。对手、速度、进化、限时增益和可通关性都会影响实测。精英、活动、对战塔与离线奖励不计入。' +
        (data.skipped ? '有 ' + data.skipped + ' 章缺少样本。' : '') + (data.linked?'跨区时仅列当前地区。':'') + '</p>';
    }
    function calculate() {
      if (!data) return;
      if (owner!==identity(readSave())) { clear(); return; }
      clearTimeout(timer);
      if(!$('results').firstChild)$('results').textContent = '正在比较路线与糖果分配…';
      timer = setTimeout(() => {
        try { drawPlan(); }
        catch(e) { $('results').textContent = e.message; }
      },15);
    }
    async function loadTraining() {
      squad.clear();
      const id = ++trainSeq, save = readSave(), selected = mon()?.uid;
      clearTimeout(timer);
      $('refresh').disabled = true;
      if(!data)$('controls').hidden = true;
      if(!data)$('train-status').textContent = '正在读取升级曲线并采样已解锁章节…';
      try {
        const result = await query('training',save);
        if (id!==trainSeq || identity(save)!==identity(readSave())) return;
        data=result; owner=identity(save); snapshot=save;
        $('train-status').textContent = (regions[data.region] || '当前地区') + '经验曲线 · 已采样 ' + data.routes.length + ' 章。重读存档会恢复背包数量。';
        $('buff-label').hidden = !(data.buff>1);
        if (!(data.buff>1)) $('buff').checked = false;
        mons(selected); routes(); fillStock();
        $('controls').hidden = false;
        squad.load(data,save);
        calculate();
      } catch (e) { if (id===trainSeq) { data=null; $('train-status').textContent = e.message; } }
      finally { if (id===trainSeq) $('refresh').disabled=false; }
    }
    $('controls').addEventListener('input',e=>{
      if (e.target===$('search')) mons(mon()?.uid);
      if ($('candies').contains(e.target)) stockLabel();
      invalidate();
    });
    $('controls').addEventListener('change',e=>{
      if (e.target===$('start') || e.target===$('mon')) showStart();
      if (e.target===$('route') || e.target.type==='checkbox') routes();
    });
    $('refresh').onclick = loadTraining;
    $('inventory').onclick = () => { fillStock(); invalidate(); };
    $('none').onclick = () => { fillStock(true); invalidate(); };
    $('plan').onclick = calculate;
    return {
      clear,
      open(name) {
        if (name==='eggs') loadEggs();
        if (name==='tower') loadTower();
        if (name==='training' && !$('refresh').disabled && (!data || owner!==identity(readSave()))) loadTraining();
      },
      poll(save,name) {
        if (name==='eggs' && eggSignature!==signature(save)) loadEggs();
        if (name==='tower' && twSignature!==towerSig(save)) loadTower();
        if (name==='training' && data && snapshot!==save && !$('refresh').disabled) {
          const m=mon(), now=m && save.mons?.find(n=>n.uid===m.uid);
          if (m && (!now || now.level!==m.level || (now.xp||0)!==m.xp || (now.rank||0)!==m.rank || save.buddy?.uid!==snapshot.buddy?.uid || save.adv?.unlocked!==snapshot.adv?.unlocked ||
              data.candies.some(c=>(save.items?.[c.key]||0)!==c.stock) || (save.items?.['rare-candy']||0)!==data.rare)) {
            $('train-status').textContent = '进度或库存已变化。当前为之前的试算，点“重读存档”更新。';
          }
          snapshot=save;
        }
      }
    };
  }
  root.PCPGrowthPanel = Object.freeze({html,mount});
})(globalThis);
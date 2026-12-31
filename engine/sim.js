/* Isolated copy, including a private clock and private storage. */
(function(root){
  'use strict';
  // Restrict game-specific shortcuts to tested builds. All substitutions are
  // private to this worker, and require the matching implementation as well.
  // This build changed the minified names. Transform only exact matches,
  // retaining the original formulas and checking box slots after mutations.
  function v06332Rules(src){
    const find='c.mons.find(Ee=>Ee.uid===h)||t.Raids?.allyMon(h)';
    const road='c.mons.some(Ee=>Ee.uid===h&&Gn(Ee))';
    const head='const Ro=()=>c.adv?.tower?.kind==="candy"?t.CandyRun:t.Tower,Do=()=>c.adv?.tower?';
    if(src.includes(head)&&src.includes(find)&&src.includes(road)){
      src=src.replace(head,'const pcpSlots=new Map;function pcpMon(uid){const m=c.mons,p=pcpSlots.get(uid);if(p!==undefined&&m[p]?.uid===uid)return m[p];const i=m.findIndex(x=>x.uid===uid);if(i>=0){pcpSlots.set(uid,i);return m[i]}}'+head)
        .replace(find,'pcpMon(h)||t.Raids?.allyMon(h)').replace(road,'((p)=>!!p&&Gn(p))(pcpMon(h))');
    }
    return src
      .replace('function he(){const l=n.S.adv;for(const k of r.CHAPTERS)for(const Ye of k.steps||[])for(const[ot,ze]of Object.entries(Ye.loot||{}))ze?.eggs&&ze.badge&&',
        'let pcpEggs;function he(){const l=n.S.adv;pcpEggs??=r.CHAPTERS.flatMap(ch=>(ch.steps||[]).flatMap(n=>Object.entries(n.loot||{}))).filter(([,n])=>n?.eggs&&n.badge);for(const[ot,ze]of pcpEggs)')
      .replace('function Ot(){n.S.adv||','let pcpGyms;function Ot(){n.S.adv||')
      .replace('for(let k=0;k<(l.unlocked||0);k++)for(const Ye of r.CHAPTERS[k]?.steps||[])Ye.kind==="gym"&&Ye.badge&&!l.badges.includes(Ye.badge)&&l.badges.push(Ye.badge);',
        'const pcpSeq=pcpGyms??=r.CHAPTERS.flatMap((ch,i)=>(ch.steps||[]).filter(s=>s.kind==="gym"&&s.badge).map(s=>[i,s.badge]));if(pcpSeq.limit!==l.unlocked||!pcpSeq.list||l.badges.length!==pcpSeq.list.length||pcpSeq.list.some((v,i)=>l.badges[i]!==v)){for(const [i,v]of pcpSeq)if(i<(l.unlocked||0)&&!l.badges.includes(v))l.badges.push(v);pcpSeq.limit=l.unlocked;pcpSeq.list=l.badges.slice()}')
      .replace('se=h=>t.POKEDEX.filter(Ee=>Ee.id>=h.dex[0]&&Ee.id<=h.dex[1]).map(Ee=>Ee.id),St=h=>se(h).every',
        'pcpDex=new Map,se=h=>pcpDex.get(h)??pcpDex.set(h,t.POKEDEX.filter(p=>p.id>=h.dex[0]&&p.id<=h.dex[1]).map(p=>p.id)).get(h),St=h=>se(h).every')
      .replace('Math.floor(Sa(h).hp*Ta(ut(h))*','Math.floor(Math.floor((Math.floor(2*r[h.id].stats.hp*ut(h)/100)+ut(h)+10)*st(h,undefined))*Ta(ut(h))*')
      .replace('function It(h,Ee){if(a.SIGNATURE_POWER?.[h]!=null&&!Ee?.learn)',
        'var pcpPowers;function It(h,m){const cache=(pcpPowers??=[new Map,new Map])[m?.learn?1:0];let v=cache.get(h);if(v===undefined){v=pcpPower(h,m);cache.set(h,v)}return v}function pcpPower(h,Ee){if(a.SIGNATURE_POWER?.[h]!=null&&!Ee?.learn)')
      .replace('try{for(;!ko.next().done;)if(Uo<1/0&&qn.now()>=Uo)return!1;',
        'try{const pcpStart=ua.captures.length;let pcpLeft=128;for(;!ko.next().done;)if(Uo<1/0&&(ua.captures.length!==pcpStart||!--pcpLeft))return!1;');
  }
  function v0632Rules(src){
    const find='y.mons.find(ke=>ke.uid===h)||a.Raids?.allyMon(h)';
    const road='y.mons.some(ke=>ke.uid===h&&Cr(ke))';
    const head='const Xo=()=>y.adv?.tower?.kind==="candy"?a.CandyRun:a.Tower,go=()=>y.adv?.tower?';
    if(src.includes(head)&&src.includes(find)&&src.includes(road)){
      src=src.replace(head,'const pcpSlots=new Map;function pcpMon(uid){const m=y.mons,p=pcpSlots.get(uid);if(p!==undefined&&m[p]?.uid===uid)return m[p];const i=m.findIndex(x=>x.uid===uid);if(i>=0){pcpSlots.set(uid,i);return m[i]}}'+head)
        .replace(find,'pcpMon(h)||a.Raids?.allyMon(h)').replace(road,'((p)=>!!p&&Cr(p))(pcpMon(h))');
    }
    return src
      .replace('function ia(){const l=o.S.adv;for(const b of r.CHAPTERS)for(const Ke of b.steps||[])for(const[ua,Ue]of Object.entries(Ke.loot||{}))Ue?.eggs&&Ue.badge&&',
        'let pcpEggs;function ia(){const l=o.S.adv;pcpEggs??=r.CHAPTERS.flatMap(ch=>(ch.steps||[]).flatMap(n=>Object.entries(n.loot||{}))).filter(([,n])=>n?.eggs&&n.badge);for(const[ua,Ue]of pcpEggs)')
      .replace('function ja(){o.S.adv||','let pcpGyms;function ja(){o.S.adv||')
      .replace('for(let b=0;b<(l.unlocked||0);b++)for(const Ke of r.CHAPTERS[b]?.steps||[])Ke.kind==="gym"&&Ke.badge&&!l.badges.includes(Ke.badge)&&l.badges.push(Ke.badge);',
        'const pcpSeq=pcpGyms??=r.CHAPTERS.flatMap((ch,i)=>(ch.steps||[]).filter(s=>s.kind==="gym"&&s.badge).map(s=>[i,s.badge]));if(pcpSeq.limit!==l.unlocked||!pcpSeq.list||l.badges.length!==pcpSeq.list.length||pcpSeq.list.some((v,i)=>l.badges[i]!==v)){for(const [i,v]of pcpSeq)if(i<(l.unlocked||0)&&!l.badges.includes(v))l.badges.push(v);pcpSeq.limit=l.unlocked;pcpSeq.list=l.badges.slice()}')
      .replace('de=h=>a.POKEDEX.filter(ke=>ke.id>=h.dex[0]&&ke.id<=h.dex[1]).map(ke=>ke.id),te=h=>de(h).every',
        'pcpDex=new Map,de=h=>pcpDex.get(h)??pcpDex.set(h,a.POKEDEX.filter(p=>p.id>=h.dex[0]&&p.id<=h.dex[1]).map(p=>p.id)).get(h),te=h=>de(h).every')
      .replace('Math.floor(We(h).hp*ga(tt(h))*','Math.floor(Math.floor((Math.floor(2*r[h.id].stats.hp*tt(h)/100)+tt(h)+10)*pa(h,undefined))*ga(tt(h))*')
      .replace('function qs(h,ke){if(t.SIGNATURE_POWER?.[h]!=null&&!ke?.learn)',
        'var pcpPowers;function qs(h,m){const cache=(pcpPowers??=[new Map,new Map])[m?.learn?1:0];let v=cache.get(h);if(v===undefined){v=pcpPower(h,m);cache.set(h,v)}return v}function pcpPower(h,ke){if(t.SIGNATURE_POWER?.[h]!=null&&!ke?.learn)')
      .replace('try{for(;!Zn.next().done;)if(Uo<1/0&&jn.now()>=Uo)return!1;',
        'try{const pcpStart=st.captures.length;let pcpLeft=128;for(;!Zn.next().done;)if(Uo<1/0&&(st.captures.length!==pcpStart||!--pcpLeft))return!1;');
  }
  function decemberRules(src){
    const find='k.mons.find(Pe=>Pe.uid===g)||a.Raids?.allyMon(g)';
    const road='k.mons.some(Pe=>Pe.uid===g&&er(Pe))';
    const head='function _r(){return k.adv?.tower?';
    if(src.includes(head)&&src.includes(find)&&src.includes(road)){
      src=src.replace(head,'const pcpSlots=new Map;function pcpMon(uid){const m=k.mons,p=pcpSlots.get(uid);if(p!==undefined&&m[p]?.uid===uid)return m[p];const i=m.findIndex(x=>x.uid===uid);if(i>=0){pcpSlots.set(uid,i);return m[i]}}'+head)
        .replace(find,'pcpMon(g)||a.Raids?.allyMon(g)').replace(road,'((p)=>!!p&&er(p))(pcpMon(g))');
    }
    return src
      .replace('function oa(){const l=n.S.adv;for(const f of o.CHAPTERS)for(const Ke of f.steps||[])for(const[ca,Ge]of Object.entries(Ke.loot||{}))Ge?.eggs&&Ge.badge&&',
        'let pcpEggs;function oa(){const l=n.S.adv;pcpEggs??=o.CHAPTERS.flatMap(ch=>(ch.steps||[]).flatMap(n=>Object.entries(n.loot||{}))).filter(([,n])=>n?.eggs&&n.badge);for(const[ca,Ge]of pcpEggs)')
      .replace('function Da(){n.S.adv||','let pcpGyms;function Da(){n.S.adv||')
      .replace('for(let f=0;f<(l.unlocked||0);f++)for(const Ke of o.CHAPTERS[f]?.steps||[])Ke.kind==="gym"&&Ke.badge&&!l.badges.includes(Ke.badge)&&l.badges.push(Ke.badge);',
        'const pcpSeq=pcpGyms??=o.CHAPTERS.flatMap((ch,i)=>(ch.steps||[]).filter(s=>s.kind==="gym"&&s.badge).map(s=>[i,s.badge]));if(pcpSeq.limit!==l.unlocked||!pcpSeq.list||l.badges.length!==pcpSeq.list.length||pcpSeq.list.some((v,i)=>l.badges[i]!==v)){for(const [i,v]of pcpSeq)if(i<(l.unlocked||0)&&!l.badges.includes(v))l.badges.push(v);pcpSeq.limit=l.unlocked;pcpSeq.list=l.badges.slice()}')
      .replace('ke=g=>a.POKEDEX.filter(Pe=>Pe.id>=g.dex[0]&&Pe.id<=g.dex[1]).map(Pe=>Pe.id),oe=g=>ke(g).every',
        'pcpDex=new Map,ke=g=>pcpDex.get(g)??pcpDex.set(g,a.POKEDEX.filter(p=>p.id>=g.dex[0]&&p.id<=g.dex[1]).map(p=>p.id)).get(g),oe=g=>ke(g).every')
      .replace('Math.floor(Ze(g).hp*$a(Ie(g))*','Math.floor(Math.floor((Math.floor(2*o[g.id].stats.hp*Ie(g)/100)+Ie(g)+10)*rt(g,undefined))*$a(Ie(g))*')
      .replace('function $s(g,Pe){if(t.SIGNATURE_POWER?.[g]!=null&&!Pe?.learn)',
        'var pcpPowers;function $s(g,m){const cache=(pcpPowers??=[new Map,new Map])[m?.learn?1:0];let v=cache.get(g);if(v===undefined){v=pcpPower(g,m);cache.set(g,v)}return v}function pcpPower(g,Pe){if(t.SIGNATURE_POWER?.[g]!=null&&!Pe?.learn)')
      .replace('try{for(;!Hn.next().done;)if(Ls<1/0&&An.now()>=Ls)return!1;',
        'try{const pcpStart=ot.captures.length;let pcpLeft=128;for(;!Hn.next().done;)if(Ls<1/0&&(ot.captures.length!==pcpStart||!--pcpLeft))return!1;');
  }
  function offlineRules(src){
    // Batch generator resumes, but yield at every capture so progress is exact.
    src=src.replace(/(const (\w+)=\w+\(\),\w+=\{sum:(\w+),done:!1,failed:!1,get progress\(\).{1,500}?try\{)for\(;!\2\.next\(\)\.done;\)if\((\w+)<1\/0&&\w+\.now\(\)>=\4\)return!1;/,
      '$1const pcpStart=$3.captures.length;let pcpLeft=128;for(;!$2.next().done;)if($4<1/0&&($3.captures.length!==pcpStart||!--pcpLeft))return!1;');
    // Cache positions only. Recheck the UID after every possible party/box change.
    const lookup='const pcpSlots=new Map;function pcpMon(uid){const m=d.mons,p=pcpSlots.get(uid);if(p!==undefined&&m[p]?.uid===uid)return m[p];const i=m.findIndex(x=>x.uid===uid);if(i>=0){pcpSlots.set(uid,i);return m[i]}}';
    const team=/function \w+\(\)\{return d\.adv\?\.tower\?[^;]{0,450}d\.mons\.some\((\w+)=>\1\.uid===h&&(\w+)\(\1\)\)/;
    const find=/d\.mons\.find\((\w+)=>\1\.uid===h\)\|\|a\.Raids\?\.allyMon\(h\)/;
    if(team.test(src)&&find.test(src)){
      src=src.replace(team,(match,m,ok)=>lookup+match.slice(0,match.lastIndexOf('d.mons.some'))+'((p)=>!!p&&'+ok+'(p))(pcpMon(h))')
        .replace(find,'pcpMon(h)||a.Raids?.allyMon(h)');
    }
    // Pre-index the immutable quest and gym definitions. Keep unlock state,
    // quest counters, badges and dex ownership inside the live simulation.
    src=src.replace(/(function \w+\(\)\{const c=o\.S\.adv;)for\(const (\w+) of (\w+)\.CHAPTERS\)for\(const (\w+) of \2\.steps\|\|\[\]\)for\(const\[(\w+),(\w+)\]of Object\.entries\(\4\.loot\|\|\{\}\)\)\6\?\.eggs&&\6\.badge&&/,
      'let pcpEggs;$1pcpEggs??=$3.CHAPTERS.flatMap(ch=>(ch.steps||[]).flatMap(n=>Object.entries(n.loot||{}))).filter(([,n])=>n?.eggs&&n.badge);for(const[$5,$6]of pcpEggs)');
    src=src.replace(/for\(let (\w+)=0;\1<\(c\.unlocked\|\|0\);\1\+\+\)for\(const (\w+) of (\w+)\.CHAPTERS\[\1\]\?\.steps\|\|\[\]\)\2\.kind==="gym"&&\2\.badge&&!c\.badges\.includes\(\2\.badge\)&&c\.badges\.push\(\2\.badge\);/,
      'const pcpSeq=pcpGyms($3);if(pcpSeq.limit!==c.unlocked||!pcpSeq.list||c.badges.length!==pcpSeq.list.length||pcpSeq.list.some((v,i)=>c.badges[i]!==v)){for(const [i,v]of pcpSeq)if(i<(c.unlocked||0)&&!c.badges.includes(v))c.badges.push(v);pcpSeq.limit=c.unlocked;pcpSeq.list=c.badges.slice()}');
    src=src.replace(/(\w+)=h=>a\.POKEDEX\.filter\((\w+)=>\2\.id>=h\.dex\[0\]&&\2\.id<=h\.dex\[1\]\)\.map\(\2=>\2\.id\),(\w+)=h=>\1\(h\)\.every/,
      'pcpDex=new Map,$1=h=>pcpDex.get(h)??pcpDex.set(h,a.POKEDEX.filter(p=>p.id>=h.dex[0]&&p.id<=h.dex[1]).map(p=>p.id)).get(h),$3=h=>$1(h).every');
    // All these tables live for one game copy only. A new save starts clean.
    if(src.includes('const pcpSeq=')){
      src=src.replace(/(function \w+\(\)\{o\.S\.adv\|\|)/,
        'var pcpSchedule;function pcpGyms(story){return pcpSchedule??=story.CHAPTERS.flatMap((ch,i)=>(ch.steps||[]).filter(n=>n.kind==="gym"&&n.badge).map(n=>[i,n.badge]))}$1');
    }
    // Fast path for HP reads. Avoid calculating all five unrelated stats.
    const stats=/function (\w+)\(h,(\w+)\)\{const (\w+)=(\w+)\[h\.id\]\.stats,(\w+)=\2\?h\.level:(\w+)\(h\),(\w+)=([\w$]+)\(h,\2\),.{0,180}?return\{hp:Math\.floor\(\(Math\.floor\(2\*\3\.hp\*\5\/100\)\+\5\+10\)\*\7\),/.exec(src);
    if(stats){
      const [,fn,,,dex,,lvl,,mult]=stats;
      const hp='function pcpHP(h){const b='+dex+'[h.id].stats,n='+lvl+'(h),v='+mult+'(h,undefined);return Math.floor((Math.floor(2*b.hp*n/100)+n+10)*v)}';
      src=src.replace(stats[0],()=>hp+stats[0]).replace('Math.floor('+fn+'(h).hp*','Math.floor(pcpHP(h)*');
    }
    // Power tables differ for learned moves. Random damage and hit rolls
    // are separate functions, always called in their original order.
    src=src.replace(/function (\w+)\(h,(\w+)\)\{if\((\w+)\.SIGNATURE_POWER\?\.\[h\]!=null&&!\2\?\.learn\)/,
      'var pcpPowers;function $1(h,m){const cache=(pcpPowers??=[new Map,new Map])[m?.learn?1:0];let v=cache.get(h);if(v===undefined){v=pcpPower(h,m);cache.set(h,v)}return v}function pcpPower(h,$2){if($3.SIGNATURE_POWER?.[h]!=null&&!$2?.learn)');
    // Each roaming group has a fixed region list. regionUnlocked depends
    // only on the open regions in this build and the current chapter count.
    src=src.replace(/(function (\w+)\((\w+)\)\{const r=o\(\)\.S\.adv;if\(!r\)return\[\];const \w+=.{1,140}\.regionUnlocked\(\w+,r\)\?1:0\)\.join\(""\)\}.;if\(\w+\.has\(\w+\)\)return \w+\.get\(\w+\);)/,
      (head,_,name,arg)=>'const pcpRegions=new WeakMap;function '+name+'(g){const a=o().S.adv;if(!a)return[];const cached=pcpRegions.get(g);if(cached&&cached.n===a.unlocked)return cached.v;const v=pcpRoutes(g);pcpRegions.set(g,{n:a.unlocked,v});return v}'+head.replace('function '+name+'(', 'function pcpRoutes('));
    return src;
  }
  function v06354Rules(src){
    // Checkpoint handling (including onPrize) stays in the generator loop.
    // Yield on captures so event times and the fast-mode cutoff stay exact.
    const begin='try{for(;!I.next().done;){if(h>f&&(f=h,de.onPrize))';
    const end='if(pt<1/0&&Fn.now()>=pt)return!1}return n.S.stats.awayMs';
    if(src.includes(begin)&&src.includes(end)){
      // Stop at the first activity boundary, even if no capture was added.
      src=src.replace(begin,'let pcpBatch=128,pcpCount=ua.captures.length;const pcpActivity=()=>n.S.adv?.tower||n.S.adv?.event?.raid||n.S.adv?.zone,pcpStart=pcpActivity();'+begin)
        .replace(end,'if(pt<1/0&&(ua.captures.length!==pcpCount||pcpStart!==pcpActivity()||!--pcpBatch))return!1}return n.S.stats.awayMs');
    }
    // Only the isolated simulator uses this source. Avoid serializing full
    // snapshots to its disposable in-memory store after every checkpoint.
    src=src.replace('Ct=!Tt(l),Ct||(We=Date.now())','Ct=!1,We=Date.now()');
    // On this build curHp is min(hp, maxHp), with missing hp meaning full.
    // Only the sign matters when picking living tower members. Cache the
    // unique-species filter until a slot, its form or the run changes.
    src=src.replace('x=()=>{const St=J();return He(St?.mons||[]).filter(la=>d(la,St.floor))}',[
      'x=(()=>{let box,ids,slots,unique;return ()=>{const run=J(),mons=run?.mons||[];',
      'if(box!==mons||ids.length!==mons.length||mons.some((m,i)=>m!==slots[i]||m.id!==ids[i])){',
      'box=mons;slots=mons.slice();ids=mons.map(m=>m.id);unique=He(mons)}',
      'return unique.filter(m=>d(m,run.floor))}})()'
    ].join(''))
    .replace('Oa=x().filter(Fa=>i().curHp(Fa)>0),wa=Oa.filter','Oa=x().filter(Fa=>Fa.hp==null||Fa.hp>0),wa=Oa.filter')
    .replace('X=()=>x().filter(St=>i().curHp(St)>0).length','X=()=>x().filter(St=>St.hp==null||St.hp>0).length');
    const family='function Ga(o,z){const Pe=It(z||o.reg,o.shiny);';
    if(!src.includes(family)||!src.includes('Sn=()=>[...l.mons,...fn().mons.map(o=>o.mon),...me()]')||!src.includes('q=Ua,K=o=>'))return src;
    const scan=`
      let pcpIndex;
      function pcpBox(){
        const box=l.mons;
        if(!pcpIndex||pcpIndex.box!==box||pcpIndex.len!==box.length){
          const groups=new Map,ids=new Set;
          for(const p of box){
            const root=Ua(p.id);
            if(!groups.has(root))groups.set(root,[]);
            groups.get(root).push(p);
            ids.add(p.uid);
          }
          pcpIndex={box,len:box.length,groups,ids};
        }
        return pcpIndex;
      }
      function pcpMembers(){
        const ids=pcpBox().ids, extra=new Set([...fn().mons.map(p=>p.mon.uid),...me().map(p=>p.uid)]);
        return {has:id=>ids.has(id)||extra.has(id)};
      }
      function pcpFamily(mon,region,trade,id=Ua(mon.id)){
        const side=sr(region),out=[];
        function visit(p){
          if(Ua(p.id)===id&&sr(p.reg)===side&&(!trade||!p.shiny==!mon.shiny))out.push(p);
        }
        for(const p of pcpBox().groups.get(id)||[])visit(p);
        for(const p of fn().mons)visit(p.mon);
        for(const p of me())visit(p);
        if(trade)for(const p of qn())visit(p);
        return out;
      }`;
    return src.replace(family,scan+'function Ga(o,z){const Pe=pcpFamily(o,z||o.reg||Nr(),true);')
      .replace('It(o.reg,o.shiny).filter(Xo=>q(Xo.id)===ds)','pcpFamily(o,o.reg||Nr(),true,ds)')
      .replace('It(o.reg,o.shiny).filter(Pe=>Pe.uid!==o.uid)','pcpFamily(o,o.reg||Nr(),true).filter(Pe=>Pe.uid!==o.uid)')
      .replace('ns=o=>Yr(Nr()).some(z=>z.id===o)','ns=o=>pcpFamily({id:o},Nr(),false).some(z=>z.id===o)')
      .replace('qs(Hs,a.DUPLICATE_CANDIES,Yr(Hs.reg),!1)','qs(Hs,a.DUPLICATE_CANDIES,pcpFamily(Hs,Hs.reg,false),!1)')
      .replace('dt=()=>t.STORY.levelCap(l.adv)',`dt=(()=>{
        let last,unlocked,badges=[],cap;
        return ()=>{
          const adv=l.adv,now=adv?.badges||[];
          if(cap==null||last!==adv||unlocked!==adv?.unlocked||badges.length!==now.length||badges.some((v,i)=>now[i]!==v)){
            cap=t.STORY.levelCap(adv);
            last=adv;unlocked=adv?.unlocked;badges=now.slice();
          }
          return cap;
        };
      })()`)
      .replace('Ws=new Set(Sn().map(z=>z.uid))','Ws=pcpMembers()')
      .replace('Pe.id=z,Pe.hp!=null','pcpIndex=null,Pe.id=z,Pe.hp!=null')
      .replace('Pe.id=Qt,Pe.hp!=null','pcpIndex=null,Pe.id=Qt,Pe.hp!=null')
      .replace('ot.id=479,ot.hp=null','pcpIndex=null,ot.id=479,ot.hp=null')
      .replace('o.id=z,Kt(z,o.shiny','pcpIndex=null,o.id=z,Kt(z,o.shiny')
      .replace('Hs.id=pr.to,l.stats.evolutions++','pcpIndex=null,Hs.id=pr.to,l.stats.evolutions++')
      .replace('It(z||o.reg||Nr(),o.shiny).some(Pe=>Pe.id===o.id)','pcpFamily(o,z||o.reg||Nr(),true).some(Pe=>Pe.id===o.id)')
      .replace('qs(o,Pe,Yr(o.reg),ot,Ia,ts)','qs(o,Pe,pcpFamily(o,o.reg,false),ot,Ia,ts)');
  }
  function v0635Rules(src){
    // Checkpoint handling (including onPrize) stays in the generator loop.
    // Yield on captures so event times and the fast-mode cutoff stay exact.
    const begin='try{for(;!L.next().done;){if(g>u&&(u=g,ce.onPrize))';
    const end='if(st<1/0&&Ln.now()>=st)return!1}return r.S.stats.awayMs';
    if(src.includes(begin)&&src.includes(end)){
      src=src.replace(begin,'let pcpBatch=128,pcpCount=oa.captures.length;'+begin)
        .replace(end,'if(st<1/0&&(oa.captures.length!==pcpCount||!--pcpBatch))return!1}return r.S.stats.awayMs');
    }
    // A duplicate and its candy recipients can only be from one family.
    // Only index the main box. The private offline engine appends to the
    // array or replaces it. Read loans, trades and daycare members live.
    const family='function Za(h,me){const pt=Fe(me||h.reg,h.shiny);';
    if(!src.includes(family)||!src.includes('Ys=()=>[...l.mons,...xs().mons.map(h=>h.mon),...le()]')||!src.includes('O=Qa,Z=h=>'))return src;
    const scan=`
      let pcpIndex;
      function pcpBox(){
        const box=l.mons;
        if(!pcpIndex||pcpIndex.box!==box||pcpIndex.len!==box.length){
          const groups=new Map,ids=new Set;
          for(const p of box){
            const root=Qa(p.id);
            if(!groups.has(root))groups.set(root,[]);
            groups.get(root).push(p);
            ids.add(p.uid);
          }
          pcpIndex={box,len:box.length,groups,ids};
        }
        return pcpIndex;
      }
      function pcpMembers(){
        const ids=pcpBox().ids, extra=new Set([...xs().mons.map(p=>p.mon.uid),...le().map(p=>p.uid)]);
        return {has:id=>ids.has(id)||extra.has(id)};
      }
      function pcpFamily(mon,region,trade,id=Qa(mon.id)){
        const side=Ir(region),out=[];
        function visit(p){
          if(Qa(p.id)===id&&Ir(p.reg)===side&&(!trade||!p.shiny==!mon.shiny))out.push(p);
        }
        for(const p of pcpBox().groups.get(id)||[])visit(p);
        for(const p of xs().mons)visit(p.mon);
        for(const p of le())visit(p);
        if(trade)for(const p of en())visit(p);
        return out;
      }`;
    return src.replace(family,scan+'function Za(h,me){const pt=pcpFamily(h,me||h.reg||Mr(),true);')
      .replace('Fe(h.reg,h.shiny).filter(fr=>O(fr.id)===Fs)','pcpFamily(h,h.reg||Mr(),true,Fs)')
      .replace('Fe(h.reg,h.shiny).filter(pt=>pt.uid!==h.uid)','pcpFamily(h,h.reg||Mr(),true).filter(pt=>pt.uid!==h.uid)')
      .replace('Ya=h=>ri(Mr()).some(me=>me.id===h)','Ya=h=>pcpFamily({id:h},Mr(),false).some(me=>me.id===h)')
      .replace('yn(xn,a.DUPLICATE_CANDIES,ri(xn.reg),!1)','yn(xn,a.DUPLICATE_CANDIES,pcpFamily(xn,xn.reg,false),!1)')
      .replace('fe=()=>t.STORY.levelCap(l.adv)',`fe=(()=>{
        let last,unlocked,badges=[],cap;
        return ()=>{
          const adv=l.adv,now=adv?.badges||[];
          if(cap==null||last!==adv||unlocked!==adv?.unlocked||badges.length!==now.length||badges.some((v,i)=>now[i]!==v)){
            cap=t.STORY.levelCap(adv);
            last=adv;unlocked=adv?.unlocked;badges=now.slice();
          }
          return cap;
        };
      })()`)
      .replace('Ks=new Set(Ys().map(me=>me.uid))','Ks=pcpMembers()')
      .replace('pt.id=me,pt.hp!=null','pcpIndex=null,pt.id=me,pt.hp!=null')
      .replace('pt.id=ya,pt.hp!=null','pcpIndex=null,pt.id=ya,pt.hp!=null')
      .replace('jt.id=479,jt.hp=null','pcpIndex=null,jt.id=479,jt.hp=null')
      .replace('h.id=me,ta(me,h.shiny','pcpIndex=null,h.id=me,ta(me,h.shiny')
      .replace('xn.id=Cr.to,l.stats.evolutions++','pcpIndex=null,xn.id=Cr.to,l.stats.evolutions++')
      .replace('Fe(me||h.reg||Mr(),h.shiny.some(pt=>pt.id===h.id)','pcpFamily(h,me||h.reg||Mr(),true).some(pt=>pt.id===h.id)')
      .replace('yn(h,pt,ri(h.reg),jt,os,$s)','yn(h,pt,pcpFamily(h,h.reg,false),jt,os,$s)');
  }
  function cacheCaps(story){
    if(!story||Object.isFrozen(story))return;
    // A level cap depends on unlocked chapters and which champion badges have been obtained.
    const base=story.levelCap,regional=story.regionCap,cache=new Map();
    let last,unlocked,badges=[];
    function lookup(adv,region,fn){
      const now=adv?.badges||[];
      if(last!==adv||unlocked!==adv?.unlocked||now.length!==badges.length||badges.some((v,i)=>now[i]!==v)){
        cache.clear();last=adv;unlocked=adv?.unlocked;badges=now.slice();
      }
      if(!cache.has(region))cache.set(region,fn.call(story,adv,region));
      return cache.get(region);
    }
    if(base&&Object.getOwnPropertyDescriptor(story,'levelCap')?.writable)story.levelCap=adv=>lookup(adv,base,base);
    if(regional&&Object.getOwnPropertyDescriptor(story,'regionCap')?.writable)story.regionCap=(adv,region)=>lookup(adv,region,regional);
  }
  // A background tab may throttle timers to one per second. Queue work as messages instead.
  const yieldTask=()=>new Promise(resolve=>{
    if(typeof MessageChannel==='undefined')return setTimeout(resolve,0);
    const ch=new MessageChannel();
    ch.port1.onmessage=()=>{ch.port1.close();ch.port2.close();resolve()};
    ch.port2.postMessage(0);
  });
  // One successful catch requires all four independent shakes to pass.
  // The preview reads the counter before the offline copy starts its run.
  function bossForecast(ns,save,dedicated=false){
    const {Game:G,CONFIG:C,Adventure:A,LegendZones:L,MegaRaid:M,Raids:R}=ns;
    if(save.adv?.tower&&!dedicated)return null;
    if(!/bosscatch/.test(String(A.tryCapture)) || typeof G.fixedRoll!=='function')
      return {error:'当前客户端没有可核对的首领捕获序列。'};
    const start=Number(save.bossN??0);
    if(!Number.isSafeInteger(start)||start<0||start>Number.MAX_SAFE_INTEGER-20000)
      return {error:'无法读取首领投球计数，已暂停节点预测。'};
    const zone=save.adv?.zone,event=save.adv?.event,raid=event?.raid?event:null;
    const id=zone?.foe??zone?.id, spec=zone&&L?.get?.(zone.id);
    const gold=C.BUFF_BERRIES['golden-razz-berry'].mult;
    const daily=C.RAID.CATCH, rare=C.ELITE.CHROMA.CATCH, wb=C.WORLDBOSS.CATCH;
    const normal=C.LEGENDARY_CAPTURE_RATE/255;
    const extra=(tries,p)=>p?Math.max(0,tries-p.FROM+1)*p.STEP:0;
    const choices=[];
    function add(label,rate,fruit){
      if(Number.isFinite(rate)&&rate>0)choices.push({label,rate,fruit:fruit?rate*gold:rate});
    }
    add('阿尔宙斯',wb,false);
    add('异色神兽',rare,false);
    add('超级团体战（普／异）',rare,false);
    add('每日异色',daily,true);
    add('普通神兽',normal,true);
    // Roaming.free also excludes locked regions. Only the caught list proves
    // completion. Drop this category before filling the 32 useful rows.
    const groups=C.ROAMING?.GROUPS;
    const roamIds=Array.isArray(groups)&&groups.every(g=>Array.isArray(g?.ids)&&g.ids.length)
      ?groups.flatMap(g=>g.ids):[];
    const caught=new Set(Array.isArray(save.roam?.caught)?save.roam.caught.map(String):[]);
    const roamComplete=roamIds.length>0&&roamIds.every(id=>caught.has(String(id)));
    if(!roamComplete)add('游走神兽',C.ROAMING?.CATCH,true);
    let target=null;
    if(!roamComplete&&save.adv?.battle?.roam){
      const master=G.itemCount('master-ball')>0;
      target={label:'游走神兽',rate:master?1:C.ROAMING.CATCH,fruit:!master,master};
    }else if(raid){
      const pity=R.pity(raid.reg,raid.date);
      target={label:'每日异色',rate:daily,fruit:true,guaranteed:Math.max(1,C.RAID.PITY-pity)};
    }else if(zone&&!zone.riddle&&(!zone.elite||zone.chroma||zone.mcap)){
      if(spec?.wb)target={label:'阿尔宙斯',rate:wb};
      else if(zone.mcap||spec?.mega||M?.isBoss?.(id)){
        const shiny=!!zone.chroma;
        const tries=+(save.elite?.[zone.id]?.[shiny?'cx':'mc']?.tries||0);
        target={label:shiny?'超级异色':'超级普通',rate:M.odds(zone.id,shiny),base:rare,tries,pity:C.MEGA_RAID.PITY};
      }else if(zone.chroma)target={label:'异色神兽',rate:rare};
      else if(spec&&(G.DEX[id]?.legendary||G.DEX[id]?.mythical)){
        const tries=+(save.legTries?.[id]||0),base=save.adv.battle?.zone&&save.adv.battle.rate!=null?save.adv.battle.rate/255:normal;
        target={label:'普通神兽',rate:Math.min(C.CAPTURE_MAX,base+extra(tries,C.LEGEND_PITY)),fruit:true,tries,base,pity:C.LEGEND_PITY};
      }
    }
    if(target)target.name=G.DEX[save.adv?.battle?.roam?save.adv.battle.enemies?.[0]?.id:(raid?.id||id)]?.name||target.label;
    const rows=[],hits={};
    for(let step=1;step<=20000;step++){
      const k=start+step;
      let max=0;
      for(let j=0;j<4;j++)max=Math.max(max,G.fixedRoll('bosscatch',k,j));
      const ok=p=>max<Math.pow(p,.25);
      const free=[],berry=[];
      for(const v of choices){
        if(ok(v.rate))free.push(v.label);
        else if(ok(v.fruit))berry.push(v.label);
      }
      const current=target&&(target.guaranteed===1||ok(target.rate)?1:target.fruit&&ok(target.rate*gold)?2:0);
      if(target){
        // Only repeated throws against this boss can advance this pity.
        let prob=target.pity?Math.min(target.fruit?C.CAPTURE_MAX:1,target.base+extra(target.tries+step-1,target.pity)):target.rate;
        if(step===1)prob=target.rate;
        if(!hits.free&&(step>=target.guaranteed||ok(prob)))hits.free=step;
        if(!hits.gold&&(step>=target.guaranteed||ok(prob*(target.fruit?gold:1))))hits.gold=step;
        if(!hits.swap&&current)hits.swap={step,berry:current===2};
      }
      if((free.length||berry.length||current)&&(rows.length<32||!rows.some(r=>r.free.includes('阿尔宙斯'))&&free.includes('阿尔宙斯')||!rows.some(r=>r.current)&&current))
        rows.push({step,k,free,berry,current,min:Math.pow(max,4)});
      if(rows.length>=32&&rows.some(x=>x.free.includes('阿尔宙斯'))&&(!target||hits.free&&hits.swap))break;

    }
    const active=save.buffs?.capture;
    const roamers=roamIds.filter(k=>!caught.has(String(k))&&ns.Roaming?.free(k)).map(k=>G.DEX[k]?.name).filter(Boolean);
    return {start,rows,choices,target,hits,gold,roamers,roamComplete,master:roamComplete?0:G.itemCount('master-ball'),active:active?.key==='golden-razz-berry'&&active.until>save.lastTick?active.until:0};
  }
  async function simulate(api,rules,raw,fast,progress=()=>{},cancel=()=>false){
    const s=JSON.parse(raw),tick=Number(s.lastTick);
    if(!s.adv||!s.trainer||!Number.isSafeInteger(tick)||tick<=0)throw Error('存档缺少训练家或有效的最后保存时间。');
    // The verifier gives us the exact source bytes named by boot.js. Identify
    // the hot new engine by its functions instead of requiring one hard-coded
    // hash, so a rebuild with identical code but a changed digest still uses
    // the private fast path. Unknown code stays on the untouched engine.
    const v06332=rules.src.includes('const Ro=()=>c.adv?.tower?.kind==="candy"?t.CandyRun:t.Tower,Do=()=>c.adv?.tower?')
      &&rules.src.includes('c.mons.find(Ee=>Ee.uid===h)||t.Raids?.allyMon(h)')
      &&rules.src.includes('c.mons.some(Ee=>Ee.uid===h&&Gn(Ee))');
    const v0632=!v06332&&rules.src.includes('const Xo=()=>y.adv?.tower?.kind==="candy"?a.CandyRun:a.Tower,go=()=>y.adv?.tower?')
      &&rules.src.includes('y.mons.find(ke=>ke.uid===h)||a.Raids?.allyMon(h)')
      &&rules.src.includes('y.mons.some(ke=>ke.uid===h&&Cr(ke))');
    const december=!v06332&&!v0632&&rules.src.includes('function _r(){return k.adv?.tower?')
      &&rules.src.includes('k.mons.find(Pe=>Pe.uid===g)||a.Raids?.allyMon(g)')
      &&rules.src.includes('k.mons.some(Pe=>Pe.uid===g&&er(Pe))');
    const optimized=v06332||v0632||december||['34dfb8a4eb','8dc73ae946'].includes(rules.build);
    const src=rules.build==='a1d85fb417'?v06354Rules(rules.src):rules.build==='443c0fff1a'?v0635Rules(rules.src):v06332?v06332Rules(rules.src):v0632?v0632Rules(rules.src):december?decemberRules(rules.src):optimized?offlineRules(rules.src):rules.src;
    // Load at the return instant, like a fresh game page. Jumping a running
    // clock forward is corrected by Clock.now() and collapses the away window.
    const horizon=8*3600000;
    let {ns,env}=api.boot(src,rules.lang,tick+horizon);
    const duration=Math.min(horizon,Number(ns.CONFIG.OFFLINE_MAX_MS??horizon));
    if(!(duration>0))throw Error('当前规则未开放离线结算。');
    if(duration<horizon)({ns,env}=api.boot(src,rules.lang,tick+duration));
    const G=ns.Game;
    env.store.set(ns.CONFIG.SAVE_KEY,raw);G.load();
    if(!G.S?.trainer||String(G.S.trainer.id)!==String(s.trainer.id))throw Error('存档副本加载失败。');
    // Inspect the saved activity before ensure() can retire an expired run.
    const zone=s.adv.zone,raid=s.adv.event?.raid?s.adv.event:null;
    const challenge=s.adv.tower,kind=challenge?.kind==='candy'?'candy':'tower';
    const run=(kind==='candy'?s.candy:s.tower)?.run;
    const mega=!!zone&&(zone.mcap||ns.MegaRaid?.isBoss?.(zone.foe??zone.id)||ns.LegendZones?.get?.(zone.id)?.mega);

    const shiny=!!raid||!!zone?.chroma;
    const targetId=Number(raid?.id||zone?.foe||zone?.id);
    let activity=challenge?{kind,from:run?.floor||1,title:kind==='candy'?'糖果工厂':'对战塔'}:
      raid||zone?{kind:raid?'raid':mega?'mega':'legend',id:targetId,shiny,
        title:raid?'每日异色团体战':(mega?'周二超级团体战':zone.mch?'超级章节':'传说精英')+(shiny?' · 异色捕捉':' · 普通捕捉'),
        blocked:!!zone?.riddle||!!(zone?.elite&&!zone.chroma&&!zone.mcap),fromThrows:s.stats?.throws||0}:null;
    if(!challenge&&!G.teamMons().length)throw Error('当前队伍为空，游戏不会结算离线冒险。');
    if(Number(G.S.lastTick)!==tick||Math.abs(G.time()-tick-duration)>1)throw Error('未能核对离线时长，请刷新游戏后重新试算。');
    if(optimized)cacheCaps(ns.STORY);
    const name=id=>G.DEX[id]?.name||'#'+id;
    const zones=[];
    const L=ns.LegendZones;
    for(const z of L?.ZONES||[]){
      let can=false,tier=+G.S.elite?.[z.id]?.t||0;
      try{
        tier=L.eliteBest?.(z.id)??tier;
        can=L.eliteNext?!!(L.eliteNext(z.id)&&L.eliteOpen(z)):!!L.eliteCan(z);
      }catch{}
      if(can||tier)zones.push({id:z.id,name:name(z.id),region:z.region,tier,can});
    }
    zones.sort((a,b)=>Number(b.can)-Number(a.can)||b.tier-a.tier);
    // Some encounters (e.g. hordes) use Math.random outside the save's
    // awayDice stream. Preserve those draws and flag the first affected step.
    let randomAt=null,adv;
    env.setRandom(()=>{
      if(randomAt===null)randomAt=Math.round(duration*(adv?.progress||0));
      return Math.random();
    });
    adv=ns.Adventure.offline(duration);
    const sum=adv.sum,events=[];
    // Match the game's prize checkpoints in memory without saving anything.
    if(typeof adv.mark==='function')adv.onPrize=()=>adv.mark();
    let k=0,last=performance.now(),early=false,n=0;
    do{
      if(cancel())return null;
      adv.run(0);
      const list=sum.captures||[];
      if(activity&&!activity.done){
        const time=Math.round(duration*adv.progress);
        if(challenge){
          const report=sum.tower;
          if(report){
            activity.floor=report.floor||activity.from;
            activity.floors=report.floors||0;
            activity.ended=!!report.ended;
            activity.week=!!report.week;
            activity.got=report.got||{};
          }
          if(report?.ended||!G.S.adv?.tower||adv.done){activity.done=true;activity.at=time}
        }else{
          const report=raid?sum.raid:sum.legend;
          const captured=list.slice(k).find(c=>Number(c.id)===targetId&&(!shiny||c.shiny));
          const here=raid?G.S.adv?.event?.raid:G.S.adv?.zone;
          activity.balls=Number.isSafeInteger(G.S.bossN)?Math.max(0,G.S.bossN-(s.bossN||0)):Math.max(0,(G.S.stats?.throws||0)-activity.fromThrows);
          if(report?.caught||captured||activity.blocked||report?.over||!here||adv.done){
            activity.caught=!!(report?.caught||captured)&&!activity.blocked;
            activity.shiny=!!(captured?.shiny??report?.shiny??activity.shiny);
            activity.name=name(targetId);
            activity.expired=!!(report?.week||report?.shut||report?.over);
            activity.at=time;activity.done=true;
          }
        }
        if(fast&&activity.done)early=true;
      }
      while(k<list.length){
        const c=list[k++],id=Number(c.id),where=String(c.where||'');
        const raid=/raid|团体战|团本|boss/i.test(where)||sum.raid?.id===id&&sum.raid?.caught;
        const legendary=!!G.isLegend(id)||/l[eé]gend|传说|神兽/i.test(where);
        if(legendary||raid||c.shiny||id>=70000){
          const tag=raid?'团本':legendary?'传说':id>=70000?'特殊形态':'';
          events.push({id,name:name(id),at:Math.round(duration*adv.progress),legendary,raid:!!raid,tag,shiny:!!c.shiny,level:c.level,ch:c.ch});
          if(fast&&!activity&&(legendary||raid))early=true;
        }
      }
      if(++n>205000||adv.failed)throw Error('模拟未正常结束，未将部分结果作为整段预测。');
      if(performance.now()-last>45){
        progress(adv.progress);
        // The dedicated worker is stopped by destroying its frame. It can
        // report progress directly even when the popup is in the background.
        if(typeof WorkerGlobalScope==='undefined')await yieldTask();
        last=performance.now();
      }
    }while(!adv.done&&!early);
    if(cancel())return null;
    return {ok:true,tick,duration,elapsed:Math.round(adv.progress*duration),early:early&&!adv.done,events,randomAt,activity,
      zones:zones.slice(0,3),steps:sum.steps||0,battles:sum.battles||0,captures:k,
      fled:sum.shinyFled||0,full:sum.shinyFull||0,money:adv.done?sum.money:null};
  }
  root.PCPOffline={simulate,bossForecast};
})(globalThis);

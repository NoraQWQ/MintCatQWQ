// Pure schedule model. Inputs contain roster indexes, not save objects or trainer IDs.
// Every dispatch consumes its reserved members for the rest of this game day.
function createMineSolver(){
  'use strict';
  const zeros=()=>Array(16).fill(0n);
  const cmp=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]>b[i]?1:-1;return 0};
  const add=(a,b)=>a.map((v,i)=>v+b[i]);
  // Compress only members occurring in candidate actions. Masks may be
  // shared, so a union never mutates either input (including bit 31).
  const overlaps=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]&b[i])return true;return false};
  function union(a,b){const x=new Int32Array(a);for(let i=0;i<x.length;i++)x[i]|=b[i];return x}
  function intersection(a,b){const x=new Int32Array(a);for(let i=0;i<x.length;i++)x[i]&=b[i];return x}
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  function evaluate(a){
    const [common,uncommon,rare,legend,top,...sweets]=a.loot;
    const candy=sweets.reduce((x,y)=>x+y,0);
    const geo=top+legend+rare+uncommon+common;
    return [top,legend,rare,uncommon,common,candy+a.other,candy,+!!geo,+!!(geo+candy+a.other),1,
      top,legend,0,-a.ms,-a.power,a.loot[9]].map(BigInt);
  }
  // With >= 2 themes per bay a fresh draw can always avoid both the field
  // and queue. Distinct occupied slots then exclude mutually exclusive
  // outcomes for each theme. Named duplicates share a single slot object.
  function tunnelOdds(all, fields, queued, unit) {
    const fixed = all.map((t,i) => ({w: all.map((_,j) => i === j ? unit : 0n), order:0}));
    const named = t => fixed[all.indexOf(t)] || null;
    const f = fields.map(named), q = queued.map(named);
    function draw(field, queue) {
      const blocked = [...new Set([...field,...queue].filter(Boolean))];
      const count = BigInt(all.length - blocked.length);
      const w = all.map((_,i) => {
        let free = unit;
        for (const x of blocked) free -= x.w[i];
        return free / count;
      });
      return {w,blocked,count,order:1+Math.max(0,...blocked.map(x=>x.order))};
    }
    // Only the selected schedule needs conditional next-theme lists.
    // For two variables, condition on the earlier one and apply the same
    // exclusion sum to the later draw. Keep exact integer probabilities.
    function follow(a,b) {
      const cache = new Map();
      function pair(x,i,y,j) {
        if (x===y) return i===j ? x.w[i] : 0n;
        if (!x.w[i] || !y.w[j]) return 0n;
        if (!x.order) return y.w[j];
        if (!y.order) return x.w[i];
        if (x.order>y.order) return pair(y,j,x,i);
        let row=cache.get(y);
        if (!row) cache.set(y,row=new Map());
        let cells=row.get(x);
        if (!cells) row.set(x,cells=[]);
        const key=i*all.length+j;
        if (cells[key]===undefined) {
          let p=x.w[i];
          for (const z of y.blocked) p-=pair(x,i,z,j);
          cells[key]=p/y.count;
        }
        return cells[key];
      }
      const out=new Map();
      return {get(t){
        if(!out.has(t))out.set(t,new Set(all.filter((_,j)=>pair(a,all.indexOf(t),b,j)>0n)));
        return out.get(t);
      }};
    }
    function state(f,q) {
      return {f,q,unit,
        send(b){
          const next=q.slice();
          next[b]=draw(f,q);
          return state(f,next);
        },
        collect(b,busy){
          const field=f.slice(),queue=q.slice();
          field[b]=q[b];queue[b]=null;
          const other=field.findIndex((x,i)=>i!==b&&x===field[b]);
          if(other>=0){
            const redo=busy.has(other)?b:Math.max(b,other);
            field[redo]=null;
            field[redo]=draw(field,queue);
          }
          return state(field,queue);
        },
        draws:b=>follow(f[b],q[b]),
        key:()=>[...f,...q].map(x=>x?x.w.join('.'):'-').join('/')
      };
    }
    for(let i=0;i<f.length;i++)if(!f[i])f[i]=draw(f,q);
    return state(f,q);
  }
  function prepare(input){
    if(input.schema!==1||!valid(input.themes)||input.themes>12||input.themes<=input.bays.length||
      !input.bays.length||input.bays.length>5||input.trips.length>10||
      !valid(input.reset)||!(input.limit==null||valid(input.limit)))throw Error('invalid model');
    const all=Array.from({length:input.themes},(_,i)=>i);
    const bays=input.bays.map((b,i)=>{
      if(!valid(b.ready)||!all.includes(b.field)||b.busy&&!all.includes(b.next))throw Error('unobserved bay');
      return {i,busy:!!b.busy,ready:b.ready,order:-1};
    });
    if(new Set(input.bays.map(b=>b.field)).size!==bays.length)throw Error('unresolved collision');
    const index=new Map(),intern=new Map();
    for(const a of input.actions)for(const member of a.roster)if(!index.has(member))index.set(member,index.size);
    const blank=()=>new Int32Array(Math.ceil(index.size/32));
    const maskOf=list=>{
      const m=blank();for(const member of list){const i=index.get(member);m[i>>5]|=1<<(i&31)}
      const k=m.join(',');if(!intern.has(k))intern.set(k,m);return intern.get(k);
    };
    const actions=input.actions.map((a,id)=>{
      if(!valid(a.trip)||a.trip>=input.trips.length||!all.includes(a.t)||a.roster.length!==3||
        new Set(a.roster).size!==3||!a.roster.every(x=>valid(x)&&x<input.size)||!valid(a.start)||!a.start||
        !valid(a.ms)||!a.ms||!valid(a.depth)||a.depth<a.start||!valid(a.power)||!valid(a.other)||
        a.loot.length!==10||!a.loot.every(valid))throw Error('invalid action');
      return {...a,id,score:evaluate(a),mask:maskOf(a.roster)};
    });
    const trips=input.trips.map((groups,i)=>{
      const byTheme=all.map(()=>[]),ceiling=zeros();
      const rows=groups.map(indices=>{
        const row=all.map(()=>null);
        for(const index of indices){
          const a=actions[index];
          if(!a||a.trip!==i||row[a.t])throw Error('invalid group');
          row[a.t]=a;byTheme[a.t].push(a);
          a.score.forEach((v,k)=>{if(v>ceiling[k])ceiling[k]=v});
        }
        return row;
      });
      byTheme.forEach(list=>list.sort((a,b)=>cmp(b.score,a.score)));
      return {byTheme,rows,ceiling};
    });
    // A common denominator supports all uniform draws without floating point pruning.
    // Before any dispatch there can be at most one queue draw per earlier send
    // plus one conflict redraw for each collected bay.
    let unit=1n;
    for(let i=2;i<=all.length;i++)unit*=BigInt(i);
    const one=unit**BigInt(2*trips.length+bays.length+1);
    const f=input.bays.map(x=>x.field),q=input.bays.map(x=>x.busy?x.next:-1);
    const worlds=all.length>=2*f.length?tunnelOdds(all,f,q,one):[{p:one,f,q}];
    const initial={bays,worlds,used:blank(),at:0,finish:0,score:zeros(),steps:[]};
    return {all,trips,actions,one,initial,limit:input.limit??Infinity,reset:input.reset};
  }
  function merge(worlds){
    const m=new Map();
    for(const w of worlds){
      const k=w.f.join(',')+'|'+w.q.join(',');
      if(m.has(k))m.get(k).p+=w.p;else m.set(k,{...w});
    }
    return [...m.values()];
  }
  function roll(all,w,b,send){
    const free=all.filter(t=>!w.f.some((f,i)=>f===t&&(send||i!==b)));
    const preferred=free.filter(t=>!w.q.includes(t)),choices=preferred.length?preferred:free;
    if(!choices.length||w.p%BigInt(choices.length))throw Error('invalid probability');
    return choices.map(t=>{
      const k=send?'q':'f',v=w[k].slice();v[b]=t;
      return {...w,[k]:v,p:w.p/BigInt(choices.length)};
    });
  }
  function collect(all,worlds,b,busy){
    if(worlds.collect)return worlds.collect(b,busy);
    const out=[];
    for(const w of worlds){
      const f=w.f.slice(),q=w.q.slice();
      const theme=q[b];f[b]=theme;q[b]=-1;
      const other=f.findIndex((x,i)=>i!==b&&x===theme),next={p:w.p,f,q};
      if(other<0)out.push(next);
      else out.push(...roll(all,next,busy.has(other)?b:Math.max(b,other),false));
    }
    return merge(out);
  }
  function* slots(model,node,check){
    let worlds=node.worlds;
    const bays=node.bays.map(b=>({...b}));
    const busy=new Set(bays.filter(b=>b.busy).map(b=>b.i));
    const ends=bays.filter(b=>b.busy).sort((a,b)=>a.ready-b.ready||a.order-b.order||a.i-b.i);
    const times=new Set([node.at,...ends.map(b=>Math.max(node.at,b.ready))]);
    for(const at of times){
      if(at>=model.reset||at>=model.limit)break;
      while(ends.length&&ends[0].ready<=at){
        check();
        const b=ends.shift();b.busy=false;busy.delete(b.i);
        worlds=collect(model.all,worlds,b.i,busy);
      }
      for(const b of bays)if(!b.busy){
        const weights=worlds.f?worlds.f[b.i].w:model.all.map(()=>0n);
        if(!worlds.f)for(const w of worlds)weights[w.f[b.i]]+=w.p;
        const ts=model.all.filter(t=>weights[t]>0n);
        yield {b:b.i,at,ts,weights,worlds,bays:bays.map(x=>({...x}))};
      }
    }
  }
  function choice(model,node,slot,row,group){
    let mask=new Int32Array(node.used.length),ms=0,score=zeros(),minS=null,minL=null;
    const ids=[];
    for(const t of slot.ts){
      const a=row[t];
      if(!a||overlaps(a.mask,node.used)||slot.at+a.ms>model.limit)return null;
      mask=union(mask,a.mask);ms=Math.max(ms,a.ms);ids.push(a.id);
      if(minS==null||a.loot[4]<minS)minS=a.loot[4];
      if(minL==null||a.loot[3]<minL)minL=a.loot[3];
      for(let i=0;i<score.length;i++)score[i]+=a.score[i]*slot.weights[t];
    }
    score[10]=BigInt(minS)*model.one;score[11]=BigInt(minL)*model.one;
    const end=slot.at+ms,finish=Math.max(end,node.finish);
    score=add(node.score,score);score[12]=-BigInt(finish)*model.one;
    return {slot,group,ids,mask,end,finish,score};
  }
  function advance(model,node,c){
    const {slot:s,ids,group,end,finish,score}=c;
    const i=node.steps.length, bays=s.bays.slice();
    bays[s.b]={i:s.b,busy:true,ready:end,order:i};
    const step={at:s.at,end,bay:s.b,ids,group,weights:s.ts.map(t=>s.weights[t].toString())};
    return {bays,used:union(node.used,c.mask),at:s.at,finish,score,steps:node.steps.concat(step),pending:s};
  }
  function materialize(model,node){
    const s=node.pending;if(!s)return;
    node.worlds=s.worlds.send?s.worlds.send(s.b):merge(s.worlds.flatMap(w=>roll(model.all,w,s.b,true)));
    node.pending=null;
  }
  function optimize(input,opts={}){
    const it=search(input,opts);
    let next=it.next();
    while(!next.done)next=it.next();
    return next.value;
  }
  function* search(input,opts={}){
    const start=performance.now(),model=prepare(input),{trips,one}=model;
    // Expected geode counts use the same integer denominator as the solver.
    // Opening k+f geodes contributes the first k hits and fraction f of the next.
    const pref=input.preference;
    function project(score){
      if(!pref)return score;
      if(pref.weights){
        const [u,l,c]=pref.weights.map(BigInt);
        return [score[0]*u+score[1]*l+score[15]*c,...score];
      }
      if(pref.mu)return [score[0],score[1]*36000000n+score[13],...score];
      if(pref.balanced)return [score[0]+score[1]+score[2]+score[3]+score[4]+score[6],...score];
      let hit=0n,total=0n;
      for(let i=0;i<5;i++){
        if(pref.quality!==-1&&pref.quality!==i)continue;
        const n=score[4-i],row=pref.prefix?.[i];
        total+=n;
        if(!row){hit+=n;continue}
        const k=Number(n/one);
        hit+=BigInt(row[k])*one;
        if(row[k+1]>row[k])hit+=n%one;
      }
      return [hit,total,...score];
    }
    const compare=pref?(a,b)=>cmp(project(a),project(b)):cmp;
    const budget=opts.ms??(input.unlimited?Infinity:input.warm?.length?650:1800),clock=opts.now||(()=>performance.now());
    const endTime=clock()+budget,cap=opts.maxNodes??Infinity;
    const scaled=a=>a.map((v,i)=>{
      let x=v<0n?-v:v,y=one;
      while(y)[x,y]=[y,x%y];
      return Number(v/x)/Number(one/x)/(pref?.mu&&i===1?36000000:1);
    });
    const upper=trips.map(x=>x.ceiling.map(n=>n*one));
    const suffix=[zeros()];
    for(let i=upper.length-1;i>=0;i--)suffix.unshift(add(upper[i],suffix[0]));
    let best=model.initial,states=0,cuts=0,hits=0,ops=0,progressAt=clock(),interrupted=false;
    const stop={},seen=new Map();
    function accept(node){
      if(compare(node.score,best.score)>0)best=node;
    }
    // Relax bay and time conflicts, but retain roster exclusion. In every
    // realized route a member can be dispatched only once. Thus even with
    // perfect knowledge of future draws, yield cannot exceed this bound.
    // Mixed radix represents the lex order exactly, with no user weights.
    // Leave time for actual routes even when the box gives the upper-bound
    // calculation thousands of different rosters to combine.
    const packUntil=clock()+budget*0.35;
    let packStates=0;
    function packing(k,cap){
      const radix=suffix[0].slice(0,k).map(x=>x/one+1n);
      const encode=(a)=>a.reduce((v,x,j)=>v*radix[j]+x,0n);
      const fallback=suffix.map(row=>encode(row.slice(0,k).map(n=>n/one)));
      const sets=trips.map(()=>new Map()),future=trips.map(()=>model.initial.used),memo=trips.map(()=>new Map());
      for(const a of model.actions){
        if(a.ms>model.limit)continue;
        const worth=encode(a.score.slice(0,k)),row=sets[a.trip];
        if(!worth)continue;
        if(worth>(row.get(a.mask)||0n))row.set(a.mask,worth);
        future[a.trip]=union(future[a.trip],a.mask);
      }
      for(let i=trips.length-2;i>=0;i--)future[i]=union(future[i],future[i+1]);
      // Evaluate the best rewards first so a tight bound ends the loop early.
      const ordered=sets.map(m=>[...m].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1));
      let states=0;
      function packed(i,used){
        if(i===trips.length)return 0n;
        used=intersection(used,future[i]);const memoKey=used.join(",");
        const m=memo[i],prior=m.get(memoKey);
        if(prior!==undefined)return prior;
        // Budget exhaustion may make the bound looser, never optimistic
        // about the incumbent. Skipping trips is allowed in the relaxation.
        if(states>=cap||clock()>=packUntil)return fallback[i];
        states++;packStates++;
        let v=packed(i+1,used);
        for(const [mask,gain] of ordered[i]){
          if(v===fallback[i])break;
          if(gain+fallback[i+1]<=v)break;
          if(overlaps(mask,used))continue;
          const alt=gain+packed(i+1,union(used,mask));
          if(alt>v)v=alt;
        }
        m.set(memoKey,v);return v;
      }
      return (score,i,used,previous)=>{
        let value=packed(i,used);
        const result=add(score,suffix[i]);
        for(let j=k-1;j>=0;j--){
          result[j]=score[j]+(value%radix[j])*one;
          value/=radix[j];
        }
        return previous&&cmp(previous,result)<0?previous:result;
      };
    }
    // Start with a sparse top-tier relaxation so cases with many ordinary
    // geodes still get a strong bound. Only use tighter refinements.
    const rare=!pref&&packing(2,9000),allGrades=!pref&&packing(5,20000);
    function bound(score,i,used){
      // A lexicographic supreme-only relaxation is unsafe for an attribute target.
      if(pref)return add(score,suffix[i]);
      return allGrades(score,i,used,rare(score,i,used));
    }
    const rootCap=bound(zeros(),0,model.initial.used);
    let published;
    let lastPath=null;
    function update(){
      if(best.steps.length&&published!==best&&opts.checkpoint){
        opts.checkpoint(report(true));
        published=best;
      }
      const path=lastPath===best?undefined:best.steps.map(({bay,ids})=>({bay,ids}));
      lastPath=best;
      opts.progress?.({states,path,ready:!!best.steps.length,lower:scaled(project(best.score)).slice(0,2),upper:scaled(project(rootCap)).slice(0,2)});
    }
    let sliceAt=clock();
    const check=(canYield=false)=>{
      if((++ops&63)!==1)return;
      const now=clock();
      if(now>=endTime||opts.cancel?.())throw stop;
      if(now-progressAt>150){
        update();
        progressAt=now;
      }
      if(canYield&&now-sliceAt>=60){
        sliceAt=now;
        return true;
      }
    };
    function seed(path,node=model.initial){
      for(const item of path||[]){
        const trip=trips[node.steps.length],row=trip?.rows[item.group];
        if(!row)break;
        materialize(model,node);
        let next=null;
        for(const slot of slots(model,node,()=>{})){
          if(item.bay!=null&&slot.b!==item.bay)continue;
          if(item.at!=null&&slot.at<item.at)continue;
          const c=choice(model,node,slot,row,item.group);
          if(c){next=advance(model,node,c);break}
        }
        if(!next)break;
        node=next;accept(node);
      }
      return node;
    }
    seed(input.seed);
    const baseline=best;
    for(const path of input.alternatives||[])seed(path);
    if(input.prior)seed(input.prior);
    if(input.warm)seed(input.warm);
    // Try a complete schedule first, keeping each original bay order while
    // changing one lineup. This is a warm start, never an optimality test.
    function* improve(){
      if(!input.unlimited||!input.seed?.length)return;
      let path=input.seed;
      for(let pass=0;pass<2;pass++){
        const before=best;
        for(let i=path.length-1;i>=0;i--){
          const prefix=seed(path.slice(0,i));
          if(prefix.steps.length!==i)continue;
          materialize(model,prefix);
          for(const slot of slots(model,prefix,check)){
            if(slot.b!==path[i].bay)continue;
            for(const [j,row] of trips[i].rows.entries()){
              if(check(true))yield;
              const c=choice(model,prefix,slot,row,j);
              if(!c)continue;
              const child=advance(model,prefix,c);
              accept(child);
              if(compare(add(child.score,suffix[i+1]),best.score)>0)seed(path.slice(i+1),child);
            }
            break;
          }
        }
        if(before===best||best.steps.length!==path.length||best.steps.some(x=>x.group<0))break;
        path=best.steps.map(({bay,group})=>({bay,group}));
      }
    }
    update();
    opts.onPauseReport?.(()=>report(true));
    // At the final dispatch the bay is chosen before the draw. Once its
    // theme is known, the best legal lineup and start can differ per theme.
    // Earlier dispatches reserve the union of each template's team members.
    function* branches(node){
      const i=node.steps.length,trip=trips[i],last=i===trips.length-1;
      const choices=[];
      materialize(model,node);
      for(const slot of slots(model,node,check)){
        if(check(true))yield;
        if(last&&!pref){
          const row=[];
          for(const t of slot.ts){
            for(const a of trip.byTheme[t]){
              if(check(true))yield;
              if(!(overlaps(a.mask,node.used))&&slot.at+a.ms<=model.limit){row[t]=a;break}
            }
          }
          const c=choice(model,node,slot,row,-1);
          if(c)choices.push(c);
          continue;
        }
        const duplicate=new Set();
        for(let j=0;j<trip.rows.length;j++){
          if(check(true))yield;
          const row=trip.rows[j],c=choice(model,node,slot,row,j);
          if(!c)continue;
          const key=c.ids.join(',');
          if(duplicate.has(key))continue;
          duplicate.add(key);choices.push(c);
        }
      }
      if(!last)for(const c of choices){
        if(check(true))yield;c.cap=bound(c.score,i+1,union(node.used,c.mask));
      }
      choices.sort((a,b)=>compare(b.cap||b.score,a.cap||a.score)||compare(b.score,a.score));
      for(const c of choices)yield advance(model,node,c);
    }
    function* explore(node){
      accept(node);
      const i=node.steps.length;
      if(i===trips.length)return;
      if(compare(bound(node.score,i,node.used),best.score)<=0){cuts++;return}
      if(states>=cap||clock()>=endTime)throw stop;
      states++;
      if(i>0&&seen.size<12000){
        materialize(model,node);
        const key=[i,node.used,node.at,node.finish,node.bays.map(b=>[b.ready,b.order,Number(b.busy)]).flat().join(','),
          node.worlds.key?node.worlds.key():node.worlds.map(w=>w.f.join('.')+'/'+w.q.join('.')+'/'+w.p).join('|'),pref?node.score.slice(0,5).join(','):''].join(':');
        const old=seen.get(key);
        if(old&&compare(old,node.score)>=0){hits++;return}
        seen.set(key,node.score);
      }
      for(const child of branches(node)){
        if(!child||check(true))yield;
        if(child)yield* explore(child);
      }
    }
    try{yield* improve();yield* explore(model.initial)}catch(e){if(e!==stop)throw e;interrupted=true}
    return report(interrupted);
    function report(interrupted){
    // Derive visible follow-up themes only for the returned schedule.
    let cursor=model.initial;
    const output=best.steps.map(step=>({...step}));
    for(const step of output){
      materialize(model,cursor);
      const slot=[...slots(model,cursor,()=>{})].find(s=>s.b===step.bay&&s.at===step.at);
      const row=[],draws=new Map();
      for(const id of step.ids){
        const a=model.actions[id];row[a.t]=a;draws.set(a.t,new Set());
      }
      if(slot.worlds.send){
        const next=slot.worlds.send(slot.b).draws(slot.b);
        for(const t of draws.keys())draws.set(t,next.get(t));
      }else for(const w of slot.worlds)for(const v of roll(model.all,w,slot.b,true))draws.get(w.f[slot.b]).add(v.q[slot.b]);
      step.draws=[...draws.values()].map(s=>[...s]);
      cursor=advance(model,cursor,choice(model,cursor,slot,row,step.group));
    }
    if(cmp(cursor.score,best.score)!==0)throw Error('plan replay failed');
    const low=project(best.score),high=interrupted?project(rootCap).slice():low;
    if(cmp(high,low)<0)throw Error('invalid bound');
    const first=low.findIndex((v,i)=>high[i]!==v);
    // A tied expected prefix is optimal only if all of its realizations
    // attain that prefix. Lower components after the first gap are free
    // of this condition and must use their independent ceilings.
    if(!pref&&first>=0)for(let i=first+1;i<5;i++)high[i]=suffix[0][i];
    const exact=!interrupted||first===-1;
    return {steps:output,lower:scaled(low),upper:scaled(high),baseline:scaled(project(baseline.score)),
      exact,first,states,cuts,hits,packStates,ms:Math.round(performance.now()-start),unit:String(one),
      value:low.map(String),bound:high.map(String)};
    }
  }
  return {evaluate,optimize,search,prepare,collect,roll};
}
if(typeof module==='object'&&module.exports)module.exports=createMineSolver();
else globalThis.createMineSolver=createMineSolver;

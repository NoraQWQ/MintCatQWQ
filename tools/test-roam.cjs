/* Run from the project checkout with node tools/test-roam.cjs. No network or player data. */
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {gunzipSync}=require('node:zlib');
const {join}=require('node:path');
const dir=join(__dirname,'../engine');
const read=name=>gunzipSync(readFileSync(join(dir,name+'.gz'))).toString();
const {ns}=require('../engine/engine-core.js').boot(read('app'),read('lang'),Date.UTC(2026,11,31));
require('../engine/sim.js');
const {Game:G,Adventure:A,Roaming:R,CONFIG:C}=ns;
const groups=C.ROAMING.GROUPS,ids=groups.flatMap(g=>g.ids);
const label='游走神兽';
const forecast=save=>PCPOffline.bossForecast(ns,save,true);
const isRoam=r=>r.free.includes(label)||r.berry.includes(label);
const hasRoam=v=>v.choices.some(c=>c.label===label);
const save=G.freshState();
save.trainer={id:'10001',since:1761600000000,name:'Test'};
G.sandbox(save,()=>{
  A.ensure();
  assert(ids.length>1);
  // No unlocked region and no caught data are not proof of completion.
  assert(!ids.some(id=>R.free(id)));
  assert(hasRoam(forecast(save)));
  for(const id of ids.slice(0,-1))R.caught(id);
  const almost=forecast(save);
  assert(hasRoam(almost));
  assert(almost.rows.some(r=>isRoam(r)&&r.free.length+r.berry.length===1));
  assert(almost.rows.some(r=>isRoam(r)&&r.free.length+r.berry.length>1));
  const prior=[...save.roam.caught];
  save.roam.caught.push(ids[0],999999);
  assert(hasRoam(forecast(save)),'duplicates or other IDs do not replace a missing species');
  save.roam.caught=prior.slice();
  R.caught(ids.at(-1));
  save.items['master-ball']=1;
  save.adv.battle={kind:'wild',roam:true,enemies:[{id:ids.at(-1)}]};
  const stale=forecast(save);
  assert(stale.roamComplete&&!stale.master&&!stale.target&&!hasRoam(stale));
  save.adv.battle=null;
  for(const start of [0,9,37,280,827,7201]){
    save.bossN=start;
    const before=JSON.stringify(save),clean=forecast(save);
    assert.equal(JSON.stringify(save),before);
    assert(!clean.rows.some(isRoam));
    assert(clean.rows.length>=32);
    let index=0;
    // Keep the real throw numbers, including all the skipped throws.
    for(let k=start+1;index<32&&k<=start+20000;k++){
      const max=Math.max(...[0,1,2,3].map(j=>G.fixedRoll('bosscatch',k,j)));
      const free=[],berry=[];
      for(const c of almost.choices.filter(c=>c.label!==label)){
        if(max<c.rate**0.25)free.push(c.label);
        else if(max<c.fruit**0.25)berry.push(c.label);
      }
      if(!free.length&&!berry.length)continue;
      const row=clean.rows[index++];
      assert.deepEqual([row.k,row.step,row.free,row.berry],[k,k-start,free,berry]);
    }
    assert.equal(index,32);
  }
  save.adv.zone={id:150,foe:150};save.legTries={150:300};
  const done=forecast(save),other=structuredClone(save);
  other.roam.caught=prior;
  const partial=forecast(other);
  assert.equal(done.target.label,'普通神兽');
  assert.deepEqual(done.hits,partial.hits);
  assert(done.rows.some(r=>r.current));
  assert(hasRoam(partial),'switching to incomplete save restores roaming nodes');
  other.roam.caught=ids.map(String);
  assert(!hasRoam(forecast(other)));
});
console.log('OK · '+ids.length+' species, 192 node checks, locked regions, partial and complete saves, mixed nodes, target pity and save switching');
process.exit(0);

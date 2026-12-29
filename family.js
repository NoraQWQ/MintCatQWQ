(() => {
  'use strict';
  const html='<div class="pcp-body pcp-growth" id="pcp-family" hidden><div class="pg-scroll">'+
    '<div class="pg-line"><input type="search" id="fam-search" aria-label="家族搜索" placeholder="家族成员或编号"><select id="fam-mode" aria-label="家族范围"><option value="can">持有普通成员 · 未开</option><option value="all">全部未开启</option><option value="on">已开启</option></select><button type="button" id="fam-refresh">刷新</button></div>'+
    '<div id="fam-info" role="status"></div><p class="pg-note">打开任一普通成员的资料页，在家族栏开启「+1 最初形态」。异色自带额外位置，传说、幻之宝可梦和百变怪无此开关。</p>'+
    '<div id="fam-rows" class="mc-grid"></div></div></div>';
  function mount({bootEngine,call,esc,iconImg,readSave}){
    const $=s=>document.getElementById('fam-'+s);
    let list,stamp,id=0;
    function render(){
      if(!list)return;
      const mode=$('mode').value,q=$('search').value.trim().toLowerCase();
      const rows=list.filter(f=>(mode==='on'?f.open:!f.open&&(mode==='all'||f.normal.length))&&
        (!q||f.names.some(t=>t.toLowerCase().includes(q))));
      $('info').textContent='显示 '+rows.length+' 个家族 · 持有未开 '+list.filter(f=>!f.open&&f.normal.length).length+' · 已开 '+list.filter(f=>f.open).length;
      $('rows').innerHTML=rows.map(f=>'<div class="mc-tile"'+globalThis.PCPTiles.style(f.base)+'>'+globalThis.PCPTiles.top(f.base)+iconImg(f.base,'mc-art',false)+
        '<div><b class="mc-name">'+esc(f.name)+'家族</b><small>'+esc(f.normal.length?
        [...new Set(f.normal)].join('、'):f.shiny?'仅有异色成员':'尚未持有普通成员')+'</small></div><strong>'+
        (f.open?'已开启':f.normal.length?'未开启':'暂无普通成员')+'</strong></div>').join('')||'<p class="pcp-empty">当前范围内没有匹配的家族。</p>';
    }
    function clear(){id++;list=stamp=null;$('rows').replaceChildren();$('info').textContent='';}
    async function refresh(force=false){
      const save=readSave();if(!force&&refresh.last===save&&stamp)return;refresh.last=save;
      const key=JSON.stringify([save?.trainer?.id,save?.trainer?.since,save?.keepDup,save?.team,
        save?.mons?.map(m=>[m.id,m.shiny]),save?.pension?.mons?.map(p=>[p.mon?.id,p.mon?.shiny]),save?.under?.slots?.map(s=>[s.id,s.mons?.map(m=>[m.id,m.shiny])])]);
      if(!force&&stamp===key)return;
      stamp=key;const ticket=++id;
      if(!list)$('info').textContent='正在读取家族…';
      try{
        await bootEngine();
        const {res}=await call('family',{save},15000);
        if(ticket!==id)return;
        if(!res?.ok)throw Error(res?.error||'暂时无法读取家族。');
        list=res.rows;render();
      }catch(e){if(ticket===id){clear();$('info').textContent=e.message;stamp=key;}}
    }
    $('search').oninput=$('mode').onchange=render;
    $('refresh').onclick=()=>refresh(true);
    return {refresh,clear};
  }
  globalThis.PCPFamily={html,mount};
})();
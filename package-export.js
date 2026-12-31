/* Export this installation from an explicit, release-specific file list.
 * The separate signed updater remains responsible for installing new releases.
 */
(()=>{
  'use strict';
  const runtime=chrome.runtime,version=runtime.getManifest().version,$=id=>document.getElementById(id);
  const table=Uint32Array.from({length:256},(_,i)=>{
    for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);
    return i>>>0;
  });
  function zip(files){
    const enc=new TextEncoder(),local=[],central=[];
    let size=0,total=0;
    for(const {name,data} of files){
      const key=enc.encode(name),bytes=new Uint8Array(data);
      let crc=0xffffffff;
      for(const v of bytes)crc=table[(crc^v)&255]^(crc>>>8);
      const a=new DataView(new ArrayBuffer(30)),b=new DataView(new ArrayBuffer(46));
      a.setUint32(0,0x04034b50,true);b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);
      for(const [h,i] of [[a,4],[b,6]]){
        h.setUint16(i,20,true);h.setUint16(i+2,2048,true);h.setUint16(i+8,0x5d9f,true);
        h.setUint32(i+10,~crc,true);h.setUint32(i+14,bytes.length,true);h.setUint32(i+18,bytes.length,true);h.setUint16(i+22,key.length,true);
      }
      b.setUint32(42,size,true);local.push(a,key,bytes);central.push(b,key);
      size+=30+key.length+bytes.length;total+=46+key.length;
    }
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
    end.setUint32(12,total,true);end.setUint32(16,size,true);
    return new Blob([...local,...central,end],{type:'application/zip'});
  }
  async function prepare(js){
    $('pkg-zip').disabled=$('pkg-js').disabled=true;
    const msg=$('pkg-status');
    try{
      msg.textContent='正在整理本机文件…';
      const files=[];
      for(let i=0;i<PCPFiles.length;i+=10){
        files.push(...await Promise.all(PCPFiles.slice(i,i+10).map(async name=>{
          const r=await fetch(runtime.getURL(name));
          if(!r.ok)throw Error('读取失败 '+name);
          return {name,data:await r.arrayBuffer()};
        })));
      }
      const blob=js?new Blob([pcpMakeIOS(files,version)],{type:'text/javascript;charset=utf-8'}):zip(files);
      const link=document.createElement('a');link.download='薄荷猫QWQ-v'+version+(js?'.user.js':'.zip');
      link.href=URL.createObjectURL(blob);document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);msg.textContent='已生成 '+link.download;
    }catch(e){msg.textContent='导出失败。'+e.message}
    finally{$('pkg-js').disabled=$('pkg-zip').disabled=false}
  }
  $('package-version').textContent='v'+version;
  $('pkg-zip').onclick=()=>prepare(false);$('pkg-js').onclick=()=>prepare(true);
  pcpRenderNews($('mc-news'));
})();

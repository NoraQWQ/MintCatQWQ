'use strict';
// Called only after verification of the author's signature and the entire ZIP digest.
const installer=(()=>{
  const max=32*1024*1024;
  const bad='无法安全解压安装包，请改用 ZIP 手动安装。';
  const invalidDir='请选择当前薄荷猫QWQ 插件目录，里面应有本版 manifest.json。';
  const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  async function unpack(buffer,version){
    const view=new DataView(buffer),u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    const end=buffer.byteLength-22;
    // The release builder emits a single-disk, unencrypted ZIP with no comment.
    if(end<0||u32(end)!==0x06054b50||u16(end+20)!==0||u16(end+10)>512)throw Error(bad);
    let pos=u32(end+16),total=0;
    const files=[],names=new Set();
    for(let n=0;n<u16(end+10);n++){
      if(u32(pos)!==0x02014b50||(u16(pos+8)&1))throw Error(bad);
      const method=u16(pos+10),size=u32(pos+24),len=u32(pos+20),start=u32(pos+42);
      const name=text(buffer.slice(pos+46,pos+46+u16(pos+28)));
      if(!/^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/.test(name)
        ||name.split('/').some(s=>s.endsWith('.')||/^(nul|con|prn|aux|com\d|lpt\d)(\.|$)/i.test(s))
        ||names.has(name.toLowerCase())||u32(start)!==0x04034b50||u16(start+8)!==method
        ||(total+=size)>max||![0,8].includes(method))throw Error(bad);
      names.add(name.toLowerCase());
      const offset=start+30+u16(start+26)+u16(start+28);
      if(offset+len>u32(end+16)||text(buffer.slice(start+30,start+30+u16(start+26)))!==name)throw Error(bad);
      let data=buffer.slice(offset,offset+len);
      if(method===8){
        const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        data=await new Response(stream).arrayBuffer();
      }
      if(data.byteLength!==size)throw Error(bad);
      files.push({name,data});
      pos+=46+u16(pos+28)+u16(pos+30)+u16(pos+32);
    }
    const mf=files.find(f=>f.name==='manifest.json');
    if(!mf||pos!==end)throw Error(bad);
    const manifest=JSON.parse(text(mf.data));
    if(!['PokeCatchQWQ','薄荷猫QWQ'].includes(manifest.name)||manifest.version!==version||manifest.manifest_version!==3
        ||!files.some(f=>f.name===manifest.background?.service_worker))throw Error('安装包和更新清单不一致。');
    files.sort((a,b)=>Number(a===mf)-Number(b===mf));
    return files;
  }
  async function db(key,value){
    const write=arguments.length>1;
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('mintcat-updates',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('local');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const conn=req.result,tx=conn.transaction('local',write?'readwrite':'readonly');
        const store=tx.objectStore('local');
        const action=write?store.put(value,key):store.get(key);
        tx.oncomplete=()=>{conn.close();resolve(action.result)};
        tx.onabort=()=>{conn.close();reject(tx.error)};
      };
    });
  }
  async function validate(dir){
    try{
      const local=await (await dir.getFileHandle('manifest.json')).getFile();
      const expected=await (await fetch(chrome.runtime.getURL('manifest.json'))).text();
      if(local.size>256000||JSON.stringify(JSON.parse(await local.text()))!==JSON.stringify(JSON.parse(expected)))throw Error();
    }catch{throw Error(invalidDir)}
  }
  async function locate(dir,name,create){
    const parts=name.split('/'),base=parts.pop();
    for(const part of parts)dir=await dir.getDirectoryHandle(part,{create});
    return dir.getFileHandle(base,{create});
  }
  async function write(dir,files,progress){
    let written=0;
    for(const {name,data} of files){
      const handle=await locate(dir,name,true);
      const writer=await handle.createWritable();
      try{await writer.write(data);await writer.close()}catch(err){await writer.abort().catch(()=>{});throw err}
      if(progress)progress('正在写入文件 '+(++written)+' / '+files.length+'，请保持此页打开。');
    }
  }
  async function install(dir,files,version,progress){
    await validate(dir);
    let size=0;
    const prior=[];
    for(const {name} of files){
      try{
        const file=await (await locate(dir,name,false)).getFile();
        if((size+=file.size)>max)throw Error('备份过大，已取消安装。');
        prior.push({name,data:await file.arrayBuffer()});
      }catch(err){if(err.name!=='NotFoundError')throw err}
    }
    await db('backup',{dir,files:prior,old:updates.current,next:version});
    progress('备份已保存，正在写入文件 0 / '+files.length+'，请保持此页打开。');
    try{await write(dir,files,progress)}
    catch{
      try{await write(dir,prior)}
      catch{throw Error('写入中断，请授权后恢复上次备份，或重新解压原版 ZIP。')}
      throw Error('写入中断，已恢复旧文件。请改用 ZIP 手动安装。');
    }
  }
  return {db,unpack,validate,install,restore:backup=>write(backup.dir,backup.files)};
})();

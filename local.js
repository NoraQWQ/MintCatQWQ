/* Load only extension-owned rules. Never fall back to the game's site or its cache. */
(()=>{
  const build='f69a4c4cb9';
  let data,lang;
  function language(){
    return lang??=unpack('lang').catch(e=>{lang=null;throw e});
  }
  async function unpack(file){
    const name='engine/'+file+'.gz';
    if(chrome.runtime.ios&&typeof chrome.runtime.readBytes==='function'){
      const bytes=chrome.runtime.readBytes(name);
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }
    const url=chrome.runtime.getURL(name);
    if(!url.startsWith('chrome-extension://')&&!(chrome.runtime.ios&&url.startsWith('blob:')))throw Error('无效的本地规则地址');
    const res=await fetch(url,{credentials:'omit',redirect:'error'});
    if(!res.ok)throw Error('缺少本地规则文件，请检查插件安装目录。');
    return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
  }
  globalThis.PCPLocal=Object.freeze({
    build,language,
    rules(){
  if(!data)data=Promise.all([unpack('app'),language()]).then(([src,lang])=>({src,lang,build})).catch(e=>{data=null;throw e});
      return data;
    }
  });
})();

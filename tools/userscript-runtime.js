// Local resources for the stand-alone script. No extension APIs or background updater.
const urls=new Map();
function bytes(file){
  if(!Object.hasOwn(resources,file))throw Error('缺少本地资源 '+file);
  const text=atob(resources[file]),data=new Uint8Array(text.length);
  for(let i=0;i<data.length;i++)data[i]=text.charCodeAt(i);
  return data;
}
function resourceURL(file){
  if(!urls.has(file)){
    const mime={svg:'image/svg+xml',png:'image/png',webp:'image/webp',gz:'application/gzip'};
    const blob=Object.hasOwn(frames,file)
      ?new Blob([frames[file]],{type:'text/html;charset=utf-8'})
      :new Blob([bytes(file)],{type:mime[file.split('.').pop()]});
    urls.set(file,URL.createObjectURL(blob));
  }
  return urls.get(file);
}
const chrome={runtime:{ios:true,readEggs:localEggs,readBytes:bytes,getURL:resourceURL,getManifest:()=>({version}),
  catchWorker(){
    const url=URL.createObjectURL(new Blob([runner],{type:'text/javascript'}));
    try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
  }
}};
function start(){
  if(window.__PCC_ROUTE_PLAN__)return;
  const sheet=document.createElement('style');
  sheet.textContent=styles;
  document.head.append(sheet);
  mount();
}

(()=>{
  'use strict';
  const $=id=>document.getElementById(id),token=new URLSearchParams(location.hash.slice(1)).get('token')||'';
  const config=window.DEVICE_DESK_PORTAL_CONFIG||{},endpoint=config.endpoint?.replace(/client-portal$/,'remote-services');
  const message=$('message'),workspace=$('workspace'),form=$('request');
  const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
  let busy=false,available=false;
  async function call(action,values={}){
    if(!endpoint||!config.publishableKey||!/^[a-f0-9]{64}$/.test(token))throw Error('This private link is invalid. Ask the desk for a new link.');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(endpoint,{method:'POST',cache:'no-store',signal:controller.signal,
        headers:{'Content-Type':'application/json',apikey:config.publishableKey},body:JSON.stringify({action,token,...values})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok){const err=Error(data.error||'Could not connect to the desk.');err.status=response.status;throw err}return data;
    }finally{clearTimeout(timer)}
  }
  async function refresh(){
    if(busy)return;busy=true;
    try{
      const data=await call('view');available=true;workspace.hidden=false;message.textContent='Private access · '+data.label;
      const list=$('requests');list.replaceChildren();
      if(!data.requests?.length)list.append(node('p','No requests yet.'));
      for(const r of data.requests||[]){
        const row=node('article');row.append(node('strong',r.brand+' '+r.model),node('small',new Date(r.created_at).toLocaleString()),node('p',r.status,'status'),node('p',r.details));
        if(r.response)row.append(node('p','Desk response · '+r.response));list.append(row);
      }
    }catch(e){if(e.status===403||!available){available=false;workspace.hidden=true}message.textContent=e.message||'Connection unavailable.'}
    finally{busy=false}
  }
  function options(list,values){list.replaceChildren(...values.map(v=>{const o=document.createElement('option');o.value=v;return o}))}
  const catalog=window.DEVICE_CATALOG||[];
  options($('brands'),[...new Set(catalog.map(x=>x.brand).filter(Boolean))].sort());
  function models(){const brand=$('brand').value.trim().toLowerCase();options($('models'),brand?[...new Set(catalog.filter(x=>String(x.brand).toLowerCase()===brand).map(x=>x.model).filter(Boolean))].sort().slice(0,400):[])}
  $('brand').addEventListener('input',models);
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!available)return;
    const button=form.querySelector('button');button.disabled=true;
    try{await call('request',{brand:$('brand').value,model:$('model').value,details:$('details').value});form.reset();models();await refresh()}
    catch(err){message.textContent=err.message||'Request could not be submitted.'}finally{button.disabled=false}
  });
  refresh();setInterval(()=>{if(!document.hidden)refresh()},15000);
})();

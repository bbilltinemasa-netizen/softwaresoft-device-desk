/* Administrator-controlled client workspace and remote-service requests. */
function clientSectionView(){
  const owner=workspaceSync?.getAccess().role==='owner';
  const list=el('div',{class:'job-action-menu'},el('p',{class:'muted'},'Loading remote requests…'));
  const links=el('div',{class:'job-action-menu'});
  const notice=el('p',{class:'muted',role:'status'});
  let busy=false,serial=0;
  const reload=async()=>{
    if(busy||current!=='Client section'||!canClientSection())return;
    busy=true;const stamp=++serial;
    try{
      const data=await workspaceSync.staffAction('remote-list');
      if(stamp!==serial||current!=='Client section')return;
      const names=new Map(data.links.map(l=>[l.id,l.label]));
      const cards=data.requests.map(r=>{
        const card=el('section',{class:'panel'},el('strong',{},r.brand+' '+r.model),
          el('p',{class:'muted'},(names.get(r.link_id)||'Private client')+' · '+new Date(r.created_at).toLocaleString()),
          el('p',{},r.details),el('span',{class:'job-status '+(r.status==='Completed'||r.status==='Approved'?'good':r.status==='Declined'?'declined':'attention')},r.status),
          r.response?el('p',{},r.response):null);
        if(owner)card.append(btn('Review request',()=>reviewRemoteRequest(r,reload),'subtle'));
        return card;
      });
      list.replaceChildren(...(cards.length?cards:[el('p',{class:'muted'},'No remote-service requests yet.')]));
      links.replaceChildren(...data.links.map(l=>el('section',{class:'panel'},
        el('strong',{},l.label),el('p',{class:'muted'},l.enabled?'Access active':'Access revoked'),
        owner&&l.enabled?btn('Revoke access',async()=>{try{await workspaceSync.staffAction('remote-revoke-link',{id:l.id});await reload();toast('Private access revoked')}catch(e){notice.textContent=e.message}},'danger'):null)));
      notice.textContent='Updated '+new Date().toLocaleTimeString();
    }catch(e){list.replaceChildren(el('p',{class:'notice'},e.message));notice.textContent='Check cloud connection and permissions.'}
    finally{busy=false}
  };
  const label=el('input',{required:true,maxLength:100,placeholder:'Client name or reference'});
  const output=el('div',{class:'share-panel'});
  const form=el('form',{},el('div',{class:'field'},el('label',{},'Client or reference',label)),
    el('button',{type:'submit'},'Authorize private client link'),output);
  form.onsubmit=async e=>{
    e.preventDefault();const submit=form.querySelector('button');submit.disabled=true;
    try{
      const result=await workspaceSync.staffAction('remote-create-link',{label:label.value});
      const url=new URL('remote.html',location.href);url.hash='token='+result.token;
      const input=el('input',{value:url.href,readOnly:true,'aria-label':'Private client link'});
      output.replaceChildren(el('p',{class:'notice'},'Share this private link with the intended client. It is shown once.'),input,
        el('div',{class:'form-actions'},btn('Copy link',async()=>{try{await navigator.clipboard.writeText(input.value);toast('Link copied')}catch{input.select();toast('Select and copy the link')}},'subtle'),
          btn('Share on WhatsApp',()=>openWhatsAppShare({title:'Share private client access',message:'Your private Softwaresoft service request page: '+url.href}),'ghost')));
      label.value='';await reload();
    }catch(err){output.replaceChildren(el('p',{class:'notice'},err.message))}finally{submit.disabled=false}
  };
  const jobs=state.jobs.filter(j=>j.clientViewEnabled);
  const jobList=el('div',{class:'job-action-menu'},...(jobs.length?jobs.map(j=>el('section',{class:'panel'},
    el('strong',{},j.model+' · '+j.customer),el('p',{class:'muted'},j.status),
    btn('Open client tracking',()=>openClientView(j),'subtle'),btn('Share client link',()=>shareClientView(j),'ghost'),
    btn('Turn off client view',()=>toggleClientView(j),'ghost'))):[el('p',{class:'muted'},'Enable tracking from a job to show it here.')]));
  const page=el('div',{},heading('Client section','Private client access and remote-service requests.',
    btn('Refresh',reload,'subtle')),el('p',{class:'notice'},'Only the main administrator can authorize private links and decide remote requests. Staff access is controlled in Settings → Staff access.'),
    owner?panel('Authorize a client',form):null,
    panel('Remote-service requests',el('div',{},el('p',{class:'muted'},'Requests can be reviewed immediately. A remote connection method has not been configured.'),notice,list)),
    panel('Private client links',links),panel('Active job tracking',jobList));
  setTimeout(reload,0);
  const interval=setInterval(()=>{if(!page.isConnected||current!=='Client section'){clearInterval(interval);return}if(!document.hidden)reload()},15000);
  return page;
}
function reviewRemoteRequest(r,refresh){
  const status=el('select',{},['Awaiting review','Approved','Declined','Completed'].map(v=>el('option',{value:v},v)));status.value=r.status;
  const response=el('textarea',{maxLength:1200,placeholder:'Message for this client, including a reason if declined.'});response.value=r.response||'';
  const error=el('p',{class:'muted',role:'status'}),form=el('form',{},
    el('p',{class:'notice'},r.brand+' '+r.model+' · '+r.details),
    el('div',{class:'field'},el('label',{},'Decision',status)),el('div',{class:'field'},el('label',{},'Client message',response)),error,
    el('button',{type:'submit'},'Save decision'));
  form.onsubmit=async e=>{e.preventDefault();try{await workspaceSync.staffAction('remote-decision',{id:r.id,status:status.value,response:response.value});closeModal();toast('Decision saved');refresh()}catch(err){error.textContent=err.message}};
  openModal('Review remote-service request',form);
}

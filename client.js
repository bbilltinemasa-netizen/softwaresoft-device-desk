'use strict';
(()=>{
  let timerPaint=null;
  const key='softwaresoft.deviceDesk.v1',params=new URLSearchParams(location.search),fragment=new URLSearchParams(location.hash.slice(1)),jobId=params.get('job')||'',token=fragment.get('token')||params.get('token')||'',snapshot=fragment.get('snapshot')||'',legacyId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId)?jobId.toLowerCase():'',root=document.getElementById('clientView'),config=window.DEVICE_DESK_PORTAL_CONFIG||{};let counted=false,lastSignature='';
  if(params.has('token')&&token){try{const url=new URL(location.href);url.searchParams.delete('token');url.hash='token='+token;history.replaceState(null,'',url)}catch{}}
  const node=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const formatDate=value=>{if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?String(value):d.toLocaleString()};
  const money=(value,currency)=>{try{return new Intl.NumberFormat('en',{style:'currency',currency:currency||'XAF',maximumFractionDigits:['XAF','XOF','NGN'].includes(currency||'XAF')?0:2}).format(Number(value)||0)}catch{return String(value||0)+' '+(currency||'XAF')}};
  const statusName=status=>({'Received':'Device received · awaiting service acceptance','Diagnosing':'Being diagnosed','Awaiting parts':'Waiting for parts','In repair':'Service accepted · repair in progress','Pending':'Pending','Ready':'Completed · ready for collection','Collected':'Device handed back','Not available':'Service declined / unavailable','Cancelled':'Job cancelled'})[status]||status||'Received';
  function progressSteps(job){
    const stage=status=>status==='Received'?0:status==='Diagnosing'?1:['Ready','Collected','Not available','Cancelled'].includes(status)?3:2;
    const current=stage(job.status),seen=new Set((job.statusHistory||[]).map(event=>stage(event.status)));
    const card=node('section',undefined,'tracking-card');card.append(node('p','SERVICE TRACKING','tracking-kicker'),node('h2','Your service progress'),node('p',statusName(job.status),'tracking-current'));
    const steps=node('ol',undefined,'tracking-steps');
    ['Received','Diagnosis','Service','Outcome'].forEach((label,index)=>{
      const state=index===current?'current':index<current&&seen.has(index)?'done':'upcoming',item=node('li',undefined,state);
      if(state==='current')item.setAttribute('aria-current','step');
      item.append(node('span',state==='done'?'✓':String(index+1),'tracking-dot'),node('strong',label),node('small',state==='current'?'Current':state==='done'?'Recorded':'—'));steps.append(item);
    });card.append(steps);
    if(token||legacyId){const refresh=node('button','Refresh progress','tracking-refresh');refresh.type='button';refresh.onclick=()=>renderRemote(false);card.append(refresh)}
    return card;
  }
  function showUnavailable(message){lastSignature='';timerPaint=null;const card=node('section',undefined,'client-card');card.append(node('h1','Device progress unavailable'),node('p',message));if(token||legacyId){const retry=node('button','Try again','client-retry');retry.type='button';retry.onclick=()=>renderRemote(false);card.append(retry)}root.replaceChildren(card)}
  function renderJob(job,state,viewCount=0){
    if(job.clientViewEnabled===false){lastSignature='';timerPaint=null;root.replaceChildren();const card=node('section',undefined,'client-hero');card.append(node('p','ACCESS PAUSED','eyebrow'),node('h1','Client view turned off'),node('p','The service desk has paused this device progress page. Contact the shop for an update.'));root.append(card);return}
    const latest=job.outcomes?.filter(o=>!o.superseded).at(-1),stopped=['Collected','Not available','Cancelled'].includes(job.status),active=!['Ready','Collected','Not available','Cancelled'].includes(job.status);
    const now=state.snapshotAt?Date.parse(state.snapshotAt):Date.now(),started=Date.parse(job.processingStartedAt||''),target=(Number(job.serviceDurationMinutes)||0)*60000;
    let end=now;if(!active){const history=Array.isArray(job.statusHistory)?job.statusHistory:[],finished=['Ready','Collected','Not available','Cancelled'];let i=history.length-1;while(i>=0&&finished.includes(history[i].status))i--;end=Date.parse(history[i+1]?.at||'')}
    const elapsed=Number.isFinite(started)&&Number.isFinite(end)&&end>=started?end-started:null,percent=target&&elapsed!==null?Math.min(100,Math.round(elapsed/target*100)):0,late=Boolean(active&&target&&elapsed!==null&&elapsed>=target),warning=Boolean(active&&target&&elapsed!==null&&elapsed>=target*.75&&!late);
    const signature=JSON.stringify([job,viewCount]);if(signature===lastSignature&&root.children.length)return;lastSignature=signature;timerPaint=null;
    const frag=document.createDocumentFragment(),hero=node('section',undefined,'client-hero');hero.append(node('p',state.snapshotAt?'DEVICE PROGRESS SNAPSHOT':'PRIVATE DEVICE UPDATE','eyebrow'),node('h1',job.model||'Your device'),node('p',job.serviceType&&job.serviceType!=='Other / custom service'?job.serviceType+' · '+(job.issue||''):job.issue||'Service in progress'),node('span',statusName(job.status),'status-pill'));frag.append(hero);
    frag.append(progressSteps(job));
    if(state.snapshotAt){const notice=node('section',undefined,'notice-card');notice.append(node('strong','Shared progress snapshot'),node('span','Status as of '+formatDate(state.snapshotAt)+'. Ask the service desk for a new link for later updates.'));frag.append(notice)}
    let approvalNotice=null;if(active&&target&&Number.isFinite(started)){approvalNotice=node('section',undefined,'notice-card approval');approvalNotice.hidden=!late;approvalNotice.append(node('strong','Waiting for administrator approval'),node('span','The estimated service time has passed. The desk is waiting for staff to confirm the result or post an update.'));frag.append(approvalNotice)}
    const grid=node('div',undefined,'client-grid'),facts=node('section',undefined,'client-card');facts.append(node('h2','Your device and service'));const dl=node('div',undefined,'facts');
    for(const [label,value] of [['Client',job.customer],['Device',job.model],['Service type',job.serviceType==='Other / custom service'?'Custom service':job.serviceType||'Service'],['Reason / request',job.issue||'—'],['Receipt',job.receiptNumber||'—'],['Received',formatDate(job.date)],['Agreed price',money(job.labor,job.receiptCurrency||state.settings?.currency)],['Deposit',money(job.deposit,job.receiptCurrency||state.settings?.currency)]]){const item=node('div',undefined,'fact');item.append(node('small',label),node('strong',String(value??'—')));dl.append(item)}facts.append(dl);grid.append(facts);
    const progress=node('section',undefined,'client-card');progress.append(node('h2','Service time'));
    if(target){
      const box=node('div',undefined,'progress-box'),meta=node('div',undefined,'progress-meta'),stateLabel=node('strong'),percentLabel=node('span');
      const track=node('div',undefined,'progress-track'),fill=node('span'),helper=node('p','','helper');
      box.setAttribute('aria-live','off');track.setAttribute('role','progressbar');track.setAttribute('aria-label','Service time used');
      track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.append(fill);meta.append(stateLabel,percentLabel);box.append(meta,track,helper);progress.append(box);
      const clock=(ms,up=false)=>{const sec=Math.max(0,Math[up?'ceil':'floor'](ms/1000));return Math.floor(sec/3600)+'h '+String(Math.floor(sec%3600/60)).padStart(2,'0')+'m '+String(sec%60).padStart(2,'0')+'s'};
      timerPaint=()=>{
        const current=state.snapshotAt?Date.parse(state.snapshotAt):Date.now();
        const used=active&&Number.isFinite(started)?Math.max(0,current-started):elapsed;
        const over=Boolean(active&&used!==null&&used>=target),near=Boolean(active&&used!==null&&used>=target*.75&&!over);
        const pct=used===null?0:Math.min(100,Math.round(used/target*100));
        box.className='progress-box'+(over?' approval':near?' warning':'');
        stateLabel.textContent=['Ready','Collected'].includes(job.status)?'Service completed':stopped?'Service stopped':over?'Waiting for administrator approval':near?'Almost due':'In process';
        percentLabel.textContent=used===null?'':pct+'% of time used';fill.style.width=pct+'%';track.setAttribute('aria-valuenow',String(pct));
        helper.textContent=used===null?'Timing information was not recorded.':!active?clock(used)+' elapsed · timer stopped':over?'Out of time by '+clock(used-target)+' · waiting for staff decision':clock(used)+' elapsed · '+clock(target-used,true)+' remaining';
        if(approvalNotice)approvalNotice.hidden=!over;
      };timerPaint();
    }else progress.append(node('p','No time estimate was recorded for this job.','helper'));grid.append(progress);
    if(latest?.message){const reason=node('section',undefined,'client-card');reason.append(node('h2',latest.status==='Not available'?'Reason service could not proceed':'Latest service outcome'),node('p',latest.message));grid.append(reason)}
    if(latest?.photo){const proof=node('section',undefined,'client-card wide');proof.append(node('h2','Completed device photo'));const image=node('img');image.src=latest.photo;image.alt='Photo of the completed device';image.className='client-proof';proof.append(image);grid.append(proof)}
    const history=Array.isArray(job.statusHistory)&&job.statusHistory.length?job.statusHistory:[{status:job.status,date:job.date,at:job.processingStartedAt}],timeline=node('section',undefined,'client-card wide');timeline.append(node('h2','Progress history'));const timelineRows=node('div',undefined,'timeline');for(const event of history){const item=node('div',undefined,'timeline-item'),copy=node('div');copy.append(node('strong',statusName(event.status)),node('small',formatDate(event.at||event.date)));item.append(node('i'),copy);timelineRows.append(item)}timeline.append(timelineRows);grid.append(timeline);
    const messages=[...(job.clientUpdates||[]).map(u=>({label:'Message from softwaresoft',message:u.message,at:u.at||u.date})),...(job.outcomes||[]).filter(o=>!o.superseded&&o.message).map(o=>({label:o.status==='Not available'?'Service reason':'Service outcome update',message:o.message,at:o.date}))].sort((a,b)=>String(a.at||'').localeCompare(String(b.at||'')));
    const updates=node('section',undefined,'client-card wide');updates.append(node('h2','Messages for you'));const list=node('div',undefined,'messages');if(messages.length){for(const message of messages){const item=node('article',undefined,'message-item');item.append(node('strong',message.label),node('small',formatDate(message.at)),node('p',message.message));list.append(item)}}else list.append(node('p','There are no messages yet.','empty'));updates.append(list);grid.append(updates);frag.append(grid);root.replaceChildren(frag);
  }
  function renderLocal(){let state;try{state=JSON.parse(localStorage.getItem(key)||'null')}catch{showUnavailable('The local Device Desk data could not be read.');return}if(!jobId||!state||!Array.isArray(state.jobs)){showUnavailable('This client link is not connected to a saved job.');return}const job=state.jobs.find(j=>j.id===jobId);if(!job){showUnavailable('This device record is not saved in this browser.');return}if(job.clientViewEnabled!==true){root.replaceChildren();const card=node('section',undefined,'client-hero');card.append(node('p','ACCESS PAUSED','eyebrow'),node('h1','Client view turned off'),node('p','The service desk has paused this device progress page. Contact the shop for an update.'));root.append(card);return}if(!counted){job.clientViewViews=(Number(job.clientViewViews)||0)+1;job.clientViewLastViewedAt=new Date().toISOString();try{localStorage.setItem(key,JSON.stringify(state));counted=true}catch{}}renderJob(job,state,job.clientViewViews||0)}
  let remoteBusy=false,viewRecorded=false,hasLiveView=false;
  function connectionLabel(label){const badge=document.getElementById('viewBadge');if(badge){const dot=node('i');badge.replaceChildren(dot,document.createTextNode(label))}}
  async function renderRemote(first=false){
    if(remoteBusy)return;
    if(!config.endpoint||!config.publishableKey){showUnavailable('The live client page is not configured yet.');return}
    remoteBusy=true;const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const request=token?{action:viewRecorded?'poll':'view',token}:{action:viewRecorded?'legacy-poll':'legacy-view',legacyId};
      const response=await fetch(config.endpoint,{method:'POST',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json','apikey':config.publishableKey},body:JSON.stringify(request)});
      let result={};try{result=await response.json()}catch{}
      if(!response.ok){showUnavailable(response.status===404?'This link is not connected yet. Ask the service desk to open Client tracking for your job and send the new link.':result.error||'This private client link could not be opened.');return}
      viewRecorded=true;hasLiveView=true;connectionLabel('LIVE · AUTO REFRESH');
      if(!result.enabled){renderJob({clientViewEnabled:false},{settings:{}},result.viewCount||0);return}
      if(!result.job){showUnavailable('This client link has no progress information yet.');return}
      renderJob(result.job,{settings:{currency:result.job.currency||result.job.receiptCurrency||'XAF'}},result.viewCount||0);
    }catch{connectionLabel('RECONNECTING');if(!hasLiveView)showUnavailable('Could not connect to live updates. Check your connection and try again.')}finally{clearTimeout(timeout);remoteBusy=false}
  }
  function renderSnapshot(){try{
    const badge=document.getElementById('viewBadge');if(badge)badge.textContent='PROGRESS SNAPSHOT';
    if(snapshot.length>10000)throw Error('Invalid snapshot');
    const base=snapshot.replace(/-/g,'+').replace(/_/g,'/'),bytes=Uint8Array.from(atob(base),c=>c.charCodeAt(0)),job=JSON.parse(new TextDecoder().decode(bytes));
    if(!job||typeof job.model!=='string'||!Number.isFinite(Date.parse(job.snapshotAt))||!Array.isArray(job.statusHistory)||!Array.isArray(job.clientUpdates)||!Array.isArray(job.outcomes))throw Error('Invalid snapshot');
    renderJob(job,{settings:{currency:job.currency||'XAF'},snapshotAt:job.snapshotAt});
  }catch{showUnavailable('This snapshot link is incomplete or invalid. Ask the service desk to send it again.')}}
  function renderDemo(){
    const badge=document.getElementById('viewBadge');if(badge)badge.textContent='EXAMPLE VIEW';
    const now=new Date().toISOString(),job={customer:'Example client',model:'Example phone',serviceType:'Phone diagnostics',issue:'Device inspection',receiptNumber:'DEMO-001',date:now,status:'In repair',labor:15000,deposit:5000,receiptCurrency:'XAF',serviceDurationMinutes:180,processingStartedAt:now,statusHistory:[{status:'Received',at:now},{status:'In repair',at:now}],clientUpdates:[{message:'Your device is being checked.',at:now}],outcomes:[]};
    renderJob(job,{settings:{currency:'XAF'},snapshotAt:now});
  }
  window.setInterval(()=>timerPaint?.(),1000);
  if(fragment.has('demo')){renderDemo()}else if(snapshot){renderSnapshot()}else if(token||legacyId){renderRemote(true);window.setInterval(()=>{if(!document.hidden)renderRemote(false)},10000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderRemote(false)});window.addEventListener('online',()=>renderRemote(false))}else{showUnavailable('This link is incomplete or was created for a local browser. Ask the service desk to send a new Client tracking link.')}
})();

'use strict';
const $=id=>document.getElementById(id);
const catalog=window.DEVICE_CATALOG||[];
const storageKey='softwaresoft.deviceDesk.v1';
const portalSecretKey='softwaresoft.deviceDesk.portalAdminKey.v1';
const portalConfig=window.DEVICE_DESK_PORTAL_CONFIG||{};
let portalAdminKey='';
try{portalAdminKey=localStorage.getItem(portalSecretKey)||''}catch{}
const fresh=()=>({version:1,settings:{business:'softwaresoft',businessWhatsApp:'',currency:'XAF',theme:'dark'},jobs:[],parts:[],invoices:[],promos:[]});
const statuses=['Received','Diagnosing','Awaiting parts','In repair','Pending','Ready','Collected','Not available','Cancelled'];
const outcomes=['Completed','Pending','Not available'];
const handoverKinds=['Collected','Returned'];
const serviceGroups=[
  {name:'Account and device access',items:[['FRP service','Android account lock service request'],['MDM service','Mobile device management service request'],['iCloud bypass service','Apple account lock service request'],['iCloud creation service','Help creating an iCloud account']]},
  {name:'Connectivity and checks',items:[['Network unlock service','Check eligibility and record a network unlock request'],['IMEI check service','Device identifier and status check'],['Phone diagnostics','General device inspection and fault diagnosis']]},
  {name:'Remote services',items:[['Instant remote service','Submit a remote-service request for administrator review']]},
  {name:'Data and software',items:[['File transfer service','Move client-authorized files between devices'],['Data backup service','Back up client-authorized device data'],['Software update service','Update or restore device software']]}
];
const serviceTypes=[...serviceGroups.flatMap(g=>g.items.map(x=>x[0])),'Other / custom service'];
const authorizationStatement='I confirm that I own this device or have the owner’s permission to request the service described above. I authorize softwaresoft to perform only that agreed service. I understand that softwaresoft does not knowingly assist with stolen devices or unauthorized requests.';
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const firmwareSeenKey='softwaresoft.deviceDesk.firmwareSeen.v1';
const number=v=>Math.max(0,Number(v)||0);
const validPhoto=p=>!p||(typeof p==='string'&&p.length<2000000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p));
let state=fresh(),storageOK=true;
let workspaceSync=null,workspaceReady=false;
let adminUnlocked=true;
function validState(s){
  return s&&s.version===1&&s.settings&&typeof s.settings.business==='string'&&
    ['XAF','XOF','USD','EUR','GBP','NGN'].includes(s.settings.currency)&&(!s.settings.theme||['dark','light'].includes(s.settings.theme))&&
    ['jobs','parts','invoices'].every(k=>Array.isArray(s[k]))&&(!s.promos||Array.isArray(s.promos))&&
    s.jobs.every(j=>j&&typeof j.id==='string'&&typeof j.model==='string'&&statuses.includes(j.status)&&
      validPhoto(j.intakePhoto)&&(j.clientViewEnabled===undefined||typeof j.clientViewEnabled==='boolean')&&(!j.outcomes||Array.isArray(j.outcomes)&&j.outcomes.every(o=>o&&outcomes.includes(o.status)&&typeof o.number==='string'&&typeof o.date==='string'&&validPhoto(o.photo)&&(!o.handoverStatus||handoverKinds.includes(o.handoverStatus))))&&
      (!j.signature||Array.isArray(j.signature)&&j.signature.every(stroke=>Array.isArray(stroke)&&stroke.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))))&&
    s.parts.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&Number.isFinite(p.stock)&&p.stock>=0&&Number.isFinite(p.price)&&p.price>=0)&&
    s.invoices.every(i=>i&&typeof i.id==='string'&&typeof i.number==='string'&&Array.isArray(i.lines)&&i.lines.every(l=>l&&typeof l.description==='string'&&Number.isFinite(l.qty)&&l.qty>0&&Number.isFinite(l.price)&&l.price>=0));
}
try{const raw=localStorage.getItem(storageKey);if(raw){const parsed=JSON.parse(raw);if(validState(parsed))state={...parsed,settings:{...parsed.settings,theme:parsed.settings.theme||'dark'},promos:parsed.promos||[]};else storageOK=false}}catch{storageOK=false}
adminUnlocked=true;
let current='Dashboard',catalogPage=0,toastTimer,promoEditorOpen=false,promoEditing=null;
let firmwareFeed=null,firmwareError='',firmwareUnseen=[],firmwareToastKey='',timerPainters=[],portalSyncTimer=0,portalSyncBusy=false,portalSyncPending=false;
const portalConnections=new Map(),portalWrites=new Map();
function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3400)}
function save(){
  if(!workspaceSync){toast('Staff access is unavailable. Reload Device Desk.');return false}
  try{
    const raw=localStorage.getItem(storageKey),previous=raw?JSON.parse(raw):fresh();
    if(workspaceSync&&!workspaceSync.canChange(DeviceDeskWorkspace.snapshot(previous),DeviceDeskWorkspace.snapshot(state))){
      state={...previous,promos:previous.promos||[]};toast('Administrator permission is required for this change.');setTimeout(render,0);return false;
    }
    localStorage.setItem(storageKey,JSON.stringify(state));storageOK=true;workspaceSync?.schedule();queuePortalSync();return true;
  }catch{storageOK=false;toast('Browser storage unavailable. Export a backup before closing.');return false}
}
function applyTheme(){const theme=state.settings.theme==='light'?'light':'dark';document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='light'?'#f3f6f3':'#202a29');window.BrandThemes?.apply()}
function el(tag,attrs={},...children){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(k==='class')n.className=v;
    else if(k.startsWith('on')&&typeof v==='function')n.addEventListener(k.slice(2),v);
    else if(k==='text')n.textContent=v;
    else if(k in n){try{n[k]=v}catch{n.setAttribute(k,v)}}
    else n.setAttribute(k,v);
  }
  for(const c of children.flat(Infinity))if(c!==null&&c!==undefined)n.append(c instanceof Node?c:document.createTextNode(String(c)));
  return n;
}
const paths={
  Dashboard:'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  'Phone catalog':'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M10 18h4',
  'Repair jobs':'M14 6a5 5 0 0 0-6 6L3 17l4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4z',
  'Client section':'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21v-2a8 8 0 0 1 16 0v2z',
  Services:'M4 5h16v3H4z M4 11h16v3H4z M4 17h10v3H4z',
  'Collection log':'M4 4h16v4H4z M6 8v12h12V8 M9 12h6 M9 16h6',
  'Service calendar':'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 18h2',
  'Promotion services':'M12 3v18 M3 12h18 M5.6 5.6l12.8 12.8 M18.4 5.6 5.6 18.4',
  Invoices:'M6 2h9l4 4v16l-3-2-4 2-4-2-3 2V3z M9 9h6 M9 13h6',
  'Update resources':'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',
  Settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2'
};
function icon(name){
  const wrap=el('span',{class:'icon'}),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',paths[name]||paths.Dashboard);svg.append(p);wrap.append(svg);return wrap;
}
function btn(label,fn,cls=''){return el('button',{type:'button',class:cls,onclick:fn},label)}
function money(v){return new Intl.NumberFormat('en',{style:'currency',currency:state.settings.currency,maximumFractionDigits:['XAF','XOF','NGN'].includes(state.settings.currency)?0:2}).format(number(v))}
function total(lines){return lines.reduce((a,l)=>a+number(l.qty)*number(l.price),0)}
let jobRegisterFilter='All';
let deskHistoryDepth=0,deskHistoryAvailable=false;
const deskTrail=[];
function navigate(name,filter='All'){
  const nextFilter=name==='Repair jobs'?filter:'All';
  if(name!==current||(name==='Repair jobs'&&nextFilter!==jobRegisterFilter)){
    deskTrail.push({name:current,filter:jobRegisterFilter});deskHistoryDepth++;
    if(deskHistoryAvailable){try{history.pushState({deviceDesk:true,depth:deskHistoryDepth,name,filter:nextFilter},'')}catch{deskHistoryAvailable=false}}
  }
  current=name;if(name==='Repair jobs')jobRegisterFilter=nextFilter;
  if(deskCompactMenu.matches)setDeskMenu(false);render();window.scrollTo(0,0);
}
function updateDeskBack(){const back=$('deskBack');if(back)back.disabled=deskHistoryDepth===0}
function goDeskBack(){
  if(!deskHistoryDepth)return;
  if(deskHistoryAvailable){history.back();return}
  const previous=deskTrail.pop();deskHistoryDepth=Math.max(0,deskHistoryDepth-1);
  if(previous){current=previous.name;jobRegisterFilter=previous.filter;render();window.scrollTo(0,0)}
}
function nav(){
  $('nav').replaceChildren(...Object.keys(paths).filter(name=>name!=='Client section'||workspaceSync?.can('client-section')).map(name=>{
    const b=el('button',{type:'button',class:'navitem'+(current===name?' active':''),onclick:()=>navigate(name)},icon(name),name);
    if(current===name)b.setAttribute('aria-current','page');return b;
  }));
  $('crumb').textContent='Workspace / '+current;
}
function heading(title,description,...actions){
  return el('div',{class:'page-head'},el('div',{},el('div',{class:'eyebrow'},'Device Desk'),el('h1',{},title),el('p',{class:'lead'},description)),el('div',{class:'actions'},actions));
}
function panel(title,body,action){return el('section',{class:'panel'},el('div',{class:'panel-head'},el('h2',{},title),action),body)}
function empty(title,description,action){return el('div',{class:'empty'},el('strong',{},title),el('p',{},description),action?el('div',{class:'form-actions'},action):null)}
function badge(s){return el('span',{class:'badge '+(['Awaiting parts','Unpaid'].includes(s)?'warn':['Received','Diagnosing'].includes(s)?'neutral':'')},s)}
function table(headers,rows){
  return el('div',{class:'table-wrap'},el('table',{},el('thead',{},el('tr',{},headers.map(h=>el('th',{},h)))),el('tbody',{},rows.map(row=>el('tr',{},row.map(c=>el('td',{},c)))))));
}
function openModal(title,body){$('modalTitle').textContent=title;$('modalBody').replaceChildren(body);if(!$('modal').open)$('modal').showModal();window.DeskVoice?.mount()}
function closeModal(){$('modal').close()}
let sharePreviewUrl='',shareGeneration=0;
function clearSharePreview(){shareGeneration++;if(sharePreviewUrl){URL.revokeObjectURL(sharePreviewUrl);sharePreviewUrl=''}}
$('modal').addEventListener('close',clearSharePreview);
function openWhatsAppShare({title='Share on WhatsApp',message='',number='',makeImage=null,filename='softwaresoft-receipt.png',trackingUrl=''}){
  clearSharePreview();const generation=shareGeneration;
  const phone=el('input',{type:'tel',value:number||'',placeholder:'+237 6xx xxx xxx','aria-label':'WhatsApp number'}),caption=el('textarea',{rows:5,'aria-label':'Message to share'});caption.value=message;
  const error=el('p',{class:'share-help',role:'alert'}),preview=el('div',{class:'share-preview'}),actions=el('div',{class:'share-actions'});
  const direct=el('a',{class:'linkbutton share-primary',href:'#'},'Open WhatsApp chat');
  const updateLink=()=>{const digits=whatsappDigits(phone.value);direct.href='https://wa.me/'+(digits||'')+'?text='+encodeURIComponent(caption.value);direct.target='';error.textContent=''};
  phone.oninput=updateLink;caption.oninput=updateLink;direct.onclick=e=>{if(phone.value.trim()&&!whatsappDigits(phone.value)){e.preventDefault();error.textContent='Enter the full number with country code.'}};updateLink();
  const copy=btn('Copy message',async()=>{try{await navigator.clipboard.writeText(caption.value);toast('Message copied')}catch{caption.focus();caption.select();error.textContent='Copy the selected message.'}},'ghost');
  actions.append(direct,copy);
  if(trackingUrl){
    const preview=el('a',{class:'linkbutton ghost',href:trackingUrl,target:'_blank',rel:'noopener noreferrer'},'Preview client page');
    const copyLink=btn('Copy page link',async()=>{try{await navigator.clipboard.writeText(trackingUrl);toast('Page link copied')}catch{error.textContent='Copy the link from the message below.'}},'ghost');
    actions.append(preview,copyLink);
  }
  if(makeImage){
    const native=btn('Share image with WhatsApp',()=>{},'share-primary');native.disabled=true;actions.prepend(native);preview.append(el('p',{class:'share-help'},'Preparing the image…'));
    Promise.resolve().then(makeImage).then(blob=>{
      if(generation!==shareGeneration||!$('modal').open||!preview.isConnected)return;
      if(!blob)throw Error('Image unavailable');
      const file=new File([blob],filename,{type:'image/png'});clearSharePreview();sharePreviewUrl=URL.createObjectURL(blob);
      const image=el('img',{src:sharePreviewUrl,alt:'Branded image to share'});preview.replaceChildren(image,el('p',{class:'share-help'},'On iPad, choose WhatsApp in the share sheet. If the caption is missing, copy it and paste it into the chat.'));
      if(navigator.share&&navigator.canShare?.({files:[file]})){
        native.disabled=false;native.onclick=()=>{const sharing=navigator.share({files:[file],text:caption.value,title});sharing.catch(e=>{if(e.name!=='AbortError')error.textContent='Sharing could not open. Use the chat and save the image below.'})};
      }else native.remove();
      preview.append(el('a',{class:'linkbutton ghost',href:sharePreviewUrl,download:filename},'Save image'));
    }).catch(()=>{native.remove();preview.replaceChildren(el('p',{class:'share-help'},'Image could not be prepared. You can still share the message.'))});
  }
  openModal(title,el('div',{class:'share-panel'},el('p',{class:'share-help'},'Open the client chat with the message ready, or choose WhatsApp from the image share sheet.'),actions,
    el('div',{class:'field'},el('label',{},'Client WhatsApp number (optional)',phone)),el('div',{class:'field'},el('label',{},'Message',caption)),preview,error));
}
$('closeModal').onclick=closeModal;
function field(label,name,value='',type='text',opts={}){
  let control;
  if(type==='select')control=el('select',{name,required:!!opts.required},(opts.options||[]).map(o=>el('option',{value:typeof o==='string'?o:o.value},typeof o==='string'?o:o.label)));
  else if(type==='textarea')control=el('textarea',{name,required:!!opts.required,placeholder:opts.placeholder||''});
  else control=el('input',{name,type,required:!!opts.required,placeholder:opts.placeholder||'',...(type==='number'?{min:opts.min??0,step:opts.step??'any'}:{})});
  control.value=value??'';
  return el('div',{class:'field '+(opts.full?'full':'')},el('label',{},label,control));
}
function form(fields,submit,action='Save'){
  const f=el('form',{},el('div',{class:'fields'},fields),el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),el('button',{type:'submit'},action)));
  f.addEventListener('submit',e=>{e.preventDefault();submit(Object.fromEntries(new FormData(f)),f)});return f;
}
function update(message){const ok=save();closeModal();render();if(ok)toast(message)}
function firmwareReleaseKey(r){return [r.platform,r.version,r.build||'',r.postingDate||''].join('|')}
function firmwareSeen(){try{return JSON.parse(localStorage.getItem(firmwareSeenKey)||'{}')}catch{return {}}}
async function refreshFirmwareFeed(){
  try{
    const response=await fetch('./firmware-feed.json',{cache:'no-store'});
    if(!response.ok)throw Error('The online firmware feed is not available yet.');
    const data=await response.json();
    if(!Array.isArray(data.releases)||!data.releases.length)throw Error('The firmware feed has no public releases yet.');
    const releases=data.releases.filter(r=>['iOS','iPadOS'].includes(r.platform)&&r.version);
    if(!releases.length)throw Error('No iOS or iPadOS releases were found in the feed.');
    firmwareFeed={...data,releases};firmwareError='';
    const seen=firmwareSeen(),hasBaseline=Object.keys(seen).length>0;
    firmwareUnseen=hasBaseline?releases.filter(r=>!seen[r.platform]||seen[r.platform]!==firmwareReleaseKey(r)):releases;
    if(firmwareUnseen.length){const key=firmwareUnseen.map(firmwareReleaseKey).join('~');if(key!==firmwareToastKey){firmwareToastKey=key;toast('New Apple firmware update: '+firmwareUnseen.map(r=>r.platform+' '+r.version).join(', '))}}
  }catch(error){firmwareError=error?.message||'Could not check the Apple firmware feed.'}
  if(!$('modal').open&&(current==='Dashboard'||current==='Update resources'))render();
}
function markFirmwareSeen(){
  const seen={};for(const r of firmwareFeed?.releases||[])seen[r.platform]=firmwareReleaseKey(r);
  try{localStorage.setItem(firmwareSeenKey,JSON.stringify(seen))}catch{}
  firmwareUnseen=[];firmwareToastKey='';render();toast('Firmware updates marked as seen');
}
function firmwarePanel(compact=false){
  if(!firmwareFeed)return el('section',{class:'panel firmware-panel'},el('div',{class:'panel-head'},el('h2',{},'Apple firmware updates'),badge('Checking')),el('p',{class:'muted'},firmwareError||'Checking the live Device Desk release feed…'),el('div',{class:'form-actions'},btn('Check now',refreshFirmwareFeed,'ghost')));
  const rows=firmwareFeed.releases.map(r=>el('div',{class:'firmware-release'},el('div',{class:'firmware-release-main'},el('strong',{},r.platform),el('span',{class:'firmware-version'},r.version),el('small',{},[r.build?'Build '+r.build:null,r.postingDate?'Released '+r.postingDate:null,r.supportedDeviceCount?`${r.supportedDeviceCount} supported device models`:null].filter(Boolean).join(' · '))),firmwareUnseen.some(n=>n.platform===r.platform)?badge('New update'):badge('Latest')));
  const checkedAt=firmwareFeed.checkedAt?new Date(firmwareFeed.checkedAt).toLocaleString():'—';
  return el('section',{class:'panel firmware-panel'+(firmwareUnseen.length?' firmware-new':'' )},el('div',{class:'panel-head'},el('div',{},el('h2',{},'Apple firmware updates'),el('p',{class:'muted'},'Latest public iOS and iPadOS releases')),firmwareUnseen.length?badge('Update available'):badge('Live feed')),
    el('div',{class:'firmware-releases'},rows),el('div',{class:'firmware-footer'},el('small',{class:'muted'},'Cloud checked '+checkedAt+' · '+(firmwareFeed.source||'IPSW.me')),el('div',{class:'actions'},firmwareUnseen.length?btn('Mark as seen',markFirmwareSeen,'ghost'):null,compact?btn('View update details',()=>navigate('Update resources'),'ghost'):btn('Check now',refreshFirmwareFeed,'ghost'))));
}
function dashboard(){
  const active=state.jobs.filter(j=>!['Collected','Ready','Not available','Cancelled'].includes(j.status));
  const ready=state.jobs.filter(j=>j.status==='Ready'),overdue=active.filter(j=>serviceTiming(j).tone==='approval');
  const month=today().slice(0,7),revenue=state.invoices.filter(i=>i.paid&&i.paidDate?.startsWith(month)&&i.currency===state.settings.currency).reduce((a,i)=>a+total(i.lines),0);
  const summary=(label,value,caption,theme,action)=>el('button',{type:'button',class:'desk-stat '+theme,onclick:action},
    el('span',{class:'desk-stat-label'},label),el('strong',{},value),el('small',{},caption));
  const welcome=el('section',{class:'desk-welcome'},el('div',{class:'desk-welcome-copy'},el('div',{class:'eyebrow'},'softwaresoft · Service workspace'),
    el('h1',{},'Device Desk'),el('p',{},'Manage device intake, service receipts and client progress.')),
    el('div',{class:'desk-welcome-actions'},btn('+ New intake',()=>jobForm(),'desk-primary'),btn('Issue receipt',()=>jobActionPicker('outcome'),'desk-secondary')));
  const stats=el('section',{class:'desk-stats','aria-label':'Service overview'},
    summary('Active jobs',active.length,'View work in progress','',()=>navigate('Repair jobs','Active')),
    summary('Ready for pickup',ready.length,'View completed devices','good',()=>navigate('Repair jobs','Ready')),
    summary('Waiting for approval',overdue.length,'Time limit reached','attention',()=>navigate('Repair jobs','Overdue')),
    summary('Paid this month',money(revenue),'View invoices','',()=>navigate('Invoices')));
  stats.children[2].dataset.overdueCount='true';
  const shortcutItems=[
      ['New intake','Register a device and sign its receipt',()=>jobForm(),'Repair jobs'],
      ['Issue receipt','Record an outcome for a job',()=>jobActionPicker('outcome'),'Services'],
      ['Client updates','Share a progress message',()=>jobActionPicker('update'),'Collection log'],
      ['Invoices','Create or view service bills',()=>navigate('Invoices'),'Invoices']
    ];
  const shortcuts=el('section',{class:'desk-section'},el('div',{class:'desk-section-head'},el('div',{},el('div',{class:'eyebrow'},'Actions'),el('h2',{},'Quick actions'))),
    el('div',{class:'desk-shortcuts'},shortcutItems.map(([label,desc,action,ico])=>el('button',{type:'button',class:'desk-shortcut',onclick:action},icon(ico),el('span',{},el('strong',{},label),el('small',{},desc))))));
  const recent=[...state.jobs].reverse().sort((a,b)=>Number(serviceTiming(b).tone==='approval')-Number(serviceTiming(a).tone==='approval')).slice(0,4);
  const work=el('section',{class:'desk-section'},el('div',{class:'desk-section-head'},el('div',{},el('div',{class:'eyebrow'},'Job register'),el('h2',{},'Recent service activity')),
    btn('All jobs',()=>navigate('Repair jobs'),'ghost')),recent.length?jobCards(recent,true):empty('No repair jobs yet','Start a new intake to track a device.',btn('+ New intake',()=>jobForm())));
  return el('div',{class:'desk-dashboard'},welcome,stats,shortcuts,work,el('div',{class:'desk-feed'},firmwarePanel(true)));
}
function jobServiceLabel(job){const type=job.serviceType&&job.serviceType!=='Other / custom service'?job.serviceType:'';return [type,job.issue].filter(Boolean).join(' — ')||'Service'}
function jobForm(job,service=''){
  const j=job||{customer:'',contact:'',model:'',serviceType:service||'',issue:'',status:'Received',date:today(),notes:'',labor:0,deposit:0};
  const intakePhoto=photoPicker(j.intakePhoto||'','Phone photo at intake');
  const fields=[field('Customer name','customer',j.customer,'text',{required:true}),field('WhatsApp number','contact',j.contact,'tel',{required:true}),
    field('Device model / code','model',j.model,'text',{required:true}),field('Service type','serviceType',job?(j.serviceType||'Other / custom service'):(j.serviceType||service||''),'select',{required:true,options:[{value:'',label:'Choose a service'},...serviceTypes]}),field('Status','status',j.status,'select',{options:statuses}),
    field('Received date','date',j.date,'date',{required:true}),field('Target turnaround (hours)','durationHours',Number(j.serviceDurationMinutes||60)/60,'number',{required:true,min:.25,step:.25}),field('Agreed amount','labor',j.labor,'number',{required:true}),
    field('Deposit received','deposit',j.deposit||0,'number',{required:true}),
    field('Service details / client request','issue',j.issue,'textarea',{required:true,full:true}),field('Internal notes','notes',j.notes,'textarea',{full:true}),intakePhoto.node];
  openModal(job?'Edit repair job':'New repair job',form(fields,d=>{
    if(intakePhoto.busy){toast('Wait for the photo to finish loading.');return}
    const durationHours=Number(d.durationHours);
    if(!Number.isFinite(durationHours)||durationHours<.25){toast('Set a target time of at least 0.25 hours.');return}
    const savedAt=new Date().toISOString(),history=[...(j.statusHistory||[{status:j.status||'Received',date:j.date||today(),at:j.processingStartedAt||savedAt}])];
    if(history.at(-1)?.status!==d.status)history.push({status:d.status,date:today(),at:savedAt});
    const record={...j,...d,intakePhoto:intakePhoto.value,labor:number(d.labor),deposit:number(d.deposit),serviceDurationMinutes:Math.round(durationHours*60),processingStartedAt:j.processingStartedAt||savedAt,statusHistory:history,clientUpdates:j.clientUpdates||[],clientViewEnabled:j.clientViewEnabled===true,clientViewViews:Number(j.clientViewViews)||0,id:job?.id||uid()};
    if(!Number.isFinite(record.labor)||record.labor<=0||!Number.isFinite(record.deposit)||record.deposit>record.labor){toast('Enter an agreed amount above zero and a deposit no greater than it.');return}
    if(job&&state.invoices.some(i=>i.jobId===job.id)&&['customer','contact','model','issue','labor','deposit','serviceType'].some(k=>(k!=='serviceType'||j.serviceType!==undefined)&&record[k]!==j[k]&&!(k==='deposit'&&!j[k]&&!record[k]))){
      toast('This job already has an invoice. Only status and internal notes can be changed.');return;
    }
    const commit=()=>{
      const previous=state.jobs.slice();
      if(job)state.jobs=state.jobs.map(x=>x.id===job.id?record:x);else state.jobs.push(record);
      if(!save()){state.jobs=previous;toast('Could not save. Browser storage may be full. Export a backup or remove an unused photo.');return}
      closeModal();render();toast('Service receipt saved');
      receiptDetail(record);
    };
    const changed=!job?.signature||['customer','contact','model','serviceType','issue','labor','deposit'].some(k=>record[k]!==j[k]);
    if(changed){
      record.receiptNumber=j.receiptNumber||nextReceiptNumber();
      signReceipt(record,commit,()=>jobForm(job));
    }else commit();
  },'Review and sign'));
}
function servicesView(){
  const groups=serviceGroups.map(group=>panel(group.name,el('div',{class:'quick-grid'},group.items.map(([name,description])=>el('div',{class:'quick-card service-tile'},icon('Services'),el('strong',{},name),el('small',{},description),btn('Start this service',()=>name==='Instant remote service'?(canClientSection()?navigate('Client section'):toast('Ask the administrator for client-section access.')):jobForm(null,name),'subtle'))))));
  const custom=el('div',{class:'quick-card service-tile'},icon('Services'),el('strong',{},'Other / custom service'),el('small',{},'Describe any service you provide and set its price on the job.'),btn('Start custom service',()=>jobForm(null,'Other / custom service'),'subtle'));
  return el('div',{},heading('Services','Choose the service first, then register the client, device, price and signed receipt.',btn('+ Custom service',()=>jobForm(null,'Other / custom service'))),
    el('div',{class:'notice'},'Each service opens the upgraded job form with the service selected. You can still set the amount, deposit, device, client, photos, notes and status.'),...groups,panel('More services',el('div',{class:'quick-grid'},custom)));
}
function photoPicker(initial='',label='Phone photo'){
  let value=initial,busy=false,generation=0;
  const preview=el('div',{class:'photo-preview'}),error=el('p',{class:'muted',role:'status'});
  const choose=el('input',{type:'file',accept:'image/*','aria-label':label+' — choose image'});
  const camera=el('input',{type:'file',accept:'image/*',capture:'environment','aria-label':label+' — take photo'});
  function draw(){preview.replaceChildren(...(value?[el('img',{src:value,alt:label}),btn('Remove photo',()=>{generation++;busy=false;value='';choose.value='';camera.value='';draw()},'ghost')]:[]))}
  async function load(e){
    const file=e.target.files?.[0];if(!file)return;
    const current=++generation;busy=true;error.textContent='Loading photo…';
    try{
      if(!file.type.startsWith('image/')||file.size>12*1024*1024)throw Error('Choose an image under 12 MB.');
      const photo=await resizePhoto(file);
      if(current!==generation)return;
      value=photo;error.textContent='Photo added.';draw();
    }catch(err){if(current===generation)error.textContent=err.message||'Could not read this photo.'}
    finally{if(current===generation)busy=false;e.target.value=''}
  }
  choose.onchange=load;camera.onchange=load;draw();
  const node=el('div',{class:'field full photo-field'},el('strong',{},label),
    el('label',{},'Choose image',choose),el('label',{},'Take photo',camera),preview,error);
  return {node,get value(){return value},get busy(){return busy}};
}
async function resizePhoto(file){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('This image format could not be opened. Try JPEG or PNG.'));image.src=url});
    const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Could not process the photo.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.72);
  }finally{URL.revokeObjectURL(url)}
}
function downloadPhoto(data,name){
  const a=el('a',{href:data,download:name+'.jpg'});document.body.append(a);a.click();a.remove();
}
async function sharePhoto(data,name){
  try{
    const bytes=Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0));
    const file=new File([bytes],name+'.jpg',{type:'image/jpeg'});
    if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}
  }catch(e){if(e.name==='AbortError')return}
  downloadPhoto(data,name);
}
function nextReceiptNumber(){
  const prefix='REC-'+today().slice(0,4)+'-',used=new Set(state.jobs.map(j=>j.receiptNumber));
  let n=1;while(used.has(prefix+String(n).padStart(4,'0')))n++;
  return prefix+String(n).padStart(4,'0');
}
function drawSignature(canvas,strokes){
  const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle='#183b2a';ctx.lineWidth=2.5;ctx.lineCap='round';ctx.lineJoin='round';
  for(const stroke of strokes){if(!stroke.length)continue;ctx.beginPath();ctx.moveTo(stroke[0][0]*canvas.width,stroke[0][1]*canvas.height);
    if(stroke.length===1)ctx.lineTo(stroke[0][0]*canvas.width+.1,stroke[0][1]*canvas.height+.1);
    for(const [x,y] of stroke.slice(1))ctx.lineTo(x*canvas.width,y*canvas.height);ctx.stroke()}
}
function signReceipt(record,commit,back){
  const strokes=[],canvas=el('canvas',{width:600,height:180,class:'signature-pad','aria-label':'Client signature area'});
  const consent=el('input',{type:'checkbox','aria-label':'Confirm ownership and authorization'});
  let active=null,pointer=null;
  const point=e=>{const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]};
  canvas.addEventListener('pointerdown',e=>{if(active)return;e.preventDefault();pointer=e.pointerId;canvas.setPointerCapture(pointer);active=[point(e)];strokes.push(active);drawSignature(canvas,strokes)});
  canvas.addEventListener('pointermove',e=>{if(!active||e.pointerId!==pointer)return;active.push(point(e));drawSignature(canvas,strokes)});
  const finish=e=>{if(e.pointerId===pointer){active=null;pointer=null}};
  canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);
  const error=el('p',{class:'muted',role:'alert'});
  openModal('Client signature',el('div',{},el('p',{class:'notice'},record.customer+' · '+record.model+' · '+jobServiceLabel(record)+' · Agreed '+money(record.labor)+' · Deposit '+money(record.deposit)),
    el('p',{class:'muted'},'Ask the client to review the service, amount and declaration before signing.'),
    el('div',{class:'consent-box'},el('label',{},consent,el('span',{},authorizationStatement))),
    canvas,error,el('div',{class:'form-actions'},btn('Back',back,'ghost'),btn('Clear',()=>{strokes.length=0;active=null;drawSignature(canvas,strokes)},'ghost'),
      btn('Save signed receipt',()=>{if(!consent.checked){error.textContent='The client must confirm the ownership and authorization statement.';return}
        if(!strokes.some(s=>s.length>1)){error.textContent='A client signature is required.';return}
        record.authorization=authorizationStatement;record.signature=strokes.map(s=>s.map(p=>[...p]));record.signedAt=today();record.receiptCurrency=state.settings.currency;commit()}))));
}
function receiptDetail(j){
  const currency=j.receiptCurrency||state.settings.currency,deposit=j.deposit||0;
  const sheet=el('section',{class:'invoice-sheet'},el('h2',{},state.settings.business),el('p',{},'Service receipt '+(j.receiptNumber||'Legacy record')),
    el('hr'),el('p',{},'Client · '+j.customer),el('p',{},'WhatsApp · '+(j.contact||'—')),el('p',{},'Device · '+j.model),
    el('p',{},'Requested service · '+jobServiceLabel(j)),el('p',{},'Received · '+j.date),el('p',{},'Status · '+j.status),
    el('p',{},'Agreed amount · '+invoiceMoney(j.labor,currency)),el('p',{},'Deposit · '+invoiceMoney(deposit,currency)),
    el('p',{},'Balance · '+invoiceMoney(Math.max(0,j.labor-deposit),currency)));
  if(j.authorization)sheet.append(el('p',{},'Ownership and authorization'),el('p',{},j.authorization));
  if(j.intakePhoto)sheet.append(el('p',{},'Phone condition at intake'),el('img',{class:'receipt-photo',src:j.intakePhoto,alt:'Phone condition at intake'}));
  if(j.signature?.length){const canvas=el('canvas',{width:600,height:180,class:'signature-display'});drawSignature(canvas,j.signature);sheet.append(el('p',{},'Client signature · '+(j.signedAt||'')),canvas)}
  openModal('Service receipt',el('div',{},sheet,el('div',{class:'receipt-actions'},
    btn('Send on WhatsApp',()=>shareReceipt(j),'desk-primary'),btn('Issue outcome',()=>issueOutcome(j),'subtle'),
    btn('Print / PDF',()=>window.print(),'ghost'),btn('More actions',()=>jobActionMenu(j),'ghost'),
    j.intakePhoto?btn('Save intake photo',()=>downloadPhoto(j.intakePhoto,'intake-'+(j.receiptNumber||j.id)),'ghost'):null)));
}
function receiptWhatsAppText(j){
  const currency=j.receiptCurrency||state.settings.currency,deposit=j.deposit||0;
  return [state.settings.business,'Service receipt '+(j.receiptNumber||''),'Date: '+(j.date||''),
    'Client: '+(j.customer||''),'Device: '+(j.model||''),'Service: '+jobServiceLabel(j),
    'Agreed amount: '+invoiceMoney(j.labor,currency),'Deposit: '+invoiceMoney(deposit,currency),
    'Balance: '+invoiceMoney(Math.max(0,j.labor-deposit),currency),'Status: '+(j.status||'')].join('\n');
}
const clientViewLimit=10;
function canClientSection(){return Boolean(workspaceSync?.can('client-section'))}
function clientViewEnabled(j){return j.clientViewEnabled===true}
function enabledClientViewCount(){return state.jobs.filter(clientViewEnabled).length}
const publicClientPage='https://bbilltinemasa-netizen.github.io/softwaresoft-device-desk/client.html';
const legacyJobId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
function clientViewUrl(j){if(!j.clientPortalToken)throw Error('Connect the online client view first.');const url=new URL(publicClientPage);url.hash='token='+j.clientPortalToken;return url.href}
function clientSnapshotUrl(j){
  const data=clientPortalPayload(j);data.snapshotAt=new Date().toISOString();data.outcomes=data.outcomes.map(({status,message,date})=>({status,message,date}));
  data.statusHistory=data.statusHistory.slice(-8);data.clientUpdates=data.clientUpdates.slice(-5);data.outcomes=data.outcomes.slice(-3);
  const encode=value=>btoa(Array.from(new TextEncoder().encode(JSON.stringify(value)),byte=>String.fromCharCode(byte)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  let encoded=encode(data);
  while(encoded.length>6500&&data.clientUpdates.length){data.clientUpdates.shift();encoded=encode(data)}
  while(encoded.length>6500&&data.statusHistory.length>1){data.statusHistory.shift();encoded=encode(data)}
  if(encoded.length>6500){toast('This update is too long for a link. Shorten the service reason or outcome message.');return ''}
  const url=new URL(publicClientPage);url.hash='snapshot='+encoded;return url.href;
}
function shareClientSnapshot(j){
  const link=clientSnapshotUrl(j);if(!link)return;
  openWhatsAppShare({title:'Share progress snapshot',number:j.contact||'',message:'Hello '+(j.customer||'')+', here is your '+(j.model||'device')+' service progress update. This page shows the status when this link was created. '+link});
}
function clientLinkOptions(j){
  const snapshot=clientSnapshotUrl(j);
  openModal('Client progress link',el('div',{class:'share-panel'},el('p',{class:'notice'},'Live tracking needs the staff cloud sync key saved in Settings on this browser.'),
    el('p',{class:'muted'},'Save your existing staff sync key in Settings, then open Client tracking for this job to connect and verify its private link.'),
    el('p',{class:'muted'},'A snapshot opens on the client’s phone. It stays as shared and cannot be switched off after sending. Send a new snapshot when the job changes.'),
    el('p',{class:'muted'},'Anyone with the snapshot link can read its included details. Photos are excluded.'),
    el('div',{class:'share-actions'},snapshot?el('a',{class:'linkbutton',href:snapshot,target:'_blank',rel:'noopener noreferrer'},'Preview snapshot'):null,btn('Share snapshot on WhatsApp',()=>shareClientSnapshot(j),'share-primary'),btn('Set up live links',()=>{closeModal();navigate('Settings')},'ghost'))));
}
function newPortalToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function clientPortalPayload(j){return {business:state.settings.business||'softwaresoft',currency:j.receiptCurrency||state.settings.currency||'XAF',customer:j.customer||'',model:j.model||'',serviceType:j.serviceType||'',issue:j.issue||'',receiptNumber:j.receiptNumber||'',date:j.date||'',status:j.status||'Received',labor:number(j.labor),deposit:number(j.deposit),receiptCurrency:j.receiptCurrency||state.settings.currency||'XAF',serviceDurationMinutes:number(j.serviceDurationMinutes),processingStartedAt:j.processingStartedAt||'',statusHistory:(j.statusHistory||[]).map(x=>({status:x.status||'',date:x.date||'',at:x.at||''})),clientUpdates:(j.clientUpdates||[]).map(x=>({message:x.message||'',date:x.date||'',at:x.at||''})),outcomes:(j.outcomes||[]).filter(x=>!x.superseded).map(x=>({status:x.status||'',message:x.message||'',date:x.date||'',photo:x.photo||''}))}}
async function portalRequest(body){
  if(body.action==='sync'){
    if(!workspaceSync)throw Error('Staff access is unavailable.');
    return workspaceSync.staffAction('portal-sync',{body});
  }
  if(!portalConfig.endpoint||!portalConfig.publishableKey)throw Error('Client portal project settings are missing.');
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(portalConfig.endpoint,{method:'POST',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json','apikey':portalConfig.publishableKey},body:JSON.stringify(body)});
    let data={};try{data=await response.json()}catch{}if(!response.ok){const error=Error(data.code==='NOT_FOUND'?'The live client portal function has not been deployed yet.':data.error||'Cloud portal request failed.');error.status=response.status;throw error}return data;
  }catch(e){if(e.name==='AbortError')throw Error('Cloud connection timed out. Check the internet and try again.');throw e}finally{clearTimeout(timeout)}
}
async function refreshPortalCounts(){
  if(!adminUnlocked||!workspaceSync?.can('client-section')||document.visibilityState==='hidden')return;
  let changed=false,retry=false;
  for(const j of state.jobs.filter(clientViewEnabled)){
    if(!j.clientPortalToken){retry=true;continue}
    try{
      const data=await portalRequest({action:'poll',token:j.clientPortalToken});
      if(!data.enabled){setPortalConnection(j,'paused','Cloud view paused','Reconnect explicitly to enable this view again.');continue}
      if(portalConnections.get(j.id)?.state==='error')retry=true;
      setPortalConnection(j,'live','Live connected');
      const count=Number(data.viewCount)||0;if(j.clientViewViews!==count){j.clientViewViews=count;changed=true}
      for(const label of document.querySelectorAll('[data-portal-count]'))if(label.getAttribute('data-portal-count')===j.id)label.textContent=count+' views';
    }catch(error){setPortalConnection(j,'error','Live sync failed',error.message);if(error.status===404)retry=true}
  }
  if(changed){try{localStorage.setItem(storageKey,JSON.stringify(state))}catch{}}
  if(retry)queuePortalSync();
}
let portalLastError='';
function portalConnection(j){
  if(!clientViewEnabled(j))return {state:'off',label:'Client view off'};
  if(!workspaceSync?.can('client-section'))return {state:'setup',label:'Staff permission needed'};
  return portalConnections.get(j.id)||{state:'checking',label:'Checking live connection…'};
}
function setPortalConnection(j,stateName,label,error=''){
  portalConnections.set(j.id,{state:stateName,label,error});
  for(const n of document.querySelectorAll('[data-portal-status]'))if(n.dataset.portalStatus===j.id){n.textContent=label;n.dataset.state=stateName;n.title=error||label}
}
async function syncClientPortal(j,enabled=clientViewEnabled(j),quiet=false){
  if(!workspaceSync?.can('jobs')||!workspaceSync?.can('client-section')){portalLastError='Administrator permission to manage jobs is required.';setPortalConnection(j,'setup','Staff permission needed',portalLastError);if(!quiet)toast(portalLastError);return false}
  const previous=portalWrites.get(j.id)||Promise.resolve();
  const task=previous.catch(()=>{}).then(async()=>{
    setPortalConnection(j,'checking','Connecting to cloud…');
    try{
      const token=j.clientPortalToken||newPortalToken();
      const data=await portalRequest({action:'sync',token,enabled,payload:clientPortalPayload(j),legacyId:legacyJobId(j.id)?j.id.toLowerCase():undefined});
      if(data.enabled!==enabled)throw Error('The cloud did not confirm this view.');
      j.clientPortalToken=token;j.clientViewViews=Number(data.viewCount)||0;
      try{localStorage.setItem(storageKey,JSON.stringify(state))}catch{}
      workspaceSync?.schedule();
      setPortalConnection(j,enabled?'live':'off',enabled?'Live connected':'Client view off');return true;
    }catch(error){portalLastError=error.message||'Could not sync this client view.';setPortalConnection(j,'error','Live sync failed',portalLastError);if(!quiet)toast(portalLastError);return false}
  });
  portalWrites.set(j.id,task);try{return await task}finally{if(portalWrites.get(j.id)===task)portalWrites.delete(j.id)}
}
function queuePortalSync(){
  if(workspaceSync&&!workspaceReady&&['syncing','conflict','waiting'].includes(workspaceSync.getStatus().state))return;
  if(!adminUnlocked||!workspaceSync?.can('client-section')||!workspaceSync?.can('jobs')||!state.jobs.some(clientViewEnabled))return;
  if(portalSyncBusy){portalSyncPending=true;return}clearTimeout(portalSyncTimer);
  portalSyncTimer=setTimeout(async()=>{if(!adminUnlocked)return;portalSyncBusy=true;
    try{for(const j of state.jobs.filter(clientViewEnabled)){
      if(!adminUnlocked)break;if(!clientViewEnabled(j))continue;
      if(j.clientPortalToken){try{const remote=await portalRequest({action:'poll',token:j.clientPortalToken});
        if(!remote.enabled){setPortalConnection(j,'paused','Cloud view paused','Reconnect explicitly to enable this view again.');continue}
      }catch(error){if(error.status!==404){setPortalConnection(j,'error','Live sync failed',error.message);continue}}}
      if(clientViewEnabled(j))await syncClientPortal(j,true,true);
    }}
    finally{portalSyncBusy=false;if(portalSyncPending){portalSyncPending=false;queuePortalSync()}}},900);
}
async function verifiedClientLink(j){
  if(!await syncClientPortal(j,true,true))throw Error(portalConnections.get(j.id)?.error||portalLastError||'Could not sync the client page.');
  const result=await portalRequest({action:'poll',token:j.clientPortalToken});
  if(!result.enabled||!result.job||result.job.model!==j.model||(j.receiptNumber&&result.job.receiptNumber!==j.receiptNumber))throw Error('The online page could not be verified. Please try again.');
  return clientViewUrl(j);
}
function clientConnectionError(error){
  openModal('Client tracking could not connect',el('div',{class:'share-panel'},el('p',{class:'notice'},error.message||'Could not verify the online client page.'),
    el('p',{class:'muted'},'No tracking link was shared. In Settings, verify the staff cloud sync key using the existing key from your setup PC. Your administrator password is separate.'),
    el('div',{class:'form-actions'},btn('Settings',()=>{closeModal();navigate('Settings')},'ghost'),btn('Close',closeModal,'subtle'))));
}
async function openClientView(j){
  if(!canClientSection()){toast('Administrator permission for the client section is required.');return}
  if(!clientViewEnabled(j)){toast('Enable this client view first.');return}
  try{const link=await verifiedClientLink(j);save();openModal('Client progress page',el('div',{},el('p',{class:'muted'},'Open the verified private page for this device.'),el('a',{class:'linkbutton',href:link,target:'_blank',rel:'noopener noreferrer'},'Open private page')));render()}catch(error){clientConnectionError(error)}
}
async function shareClientView(j){
  if(!canClientSection()){toast('Administrator permission for the client section is required.');return}
  if(!clientViewEnabled(j)){toast('Enable this client view first.');return}
  try{const link=await verifiedClientLink(j);save();openWhatsAppShare({title:'Share client progress link',number:j.contact||'',trackingUrl:link,message:'Hello '+(j.customer||'')+', your private '+(j.model||'device')+' service progress page is ready. Open this link to follow updates: '+link});render()}catch(error){clientConnectionError(error)}
}
async function shareOrEnableClientTracking(j){
  if(!canClientSection()){toast('Administrator permission for the client section is required.');return}
  if(!workspaceSync?.can('jobs')){toast('Administrator permission to manage jobs is required.');return}
  const wasEnabled=clientViewEnabled(j);
  if(!wasEnabled&&workspaceSync?.getAccess().role!=='owner'){toast('Ask the administrator to authorize this client link.');return}
  if(!wasEnabled&&enabledClientViewCount()>=clientViewLimit){toast('All 10 client views are in use. Turn off another view first.');return}
  try{
    const link=await verifiedClientLink(j);
    j.clientViewEnabled=true;
    if(!save()){toast('Could not save the client tracking link in this browser.');return}
    openWhatsAppShare({title:'Send client progress link',number:j.contact||'',trackingUrl:link,message:'Hello '+(j.customer||'')+', you can follow the progress of your '+(j.model||'device')+' service using your private link: '+link});
    render();
  }catch(error){clientConnectionError(error)}
}
async function toggleClientView(j){
  if(workspaceSync?.getAccess().role!=='owner'){toast('Only the administrator can change client access.');return}
  if(!canClientSection()){toast('Administrator permission for the client section is required.');return}
  const previous=j.clientViewEnabled,next=!clientViewEnabled(j);
  if(next&&enabledClientViewCount()>=clientViewLimit){toast('Client view limit reached: turn off another client view before enabling this one.');return}
  if(!workspaceSync?.can('jobs')&&(next||j.clientPortalToken)){toast('Administrator permission to manage jobs is required.');return}
  if(next){try{await verifiedClientLink(j)}catch(error){clientConnectionError(error);return}}
  else if(j.clientPortalToken&&!await syncClientPortal(j,false))return;
  j.clientViewEnabled=next;if(!save()){j.clientViewEnabled=previous;toast('Could not update client view access.');return}
  if($('modal').open)closeModal();render();toast(next?'Live client view connected':'Client view turned off');
}
function clientUpdateForm(j){
  if(!canClientSection()){toast('Administrator permission for the client section is required.');return}
  const message=el('textarea',{maxlength:1200,placeholder:'Write a clear update for this client, such as parts ordered or current service progress.'}),error=el('p',{class:'muted',role:'alert'});
  const f=el('form',{},el('p',{class:'notice'},j.customer+' · '+j.model+' · '+jobServiceLabel(j)),el('div',{class:'field'},el('label',{},'Message for client',message)),el('p',{class:'muted'},'The update appears in this job’s local client view and opens a WhatsApp message for you to send.'),error,el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),el('button',{type:'submit'},'Save and open WhatsApp')));
  f.onsubmit=e=>{e.preventDefault();const text=message.value.trim();if(!text){error.textContent='Enter an update for the client.';return}const old=j.clientUpdates||[],entry={message:text,date:today(),at:new Date().toISOString()};j.clientUpdates=[...old,entry];if(!save()){j.clientUpdates=old;error.textContent='Could not save this update in the browser.';return}render();openWhatsAppShare({title:'Share client update',number:j.contact||'',message:'Hello '+j.customer+',\n\nDevice Desk update for '+j.model+'\nService: '+jobServiceLabel(j)+'\nCurrent status: '+j.status+'\n\n'+text+'\n\nReceipt: '+(j.receiptNumber||'—')})};
  openModal('Send client update',f);
}
function updateServiceProgress(j){
  const activeStatuses=['Received','Diagnosing','Awaiting parts','In repair','Pending'];
  const status=el('select',{'aria-label':'Current service stage'},activeStatuses.map(v=>el('option',{value:v},v)));
  status.value=activeStatuses.includes(j.status)?j.status:'In repair';
  const message=el('textarea',{maxlength:1200,placeholder:'Optional update the client can read'}),error=el('p',{class:'muted',role:'alert'});
  const submit=el('button',{type:'submit'},'Save progress');
  const form=el('form',{},el('p',{class:'notice'},j.model+' · '+j.customer),
    el('div',{class:'field'},el('label',{},'Current stage',status)),
    el('div',{class:'field'},el('label',{},'Message for client (optional)',message)),
    el('p',{class:'muted'},'Enabled live client links refresh automatically after the desk syncs this update.'),error,
    el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),submit));
  form.onsubmit=async e=>{
    e.preventDefault();submit.disabled=true;
    const previous={status:j.status,history:j.statusHistory,updates:j.clientUpdates},at=new Date().toISOString();
    if(j.status!==status.value){j.status=status.value;j.statusHistory=[...(j.statusHistory||[]),{status:j.status,date:today(),at}]}
    if(message.value.trim())j.clientUpdates=[...(j.clientUpdates||[]),{message:message.value.trim(),date:today(),at}];
    if(!save()){j.status=previous.status;j.statusHistory=previous.history;j.clientUpdates=previous.updates;submit.disabled=false;error.textContent='Could not save the progress update.';return}
    const synced=!clientViewEnabled(j)||Boolean(workspaceSync?.can('jobs')&&await syncClientPortal(j,true,true));
    closeModal();render();toast(synced?'Service progress saved':'Saved on this browser. Live client sync needs attention.');
  };
  openModal('Update service progress',form);
}
async function acceptService(j){
  if(finishedStatuses.includes(j.status)){toast('This job already has a final outcome.');return}
  if(j.status==='In repair'){toast('This service is already in repair.');return}
  const previous={status:j.status,history:j.statusHistory},at=new Date().toISOString();
  j.status='In repair';j.statusHistory=[...(j.statusHistory||[]),{status:'In repair',date:today(),at}];
  if(!save()){j.status=previous.status;j.statusHistory=previous.history;return}
  const synced=!clientViewEnabled(j)||Boolean(workspaceSync?.can('jobs')&&await syncClientPortal(j,true,true));
  if($('modal').open)closeModal();render();toast(synced?'Service accepted and marked in repair':'Accepted locally. Live client sync needs attention.');
}
function whatsappDigits(value){
  const raw=String(value||'').trim(),digits=raw.replace(/[\s()+.-]/g,'');
  return raw&&/^[\d\s()+.-]+$/.test(raw)&&/^\d{8,15}$/.test(digits)&&!digits.startsWith('0')?digits:'';
}
function openReceiptWhatsApp(j,digits){
  window.open('https://wa.me/'+digits+'?text='+encodeURIComponent(receiptWhatsAppText(j)),'_blank','noopener,noreferrer');
}
// Draw the same minimal brand mark in exported PNG receipts and promotions.
function drawSoftwaresoftMark(ctx,x,y,size){
  ctx.save();ctx.translate(x,y);ctx.scale(size/128,size/128);
  ctx.fillStyle='#f9f5ef';ctx.beginPath();ctx.roundRect(0,0,128,128,27);ctx.fill();
  ctx.translate(23,21);ctx.scale(.22,.22);ctx.translate(-440,-320);
  ctx.fillStyle='#00613e';
  ctx.fill(new Path2D('M794 335 H600 C521 335 458 399 458 474 C458 531 497 570 555 575 H644 C668 575 685 560 685 544 C685 535 680 527 671 522 H729 C766 522 794 493 794 454 Z M458 707 H680 C745 707 795 658 795 596 C795 555 767 526 728 526 H716 C728 537 735 551 735 568 C735 602 707 627 668 627 H552 C536 627 523 617 520 601 C506 586 495 577 482 577 C468 586 458 601 458 621 Z'));
  ctx.strokeStyle='#f9f5ef';ctx.lineWidth=25;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.stroke(new Path2D('M708 432 H602 C575 432 552 451 552 480 C552 506 570 523 600 523 H660 C698 523 718 544 718 567 C718 596 695 614 666 614 H551'));
  ctx.fillStyle='#f9f5ef';ctx.beginPath();ctx.arc(708,432,34,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(551,618,33,0,Math.PI*2);ctx.fill();ctx.restore();
}
function receiptImageBlob(j){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)return Promise.reject(new Error('Image canvas is unavailable.'));
  const chosen=promoDesignFor(j.receiptDesign||'emerald-signature'),accents={emerald:'#42d98a',ocean:'#68b7ff',sunset:'#ff9878',violet:'#c5a0ff',ivory:'#17633f'},accent=accents[chosen.palette]||accents.emerald;
  const width=1200,pad=82,inner=width-pad*2,hasPhoto=Boolean(j.intakePhoto),hasSignature=Boolean(j.signature?.length);canvas.width=width;canvas.height=1540+(hasPhoto?390:0)+(hasSignature?220:0);
  ctx.fillStyle='#edf2ee';ctx.fillRect(0,0,width,canvas.height);const round=(x,y,w,h,r,color)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=color;ctx.fill()};
  round(35,32,width-70,canvas.height-64,28,'#fff');const header=chosen.palette==='ocean'?'#10243b':chosen.palette==='sunset'?'#3d2025':chosen.palette==='violet'?'#2c1c45':'#153923';round(35,32,width-70,230,28,header);ctx.fillStyle=header;ctx.fillRect(35,150,width-70,112);if(chosen.layout==='editorial')round(35,32,20,canvas.height-64,10,accent);if(chosen.layout==='spotlight'){ctx.globalAlpha=.16;ctx.fillStyle=accent;ctx.beginPath();ctx.arc(width-120,160,150,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1}
  drawSoftwaresoftMark(ctx,pad,60,68);ctx.fillStyle='#effaf2';ctx.font='700 46px Segoe UI,Arial';ctx.fillText(state.settings.business||'softwaresoft',pad+82,106);
  ctx.fillStyle='#b9d8c3';ctx.font='600 22px Segoe UI,Arial';ctx.fillText('INCORPORATED | SYSTEMS',pad+82,148);ctx.fillStyle='#dce9df';ctx.font='600 20px Segoe UI,Arial';ctx.fillText('DEVICE DESK · SERVICE INTAKE',pad,215);
  ctx.fillStyle='#184f32';ctx.font='700 38px Segoe UI,Arial';ctx.fillText('Service intake receipt',pad,338);
  const rows=[['Receipt',j.receiptNumber||'—'],['Date received',j.date||today()],['Client',j.customer||'—'],['Device',j.model||'—'],['Requested service',jobServiceLabel(j)],['Agreed amount',invoiceMoney(j.labor,j.receiptCurrency||state.settings.currency)],['Deposit',invoiceMoney(j.deposit||0,j.receiptCurrency||state.settings.currency)],['Balance',invoiceMoney(Math.max(0,(j.labor||0)-(j.deposit||0)),j.receiptCurrency||state.settings.currency)],['Status',j.status||'Received']];let y=400;
  for(const [label,value] of rows){ctx.fillStyle='#718077';ctx.font='600 19px Segoe UI,Arial';ctx.fillText(label.toUpperCase(),pad,y);ctx.fillStyle='#1e2b22';ctx.font='600 28px Segoe UI,Arial';let text=String(value),line='';for(const word of text.split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>inner-20&&line){ctx.fillText(line,pad,y+42);y+=34;line=word}else line=next}ctx.fillText(line,pad,y+42);y+=94}
  if(j.authorization){ctx.fillStyle='#718077';ctx.font='600 19px Segoe UI,Arial';ctx.fillText('OWNERSHIP AND AUTHORIZATION',pad,y);ctx.fillStyle='#35453a';ctx.font='22px Segoe UI,Arial';ctx.fillText('Client authorization is recorded on the signed intake receipt.',pad,y+38);y+=82}
  if(hasPhoto){ctx.fillStyle='#184f32';ctx.font='700 22px Segoe UI,Arial';ctx.fillText('DEVICE CONDITION AT INTAKE',pad,y);y+=18;return new Promise(resolve=>{const image=new Image();image.onload=()=>{const scale=Math.min((inner-24)/image.naturalWidth,320/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;round(pad,y+20,inner,h+40,16,'#f2f6f2');ctx.drawImage(image,pad+20,y+40,w,h);resolve()};image.onerror=resolve;image.src=j.intakePhoto}).then(finish)}
  return finish();
  function finish(){if(hasSignature){ctx.fillStyle='#184f32';ctx.font='700 22px Segoe UI,Arial';ctx.fillText('CLIENT SIGNATURE',pad,canvas.height-250);const sign=el('canvas',{width:600,height:150});drawSignature(sign,j.signature);ctx.drawImage(sign,pad,canvas.height-225,600,150)}ctx.fillStyle='#77847b';ctx.font='20px Segoe UI,Arial';ctx.fillText('Customer-authorized services only · softwaresoft Incorporated | Systems',pad,canvas.height-80);return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not create intake receipt image.')),'image/png'))}
}
function downloadReceiptImage(blob,j){const url=URL.createObjectURL(blob),link=el('a',{href:url,download:'soft-intake-'+String(j.receiptNumber||j.id).replace(/[^a-z0-9_-]/gi,'-')+'.png'});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function sendReceiptImage(j,digits){openWhatsAppShare({title:'Share intake receipt',message:receiptWhatsAppText(j),number:digits||j.contact||'',makeImage:()=>receiptImageBlob(j),filename:'soft-intake-'+(j.receiptNumber||'receipt')+'.png'})}
function shareReceipt(j){sendReceiptImage(j,j.contact||'')}
function issueOutcome(j,preset=''){
  const previous=j.outcomes?.[j.outcomes.length-1];
  const status=el('select',{'aria-label':'Service outcome'},outcomes.map(v=>el('option',{value:v},v)));
  status.value=outcomes.includes(preset)?preset:previous?.status||'Completed';
  const note=el('textarea',{placeholder:'Message the client can see','aria-label':'Client message'});note.value='';
  const pickupAt=el('input',{type:'datetime-local','aria-label':'Expected client pickup time'});pickupAt.value=previous?.expectedPickupAt||'';
  const design=el('select',{'aria-label':'Receipt design'},promoDesigns.map(x=>el('option',{value:x.id},x.name)));design.value=previous?.design||'emerald-signature';
  const generateDesign=()=>{design.value=randomPromoDesign(design.value).id;toast('Fresh receipt look generated')};
  const proof=photoPicker('','Completion photo'),error=el('p',{class:'muted',role:'alert'});
  const proofArea=el('div',{},proof.node),noteLabel=el('span',{},'Client message (optional)');
  const pickupArea=el('div',{class:'field'},el('label',{},'Expected client pickup time (optional)',pickupAt));
  function refresh(){proofArea.hidden=status.value!=='Completed';pickupArea.hidden=status.value!=='Completed';noteLabel.textContent=status.value==='Not available'?'Reason for client (required)':'Client message (optional)';error.textContent=''}
  status.onchange=refresh;refresh();
  const f=el('form',{},el('p',{class:'notice'},'Staff workspace · '+j.customer+' · '+j.model),
      el('div',{class:'field'},el('label',{},'Service outcome',status)),
    el('div',{class:'field'},el('label',{},'Client receipt style',design),btn('✦ Generate receipt look',generateDesign,'generate-button')),
    el('div',{class:'field'},el('label',{},noteLabel,note)),pickupArea,proofArea,error,
    el('p',{class:'muted'},'Add an expected pickup time to get a reminder one hour beforehand and a follow-up prompt if the client has not collected the device.'),
    el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),el('button',{type:'submit'},'Issue client receipt')));
  f.onsubmit=e=>{
    e.preventDefault();if(!outcomes.includes(status.value))return;
    if(status.value==='Not available'&&!note.value.trim()){error.textContent='Enter the reason for the client.';return}
    if(status.value==='Completed'&&(proof.busy||!proof.value)){error.textContent='Add a completion photo before issuing this receipt.';return}
    const history=j.outcomes||[],entry={number:(j.receiptNumber||'REC-'+j.id.slice(0,8))+'-O'+(history.length+1),
      status:status.value,message:note.value.trim(),date:today(),currency:j.receiptCurrency||state.settings.currency,
      customer:j.customer,model:j.model,service:jobServiceLabel(j),amount:j.labor,deposit:j.deposit||0,business:state.settings.business,
      photo:status.value==='Completed'?proof.value:'',design:design.value,expectedPickupAt:status.value==='Completed'?pickupAt.value:''};
    const oldStatus=j.status,oldStatusHistory=j.statusHistory,oldHistory=j.outcomes,previousEntry=history[history.length-1],previousSuperseded=previousEntry?.superseded;
    if(previousEntry)previousEntry.superseded=true;
    j.outcomes=[...history,entry];j.status=entry.status==='Completed'?'Ready':entry.status==='Pending'?'Pending':'Not available';
    j.statusHistory=[...(j.statusHistory||[]),{status:j.status,date:today(),at:new Date().toISOString()}];
    if(!save()){if(previousEntry)previousEntry.superseded=previousSuperseded;j.status=oldStatus;j.statusHistory=oldStatusHistory;j.outcomes=oldHistory;toast('Could not save the receipt. Browser storage may be full.');return}
    render();outcomeDetail(j,entry);checkPickupReminders();toast('Client receipt issued');
  };
  openModal('Issue service outcome',f);
}
function recordHandover(j,o){
  if(!['Completed','Not available'].includes(o.status))return;
  const handoverStatus=o.status==='Completed'?'Collected':'Returned';
  const previous={handoverStatus:o.handoverStatus,handoverDate:o.handoverDate,jobStatus:j.status,statusHistory:j.statusHistory};
  o.handoverStatus=handoverStatus;o.handoverDate=today();j.status='Collected';j.statusHistory=[...(j.statusHistory||[]),{status:'Collected',date:today(),at:new Date().toISOString()}];
  if(!save()){Object.assign(o,{handoverStatus:previous.handoverStatus,handoverDate:previous.handoverDate});j.status=previous.jobStatus;j.statusHistory=previous.statusHistory;toast('Could not save the device handover.');return}
  render();outcomeDetail(j,o);toast(handoverStatus==='Collected'?'Device collection recorded':'Device return recorded');
}
function pickupWhatsAppUrl(j,o){
  const number=whatsappDigits(j.contact);if(!number)return '';
  const message='Hello '+(o.customer||j.customer||'')+', your '+(o.model||j.model||'phone')+' is ready at '+(o.business||state.settings.business)+'. Please message us when you can collect it. Receipt '+(o.number||'')+'.';
  return 'https://wa.me/'+number+'?text='+encodeURIComponent(message);
}
function openPickupWhatsApp(j,o){
  const message='Hello '+(o.customer||j.customer||'')+', your '+(o.model||j.model||'phone')+' is ready at '+(o.business||state.settings.business)+'. Please message us when you can collect it. Receipt '+(o.number||'')+'.';
  openWhatsAppShare({title:'Share pickup reminder',number:j.contact||'',message});
}
function pickupReminderEntries(){return state.jobs.flatMap(j=>(j.outcomes||[]).filter(o=>o.status==='Completed'&&o.expectedPickupAt&&!o.handoverStatus&&!o.superseded).map(o=>({j,o}))) }
function notifyPickupReminder(j,o,overdue=false){
  const title=overdue?'Phone is still awaiting collection':'Client pickup in about one hour';
  const body=(o.customer||j.customer||'Client')+' · '+(o.model||j.model||'Device')+(overdue?' is still at the desk. Tap to prepare a WhatsApp follow-up.':'. Expected pickup: '+new Date(o.expectedPickupAt).toLocaleString());
  if(state.settings.pickupNotifications&&'Notification'in window&&Notification.permission==='granted'){
    const n=new Notification(title,{body,tag:'pickup-'+o.number,requireInteraction:true});
    if(overdue)n.onclick=()=>{window.focus();openPickupWhatsApp(j,o);n.close()};
  }else toast(title+': '+body);
}
function checkPickupReminders(){
  const now=Date.now();let changed=false;
  for(const {j,o} of pickupReminderEntries()){
    const due=Date.parse(o.expectedPickupAt);if(!Number.isFinite(due))continue;
    if(now>=due){
      if(!o.followupNotifiedAt){o.followupNotifiedAt=new Date(now).toISOString();o.reminderNotifiedAt=o.reminderNotifiedAt||o.followupNotifiedAt;notifyPickupReminder(j,o,true);changed=true}
    }else if(now>=due-60*60*1000&&!o.reminderNotifiedAt){
      o.reminderNotifiedAt=new Date(now).toISOString();notifyPickupReminder(j,o,false);changed=true;
    }
  }
  if(changed)save();
}
async function enablePickupNotifications(){
  if(!('Notification'in window)){toast('This browser does not support desktop notifications. Keep Device Desk open for in-app reminders.');return}
  try{const permission=await Notification.requestPermission();state.settings.pickupNotifications=permission==='granted';save();render();toast(permission==='granted'?'Pickup notifications enabled':'Notification permission was not granted');checkPickupReminders()}catch{toast('Could not request notification permission in this browser.');}
}
function collectionLogView(){
  const handovers=state.jobs.flatMap(j=>(j.outcomes||[]).filter(o=>o.handoverStatus).map(o=>({j,o}))).sort((a,b)=>(b.o.handoverDate||'').localeCompare(a.o.handoverDate||''));
  const completed=handovers.filter(x=>x.o.handoverStatus==='Collected'),returned=handovers.filter(x=>x.o.handoverStatus==='Returned');
  const rows=items=>items.map(({j,o})=>[o.handoverDate||'—',o.number,j.customer,j.model,o.service||jobServiceLabel(j),badge(o.status==='Completed'?'Completed · collected':'Declined · returned'),btn('Receipt',()=>outcomeDetail(j,o),'ghost')]);
  return el('div',{},heading('Collection log','Track completed services handed back to clients and declined services returned.',btn('+ New repair job',()=>jobForm())),
    el('div',{class:'metrics'},el('div',{class:'metric'},el('div',{class:'label'},'Completed & collected'),el('div',{class:'value'},completed.length),el('div',{class:'hint'},'Devices handed back after service')),el('div',{class:'metric'},el('div',{class:'label'},'Declined & returned'),el('div',{class:'value'},returned.length),el('div',{class:'hint'},'Devices returned when service did not proceed'))),
    panel('Completed and collected',completed.length?table(['Handed back','Receipt','Client','Device','Service','Outcome',''],rows(completed)):empty('No completed handovers yet','Open a completed outcome receipt and record when the client collects the device.')),
    panel('Declined and returned',returned.length?table(['Returned','Receipt','Client','Device','Service','Outcome',''],rows(returned)):empty('No returned devices recorded yet','Open a declined outcome receipt and record when the device is handed back.')));
}
function outcomeText(j,o){
  const lines=[o.business||state.settings.business,'Service outcome receipt '+o.number,'Date: '+o.date,'Client: '+(o.customer||j.customer),
    'Device: '+(o.model||j.model),'Service: '+(o.service||jobServiceLabel(j)),'Outcome: '+o.status];
  if(o.message)lines.push('Message: '+o.message);
  if(o.expectedPickupAt)lines.push('Expected pickup: '+new Date(o.expectedPickupAt).toLocaleString());
  if(o.handoverStatus)lines.push('Device handover: '+(o.handoverStatus==='Collected'?'Collected by client':'Returned to client')+(o.handoverDate?' on '+o.handoverDate:''));
  const amount=o.amount??j.labor,deposit=o.deposit??j.deposit??0;
  lines.push('Agreed amount: '+invoiceMoney(amount,o.currency),'Deposit: '+invoiceMoney(deposit,o.currency));
  if(o.status==='Completed')lines.push('Balance: '+invoiceMoney(Math.max(0,amount-deposit),o.currency));
  if(o.status==='Completed'){const link=serviceRatingLink(o);lines.push('',link?'Rate your completed service (20% to 100%): '+link:'Reply with your service rating by WhatsApp. The business rating number has not been set in Device Desk settings.');}
  return lines.join('\n');
}
function serviceRatingLink(o){
  const shop=whatsappDigits(state.settings.businessWhatsApp);if(!shop)return '';
  const url=new URL('feedback.html',window.location.href);url.hash=new URLSearchParams({ticket:o.number||'',shop,device:o.model||'',service:o.service||''}).toString();return url.href;
}
function recordOutcomeRating(j,o){
  const value=el('input',{type:'number',min:'0',max:'100',step:'20',required:true,placeholder:'20, 40, 60, 80, or 100'});value.value=o.ratingPercent??'';
  const note=el('textarea',{maxlength:300,placeholder:'Optional client comment'});note.value=o.ratingNote||'';const error=el('p',{class:'muted',role:'alert'});
  const form=el('form',{},el('p',{class:'notice'},'When the client replies to the WhatsApp rating request, enter the percentage here to attach it to receipt '+(o.number||'')+'.'),el('div',{class:'field'},el('label',{},'Client rating (%)',value)),el('div',{class:'field'},el('label',{},'Client comment (optional)',note)),error,el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),el('button',{type:'submit'},'Save rating')));
  form.onsubmit=e=>{e.preventDefault();const rating=Number(value.value);if(!Number.isFinite(rating)||rating<0||rating>100){error.textContent='Enter a percentage from 0 to 100.';return}const before={ratingPercent:o.ratingPercent,ratingNote:o.ratingNote};o.ratingPercent=rating;o.ratingNote=note.value.trim();if(!save()){Object.assign(o,before);error.textContent='Could not save the rating in this browser.';return}closeModal();render();outcomeDetail(j,o);toast('Client rating saved against '+o.number)};
  openModal('Record client rating',form);
}
function outcomeReceiptPng(j,o){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)return Promise.reject(new Error('Image canvas is unavailable.'));
  const width=1200,pad=84,contentWidth=width-pad*2;
  const colors=o.status==='Completed'?{bar:'#246442',badge:'#e5f3e9',badgeText:'#215f3d'}:
    o.status==='Pending'?{bar:'#d5a62e',badge:'#fff3ce',badgeText:'#795a12'}:{bar:'#b33a37',badge:'#fde9e7',badgeText:'#9c2f2c'};
  const statusLabel=o.status==='Not available'?'DECLINED':String(o.status||'PENDING').toUpperCase();
  const design=promoDesignFor(o.design||'emerald-signature'),brandAccent={emerald:'#42d98a',ocean:'#68b7ff',sunset:'#ff9878',violet:'#c5a0ff',ivory:'#17633f'}[design.palette]||'#42d98a';
  const amount=o.amount??j.labor,deposit=o.deposit??j.deposit??0;
  const details=[
    ['Client',o.customer||j.customer||'—'],['Date issued',o.date||today()],
    ['Device',o.model||j.model||'—'],['Service',o.service||jobServiceLabel(j)],
    ['Receipt number',o.number||'—'],['Expected pickup',o.expectedPickupAt?new Date(o.expectedPickupAt).toLocaleString():'Not set'],['Device handover',o.handoverStatus?(o.handoverStatus==='Collected'?'Collected by client':'Returned to client'):'Not recorded']
  ];
  const note=String(o.message||'');
  const noteLines=[];
  if(note){ctx.font='28px Segoe UI, Arial, sans-serif';let line='';for(const word of note.split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>contentWidth-50&&line){noteLines.push(line);line=word}else line=next}if(line)noteLines.push(line)}
  const photo=o.photo?new Image():null;
  let photoReady=Promise.resolve();
  if(photo)photoReady=new Promise(resolve=>{photo.onload=resolve;photo.onerror=resolve;photo.src=o.photo});
  return photoReady.then(()=>{
    const photoHeight=photo?.naturalWidth?Math.min(430,photo.naturalHeight*(contentWidth-44)/photo.naturalWidth):0;
    const noteHeight=note?Math.max(94,noteLines.length*40+50):0;
    const height=1440+noteHeight+(photoHeight?photoHeight+155:0);
    canvas.width=width;canvas.height=height;
    ctx.fillStyle='#edf1ee';ctx.fillRect(0,0,width,height);
    const round=(x,y,w,h,r,color)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=color;ctx.fill()};
    round(36,30,width-72,height-60,30,'#ffffff');
    const header=design.palette==='ocean'?'#10243b':design.palette==='sunset'?'#3d2025':design.palette==='violet'?'#2c1c45':design.palette==='ivory'?'#19452f':'#202a29';round(36,30,width-72,230,30,header);ctx.fillStyle=header;ctx.fillRect(36,150,width-72,110);if(design.layout==='editorial'){ctx.fillStyle=brandAccent;ctx.fillRect(36,30,16,height-60)}if(design.layout==='spotlight'){ctx.globalAlpha=.13;ctx.fillStyle=brandAccent;ctx.beginPath();ctx.arc(width-110,150,155,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1}
    drawSoftwaresoftMark(ctx,pad,59,75);ctx.fillStyle=brandAccent;ctx.font='700 46px Segoe UI, Arial, sans-serif';ctx.fillText('softwaresoft',pad+95,111);
    ctx.fillStyle='#e4eae5';ctx.font='600 21px Segoe UI, Arial, sans-serif';ctx.fillText('INCORPORATED  |  SYSTEMS',pad+95,151);
    ctx.fillStyle='#aab5ad';ctx.font='600 20px Segoe UI, Arial, sans-serif';ctx.fillText('DEVICE DESK  ·  SERVICE OUTCOME',pad,213);
    ctx.fillStyle=colors.bar;ctx.fillRect(36,260,width-72,76);ctx.fillStyle=o.status==='Pending'?'#263019':'#ffffff';ctx.font='700 26px Segoe UI, Arial, sans-serif';ctx.fillText(statusLabel,pad,309);
    let y=404;
    ctx.fillStyle='#18342a';ctx.font='700 38px Segoe UI, Arial, sans-serif';ctx.fillText('Client outcome receipt',pad,y);
    ctx.fillStyle='#65716b';ctx.font='24px Segoe UI, Arial, sans-serif';ctx.fillText('Service and payment details',pad,y+44);
    y+=100;
    const col=contentWidth/2,rowH=104;
    details.forEach(([label,value],i)=>{
      const x=pad+(i%2)*col,top=y+Math.floor(i/2)*rowH;
      ctx.fillStyle='#748078';ctx.font='600 20px Segoe UI, Arial, sans-serif';ctx.fillText(label.toUpperCase(),x,top);
      ctx.fillStyle='#1c2923';ctx.font='600 27px Segoe UI, Arial, sans-serif';
      const text=String(value),max=col-36;let line='',lineNo=0;for(const word of text.split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>max&&line){ctx.fillText(line,x,top+40+lineNo*30);line=word;lineNo++}else line=next}ctx.fillText(line,x,top+40+lineNo*30);
    });
    y+=Math.ceil(details.length/2)*rowH+20;
    ctx.strokeStyle='#e0e6e1';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(width-pad,y);ctx.stroke();
    y+=57;ctx.fillStyle='#18342a';ctx.font='700 25px Segoe UI, Arial, sans-serif';ctx.fillText('PAYMENT SUMMARY',pad,y);
    y+=35;round(pad,y,contentWidth,178,20,'#f4f7f4');
    const balance=Math.max(0,amount-deposit);
    const moneyRows=[['Agreed amount',invoiceMoney(amount,o.currency)],['Deposit received',invoiceMoney(deposit,o.currency)],['Balance due',invoiceMoney(balance,o.currency)]];
    moneyRows.forEach(([label,value],i)=>{const yy=y+48+i*48;ctx.fillStyle=i===2?'#18342a':'#5f6b64';ctx.font=i===2?'700 25px Segoe UI, Arial, sans-serif':'24px Segoe UI, Arial, sans-serif';ctx.fillText(label,pad+25,yy);ctx.textAlign='right';ctx.fillText(value,width-pad-25,yy);ctx.textAlign='left'});
    y+=214;
    if(note){ctx.fillStyle='#18342a';ctx.font='700 24px Segoe UI, Arial, sans-serif';ctx.fillText(o.status==='Not available'?'REASON':'MESSAGE',pad,y);y+=39;round(pad,y,contentWidth,noteHeight,16,'#f7f8f6');ctx.fillStyle='#34443b';ctx.font='28px Segoe UI, Arial, sans-serif';noteLines.forEach((line,i)=>ctx.fillText(line,pad+24,y+42+i*40));y+=noteHeight+34}
    if(photoHeight){ctx.fillStyle='#18342a';ctx.font='700 24px Segoe UI, Arial, sans-serif';ctx.fillText('COMPLETED DEVICE · PHOTO',pad,y);y+=24;const scale=Math.min((contentWidth-44)/photo.naturalWidth,430/photo.naturalHeight);const pw=photo.naturalWidth*scale,ph=photo.naturalHeight*scale;round(pad,y,contentWidth,ph+44,18,'#f4f7f4');ctx.save();ctx.beginPath();ctx.roundRect(pad+22,y+22,pw,ph,12);ctx.clip();ctx.drawImage(photo,pad+22,y+22,pw,ph);ctx.restore();y+=ph+80}
    ctx.fillStyle='#7a847e';ctx.font='20px Segoe UI, Arial, sans-serif';ctx.fillText('Thank you for choosing soft · Smart Solutions, Seamless Systems.',pad,height-82);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not create receipt image.')),'image/png'));
  });
}
function downloadOutcomeImage(blob,o){
  const url=URL.createObjectURL(blob),link=el('a',{href:url,download:'soft-outcome-'+String(o.number||'receipt').replace(/[^a-z0-9_-]/gi,'-')+'.png'});
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function shareOutcome(j,o,numberOverride){openWhatsAppShare({title:'Share service outcome',message:'Hello '+(o.customer||j.customer||'')+',\n\n'+outcomeText(j,o),number:numberOverride||j.contact||'',makeImage:()=>outcomeReceiptPng(j,o),filename:'soft-outcome-'+(o.number||'receipt')+'.png'})}
function outcomeDetail(j,o){
  const currency=o.currency||state.settings.currency,amount=o.amount??j.labor,deposit=o.deposit??j.deposit??0;
  const statusClass=o.status==='Completed'?'complete':o.status==='Pending'?'pending':'declined';
  const design=promoDesignFor(o.design||'emerald-signature'),ratingLink=o.status==='Completed'?serviceRatingLink(o):'';
  const sheet=el('section',{class:'outcome-receipt '+statusClass,'data-palette':design.palette,'data-layout':design.layout},
    el('header',{class:'outcome-brand'},el('img',{class:'outcome-mark',src:'brand-mark.svg',alt:'Softwaresoft logo'}),el('div',{},el('strong',{},'softwaresoft INCORPORATED  |  SYSTEMS'),el('small',{},'DEVICE DESK · SERVICE OUTCOME'))),
      el('div',{class:'outcome-status-band'},o.status==='Not available'?'DECLINED':String(o.status||'PENDING').toUpperCase()),
      el('div',{class:'outcome-content'},el('div',{class:'outcome-title'},el('div',{},el('h2',{},'Client outcome receipt'),el('p',{},'Service and payment details'))),
        el('div',{class:'outcome-details'},el('div',{},el('small',{},'CLIENT'),el('strong',{},o.customer||j.customer)),el('div',{},el('small',{},'DATE ISSUED'),el('strong',{},o.date||today())),el('div',{},el('small',{},'DEVICE'),el('strong',{},o.model||j.model)),el('div',{},el('small',{},'SERVICE'),el('strong',{},o.service||jobServiceLabel(j))),el('div',{},el('small',{},'RECEIPT NUMBER'),el('strong',{},o.number||'—')),el('div',{},el('small',{},'EXPECTED PICKUP'),el('strong',{},o.expectedPickupAt?new Date(o.expectedPickupAt).toLocaleString():'Not set')),el('div',{},el('small',{},'DEVICE HANDOVER'),el('strong',{},o.handoverStatus?(o.handoverStatus==='Collected'?'Collected by client · '+(o.handoverDate||'date not recorded'):'Returned to client · '+(o.handoverDate||'date not recorded')):'Awaiting handover record'))),
      o.message?el('div',{class:'outcome-note'},el('strong',{},o.status==='Not available'?'Reason':'Message'),el('p',{},o.message)):null,
      el('div',{class:'outcome-payment'},el('strong',{},'Payment summary'),el('div',{},el('span',{},'Agreed amount'),el('strong',{},invoiceMoney(amount,currency))),el('div',{},el('span',{},'Deposit received'),el('strong',{},invoiceMoney(deposit,currency))),el('div',{class:'outcome-balance'},el('span',{},'Balance due'),el('strong',{},invoiceMoney(Math.max(0,amount-deposit),currency)))),
        o.status==='Completed'?el('div',{class:'outcome-rating'},el('strong',{},o.ratingPercent!=null?'Client rating · '+o.ratingPercent+'%':'Rate your service'),o.ratingNote?el('p',{},o.ratingNote):null,ratingLink?el('a',{href:ratingLink,target:'_blank',rel:'noopener'},'Open client rating page'):el('p',{class:'muted'},'Set the business WhatsApp number in Settings to enable the client rating link.')):null,
        o.photo?el('div',{class:'outcome-photo-wrap'},el('strong',{},'COMPLETED DEVICE · PHOTO'),el('img',{class:'receipt-photo',src:o.photo,alt:'Completed device'})):null,
        el('footer',{},el('strong',{},'softwaresoft · INCORPORATED | SYSTEMS'),el('span',{},'Smart Solutions, Seamless Systems.'))));
  openModal('Client outcome receipt',el('div',{},sheet,el('div',{class:'form-actions'},
    btn('Share receipt + message',()=>shareOutcome(j,o)),btn('✦ Generate receipt look',()=>{o.design=randomPromoDesign(o.design||design.id).id;if(save()){render();outcomeDetail(j,o);toast('Fresh receipt design generated')}},'generate-button'),o.status==='Completed'?btn(o.ratingPercent!=null?'Update client rating':'Record client rating',()=>recordOutcomeRating(j,o),'ghost'):null,btn('Download receipt image',async()=>{try{downloadOutcomeImage(await outcomeReceiptPng(j,o),o)}catch{toast('Could not create the receipt image.')}},'ghost'),btn('Print / PDF',()=>window.print(),'ghost'),
    o.photo?btn('Share / save photo',()=>sharePhoto(o.photo,'completed-'+o.number),'ghost'):null,
    ['Completed','Not available'].includes(o.status)?btn(o.handoverStatus?'Update device handover':(o.status==='Completed'?'Record client collection':'Record device return'),()=>recordHandover(j,o),'subtle'):null,
    o.status==='Completed'&&!o.handoverStatus?btn('WhatsApp pickup reminder',()=>openPickupWhatsApp(j,o),'ghost'):null,
    ...(canClientSection()?[btn('Open client view',()=>openClientView(j),'subtle'),btn('Share client link',()=>shareClientView(j),'ghost'),btn(clientViewEnabled(j)?'Turn off client view':'Enable client view',()=>toggleClientView(j),'ghost'),btn('Send client update',()=>clientUpdateForm(j),'ghost')]:[]),btn('Staff controls',()=>issueOutcome(j),'ghost')),el('p',{class:'muted outcome-share-hint'},'The private progress link opens the client’s view on their phone. Completed and declined outcomes still use the receipt sharing flow.')));
}
async function deleteJob(j){
  const invoiceCount=state.invoices.filter(i=>i.jobId===j.id).length,receiptCount=j.outcomes?.length||0;
  const detail=[invoiceCount?`${invoiceCount} linked invoice${invoiceCount===1?'':'s'}`:null,receiptCount?`${receiptCount} outcome receipt${receiptCount===1?'':'s'}`:null].filter(Boolean).join(' and ');
  if(!confirm(`Delete the saved job for ${j.customer} · ${j.model}?${detail?` This also deletes ${detail}.`:''} This cannot be undone.`))return;
  if(j.clientPortalToken&&clientViewEnabled(j)&&!await syncClientPortal(j,false))return;
  const previousJobs=state.jobs,previousInvoices=state.invoices;
  state.jobs=state.jobs.filter(x=>x.id!==j.id);state.invoices=state.invoices.filter(i=>i.jobId!==j.id);
  if(!save()){state.jobs=previousJobs;state.invoices=previousInvoices;toast('Could not delete the job. Browser storage may be unavailable.');return}
  render();toast('Job and linked records deleted');
}
const finishedStatuses=['Ready','Collected','Not available','Cancelled'];
function durationLabel(minutes){
  const value=Math.max(0,Math.round(Number(minutes)||0)),hours=Math.floor(value/60),mins=value%60;
  return hours?hours+'h '+String(mins).padStart(2,'0')+'m':value+'m';
}
function clockDuration(milliseconds,roundUp=false){
  const seconds=Math.max(0,Math[roundUp?'ceil':'floor'](milliseconds/1000));
  const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
  return hours+'h '+String(minutes).padStart(2,'0')+'m '+String(rest).padStart(2,'0')+'s';
}
function serviceTiming(job,now=Date.now()){
  const start=Date.parse(job.processingStartedAt||''),target=Number(job.serviceDurationMinutes)*60000,finished=finishedStatuses.includes(job.status);
  if(!Number.isFinite(start)||!Number.isFinite(target)||target<=0)return {tone:'unset',finished};
  let end=now;
  if(finished){
    const history=Array.isArray(job.statusHistory)?job.statusHistory:[];let i=history.length-1;
    while(i>=0&&finishedStatuses.includes(history[i].status))i--;
    const event=history[i+1],at=Date.parse(event?.at||'');
    if(!Number.isFinite(at)||at<start)return {tone:job.status==='Ready'||job.status==='Collected'?'complete':'stopped',finished,target,deadline:start+target,elapsed:null,percent:0};
    end=at;
  }
  const elapsed=Math.max(0,end-start),percent=Math.min(100,Math.round(elapsed/target*100));
  const tone=finished?(job.status==='Ready'||job.status==='Collected'?'complete':'stopped'):elapsed>=target?'approval':elapsed>=target*.75?'warning':'ontrack';
  return {tone,finished,target,deadline:start+target,elapsed,percent};
}
function deadlineLabel(time){
  const d=new Date(time),now=new Date();
  return d.toDateString()===now.toDateString()?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([],{month:'short',day:'numeric'})+' '+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
}
function serviceTimerBar(job){
  const fill=el('span',{class:'timer-fill'}),track=el('div',{class:'timer-track',role:'progressbar','aria-label':'Service time allowance used'},fill);
  const label=el('strong',{class:'timer-state'}),detail=el('small',{class:'timer-detail'}),due=el('small',{class:'timer-due'});
  const wrap=el('div',{class:'service-timer'},el('div',{class:'timer-heading'},label,due),track,detail);
  const paint=()=>{
    const t=serviceTiming(job);wrap.className='service-timer '+t.tone;
    if(t.tone==='unset'){label.textContent='Time target not set';due.textContent='';detail.textContent='Edit the job to set a target.';track.hidden=true;return}
    track.hidden=false;fill.style.width=t.percent+'%';track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow',String(t.percent));
    label.textContent=({complete:'Service completed',stopped:'Service stopped',approval:'Waiting for administrator approval',warning:'Almost due',ontrack:'In process'})[t.tone];
    due.textContent=t.finished?'Target '+durationLabel(t.target/60000):'Due '+deadlineLabel(t.deadline);
    if(t.elapsed===null)detail.textContent='Completion time was not recorded.';
    else if(t.finished)detail.textContent=clockDuration(t.elapsed)+' elapsed · '+durationLabel(t.target/60000)+' target';
    else if(t.tone==='approval')detail.textContent='Out of time · '+clockDuration(t.elapsed-t.target)+' over';
    else detail.textContent=clockDuration(t.elapsed)+' elapsed · '+clockDuration(t.target-t.elapsed,true)+' remaining';
    track.setAttribute('aria-valuetext',label.textContent+' · '+detail.textContent);
  };
  paint.isAttached=()=>wrap.isConnected;timerPainters.push(paint);paint();return wrap;
}
function jobStatusBadge(status){
  const tone=status==='Ready'||status==='Collected'?'good':status==='Not available'||status==='Cancelled'?'declined':status==='Pending'||status==='Awaiting parts'?'attention':'working';
  return el('span',{class:'job-status '+tone},status||'Received');
}
function jobActionMenu(j){
  const group=(title,items)=>el('section',{class:'job-action-group'},el('h3',{},title),el('div',{class:'job-action-list'},items.map(([name,description,action,kind])=>
    el('button',{type:'button',class:'job-action-item '+(kind||''),onclick:action},el('strong',{},name),el('small',{},description)))));
  openModal('Job actions',el('div',{class:'job-action-menu'},el('div',{class:'job-action-heading'},el('strong',{},j.model),el('span',{},j.customer+' · '+(j.receiptNumber||'Job'))),
    group('Receipts and billing',[
      ['Intake receipt','View, print or share the signed intake',()=>receiptDetail(j)],
      ['Issue receipt','Record completed, pending or unavailable service',()=>issueOutcome(j)],
      ['Receipt design','Choose a fresh look for the intake receipt',()=>{j.receiptDesign=randomPromoDesign(j.receiptDesign||'emerald-signature').id;if(save()){receiptDetail(j);toast('Receipt design generated')}}],
      ...(j.outcomes?.length?[['Latest outcome receipt','View or share the latest result',()=>outcomeDetail(j,j.outcomes.at(-1))]]:[]),
      ['Invoice','Create or open the service invoice',()=>invoiceForm(j)]]),
    ...(canClientSection()?[group('Client communication',[
      ['Send tracking link','Enable live progress and prepare the client’s WhatsApp chat',()=>shareOrEnableClientTracking(j)],
      ...(!finishedStatuses.includes(j.status)&&j.status!=='In repair'?[['Accept service','Mark this job in repair and update the client page',()=>acceptService(j)]]:[]),
      ...(!finishedStatuses.includes(j.status)?[['Update progress','Change the current stage and add a client message',()=>updateServiceProgress(j)]]:[]),
      ['Client view','Open the client progress page',()=>openClientView(j)],
      ['Share client link','Send progress through WhatsApp',()=>shareClientView(j)],
      ['Send client update','Write a message for the client',()=>clientUpdateForm(j)],
      [clientViewEnabled(j)?'Turn off client view':'Enable client view','Control access to this job',()=>toggleClientView(j)]])]:[]),
    group('Job management',[
      ['Edit job','Change service details or status',()=>jobForm(j)],
      ['Delete job','Remove the saved job and linked records',()=>deleteJob(j),'danger-action']])));
}
function jobActionPicker(mode){
  if(!state.jobs.length){openModal('Choose a job',empty('No jobs yet','Create an intake before issuing a receipt or update.',btn('+ New intake',()=>jobForm(),'desk-primary')));return}
  const q=el('input',{type:'search',placeholder:'Search device, client or receipt'}),list=el('div',{class:'job-picker-list'});
  const draw=()=>{const term=q.value.trim().toLowerCase(),jobs=[...state.jobs].reverse().filter(j=>[j.model,j.customer,j.receiptNumber].join(' ').toLowerCase().includes(term));
    list.replaceChildren(...(jobs.length?jobs.map(j=>el('button',{type:'button',class:'job-picker-item',onclick:()=>mode==='outcome'?issueOutcome(j):clientUpdateForm(j)},el('strong',{},j.model),el('small',{},j.customer+' · '+(j.receiptNumber||j.status)))):[el('p',{class:'muted'},'No matching jobs.')]));};
  q.oninput=draw;draw();openModal(mode==='outcome'?'Choose a job to issue a receipt':'Choose a client to update',el('div',{class:'job-action-menu'},q,list));
}
function jobCards(jobs,compact=false){
  return el('div',{class:'job-cards'+(compact?' compact':'')},jobs.map(j=>el('article',{class:'job-card'},
    el('div',{class:'job-card-head'},el('div',{class:'job-card-title'},el('strong',{},j.model||'Device'),el('small',{},j.customer+' · '+(j.receiptNumber||'No receipt number'))),jobStatusBadge(j.status)),
    el('p',{class:'job-card-service'},jobServiceLabel(j)),serviceTimerBar(j),
    el('div',{class:'approval-actions','data-approval-actions':j.id,hidden:serviceTiming(j).tone!=='approval'},
      el('strong',{},'Administrator decision required'),el('div',{class:'job-card-actions'},btn('Approve completion',()=>issueOutcome(j,'Completed'),'desk-primary'),btn('Decline service',()=>issueOutcome(j,'Not available'),'danger'))),
    el('div',{class:'job-card-foot'},canClientSection()?el('div',{class:'portal-indicators'},el('span',{class:'job-view-count','data-portal-count':j.id},String(Number(j.clientViewViews)||0)+' views'),
      el('span',{class:'portal-status','data-portal-status':j.id,'data-state':portalConnection(j).state,title:portalConnection(j).error||''},portalConnection(j).label)):null,
      el('div',{class:'job-card-actions'},btn('Intake receipt',()=>receiptDetail(j),'ghost'),btn('Issue receipt',()=>issueOutcome(j),'desk-primary'),!finishedStatuses.includes(j.status)&&j.status!=='In repair'?btn('Accept service',()=>acceptService(j),'subtle'):null,!finishedStatuses.includes(j.status)?btn('Update progress',()=>updateServiceProgress(j),'subtle'):null,canClientSection()?btn('Client tracking',()=>shareOrEnableClientTracking(j),'subtle'):null,btn('More',()=>jobActionMenu(j),'ghost'))))));
}
function jobsView(){
  const q=el('input',{type:'search',placeholder:'Search device, client or service','aria-label':'Search jobs'}),s=el('select',{'aria-label':'Filter jobs'},[...new Set(['All','Active','Ready','Overdue',...statuses])].map(x=>el('option',{value:x},x==='All'?'All jobs':x))),list=el('div');
  s.value=jobRegisterFilter;
  const draw=()=>{const term=q.value.toLowerCase(),filter=s.value;jobRegisterFilter=filter;
    const rows=[...state.jobs].reverse().filter(j=>[j.customer,j.model,j.serviceType,j.issue,j.receiptNumber].join(' ').toLowerCase().includes(term)&&
      (filter==='All'||filter==='Active'&&!finishedStatuses.includes(j.status)||filter==='Overdue'&&serviceTiming(j).tone==='approval'||j.status===filter));
    list.replaceChildren(rows.length?jobCards(rows):empty('No matching jobs','Change the filter or create a new intake.'));};
  q.oninput=draw;s.onchange=draw;draw();
  return el('div',{class:'desk-dashboard'},heading('Repair jobs','Track devices from intake to collection.',btn('+ New intake',()=>jobForm(),'desk-primary')),
    el('section',{class:'desk-section'},el('div',{class:'desk-section-head'},el('div',{},el('div',{class:'eyebrow'},'Service workspace'),el('h2',{},'Job register')),
      btn('Issue receipt',()=>jobActionPicker('outcome'),'ghost')),el('div',{class:'desk-filters'},q,s),list));
}
function serviceCalendarView(){
  const now=new Date();let month=new Date(now.getFullYear(),now.getMonth(),1),selected=today(),filter='Completed';
  const content=el('div',{class:'service-calendar-content'});
  const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const records=()=>state.jobs.flatMap(j=>{
    const outcomes=(j.outcomes||[]).filter(o=>['Completed','Not available','Pending'].includes(o.status)&&/^\d{4}-\d{2}-\d{2}$/.test(o.date||''));
    const rows=outcomes.map(o=>({date:o.date,status:o.status,job:j,number:o.number||''}));
    for(const event of j.statusHistory||[]){
      const status=event.status==='Ready'?'Completed':event.status==='Not available'?'Not available':null;
      if(status&&/^\d{4}-\d{2}-\d{2}$/.test(event.date||'')&&!rows.some(r=>r.status===status))rows.push({date:event.date,status,job:j,number:j.receiptNumber||''});
    }
    return rows;
  });
  function draw(){
    const prefix=key(month).slice(0,7),rows=records().filter(r=>r.date.startsWith(prefix)&&(filter==='All outcomes'||r.status===filter));
    const change=offset=>{month=new Date(month.getFullYear(),month.getMonth()+offset,1);selected=key(month);draw()};
    const select=el('select',{'aria-label':'Filter calendar outcomes'},['Completed','Not available','Pending','All outcomes'].map(v=>el('option',{value:v},v)));select.value=filter;select.onchange=()=>{filter=select.value;draw()};
    const controls=el('div',{class:'calendar-controls'},btn('‹',()=>change(-1),'ghost'),el('h2',{},month.toLocaleDateString([],{month:'long',year:'numeric'})),btn('›',()=>change(1),'ghost'),
      btn('Today',()=>{month=new Date(now.getFullYear(),now.getMonth(),1);selected=today();draw()},'ghost'),select);
    const days=el('div',{class:'service-calendar-grid'});
    for(const name of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])days.append(el('span',{class:'calendar-weekday'},name));
    for(let i=0;i<month.getDay();i++)days.append(el('span',{'aria-hidden':'true'}));
    const last=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
    for(let day=1;day<=last;day++){
      const date=key(new Date(month.getFullYear(),month.getMonth(),day)),count=rows.filter(r=>r.date===date).length;
      days.append(el('button',{type:'button',class:'calendar-day'+(date===selected?' selected':'')+(date===today()?' today':''),'aria-pressed':String(date===selected),'aria-label':date+', '+count+' services',onclick:()=>{selected=date;draw()}},
        el('strong',{},day),count?el('small',{},count+' service'+(count===1?'':'s')):null));
    }
    const chosen=rows.filter(r=>r.date===selected),list=el('section',{class:'calendar-results'},el('h3',{},'Services on '+selected),
      chosen.length?chosen.map(r=>el('button',{type:'button',class:'job-picker-item',onclick:()=>jobActionMenu(r.job)},el('strong',{},r.job.model+' · '+r.status),el('small',{},r.job.customer+' · '+jobServiceLabel(r.job)))):el('p',{class:'muted'},'No matching services on this date.'));
    content.replaceChildren(controls,el('p',{class:'muted'},rows.length+' matching service records this month'),days,list);
  }
  draw();return el('div',{class:'desk-dashboard'},heading('Service calendar','Review service outcomes by month and date.'),el('section',{class:'panel'},content));
}
const promoDesigns=[
  {id:'emerald-signature',name:'Emerald signature',layout:'signature',palette:'emerald'},
  {id:'emerald-spotlight',name:'Emerald spotlight',layout:'spotlight',palette:'emerald'},
  {id:'emerald-editorial',name:'Emerald editorial',layout:'editorial',palette:'emerald'},
  {id:'ocean-signature',name:'Ocean glass',layout:'signature',palette:'ocean'},
  {id:'ocean-spotlight',name:'Blue tech spotlight',layout:'spotlight',palette:'ocean'},
  {id:'coral-editorial',name:'Coral service alert',layout:'editorial',palette:'sunset'},
  {id:'coral-signature',name:'Warm premium',layout:'signature',palette:'sunset'},
  {id:'violet-spotlight',name:'Violet pulse',layout:'spotlight',palette:'violet'},
  {id:'violet-editorial',name:'Royal editorial',layout:'editorial',palette:'violet'},
  {id:'ivory-editorial',name:'Clean studio',layout:'editorial',palette:'ivory'}
];
function randomPromoDesign(except=''){
  const options=promoDesigns.filter(x=>x.id!==except);return options[Math.floor(Math.random()*options.length)]||promoDesigns[0];
}
function promoDesignFor(value){return promoDesigns.find(x=>x.id===value)||promoDesigns.find(x=>x.layout===value?.layout&&x.palette===value?.palette)||promoDesigns[0]}
function promoCardCanvas(p,deviceImage){
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas is unavailable');
  const palettes={emerald:{bg:['#0c2118','#163b28','#0c1711'],surface:'#1b3024',accent:'#42d98a',secondary:'#205739',text:'#f3fbf5',muted:'#b7d2bf',frame:'#4fe39a',screen:'#15261b'},ocean:{bg:['#08182b','#12375d','#0c1728'],surface:'#142a43',accent:'#68b7ff',secondary:'#245a8a',text:'#f3f8ff',muted:'#b8d0e8',frame:'#80c3ff',screen:'#10233b'},sunset:{bg:['#28171b','#542d31','#211518'],surface:'#3a2527',accent:'#ff9878',secondary:'#8f4141',text:'#fff7f2',muted:'#e7c4bb',frame:'#ffad8d',screen:'#2e1e21'},violet:{bg:['#1c1230','#39225a','#171124'],surface:'#302044',accent:'#c5a0ff',secondary:'#6944a0',text:'#fbf7ff',muted:'#d2c2e8',frame:'#d0b0ff',screen:'#261b37'},ivory:{bg:['#f6f1e4','#e8dfca','#f9f7f0'],surface:'#fffdf7',accent:'#17633f',secondary:'#dce9dd',text:'#19291f',muted:'#5b6b60',frame:'#25764d',screen:'#e9f1e9'}};
  const design=promoDesignFor(p.design||p),layout=p.layout||design.layout,palette=p.palette||design.palette;
  const baseTheme=palettes[palette]||palettes.emerald,appearance=p.appearance||{},theme={...baseTheme};
  if(/^#[0-9a-f]{6}$/i.test(appearance.primary||'')){theme.bg=[appearance.primary,'#14231d','#101a17'];theme.surface=appearance.primary;theme.text='#f3fbf5';theme.muted='#d4e5d9'}
  if(/^#[0-9a-f]{6}$/i.test(appearance.accent||'')){theme.accent=appearance.accent;theme.frame=appearance.accent}
  const bg=ctx.createLinearGradient(0,0,1080,1920);bg.addColorStop(0,theme.bg[0]);bg.addColorStop(.5,theme.bg[1]);bg.addColorStop(1,theme.bg[2]);ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1920);
  ctx.fillStyle=theme.accent;ctx.globalAlpha=layout==='spotlight' ? .22 : .12;ctx.beginPath();ctx.arc(layout==='editorial'?100:930,layout==='spotlight'?930:330,layout==='spotlight'?510:390,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  const round=(x,y,w,h,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()};
  round(70,70,940,1780,52,theme.surface);
  if(appearance.effect==='grid'||appearance.effect==='halo'||appearance.effect==='shine'||appearance.effect==='aurora'){
    ctx.save();ctx.beginPath();ctx.roundRect(70,70,940,1780,52);ctx.clip();ctx.strokeStyle=theme.accent;ctx.globalAlpha=.14;
    if(appearance.effect==='grid'){for(let x=70;x<1010;x+=42){ctx.beginPath();ctx.moveTo(x,70);ctx.lineTo(x,1850);ctx.stroke()}for(let y=70;y<1850;y+=42){ctx.beginPath();ctx.moveTo(70,y);ctx.lineTo(1010,y);ctx.stroke()}}
    else if(appearance.effect==='halo'){for(let r=80;r<800;r+=55){ctx.beginPath();ctx.arc(960,180,r,0,Math.PI*2);ctx.stroke()}}
    else{const shine=ctx.createLinearGradient(80,100,1000,900);shine.addColorStop(0,theme.accent);shine.addColorStop(1,'transparent');ctx.fillStyle=shine;ctx.fillRect(70,70,940,1780)}ctx.restore();
  }
  if(layout==='editorial')round(112,118,12,1620,6,theme.accent);
  const markX=layout==='editorial'?154:112;
  drawSoftwaresoftMark(ctx,markX,118,100);
  ctx.textAlign='left';ctx.fillStyle=theme.text;ctx.font='700 34px Segoe UI,Arial';ctx.fillText((state.settings.business||'softwaresoft').toUpperCase(),markX+128,160);
  ctx.fillStyle=theme.muted;ctx.font='500 20px Segoe UI,Arial';ctx.fillText('INCORPORATED  |  SYSTEMS',markX+128,195);
  round(markX,270,225,48,24,theme.secondary);ctx.fillStyle=theme.text;ctx.font='700 19px Segoe UI,Arial';ctx.fillText('SERVICE UPDATE',markX+24,301);
  ctx.fillStyle=theme.text;const face={classic:'Georgia,serif',bold:'Arial Black,Arial',mono:'monospace',modern:'Segoe UI,Arial'}[appearance.font]||'Segoe UI,Arial';ctx.font='800 '+(layout==='editorial'?62:68)+'px '+face;const words=(p.title||'NEW SERVICE').trim().split(/\s+/);let line='',lines=[],max=layout==='editorial'?800:850;
  for(const word of words){const next=line?line+' '+word:word;if(ctx.measureText(next).width>max&&line){lines.push(line);line=word}else line=next}if(line)lines.push(line);
  let y=layout==='spotlight'?400:420;const position=appearance.position||(layout==='spotlight'?'center':'left');ctx.textAlign=position==='right'?'right':position==='center'?'center':'left';for(const item of lines.slice(0,3)){ctx.fillText(item,position==='right'?968:position==='center'?540:markX,y);y+=82}ctx.textAlign='left';
  round(112,690,856,610,layout==='spotlight'?80:36,theme.bg[0]);
  if(deviceImage){try{const ratio=Math.min(680/deviceImage.width,520/deviceImage.height),w=deviceImage.width*ratio,h=deviceImage.height*ratio;ctx.drawImage(deviceImage,540-w/2,735+(520-h)/2,w,h)}catch{}}
  else{
    const phoneX=393,phoneY=738,phoneW=294,phoneH=512;round(phoneX,phoneY,phoneW,phoneH,40,theme.frame);round(phoneX+13,phoneY+13,phoneW-26,phoneH-26,32,theme.screen);
    round(phoneX+27,phoneY+34,phoneW-54,phoneH-68,24,theme.surface);round(phoneX+97,phoneY+19,100,11,7,theme.muted);
    ctx.fillStyle=theme.accent;ctx.font='700 23px Segoe UI,Arial';ctx.textAlign='center';ctx.fillText((p.device||'YOUR DEVICE').slice(0,28),540,1000);ctx.textAlign='left';
  }
  ctx.fillStyle=theme.accent;ctx.font='650 27px Segoe UI,Arial';ctx.fillText((p.device||'All phone models').toUpperCase().slice(0,54),112,1390);
  ctx.fillStyle=theme.text;ctx.font='500 32px Segoe UI,Arial';const desc=(p.description||'Professional service. Contact us for details.').trim().split(/\s+/);line='';lines=[];
  for(const word of desc){const next=line?line+' '+word:word;if(ctx.measureText(next).width>830&&line){lines.push(line);line=word}else line=next}if(line)lines.push(line);
  y=1460;for(const item of lines.slice(0,4)){ctx.fillText(item,112,y);y+=46}
  round(112,1690,856,82,18,theme.accent);ctx.fillStyle=palette==='ivory'?'#fffdf7':'#102219';ctx.font='750 25px Segoe UI,Arial';ctx.textAlign='center';ctx.fillText((p.cta||'MESSAGE US ON WHATSAPP').toUpperCase().slice(0,48),540,1742);ctx.textAlign='left';
  ctx.fillStyle=theme.muted;ctx.font='500 17px Segoe UI,Arial';ctx.fillText('Customer-authorized services only',112,1818);ctx.fillText('Smart Solutions, Seamless Systems.',112,1848);
  if(p.imageCredit){ctx.font='400 12px Segoe UI,Arial';ctx.fillText(('Image credit: '+p.imageCredit).slice(0,115),112,1880)}
  return canvas;
}
const promoImageBrands=[['Apple','apple',['iphone']],['Samsung','samsung',['galaxy']],['Google Pixel','pixel',['google']],['Motorola / Moto','motorola',['moto']],['LG','lg',[]],['Tecno','tecno',[]],['Infinix','infinix',[]],['Huawei','huawei',[]],['Xiaomi / Redmi','xiaomi',['redmi','poco']],['Nokia','nokia',[]],['OnePlus','oneplus',[]],['Oppo','oppo',[]],['Vivo','vivo',[]],['Sony','sony',['xperia']],['Asus','asus',['zenfone','rog']],['Itel','itel',[]],['Realme','realme',[]],['ZTE','zte',[]]];
function promoImageSearch(query,onChoose){
  const results=el('div',{class:'promo-image-results'}),status=el('p',{class:'muted',role:'status'});const term=String(query||'').trim();
  const brand=promoImageBrands.find(([label,key,aliases=[]])=>term.toLowerCase().includes(label.toLowerCase())||[key,...aliases].some(word=>new RegExp('(^|\\W)'+word+'(\\W|$)','i').test(term)));
  const request=async search=>{
    const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:'filetype:bitmap '+search,gsrnamespace:'6',gsrlimit:'20',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'420',format:'json',origin:'*'});
    const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params.toString());if(!response.ok)throw Error('Image search is unavailable');
    const data=await response.json();return Object.values(data.query?.pages||{}).filter(x=>x.imageinfo?.[0]?.thumburl);
  };
  const plain=value=>{const box=document.createElement('span');box.innerHTML=value||'';return box.textContent.trim()};
  const relevant=page=>{
    const title=page.title.replace(/^File:/,'').toLowerCase();
    if(!brand)return true;
    const brandTerms=[brand[1],...brand[2]].map(x=>x.toLowerCase());
    const modelTerms=term.toLowerCase().split(/[^a-z0-9]+/).filter(x=>x.length>2&&!['smartphone','mobile','phone'].includes(x));
    return brandTerms.some(word=>title.includes(word))||modelTerms.some(word=>title.includes(word));
  };
  function showFallback(reason){
    status.textContent=reason+' A ready-to-use device illustration is available for '+(term||'this brand')+'.';
    const image=el('img',{src:promoFallbackImage(term||'Phone'),alt:'Generated '+(term||'phone')+' illustration'});
    const use=btn('Use phone illustration',()=>onChoose(image.src,'Generated phone illustration for '+(term||'phone'),'Original softwaresoft device illustration'),'ghost');
    results.replaceChildren(el('div',{class:'promo-image-option promo-generated-option'},image,el('small',{},'Built-in illustration · '+(term||'Any phone model')),use));
  }
  function showPages(pages,label){
    const unique=[...new Map(pages.filter(relevant).map(page=>[page.title,page])).values()].slice(0,20);
    if(!unique.length){showFallback('No licensed photo matched this search.');return}
    status.textContent=label+' · '+unique.length+' image options from Wikimedia Commons. Each image keeps its file credit.';
    results.replaceChildren(...unique.map(page=>{
      const info=page.imageinfo[0],meta=info.extmetadata||{},author=plain(meta.Artist?.value),license=plain(meta.LicenseShortName?.value),credit=[page.title.replace(/^File:/,''),author,license].filter(Boolean).join(' · ');
      const image=el('img',{src:info.thumburl,alt:page.title,loading:'lazy'});
      const choose=btn('Use image',()=>onChoose(info.thumburl,page.title,credit),'ghost');
      image.onerror=()=>{image.onerror=null;image.src=promoFallbackImage(page.title);choose.disabled=true;choose.textContent='Photo unavailable'};
      return el('div',{class:'promo-image-option'},image,el('small',{},page.title.replace(/^File:/,'')),choose);
    }));
  }
  if(!term){status.textContent='Choose a phone model above or pick a brand below. A built-in phone illustration is always available.';return el('div',{},status,results)}
  status.textContent='Searching photos for '+term+'…';
  (async()=>{
    try{
      const exact=await request('"'+term+'" smartphone phone');
      if(!brand){showPages(exact,'Model search: '+term);return}
      status.textContent='Adding '+brand[0]+' phone photos to the model results…';
      const general=await request(brand[1]+' smartphone mobile phone');showPages([...exact,...general],'Model + '+brand[0]+' search');
    }catch{showFallback('Commons image search is unavailable right now.')}
  })();
  return el('div',{},status,results);
}
function promoFallbackImage(label='Phone'){
  const safe=String(label).replace(/[<>&"']/g,'').slice(0,30)||'Phone';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 260"><rect width="420" height="260" rx="16" fill="#edf4ee"/><rect x="152" y="24" width="116" height="212" rx="23" fill="#17633f"/><rect x="161" y="35" width="98" height="190" rx="16" fill="#f8faf8"/><rect x="188" y="42" width="44" height="6" rx="3" fill="#a9b8ad"/><circle cx="210" cy="211" r="5" fill="#42d98a"/><text x="210" y="142" text-anchor="middle" font-family="Arial" font-size="16" font-weight="700" fill="#17633f">'+safe+'</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
function promoIllustration(label){
  const c=document.createElement('canvas');c.width=700;c.height=850;const x=c.getContext('2d');if(!x)return '';
  const g=x.createLinearGradient(0,0,700,850);g.addColorStop(0,'#163e2c');g.addColorStop(1,'#69bc88');x.fillStyle=g;x.fillRect(0,0,700,850);
  const round=(a,b,w,h,r,color)=>{x.fillStyle=color;x.beginPath();x.roundRect(a,b,w,h,r);x.fill()};
  round(205,90,290,650,48,'#b5d3be');round(217,102,266,626,39,'#11251b');
  const screen=x.createLinearGradient(230,130,470,690);screen.addColorStop(0,'#2e7451');screen.addColorStop(1,'#102d20');round(229,115,242,600,32,screen);round(300,126,100,15,8,'#10251b');
  x.fillStyle='#d7f3df';x.textAlign='center';x.font='700 20px Segoe UI,Arial';x.fillText('DEVICE ILLUSTRATION',350,410);x.font='600 22px Segoe UI,Arial';x.fillText(String(label||'Phone').slice(0,30),350,450);return c.toDataURL('image/png');
}
async function findExactPromoImage(model){
  const clean=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  const target=clean(model.replace(/\([^)]*\)/g,'')).replace(/^apple /,'');if(!target||target==='all phone models')return null;
  const terms=target.split(' ').filter(t=>!['smartphone','phone','mobile'].includes(t)),needle=terms.join(' ');
  const variants=['ultra','pro','plus','max','mini','lite','fe','se','fold','flip'];
  for(const query of ['"'+model.replace(/["()]/g,' ')+'"','"'+terms.join(' ')+'" smartphone']){
    const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:'filetype:bitmap '+query,gsrnamespace:'6',gsrlimit:'30',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'800',format:'json',origin:'*'});
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);let response;
    try{response=await fetch('https://commons.wikimedia.org/w/api.php?'+params,{signal:controller.signal})}finally{clearTimeout(timeout)}if(!response.ok)continue;
    const pages=Object.values((await response.json()).query?.pages||{}),matches=[];
    for(const page of pages){const info=page.imageinfo?.[0];if(!info?.thumburl)continue;const name=clean(page.title.replace(/^File:/i,''));
      if(!(' '+name+' ').includes(' '+needle+' ')||/\b(case|cover|wallpaper|repair|teardown|logo|packaging)\b/.test(name))continue;
      if(variants.some(v=>(' '+name+' ').includes(' '+v+' ')&&!terms.includes(v)))continue;
      const plain=v=>{const el=document.createElement('span');el.innerHTML=v||'';return el.textContent.trim()};
      const license=plain(info.extmetadata?.LicenseShortName?.value),author=plain(info.extmetadata?.Artist?.value);
      if(!/^(CC BY|CC0|Public domain|PD|GFDL)/i.test(license))continue;
      matches.push({url:info.thumburl,credit:[page.title.replace(/^File:/,''),author,license,info.descriptionurl].filter(Boolean).join(' · ')});
    }
    if(matches.length)return matches[0];
  }
  return null;
}
function promotionOptions(p,onChange){
  let appearance={...PromoDesign.defaults,...p.appearance},models=[...(p.supportedModels||[])];
  const service=el('input',{value:p.service||'',placeholder:'Choose or enter a service',list:'promotion-service-types'}),types=el('datalist',{id:'promotion-service-types'},serviceTypes.map(v=>el('option',{value:v})));
  const whatsapp=el('input',{type:'tel',value:p.whatsapp||state.settings.businessWhatsApp||'',placeholder:'+237…'});
  const controls={},fields=[];
  for(const [key,label,options] of [['font','Font',PromoDesign.fonts],['layout','Layout',PromoDesign.layouts],['effect','Effect',PromoDesign.effects],['position','Text position',PromoDesign.positions],['motion','Product motion',PromoDesign.motions],['speed','Motion speed',PromoDesign.speeds]]){
    const select=el('select',{},options.map(v=>el('option',{value:v},v)));select.value=appearance[key];controls[key]=select;select.onchange=()=>{appearance[key]=select.value;onChange()};fields.push(el('div',{class:'field'},el('label',{},label,select)));
  }
  for(const [key,label] of [['primary','Base color'],['accent','Accent color']]){
    const input=el('input',{type:'color',value:appearance[key]});controls[key]=input;input.oninput=()=>{appearance[key]=input.value;onChange()};fields.push(el('div',{class:'field'},el('label',{},label,input)));
  }
  const search=el('input',{type:'search',placeholder:'Search supported phone models'}),tags=el('div',{class:'promotion-model-tags'}),results=el('div',{class:'promotion-model-results'});
  function drawModels(){tags.replaceChildren(...models.map(m=>btn(m+' ×',()=>{models=models.filter(x=>x!==m);drawModels()},'ghost')));const q=search.value.trim().toLowerCase();
    const found=q?[...new Set(catalog.filter(x=>(x.brand+' '+x.model+' '+x.code).toLowerCase().includes(q)).map(x=>x.brand+' '+x.model))].filter(x=>!models.includes(x)).slice(0,12):[];
    results.replaceChildren(...found.map(m=>btn(m,()=>{if(models.length<300)models.push(m);search.value='';drawModels()},'ghost')));
  }
  search.oninput=drawModels;const add=btn('Add typed model',()=>{const v=search.value.trim();if(v&&models.length<300&&!models.includes(v))models.push(v);search.value='';drawModels()},'ghost');drawModels();
  const node=el('section',{class:'promotion-controls'},el('div',{class:'fields'},el('div',{class:'field'},el('label',{},'Service to announce',service),types),el('div',{class:'field'},el('label',{},'Business WhatsApp',whatsapp)),fields),
    el('div',{class:'promotion-models'},el('strong',{},'Supported models'),search,results,add,tags));
  return {node,get value(){return {service:service.value.trim(),whatsapp:whatsapp.value,appearance:{...appearance},supportedModels:[...models]}},setAppearance(next){appearance={...next};for(const key in controls)controls[key].value=appearance[key]}};
}
function promoImageLink(value){
  let url;try{url=new URL(value.trim())}catch{throw Error('Paste a full HTTPS image address.')}
  for(let i=0;i<2;i++){
    if(!/^(www\.)?google\.(com|co\.uk|cm|fr|de|ca|co\.in|com\.au|co\.za|ng)$/i.test(url.hostname))break;
    const nested=url.searchParams.get('imgurl')||url.searchParams.get('url');if(!nested)break;
    try{url=new URL(nested)}catch{throw Error('Copy the image address from the Google result.')}
  }
  const host=url.hostname.toLowerCase();
  if(url.protocol!=='https:'||url.username||url.password||url.port||!host.includes('.')||/^[\d.]+$/.test(host)||host.includes(':')||/(^|\.)(localhost|local|internal|lan)$/.test(host))throw Error('Use a public HTTPS image address.');
  return url.href;
}
async function normalizeLinkedPromoImage(blob){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('This image could not be decoded. Try JPEG or PNG.'));i.src=url});
    const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing is unavailable.');ctx.drawImage(img,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/png');if(data.length>1400000){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);data=canvas.toDataURL('image/jpeg',.78)}
    if(data.length>1500000)throw Error('The image is too large. Try a smaller image.');return data;
  }finally{URL.revokeObjectURL(url)}
}
async function importPromoImageLink(value){
  const url=promoImageLink(value),limit=6*1024*1024;let blob;
  try{
    if(/^(share\.google|images\.app\.goo\.gl)$/i.test(new URL(url).hostname))throw Error('Resolve Google share link');
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
    const rawType=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase(),type=['image/jpg','image/pjpeg'].includes(rawType)?'image/jpeg':rawType;
    if(!response.ok||!/^image\/(jpeg|png|webp|avif|gif)$/.test(type)||!response.body||Number(response.headers.get('content-length')||0)>limit)throw Error('Image unavailable');
    const reader=response.body.getReader(),parts=[];let size=0;
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Image too large')}parts.push(value)}
    blob=new Blob(parts,{type});
  }catch{
    if(!workspaceSync?.can('promotions'))throw Error('Administrator permission to manage promotions is required, or upload the image.');
    const result=await promotionRequest({action:'import-image',url});
    if(!result.image)throw Error('The image could not be imported. Upload it instead.');
    const match=/^data:(image\/(?:jpeg|png|webp|avif|gif));base64,([A-Za-z0-9+/]+=*)$/.exec(result.image);
    if(!match)throw Error('The import service returned an unsupported image.');
    const binary=atob(match[2]),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));blob=new Blob([bytes],{type:match[1]});
  }
  return normalizeLinkedPromoImage(blob);
}
function promoForm(existing){
  const p=existing||{title:'',device:'',description:'',cta:'MESSAGE US ON WHATSAPP',imageUrl:'',imageData:'',layout:'signature',palette:'emerald',design:'emerald-signature'};
  let selected=p.imageData||p.imageUrl||'',imageCredit=p.imageCredit||'',selectedModel=p.device||'',imageSource='manual',importedLink='';let imageBusy=false;
  const title=el('input',{value:p.title,placeholder:'e.g. FRP service now available',maxlength:80}),device=el('input',{value:p.device,placeholder:'Search any brand or model',list:'promo-device-options',maxlength:90});
  const suggestions=el('datalist',{id:'promo-device-options'});const desc=el('textarea',{placeholder:'Add a short description for your clients',maxlength:240});desc.value=p.description||'';
  const cta=el('input',{value:p.cta||'MESSAGE US ON WHATSAPP',maxlength:48});
  const designSelect=el('select',{},...promoDesigns.map(x=>el('option',{value:x.id},x.name)));const selectedDesign=promoDesignFor(p);designSelect.value=p.design||selectedDesign.id;
  const imageInput=el('input',{type:'file',accept:'image/*'}),imageLink=el('input',{type:'url',placeholder:'Paste image address or Google image-result link','aria-label':'Image link'}),preview=el('div',{class:'promo-preview'}),resultBox=el('div',{class:'promo-search-area'}),error=el('p',{class:'muted',role:'alert'});
  const options=promotionOptions(p,()=>drawPreview());
  let searchTimer;
  function updateSuggestions(){clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const q=device.value.trim().toLowerCase();suggestions.replaceChildren(...(q?catalog.filter(x=>[x.brand,x.model,x.code].join(' ').toLowerCase().includes(q)).slice(0,12).map(x=>el('option',{value:x.brand+' '+x.model+(x.code?' ('+x.code+')':'')})):[]));},100)}
  let stopMotion=()=>{};
  const previewStatus=el('p',{class:'promo-preview-status',role:'status','aria-live':'polite'},'Preparing preview…');
  const playButton=btn('Pause',()=>{if(stopMotion.isPlaying?.())stopMotion.pause();else stopMotion.play?.()},'ghost');
  const restartButton=btn('Replay',()=>stopMotion.restart?.(),'ghost');
  function drawPreview(){stopMotion();const canvas=el('canvas',{class:'promo-motion-preview',width:PromoMotion.W,height:PromoMotion.H,'aria-label':'Animated promotion preview'});
    const data={...options.value,business:state.settings.business,title:title.value,device:device.value,description:desc.value};
    preview.replaceChildren(canvas);playButton.disabled=false;restartButton.disabled=false;
    stopMotion=PromoMotion.preview(canvas,data,selected,{status:(message,playing)=>{previewStatus.textContent=message;playButton.textContent=playing?'Pause':'Play'},
      error:()=>{preview.replaceChildren(PromoDesign.card({...data,image:selected},false));previewStatus.textContent='Motion could not play in this browser. Showing a still preview.';playButton.disabled=true;restartButton.disabled=true}})}
  [title,device,desc,cta].forEach(x=>x.addEventListener('input',()=>{if(x===device){updateSuggestions();if(imageSource==='search'&&selected&&device.value.trim()!==selectedModel){selected='';imageCredit=''}}drawPreview()}));designSelect.addEventListener('change',drawPreview);
  imageInput.onchange=async()=>{const f=imageInput.files?.[0];if(!f||imageBusy)return;imageBusy=true;error.textContent='Loading image…';try{if(!f.type.startsWith('image/')||f.size>12*1024*1024)throw Error('Choose an image under 12 MB.');selected=await resizePhoto(f);selectedModel=device.value.trim();imageSource='manual';imageCredit='';error.textContent='Uploaded image selected.';drawPreview()}catch(e){error.textContent=e.message||'Could not read the image.'}finally{imageBusy=false;imageInput.value=''}};
  const linkStatus=el('p',{class:'promo-link-status',role:'status','aria-live':'polite'}),linkThumb=el('img',{class:'promo-link-thumb',alt:'Imported image preview',hidden:true});
  const importLinkButton=btn('Import image link',importLink,'subtle');
  async function importLink(){
    if(imageBusy||!imageLink.value.trim())return false;const value=imageLink.value;imageBusy=true;importLinkButton.disabled=true;linkStatus.textContent='Importing image…';
    try{const url=promoImageLink(value),image=await importPromoImageLink(url);if(imageLink.value!==value){linkStatus.textContent='Link changed. Import the new link.';return false}
      selected=image;selectedModel=device.value.trim();imageSource='manual';importedLink=value;imageCredit='Image source: '+new URL(url).hostname;
      linkThumb.src=image;linkThumb.hidden=false;linkStatus.textContent='Image imported. It will be used in the motion preview.';drawPreview();
      previewWrap.scrollIntoView({block:'nearest',behavior:'smooth'});return true;
    }catch(e){linkStatus.textContent=e.message||'Could not import this image. Try uploading it.';return false}
    finally{imageBusy=false;importLinkButton.disabled=false}
  }
  imageLink.addEventListener('paste',()=>setTimeout(()=>importLink(),0));
  imageLink.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();importLink()}});
  imageLink.addEventListener('input',()=>{if(imageLink.value!==importedLink){linkStatus.textContent='';linkThumb.hidden=true}});
  function chooseImage(url,name,credit){selected=url;selectedModel=device.value.trim();imageSource='manual';imageCredit=credit||name;error.textContent='Image selected. Credit will be included in the exported promo.';drawPreview()}
  function loadSearch(query=device.value){resultBox.replaceChildren(promoImageSearch(query,chooseImage))}
  async function findExact(){
    const model=device.value.trim();if(!model){error.textContent='Enter a specific phone model first.';return}
    imageBusy=true;error.textContent='Searching for an exact model photo…';
    try{const match=await findExactPromoImage(model);if(device.value.trim()!==model)return;
      if(match){selected=match.url;imageCredit=match.credit;error.textContent='Exact model photo selected from Wikimedia Commons.'}
      else{selected=promoIllustration(model);imageCredit='Original softwaresoft illustration · '+model;error.textContent='No licensed exact-model photo found. An illustration was selected.'}
      selectedModel=model;imageSource='search';drawPreview();
    }catch{if(device.value.trim()===model){selected=promoIllustration(model);selectedModel=model;imageSource='search';imageCredit='Original softwaresoft illustration · '+model;error.textContent='Photo search unavailable. An illustration was selected.';drawPreview()}}
    finally{imageBusy=false}
  }
  let generating=false;const generateButton=btn('✦ Generate design',generate,'generate-button');
  async function generate(){
    if(imageBusy||generating)return;generating=true;if(!title.value.trim()&&options.value.service)title.value=options.value.service+' now available';
    generateButton.disabled=true;generateButton.textContent='Matching colors and motion…';
    try{if(imageLink.value.trim()&&imageLink.value!==importedLink&&!await importLink())return;
      const previous=JSON.stringify(options.value.appearance);let next;do{next=PromoDesign.generate()}while(JSON.stringify(next)===previous);
      options.setAppearance(next);drawPreview();previewWrap.scrollIntoView({block:'nearest',behavior:'auto'});
      if(device.value.trim()&&!selected)await findExact();const hue=await PromoDesign.imageHue(selected);
      if(hue!==null){options.setAppearance(PromoDesign.generate(hue));drawPreview()}
      previewWrap.scrollIntoView({block:'nearest',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      toast(hue===null?'Fresh motion design generated':'Motion design matched to the image colors');
    }catch{previewStatus.textContent='Design is ready. Choose a photo to match its colors.'}finally{generating=false;generateButton.disabled=false;generateButton.textContent='✦ Generate design'}
  }
  const brandShortcuts=el('div',{class:'promo-brand-shortcuts'},...promoImageBrands.map(([label])=>btn(label,()=>loadSearch(label+' smartphone'),'ghost')));
  const previewWrap=el('aside',{class:'promo-preview-wrap',id:'promotion-live-preview'},el('div',{class:'promo-preview-heading'},el('h3',{},'Live motion preview'),generateButton),preview,
    el('div',{class:'promo-playback'},playButton,restartButton),previewStatus);
  drawPreview();
  const editor=el('div',{class:'promo-editor'},el('div',{class:'fields'},
    el('div',{class:'field'},el('label',{},'Offer headline',title)),
    el('div',{class:'field'},el('label',{},'Phone brand or model',device),suggestions),
    el('div',{class:'field full'},el('label',{},'Client message',desc)),
    el('div',{class:'field full'},el('label',{},'Button text',cta)),
    options.node,
    el('div',{class:'field full promo-image-control'},el('strong',{},'Device photos'),btn('Find exact model photo',findExact,'subtle'),btn('Browse model and brand photos',loadSearch,'ghost'),el('label',{},'Upload your own phone image',imageInput),
      el('div',{class:'promo-link-import'},el('label',{class:'promo-link-label'},'Paste image link',imageLink),importLinkButton,linkStatus,linkThumb,el('small',{},'Paste a Google image share link or direct image address. Use images you have permission to share.')),
      brandShortcuts,resultBox)),error,
    previewWrap,
    el('div',{class:'form-actions'},btn('Cancel',()=>{promoEditing=null;promoEditorOpen=false;render()},'ghost'),btn(existing?'Save changes':'Save promo',async()=>{
      if(imageBusy){error.textContent='Wait for the image to finish loading.';return}
      if(!title.value.trim()){error.textContent='Enter a service headline.';return}
      const design=promoDesignFor(designSelect.value);const record={...p,...options.value,id:existing?.id||uid(),title:title.value.trim(),device:device.value.trim()||'All phone models',description:desc.value.trim(),cta:cta.value.trim()||'MESSAGE US ON WHATSAPP',design:design.id,layout:options.value.appearance.layout,palette:design.palette,imageData:selected.startsWith('data:image/')?selected:'',imageUrl:selected.startsWith('http')?selected:'',imageCredit,updatedAt:today()};
      if(record.published){try{await publishPromotion(record,true)}catch(e){error.textContent=e.message;return}}
      const previous=state.promos;
      if(existing)state.promos=state.promos.map(x=>x.id===existing.id?record:x);else state.promos.push(record);
      if(save()){promosLoaded=false;promoEditing=null;promoEditorOpen=false;render();toast('Promotion saved')}
      else state.promos=previous;
    })));
  const fields=editor.querySelector('.fields'),actions=editor.querySelector('.form-actions');
  const formPane=el('div',{class:'promo-editor-fields'},fields,error,actions,el('div',{class:'promo-form-preview-actions'},btn('Generate & preview',generate,'generate-button'),btn('Show live preview',()=>previewWrap.scrollIntoView({block:'start',behavior:'smooth'}),'ghost')));
  editor.replaceChildren(el('div',{class:'promo-editor-layout'},formPane,previewWrap));return editor;
}
function promoDownload(p){
  const finish=image=>{try{const canvas=promoCardCanvas(p,image),a=el('a',{href:canvas.toDataURL('image/png'),download:'softwaresoft-service-'+(p.device||'phone').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.png'});document.body.append(a);a.click();a.remove()}catch{toast('Could not create the promo image. Try a different device image.')}};
  if(!p.imageData&&!p.imageUrl){finish(null);return}
  const img=new Image();img.crossOrigin='anonymous';img.onload=()=>finish(img);img.onerror=()=>{toast('The selected image could not be loaded for download. Choose or upload another one.');finish(null)};img.src=p.imageData||p.imageUrl;
}
async function promoImageBlob(p){
  let image=null;if(p.imageData||p.imageUrl)image=await new Promise(resolve=>{const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=p.imageData||p.imageUrl});
  return new Promise((resolve,reject)=>promoCardCanvas(p,image).toBlob(blob=>blob?resolve(blob):reject(Error('Image unavailable')),'image/png'));
}
function promoShare(p){
  if(!p.published){toast('Publish this promotion first to share its interactive page.');return}
  const link=PromoDesign.url(p.id),filename='softwaresoft-'+(p.service||'promotion').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.mp4';
  clearSharePreview();const generation=shareGeneration,caption=el('textarea',{rows:5,'aria-label':'Promotion message'});
  caption.value=[p.title,p.device,p.description,'Check supported models and order: '+link].filter(Boolean).join('\n');
  const phone=el('input',{type:'tel',placeholder:'+237… (optional)'}),status=el('p',{class:'share-help',role:'status'},'Preparing your motion video…');
  const chat=el('a',{class:'linkbutton share-primary',href:'#',target:'_blank',rel:'noopener noreferrer'},'Open WhatsApp with message');
  const update=()=>{const digits=whatsappDigits(phone.value);chat.href='https://wa.me/'+(digits||'')+'?text='+encodeURIComponent(caption.value)};
  phone.oninput=update;caption.oninput=update;chat.onclick=e=>{if(phone.value.trim()&&!whatsappDigits(phone.value)){e.preventDefault();status.textContent='Enter the full WhatsApp number with country code.'}};update();
  const preview=el('div',{class:'share-preview'}),actions=el('div',{class:'share-actions'}),native=btn('Share motion video',()=>{},'share-primary');native.disabled=true;actions.append(native,chat);
  const copy=btn('Copy message and link',async()=>{try{await navigator.clipboard.writeText(caption.value);toast('Message copied')}catch{caption.focus();caption.select()}},'ghost');
  actions.append(copy,el('a',{class:'linkbutton ghost',href:link,target:'_blank',rel:'noopener noreferrer'},'Preview client page'));
  openModal('Share motion promotion',el('div',{class:'share-panel'},status,preview,actions,el('p',{class:'share-help'},'Choose WhatsApp in the share sheet. On desktop, save the video and attach it in the chat. Keep the page link in the message for ordering.'),
    el('div',{class:'field'},el('label',{},'Recipient WhatsApp number (optional)',phone)),el('div',{class:'field'},el('label',{},'Message',caption))));
  const data={...p,business:state.settings.business};
  PromoMotion.exportVideo(data,n=>{if(generation!==shareGeneration||!$('modal').open)throw new DOMException('Cancelled','AbortError');status.textContent='Preparing motion video… '+Math.round(n*100)+'%'}).then(blob=>{
    if(generation!==shareGeneration||!$('modal').open)return;
    sharePreviewUrl=URL.createObjectURL(blob);const video=el('video',{src:sharePreviewUrl,controls:true,loop:true,playsInline:true,class:'promo-share-video'});
    preview.replaceChildren(video,el('a',{class:'linkbutton ghost',href:sharePreviewUrl,download:filename},'Save MP4 video'));
    status.textContent='Motion video ready. The client page link stays in your message.';
    const file=new File([blob],filename,{type:'video/mp4'});
    if(navigator.share&&navigator.canShare?.({files:[file]})){native.disabled=false;native.onclick=()=>navigator.share({files:[file],text:caption.value,title:p.title}).catch(e=>{if(e.name!=='AbortError')status.textContent='Share sheet unavailable. Save the video and open WhatsApp.'})}
    else native.remove();
  }).catch(e=>{if(generation!==shareGeneration||e.name==='AbortError')return;native.remove();status.textContent=e.message||'Video export failed. You can still share the client link.'});
}
async function promotionRequest(body){
  if(['save','import-image'].includes(body.action)){
    if(!workspaceSync?.can('promotions'))throw Error('Administrator permission to manage promotions is required.');
    return workspaceSync.staffAction('promotion-action',{body});
  }
  const endpoint=portalConfig.endpoint?.replace(/client-portal$/,'service-promotions');if(!endpoint)throw Error('Promotion cloud settings are missing.');
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:portalConfig.publishableKey},body:JSON.stringify(body)});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'Could not connect to promotions.');return result;
}
async function allPublishedPromos(){
  const rows=[];let offset=0;
  do{const page=await promotionRequest({action:'list',offset});rows.push(...(page.promotions||[]));if(page.nextOffset==null)break;if(page.nextOffset<=offset)throw Error('Could not load the next promotion page.');offset=page.nextOffset}while(true);
  return rows;
}
async function publishPromotion(p,published){
  if(!workspaceSync?.can('promotions'))throw Error('Administrator permission to manage promotions is required.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.id))throw Error('Save a new promotion in the online desk before publishing.');
  const whatsapp=whatsappDigits(p.whatsapp||state.settings.businessWhatsApp||'');
  if(published&&(!p.service||!whatsapp))throw Error('Choose a service and enter the business WhatsApp number with country code.');
  const content={title:p.title,service:p.service||p.title,description:p.description,device:p.device,cta:p.cta,business:state.settings.business,whatsapp,image:p.imageData||p.imageUrl||'',imageCredit:p.imageCredit,supportedModels:p.supportedModels||[],appearance:p.appearance||PromoDesign.defaults};
  await promotionRequest({action:'save',id:p.id,published,content});
}
let publishedPromos=[],promosLoaded=false,promosLoading=false;
async function loadPublishedPromos(){
  if(promosLoading)return;promosLoading=true;
  try{const rows=await allPublishedPromos();publishedPromos=rows.map(row=>({...row.content,id:row.id,published:true,imageData:row.content.image?.startsWith('data:')?row.content.image:'',imageUrl:row.content.image?.startsWith('https:')?row.content.image:'',updatedAt:row.updated_at}));}
  catch(e){toast(e.message||'Could not load published promotions.')}finally{promosLoaded=true;promosLoading=false;if(current==='Promotion services'&&!promoEditorOpen)render()}
}
async function setPromotionPublished(p,enabled){
  try{await publishPromotion(p,enabled);p.published=enabled;const index=state.promos.findIndex(x=>x.id===p.id);if(index<0)state.promos.push(p);else state.promos[index]=p;
    if(!save())return;promosLoaded=false;await loadPublishedPromos();render();toast(enabled?'Promotion published':'Promotion removed from client page');
  }catch(e){toast(e.message||'Could not update the promotion.')}
}
function promosView(){
  if(promoEditorOpen)return el('div',{},heading(promoEditing?'Edit promotion':'New promotion','Generate a design and choose the models clients can check.'),promoForm(promoEditing));
  if(!promosLoaded&&!promosLoading)queueMicrotask(loadPublishedPromos);
  const local=state.promos.map(p=>p.published?(publishedPromos.find(x=>x.id===p.id)||p):p);
  const combined=[...local,...publishedPromos.filter(p=>!local.some(x=>x.id===p.id))];
  const cards=combined.reverse().map(p=>el('article',{class:'promo-saved-card'},el('div',{class:'promo-saved-thumb'},el('span',{},'S'),el('strong',{},p.device||'All phone models')),el('div',{class:'promo-saved-info'},el('h3',{},p.title),el('p',{class:'muted'},(p.published?'Published · ':'Draft · ')+(p.description||'Service announcement')),el('div',{class:'row-actions'},btn('Edit',()=>{promoEditing=p;promoEditorOpen=true;render()},'ghost'),btn(p.published?'Unpublish':'Publish',()=>setPromotionPublished(p,!p.published),'subtle'),p.published?btn('Share motion',()=>promoShare(p)):null,btn('Download PNG',()=>promoDownload(p),'ghost'),btn('Delete',async()=>{if(!confirm('Delete this saved promo?'))return;if(p.published){await setPromotionPublished(p,false);if(p.published)return}state.promos=state.promos.filter(x=>x.id!==p.id);if(save())render()},'danger')))));
  const start=()=>{promoEditing=null;promoEditorOpen=true;render()};
  return el('div',{},heading('Promotion services','Manage client-facing service pages and share interactive announcements.',btn('+ New promotion',start)),
    el('div',{class:'actions'},el('a',{class:'linkbutton',href:PromoDesign.url(),target:'_blank',rel:'noopener noreferrer'},'Open client promotions'),btn('Refresh published',loadPublishedPromos,'ghost')),
    el('section',{class:'promo-intro'},el('div',{class:'eyebrow'},'softwaresoft · Service announcements'),el('h2',{},'Turn a service update into a shareable post.'),el('p',{class:'muted'},'Search across phone brands and models, add your service details, preview the branded layout, and save a PNG for WhatsApp.')),
    panel('Saved promos',cards.length?el('div',{class:'promo-saved-list'},cards):empty('No service promos yet','Create a post for a service you want clients to know about.',btn('+ New service promo',start))));
}
function invoiceForm(job){
  const existing=state.invoices.find(i=>i.jobId===job.id);
  if(existing){invoiceDetail(existing);return}
  const amount=el('div',{class:'invoice-total'}),error=el('p',{class:'muted',role:'alert'});
  const currency=job.receiptCurrency||state.settings.currency,deposit=job.deposit||0;
  const charge=field('Service charge','charge',job.labor||0,'number',{required:true});
  const chargeInput=charge.querySelector('input');
  if(job.signature?.length)chargeInput.readOnly=true;
  const draw=()=>{amount.textContent='Total '+invoiceMoney(number(chargeInput.value),currency)+' · Balance '+invoiceMoney(Math.max(0,number(chargeInput.value)-deposit),currency)};
  chargeInput.oninput=draw;
  const f=el('form',{},el('div',{class:'notice'},'Job: '+job.model+' · '+job.customer),charge,error,amount,
    el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),el('button',{type:'submit'},'Create invoice')));
  f.onsubmit=e=>{
    e.preventDefault();
    if(state.invoices.some(i=>i.jobId===job.id)){error.textContent='An invoice already exists for this job.';return}
    const value=number(chargeInput.value);
    if(!Number.isFinite(value)||value<=0){error.textContent='Enter a valid service charge.';return}
    const finalLines=[{description:jobServiceLabel(job),qty:1,price:value}];
    const year=today().slice(0,4),prefix='INV-'+year+'-';let sequence=1;
    const used=new Set(state.invoices.map(i=>i.number));while(used.has(prefix+String(sequence).padStart(4,'0')))sequence++;
    const inv={id:uid(),number:prefix+String(sequence).padStart(4,'0'),jobId:job.id,customer:job.customer,contact:job.contact||'',model:job.model,date:today(),currency,business:state.settings.business,lines:finalLines,deposit,paid:deposit>=value,paidDate:deposit>=value?today():''};
    state.invoices.push(inv);const saved=save();render();invoiceDetail(inv);if(saved)toast('Invoice created');
  };
  draw();openModal('Create invoice',f);
}
function invoiceMoney(v,currency){
  return new Intl.NumberFormat('en',{style:'currency',currency:currency||state.settings.currency,maximumFractionDigits:['XAF','XOF','NGN'].includes(currency)?0:2}).format(number(v));
}
function invoiceWhatsAppText(i){
  return [i.business||state.settings.business,'Invoice '+i.number,'Date: '+(i.date||''),
    'Client: '+(i.customer||''),'Device: '+(i.model||''),'',
    ...i.lines.map(l=>l.description+' × '+l.qty+' — '+invoiceMoney(l.qty*l.price,i.currency)),
    '', 'Total: '+invoiceMoney(total(i.lines),i.currency),
    'Deposit: '+invoiceMoney(i.deposit||0,i.currency),'Balance: '+invoiceMoney(i.paid?0:Math.max(0,total(i.lines)-(i.deposit||0)),i.currency),
    'Status: '+(i.paid?'Paid':'Unpaid')].join('\n');
}
function invoiceImageBlob(i){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)return Promise.reject(Error('Canvas unavailable'));
  const lines=invoiceWhatsAppText(i).split('\n'),rows=[];canvas.width=900;ctx.font='26px Arial';
  for(const line of lines){let part='';for(const word of line.split(/\s+/)){const next=part?part+' '+word:word;if(part&&ctx.measureText(next).width>780){rows.push(part);part=word}else part=next}rows.push(part)}
  canvas.height=Math.max(420,230+rows.length*39);ctx.fillStyle='#f5f8f5';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#16482f';ctx.fillRect(0,0,canvas.width,155);
  ctx.fillStyle='#fff';ctx.font='bold 38px Arial';ctx.fillText(i.business||state.settings.business||'softwaresoft',55,65);ctx.font='20px Arial';ctx.fillText('INCORPORATED | SYSTEMS  ·  SERVICE INVOICE',55,110);
  ctx.fillStyle='#203329';ctx.font='26px Arial';rows.forEach((line,n)=>ctx.fillText(line,55,210+n*39));
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Invoice image unavailable')),'image/png'));
}
function whatsappInvoice(i){
  openWhatsAppShare({title:'Share invoice',number:i.contact||'',message:invoiceWhatsAppText(i),makeImage:()=>invoiceImageBlob(i),filename:'softwaresoft-invoice-'+(i.number||'invoice')+'.png'});
}
function invoiceDetail(i){
  const sheet=el('section',{class:'invoice-sheet'},el('h2',{},i.business||state.settings.business),el('p',{},'Invoice '+i.number),
    el('hr'),el('p',{},'Customer · '+i.customer),el('p',{},'Device · '+i.model),el('p',{},'Date · '+i.date),
    el('p',{},'Status · '+(i.paid?'Paid '+(i.paidDate||''):'Unpaid')),
    table(['Description','Qty','Unit price','Amount'],i.lines.map(l=>[l.description,l.qty,invoiceMoney(l.price,i.currency),invoiceMoney(l.qty*l.price,i.currency)])),
    el('div',{class:'invoice-total'},'Total '+invoiceMoney(total(i.lines),i.currency)),
    el('p',{},'Deposit · '+invoiceMoney(i.deposit||0,i.currency)),
    el('p',{},'Balance · '+invoiceMoney(i.paid?0:Math.max(0,total(i.lines)-(i.deposit||0)),i.currency)));
  const actions=el('div',{class:'form-actions'},btn('Open client WhatsApp chat',()=>whatsappInvoice(i)),btn('Print / PDF',()=>window.print(),'ghost'),
    !i.paid?btn('Mark paid',()=>{i.paid=true;i.paidDate=today();const saved=save();render();invoiceDetail(i);if(saved)toast('Payment recorded')}):null);
  openModal(i.number,el('div',{},sheet,actions));
}
function invoicesView(){
  const choose=()=>{
    const eligible=state.jobs.filter(j=>!state.invoices.some(i=>i.jobId===j.id));
    if(!eligible.length){openModal('Create invoice',empty('No uninvoiced jobs','Create a repair job first.',btn('New repair job',()=>jobForm())));return}
    const f=el('form',{},field('Repair job','job',eligible[0].id,'select',{options:eligible.map(j=>({value:j.id,label:j.model+' · '+j.customer}))}),
      el('div',{class:'form-actions'},el('button',{type:'submit'},'Continue')));
    f.onsubmit=e=>{e.preventDefault();const job=state.jobs.find(j=>j.id===f.elements.job.value);if(job)invoiceForm(job)};
    openModal('Select repair job',f);
  };
  const rows=[...state.invoices].reverse().map(i=>[i.number,i.customer,i.date,invoiceMoney(total(i.lines),i.currency),badge(i.paid?'Paid':'Unpaid'),btn('View',()=>invoiceDetail(i),'ghost')]);
  return el('div',{},heading('Invoices','Create, print and track payments for repair jobs.',btn('+ Create invoice',choose)),
    panel('Invoice register',rows.length?table(['Invoice','Customer','Date','Total','Status',''],rows):empty('No invoices yet','Create an invoice from a repair job.')));
}
function catalogView(){
  const q=el('input',{type:'search',placeholder:'Search model, code or chipset','aria-label':'Search phone catalog'});
  const brands=[...new Set(catalog.map(p=>p.brand))].sort((a,b)=>a.localeCompare(b));
  const brand=el('select',{'aria-label':'Filter by brand'},el('option',{value:''},'All brands'),brands.map(b=>el('option',{value:b},b)));
  const results=el('div'),count=el('p',{class:'muted'}),pager=el('div',{class:'pager'});let matches=catalog;
  const pageSize=30;
  function draw(){
    const pages=Math.max(1,Math.ceil(matches.length/pageSize));catalogPage=Math.min(catalogPage,pages-1);
    count.textContent=matches.length.toLocaleString()+(matches.length===1?' entry':' entries');
    results.replaceChildren(matches.length?table(['Brand','Model','Model code','Chipset',''],matches.slice(catalogPage*pageSize,(catalogPage+1)*pageSize).map(p=>[
      p.brand,p.model,p.code||'—',p.chip||'—',btn('Details',()=>openModal(p.brand+' '+p.model,
        el('dl',{class:'detail-list'},el('dt',{},'Brand'),el('dd',{},p.brand),el('dt',{},'Model'),el('dd',{},p.model),el('dt',{},'Model codes'),el('dd',{},p.code||'Not recorded'),el('dt',{},'Chipset'),el('dd',{},p.chip||'Not recorded'))),'ghost')
    ])):empty('No matching devices','Try a different model, code or chipset.'));
    const prev=btn('Previous',()=>{catalogPage--;draw()},'ghost'),next=btn('Next',()=>{catalogPage++;draw()},'ghost');
    prev.disabled=catalogPage===0;next.disabled=catalogPage>=pages-1;
    pager.replaceChildren(prev,el('span',{},'Page '+(catalogPage+1)+' of '+pages),next);
  }
  function filter(){const terms=q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);matches=catalog.filter(p=>(!brand.value||p.brand===brand.value)&&terms.every(t=>[p.brand,p.model,p.code,p.chip].join(' ').toLowerCase().includes(t)));catalogPage=0;draw()}
  q.oninput=filter;brand.onchange=filter;draw();
  const view=el('div',{},heading('Phone catalog','Search model names, identifiers and chipsets. Regional variants may differ.'),
    panel('Device directory',el('div',{},el('div',{class:'toolbar'},q,brand),count,results,pager)));
  view.focusSearch=()=>q.focus();return view;
}
function resourcesView(){
  const link=(title,description,url)=>el('div',{class:'quick-card'},el('strong',{},title),el('small',{},description),el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},'Open Apple resource ↗'));
  return el('div',{},heading('Update resources','Official Apple information for iPhone and iPad updates.'),
    firmwarePanel(false),
    panel('Apple resources',el('div',{class:'quick-grid'},
      link('Windows · Apple Devices','Apple’s guide to updating with a Windows PC.','https://support.apple.com/guide/devices-windows/update-the-software-on-your-apple-device-mchl0e5e3d56/windows'),
      link('Mac · Finder','Apple’s guide to updating with Finder.','https://support.apple.com/109046'),
      link('Software lookup','Apple’s public software release metadata.','https://gdmf.apple.com/v2/pmv'),
      link('Wireless updates','Apple’s support site for device updates.','https://support.apple.com/guide/iphone/update-ios-iph3e504502/ios')
    )),el('div',{class:'notice'},'Update availability depends on the device. Apple’s tools handle device updates. Device Desk does not install firmware.'));
}
function downloadBackup(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const a=el('a',{href:url,download:'softwaresoft-device-desk-'+today()+'.json'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const adminIterations=150000;
function makeAdminSalt(){const bytes=new Uint8Array(16);if(!globalThis.crypto?.getRandomValues)throw Error('Secure password storage is unavailable in this browser.');globalThis.crypto.getRandomValues(bytes);return [...bytes].map(v=>v.toString(16).padStart(2,'0')).join('')}
async function adminPasswordDigest(password,salt,iterations=adminIterations){
  if(!globalThis.crypto?.subtle)throw Error('Secure password storage needs HTTPS or a modern browser.');
  const saltBytes=Uint8Array.from(String(salt).match(/.{2}/g)||[],hex=>parseInt(hex,16));
  const key=await globalThis.crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await globalThis.crypto.subtle.deriveBits({name:'PBKDF2',salt:saltBytes,iterations,hash:'SHA-256'},key,256);
  return [...new Uint8Array(bits)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
async function verifyAdminPassword(password){
  const auth=state.settings.adminAuth;if(!auth?.hash||!auth.salt)return false;
  try{return await adminPasswordDigest(password,auth.salt,auth.iterations||adminIterations)===auth.hash}catch{return false}
}
async function unlockAdmin(password){if(!await verifyAdminPassword(password))return false;adminUnlocked=true;render();workspaceSync?.schedule();queuePortalSync();return true}
async function saveAdminPassword(password,currentPassword=''){
  if(state.settings.adminAuth?.hash&&!await verifyAdminPassword(currentPassword))return false;
  const previous=state.settings.adminAuth;
  try{const salt=makeAdminSalt(),hash=await adminPasswordDigest(password,salt);state.settings={...state.settings,adminAuth:{salt,hash,iterations:adminIterations}};if(!save()){state.settings={...state.settings,adminAuth:previous};return false}return true}catch(error){toast(error.message||'Could not create the administrator password.');return false}
}
function adminPasswordForm(){
  const existing=Boolean(state.settings.adminAuth?.hash),current=existing?field('Current administrator password','currentPassword','','password',{required:true}):null;
  const next=field('New administrator password','newPassword','','password',{required:true}),again=field('Confirm password','confirmPassword','','password',{required:true}),error=el('p',{class:'muted',role:'alert'});
  const f=el('form',{},el('div',{class:'notice'},'This password locks the staff workspace on this browser. Choose at least 8 characters.'),el('div',{class:'fields'},current,next,again),error,el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),el('button',{type:'submit'},existing?'Update password':'Create password')));
  f.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(f));if(d.newPassword.length<8){error.textContent='Use at least 8 characters.';return}if(d.newPassword!==d.confirmPassword){error.textContent='The passwords do not match.';return}if(!await saveAdminPassword(d.newPassword,d.currentPassword||'')){error.textContent=existing?'Current password is incorrect, or the password could not be saved.':'Could not save the password in this browser.';return}closeModal();lockAdmin();toast('Administrator password enabled')};
  openModal(existing?'Change administrator password':'Create administrator password',f);
}
function lockAdmin(){if(!state.settings.adminAuth?.hash){toast('Create an administrator password first.');return}adminUnlocked=false;render()}
function adminUnlockView(){
  const password=el('input',{type:'password',autocomplete:'current-password',placeholder:'Administrator password','aria-label':'Administrator password',required:true}),error=el('p',{class:'muted',role:'alert'});
  const f=el('form',{},el('section',{class:'panel admin-lock-card'},el('div',{class:'eyebrow'},'Staff workspace'),el('h1',{},'Administrator access'),el('p',{class:'lead'},'Enter your password to open client and job records.'),el('div',{class:'field'},el('label',{},'Password',password)),error,el('div',{class:'form-actions'},el('button',{type:'submit'},'Unlock workspace'))));
  f.onsubmit=async e=>{e.preventDefault();if(await unlockAdmin(password.value))toast('Workspace unlocked');else{error.textContent='Password not correct.';password.select()}};
  return f;
}
function adminAccessPanel(){
  const enabled=Boolean(state.settings.adminAuth?.hash);
  return panel('Administrator access',el('div',{},el('p',{class:'lead'},enabled?'Administrator password is enabled for this browser.':'Create a password to lock the staff workspace when it is reopened.'),el('p',{class:'muted'},'The password is stored as a salted hash. It locks the staff interface; local browser data and exported backups are not encrypted.'),el('div',{class:'form-actions'},btn(enabled?'Change administrator password':'Create administrator password',adminPasswordForm,'ghost'),enabled?btn('Lock staff workspace',lockAdmin,'subtle'):null)));
}
function workspaceConflictReview(){
  const conflicts=workspaceSync?.getConflicts()||[];
  if(!conflicts.length){toast('No sync conflicts to review.');return}
  const summary=value=>{
    if(value===undefined)return 'Deleted';
    if(typeof value!=='object')return String(value);
    return [value.model||value.name||value.title||value.number||'Record',value.customer,value.status,value.date].filter(Boolean).join(' · ');
  };
  const choices=conflicts.map(c=>({conflict:c,select:el('select',{required:true,'aria-label':c.label},
    el('option',{value:''},'Choose a version'),el('option',{value:'local'},'Keep this device'),el('option',{value:'cloud'},'Keep cloud version'))}));
  const error=el('p',{class:'muted',role:'alert'}),submit=el('button',{type:'submit'},'Apply choices and sync');
  const form=el('form',{},el('p',{class:'notice'},'These records changed on more than one device. Choose the version to keep for each record. Export a backup first if you need both versions.'),
    choices.map(({conflict:c,select})=>el('div',{class:'field'},el('strong',{},c.label),el('small',{},'This device · '+summary(c.local)),el('small',{},'Cloud · '+summary(c.cloud)),select)),
    error,el('div',{class:'form-actions'},btn('Cancel',closeModal,'ghost'),submit));
  form.onsubmit=async e=>{
    e.preventDefault();const answers={};
    for(const {conflict:c,select} of choices){if(!select.value){error.textContent='Choose a version for every record.';return}answers[c.key]={choice:select.value,fingerprint:c.fingerprint}}
    closeModal();await workspaceSync.sync(answers);
    const status=workspaceSync.getStatus();toast(status.state==='live'?'Workspace synced':status.label);
    if(status.state==='conflict')workspaceConflictReview();
  };
  openModal('Review workspace conflicts',form);
}
function workspaceSyncPanel(){
  const status=workspaceSync?.getStatus()||{state:'setup',label:'Cloud sync setup needed'};
  return panel('Shared workspace sync',el('div',{},
    el('p',{class:'lead','data-workspace-status':'',title:status.detail||''},status.label),
    el('p',{class:'muted'},'Approved devices sync jobs, invoices, collection records, promotions and business details while the desk is open. Appearance stays local.'),
    el('div',{class:'form-actions'},btn('Sign out',staffSignOut,'ghost')),
    el('div',{class:'form-actions'},btn('Sync now',()=>workspaceSync?.sync(),'subtle'),btn('Review conflicts',workspaceConflictReview,'ghost'))));
}
const staffPermissions=[['jobs','Jobs'],['client-section','Client section and private tracking'],['invoices','Invoices'],['promotions','Promotions'],['business','Business settings'],['inventory','Inventory'],['backup','Backup and restore']];
function permissionFields(initial=[]){
  const checks=staffPermissions.map(([key,label])=>({key,box:el('input',{type:'checkbox',checked:initial.includes(key)}),label}));
  return {node:el('div',{class:'permission-list'},checks.map(({box,label})=>el('label',{},box,' '+label))),values:()=>checks.filter(x=>x.box.checked).map(x=>x.key)};
}
async function staffSignOut(){
  if(workspaceSync.getAccess().state==='approved'){
    try{await workspaceSync.clearSyncedCache()}
    catch(error){if(!confirm(error.message+' Sign out anyway and keep the local copy on this browser?'))return}
  }
  try{await workspaceSync.signOut()}catch{}
  workspaceReady=false;if($('modal').open)closeModal();render();
}
function staffPasswordForm(){
  const password=el('input',{type:'password',autocomplete:'new-password',minLength:12,required:true});
  const confirmPassword=el('input',{type:'password',autocomplete:'new-password',minLength:12,required:true});
  const error=el('p',{class:'muted',role:'alert'}),form=el('form',{},
    el('div',{class:'field'},el('label',{},'New password',password)),el('div',{class:'field'},el('label',{},'Confirm password',confirmPassword)),
    el('p',{class:'muted'},'Use at least 12 characters.'),error,el('div',{class:'form-actions'},el('button',{type:'submit'},'Save password')));
  form.onsubmit=async e=>{e.preventDefault();if(password.value!==confirmPassword.value){error.textContent='Passwords do not match.';return}
    try{await workspaceSync.setPassword(password.value);closeModal();toast('Password updated')}catch(err){error.textContent=err.message}};
  openModal('Set your sign-in password',form);
}
function adminLoginForm(){
  const access=workspaceSync.getAccess();
  if(access.role!=='owner')return;
  const username=el('input',{required:true,minLength:3,maxLength:40,autocomplete:'username',value:access.username||''});
  const current=el('input',{type:'password',required:true,autocomplete:'current-password'});
  const password=el('input',{type:'password',minLength:12,maxLength:128,autocomplete:'new-password'});
  const confirmPassword=el('input',{type:'password',minLength:12,maxLength:128,autocomplete:'new-password'});
  const error=el('p',{class:'muted',role:'status'}),submit=el('button',{type:'submit'},'Save login');
  const form=el('form',{},el('div',{class:'field'},el('label',{},'Username',username)),
    el('div',{class:'field'},el('label',{},'Current password',current)),
    el('div',{class:'field'},el('label',{},'New password (optional)',password)),
    el('div',{class:'field'},el('label',{},'Confirm new password',confirmPassword)),
    el('p',{class:'muted'},'Use 12–128 characters for a new password. Leave both new password fields empty to change only your username.'),
    error,el('div',{class:'form-actions'},submit));
  form.onsubmit=async e=>{
    e.preventDefault();
    if(password.value!==confirmPassword.value){error.textContent='New passwords do not match.';return}
    const name=username.value.trim().toLowerCase();
    if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(name)){error.textContent='Use 3–40 letters, numbers, dots, underscores or hyphens.';return}
    submit.disabled=true;error.textContent='Saving…';
    try{
      await workspaceSync.updateAdminLogin({username:name,currentPassword:current.value,newPassword:password.value});
      current.value=password.value=confirmPassword.value='';closeModal();toast('Administrator login updated');
    }catch(err){error.textContent=err.message||'Could not update login.'}
    finally{submit.disabled=false}
  };
  openModal('Change administrator login',form);
}
function resetStaffPasswordForm(member){
  const password=el('input',{type:'password',autocomplete:'new-password',minLength:12,maxLength:128,required:true});
  const again=el('input',{type:'password',autocomplete:'new-password',minLength:12,maxLength:128,required:true});
  const error=el('p',{class:'muted',role:'status'}),form=el('form',{},
    el('p',{class:'notice'},'Reset '+member.username+'’s password and revoke their device approvals.'),
    el('div',{class:'field'},el('label',{},'New password',password)),el('div',{class:'field'},el('label',{},'Confirm password',again)),error,
    el('div',{class:'form-actions'},el('button',{type:'submit'},'Reset password')));
  form.onsubmit=async e=>{e.preventDefault();if(password.value!==again.value){error.textContent='Passwords do not match.';return}
    try{await workspaceSync.staffAction('reset-staff-password',{userId:member.user_id,password:password.value});password.value=again.value='';toast('Password reset and devices revoked');staffAccessManager()}
    catch(err){error.textContent=err.message}};
  openModal('Reset staff password',form);
}
async function staffAccessManager(){
  if(workspaceSync.getAccess().role!=='owner')return;
  const body=el('div',{class:'job-action-menu'},el('p',{class:'muted'},'Loading staff access…'));
  openModal('Staff and device access',body);
  try{
    const data=await workspaceSync.staffAction('list-access');
    const names=new Map(data.members.map(m=>[m.user_id,m.username]));
    const username=el('input',{required:true,pattern:'[A-Za-z0-9][A-Za-z0-9._-]{2,39}',autocomplete:'off',placeholder:'e.g. secretary'});
    const password=el('input',{type:'password',required:true,minLength:12,maxLength:128,autocomplete:'new-password'});
    const createError=el('p',{class:'muted',role:'status'}),create=el('form',{},
      el('h3',{},'Create staff login'),el('div',{class:'field'},el('label',{},'Username',username)),
      el('div',{class:'field'},el('label',{},'Initial password',password)),createError,
      el('div',{class:'form-actions'},el('button',{type:'submit'},'Create login')));
    create.onsubmit=async e=>{e.preventDefault();try{await workspaceSync.staffAction('create-staff',{username:username.value,password:password.value});password.value='';toast('Staff login created');staffAccessManager()}catch(err){createError.textContent=err.message}};
    const code=el('input',{required:true,inputMode:'numeric',pattern:'[0-9]{8}',maxLength:8,placeholder:'8-digit device code'});
    const grants=permissionFields(),approveError=el('p',{class:'muted',role:'status'});
    const approve=el('form',{},el('h3',{},'Approve a device'),el('div',{class:'field'},el('label',{},'Code shown on the device',code)),
      el('p',{class:'muted'},'Select the actions this device may perform.'),grants.node,approveError,
      el('div',{class:'form-actions'},el('button',{type:'submit'},'Confirm device')));
    approve.onsubmit=async e=>{e.preventDefault();try{await workspaceSync.staffAction('approve-device',{code:code.value,permissions:grants.values()});toast('Device approved');staffAccessManager()}catch(err){approveError.textContent=err.message}};
    const devices=data.devices.map(d=>{
      const row=el('section',{class:'panel'},el('strong',{},d.name+' · '+(names.get(d.user_id)||'Staff')),
        el('p',{class:'muted'},d.status+(d.status==='pending'?' · Code '+d.approval_code:'')+' · Last seen '+new Date(d.last_seen_at).toLocaleString()));
      if(d.status==='pending')row.append(btn('Review code',()=>{code.value=d.approval_code;code.focus()},'ghost'));
      if(d.status==='approved'&&d.id!==workspaceSync.getAccess().deviceId){
        const checks=permissionFields(d.permissions||[]),err=el('p',{class:'muted',role:'status'});
        row.append(checks.node,el('div',{class:'form-actions'},
          btn('Save permissions',async()=>{try{await workspaceSync.staffAction('update-device',{deviceId:d.id,permissions:checks.values()});toast('Permissions saved')}catch(e){err.textContent=e.message}},'subtle'),
          btn('Revoke device',async()=>{if(!confirm('Revoke this device’s access?'))return;try{await workspaceSync.staffAction('revoke-device',{deviceId:d.id});staffAccessManager()}catch(e){err.textContent=e.message}},'danger')),err);
      }
      return row;
    });
    const accounts=data.members.filter(m=>m.role==='staff').map(m=>el('div',{class:'form-actions'},
      el('strong',{},m.username),btn('Reset password',()=>resetStaffPasswordForm(m),'ghost')));
    body.replaceChildren(create,approve,el('h3',{},'Staff accounts'),...accounts,el('h3',{},'Registered devices'),...devices);
  }catch(error){body.replaceChildren(el('p',{class:'notice'},error.message))}
}
function staffSettingsPanel(){
  const owner=workspaceSync?.getAccess().role==='owner';
  return panel('Staff access',el('div',{},el('p',{class:'lead'},owner?'Main administrator':'Approved staff device'),
    el('p',{class:'muted'},owner?'Create staff logins, approve device codes and assign permissions.':'Your available actions are controlled by the main administrator.'),
    el('div',{class:'form-actions'},owner?btn('Manage staff and devices',staffAccessManager,'subtle'):null,
      owner?btn('Change my username and password',adminLoginForm,'ghost'):btn('Set my sign-in password',staffPasswordForm,'ghost'))));
}
function clientPortalSettingsPanel(){
  const key=el('input',{type:'password',autocomplete:'new-password',value:portalAdminKey,placeholder:'Paste the same staff key saved in Supabase'}),error=el('p',{class:'muted',role:'alert'});
  const form=el('form',{},el('div',{class:'field'},el('label',{},'Staff cloud sync key',key)),el('p',{class:'muted'},'This staff-only key must match PORTAL_ADMIN_KEY in Supabase Edge Function secrets. The publishable project key is already configured and is public by design. Keep the staff key private; it stays in this browser and is not included in workspace backups.'),error,el('div',{class:'form-actions'},el('button',{type:'submit'},portalAdminKey?'Update staff sync key':'Save staff sync key')));
  form.onsubmit=async e=>{
    e.preventDefault();const value=key.value.trim(),submit=form.querySelector('[type=submit]');
    if(value.length<32){error.textContent='Paste the existing staff cloud sync key.';return}
    submit.disabled=true;error.textContent='Checking the staff key with the cloud…';
    try{
      // An incomplete sync request authenticates the key and is rejected before any data is written.
      let validated=false;
      try{await portalRequest({action:'sync',token:newPortalToken(),adminKey:value,enabled:null,payload:{}})}
      catch(problem){if(problem.status===400&&problem.message==='Invalid portal data.')validated=true;else if(problem.status===401)throw Error('This staff key does not match the cloud. Use the existing key from the setup PC.');else throw problem}
      if(!validated)throw Error('The cloud could not confirm this key.');
      localStorage.setItem(portalSecretKey,value);portalAdminKey=value;error.textContent='Key verified. Enabled client views will sync shortly.';workspaceSync?.schedule();queuePortalSync();render();toast('Staff cloud key verified and saved');
    }catch(problem){error.textContent=problem.message||'Could not verify or save the key.'}finally{submit.disabled=false}
  };
  return panel('Client progress links',el('div',{},el('p',{class:'lead'},'Private live links let clients view one device’s status, timer, messages and outcome from their own phone.'),el('p',{class:'muted'},'Paste the existing staff cloud sync key from your setup PC. Use the local Copy Device Desk Staff Key shortcut on that PC if needed. The desk checks the key before saving. The app allows up to 10 active client views; turning one off frees a place.'),form));
}
function settingsView(){
  const settingsForm=el('form',{},el('div',{class:'fields'},field('Business name','business',state.settings.business,'text',{required:true}),
    field('Business WhatsApp for client ratings','businessWhatsApp',state.settings.businessWhatsApp||'','tel',{placeholder:'International format, e.g. +237 6xx xxx xxx'}),
    field('Currency','currency',state.settings.currency,'select',{options:['XAF','XOF','USD','EUR','GBP','NGN']}),
    field('Appearance','theme',state.settings.theme||'dark','select',{options:[{value:'dark',label:'Classic dark'},{value:'light',label:'Light'}]})),
    el('p',{class:'muted'},'Completed receipts include a client rating link when this WhatsApp number is set. Ratings return by WhatsApp; staff can then record the percentage on the receipt.'),el('div',{class:'form-actions'},el('button',{type:'submit'},'Save settings')));
  settingsForm.onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(settingsForm));if(d.businessWhatsApp&&!whatsappDigits(d.businessWhatsApp)){toast('Enter a valid business WhatsApp number with country code');return}state.settings={...state.settings,business:d.business,businessWhatsApp:d.businessWhatsApp||'',currency:d.currency,theme:d.theme};applyTheme();if(save())toast('Settings saved');render()};
  const pickupSettings=el('div',{},el('p',{class:'lead'},'Set an expected pickup time on a completed service receipt. Device Desk reminds you one hour before, then flags it as uncollected and prepares a WhatsApp follow-up.'),el('p',{class:'muted'},'Browser notifications work while Device Desk is open. If a reminder is missed or notifications are off, the desk shows it when opened again. WhatsApp follow-ups open with a message ready; they are not sent automatically.'),el('p',{class:'muted'},'Uncollected completed phones: '+pickupReminderEntries().length),btn(state.settings.pickupNotifications&&'Notification'in window&&Notification.permission==='granted'?'Browser notifications enabled':'Enable browser notifications',enablePickupNotifications,state.settings.pickupNotifications?'subtle':'ghost'));
  const appearance=el('select',{},el('option',{value:'dark'},'Classic dark'),el('option',{value:'light'},'Light'));appearance.value=state.settings.theme||'dark';
  const appearanceForm=el('form',{},el('label',{},'Appearance',appearance),el('div',{class:'form-actions'},el('button',{type:'submit'},'Save appearance')));
  appearanceForm.onsubmit=e=>{e.preventDefault();state.settings.theme=appearance.value;applyTheme();if(save())toast('Appearance saved')};
  return el('div',{class:'settings-grid'},heading('Settings','Manage your workspace and access.'),
    workspaceSyncPanel(),staffSettingsPanel(),workspaceSync?.can('business')?panel('Business details',settingsForm):panel('Appearance',appearanceForm),
    window.BrandThemes?panel('Brand themes',window.BrandThemes.panel()):null,
    panel('Pickup reminders',pickupSettings),workspaceSync?.can('backup')?panel('Backup and restore',el('div',{},el('p',{class:'lead'},'Backups contain customer and business records. Keep them in a private location. Restoring replaces this browser’s workspace.'),
      el('div',{class:'form-actions'},btn('Export backup',downloadBackup,'ghost'),btn('Restore backup',()=>$('restoreInput').click())))):null);
}
$('restoreInput').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    const imported=JSON.parse(await file.text());if(!validState(imported))throw Error('Invalid backup');
    if(!confirm('Replace this browser’s current workspace with the selected backup?'))return;
    if(!workspaceSync?.can('backup'))throw Error('Permission required');
    state={...imported,settings:{...imported.settings,theme:imported.settings.theme||'dark'},promos:imported.promos||[]};applyTheme();const saved=save();render();if(saved)toast('Backup restored');
  }catch{toast('Could not restore this file. Select a Device Desk JSON backup.')}
};
let staffLoginMode='login',staffEmailSent='';
function staffAccessView(){
  const access=workspaceSync?.getAccess()||{state:'checking'};
  const card=el('section',{class:'panel staff-access-card'},
    el('div',{class:'staff-access-brand'},el('img',{src:'brand-mark.svg',alt:''}),el('strong',{},'softwaresoft Device Desk')));
  const message=el('p',{class:'staff-access-message',role:'status'});
  const deviceName=()=>((navigator.platform||'Staff device')+' · '+(navigator.userAgent.includes('Edg/')?'Edge':navigator.userAgent.includes('Chrome/')?'Chrome':navigator.userAgent.includes('Safari/')?'Safari':'Browser')).slice(0,80);
  const run=async(button,action)=>{
    button.disabled=true;message.textContent='Working…';
    try{await action();if(message.textContent==='Working…')message.textContent=''}
    catch(error){message.textContent=/invalid login credentials/i.test(error.message)?'Check your username and password.':error.message||'Please try again.'}
    finally{button.disabled=false}
  };
  const changeMode=mode=>{staffLoginMode=mode;render()};
  if(access.state==='checking'){card.append(el('h1',{},'Checking access…'));return card}
  if(access.state==='signed-out'){
    if(staffLoginMode==='setup'){
      const key=el('input',{type:'password',required:!portalAdminKey,autocomplete:'off',placeholder:portalAdminKey?'Saved key will be used':'Device Desk setup key'});
      const password=el('input',{type:'password',required:true,minLength:12,maxLength:128,autocomplete:'new-password'});
      const form=el('form',{},el('div',{class:'field'},el('label',{},portalAdminKey?'Setup key (saved if blank)':'Existing setup key',key)),
        el('div',{class:'field'},el('label',{},'Choose a password',password)),
        el('button',{type:'submit'},'Set up administrator'));
      form.onsubmit=e=>{e.preventDefault();run(form.querySelector('button'),async()=>{
        await workspaceSync.setupAdministrator(key.value.trim()||portalAdminKey,password.value,deviceName());
        password.value='';staffLoginMode='login';workspaceSync.schedule();
      })};
      card.append(el('h1',{},'Create administrator account'),
        el('p',{class:'muted'},'Choose a password of at least 12 characters. Use your existing Device Desk staff cloud key to authorize setup.'),
        el('p',{class:'muted'},'Your sign-in username will be main-admin.'),
        form,message,btn('Back to sign in',()=>changeMode('login'),'ghost'));return card;
    }
    if(staffLoginMode==='sent'){
      card.append(el('h1',{},'Check your email'),
        el('p',{class:'muted'},'Open the sign-in email sent to '+staffEmailSent+' and tap its link. Open it in this browser.'),
        btn('Use another email',()=>changeMode('email'),'subtle'),btn('Back to sign in',()=>changeMode('login'),'ghost'));
      return card;
    }
    if(staffLoginMode==='email'){
      const email=el('input',{type:'email',required:true,autocomplete:'email',placeholder:'you@example.com',value:staffEmailSent});
      const form=el('form',{},el('div',{class:'field'},el('label',{},'Your administrator email',email)),el('button',{type:'submit'},'Send sign-in link'));
      form.onsubmit=e=>{e.preventDefault();run(form.querySelector('button'),async()=>{
        const address=email.value.trim();await workspaceSync.signIn(address);staffEmailSent=address;changeMode('sent');
      })};
      card.append(el('h1',{},'Administrator sign-in'),el('p',{class:'muted'},'We will email you a one-time sign-in link.'),form,message,btn('Back to sign in',()=>changeMode('login'),'ghost'));
      return card;
    }
    const user=el('input',{required:true,autocomplete:'username',placeholder:'Username or email'});
    const password=el('input',{type:'password',required:true,autocomplete:'current-password',placeholder:'Password'});
    const form=el('form',{},el('div',{class:'field'},el('label',{},'Username or email',user)),
      el('div',{class:'field'},el('label',{},'Password',password)),el('button',{type:'submit'},'Sign in'));
    form.onsubmit=e=>{e.preventDefault();run(form.querySelector('button'),async()=>{await workspaceSync.signInPassword(user.value,password.value);password.value='';staffLoginMode='login';workspaceSync.schedule()})};
    card.append(el('h1',{},'Sign in'),form,message,
      btn('First-time administrator setup',()=>changeMode('setup'),'subtle'),
      btn('Administrator email sign-in',()=>changeMode('email'),'ghost'));return card;
  }
  if(access.state==='access-error'){
    card.append(el('h1',{},'Could not verify access'),el('p',{class:'muted'},'Check your internet connection and try again.'),
      btn('Try again',()=>workspaceSync.checkAccess().then(()=>workspaceSync.schedule()),'subtle'),btn('Sign out',staffSignOut,'ghost'));return card;
  }
  if(access.state==='unregistered'&&!access.ownerExists){
    const key=el('input',{type:'password',required:!portalAdminKey,autocomplete:'off',placeholder:'Existing staff cloud key'});
    const form=el('form',{},...(!portalAdminKey?[el('div',{class:'field'},el('label',{},'Setup key',key)),el('p',{class:'muted'},'Copy the existing staff cloud key from your setup PC.')]:[]),
      el('button',{type:'submit'},'Finish administrator setup'));
    form.onsubmit=e=>{e.preventDefault();run(form.querySelector('button'),()=>workspaceSync.claimOwner(key.value.trim()||portalAdminKey,deviceName()))};
    card.append(el('h1',{},'Finish administrator setup'),form,message,btn('Sign out',staffSignOut,'ghost'));return card;
  }
  if(access.state==='unregistered'){
    card.append(el('h1',{},'Staff login not registered'),el('p',{class:'muted'},'Ask the main administrator for a staff username and password.'),btn('Sign out',staffSignOut,'ghost'));return card;
  }
  if(access.state==='pending'&&access.expiresAt&&Date.parse(access.expiresAt)>Date.now()){
    card.append(el('h1',{},'Approve this device'),el('p',{class:'muted'},'Give this code to the main administrator. Approval is checked automatically.'),
      el('strong',{class:'device-approval-code'},access.code),btn('Check approval',()=>workspaceSync.checkAccess().then(()=>workspaceSync.schedule()),'subtle'),
      btn('Sign out',staffSignOut,'ghost'));return card;
  }
  const request=el('form',{},el('button',{type:'submit'},'Request approval code'));
  request.onsubmit=e=>{e.preventDefault();run(request.querySelector('button'),()=>workspaceSync.requestDevice(deviceName()))};
  card.append(el('h1',{},access.state==='revoked'?'Device access revoked':'Approve this device'),
    el('p',{class:'muted'},'Request a code for the main administrator to approve.'),request,message);
  if(access.role==='owner'){
    const key=el('input',{type:'password',autocomplete:'off',placeholder:'Staff cloud key'});
    const recovery=el('form',{},...(!portalAdminKey?[el('div',{class:'field'},el('label',{},'Setup key',key))]:[]),el('button',{type:'submit'},'Recover access'));
    recovery.onsubmit=e=>{e.preventDefault();run(recovery.querySelector('button'),()=>workspaceSync.recoverOwner(key.value.trim()||portalAdminKey,deviceName()))};
    card.append(el('details',{},el('summary',{},'Administrator recovery'),recovery));
  }
  card.append(btn('Sign out',staffSignOut,'ghost'));return card;
}
function render(){
  updateDeskBack();
  if(!workspaceSync){
    document.body.classList.add('admin-locked');$('nav').replaceChildren();
    $('main').replaceChildren(el('section',{class:'panel staff-access-card'},el('h1',{},'Staff access unavailable'),
      el('p',{},'Reload Device Desk to try again.'),btn('Reload',()=>location.reload(),'subtle')));return;
  }
  if(workspaceSync&&workspaceSync.getAccess().state!=='approved'){
    document.body.classList.add('admin-locked');$('nav').replaceChildren();$('crumb').textContent='Workspace / Staff access';
    $('main').replaceChildren(staffAccessView());return;
  }
  if(current==='Client section'&&!canClientSection())current='Dashboard';
  timerPainters=[];applyTheme();if(!adminUnlocked){document.body.classList.add('admin-locked');$('nav').replaceChildren();$('crumb').textContent='Workspace / Locked';$('main').replaceChildren(adminUnlockView());return}document.body.classList.remove('admin-locked');nav();const views={'Dashboard':dashboard,'Client section':clientSectionView,'Phone catalog':catalogView,'Services':servicesView,'Repair jobs':jobsView,'Service calendar':serviceCalendarView,'Collection log':collectionLogView,'Promotion services':promosView,'Invoices':invoicesView,'Update resources':resourcesView,'Settings':settingsView};
  const view=views[current]();$('main').replaceChildren(view);
  if(!storageOK)$('main').prepend(el('div',{class:'notice'},'Browser storage could not be read or saved. Export a backup before closing.'));
}
window.addEventListener?.('storage',event=>{if(event.key!==storageKey)return;try{const parsed=event.newValue?JSON.parse(event.newValue):fresh();if(!validState(parsed))return;state={...parsed,settings:{...parsed.settings,theme:parsed.settings.theme||'dark'},promos:parsed.promos||[]};applyTheme();render();checkPickupReminders()}catch{}});
function quickFind(){navigate('Phone catalog');$('main').firstElementChild?.focusSearch?.()}
$('quickFind').onclick=quickFind;
const deskCompactMenu=window.matchMedia('(max-width: 900px)');
const deskMenuPreference='softwaresoft.deviceDesk.menuExpanded.v1';
function setDeskMenu(expanded,remember=false){
  document.body.classList.toggle('desk-menu-expanded',expanded);
  $('menuToggle').setAttribute('aria-expanded',String(expanded));
  $('menuToggle').setAttribute('aria-label',expanded?'Close desk menu':'Open desk menu');
  if(remember&&!deskCompactMenu.matches){try{localStorage.setItem(deskMenuPreference,String(expanded))}catch{}}
}
function restoreDeskMenu(){
  let expanded=!deskCompactMenu.matches;
  if(expanded){try{const saved=localStorage.getItem(deskMenuPreference);if(saved!==null)expanded=saved==='true'}catch{}}
  setDeskMenu(expanded);
}
restoreDeskMenu();
try{history.replaceState({deviceDesk:true,depth:0,name:'Dashboard',filter:'All'},'');deskHistoryAvailable=true}catch{}
window.addEventListener('popstate',event=>{
  const entry=event.state;if(!entry?.deviceDesk)return;
  current=entry.name;jobRegisterFilter=entry.filter||'All';deskHistoryDepth=entry.depth||0;
  deskTrail.length=0;if(deskCompactMenu.matches)setDeskMenu(false);render();window.scrollTo(0,0);
});
$('deskBack').onclick=goDeskBack;
deskCompactMenu.addEventListener('change',restoreDeskMenu);
$('menuToggle').onclick=()=>setDeskMenu(!document.body.classList.contains('desk-menu-expanded'),true);
document.addEventListener('keydown',e=>{if(e.key==='/'&&!$('modal').open&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){e.preventDefault();quickFind()}});
if(window.DeviceDeskWorkspace){
  workspaceSync=window.DeviceDeskWorkspace.create({
    config:portalConfig, allowed:()=>adminUnlocked,
    defaults:fresh().settings, getState:()=>state,
    onAccess:access=>{
      workspaceReady=false;
      if(access.state!=='approved')window.DeskVoice?.close();
      if(access.state!=='approved'&&$('modal').open)closeModal();
      render();
    },
    clearCache:()=>{
      const cleared={...state,jobs:[],parts:[],invoices:[],promos:[]};
      localStorage.setItem(storageKey,JSON.stringify(cleared));state=cleared;
    },
    editing:()=>Boolean(document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')),
    apply:incoming=>{
      const counts=new Map(state.jobs.map(j=>[j.id,j.clientViewViews]));
      const next={...state,...incoming,settings:{...state.settings,...incoming.settings}};
      next.jobs=next.jobs.map(j=>({...j,clientViewViews:Number(counts.get(j.id))||0}));
      if(!validState(next))throw Error('The cloud workspace failed local validation. Your local data was kept.');
      try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{throw Error('Browser storage is full. Export a backup and free space before syncing.')}
      state=next;applyTheme();render();queuePortalSync();
    },
    onStatus:status=>{
      const wasReady=workspaceReady;
      if(status.state==='live')workspaceReady=true;
      else if(['setup','error','conflict'].includes(status.state))workspaceReady=false;
      for(const node of document.querySelectorAll('[data-workspace-status]')){
        node.textContent=status.label;node.dataset.state=status.state;node.title=status.detail||status.label;
      }
      if(!wasReady&&workspaceReady)queuePortalSync();
    }
  });
}
$('workspaceStatus').onclick=()=>navigate('Settings');
render();
workspaceSync?.start();
workspaceSync?.getSetupStatus().then(available=>{
  if(available===true&&workspaceSync.getAccess().state==='signed-out'&&staffLoginMode==='login'&&
    !document.activeElement?.matches('input,textarea,select')){
    staffLoginMode='setup';render();
  }
});
queuePortalSync();
refreshFirmwareFeed();
setInterval(refreshFirmwareFeed,15*60*1000);
checkPickupReminders();setInterval(checkPickupReminders,30*1000);
refreshPortalCounts();setInterval(refreshPortalCounts,60*1000);
window.addEventListener('online',()=>{queuePortalSync();refreshPortalCounts()});
setInterval(()=>{
  timerPainters=timerPainters.filter(paint=>{if(!paint.isAttached())return false;paint();return true});
  for(const node of document.querySelectorAll('[data-approval-actions]')){
    const job=state.jobs.find(j=>j.id===node.dataset.approvalActions);node.hidden=!job||serviceTiming(job).tone!=='approval';
  }
  const count=document.querySelector('[data-overdue-count]');
  if(count)count.querySelector('strong').textContent=state.jobs.filter(j=>serviceTiming(j).tone==='approval').length;
},1000);

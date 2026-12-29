const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');

class FakeNode{
  constructor(tag='div',text=''){
    this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.listeners={};this.style={};this.dataset={};this.className='';this.value='';this.name='';this.type='';this.open=false;this.hidden=false;this._text=text;this.classList={remove(){},add(){},toggle(){}};
    if(this.tagName==='INPUT')Object.defineProperty(this,'list',{get:()=>this.attrs.list||'',configurable:true});
  }
  append(...nodes){for(const node of nodes){if(node!==null&&node!==undefined)this.children.push(node)}}
  appendChild(node){this.append(node);return node}
  replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes)}
  addEventListener(name,fn){this.listeners[name]=fn}
  setAttribute(name,value){this.attrs[name]=String(value);if(name!=='list')this[name]=String(value)}
  get textContent(){return this._text+this.children.map(x=>x.textContent||'').join('')}
  set textContent(value){this.children=[];this._text=String(value)}
  set innerHTML(value){this._text=String(value).replace(/<[^>]*>/g,'')}
  get firstElementChild(){return this.children.find(x=>x instanceof FakeNode)||null}
  getContext(){return {clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){},roundRect(){},fill(){},measureText(){return {width:20}},drawImage(){},save(){},restore(){},clip(){}}}
  querySelector(selector){const wanted=String(selector).toUpperCase();const walk=node=>{if(node.tagName===wanted)return node;for(const child of node.children||[]){const found=walk(child);if(found)return found}return null};return walk(this)}
  click(){this.listeners.click?.({target:this,preventDefault(){}});this.onclick?.({target:this,preventDefault(){}})}
  showModal(){this.open=true}
  close(){this.open=false}
  remove(){}
}
class FakeFormData{
  constructor(form){const rows=[];const walk=node=>{if(node.name)rows.push([node.name,node.value]);for(const child of node.children||[])walk(child)};walk(form);this.rows=rows}
  [Symbol.iterator](){return this.rows[Symbol.iterator]()}
}
const ids=new Map();
for(const id of ['nav','crumb','main','modal','modalTitle','modalBody','closeModal','toast','restoreInput','quickFind','menuToggle']){
  const node=new FakeNode(id==='modal'?'dialog':'div');node.id=id;ids.set(id,node);
}
const document={
  body:new FakeNode('body'),documentElement:new FakeNode('html'),
  createElement:tag=>new FakeNode(tag),createElementNS:(_ns,tag)=>new FakeNode(tag),
  createTextNode:text=>new FakeNode('#text',String(text)),
  getElementById:id=>ids.get(id),querySelector:()=>new FakeNode('meta'),
  addEventListener(){}
};
const storage=new Map();
let confirmMessage='';
const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))};
const commonsQueries=[];
let commonsNoResults=false;
const context={document,window:{DEVICE_CATALOG:[],location:{href:'https://example.test/softwaresoft-device-desk/index.html'}},location:{href:'https://example.test/softwaresoft-device-desk/index.html'},Node:FakeNode,FormData:FakeFormData,localStorage,
  fetch:async url=>{if(String(url).includes('commons.wikimedia.org'))commonsQueries.push(String(url));return {ok:true,json:async()=>String(url).includes('commons.wikimedia.org')?(commonsNoResults?{}:{query:{pages:{1:{title:'File:Samsung Galaxy S24 test phone.jpg',imageinfo:[{thumburl:'https://images.example/test.jpg',extmetadata:{Artist:{value:'Test photographer'},LicenseShortName:{value:'CC BY'}}}]},2:{title:'File:Unrelated landscape.jpg',imageinfo:[{thumburl:'https://images.example/unrelated.jpg',extmetadata:{}}]}}}}):{releases:[{platform:'iOS',version:'test',build:'1'}],checkedAt:new Date().toISOString()}}},
  setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},console,URL,URLSearchParams,Blob,Intl,Date,Math,JSON,Number,String,Array,Object,Set,Map,
  confirm:message=>{confirmMessage=String(message);return true},navigator:{},crypto:webcrypto,TextEncoder,
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('app.js','utf8'),context,{filename:'app.js'});

const all=node=>[node,...(node.children||[]).flatMap(all)];
const button=(root,label)=>all(root).find(n=>n.tagName==='BUTTON'&&n.textContent.trim()===label);
const nav=button(ids.get('nav'),'Service promos');assert.ok(nav,'Service promos navigation is present');nav.click();
const create=button(ids.get('main'),'+ New service promo');assert.ok(create,'New service promo button is present');create.click();
assert.match(ids.get('main').textContent,/New service promo/,'create click opens the full editor page');
assert.ok(all(ids.get('main')).some(n=>n.tagName==='SELECT'&&n.children.length===10),'ten curated promotion designs are available');
for(const brand of ['Apple','Samsung','Motorola / Moto','LG','Tecno','Infinix','Huawei','Xiaomi / Redmi','Nokia'])assert.ok(button(ids.get('main'),brand),'brand image shortcut is available: '+brand);
const generate=button(ids.get('main'),'✦ Generate design');assert.ok(generate,'generate design button is present');generate.click();
const preview=all(ids.get('main')).find(n=>n.className==='promo-art');assert.ok(preview,'promo preview is rendered');assert.ok(['signature','spotlight','editorial'].includes(preview.attrs['data-layout']),'generated design picks a supported layout');assert.ok(['emerald','ocean','sunset','violet','ivory'].includes(preview.attrs['data-palette']),'generated design picks a supported color theme');
const title=all(ids.get('main')).find(n=>n.tagName==='INPUT'&&n.placeholder==='e.g. FRP service now available');
const device=all(ids.get('main')).find(n=>n.tagName==='INPUT'&&n.placeholder==='Search any brand or model');
assert.ok(title&&device,'promo headline and all-brand model inputs render');title.value='Service now available';device.value='Google Pixel 7';
const save=button(ids.get('main'),'Save promo');assert.ok(save,'Save promo button renders');save.click();
const saved=JSON.parse(storage.get('softwaresoft.deviceDesk.v1'));
assert.equal(saved.promos.length,1,'saving adds the promo to browser storage');
assert.equal(saved.promos[0].device,'Google Pixel 7','selected device is saved');
assert.ok(saved.promos[0].layout&&saved.promos[0].palette,'promo design settings are saved');
assert.match(ids.get('main').textContent,/Service now available/,'saved promo returns to the promo list');
button(ids.get('main'),'Edit').click();
assert.match(ids.get('main').textContent,/Build a branded image/,'edit action reopens the full editor');
button(ids.get('main'),'Cancel').click();
assert.match(ids.get('main').textContent,/Service now available/,'cancel returns to saved promo list');

(async()=>{
const imageResult=context.promoImageSearch('Samsung Galaxy S24',(...args)=>{context.lastImageChoice=args});
await new Promise(resolve=>setImmediate(resolve));
await new Promise(resolve=>setImmediate(resolve));
await new Promise(resolve=>setImmediate(resolve));
assert.equal(commonsQueries.length,2,'model searches are supplemented with brand-wide photos');
const choose=button(imageResult,'Use image');assert.ok(choose,'device image search returns selectable results');choose.click();
assert.doesNotMatch(imageResult.textContent,/Unrelated landscape/,'irrelevant Commons results are filtered from model search');
assert.equal(context.lastImageChoice[0],'https://images.example/test.jpg','image result passes an image URL');
assert.match(context.lastImageChoice[2],/Test photographer/,'image credit is included with search result');
commonsNoResults=true;const fallback=context.promoImageSearch('Tecno Camon 30',(...args)=>{context.lastFallbackChoice=args});
await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));
const useFallback=button(fallback,'Use phone illustration');assert.ok(useFallback,'a selectable branded illustration appears when Commons has no photos');useFallback.click();
assert.match(context.lastFallbackChoice[0],/^data:image\/svg\+xml/,'the fallback is a real local image, not a blank result');
const allBrands=all(ids.get('nav'));

button(ids.get('nav'),'Settings').click();
const theme=all(ids.get('main')).find(n=>n.tagName==='SELECT'&&n.name==='theme');
assert.ok(theme,'appearance selector is present in Settings');theme.value='light';
const settings=all(ids.get('main')).find(n=>n.tagName==='FORM');settings.onsubmit({preventDefault(){}});
assert.equal(document.documentElement.dataset.theme,'light','saving Settings applies light appearance');
assert.equal(JSON.parse(storage.get('softwaresoft.deviceDesk.v1')).settings.theme,'light','light appearance persists in browser storage');
const shop=all(ids.get('main')).find(n=>n.tagName==='INPUT'&&n.name==='businessWhatsApp');assert.ok(shop,'business WhatsApp rating destination is configurable');shop.value='+237 674 286 312';const settingsForm=all(ids.get('main')).find(n=>n.tagName==='FORM');settingsForm.onsubmit({preventDefault(){}});
const ratingLink=context.serviceRatingLink({number:'REC-TEST-O1',model:'Pixel 8',service:'FRP'});assert.match(ratingLink,/feedback\.html#.*shop=237674286312/,'completed receipt creates a WhatsApp rating link for the configured business');
const feedbackSource=fs.readFileSync('feedback.html','utf8');assert.match(feedbackSource,/\[20,40,60,80,100\]/,'client rating page offers 20 to 100 percent');assert.match(feedbackSource,/wa\.me\//,'client rating returns to the shop WhatsApp');
const dark=all(ids.get('main')).find(n=>n.tagName==='SELECT'&&n.name==='theme');dark.value='dark';
all(ids.get('main')).find(n=>n.tagName==='FORM').onsubmit({preventDefault(){}});
assert.equal(document.documentElement.dataset.theme,'dark','classic dark appearance can be restored');
button(ids.get('nav'),'Collection log').click();
assert.match(ids.get('main').textContent,/Completed and collected/,'collection log separates completed device handovers');
assert.match(ids.get('main').textContent,/Declined and returned/,'collection log separates declined service returns');
assert.match(fs.readFileSync('app.js','utf8'),/Record client collection|Record device return/,'outcome receipt exposes client collection and device return actions');
button(ids.get('nav'),'Settings').click();
assert.match(ids.get('main').textContent,/Pickup reminders/,'Settings includes pickup reminder controls');
assert.ok(button(ids.get('main'),'Enable browser notifications'),'staff can enable browser pickup alerts');
button(ids.get('nav'),'Services').click();
for(const name of ['FRP service','MDM service','iCloud bypass service','iCloud creation service','File transfer service','Network unlock service','IMEI check service'])assert.ok(ids.get('main').textContent.includes(name),'service workspace includes '+name);
button(ids.get('main'),'Start this service').click();
const serviceType=all(ids.get('modalBody')).find(n=>n.tagName==='SELECT'&&n.name==='serviceType');
assert.ok(serviceType,'upgraded job form includes a service type');assert.equal(serviceType.value,'FRP service','starting a service preselects its category in the job form');
ids.get('closeModal').click();
vm.runInContext("globalThis.__testJob={id:'test-job-1',customer:'Test Client',contact:'+237 674 286 312',model:'Pixel 8',serviceType:'FRP service',issue:'Client-authorized account recovery',status:'Received',date:'2026-12-28',labor:5000,deposit:1000,notes:'',signature:[[[0.1,0.1],[0.2,0.2]]],authorization:'Client authorization recorded',signedAt:'2026-12-28',receiptCurrency:'XAF'};state.jobs.push(globalThis.__testJob)",context);
const testJob=context.__testJob;
let openedChatUrl='';context.window.open=url=>{openedChatUrl=String(url);return null};
assert.match(context.clientViewUrl(testJob),/client\.html\?job=test-job-1/,'client preview link is scoped to one job id');
context.clientUpdateForm(testJob);const clientUpdateForm=all(ids.get('modalBody')).find(n=>n.tagName==='FORM');all(clientUpdateForm).find(n=>n.tagName==='TEXTAREA').value='Service started and is being checked.';clientUpdateForm.onsubmit({preventDefault(){}});
assert.equal(testJob.clientUpdates[0].message,'Service started and is being checked.','staff update is attached only to the selected job');assert.match(openedChatUrl,/wa\.me\/237674286312\?text=/,'client update opens the selected client WhatsApp chat');
testJob.clientViewEnabled=true;context.toggleClientView(testJob);assert.equal(testJob.clientViewEnabled,false,'staff can disable the selected client view');context.toggleClientView(testJob);assert.equal(testJob.clientViewEnabled,true,'staff can re-enable the selected client view');
vm.runInContext("state.jobs=Array.from({length:10},(_,i)=>({id:'quota-'+i,clientViewEnabled:true}));globalThis.quotaJob={id:'quota-extra',clientViewEnabled:false};state.jobs.push(quotaJob);globalThis.quotaBefore=enabledClientViewCount();toggleClientView(quotaJob);globalThis.quotaAfter=enabledClientViewCount();state.jobs=[globalThis.__testJob]",context);assert.equal(context.quotaBefore,10,'ten active client views fill the limit');assert.equal(context.quotaJob.clientViewEnabled,false,'an eleventh client view cannot be enabled');assert.equal(context.quotaAfter,10,'client view quota remains at ten');
context.receiptDetail(testJob);
assert.match(ids.get('modalBody').textContent,/FRP service — Client-authorized account recovery/,'client intake receipt shows the chosen service and details');
const intakeText=context.receiptWhatsAppText(testJob);assert.match(intakeText,/FRP service/);assert.match(intakeText,/Agreed amount:.*5,000/,'intake WhatsApp text includes the service price');
context.receiptImageBlob=async()=>new Blob(['test receipt image'],{type:'image/png'});context.File=class extends Blob{constructor(parts,name,opts){super(parts,opts);this.name=name}};
await context.sendReceiptImage(testJob,'237674286312');
assert.match(openedChatUrl,/wa\.me\/237674286312\?text=/,'intake share opens the client WhatsApp chat');
assert.match(decodeURIComponent(openedChatUrl),/FRP service.*Agreed amount/s,'intake share prepares full non-empty receipt details');
let mobileShare=null;context.navigator.canShare=()=>true;context.navigator.share=async payload=>{mobileShare=payload};
await context.sendReceiptImage(testJob,'237674286312');
assert.ok(mobileShare?.files?.[0]?.type==='image/png','phone intake share attaches the branded receipt image');assert.match(mobileShare.text,/Service receipt.*FRP service.*Agreed amount/s,'phone intake share includes full receipt text with its image');
context.resizePhoto=async()=> 'data:image/jpeg;base64,/9j/2Q==';
context.issueOutcome(testJob);
const outcomeForm=all(ids.get('modalBody')).find(n=>n.tagName==='FORM');
const completionPhoto=all(outcomeForm).find(n=>n.type==='file');
await completionPhoto.onchange({target:{files:[{type:'image/jpeg',size:128}],value:''}});
const pickupField=all(outcomeForm).find(n=>n.tagName==='INPUT'&&n.type==='datetime-local');pickupField.value=new Date(Date.now()+2*60*60*1000).toISOString().slice(0,16);
outcomeForm.onsubmit({preventDefault(){}});
const completedOutcome=testJob.outcomes.at(-1);
assert.equal(completedOutcome.status,'Completed','completed client outcome is saved');assert.equal(completedOutcome.service,'FRP service — Client-authorized account recovery');assert.ok(completedOutcome.expectedPickupAt,'completed receipt stores the expected pickup time');
assert.match(context.outcomeText(testJob,completedOutcome),/Rate your completed service/,'completed WhatsApp receipt includes client rating prompt');
context.outcomeReceiptPng=async()=>new Blob(['test outcome image'],{type:'image/png'});
let blankChat={location:{}};context.navigator.canShare=()=>false;context.window.open=url=>{if(url==='about:blank')return blankChat;return null};
await context.shareOutcome(testJob,completedOutcome);
assert.match(blankChat.location.href,/wa\.me\/237674286312\?text=/,'outcome share opens the client chat');
assert.match(decodeURIComponent(blankChat.location.href),/Service outcome receipt.*FRP service.*Rate your completed service/s,'outcome WhatsApp text has receipt details and rating prompt');
context.navigator.canShare=()=>true;
await context.shareOutcome(testJob,completedOutcome);
assert.ok(mobileShare?.files?.[0]?.type==='image/png','phone outcome share attaches the branded outcome image');assert.match(mobileShare.text,/Service outcome receipt.*Rate your completed service/s,'phone outcome share includes receipt and rating text');
context.recordOutcomeRating(testJob,completedOutcome);
const ratingForm=all(ids.get('modalBody')).find(n=>n.tagName==='FORM');all(ratingForm).find(n=>n.type==='number').value='80';ratingForm.onsubmit({preventDefault(){}});
assert.equal(completedOutcome.ratingPercent,80,'client rating is saved against the completed service receipt');
context.invoiceForm(testJob);
const invoiceForm=all(ids.get('modalBody')).find(n=>n.tagName==='FORM');invoiceForm.onsubmit({preventDefault(){}});
const savedInvoice=JSON.parse(storage.get('softwaresoft.deviceDesk.v1')).invoices.find(i=>i.jobId===testJob.id);
assert.match(savedInvoice.lines[0].description,/FRP service.*Client-authorized account recovery/,'invoice preserves the chosen service type and details');
context.recordHandover(testJob,completedOutcome);
assert.equal(completedOutcome.handoverStatus,'Collected','completed device collection is recorded');
assert.equal(testJob.status,'Collected','job status updates after device collection');
const declinedOutcome={number:'REC-TEST-1-O2',status:'Not available',date:'2026-12-28',customer:'Test Client',model:'Pixel 8',service:'Network unlock service — Network not eligible',message:'Carrier eligibility was not met.'};testJob.outcomes.push(declinedOutcome);context.recordHandover(testJob,declinedOutcome);
assert.equal(declinedOutcome.handoverStatus,'Returned','declined service records the device return');
class TestNotification{static permission='granted';static sent=[];constructor(title,options){this.title=title;this.options=options;TestNotification.sent.push(this)}close(){}}
context.Notification=TestNotification;context.window.Notification=TestNotification;context.window.focus=()=>{};
vm.runInContext('state.settings.pickupNotifications=true',context);
const reminderJob={id:'test-job-2',customer:'Reminder Client',contact:'+237 670 000 001',model:'Galaxy A54',serviceType:'File transfer service',issue:'Move photos',status:'Ready',date:'2026-12-28',labor:2000,deposit:0,outcomes:[{number:'REC-TEST-2-O1',status:'Completed',date:'2026-12-28',expectedPickupAt:new Date(Date.now()+30*60*1000).toISOString()}]};
context.__reminderJob=reminderJob;vm.runInContext('state.jobs.push(globalThis.__reminderJob)',context);context.checkPickupReminders();
assert.match(TestNotification.sent.at(-1).title,/pickup in about one hour/i,'browser notification fires inside the one-hour pickup window');
const overdueJob={id:'test-job-3',customer:'Overdue Client',contact:'+237 670 000 002',model:'iPhone 13',serviceType:'Network unlock service',issue:'Network request',status:'Ready',date:'2026-12-28',labor:3000,deposit:0,outcomes:[{number:'REC-TEST-3-O1',status:'Completed',date:'2026-12-28',expectedPickupAt:new Date(Date.now()-60*1000).toISOString()}]};
context.__overdueJob=overdueJob;vm.runInContext('state.jobs.push(globalThis.__overdueJob)',context);context.checkPickupReminders();
const overdueNotice=TestNotification.sent.at(-1);assert.match(overdueNotice.title,/still awaiting collection/i,'overdue uncollected phone triggers a browser notification');
context.window.open=url=>{openedChatUrl=String(url);return null};overdueNotice.onclick();
assert.match(openedChatUrl,/wa\.me\/237670000002\?text=/,'overdue notification click opens a prepared WhatsApp follow-up for the client');
TestNotification.requestPermission=async()=>{TestNotification.permission='granted';return 'granted'};vm.runInContext('state.settings.pickupNotifications=false',context);await context.enablePickupNotifications();
assert.equal(vm.runInContext('state.settings.pickupNotifications',context),true,'notification permission control enables pickup alerts');
button(ids.get('nav'),'Collection log').click();
assert.match(ids.get('main').textContent,/Completed and collected/,'recorded completion is visible in collection log');assert.match(ids.get('main').textContent,/Declined and returned/,'declined service return is visible in collection log');
button(ids.get('nav'),'Repair jobs').click();
button(ids.get('main'),'+ New repair job').click();
const jobStatus=all(ids.get('modalBody')).find(n=>n.tagName==='SELECT'&&n.name==='status');assert.ok(jobStatus.children.some(n=>n.value==='Cancelled'),'saved jobs can be marked cancelled');ids.get('closeModal').click();
const savedJobRow=all(ids.get('main')).find(n=>n.tagName==='TR'&&n.textContent.includes('Test Client'));assert.ok(button(savedJobRow,'Delete'),'saved jobs have a delete action');button(savedJobRow,'Delete').click();
assert.match(confirmMessage,/linked invoice/,'delete warns that linked invoices will also be removed');
const afterDelete=JSON.parse(storage.get('softwaresoft.deviceDesk.v1'));
assert.ok(!afterDelete.jobs.some(j=>j.id==='test-job-1'),'job deletion removes the saved job');assert.ok(!afterDelete.invoices.some(i=>i.jobId==='test-job-1'),'job deletion removes its linked invoice');
const greenTimer=context.serviceTimerBar({model:'Timer A',status:'In repair',processingStartedAt:new Date(Date.now()-30*60000).toISOString(),serviceDurationMinutes:60});
const yellowTimer=context.serviceTimerBar({model:'Timer B',status:'In repair',processingStartedAt:new Date(Date.now()-150*60000).toISOString(),serviceDurationMinutes:180});
const redTimer=context.serviceTimerBar({model:'Timer C',status:'In repair',processingStartedAt:new Date(Date.now()-190*60000).toISOString(),serviceDurationMinutes:180});
assert.match(greenTimer.className,/ontrack/,'service timer is green before the near-deadline window');assert.match(yellowTimer.className,/warning/,'service timer turns yellow near the selected deadline');assert.match(redTimer.className,/approval/,'service timer turns purple after expiry while waiting for admin approval');assert.match(redTimer.children[0].children[0].textContent,/Waiting for admin approval/,'expired timer tells staff an admin decision is needed');
assert.equal(yellowTimer.children[1].children[0].style.width,'83%','progress bar reflects elapsed share of a three-hour target');
const clientState={jobs:[{id:'client-only-job',clientViewEnabled:true,model:'Pixel 8',serviceType:'FRP service',issue:'Client-authorized account recovery',receiptNumber:'REC-CLIENT-1',date:'2026-12-28',status:'In repair',labor:5000,deposit:1000,receiptCurrency:'XAF',serviceDurationMinutes:60,processingStartedAt:new Date(Date.now()-65*60000).toISOString(),statusHistory:[{status:'Received',date:'2026-12-28'},{status:'In repair',date:'2026-12-28'}],clientUpdates:[{message:'Service started; I will update you shortly.',date:'2026-12-28'}],outcomes:[]},{id:'private-job',clientViewEnabled:true,model:'Private iPhone',serviceType:'Other / custom service',issue:'Do not display this job',status:'Received',date:'2026-12-28'}]};
const clientStorage=new Map([['softwaresoft.deviceDesk.v1',JSON.stringify(clientState)]]),clientRoot=new FakeNode('main');let refreshClient=null;
const clientDocument={getElementById:id=>id==='clientView'?clientRoot:null,createElement:tag=>new FakeNode(tag),createDocumentFragment:()=>new FakeNode('#fragment')};
vm.runInNewContext(fs.readFileSync('client.js','utf8'),{document:clientDocument,window:{addEventListener(){},setInterval(fn){refreshClient=fn;return 1}},location:{search:'?job=client-only-job'},localStorage:{getItem:key=>clientStorage.get(key)||null,setItem:(key,value)=>clientStorage.set(key,String(value))},URLSearchParams,Intl,Date,JSON,Number,String,Math,Array,Boolean});
assert.match(clientRoot.textContent,/Pixel 8/,'client portal shows the device for the selected job');assert.match(clientRoot.textContent,/Client-authorized account recovery/,'client portal shows the service reason');assert.doesNotMatch(clientRoot.textContent,/Private iPhone/,'client portal does not reveal other jobs');
assert.match(clientRoot.textContent,/Waiting for admin approval/,'expired client timer shows the approval state');assert.ok(all(clientRoot).some(n=>n.className.includes('progress-box approval')),'expired client progress line is purple');
let portalState=JSON.parse(clientStorage.get('softwaresoft.deviceDesk.v1'));assert.equal(portalState.jobs[0].clientViewViews,1,'opening a local client panel increments its view count');
portalState.jobs[0].clientViewEnabled=false;clientStorage.set('softwaresoft.deviceDesk.v1',JSON.stringify(portalState));refreshClient();assert.match(clientRoot.textContent,/Client view turned off/,'staff can disable that job’s client view');
portalState.jobs[0].clientViewEnabled=true;portalState.jobs[0].status='Ready';clientStorage.set('softwaresoft.deviceDesk.v1',JSON.stringify(portalState));refreshClient();assert.match(clientRoot.textContent,/Completed · ready for collection/,'client panel reflects staff status updates');
button(ids.get('nav'),'Settings').click();assert.ok(button(ids.get('main'),'Create administrator password'),'staff can create an administrator password');
assert.equal(await context.saveAdminPassword('local-admin-password',''),true,'administrator password is saved as a browser hash');assert.doesNotMatch(storage.get('softwaresoft.deviceDesk.v1'),/local-admin-password/,'administrator plaintext password is not saved');context.lockAdmin();assert.match(ids.get('main').textContent,/Administrator access/,'staff workspace locks after setup');assert.equal(await context.unlockAdmin('incorrect-password'),false,'wrong administrator password is rejected');assert.equal(await context.unlockAdmin('local-admin-password'),true,'correct administrator password unlocks the workspace');
console.log('PASS promo CRUD, services, client-specific view/access/view-count, admin password, signed receipt, PC/mobile WhatsApp shares, outcomes, rating, invoice, collection/return, reminders, job deletion, and green/yellow/purple timers');
})().catch(error=>{console.error(error);process.exitCode=1});

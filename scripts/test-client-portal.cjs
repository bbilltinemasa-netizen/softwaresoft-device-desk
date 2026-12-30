const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('app.js','utf8');
const section=source.slice(source.indexOf('const clientViewLimit='),source.indexOf('function whatsappDigits('));
const cloud=new Map(),store=new Map();
const job={id:'test-job',model:'Test phone',customer:'Test client',status:'Received',clientViewEnabled:true};
const context={console,URL,TextEncoder,AbortController,crypto:require('node:crypto').webcrypto,btoa,setTimeout,clearTimeout,workspaceSync:null,workspaceReady:true,
  portalConfig:{endpoint:'https://example.invalid',publishableKey:'test'},portalAdminKey:'test-secret',adminUnlocked:true,
  portalConnections:new Map(),portalWrites:new Map(),portalSyncTimer:0,portalSyncBusy:false,portalSyncPending:false,
  finishedStatuses:['Ready','Collected','Not available','Cancelled'],state:{settings:{},jobs:[job]},storageKey:'test',localStorage:{setItem:(k,v)=>store.set(k,v)},
  document:{querySelectorAll:()=>[],visibilityState:'visible'},number:v=>Number(v)||0,today:()=>new Date().toISOString().slice(0,10),
  toast:()=>{},render:()=>{},closeModal:()=>{},$:()=>({open:false}),save:()=>true,
  fetch:async(_url,opt)=>{const b=JSON.parse(opt.body);let data,status=200;
    if(b.action==='sync'){cloud.set(b.token,{enabled:b.enabled,job:b.payload,viewCount:0});data={enabled:b.enabled,viewCount:0}}
    else if(cloud.has(b.token))data=cloud.get(b.token);else{status=404;data={error:'Not found'}}
    return {ok:status===200,status,json:async()=>data};}};
context.workspaceSync={can:()=>true,schedule:()=>{},staffAction:async(_action,{body})=>{
  const response=await context.fetch('',{body:JSON.stringify(body)});return response.json();
}};
vm.createContext(context);vm.runInContext(section,context);
(async()=>{
  vm.runInContext('queuePortalSync()',context);await new Promise(r=>setTimeout(r,1200));
  assert.ok(job.clientPortalToken);assert.equal(cloud.get(job.clientPortalToken).job.model,'Test phone');
  const link=await vm.runInContext('verifiedClientLink(state.jobs[0])',context);assert.ok(link.includes('#token='));
  await vm.runInContext('acceptService(state.jobs[0])',context);assert.equal(job.status,'In repair');assert.equal(cloud.get(job.clientPortalToken).job.status,'In repair');
  cloud.get(job.clientPortalToken).enabled=false;
  vm.runInContext('queuePortalSync()',context);await new Promise(r=>setTimeout(r,1200));
  assert.equal(cloud.get(job.clientPortalToken).enabled,false);assert.equal(context.portalConnections.get(job.id).state,'paused');
  console.log('PASS: legacy local job sync, verified link, accepted service, paused view preserved');
})().catch(e=>{console.error(e);process.exitCode=1});


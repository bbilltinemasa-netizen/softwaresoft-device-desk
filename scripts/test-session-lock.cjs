const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('workspace-sync.js','utf8');
const token='x.eyJzdWIiOiJ0ZXN0LXVzZXIifQ.x';
const sessionStorage=new Map([['softwaresoft.deviceDesk.staffSession.v1',JSON.stringify({access_token:token})]]);
const localStorage=new Map(),documentEvents={},windowEvents={};
const document={hidden:false,addEventListener:(name,fn)=>documentEvents[name]=fn};
const window={addEventListener:(name,fn)=>windowEvents[name]=fn};
const context={
  module:{exports:{}},URL,URLSearchParams,AbortController,atob,document,window,
  crypto:require('node:crypto').webcrypto,
  setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>{},
  location:{hash:'',pathname:'/desk/',search:''},
  sessionStorage:{removeItem:k=>sessionStorage.delete(k)},
  localStorage:{getItem:k=>localStorage.get(k),setItem:(k,v)=>localStorage.set(k,v)},
  fetch:async(url)=>{
    const data=String(url).includes('/auth/v1/token')
      ?{access_token:token,refresh_token:'refresh',expires_at:9999999999}
      :{state:'approved',role:'owner',username:'main-admin'};
    return {ok:true,json:async()=>data};
  }
};
vm.runInNewContext(source,context);
const sync=context.module.exports.create({
  config:{endpoint:'https://example.test/functions/v1/client-portal',publishableKey:'test'}
});
(async()=>{
  sync.start();
  assert.equal(sync.getAccess().state,'signed-out');
  assert.equal(sessionStorage.size,0);
  await sync.signInPassword('main-admin','test-password');
  assert.equal(sync.getAccess().state,'approved');
  assert.equal(sessionStorage.size,0);
  document.hidden=true;documentEvents.visibilitychange();
  assert.equal(sync.getAccess().state,'signed-out');
  document.hidden=false;documentEvents.visibilitychange();
  await sync.checkAccess();
  assert.equal(sync.getAccess().state,'signed-out');
  await sync.signInPassword('main-admin','test-password');
  windowEvents.pagehide();
  assert.equal(sync.getAccess().state,'signed-out');
  console.log('PASS: reopen, background and pagehide require sign-in');
})().catch(e=>{console.error(e);process.exitCode=1});

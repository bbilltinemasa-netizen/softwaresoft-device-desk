const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');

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
const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))};
const commonsQueries=[];
let commonsNoResults=false;
const context={document,window:{DEVICE_CATALOG:[],location:{href:'https://example.test/softwaresoft-device-desk/index.html'}},location:{href:'https://example.test/softwaresoft-device-desk/index.html'},Node:FakeNode,FormData:FakeFormData,localStorage,
  fetch:async url=>{if(String(url).includes('commons.wikimedia.org'))commonsQueries.push(String(url));return {ok:true,json:async()=>String(url).includes('commons.wikimedia.org')?(commonsNoResults?{}:{query:{pages:{1:{title:'File:Samsung Galaxy S24 test phone.jpg',imageinfo:[{thumburl:'https://images.example/test.jpg',extmetadata:{Artist:{value:'Test photographer'},LicenseShortName:{value:'CC BY'}}}]},2:{title:'File:Unrelated landscape.jpg',imageinfo:[{thumburl:'https://images.example/unrelated.jpg',extmetadata:{}}]}}}}):{releases:[{platform:'iOS',version:'test',build:'1'}],checkedAt:new Date().toISOString()}}},
  setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},console,URL,URLSearchParams,Blob,Intl,Date,Math,JSON,Number,String,Array,Object,Set,Map,
  confirm:()=>true,navigator:{},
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
console.log('PASS promo CRUD and 10 design presets; model + brand image search; client rating links; light mode; pickup reminders; service categories and preselected job form');
})().catch(error=>{console.error(error);process.exitCode=1});

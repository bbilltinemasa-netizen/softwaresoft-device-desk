/* Device Desk brand selection is local to this browser. */
(function(root){
  'use strict';
  const key='softwaresoft.deviceDesk.brand.v1';
  const themes={
    emerald:{name:'Emerald',description:'Forest, jade and mint',color:'#25d58b',chrome:'#17251f'},
    cobalt:{name:'Cobalt',description:'Cobalt, sky and midnight',color:'#5895ff',chrome:'#18243a'},
    amethyst:{name:'Amethyst',description:'Violet, lilac and plum',color:'#ac78ef',chrome:'#292035'},
    classic:{name:'Classic S',description:'Green and silver ribbon',color:'#25d58b',chrome:'#17251f'}
  };
  let selected='emerald';
  try{const saved=root.localStorage.getItem(key);if(Object.hasOwn(themes,saved))selected=saved}catch{}
  function apply(){
    const doc=root.document;if(!doc)return;
    doc.documentElement.dataset.brand=selected;
    doc.querySelectorAll('[data-brand-mark]').forEach(img=>{img.src='brand-mark.svg';img.alt='Softwaresoft Incorporated Systems logo'});
    const light=doc.documentElement.dataset.theme==='light';
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content',light?'#f5f7f6':themes[selected].chrome);
  }
  function select(id){
    if(!Object.hasOwn(themes,id))return false;
    selected=id;try{root.localStorage.setItem(key,id)}catch{}
    apply();return true;
  }
  function panel(){
    const doc=root.document,wrap=doc.createElement('div');wrap.className='brand-picker';
    const intro=doc.createElement('p');intro.className='muted';intro.textContent='Choose a color palette for this browser. The minimal Softwaresoft logo stays the same.';wrap.append(intro);
    const grid=doc.createElement('div');grid.className='brand-options';wrap.append(grid);
    const buttons=[];
    for(const [id,t] of Object.entries(themes)){
      const card=doc.createElement('div');card.className='brand-option';
      const button=doc.createElement('button');button.type='button';button.className='brand-choice';button.setAttribute('aria-pressed',String(id===selected));
      const img=doc.createElement('img');img.src='brand-mark.svg';img.alt='';
      const label=doc.createElement('strong');label.textContent=t.name;
      const desc=doc.createElement('small');desc.textContent=t.description;
      button.append(img,label,desc);buttons.push([id,button]);
      button.addEventListener('click',()=>{select(id);buttons.forEach(([name,b])=>b.setAttribute('aria-pressed',String(name===selected)))});
      const download=doc.createElement('a');download.href='brand-mark.svg';download.download='Softwaresoft-Logo.svg';download.textContent='Download logo';
      card.append(button,download);grid.append(card);
    }
    const sound=doc.createElement('button');sound.type='button';sound.className='ghost';
    const refresh=()=>{const on=!!root.SoftHeartbeat?.isEnabled();sound.textContent=on?'Mute heartbeat sound':'Enable heartbeat sound';sound.setAttribute('aria-pressed',String(on))};
    refresh();sound.addEventListener('click',async()=>{if(root.SoftHeartbeat){await root.SoftHeartbeat.setSound(!root.SoftHeartbeat.isEnabled());refresh()}});
    const note=doc.createElement('p');note.className='muted';note.textContent='The logo pulses gently. Optional sound plays while the Desk is visible after a tap.';
    wrap.append(note,sound);return wrap;
  }
  root.BrandThemes={apply,select,panel};
  if(root.document)apply();
  root.addEventListener?.('storage',event=>{if(event.key===key){selected=Object.hasOwn(themes,event.newValue)?event.newValue:'emerald';apply()}});
})(typeof window==='undefined'?globalThis:window);

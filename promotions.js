'use strict';
(()=>{
  const root=document.getElementById('publicPromos'),id=new URLSearchParams(location.search).get('id'),config=window.DEVICE_DESK_PORTAL_CONFIG||{};
  let signature='',busy=false,modelsQuery='';
  const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const link=(text,href)=>{const a=el('a',text);a.href=href;return a};
  function render(rows){
    const selected=id?rows.find(r=>r.id===id):null,frag=document.createDocumentFragment();
    if(id){
      frag.append(link('← All promotions',PromoDesign.url()));
      if(!selected){frag.append(el('h1','Promotion unavailable'),el('p','This promotion may have been removed. Browse the latest services below.'))}
      else{
        const p=selected.content;frag.append(PromoDesign.card({...p,id:selected.id},false));
        const detail=el('section','','promo-detail');detail.append(el('h2','Supported models'),el('p','Search the models listed for this service.'));
        const search=el('input');search.type='search';search.placeholder='Search supported models';search.setAttribute('aria-label','Search supported models');search.value=modelsQuery;
        const list=el('ul','','model-list');const draw=()=>{modelsQuery=search.value;const values=(p.supportedModels||[]).filter(m=>m.toLowerCase().includes(modelsQuery.toLowerCase()));list.replaceChildren(...values.map(m=>el('li',m)));if(!values.length)list.append(el('li',modelsQuery?'No matching models. Ask us to confirm.':'Contact us to confirm your model.'))};search.oninput=draw;draw();detail.append(search,list);
        const actions=el('div','','public-actions'),digits=String(p.whatsapp||'').replace(/\D/g,'');
        if(/^\d{8,15}$/.test(digits)){
          const order=el('div','','promo-order'),model=el('input');model.type='text';model.maxLength=100;model.placeholder='Enter your phone model';model.setAttribute('aria-label','Your phone model');
          const label=el('label','Phone model (optional)'),choices=el('datalist');choices.id='order-models';model.setAttribute('list',choices.id);
          for(const name of p.supportedModels||[]){const option=el('option');option.value=name;choices.append(option)}label.append(model,choices);
          const send=link('Order service on WhatsApp','#');send.className='promo-order-button';send.target='_blank';send.rel='noopener noreferrer';
          const updateOrder=()=>{const message=['Hello softwaresoft, I would like to order a service.','Service: '+(p.service||p.title),'Device: '+(model.value.trim()||p.device||'To be confirmed'),'Reference: '+PromoDesign.url(selected.id)].join('\n');send.href='https://wa.me/'+digits+'?text='+encodeURIComponent(message)};
          model.value=(p.supportedModels||[]).length===1?p.supportedModels[0]:'';model.oninput=updateOrder;updateOrder();
          order.append(label,send,el('small','WhatsApp opens with your order ready to send.'));detail.append(order);
          const chat=link('Chat with us on WhatsApp','https://wa.me/'+digits+'?text='+encodeURIComponent('Hello, I would like to ask about '+(p.service||p.title)+' and supported models.'));chat.target='_blank';chat.rel='noopener noreferrer';actions.append(chat)
        }
        detail.append(actions);if(p.imageCredit)detail.append(el('small','Image credit: '+p.imageCredit));frag.append(detail);
      }
    }
    frag.append(el('h1',id?'More service promotions':'Service promotions'),el('p','Explore current offers and check supported phone models.'));
    const gallery=el('div','','promo-gallery'),others=rows.filter(r=>r.id!==id);
    for(const row of others)gallery.append(PromoDesign.card({...row.content,id:row.id}));
    if(!others.length)gallery.append(el('p','No other promotions are available right now.'));frag.append(gallery);root.replaceChildren(frag);
  }
  async function refresh(){
    if(busy)return;busy=true;
    try{const endpoint=config.endpoint?.replace(/client-portal$/,'service-promotions');if(!endpoint)throw Error('Not configured');
      const request=async body=>{const r=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',apikey:config.publishableKey},body:JSON.stringify(body)});if(!r.ok)throw Error('Unavailable');return r.json()};
      const version=await request({action:'version'});if(version.version===signature)return;
      const rows=[];let offset=0;do{const page=await request({action:'list',offset});rows.push(...(page.promotions||[]));if(page.nextOffset==null)break;if(page.nextOffset<=offset)throw Error('Invalid page');offset=page.nextOffset}while(true);
      signature=version.version;render(rows);
    }catch{if(!signature){root.replaceChildren(el('h1','Promotions unavailable'),el('p','Check your connection and try again.'));const retry=el('button','Try again');retry.onclick=refresh;root.append(retry)}}finally{busy=false}
  }
  refresh();setInterval(()=>{if(!document.hidden)refresh()},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();

'use strict';
window.PromoDesign=(()=>{
  const page='https://bbilltinemasa-netizen.github.io/softwaresoft-device-desk/promotions.html';
  const palettes=[['#123e2c','#52e69b'],['#102e59','#62b7ff'],['#462052','#d59aff'],['#532422','#ff997d'],['#193e43','#5ce1d0'],['#46351a','#f4ce68'],['#263355','#a6b5ff'],['#4d2340','#ff89c2']];
  const fonts=['modern','classic','bold','mono'],layouts=['spotlight','editorial','gallery'],effects=['aurora','grid','halo','shine'],positions=['left','center','right'];
  const pick=a=>a[Math.floor(Math.random()*a.length)];
  const generate=()=>{const [primary,accent]=pick(palettes);return {primary,accent,font:pick(fonts),layout:pick(layouts),effect:pick(effects),position:pick(positions)}};
  const defaults={primary:'#123e2c',accent:'#52e69b',font:'modern',layout:'spotlight',effect:'aurora',position:'left'};
  const url=id=>{const u=new URL(page);if(id)u.searchParams.set('id',id);return u.href};
  function element(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
  function card(p,interactive=true){
    const a={...defaults,...p.appearance},box=element('article','promotion-card');
    box.style.setProperty('--promo-primary',/^#[0-9a-f]{6}$/i.test(a.primary)?a.primary:defaults.primary);
    box.style.setProperty('--promo-accent',/^#[0-9a-f]{6}$/i.test(a.accent)?a.accent:defaults.accent);
    box.dataset.font=fonts.includes(a.font)?a.font:'modern';box.dataset.layout=layouts.includes(a.layout)?a.layout:'spotlight';box.dataset.effect=effects.includes(a.effect)?a.effect:'aurora';box.dataset.position=positions.includes(a.position)?a.position:'left';
    const copy=element('div','promotion-copy');copy.append(element('small','promotion-brand',(p.business||'softwaresoft')+' · SERVICE UPDATE'),element('h2','',p.title||'Your service'),element('p','',p.description||'Explore this service and its supported models.'),element('strong','promotion-device',p.device||'Phone services'));
    const visual=element('div','promotion-visual');if(p.image){const img=element('img');img.src=p.image;img.alt='';img.onerror=()=>{img.remove();visual.append(element('span','promotion-phone','S'))};visual.append(img)}else visual.append(element('span','promotion-phone','S'));
    box.append(visual,copy);
    if(interactive&&p.id){const actions=element('div','promotion-card-actions'),link=element('a','promotion-link','Check supported models →');link.href=url(p.id);actions.append(link);
      const digits=String(p.whatsapp||'').replace(/\D/g,'');if(/^\d{8,15}$/.test(digits)){const chat=element('a','promotion-chat','Chat with us on WhatsApp');chat.href='https://wa.me/'+digits+'?text='+encodeURIComponent('Hello, I would like to ask about '+(p.service||p.title)+'.');chat.target='_blank';chat.rel='noopener noreferrer';actions.append(chat)}box.append(actions)}
    return box;
  }
  return {page,url,card,generate,defaults,fonts,layouts,effects,positions};
})();

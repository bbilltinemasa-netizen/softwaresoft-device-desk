'use strict';
window.PromoDesign=(()=>{
  const page='https://bbilltinemasa-netizen.github.io/softwaresoft-device-desk/promotions.html';
  const palettes=[['#123e2c','#52e69b'],['#102e59','#62b7ff'],['#462052','#d59aff'],['#532422','#ff997d'],['#193e43','#5ce1d0'],['#46351a','#f4ce68'],['#263355','#a6b5ff'],['#4d2340','#ff89c2']];
  const fonts=['modern','classic','bold','mono'],layouts=['spotlight','editorial','gallery'],effects=['aurora','grid','halo','shine'],positions=['left','center','right'];
  const motions=['float','tilt','orbit','pulse'],speeds=['calm','normal','playful'];
  const pick=a=>a[Math.floor(Math.random()*a.length)];
  const defaults={primary:'#123e2c',accent:'#52e69b',font:'modern',layout:'spotlight',effect:'aurora',position:'left',motion:'tilt',speed:'normal'};
  function hsl(h,s,l){h=((h%360)+360)%360;s/=100;l/=100;const a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};return '#'+f(0)+f(8)+f(4)}
  async function imageHue(src){
    if(!src)return null;
    try{const img=await new Promise((resolve,reject)=>{const i=new Image(),timer=setTimeout(()=>reject(Error('timeout')),7000);i.crossOrigin='anonymous';i.onload=()=>{clearTimeout(timer);resolve(i)};i.onerror=()=>{clearTimeout(timer);reject(Error('image'))};i.src=src});
      const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,32,32);const d=x.getImageData(0,0,32,32).data,bins=Array(24).fill(0);
      for(let i=0;i<d.length;i+=4){const [r,g,b]=[d[i]/255,d[i+1]/255,d[i+2]/255],max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;if(d[i+3]<100||delta<.09||max<.15||min>.91)continue;
        let h=max===r?((g-b)/delta)%6:max===g?(b-r)/delta+2:(r-g)/delta+4;h=(h*60+360)%360;bins[Math.floor(h/15)]+=delta*delta;
      }
      const best=bins.indexOf(Math.max(...bins));return bins[best]>1?best*15+7.5:null;
    }catch{return null}
  }
  const generate=(hue=null)=>{let [primary,accent]=pick(palettes);if(Number.isFinite(hue)){const h=hue+pick([-10,0,10]);primary=hsl(h,42,19);accent=hsl(h+pick([0,15,30]),72,68)}
    return {primary,accent,font:pick(fonts),layout:pick(layouts),effect:pick(effects),position:pick(positions),motion:pick(motions),speed:pick(speeds)}};
  const url=id=>{const u=new URL(page);if(id)u.searchParams.set('id',id);return u.href};
  function element(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
  function card(p,interactive=true){
    const a={...defaults,...p.appearance},box=element('article','promotion-card');
    box.style.setProperty('--promo-primary',/^#[0-9a-f]{6}$/i.test(a.primary)?a.primary:defaults.primary);
    box.style.setProperty('--promo-accent',/^#[0-9a-f]{6}$/i.test(a.accent)?a.accent:defaults.accent);
    box.dataset.font=fonts.includes(a.font)?a.font:'modern';box.dataset.layout=layouts.includes(a.layout)?a.layout:'spotlight';box.dataset.effect=effects.includes(a.effect)?a.effect:'aurora';box.dataset.position=positions.includes(a.position)?a.position:'left';
    box.dataset.motion=motions.includes(a.motion)?a.motion:'tilt';box.dataset.speed=speeds.includes(a.speed)?a.speed:'normal';
    const decoration=element('div','promotion-decoration');decoration.setAttribute('aria-hidden','true');
    decoration.innerHTML='<svg viewBox="0 0 400 240" preserveAspectRatio="none" focusable="false"><path class="promo-line-one" d="M-30 195 Q90 85 205 145 T440 45"/><path class="promo-line-two" d="M-25 210 Q90 100 205 160 T440 60"/><path class="promo-line-three" d="M-25 225 Q90 115 205 175 T440 75"/></svg>';box.append(decoration);
    const copy=element('div','promotion-copy');copy.append(element('small','promotion-brand',(p.business||'softwaresoft')+' · SERVICE UPDATE'),element('h2','',p.title||'Your service'),element('p','',p.description||'Explore this service and its supported models.'),element('strong','promotion-device',p.device||'Phone services'));
    const visual=element('div','promotion-visual'),stage=element('div','promotion-stage');visual.append(stage);if(p.image){const img=element('img');img.src=p.image;img.alt='';img.onerror=()=>{img.remove();stage.append(element('span','promotion-phone','S'))};stage.append(img)}else stage.append(element('span','promotion-phone','S'));
    box.append(visual,copy);
    if(interactive&&p.id){const actions=element('div','promotion-card-actions'),link=element('a','promotion-link','Check supported models →');link.href=url(p.id);actions.append(link);
      const digits=String(p.whatsapp||'').replace(/\D/g,'');if(/^\d{8,15}$/.test(digits)){const chat=element('a','promotion-chat','Chat with us on WhatsApp');chat.href='https://wa.me/'+digits+'?text='+encodeURIComponent('Hello, I would like to ask about '+(p.service||p.title)+'.');chat.target='_blank';chat.rel='noopener noreferrer';actions.append(chat)}box.append(actions)}
    return box;
  }
  return {page,url,card,generate,imageHue,defaults,fonts,layouts,effects,positions,motions,speeds};
})();

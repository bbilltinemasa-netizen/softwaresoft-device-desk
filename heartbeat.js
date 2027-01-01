/* Softwaresoft brand heartbeat. Sound is opt-in and never plays in hidden tabs. */
(function(){
  'use strict';
  const key='softwaresoft.deviceDesk.heartbeat.sound.v1';
  let enabled=false,context=null,interval=null;
  try{enabled=localStorage.getItem(key)==='true'}catch{}
  function mark(){
    document.querySelectorAll('img[src*="brand-mark.svg"],img[data-brand-mark],.brand img[src*="icon-192"],.client-brand img,.staff-access-brand img').forEach(img=>{
      if(img.getAttribute('src')!=='brand-mark.svg')img.src='brand-mark.svg';
      img.classList.add('heartbeat-mark');
    });
  }
  function tone(at,freq,volume){
    const oscillator=context.createOscillator(),gain=context.createGain();
    oscillator.type='sine';oscillator.frequency.setValueAtTime(freq,at);
    oscillator.frequency.exponentialRampToValueAtTime(freq*.72,at+.09);
    gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(volume,at+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,at+.14);
    oscillator.connect(gain);gain.connect(context.destination);oscillator.start(at);oscillator.stop(at+.15);
  }
  function beat(){
    if(!enabled||document.hidden||!context||context.state!=='running')return;
    const at=context.currentTime+.02;tone(at,440,.06);tone(at+.28,330,.045);
  }
  function schedule(){
    clearInterval(interval);interval=null;
    if(enabled&&!document.hidden&&context?.state==='running'){beat();interval=setInterval(beat,1350)}
  }
  async function setSound(value){
    if(value){
      try{
        const Audio=window.AudioContext||window.webkitAudioContext;
        if(!Audio)throw Error('Audio unavailable');
        context=context||new Audio();await context.resume();
      }catch{return false}
    }
    enabled=!!value;try{localStorage.setItem(key,String(enabled))}catch{}
    schedule();return true;
  }
  // Browsers require a new gesture in each document before audio can start.
  function resumeOnGesture(){
    if(enabled&&!context)setSound(true);
    else if(enabled&&context?.state==='suspended')context.resume().then(schedule).catch(()=>{});
  }
  document.addEventListener('pointerdown',resumeOnGesture,{passive:true});
  document.addEventListener('keydown',resumeOnGesture);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumeOnGesture();schedule()});
  window.SoftHeartbeat={setSound,isEnabled:()=>enabled,mark};
  mark();
  new MutationObserver(mark).observe(document.body,{childList:true,subtree:true});
})();

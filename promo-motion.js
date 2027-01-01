'use strict';
window.PromoMotion=(()=>{
  const W=720,H=1280,FPS=24,SECONDS=6;
  const hex=(v,f)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:f;
  const rgba=(hexColor,alpha)=>{const n=parseInt(hexColor.slice(1),16);return `rgba(${n>>16},${(n>>8)&255},${n&255},${alpha})`};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function loadImage(src){
    if(!src)return Promise.resolve(null);
    return new Promise((resolve,reject)=>{const img=new Image(),timer=setTimeout(()=>reject(Error('The product image took too long to load.')),12000);img.crossOrigin='anonymous';
      img.onload=()=>{clearTimeout(timer);resolve(img)};img.onerror=()=>{clearTimeout(timer);reject(Error('The product image could not be loaded. Upload the image or choose another photo.'))};img.src=src});
  }
  function rounded(ctx,x,y,w,h,r){ctx.beginPath();if(typeof ctx.roundRect==='function'){ctx.roundRect(x,y,w,h,r);return}
    r=Math.min(r,w/2,h/2);ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath()}
  function wrap(ctx,text,x,y,width,lineHeight,maxLines){
    const words=String(text||'').trim().split(/\s+/);let line='',lines=[];
    for(const word of words){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>width){lines.push(line);line=word}else line=next}if(line)lines.push(line);
    lines=lines.slice(0,maxLines);for(const s of lines){ctx.fillText(s,x,y,width);y+=lineHeight}return y;
  }
  function draw(canvas,p,image,seconds){
    const ctx=canvas.getContext('2d'),a=p.appearance||{},base=hex(a.primary,'#123e2c'),accent=hex(a.accent,'#52e69b');
    const loop=seconds*Math.PI*2/SECONDS,t=loop*(a.speed==='calm'?1:a.speed==='playful'?3:2);
    ctx.save();ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);ctx.clearRect(0,0,W,H);
    const bg=ctx.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#101917');bg.addColorStop(.55,base);bg.addColorStop(1,'#101917');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
    const glow=ctx.createRadialGradient(535+65*Math.sin(loop),350,10,535,350,470);glow.addColorStop(0,rgba(accent,.30));glow.addColorStop(1,rgba(accent,0));ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
    ctx.save();ctx.strokeStyle=rgba(accent,.34);ctx.lineWidth=1.3;ctx.setLineDash([54,18,3,18]);
    for(let i=0;i<7;i++){ctx.lineDashOffset=-loop/(Math.PI*2)*186*(i%2?-1:1)+i*19;ctx.beginPath();ctx.moveTo(-90,440+i*19);ctx.bezierCurveTo(135,160+i*24,440,660+i*16,815,175+i*28);ctx.stroke()}
    ctx.restore();
    if(a.effect==='grid'){ctx.strokeStyle=rgba(accent,.12);ctx.lineWidth=1;for(let x=-80+(seconds*12)%40;x<W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}for(let y=0;y<H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}}
    else if(a.effect==='halo'){ctx.strokeStyle=rgba(accent,.19);for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(590,390,100+i*45+8*Math.sin(loop),75+i*36,0,0,Math.PI*2);ctx.stroke()}}
    else if(a.effect==='shine'){const x=(Math.sin(loop)+1)*420-220,g=ctx.createLinearGradient(x,0,x+210,0);g.addColorStop(0,rgba(accent,0));g.addColorStop(.5,rgba(accent,.13));g.addColorStop(1,rgba(accent,0));ctx.fillStyle=g;ctx.fillRect(x,0,210,H)}
    if(a.layout==='editorial'){ctx.fillStyle=rgba(accent,.65);ctx.fillRect(25,730,3,350)}
    if(a.layout==='gallery'){ctx.strokeStyle=rgba(accent,.25);ctx.lineWidth=1;rounded(ctx,45,125,630,590,30);ctx.stroke()}
    if(typeof drawSoftwaresoftMark==='function')drawSoftwaresoftMark(ctx,46,39,56);ctx.fillStyle=accent;ctx.font='700 19px Arial,sans-serif';ctx.textAlign='left';ctx.fillText((p.business||'softwaresoft').toUpperCase(),114,63,500);
    ctx.fillStyle='#e1eee5';ctx.font='500 13px Arial,sans-serif';ctx.fillText('INCORPORATED | SYSTEMS',114,87);ctx.fillStyle=accent;ctx.fillRect(46,105,84+12*Math.sin(loop),2);
    ctx.save();ctx.translate(W/2,420);const wave=Math.sin(t),motion=a.motion||'tilt';
    if(motion==='float'){ctx.translate(0,-10*wave);ctx.rotate(.035*wave)}
    else if(motion==='pulse'){ctx.scale(1+.035*wave,1+.035*wave);ctx.rotate(.015*wave)}
    else{const amount=motion==='orbit'?.50:.18;ctx.translate(0,-7*wave);ctx.rotate((motion==='orbit'?.085:.045)*wave);ctx.scale(1-amount*Math.abs(wave),1)}
    if(image){const iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height,ratio=Math.min(540/iw,525/ih);const w=iw*ratio,h=ih*ratio;
      ctx.shadowColor='#0006';ctx.shadowBlur=28;ctx.shadowOffsetY=14;ctx.drawImage(image,-w/2,-h/2,w,h);ctx.shadowColor='transparent';
    }else{ctx.fillStyle=accent;rounded(ctx,-92,-205,184,410,28);ctx.fill();ctx.fillStyle=base;rounded(ctx,-84,-197,168,394,23);ctx.fill();ctx.fillStyle=accent;ctx.font='700 48px Arial';ctx.textAlign='center';ctx.fillText('S',0,15)}ctx.restore();
    const pos=a.position||'left',align=pos==='center'?'center':pos==='right'?'right':'left',x=align==='center'?W/2:align==='right'?W-46:46;
    const font=a.font==='classic'?'Georgia,serif':a.font==='mono'?'monospace':a.font==='bold'?'Arial Black,Arial,sans-serif':'Arial,sans-serif';
    ctx.textAlign=align;ctx.fillStyle=accent;ctx.font='700 17px Arial,sans-serif';ctx.fillText('SERVICE UPDATE',x,735);
    ctx.fillStyle='#f7fff9';ctx.font=`700 45px ${font}`;let y=wrap(ctx,p.title||'Your service',x,793,628,52,3)+8;
    ctx.fillStyle=accent;ctx.font='700 22px Arial,sans-serif';y=wrap(ctx,p.device||'Phone services',x,y,628,27,2)+8;
    ctx.fillStyle='#e1eee5';ctx.font='400 23px Arial,sans-serif';wrap(ctx,p.description||'Explore this service and its supported models.',x,y,628,30,3);
    ctx.textAlign='center';ctx.fillStyle=accent;rounded(ctx,46,1124,628,70,35);ctx.fill();ctx.fillStyle='#10241a';ctx.font='700 22px Arial,sans-serif';ctx.fillText('CHECK SUPPORTED MODELS',W/2,1168,570);
    ctx.fillStyle='#d5e4da';ctx.font='400 16px Arial,sans-serif';ctx.fillText('Open the link in the message to order',W/2,1231,620);ctx.restore();
  }
  function preview(canvas,p,src,events={}){
    let active=true,playing=!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,frame=0,image=null,elapsed=0,previous=performance.now(),last=0;
    const notify=message=>events.status?.(message,playing);
    function paint(){try{draw(canvas,p,image,elapsed);return true}catch(e){active=false;cancelAnimationFrame(frame);events.error?.(e);return false}}
    function tick(now){if(!active||!playing)return;if(!canvas.isConnected){active=false;return}
      elapsed+=Math.min(.1,Math.max(0,(now-previous)/1000));previous=now;
      if(now-last>=1000/FPS){if(!paint())return;last=now}frame=requestAnimationFrame(tick)}
    function play(){if(!active||playing)return;playing=true;previous=performance.now();notify(image?'Photo loaded · motion playing':'Motion playing');frame=requestAnimationFrame(tick)}
    function pause(){if(!active||!playing)return;playing=false;cancelAnimationFrame(frame);notify('Motion paused')}
    const stop=()=>{active=false;cancelAnimationFrame(frame)};stop.play=play;stop.pause=pause;stop.restart=()=>{elapsed=0;if(paint()&&!playing)play()};stop.isPlaying=()=>playing;
    if(!paint())return stop;
    notify(src?'Loading product photo…':playing?'Motion playing · add a model or photo':'Motion paused · press Play to animate');
    if(playing)frame=requestAnimationFrame(tick);
    loadImage(src).then(i=>{if(!active)return;image=i;if(i){paint();notify(playing?'Photo loaded · motion playing':'Photo loaded · motion paused')}}).catch(()=>{if(active)notify('Photo unavailable. Upload a photo or choose another image.')});
    return stop;
  }
  async function recordFallback(canvas,p,image){
    const types=['video/mp4;codecs=avc1.42E01E','video/mp4'];const type=typeof MediaRecorder!=='undefined'&&types.find(t=>MediaRecorder.isTypeSupported(t));
    if(!type||!canvas.captureStream)throw Error('MP4 export is unavailable in this browser. Try an updated Chrome or Safari.');
    const stream=canvas.captureStream(FPS),rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:5000000});
    return new Promise((resolve,reject)=>{const chunks=[];let frame=0,start=performance.now();
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onerror=()=>{cancelAnimationFrame(frame);stream.getTracks().forEach(t=>t.stop());reject(Error('Video recording failed.'))};
      rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());resolve(new Blob(chunks,{type:'video/mp4'}))};
      function tick(now){const elapsed=(now-start)/1000;draw(canvas,p,image,Math.min(elapsed,SECONDS));if(elapsed>=SECONDS){rec.stop();return}frame=requestAnimationFrame(tick)}
      draw(canvas,p,image,0);rec.start();frame=requestAnimationFrame(tick);
    });
  }
  async function exportVideo(p,onProgress=()=>{}){
    const image=await loadImage(p.imageData||p.imageUrl||p.image||''),canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    try{const {Output,Mp4OutputFormat,BufferTarget,CanvasSource,Quality}=await import('./vendor/mediabunny-1.66.8.min.mjs');
      const output=new Output({format:new Mp4OutputFormat(),target:new BufferTarget()});
      const source=new CanvasSource(canvas,{codec:'avc',quality:new Quality('high')});output.addVideoTrack(source,{frameRate:FPS});await output.start();
      for(let i=0;i<FPS*SECONDS;i++){draw(canvas,p,image,i/FPS);await source.add(i/FPS,1/FPS);onProgress((i+1)/(FPS*SECONDS));}
      await output.finalize();if(!output.target.buffer)throw Error('No video was produced.');return new Blob([output.target.buffer],{type:'video/mp4'});
    }catch(e){if(e.name==='AbortError')throw e;onProgress(0);const blob=await recordFallback(canvas,p,image);onProgress(1);return blob}
  }
  return {W,H,preview,exportVideo};
})();

import { createClient } from 'npm:@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey, content-type, authorization, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
function equal(a:string,b:string){if(!a||!b||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const imageHosts=['googleusercontent.com','gstatic.com','static.pub','wikimedia.org','gsmarena.com','samsung.com','samsungcdn.com','apple.com','mzstatic.com','motorola.com','mi.com','xiaomi.com','oneplus.com','oppo.com','vivo.com','huawei.com','honor.com','unsplash.com','images.ctfassets.net'];
function allowedImageUrl(value:string){
  try{const u=new URL(value),host=u.hostname.toLowerCase();return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&imageHosts.some(h=>host===h||host.endsWith('.'+h))?u:null}catch{return null}
}
function googleLink(value:string){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^(share\.google|images\.app\.goo\.gl|(?:www\.)?google\.(?:com|co\.uk|cm|fr|de|ca|co\.in|com\.au|co\.za|ng))$/i.test(u.hostname)?u:null}catch{return null}
}
async function importImage(value:string){
  let nextUrl=value;
  const signal=AbortSignal.timeout(12000);
  for(let i=0;i<8;i++){
    const google=googleLink(nextUrl);
    if(google){
      const target=google.searchParams.get('imgurl')||google.searchParams.get('url');
      if(target){nextUrl=target;continue}
      const redirect=await fetch(google,{redirect:'manual',signal,headers:{Accept:'text/html'}});
      const location=redirect.headers.get('location');await redirect.body?.cancel();
      if(redirect.status<300||redirect.status>=400||!location)throw Error('This Google link does not point to an image. Copy the image address from Google Images.');
      nextUrl=new URL(location,google).href;continue;
    }
    const url=allowedImageUrl(nextUrl);if(!url)throw Error('This image host cannot be imported through the server. Copy the direct image address or upload the image.');
    const r=await fetch(url,{redirect:'manual',signal,headers:{Accept:'image/jpeg,image/png,image/webp,image/avif,image/gif'}});
    if(r.status>=300&&r.status<400){const next=r.headers.get('location');await r.body?.cancel();if(!next)throw Error('The image redirect is invalid.');nextUrl=new URL(next,url).href;continue}
    const rawType=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase(),type=rawType==='image/jpg'||rawType==='image/pjpeg'?'image/jpeg':rawType;
    if(!r.ok||!/^image\/(jpeg|png|webp|avif|gif)$/.test(type)||!r.body){await r.body?.cancel();throw Error('The link did not return a supported image.')}
    const limit=6*1024*1024;if(Number(r.headers.get('content-length')||0)>limit){await r.body.cancel();throw Error('Image exceeds 6 MB.')}
    const reader=r.body.getReader(),parts:Uint8Array[]=[];let size=0;
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Image exceeds 6 MB.')}parts.push(value)}
    const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length}
    let binary='';for(let j=0;j<bytes.length;j+=32768)binary+=String.fromCharCode(...bytes.subarray(j,j+32768));
    return 'data:'+type+';base64,'+btoa(binary);
  }
  throw Error('The image redirected too many times.');
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(req.method!=='POST')return json({error:'Use POST.'},405);
  if(Number(req.headers.get('content-length')||0)>2100000)return json({error:'Promotion is too large.'},413);
  let x:Record<string,unknown>;try{x=await req.json()}catch{return json({error:'Invalid request.'},400)}
  if(!x||typeof x!=='object'||Array.isArray(x))return json({error:'Invalid request.'},400);
  if(x.action==='import-image'){
    if(!equal(typeof x.adminKey==='string'?x.adminKey:'',Deno.env.get('PORTAL_ADMIN_KEY')||''))return json({error:'Staff authorization required.'},401);
    if(typeof x.url!=='string'||x.url.length>2048)return json({error:'Invalid image link.'},400);
    try{return json({image:await importImage(x.url)})}catch(e){return json({error:e instanceof Error?e.message:'Image import failed.'},400)}
  }
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!key)return json({error:'Promotion storage is unavailable.'},503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  if(x.action==='version'){
    const {data,error,count}=await db.from('service_promotions').select('updated_at',{count:'exact'}).eq('published',true).order('updated_at',{ascending:false}).limit(1);
    return error?json({error:'Could not check promotions.'},503):json({version:String(count||0)+':'+(data?.[0]?.updated_at||'')});
  }
  if(x.action==='list'){
    const offset=typeof x.offset==='number'&&Number.isSafeInteger(x.offset)&&x.offset>=0?x.offset:0;
    const {data,error}=await db.from('service_promotions').select('id,content,updated_at').eq('published',true).order('updated_at',{ascending:false}).order('id').range(offset,offset+19);
    return error?json({error:'Could not load promotions.'},503):json({promotions:data,nextOffset:data?.length===20?offset+20:null});
  }
  if(x.action!=='save'||!equal(typeof x.adminKey==='string'?x.adminKey:'',Deno.env.get('PORTAL_ADMIN_KEY')||''))return json({error:'Staff authorization required.'},401);
  const id=typeof x.id==='string'?x.id:'';
  if(!uuid.test(id)||typeof x.published!=='boolean'||!x.content||typeof x.content!=='object'||Array.isArray(x.content))return json({error:'Invalid promotion.'},400);
  const c=x.content as Record<string,unknown>,str=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';
  const appearance=c.appearance&&typeof c.appearance==='object'?c.appearance as Record<string,unknown>:{};
  const color=(v:unknown,f:string)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:f;
  const image=str(c.image,1500000);const content={title:str(c.title,100),service:str(c.service,100),description:str(c.description,1200),device:str(c.device,100),cta:str(c.cta,60),business:str(c.business,100),whatsapp:(str(c.whatsapp,20).replace(/\D/g,'')).slice(0,15),image:/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(image)||/^https:\/\/(upload\.wikimedia\.org|commons\.wikimedia\.org)\//i.test(image)?image:'',imageCredit:str(c.imageCredit,300),supportedModels:Array.isArray(c.supportedModels)?c.supportedModels.slice(0,300).map(v=>str(v,100)).filter(Boolean):[],appearance:{primary:color(appearance.primary,'#17633f'),accent:color(appearance.accent,'#42d98a'),font:str(appearance.font,30),layout:str(appearance.layout,30),effect:str(appearance.effect,30),position:str(appearance.position,30)}};
  Object.assign(content.appearance,{
    motion:['float','tilt','orbit','pulse'].includes(str(appearance.motion,30))?str(appearance.motion,30):'tilt',
    speed:['calm','normal','playful'].includes(str(appearance.speed,30))?str(appearance.speed,30):'normal'
  });
  if(!content.title||!content.service||JSON.stringify(content).length>2000000)return json({error:'Add a service and a valid headline.'},400);
  const {error}=await db.from('service_promotions').upsert({id,content,published:x.published,updated_at:new Date().toISOString()});
  return error?json({error:'Could not publish the promotion.'},503):json({ok:true});
});

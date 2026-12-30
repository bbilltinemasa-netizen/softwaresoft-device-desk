import { createClient } from 'npm:@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey, content-type, authorization, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
function equal(a:string,b:string){if(!a||!b||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(req.method!=='POST')return json({error:'Use POST.'},405);
  if(Number(req.headers.get('content-length')||0)>2100000)return json({error:'Promotion is too large.'},413);
  let x:Record<string,unknown>;try{x=await req.json()}catch{return json({error:'Invalid request.'},400)}
  if(!x||typeof x!=='object'||Array.isArray(x))return json({error:'Invalid request.'},400);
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

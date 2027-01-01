import { createClient } from 'npm:@supabase/supabase-js@2';
const cors = {
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{
  status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}
});
async function hash(value:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
}
const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(req.method!=='POST')return json({error:'Use POST.'},405);
  if(Number(req.headers.get('content-length')||0)>12000)return json({error:'Request too large.'},413);
  let body:any;
  try{
    const reader=req.body?.getReader();if(!reader)throw Error();
    const chunks:Uint8Array[]=[];let length=0;
    while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;
      if(length>12000){await reader.cancel();return json({error:'Request too large.'},413)}chunks.push(part.value)}
    const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
    body=JSON.parse(new TextDecoder().decode(bytes));
  }catch{return json({error:'Invalid request.'},400)}
  if(!body||typeof body!=='object'||Array.isArray(body)||!/^[a-f0-9]{64}$/.test(clean(body.token,64))||body.token.length!==64)
    return json({error:'Invalid or unavailable private link.'},403);
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!key)return json({error:'Service unavailable.'},503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:link,error}=await db.from('remote_service_links').select('id,label,enabled').eq('token_hash',await hash(body.token)).maybeSingle();
  if(error)return json({error:'Service unavailable.'},503);
  if(!link?.enabled)return json({error:'Invalid or unavailable private link.'},403);
  if(body.action==='view'){
    const {data:requests,error:readError}=await db.from('remote_service_requests')
      .select('id,brand,model,details,status,response,created_at,updated_at').eq('link_id',link.id).order('created_at',{ascending:false}).limit(100);
    if(readError)return json({error:'Could not load requests.'},503);
    return json({label:link.label,requests});
  }
  if(body.action==='request'){
    const brand=clean(body.brand,80),model=clean(body.model,120),details=clean(body.details,1200);
    if(!brand||!model||!details)return json({error:'Enter the brand, model and service details.'},400);
    // Limit new requests per private link to reduce accidental repeated submissions.
    const {count,error:countError}=await db.from('remote_service_requests').select('id',{count:'exact',head:true})
      .eq('link_id',link.id).gte('created_at',new Date(Date.now()-3600000).toISOString());
    if(countError)return json({error:'Could not check request limits.'},503);
    if((count||0)>=10)return json({error:'Request limit reached. Please contact the desk.'},429);
    const {error:insertError}=await db.from('remote_service_requests').insert({link_id:link.id,brand,model,details});
    return insertError?json({error:'Could not submit request.'},503):json({ok:true});
  }
  return json({error:'Unknown action.'},400);
});

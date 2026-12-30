import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
async function hash(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...bytes].map(b => b.toString(16).padStart(2,'0')).join('');
}
async function matches(a: string, b: string) {
  if (!a || !b) return false;
  const x=await hash(a), y=await hash(b);
  let difference=0;
  for(let i=0;i<x.length;i++) difference |= x.charCodeAt(i)^y.charCodeAt(i);
  return difference===0;
}
Deno.serve(async req => {
  if(req.method==='OPTIONS') return new Response('ok',{headers:cors});
  if(req.method!=='POST'&&req.method!=='GET') return json({error:'Use GET or POST.'},405);
  const url=Deno.env.get('SUPABASE_URL'), service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const secret=Deno.env.get('PORTAL_ADMIN_KEY');
  if(!url||!service||!secret) return json({error:'Administrator setup is unavailable.'},503);
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  if(req.method==='GET'){
    const {data:owner,error}=await db.from('staff_members').select('user_id').eq('role','owner').maybeSingle();
    return error?json({error:'Could not check administrator setup.'},503):json({setupAvailable:!owner});
  }
  const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim().slice(0,128);
  const {data:allowed,error:limitError}=await db.rpc('allow_admin_setup',{p_client:await hash(ip)});
  if(limitError) return json({error:'Administrator setup is unavailable.'},503);
  if(!allowed) return json({error:'Too many attempts. Try again in a minute.'},429);
  const reader=req.body?.getReader();
  if(!reader) return json({error:'Invalid request.'},400);
  const chunks:Uint8Array[]=[];let size=0;
  while(true){
    const {done,value}=await reader.read();if(done) break;
    size+=value.length;if(size>4096){await reader.cancel();return json({error:'Invalid request.'},400)}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  let input:any;try{input=JSON.parse(new TextDecoder().decode(bytes))}catch{return json({error:'Invalid request.'},400)}
  const key=typeof input?.setupKey==='string'?input.setupKey.trim():'';
  const password=typeof input?.password==='string'?input.password:'';
  if(key.length>256||!await matches(key,secret)) return json({error:'The setup key is incorrect.'},403);
  if(password.length<12||password.length>128) return json({error:'Use a password of 12–128 characters.'},400);
  const {data:owner,error:ownerError}=await db.from('staff_members').select('user_id').eq('role','owner').maybeSingle();
  if(ownerError) return json({error:'Could not check administrator setup.'},503);
  if(owner) return json({error:'An administrator is already set up. Sign in with the existing password.'},409);
  const {data:created,error}=await db.auth.admin.createUser({
    email:'main-admin@staff.device-desk.invalid',password,email_confirm:true
  });
  if(error||!created.user) return json({error:'The administrator login already exists or could not be created. Try signing in.'},409);
  return json({ok:true});
});

import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const permissions = ['jobs','client-section','invoices','promotions','business','inventory','backup'];
const tokenPattern = /^[a-f0-9]{64}$/;
const str = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0,max) : '';
async function hash(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...bytes].map(b => b.toString(16).padStart(2,'0')).join('');
}
async function sameSecret(a: string, b: string) {
  if (!a || !b) return false;
  const x = await hash(a), y = await hash(b);
  let d = 0; for (let i=0;i<x.length;i++) d |= x.charCodeAt(i)^y.charCodeAt(i);
  return d===0;
}
function canonical(v: any): string {
  if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
  if (v && typeof v==='object') return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return JSON.stringify(v) ?? 'null';
}
function validSnapshot(v: any) {
  if (!v || v.version!==1 || !v.settings || typeof v.settings!=='object' || Array.isArray(v.settings)) return false;
  if (Object.keys(v.settings).some(k=>!['business','businessWhatsApp','currency'].includes(k))) return false;
  return ['jobs','parts','invoices','promos'].every(k=>Array.isArray(v[k]) && v[k].length<=10000 &&
    v[k].every((r:any)=>r && typeof r.id==='string' && r.id.length>0 && r.id.length<=128) &&
    new Set(v[k].map((r:any)=>r.id)).size===v[k].length);
}
function section(v: any, key: string) {
  if (key==='settings') return v?.settings || {};
  return [...(v?.[key]||[])].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
}
function code() {
  const a=new Uint32Array(1); crypto.getRandomValues(a);
  return String(a[0] % 100000000).padStart(8,'0');
}
async function readInput(req: Request) {
  const limit=24*1024*1024, reader=req.body?.getReader();
  if (!reader) throw Error('Missing request.');
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
    if(size>limit){await reader.cancel();throw Error('Workspace exceeds the 24 MB sync limit.')}chunks.push(value)}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  return JSON.parse(new TextDecoder().decode(bytes));
}
Deno.serve(async req => {
  if(req.method==='OPTIONS') return new Response('ok',{headers:cors});
  if(req.method!=='POST') return json({error:'Use POST.'},405);
  const url=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!key)return json({error:'Workspace storage is unavailable.'},503);
  const bearer=req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if(!bearer)return json({error:'Staff sign-in required.'},401);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authError}=await db.auth.getUser(bearer);
  if(authError||!auth.user||auth.user.is_anonymous||!auth.user.email_confirmed_at)return json({error:'Staff sign-in required.'},401);
  let input:any;try{input=await readInput(req)}catch(e){return json({error:e instanceof Error?e.message:'Invalid request.'},400)}
  if(!input||typeof input!=='object'||Array.isArray(input)||!tokenPattern.test(str(input.deviceToken,64)))
    return json({error:'Invalid device identity.'},400);
  const deviceHash=await hash(input.deviceToken), userId=auth.user.id;
  const {data:member,error:memberError}=await db.from('staff_members').select('user_id,username,role').eq('user_id',userId).maybeSingle();
  if(memberError)return json({error:'Could not check staff membership.'},503);
  let {data:device,error:deviceError}=await db.from('staff_devices').select('id,user_id,name,status,approval_code,expires_at,permissions,last_seen_at').eq('token_hash',deviceHash).maybeSingle();
  if(deviceError)return json({error:'Could not check this device.'},503);
  if(device&&device.user_id!==userId)return json({error:'This device belongs to another login.'},403);
  if(input.action==='me'){
    if(member?.role==='owner'&&!device){
      const {data:enrolled,error}=await db.rpc('enroll_first_desk_owner_device',{
        p_user:userId,p_hash:deviceHash,p_name:'First administrator device'
      });
      if(error)return json({error:'Could not check administrator device setup.'},503);
      if(enrolled){
        const result=await db.from('staff_devices').select('id,user_id,name,status,approval_code,expires_at,permissions,last_seen_at').eq('token_hash',deviceHash).maybeSingle();
        if(result.error||!result.data)return json({error:'Could not verify administrator device.'},503);
        device=result.data;
      }
    }
    if(!member){
      const {data:owner,error}=await db.from('staff_members').select('user_id').eq('role','owner').maybeSingle();
      return error?json({error:'Could not check administrator setup.'},503):json({state:'unregistered',ownerExists:!!owner});
    }
    const state=device?.status==='pending'&&(!device.expires_at||Date.parse(device.expires_at)<=Date.now())?'expired':device?.status||'new-device';
    if(device&&Date.now()-Date.parse(device.last_seen_at)>300000)
      await db.from('staff_devices').update({last_seen_at:new Date().toISOString()}).eq('id',device.id);
    return json({state,role:member.role,username:member.username,deviceId:device?.id||null,
      code:device?.status==='pending'?device.approval_code:null,expiresAt:device?.expires_at,
      permissions:device?.status==='approved'?(member.role==='owner'?permissions:device.permissions):[]});
  }
  if(input.action==='claim-owner'){
    if(member||!await sameSecret(str(input.adminKey,256),Deno.env.get('PORTAL_ADMIN_KEY')||''))
      return json({error:'Administrator setup key is incorrect or already used.'},403);
    const {data,error}=await db.rpc('claim_device_desk_owner',{p_user:userId,p_hash:deviceHash,p_name:str(input.deviceName,80)||'Main administrator device'});
    return error||!data?json({error:'Administrator has already been assigned or setup failed.'},409):json({ok:true});
  }
  if(input.action==='recover-owner'){
    if(member?.role!=='owner'||!await sameSecret(str(input.adminKey,256),Deno.env.get('PORTAL_ADMIN_KEY')||''))
      return json({error:'Administrator recovery could not be verified.'},403);
    const values={user_id:userId,token_hash:deviceHash,name:str(input.deviceName,80)||'Administrator device',
      status:'approved',approval_code:null,expires_at:null,permissions};
    const result=device?await db.from('staff_devices').update(values).eq('id',device.id):await db.from('staff_devices').insert(values);
    return result.error?json({error:'Could not restore administrator access.'},503):json({ok:true});
  }
  if(!member)return json({error:'Ask the main administrator to create your staff login.'},403);
  if(input.action==='request-device'){
    if(device?.status==='approved')return json({ok:true});
    if(device?.status==='pending'&&device.expires_at&&Date.parse(device.expires_at)>Date.now())return json({ok:true});
    const values={user_id:userId,token_hash:deviceHash,name:str(input.deviceName,80)||'Staff device',
      status:'pending',approval_code:code(),expires_at:new Date(Date.now()+86400000).toISOString(),permissions:[]};
    const result=device?await db.from('staff_devices').update(values).eq('id',device.id):await db.from('staff_devices').insert(values);
    return result.error?json({error:'Could not request device approval. Try again.'},409):json({ok:true});
  }
  if(!device||device.status!=='approved')return json({error:'Administrator approval is required for this device.'},403);
  const owner=member.role==='owner', grants=owner?permissions:device.permissions||[];
  const can=(p:string)=>owner||grants.includes(p);
  if(input.action==='update-admin-login'){
    if(!owner)return json({error:'Main administrator permission required.'},403);
    const current=typeof input.currentPassword==='string'?input.currentPassword:'';
    const password=typeof input.newPassword==='string'?input.newPassword:'';
    const username=str(input.username,40).toLowerCase();
    if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)||current.length>128||
      (password&&(password.length<12||password.length>128)))
      return json({error:'Use a 3–40 character username and a password of 12–128 characters.'},400);
    if(username===member.username&&!password)return json({error:'Enter a new username or password.'},400);
    if(auth.user.email!==member.username+'@staff.device-desk.invalid')
      return json({error:'This account uses email sign-in. Contact support to change its username.'},409);
    const anon=Deno.env.get('SUPABASE_ANON_KEY');
    if(!anon)return json({error:'Password verification is unavailable.'},503);
    const verifier=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:verified,error:verifyError}=await verifier.auth.signInWithPassword({email:auth.user.email,password:current});
    if(verifyError||verified.user?.id!==userId)return json({error:'Current password is incorrect.'},403);
    await verifier.auth.signOut({scope:'local'}).catch(()=>{});
    const oldUsername=member.username,renaming=username!==oldUsername;
    if(renaming){
      const {data:changed,error}=await db.from('staff_members').update({username}).eq('user_id',userId).eq('username',oldUsername).select('user_id').maybeSingle();
      if(error||!changed)return json({error:'That username is unavailable. Choose another.'},409);
    }
    const changes: {email?:string,email_confirm?:boolean,password?:string}={};
    if(renaming){changes.email=username+'@staff.device-desk.invalid';changes.email_confirm=true}
    if(password)changes.password=password;
    const {error:updateError}=await db.auth.admin.updateUserById(userId,changes);
    if(updateError){
      if(renaming)await db.from('staff_members').update({username:oldUsername}).eq('user_id',userId).eq('username',username);
      return json({error:'Could not update the login. Check that the username is available and try again.'},409);
    }
    return json({ok:true,username});
  }
  if(input.action==='list-access'){
    if(!owner)return json({error:'Main administrator permission required.'},403);
    const {data:members,error:merr}=await db.from('staff_members').select('user_id,username,role');
    const {data:devices,error:derr}=await db.from('staff_devices').select('id,user_id,name,status,approval_code,expires_at,permissions,created_at,last_seen_at').order('created_at',{ascending:false});
    return merr||derr?json({error:'Could not list staff access.'},503):json({members,devices});
  }
  if(input.action==='create-staff'){
    if(!owner)return json({error:'Main administrator permission required.'},403);
    const username=str(input.username,40).toLowerCase(), password=typeof input.password==='string'?input.password:'';
    if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)||username==='main-admin'||password.length<12||password.length>128)
      return json({error:'Use a unique username and a password of 12–128 characters.'},400);
    const {data:created,error}=await db.auth.admin.createUser({email:username+'@staff.device-desk.invalid',password,email_confirm:true});
    if(error||!created.user)return json({error:'Could not create this login. The username may already exist.'},400);
    const {error:insertError}=await db.from('staff_members').insert({user_id:created.user.id,username,role:'staff'});
    if(insertError){await db.auth.admin.deleteUser(created.user.id);return json({error:'Could not register this staff login.'},409)}
    return json({ok:true});
  }
  if(input.action==='reset-staff-password'){
    if(!owner)return json({error:'Main administrator permission required.'},403);
    const id=str(input.userId,36), password=typeof input.password==='string'?input.password:'';
    if(!/^[0-9a-f-]{36}$/i.test(id)||password.length<12||password.length>128)
      return json({error:'Invalid staff login or password.'},400);
    const {data:target}=await db.from('staff_members').select('role').eq('user_id',id).maybeSingle();
    if(target?.role!=='staff')return json({error:'Only staff passwords can be reset here.'},403);
    const {error}=await db.auth.admin.updateUserById(id,{password});
    if(error)return json({error:'Could not reset this password.'},400);
    const {error:revokeError}=await db.from('staff_devices').update({status:'revoked',approval_code:null,permissions:[]}).eq('user_id',id);
    return revokeError?json({error:'Password changed, but device revocation failed. Revoke the devices manually.'},503):json({ok:true});
  }
  if(input.action==='approve-device'||input.action==='update-device'||input.action==='revoke-device'){
    if(!owner)return json({error:'Main administrator permission required.'},403);
    const selected=Array.isArray(input.permissions)?input.permissions.filter((p:unknown)=>typeof p==='string'&&permissions.includes(p)):[];
    let query=db.from('staff_devices').update(input.action==='revoke-device'?
      {status:'revoked',approval_code:null,permissions:[]}:
      {status:'approved',approval_code:null,expires_at:null,permissions:[...new Set(selected)]});
    if(input.action==='approve-device'){
      const approval=str(input.code,8);
      if(!/^\d{8}$/.test(approval))return json({error:'Enter the 8-digit device code.'},400);
      query=query.eq('approval_code',approval).eq('status','pending').gt('expires_at',new Date().toISOString());
    }else{
      const id=str(input.deviceId,36);
      if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:'Invalid device.'},400);
      const {data:target}=await db.from('staff_devices').select('user_id').eq('id',id).maybeSingle();
      if(!target||id===device.id)return json({error:'The current administrator device cannot be changed here.'},403);
      query=query.eq('id',id);
    }
    const {data,error}=await query.select('id').maybeSingle();
    return error||!data?json({error:'Device code expired or device was not found.'},404):json({ok:true});
  }
  if(input.action==='portal-sync'||input.action==='promotion-action'){
    const portal=input.action==='portal-sync', body=input.body;
    if(!can(portal?'client-section':'promotions')||(portal&&!can('jobs')))return json({error:'Administrator permission required for this action.'},403);
    if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Invalid request.'},400);
    if(portal&&!owner){
      if(body.enabled!==true)return json({error:'Only the administrator can change client access.'},403);
      const {data:workspace,error}=await db.from('staff_workspaces').select('snapshot').eq('id','main').maybeSingle();
      if(error)return json({error:'Could not check client authorization.'},503);
      if(!workspace?.snapshot?.jobs?.some((job:any)=>job.clientViewEnabled===true&&job.clientPortalToken===body.token))
        return json({error:'The administrator must authorize this client link first.'},403);
    }
    if(portal&&body.action!=='sync')return json({error:'Invalid portal action.'},400);
    if(!portal&&!['save','import-image'].includes(body.action))return json({error:'Invalid promotion action.'},400);
    const adminKey=Deno.env.get('PORTAL_ADMIN_KEY');
    if(!adminKey)return json({error:'Service configuration is unavailable.'},503);
    const response=await fetch(url+'/functions/v1/'+(portal?'client-portal':'service-promotions'),{
      method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},
      body:JSON.stringify({...body,adminKey})
    });
    const result=await response.json().catch(()=>({error:'Service request failed.'}));
    return json(result,response.status);
  }
  if(typeof input.action==='string'&&input.action.startsWith('remote-')){
    if(!can('client-section'))return json({error:'Client section permission required.'},403);
    if(input.action==='remote-list'){
      const [links,requests]=await Promise.all([
        db.from('remote_service_links').select('id,label,enabled,views,created_at').order('created_at',{ascending:false}).limit(200),
        db.from('remote_service_requests').select('id,link_id,brand,model,details,status,response,created_at,updated_at').order('created_at',{ascending:false}).limit(500)
      ]);
      if(links.error||requests.error)return json({error:'Remote services are not configured yet.'},503);
      return json({links:links.data,requests:requests.data});
    }
    if(!owner)return json({error:'Main administrator permission required.'},403);
    if(input.action==='remote-create-link'){
      const label=str(input.label,100);
      if(!label)return json({error:'Enter a client or reference name.'},400);
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      const token=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
      const {data,error}=await db.from('remote_service_links').insert({label,token_hash:await hash(token)}).select('id').single();
      return error?json({error:'Could not create the private link.'},503):json({id:data.id,token});
    }
    if(input.action==='remote-revoke-link'){
      const id=str(input.id,36);
      if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:'Invalid link.'},400);
      const {data,error}=await db.from('remote_service_links').update({enabled:false}).eq('id',id).select('id').maybeSingle();
      return error||!data?json({error:'Could not revoke this link.'},404):json({ok:true});
    }
    if(input.action==='remote-decision'){
      const id=str(input.id,36),status=str(input.status,30),response=str(input.response,1200);
      if(!/^[0-9a-f-]{36}$/i.test(id)||!['Approved','Declined','Completed','Awaiting review'].includes(status))
        return json({error:'Invalid decision.'},400);
      if(status==='Declined'&&!response)return json({error:'Enter a reason for declining.'},400);
      const {data,error}=await db.from('remote_service_requests').update({status,response,updated_at:new Date().toISOString()}).eq('id',id).select('id').maybeSingle();
      return error||!data?json({error:'Could not update this request.'},404):json({ok:true});
    }
    return json({error:'Unknown remote service action.'},400);
  }
  if(input.action==='read'){
    const {data,error}=await db.from('staff_workspaces').select('version,snapshot').eq('id','main').maybeSingle();
    if(error)return json({error:'Could not read the workspace.'},503);
    if(data?.snapshot&&!can('client-section')){
      data.snapshot=structuredClone(data.snapshot);
      for(const job of data.snapshot.jobs||[])for(const field of ['clientPortalToken','clientViewEnabled','clientViewViews','clientViewLastViewedAt'])delete job[field];
    }
    return json(data||{version:0,snapshot:null});
  }
  if(input.action!=='write'||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||!validSnapshot(input.snapshot))
    return json({error:'Invalid workspace update.'},400);
  const expected=input.expectedVersion;
  if(!owner){
    const {data:current,error}=await db.from('staff_workspaces').select('version,snapshot').eq('id','main').maybeSingle();
    if(error)return json({error:'Could not check client access.'},503);
    if((current?.version||0)!==expected)return json({error:'Workspace changed. Retry sync.'},409);
    const fields=['clientPortalToken','clientViewEnabled','clientViewViews','clientViewLastViewedAt'];
    const original=new Map<string,any>((current?.snapshot?.jobs||[]).map((job:any)=>[job.id,job]));
    const incoming=new Set<string>(input.snapshot.jobs.map((job:any)=>job.id));
    for(const [id,job] of original)if(!incoming.has(id)&&job.clientPortalToken)
      return json({error:'Client section permission is required to remove a linked job.'},403);
    for(const job of input.snapshot.jobs){
      const previous=original.get(job.id);
      for(const field of fields){
        if(job[field]!==undefined&&job[field]!==previous?.[field]&&!(field==='clientViewEnabled'&&job[field]===false)&&!(field==='clientViewViews'&&job[field]===0))
          return json({error:'Client section permission is required to change client access.'},403);
        if(previous&&previous[field]!==undefined)job[field]=previous[field];else delete job[field];
      }
    }
  }
  if(!owner){
    const {data:current,error}=await db.from('staff_workspaces').select('version,snapshot').eq('id','main').maybeSingle();
    if(error)return json({error:'Could not check workspace permissions.'},503);
    if(!current||current.version!==expected)return json({error:'Workspace changed. Retry sync.'},409);
    for(const [field,permission] of [['jobs','jobs'],['parts','inventory'],['invoices','invoices'],['promos','promotions'],['settings','business']])
      if(!can(permission)&&canonical(section(current.snapshot,field))!==canonical(section(input.snapshot,field)))
        return json({error:'Administrator permission required for '+permission+'.'},403);
  }
  const next=expected+1,row={id:'main',version:next,snapshot:input.snapshot,updated_at:new Date().toISOString()};
  if(expected===0){
    const {error}=await db.from('staff_workspaces').insert(row);
    if(error?.code==='23505')return json({error:'Workspace changed. Retry sync.'},409);
    if(error)return json({error:'Could not create the workspace.'},503);
  }else{
    const {data,error}=await db.from('staff_workspaces').update(row).eq('id','main').eq('version',expected).select('version').maybeSingle();
    if(error)return json({error:'Could not save the workspace.'},503);
    if(!data)return json({error:'Workspace changed. Retry sync.'},409);
  }
  return json({version:next});
});

create or replace function public.register_provisioned_desk_owner(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(731904281);
  if exists(select 1 from public.staff_members where role='owner') then return false; end if;
  insert into public.staff_members(user_id,username,role) values(p_user,'main-admin','owner');
  return true;
end;
$$;
revoke all on function public.register_provisioned_desk_owner(uuid) from public, anon, authenticated;
grant execute on function public.register_provisioned_desk_owner(uuid) to service_role;

create or replace function public.enroll_first_desk_owner_device(p_user uuid,p_hash text,p_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(731904281);
  if p_hash !~ '^[a-f0-9]{64}$' or
     not exists(select 1 from public.staff_members where user_id=p_user and role='owner') or
     exists(select 1 from public.staff_devices where user_id=p_user) then return false; end if;
  insert into public.staff_devices(user_id,token_hash,name,status,permissions)
    values(p_user,p_hash,left(p_name,80),'approved',array['jobs','invoices','promotions','business','inventory','backup']);
  return true;
end;
$$;
revoke all on function public.enroll_first_desk_owner_device(uuid,text,text) from public, anon, authenticated;
grant execute on function public.enroll_first_desk_owner_device(uuid,text,text) to service_role;

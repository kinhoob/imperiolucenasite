-- Preserve the allowlist and require aal2 for accounts with an enrolled factor.
create function private.admin_mfa_ok()
returns boolean language sql security definer stable set search_path = '' as $$
  select auth.uid() is not null and (
    coalesce(auth.jwt()->>'aal' = 'aal2', false)
    or not exists (
      select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'
    )
  )
$$;
revoke all on function private.admin_mfa_ok() from public, anon, authenticated, service_role;
grant execute on function private.admin_mfa_ok() to authenticated;

do $migration$
declare prior text;
begin
  select rtrim(btrim(prosrc), E'; \n\r\t') into strict prior
  from pg_proc where oid='public.is_admin()'::regprocedure and not prosecdef
    and prolang=(select oid from pg_language where lanname='sql');
  if prior !~* '^\s*select\s+' or position(';' in prior)>0 then
    raise exception 'Definição de is_admin diferente da esperada';
  end if;
  execute format(
    'create or replace function public.is_admin() returns boolean language sql stable security invoker set search_path = %L as %L',
    '', 'select case when auth.uid() is null then false else coalesce((' || prior || E'\n), false) and private.admin_mfa_ok() end'
  );
end;
$migration$;

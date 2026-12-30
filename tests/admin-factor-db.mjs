import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const db=new PGlite();
const id='00000000-0000-0000-0000-000000000077';
const other='00000000-0000-0000-0000-000000000088';
try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema private;create schema auth;
  grant usage on schema private,auth to authenticated;
  create function auth.jwt() returns jsonb language sql as $$select current_setting('fixture.jwt',true)::jsonb$$;
  create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
  create table auth.mfa_factors(user_id uuid,status text);
  create function public.is_admin() returns boolean language sql stable as $$select auth.uid()='${id}'::uuid$$;
  create table protected(id int);
  insert into protected values (1);
  alter table protected enable row level security;
  grant select on protected to authenticated;
  create policy panel_access on protected to authenticated using(public.is_admin());`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261230215050_require_completed_admin_mfa.sql',import.meta.url),'utf8'));
  const read=async (sub,aal,expected)=>{
    await db.exec('set role authenticated');
    await db.query("select set_config('fixture.jwt',$1,false)",[JSON.stringify({sub,aal})]);
    assert.equal((await db.query('select * from protected')).rows.length,expected);
    await db.exec('reset role');
  };
  await read(id,'aal1',1);
  await db.query('insert into auth.mfa_factors values($1,$2)',[id,'unverified']);
  await read(id,'aal1',1);
  await db.exec("update auth.mfa_factors set status='verified'");
  await read(id,'aal1',0);
  await read(id,'aal2',1);
  await read(other,'aal2',0);
  console.log('MFA: contas sem fator e cadastro pendente preservados; fator verificado exige AAL2; não administrador bloqueado.');
}finally{await db.close()}

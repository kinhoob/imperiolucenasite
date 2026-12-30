import test from 'node:test';
import assert from 'node:assert/strict';

// No real users, network or project credentials.
test('store API scopes anonymous operations and preserves user sessions', async()=>{
  let handler;
  const previous=globalThis.fetch, calls=[];
  globalThis.Deno={serve(fn){handler=fn},env:{get(k){return {SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_fixture"}'}[k]}}};
  globalThis.fetch=async(url,options)=>{calls.push([url,options]);return Response.json(url.endsWith('/rpc/is_admin')?new Headers(options.headers).get('authorization')!=='Bearer test.denied.token':[])};
  try{
    await import('../supabase/functions/store-api/index.ts');
    const call=(path,method='GET',headers={},body?:BodyInit)=>handler(new Request('https://fixture.invalid/functions/v1/store-api/'+path,{
      method,body,headers:{origin:'https://imperiolucenacessorios.com.br',...headers}
    }));
    assert.equal((await call('rest/v1/products','GET',{origin:'https://fixture.invalid'})).status,403);
    assert.equal((await call('rest/v1/orders')).status,403);
    assert.equal((await call('rest/v1/products','DELETE')).status,403);
    assert.equal((await call('rest/v1/rpc/confirm_order','POST')).status,403);
    assert.equal((await call('auth/v1/signup','POST')).status,403);
    assert.equal(calls.length,0);
    const res=await call('rest/v1/products');
    assert.equal(res.headers.has('apikey'),false);
    assert.equal(calls[0][1].headers.get('apikey'),'sb_publishable_fixture');
    assert.match(calls[0][0],/active=eq.true/);
    const session={authorization:'Bearer test.fixture.token'};
    for(const rpc of ['quote_wholesale_cart','place_order','place_order_with_quote']){
      assert.equal((await call('rest/v1/rpc/'+rpc,'POST')).status,200);
    }
    assert.equal((await call('auth/v1/token?grant_type=password','POST')).status,200);
    assert.equal((await call('rest/v1/orders','GET',{authorization:'Bearer test.denied.token'})).status,403);
    assert.match(calls.at(-1)[0],/rpc\/is_admin$/);
    assert.equal((await call('rest/v1/orders','GET',session)).status,200);
    assert.equal(calls.at(-1)[1].headers.get('authorization'),session.authorization);
    const path='storage/v1/object/produtos/fotos/123-abc.jpg';
    const jpeg=new Uint8Array([255,216,255]);
    assert.equal((await call(path,'POST',session,'bad')).status,415);
    assert.equal((await call(path,'POST',{...session,'Content-Type':'image/jpeg'},jpeg)).status,200);
    assert.equal((await call('auth/v1/factors','POST',session,'{}')).status,200);
    assert.equal((await call('auth/v1/factors/00000000-0000-0000-0000-000000000011/challenge','POST',session,'{}')).status,200);
    assert.equal((await call(path,'POST',{...session,'Content-Type':'image/jpeg'},jpeg)).status,200);
    assert.equal(calls.at(-1)[1].headers.get('x-upsert'),'false');
    const passwordHeaders={...session,'Content-Type':'application/json'};
    const shortPassword=await call('auth/v1/user','PUT',passwordHeaders,JSON.stringify({password:'curta123'}));
    assert.equal(shortPassword.status,400);
    assert.match((await shortPassword.json()).message,/15 caracteres/);
    assert.equal((await call('auth/v1/user','PUT',passwordHeaders,JSON.stringify({password:'Frase de teste com 15+'}))).status,200);
    const controller=new AbortController();
    controller.abort();
    assert.equal((await handler(new Request('https://fixture.invalid/functions/v1/store-api/rest/v1/products',{
      signal:controller.signal,headers:{origin:'https://imperiolucenacessorios.com.br'}
    }))).status,499);
    for(let i=0;i<9;i++)assert.equal((await call('auth/v1/token?grant_type=password','POST')).status,200);
    const limited=await call('auth/v1/token?grant_type=password','POST');
    assert.equal(limited.status,429);
    assert.ok(Number(limited.headers.get('retry-after'))>0);
  } finally{globalThis.fetch=previous;delete globalThis.Deno}
});

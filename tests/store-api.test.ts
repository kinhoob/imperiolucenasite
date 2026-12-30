import test from 'node:test';
import assert from 'node:assert/strict';

// No real users, network or project credentials.
test('store API scopes anonymous operations and preserves user sessions', async()=>{
  let handler;
  const previous=globalThis.fetch, calls=[];
  globalThis.Deno={serve(fn){handler=fn},env:{get(k){return {SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_fixture"}'}[k]}}};
  globalThis.fetch=async(url,options)=>{calls.push([url,options]);return Response.json([])};
  try{
    await import('../supabase/functions/store-api/index.ts');
    const call=(path,method='GET',headers={})=>handler(new Request('https://fixture.invalid/functions/v1/store-api/'+path,{
      method,headers:{origin:'https://imperiolucenacessorios.com.br',...headers}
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
    assert.equal((await call('rest/v1/orders','GET',session)).status,200);
    assert.equal(calls.at(-1)[1].headers.get('authorization'),session.authorization);
    assert.equal((await call('storage/v1/object/produtos/fotos/123-abc.jpg','POST',session)).status,200);
    assert.equal(calls.at(-1)[1].headers.get('x-upsert'),'false');
  } finally{globalThis.fetch=previous;delete globalThis.Deno}
});

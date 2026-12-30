/* Somente o endereço público. O SDK usa o transporte da loja em todas as chamadas. */
(function(){
  'use strict';
  const url='https://ccuzmxllrhbudhabtdow.supabase.co';
  const marker='store-api';
  async function transport(input,init){
    const request=new Request(input,init);
    const target=new URL(request.url);
    if(target.origin!==url)throw new Error('Destino inválido');
    const headers=new Headers();
    for(const name of ['accept','content-type','prefer','range','x-upsert','x-supabase-api-version']){
      if(request.headers.has(name))headers.set(name,request.headers.get(name));
    }
    const auth=request.headers.get('authorization');
    if(auth&&auth!=='Bearer '+marker)headers.set('authorization',auth);
    const method=request.method;
    const body=request.body?await request.arrayBuffer():undefined;
    return fetch(url+'/functions/v1/store-api'+target.pathname+target.search,{
      method,headers,body,signal:request.signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'
    });
  }
  window.ILSB=Object.freeze({url,createClient(){
    return window.supabase.createClient(url,marker,{global:{fetch:transport}});
  }});
})();

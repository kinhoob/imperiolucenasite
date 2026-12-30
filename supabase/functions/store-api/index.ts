// Public shop API. No service-role credentials. Auth and RLS remain authoritative.
const site = 'https://imperiolucenacessorios.com.br';
const catalog = new Map([
  ['categories','select=*&order=sort.asc'],
  ['products','select=*&active=eq.true'],
  ['banners','select=*&active=eq.true&order=sort.asc'],
  ['settings','select=key,value&key=in.(store_name,whatsapp,instagram,preview_mode,show_featured,show_best,freight_estimate_enabled,wholesale_cart_rule,wholesale_notice_rule,announcement_messages)']
]);
const shopping = new Set(['quote_wholesale_cart','place_order','place_order_with_quote']);
const staff = new Set(['is_admin','inventory_valuation_rows','confirm_order','save_product_prices','save_product_with_cost','save_product_with_variants']);
const tables = new Map([
  ['categories',['GET','POST','PATCH','DELETE']],['products',['GET','PATCH','DELETE']],
  ['banners',['GET','POST','PATCH','DELETE']],['settings',['GET','POST']],
  ['orders',['GET','PATCH','DELETE']],['product_costs',['GET']],['product_wholesale_prices',['GET']]
]);
const cors = {
  'Access-Control-Allow-Origin':site, 'Vary':'Origin',
  'Access-Control-Allow-Headers':'authorization,content-type,prefer,accept,range,x-upsert,x-supabase-api-version',
  'Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Max-Age':'600','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
};
// Fixed windows per instance. Supabase Auth and the freight quota have separate limits.
const windowMs=60_000;
let windowStart=0;
const buckets=new Map<string,number>();
const budgetKey=crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign']);
async function retryAfter(req:Request,group:string,total:number,individual:number){
  const candidate=(req.headers.get('x-forwarded-for')||'').split(',').at(-1)?.trim()||'';
  const address=/^[a-f0-9.:]{3,45}$/i.test(candidate)?candidate:'unknown';
  const bytes=await crypto.subtle.sign('HMAC',await budgetKey,new TextEncoder().encode(address));
  const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  const now=Date.now(), start=Math.floor(now/windowMs)*windowMs;
  if(start!==windowStart){windowStart=start;buckets.clear()}
  const caller=group+':'+fingerprint;
  const used=buckets.get(group)||0, count=buckets.get(caller)||0;
  if(used>=total||count>=individual)return Math.ceil((start+windowMs-now)/1000);
  buckets.set(group,used+1);
  buckets.set(caller,count+1);
  return 0;
}
function fail(status:number,retry=0,message='Não foi possível concluir a operação.'){
  return Response.json({message},{status,headers:retry?{...cors,'Retry-After':String(retry),'Access-Control-Expose-Headers':'Retry-After'}:cors});
}
async function read(req:Request,limit:number,signal:AbortSignal){
  const reader=req.body?.getReader();
  if(!reader)return undefined;
  const cancel=()=>{void reader.cancel().catch(()=>{})};
  signal.addEventListener('abort',cancel,{once:true});
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      signal.throwIfAborted();
      if(done)return new Blob(chunks);
      size+=value.length;
      if(size>limit)throw Error();
      chunks.push(value);
    }
  }finally{signal.removeEventListener('abort',cancel);cancel()}
}
Deno.serve(async(req:Request)=>{
  if(req.headers.get('origin')!==site)return fail(403);
  if(req.method==='OPTIONS')return new Response(null,{headers:cors,status:204});
  const url=new URL(req.url),method=req.method;
  const path=url.pathname.replace(/^\/(?:functions\/v1\/)?store-api\//,'');
  const auth=req.headers.get('authorization')||'';
  // A bearer token is only forwarded. Its validity and role are checked upstream.
  const signed=/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth);
  if(auth&&!signed)return fail(401);
  const rpc=path.match(/^rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
  const table=path.match(/^rest\/v1\/([a-z_]+)$/)?.[1];
  const upload=/^storage\/v1\/object\/produtos\/fotos\/[0-9]+-[a-z0-9]{1,8}\.jpg$/.test(path);
  let query='',limit=65536;
  if(table&&method==='GET'&&!signed&&catalog.has(table)){
    query='?'+catalog.get(table);
  }else if(rpc&&method==='POST'&&(shopping.has(rpc)||(signed&&staff.has(rpc)))){
    if(staff.has(rpc))limit=524288;
  }else if(path==='auth/v1/token'&&method==='POST'&&['password','refresh_token'].includes(url.searchParams.get('grant_type')||'')){
    query='?grant_type='+url.searchParams.get('grant_type');
  }else if(signed&&method==='POST'&&/^auth\/v1\/factors\/[a-f0-9-]{36}\/(challenge|verify)$/i.test(path)){
    // Auth checks ownership and the challenge.
  }else if(signed&&method==='POST'&&path==='auth/v1/factors'){
    // Enrollment is restricted to administrators.
  }else if(signed&&path==='auth/v1/logout'&&method==='POST'){
    query=url.searchParams.get('scope')==='local'?'?scope=local':'';
  }else if(signed&&path==='auth/v1/user'&&['GET','PUT'].includes(method)){
    query='';
  }else if(signed&&table&&tables.get(table)?.includes(method)){
    query=url.search;
    if(['DELETE','PATCH'].includes(method)&&!url.searchParams.get('id')?.startsWith('eq.'))return fail(400);
    limit=524288;
  }else if(signed&&upload&&method==='POST'){
    limit=5*1024*1024;
  }else return fail(403);
  const isLogin=path==='auth/v1/token'&&url.searchParams.get('grant_type')==='password';
  const isCheckout=rpc==='place_order'||rpc==='place_order_with_quote';
  const needsAdmin=Boolean((table&&signed)||upload||(rpc&&staff.has(rpc)&&rpc!=='is_admin')||
    (path==='auth/v1/user'&&method==='PUT')||path==='auth/v1/factors');
  const group=isLogin?'login':isCheckout?'checkout':rpc==='quote_wholesale_cart'?'quote':signed?'account':'catalog';
  const limits:Record<string,[number,number]>={login:[60,10],checkout:[120,15],quote:[600,90],account:[600,120],catalog:[1200,240]};
  const retry=await retryAfter(req,group,...limits[group]);
  if(retry)return fail(429,retry);
  const signal=AbortSignal.any([req.signal,AbortSignal.timeout(20000)]);
  if(signal.aborted)return fail(499);
  const base=Deno.env.get('SUPABASE_URL');
  const keys=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}');
  const key=Object.values(keys).find((k): k is string=>typeof k==='string'&&k.startsWith('sb_publishable_'))||Deno.env.get('SUPABASE_ANON_KEY');
  if(!base||!key)return fail(503);
  const headers=new Headers({apikey:key});
  if(signed)headers.set('authorization',auth);
  for(const h of ['content-type','accept','prefer','range','x-supabase-api-version']){
    const v=req.headers.get(h);if(v)headers.set(h,v);
  }
  if(upload){
    headers.set('x-upsert','false');
  }
  let body;
  try{body=await read(req,limit,signal)}catch{return fail(req.signal.aborted?499:signal.aborted?504:413)}
  if(upload){
    let photo:Blob|undefined=body;
    const contentType=headers.get('content-type')||'';
    if(contentType.startsWith('multipart/form-data;')){
      try{
        const form=await new Response(body,{headers:{'Content-Type':contentType}}).formData();
        const file=form.get('');
        photo=file instanceof Blob&&file.type==='image/jpeg'?file:undefined;
      }catch{return fail(415)}
    }else if(contentType!=='image/jpeg')return fail(415);
    const signature=photo&&new Uint8Array(await photo.slice(0,3).arrayBuffer());
    if(!signature||signature[0]!==255||signature[1]!==216||signature[2]!==255)return fail(415);
    body=photo;
    headers.set('content-type','image/jpeg');
  }
  if(path==='auth/v1/user'&&method==='PUT'){
    try{
      const payload=JSON.parse(await body?.text()||'null');
      if(!payload||typeof payload!=='object'||Array.isArray(payload))return fail(400);
      if('password' in payload&&(typeof payload.password!=='string'||Array.from(payload.password).length<15)){
        return fail(400,0,'A senha precisa de ao menos 15 caracteres.');
      }
    }catch{return fail(400)}
  }
  try{
    if(needsAdmin){
      const check=await fetch(base+'/rest/v1/rpc/is_admin',{
        method:'POST',headers:{apikey:key,authorization:auth,'Content-Type':'application/json'},
        body:'{}',redirect:'error',signal
      });
      if(check.status>=500)return fail(502);
      if(!check.ok||await check.json()!==true)return fail(403);
    }
    const res=await fetch(base+'/'+path+query,{method,headers,body,redirect:'error',signal});
    const out=new Headers(cors);
    for(const h of ['content-type','content-range','retry-after']){
      const v=res.headers.get(h);if(v)out.set(h,v);
    }
    if(res.status>=500)return fail(502);
    return new Response(res.body,{status:res.status,headers:out});
  }catch{return fail(req.signal.aborted?499:signal.aborted?504:502)}
});

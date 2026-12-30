// Public shop API. No service-role credentials. Auth and RLS remain authoritative.
const site = 'https://imperiolucenacessorios.com.br';
const catalog = new Map([
  ['categories','select=*&order=sort.asc'],
  ['products','select=*&active=eq.true'],
  ['banners','select=*&active=eq.true&order=sort.asc'],
  ['settings','select=key,value&key=in.(store_name,whatsapp,instagram,preview_mode,show_featured,show_best,freight_estimate_enabled,wholesale_cart_rule,wholesale_notice_rule)']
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
function fail(status:number){
  return Response.json({message:'Não foi possível concluir a operação.'},{status,headers:cors});
}
async function read(req:Request,limit:number){
  const reader=req.body?.getReader();
  if(!reader)return undefined;
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)return new Blob(chunks);
      size+=value.length;
      if(size>limit)throw Error();
      chunks.push(value);
    }
  }finally{void reader.cancel().catch(()=>{});}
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
  const base=Deno.env.get('SUPABASE_URL');
  const keys=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}');
  const key=Object.values(keys).find((k): k is string=>typeof k==='string'&&k.startsWith('sb_publishable_'))||Deno.env.get('SUPABASE_ANON_KEY');
  if(!base||!key)return fail(503);
  const headers=new Headers({apikey:key});
  if(signed)headers.set('authorization',auth);
  for(const h of ['content-type','accept','prefer','range','x-supabase-api-version']){
    const v=req.headers.get(h);if(v)headers.set(h,v);
  }
  if(upload)headers.set('x-upsert','false');
  let body;
  try{body=await read(req,limit)}catch{return fail(413)}
  try{
    const res=await fetch(base+'/'+path+query,{method,headers,body,redirect:'error',signal:AbortSignal.timeout(20000)});
    const out=new Headers(cors);
    for(const h of ['content-type','content-range','retry-after']){
      const v=res.headers.get(h);if(v)out.set(h,v);
    }
    if(res.status>=500)return fail(502);
    return new Response(res.body,{status:res.status,headers:out});
  }catch{return fail(502)}
});

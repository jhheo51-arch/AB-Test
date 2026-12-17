import {readAccessIdentity} from './qr-access.mjs';
const BASE_HEADERS={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(status,value,extra={})=>Response.json(value,{status,headers:{...BASE_HEADERS,...extra}});
const idPattern='[a-f0-9]{32}';
const randomHex=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const sameOrigin=request=>request.headers.get('Origin')===new URL(request.url).origin;
async function readJson(request,limit){
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Error('Content type');
  const reader=request.body?.getReader();if(!reader)throw Error('Body missing');
  const chunks=[];let length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit)throw Error('Body too large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
const stubFor=(env,id)=>env.QR_EXPERIMENTS.get(env.QR_EXPERIMENTS.idFromName(id));
const internal=(stub,action,body)=>stub.fetch(new Request('https://internal/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
const cookieName=id=>'qr_ref_'+id;
function participant(request,id){
  const cookie=request.headers.get('Cookie')||'';
  const match=new RegExp('(?:^|;\\s*)'+cookieName(id)+'=([a-f0-9]{32})(?:;|$)').exec(cookie);
  return match?.[1]||null;
}
export async function handleQrRequest(request,env,{readIdentity=readAccessIdentity}={}){
  const url=new URL(request.url),path=url.pathname;
  if(['/qr-admin','/qr-admin.html'].includes(path)&&['GET','HEAD'].includes(request.method))return Response.redirect(new URL('/admin/qr/',url),302);
  if(path==='/admin/qr/'&&['GET','HEAD'].includes(request.method)){
    if(!await readIdentity(request,env))return json(403,{message:'Creator login required'});
    if(!env.ASSETS)return json(503,{message:'Admin page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-admin',url),request));
  }
  if(path==='/admin/qr/api/experiments'&&request.method==='GET'){
    const identity=await readIdentity(request,env);
    if(!identity)return json(403,{message:'Creator login required'});
    if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
    return internal(stubFor(env,'owner:'+identity.subject),'list',{});
  }
  if(path==='/admin/qr/api/experiments'&&request.method==='POST'){
    const identity=await readIdentity(request,env);
    if(!identity||!sameOrigin(request))return json(403,{message:'Creator login required'});
    if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
    let body;try{body=await readJson(request,900000);}catch{return json(400,{message:'Invalid plan input'});}
    const id=randomHex(),owner=stubFor(env,'owner:'+identity.subject);
    const reserved=await internal(owner,'reserve',{experimentId:id});
    if(!reserved.ok)return json(reserved.status,await reserved.json());
    let response;
    try{response=await internal(stubFor(env,id),'init',{plan:body.plan,owner:identity.subject});}
    catch{await internal(owner,'release',{experimentId:id});return json(503,{message:'Experiment storage unavailable'});}
    if(!response.ok){await internal(owner,'release',{experimentId:id});return json(response.status,await response.json());}
    const committed=await internal(owner,'commit',{experimentId:id,name:body.plan.name,project:body.plan.project});
    if(!committed.ok)return json(503,{message:'Experiment index unavailable'});
    return json(201,{experimentId:id,entryUrl:url.origin+'/e/'+id});
  }
  const claimMatch=new RegExp('^/admin/qr/api/experiments/('+idPattern+')/claim
  if(resultMatch&&request.method==='GET'){
    const identity=await readIdentity(request,env);
    if(!identity)return json(403,{message:'Creator login required'});
    if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
    return internal(stubFor(env,resultMatch[1]),'results',{owner:identity.subject});
  }
  if(path.startsWith('/admin/qr/'))return json(404,{message:'Unknown admin endpoint'});
  if(/^\/e\/[a-f0-9]{32}$/.test(path)&&['GET','HEAD'].includes(request.method)){
    if(!env.ASSETS)return json(503,{message:'QR page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-participant',url),request));
  }
  if(/^\/e\/[a-f0-9]{32}\/complete$/.test(path)&&['GET','HEAD'].includes(request.method)){
    if(!env.ASSETS)return json(503,{message:'Completion page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-complete',url),request));
  }
  if(!path.startsWith('/api/qr/'))return null;
  if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
  const match=new RegExp('^/api/qr/experiments/('+idPattern+')(?:/(landing|exposure|response|click|conversion|image))?$').exec(path);
  if(!match)return json(404,{message:'Unknown QR endpoint'});
  const [,id,action]=match,stub=stubFor(env,id);
  if(!action&&request.method==='GET'){
    const existing=participant(request,id),ref=existing||randomHex();
    const response=await internal(stub,'visit',{participant:ref,randomByte:crypto.getRandomValues(new Uint8Array(1))[0],source:url.searchParams.get('src')??'default'});
    if(!response.ok)return response;
    const headers=new Headers(response.headers);
    if(!existing)headers.set('Set-Cookie',cookieName(id)+'='+ref+'; Path=/api/qr/experiments/'+id+'; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000');
    return new Response(response.body,{status:response.status,headers});
  }
  if(action==='image'&&request.method==='GET'){
    const ref=participant(request,id);if(!ref)return json(403,{message:'Open experiment first'});
    const response=await internal(stub,'image',{participant:ref});if(!response.ok)return response;
    const {image}=await response.json();const match=/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(image);
    if(!match)return json(500,{message:'Invalid stored image'});
    const binary=atob(match[2]),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{...BASE_HEADERS,'Content-Type':match[1]}});
  }
  if(['landing','exposure','response','click','conversion'].includes(action)&&request.method==='POST'){
    if(!sameOrigin(request))return json(403,{message:'Same-origin request required'});
    const ref=participant(request,id);if(!ref)return json(403,{message:'Open experiment first'});
    let body={};if(action==='response')try{body=await readJson(request,1000);}catch{return json(400,{message:'Invalid response input'});}
    return internal(stub,action,{participant:ref,...body});
  }
  return json(405,{message:'Method not allowed'});
}

).exec(path);
  if(claimMatch&&request.method==='POST'){
    const identity=await readIdentity(request,env);
    if(!identity||!sameOrigin(request))return json(403,{message:'Creator login required'});
    if(!env.QR_EXPERIMENTS||!env.QR_LEGACY_OWNER_SUB||identity.subject!==env.QR_LEGACY_OWNER_SUB)return json(403,{message:'Legacy experiment transfer is not enabled for this account'});
    const experimentId=claimMatch[1],response=await internal(stubFor(env,experimentId),'claim-owner',{owner:identity.subject});
    if(!response.ok)return response;
    const owner=stubFor(env,'owner:'+identity.subject);
    const summary=await internal(stubFor(env,experimentId),'results',{owner:identity.subject});
    if(!summary.ok)return summary;
    const data=await summary.json();
    const indexed=await internal(owner,'reserve',{experimentId});
    if(!indexed.ok&&indexed.status!==409)return indexed;
    if(indexed.status!==409){const commit=await internal(owner,'commit',{experimentId,name:data.plan.name,project:data.plan.project});if(!commit.ok)return commit;}
    return json(200,{experimentId,claimed:true,name:data.plan.name,project:data.plan.project});
  }
  const resultMatch=new RegExp('^/admin/qr/api/results/('+idPattern+')
  if(resultMatch&&request.method==='GET'){
    const identity=await readIdentity(request,env);
    if(!identity)return json(403,{message:'Creator login required'});
    if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
    return internal(stubFor(env,resultMatch[1]),'results',{owner:identity.subject});
  }
  if(path.startsWith('/admin/qr/'))return json(404,{message:'Unknown admin endpoint'});
  if(/^\/e\/[a-f0-9]{32}$/.test(path)&&['GET','HEAD'].includes(request.method)){
    if(!env.ASSETS)return json(503,{message:'QR page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-participant',url),request));
  }
  if(/^\/e\/[a-f0-9]{32}\/complete$/.test(path)&&['GET','HEAD'].includes(request.method)){
    if(!env.ASSETS)return json(503,{message:'Completion page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-complete',url),request));
  }
  if(!path.startsWith('/api/qr/'))return null;
  if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
  const match=new RegExp('^/api/qr/experiments/('+idPattern+')(?:/(landing|exposure|response|click|conversion|image))?$').exec(path);
  if(!match)return json(404,{message:'Unknown QR endpoint'});
  const [,id,action]=match,stub=stubFor(env,id);
  if(!action&&request.method==='GET'){
    const existing=participant(request,id),ref=existing||randomHex();
    const response=await internal(stub,'visit',{participant:ref,randomByte:crypto.getRandomValues(new Uint8Array(1))[0],source:url.searchParams.get('src')??'default'});
    if(!response.ok)return response;
    const headers=new Headers(response.headers);
    if(!existing)headers.set('Set-Cookie',cookieName(id)+'='+ref+'; Path=/api/qr/experiments/'+id+'; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000');
    return new Response(response.body,{status:response.status,headers});
  }
  if(action==='image'&&request.method==='GET'){
    const ref=participant(request,id);if(!ref)return json(403,{message:'Open experiment first'});
    const response=await internal(stub,'image',{participant:ref});if(!response.ok)return response;
    const {image}=await response.json();const match=/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(image);
    if(!match)return json(500,{message:'Invalid stored image'});
    const binary=atob(match[2]),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{...BASE_HEADERS,'Content-Type':match[1]}});
  }
  if(['landing','exposure','response','click','conversion'].includes(action)&&request.method==='POST'){
    if(!sameOrigin(request))return json(403,{message:'Same-origin request required'});
    const ref=participant(request,id);if(!ref)return json(403,{message:'Open experiment first'});
    let body={};if(action==='response')try{body=await readJson(request,1000);}catch{return json(400,{message:'Invalid response input'});}
    return internal(stub,action,{participant:ref,...body});
  }
  return json(405,{message:'Method not allowed'});
}

).exec(path);
  if(resultMatch&&request.method==='GET'){
    const identity=await readIdentity(request,env);
    if(!identity)return json(403,{message:'Creator login required'});
    if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
    return internal(stubFor(env,resultMatch[1]),'results',{owner:identity.subject});
  }
  if(path.startsWith('/admin/qr/'))return json(404,{message:'Unknown admin endpoint'});
  if(/^\/e\/[a-f0-9]{32}$/.test(path)&&['GET','HEAD'].includes(request.method)){
    if(!env.ASSETS)return json(503,{message:'QR page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-participant',url),request));
  }
  if(/^\/e\/[a-f0-9]{32}\/complete$/.test(path)&&['GET','HEAD'].includes(request.method)){
    if(!env.ASSETS)return json(503,{message:'Completion page unavailable'});
    return env.ASSETS.fetch(new Request(new URL('/qr-complete',url),request));
  }
  if(!path.startsWith('/api/qr/'))return null;
  if(!env.QR_EXPERIMENTS)return json(503,{message:'QR storage unavailable'});
  const match=new RegExp('^/api/qr/experiments/('+idPattern+')(?:/(landing|exposure|response|click|conversion|image))?$').exec(path);
  if(!match)return json(404,{message:'Unknown QR endpoint'});
  const [,id,action]=match,stub=stubFor(env,id);
  if(!action&&request.method==='GET'){
    const existing=participant(request,id),ref=existing||randomHex();
    const response=await internal(stub,'visit',{participant:ref,randomByte:crypto.getRandomValues(new Uint8Array(1))[0],source:url.searchParams.get('src')??'default'});
    if(!response.ok)return response;
    const headers=new Headers(response.headers);
    if(!existing)headers.set('Set-Cookie',cookieName(id)+'='+ref+'; Path=/api/qr/experiments/'+id+'; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000');
    return new Response(response.body,{status:response.status,headers});
  }
  if(action==='image'&&request.method==='GET'){
    const ref=participant(request,id);if(!ref)return json(403,{message:'Open experiment first'});
    const response=await internal(stub,'image',{participant:ref});if(!response.ok)return response;
    const {image}=await response.json();const match=/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(image);
    if(!match)return json(500,{message:'Invalid stored image'});
    const binary=atob(match[2]),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{...BASE_HEADERS,'Content-Type':match[1]}});
  }
  if(['landing','exposure','response','click','conversion'].includes(action)&&request.method==='POST'){
    if(!sameOrigin(request))return json(403,{message:'Same-origin request required'});
    const ref=participant(request,id);if(!ref)return json(403,{message:'Open experiment first'});
    let body={};if(action==='response')try{body=await readJson(request,1000);}catch{return json(400,{message:'Invalid response input'});}
    return internal(stub,action,{participant:ref,...body});
  }
  return json(405,{message:'Method not allowed'});
}


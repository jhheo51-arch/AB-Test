import test from 'node:test';
import assert from 'node:assert/strict';
import {handleQrRequest} from './qr-api.mjs';
import {QrExperiment} from './qr-service.mjs';

test('admin creation requires server secret and same-origin request',async()=>{
  const url='https://lab.example/api/qr/experiments';
  const env={QR_ADMIN_TOKEN:'secret',QR_EXPERIMENTS:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:true})})}};
  const post=(token,origin)=>new Request(url,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  assert.equal((await handleQrRequest(post('wrong','https://lab.example'),env)).status,403);
  assert.equal((await handleQrRequest(post('secret','https://evil.example'),env)).status,403);
  assert.equal((await handleQrRequest(post('secret','https://lab.example'),{...env,QR_EXPERIMENTS:null})).status,503);
});

test('non QR routes pass through',async()=>{
  assert.equal(await handleQrRequest(new Request('https://lab.example/api/status'),{}),null);
});

test('create, visit, expose, respond and read results through public API',async()=>{
  const objects=new Map();
  const env={QR_ADMIN_TOKEN:'secret',QR_EXPERIMENTS:{idFromName:id=>id,get(id){if(!objects.has(id)){const map=new Map();objects.set(id,new QrExperiment({storage:{get:async key=>map.get(key),put:async(key,value)=>map.set(key,value),transaction:async fn=>fn({get:async key=>map.get(key),put:async(key,value)=>map.set(key,value)})}}));}return objects.get(id);}}};
  const origin='https://lab.example';
  const plan={project:'P',name:'N',question:'Q?',variants:{A:{label:'A',image:null},B:{label:'B',image:null}},choices:[{key:'yes',label:'좋아요'},{key:'no',label:'별로예요'}]};
  const create=await handleQrRequest(new Request(origin+'/api/qr/experiments',{method:'POST',headers:{Origin:origin,Authorization:'Bearer secret','Content-Type':'application/json'},body:JSON.stringify({plan})}),env);
  assert.equal(create.status,201);const {experimentId}=await create.json();
  const base=origin+'/api/qr/experiments/'+experimentId;
  const visit=await handleQrRequest(new Request(base),env);assert.equal(visit.status,200);
  const cookie=visit.headers.get('Set-Cookie').split(';')[0];const arm=(await visit.json()).arm;
  const post=(action,body)=>handleQrRequest(new Request(base+'/'+action,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  assert.equal((await post('exposure',{})).status,200);
  assert.equal((await post('response',{choice:'yes'})).status,200);
  assert.equal((await post('response',{choice:'yes'})).status,409);
  const result=await handleQrRequest(new Request(origin+'/api/qr/results/'+experimentId,{headers:{Authorization:'Bearer secret'}}),env);
  const counts=await result.json();assert.equal(counts.arms[arm].responses.yes,1);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {handleQrRequest} from './qr-api.mjs';
import {QrExperiment} from './qr-service.mjs';

test('admin creation requires Access and same-origin request',async()=>{
  const url='https://lab.example/admin/qr/api/experiments';
  const env={QR_EXPERIMENTS:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:true})})}};
  const post=origin=>new Request(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
  assert.equal((await handleQrRequest(post('https://lab.example'),env,{readIdentity:async()=>null})).status,403);
  assert.equal((await handleQrRequest(post('https://evil.example'),env,{readIdentity:async()=>({subject:'user-a'})})).status,403);
  assert.equal((await handleQrRequest(post('https://lab.example'),{...env,QR_EXPERIMENTS:null},{readIdentity:async()=>({subject:'user-a'})})).status,503);
});

test('non QR routes pass through',async()=>{
  assert.equal(await handleQrRequest(new Request('https://lab.example/api/status'),{}),null);
});

test('create, visit, expose, respond and read results through public API',async()=>{
  const objects=new Map();
  const env={QR_EXPERIMENTS:{idFromName:id=>id,get(id){if(!objects.has(id)){const map=new Map();objects.set(id,new QrExperiment({storage:{get:async key=>map.get(key),put:async(key,value)=>map.set(key,value),transaction:async fn=>fn({get:async key=>map.get(key),put:async(key,value)=>map.set(key,value)})}}));}return objects.get(id);}}};
  const origin='https://lab.example';
  const plan={project:'P',name:'N',question:'Q?',variants:{A:{label:'A',image:null},B:{label:'B',image:null}},choices:[{key:'yes',label:'좋아요'},{key:'no',label:'별로예요'}]};
  const alice={readIdentity:async()=>({subject:'user-a'})};
  const bob={readIdentity:async()=>({subject:'user-b'})};
  const create=await handleQrRequest(new Request(origin+'/admin/qr/api/experiments',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({plan})}),env,alice);
  assert.equal(create.status,201);const {experimentId}=await create.json();
  const mine=await handleQrRequest(new Request(origin+'/admin/qr/api/experiments'),env,alice);
  assert.deepEqual((await mine.json()).experiments.map(item=>item.experimentId),[experimentId]);
  const others=await handleQrRequest(new Request(origin+'/admin/qr/api/experiments'),env,bob);
  assert.deepEqual((await others.json()).experiments,[]);
  const base=origin+'/api/qr/experiments/'+experimentId;
  const visit=await handleQrRequest(new Request(base),env);assert.equal(visit.status,200);
  const cookie=visit.headers.get('Set-Cookie').split(';')[0];const arm=(await visit.json()).arm;
  const post=(action,body)=>handleQrRequest(new Request(base+'/'+action,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  assert.equal((await post('exposure',{})).status,200);
  assert.equal((await post('response',{choice:'yes'})).status,200);
  assert.equal((await post('response',{choice:'yes'})).status,409);
  const forbidden=await handleQrRequest(new Request(origin+'/admin/qr/api/results/'+experimentId),env,bob);
  assert.equal(forbidden.status,403);
  const result=await handleQrRequest(new Request(origin+'/admin/qr/api/results/'+experimentId),env,alice);
  const counts=await result.json();assert.equal(counts.arms[arm].responses.yes,1);
});


test('legacy ownership transfer is restricted to designated verified owner and lists claimed experiment',async()=>{
  const objects=new Map();const env={QR_LEGACY_OWNER_SUB:'user-a',QR_EXPERIMENTS:{idFromName:id=>id,get(id){if(!objects.has(id)){const map=new Map();objects.set(id,new QrExperiment({storage:{get:async key=>map.get(key),put:async(key,value)=>map.set(key,value),transaction:async fn=>fn({get:async key=>map.get(key),put:async(key,value)=>map.set(key,value)})}}));}return objects.get(id);}}};
  const id='a'.repeat(32),origin='https://lab.example',plan={project:'P',name:'Legacy',question:'Q?',variants:{A:{label:'A',image:null},B:{label:'B',image:null}},choices:[{key:'yes',label:'Yes'},{key:'no',label:'No'}]};
  const obj=objects.get(id)||env.QR_EXPERIMENTS.get(id);await obj.fetch(new Request('https://internal/init',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan})}));
  const claim=subject=>handleQrRequest(new Request(origin+'/admin/qr/api/experiments/'+id+'/claim',{method:'POST',headers:{Origin:origin}}),env,{readIdentity:async()=>({subject})});
  assert.equal((await claim('user-b')).status,403);
  const accepted=await claim('user-a');assert.equal(accepted.status,200);
  const result=await handleQrRequest(new Request(origin+'/admin/qr/api/results/'+id),env,{readIdentity:async()=>({subject:'user-a'})});
  assert.equal(result.status,200);
  const list=await handleQrRequest(new Request(origin+'/admin/qr/api/experiments'),env,{readIdentity:async()=>({subject:'user-a'})});
  assert.equal((await list.json()).experiments[0].experimentId,id);
});

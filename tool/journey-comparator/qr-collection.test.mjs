import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan} from './qr-core.mjs';
import {QrExperiment} from './qr-service.mjs';
import {handleQrRequest} from './qr-api.mjs';

const plan={schemaVersion:2,project:'P',name:'N',question:'Q?',variants:{A:{label:'A',image:null},B:{label:'B',image:null}},choices:[{key:'yes',label:'좋아요'},{key:'no',label:'별로예요'}],design:{hypothesis:'B가 낫다',audience:'첫 방문자',primary:{choice:'yes',denominator:'exposed'},guardrail:{choice:'no',maxIncreasePp:2},observationDays:14,targetPerArm:100,minimumEffectPp:1,stoppingRule:'14일 뒤 검토'},collection:{timezone:'Asia/Seoul',sources:['poster','email'],cta:{A:{label:'자세히 보기',url:'https://example.com/a'},B:{label:'자세히 보기',url:'https://example.com/b'}}}};
class Storage{constructor(){this.map=new Map();}async get(k){return this.map.get(k);}async put(k,v){this.map.set(k,v);}async transaction(fn){return fn(this);}}
const call=async(o,path,body)=>{const r=await o.fetch(new Request('https://local/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};};

test('collection plan validates source, timezone and HTTPS CTA',()=>{
  assert.deepEqual(validatePlan(plan).collection.sources,['poster','email']);
  assert.equal(validatePlan({...plan,collection:{...plan.collection,cta:null}}).collection.cta,null);
  assert.throws(()=>validatePlan({...plan,collection:{...plan.collection,sources:['poster','poster']}}),/출처/);
  assert.throws(()=>validatePlan({...plan,collection:{...plan.collection,timezone:'Invalid/Zone'}}),/시간대/);
  assert.throws(()=>validatePlan({...plan,collection:{...plan.collection,cta:{...plan.collection.cta,A:{label:'보기',url:'http://example.com'}}}}),/CTA|HTTPS/);
});

test('source is fixed on first assignment; landing, exposure, click and completion are distinct and deduplicated',async()=>{
  const o=new QrExperiment({storage:new Storage()});assert.equal((await call(o,'init',{plan,owner:'user-a'})).status,200);
  const p='a'.repeat(32);
  assert.equal((await call(o,'visit',{participant:p,randomByte:0,source:'poster'})).data.source,'poster');
  assert.equal((await call(o,'visit',{participant:p,randomByte:255,source:'email'})).data.source,'poster');
  assert.equal((await call(o,'click',{participant:p})).status,409);
  assert.equal((await call(o,'landing',{participant:p})).status,200);
  assert.equal((await call(o,'landing',{participant:p})).status,200);
  assert.equal((await call(o,'exposure',{participant:p})).status,200);
  assert.equal((await call(o,'response',{participant:p,choice:'yes'})).status,200);
  assert.equal((await call(o,'click',{participant:p})).status,200);
  assert.equal((await call(o,'click',{participant:p})).status,200);
  assert.equal((await call(o,'conversion',{participant:p})).status,200);
  assert.equal((await call(o,'conversion',{participant:p})).status,200);
  const {data}=await call(o,'results',{owner:'user-a'});
  assert.equal(data.entryRequests,2);assert.equal(data.arms.A.landed,1);assert.equal(data.arms.A.exposed,1);assert.equal(data.arms.A.clicks,1);assert.equal(data.arms.A.conversions,1);
  assert.equal(data.sources.poster.A.clicks,1);assert.equal(data.sources.email.A.assigned,0);
  assert.equal(Object.values(data.hourly)[0].A.clicks,1);
  assert.equal(data.plan.collection.timezone,'Asia/Seoul');
});

test('unknown source and conversion before click are rejected',async()=>{
  const o=new QrExperiment({storage:new Storage()});await call(o,'init',{plan});const p='b'.repeat(32);
  assert.equal((await call(o,'visit',{participant:p,randomByte:0,source:'unknown'})).status,400);
  assert.equal((await call(o,'visit',{participant:p,randomByte:0,source:'poster'})).status,200);
  assert.equal((await call(o,'conversion',{participant:p})).status,409);
});

test('public API passes source query and protects collection actions with cookie and same origin',async()=>{
  const object=new QrExperiment({storage:new Storage()});await call(object,'init',{plan,owner:'user-a'});
  const id='c'.repeat(32),origin='https://local',base=origin+'/api/qr/experiments/'+id;
  const env={QR_EXPERIMENTS:{idFromName:name=>name,get:()=>object}};
  const bad=await handleQrRequest(new Request(base+'?src=unknown'),env);assert.equal(bad.status,400);
  const visit=await handleQrRequest(new Request(base+'?src=poster'),env);assert.equal(visit.status,200);
  const cookie=visit.headers.get('Set-Cookie').split(';')[0];assert.equal((await visit.json()).source,'poster');
  const post=(action,headers={})=>handleQrRequest(new Request(base+'/'+action,{method:'POST',headers:{Origin:origin,Cookie:cookie,...headers}}),env);
  assert.equal((await post('landing',{Cookie:''})).status,403);
  assert.equal((await post('landing',{Origin:'https://other.example'})).status,403);
  assert.equal((await post('landing')).status,200);
  assert.equal((await post('exposure')).status,200);
  assert.equal((await post('click')).status,200);
  assert.equal((await post('conversion')).status,200);
  const {data}=await call(object,'results',{owner:'user-a'});assert.equal(data.sources.poster[data.arms.A.assigned?'A':'B'].conversions,1);
});

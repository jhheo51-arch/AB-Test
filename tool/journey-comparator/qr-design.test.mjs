import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan} from './qr-core.mjs';
import {QrExperiment} from './qr-service.mjs';

const oldPlan={project:'P',name:'N',question:'Q?',variants:{A:{label:'A',image:null},B:{label:'B',image:null}},choices:[{key:'yes',label:'좋아요'},{key:'no',label:'별로예요'}]};
const design={
  hypothesis:'B안이 질문 이해를 돕는다',audience:'첫 방문자',
  primary:{choice:'yes',denominator:'assigned'},
  guardrail:{choice:'no',maxIncreasePp:2},
  observationDays:14,targetPerArm:100,minimumEffectPp:1.5,
  stoppingRule:'각 안 100명 배정과 마지막 배정자의 14일 관측 완료 후 검토'
};
const newPlan={...oldPlan,schemaVersion:2,design};

test('v2 design is required, validated and copied before publication',()=>{
  const copy=validatePlan(newPlan);
  assert.equal(copy.schemaVersion,2);
  assert.equal(copy.design.primary.denominator,'assigned');
  assert.notEqual(copy.design,design);
  design.hypothesis='changed after validation';
  assert.equal(copy.design.hypothesis,'B안이 질문 이해를 돕는다');
  design.hypothesis='B안이 질문 이해를 돕는다';
  assert.throws(()=>validatePlan({...newPlan,design:null}),/계획|설계/);
  assert.throws(()=>validatePlan({...newPlan,design:{...design,primary:{choice:'yes',denominator:'scans'}}}),/분모|지표/);
  assert.throws(()=>validatePlan({...newPlan,design:{...design,guardrail:{choice:'yes',maxIncreasePp:2}}}),/보호|지표/);
  assert.throws(()=>validatePlan({...newPlan,design:{...design,minimumEffectPp:0}}),/효과|개선폭/);
  assert.throws(()=>validatePlan({...newPlan,design:{...design,targetPerArm:0}}),/표본|배정/);
});

test('no guardrail needs a reason and legacy plans remain readable',()=>{
  const optional={...newPlan,design:{...design,guardrail:{choice:null,reason:'이 단순 선호도 조사에는 별도 보호 사건이 없다'}}};
  assert.equal(validatePlan(optional).design.guardrail.choice,null);
  assert.throws(()=>validatePlan({...optional,design:{...optional.design,guardrail:{choice:null,reason:''}}}),/보호|사유/);
  const legacy=validatePlan(oldPlan);
  assert.equal(legacy.schemaVersion,1);
  assert.equal(legacy.design,null);
});

class Storage{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key);}
  async put(key,value){this.map.set(key,value);}
  async transaction(callback){return callback(this);}
}
const call=(object,path,body)=>object.fetch(new Request('https://example.test/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));

test('admin result reads frozen design without participant images',async()=>{
  const object=new QrExperiment({storage:new Storage()});
  assert.equal((await call(object,'init',{plan:newPlan,owner:'user-a'})).status,200);
  const result=await call(object,'results',{owner:'user-a'});
  assert.equal(result.status,200);
  const data=await result.json();
  assert.equal(data.plan.design.hypothesis,'B안이 질문 이해를 돕는다');
  assert.equal(data.plan.design.targetPerArm,100);
  assert.equal(data.plan.variants.A.label,'A');
  assert.equal(data.plan.variants.A.image,undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan, chooseVariant, summarize} from './qr-core.mjs';

const plan={project:'신제품',name:'사진 비교',question:'어떤 설명이 이해하기 쉬운가요?',variants:{A:{label:'짧은 설명',image:null},B:{label:'자세한 설명',image:null}},choices:[{key:'yes',label:'이해했어요'},{key:'no',label:'어려워요'}]};

test('valid plan is copied and has immutable A/B and choice keys',()=>{
  const p=validatePlan(plan);assert.equal(p.variants.A.label,'짧은 설명');assert.notEqual(p,plan);
  assert.throws(()=>validatePlan({...plan,choices:[{key:'yes',label:'네'},{key:'yes',label:'아니요'}]}));
  assert.throws(()=>validatePlan({...plan,variants:{A:plan.variants.A}}));
});

test('assignment uses only a random byte and preserves a 50/50 boundary',()=>{
  assert.equal(chooseVariant(0),'A');assert.equal(chooseVariant(127),'A');
  assert.equal(chooseVariant(128),'B');assert.equal(chooseVariant(255),'B');
  assert.throws(()=>chooseVariant(256));
});

test('result aggregation keeps scans, assignments, exposures and responses separate',()=>{
  const events=[{type:'scan'},{type:'assignment',arm:'A'},{type:'exposure',arm:'A'},{type:'response',arm:'A',choice:'yes'}];
  const s=summarize(events,plan);
  assert.equal(s.scans,1);assert.equal(s.arms.A.assigned,1);assert.equal(s.arms.A.exposed,1);
  assert.equal(s.arms.A.responses.yes,1);assert.equal(s.posterImpressions,null);
});


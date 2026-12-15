import test from 'node:test';
import assert from 'node:assert/strict';
import {QrExperiment} from './qr-service.mjs';

const plan={project:'프로젝트',name:'실험',question:'질문?',variants:{A:{label:'A안',image:null},B:{label:'B안',image:null}},choices:[{key:'yes',label:'좋아요'},{key:'no',label:'아니요'}]};
class Storage{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key);}
  async put(key,value){this.map.set(key,value);}
  async transaction(callback){return callback(this);}
}
const call=(object,path,body)=>object.fetch(new Request('https://example.test/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).then(async response=>({status:response.status,data:await response.json()}));

test('one participant keeps an arm and a response counts once',async()=>{
  const object=new QrExperiment({storage:new Storage()});
  assert.equal((await call(object,'init',{plan})).status,200);
  const first=await call(object,'visit',{participant:'a'.repeat(32),randomByte:0});
  const again=await call(object,'visit',{participant:'a'.repeat(32),randomByte:255});
  assert.equal(first.data.arm,'A');assert.equal(again.data.arm,'A');
  assert.equal((await call(object,'exposure',{participant:'a'.repeat(32)})).status,200);
  assert.equal((await call(object,'exposure',{participant:'a'.repeat(32)})).status,200);
  assert.equal((await call(object,'response',{participant:'a'.repeat(32),choice:'yes'})).status,200);
  assert.equal((await call(object,'response',{participant:'a'.repeat(32),choice:'no'})).status,409);
  const results=await call(object,'results',{});
  assert.equal(results.data.scans,2);assert.equal(results.data.arms.A.assigned,1);
  assert.equal(results.data.arms.A.exposed,1);assert.equal(results.data.arms.A.responses.yes,1);
  const hours=Object.values(results.data.hourly);
  assert.equal(hours.length,1);assert.equal(hours[0].A.assigned,1);
  assert.equal(hours[0].A.exposed,1);assert.equal(hours[0].A.responses,1);
});


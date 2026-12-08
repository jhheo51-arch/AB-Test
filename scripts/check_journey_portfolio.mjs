import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
await import('../tool/journey-comparator/portfolio.js');
await import('../tool/journey-comparator/backup.js');
const cases=JSON.parse(await fs.readFile(new URL('../tool/journey-comparator/cases.json',import.meta.url))).cases;
const P=globalThis.JourneyPortfolio,B=globalThis.JourneyBackup;let passed=0;
async function check(label,fn){await fn();passed++;console.log('통과: '+label);}
const first=P.merge([],cases);
await check('50개를 수정 가능한 독립 실험으로 변환',()=>{assert.equal(first.added,50);assert.equal(first.records.length,50);assert.ok(first.records.every(r=>r.synthetic&&!r.preview&&!r.expected&&!r.verification));});
await check('새로고침 시 중복 추가 없음',()=>assert.equal(P.merge(first.records,cases).added,0));
await check('수정한 이름, 집계와 출처 보존',()=>{const old=structuredClone(first.records);old[0].name='수정 이름';old[0].counts.values.hitsB=122;old[0].provenance.owner='가상 수정 담당자';assert.deepEqual(P.merge(old,cases).records,old);});
await check('이전에 내 실험으로 저장한 사례 중복 방지',()=>{const copy={...first.records[0],id:'old-copy'};const result=P.merge([copy],cases);assert.equal(result.records.length,50);assert.equal(result.records[0],copy);assert.equal(result.added,49);});
await check('기존 별도 실험과 이력 보존',()=>{const other={...structuredClone(first.records[0]),id:'my-other',caseId:undefined,csvHistory:[{id:'local-history'}]};assert.equal(P.merge([other],cases).records[0],other);});
await check('원본 가상 자료를 수정하지 않음',()=>{const before=structuredClone(cases);first.records[0].name='별도 이름';assert.deepEqual(cases,before);});
await check('100개 초과 시 기존 기록 불변',()=>{const old=Array.from({length:51},(_,i)=>({id:'old-'+i}));assert.throws(()=>P.merge(old,cases),/100개/);assert.equal(old.length,51);});
await check('caseId를 지운 사용자 집계도 같은 ID로 중복 방지',()=>{const old=structuredClone(first.records);delete old[0].caseId;old[0].synthetic=false;assert.equal(P.merge(old,cases).added,0);});
await check('전체 50개 백업 JSON 왕복',async()=>assert.deepEqual((await B.decode(await B.encode(first.records))).records,first.records));
await check('다른 브라우저의 기본 50개와 같은 백업 중복 없음',()=>{const fresh=P.merge([],cases).records;const m=B.merge(fresh,structuredClone(fresh));assert.equal(m.records.length,50);assert.ok(m.items.every(r=>r.action==='skip'));});
console.log(JSON.stringify({passed}));

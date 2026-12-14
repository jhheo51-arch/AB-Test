const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('./metric-core.js');

test('binary comparison reports rates, percentage-point difference and exact p', () => {
  const r = M.binary({aSuccess:1,aTotal:10,bSuccess:9,bTotal:10});
  assert.equal(r.status, 'ok');
  assert.equal(r.a, 0.1);
  assert.equal(r.b, 0.9);
  assert.ok(Math.abs(r.diffPp - 80) < 1e-9);
  assert.ok(Math.abs(r.p - 0.001093333910671372) < 1e-9);
  assert.ok(r.ci[0] > 0 && r.ci[1] <= 1);
});

test('invalid and zero denominators never produce an inferential result', () => {
  assert.equal(M.binary({aSuccess:0,aTotal:0,bSuccess:1,bTotal:10}).status,'invalid');
  assert.equal(M.binary({aSuccess:11,aTotal:10,bSuccess:1,bTotal:10}).status,'invalid');
  assert.equal(M.binary({aSuccess:0,aTotal:10,bSuccess:0,bTotal:10}).relative,null);
});

test('unconfirmed design gives descriptive statistics without a p-value', () => {
  const r=M.binary({aSuccess:4,aTotal:100,bSuccess:5,bTotal:100,confirmed:false});
  assert.equal(r.status,'descriptive');
  assert.equal(r.p,null);
  assert.equal(r.ci,null);
});

test('ratio totals are descriptive only and have no fabricated p-value', () => {
  const r=M.ratio({aNumerator:20,aDenominator:100,bNumerator:25,bDenominator:100});
  assert.equal(r.status,'descriptive');
  assert.equal(r.diffPp,5);
  assert.equal(r.p,null);
  assert.equal(M.ratio({aNumerator:0,aDenominator:0,bNumerator:1,bDenominator:2}).status,'invalid');
});

test('allocation diagnostic flags severe mismatch and respects planned ratio', () => {
  assert.equal(M.srm(70,30,0.5).flag,true);
  assert.equal(M.srm(70,30,0.7).flag,false);
  assert.equal(M.srm(0,0,0.5).status,'invalid');
});

test('Holm adjustment preserves hypothesis order and bounds p-values', () => {
  assert.deepEqual(M.holm([0.01,0.04,0.03]),[0.03,0.06,0.06]);
  assert.deepEqual(M.holm([0.8]),[0.8]);
  assert.throws(()=>M.holm([NaN]),/p값/);
});

test('QR funnel keeps scan events separate from distinct assigned people', () => {
  const f=M.funnel({scans:120,landings:100,assigned:90,exposed:88,responded:40,clicked:30,converted:8});
  assert.equal(f.status,'ok');
  assert.equal(f.landingRate,100/120);
  assert.equal(f.conversionRate,8/90);
  assert.equal(f.posterCtr,null);
  assert.equal(M.funnel({scans:10,landings:11,assigned:8,exposed:8,responded:2,clicked:1,converted:0}).status,'invalid');
});

test('time buckets use same-hour A and B denominators without p-values', () => {
  const t=M.timeBuckets([{hour:9,arm:'A',total:10,success:2},{hour:9,arm:'B',total:10,success:3},{hour:10,arm:'A',total:5,success:1}]);
  assert.equal(t.status,'ok');
  assert.equal(t.rows[0].diffPp,10);
  assert.equal(t.rows[1].diffPp,null);
  assert.equal(t.rows[0].p,null);
  assert.equal(M.timeBuckets([{hour:24,arm:'A',total:1,success:0}]).status,'invalid');
});


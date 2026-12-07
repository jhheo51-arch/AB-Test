import assert from 'node:assert/strict';
import worker from '../tool/journey-comparator/worker.mjs';

const env = {
  GEMINI_API_KEY: 'test-only-not-a-real-key',
  DESIGN_PER_ADDRESS: {limit: async () => ({success:true})},
  DESIGN_PER_LOCATION: {limit: async () => ({success:true})}
};
const originalFetch = globalThis.fetch;
try {
  for (const [upstream, expected, text] of [
    [503, 503, '일시적으로'], [500, 503, '일시적으로'],
    [404, 502, '모델을 찾지'], [403, 502, '키 권한'],
    [429, 429, '사용 한도']
  ]) {
    globalThis.fetch = async () => new Response('{}', {status:upstream});
    const request = new Request('https://example.test/api/design', {
      method:'POST', headers:{Origin:'https://example.test','Content-Type':'application/json'},
      body:JSON.stringify({situation:'가상 정기점검 실험',a:'다음 날',b:'이틀 뒤',confirmed:true})
    });
    const response = await worker.fetch(request, env);
    assert.equal(response.status, expected);
    assert.ok((await response.json()).message.includes(text));
    console.log(`외부 응답 ${upstream}: 안내 확인`);
  }
  for (const [cause, expected, text] of [
    [new DOMException('test timeout','TimeoutError'),504,'시간이 초과'],
    [new Error('Incomplete response'),502,'끝까지 생성되지'],
    [new Error('Invalid text'),502,'형식을 확인하지']
  ]) {
    globalThis.fetch = async () => {throw cause};
    const response = await worker.fetch(new Request('https://example.test/api/design', {
      method:'POST', headers:{Origin:'https://example.test','Content-Type':'application/json'},
      body:JSON.stringify({situation:'가상 정기점검 실험',a:'다음 날',b:'이틀 뒤',confirmed:true})
    }), env);
    assert.equal(response.status,expected);
    assert.ok((await response.json()).message.includes(text));
    console.log(`응답 예외 ${cause.name}: 안내 확인`);
  }
} finally {
  globalThis.fetch = originalFetch;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';

test('existing status route still works without QR storage',async()=>{
  const response=await worker.fetch(new Request('https://lab.example/api/status'),{});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{configured:false});
});

test('QR entry serves participant asset with security headers',async()=>{
  const env={ASSETS:{fetch:async request=>new Response('participant page',{headers:{'Content-Type':'text/html','X-Test-Path':new URL(request.url).pathname}})}};
  const response=await worker.fetch(new Request('https://lab.example/e/'+'a'.repeat(32)),env);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-Test-Path'),'/qr-participant.html');
  assert.match(response.headers.get('Content-Security-Policy'),/script-src 'self'/);
  assert.equal(await response.text(),'participant page');
});


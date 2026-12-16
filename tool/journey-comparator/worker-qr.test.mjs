import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {readFile} from 'node:fs/promises';

test('existing status route still works without QR storage',async()=>{
  const response=await worker.fetch(new Request('https://lab.example/api/status'),{});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{configured:false});
});

test('QR entry serves participant asset with security headers',async()=>{
  const env={ASSETS:{fetch:async request=>new Response('participant page',{headers:{'Content-Type':'text/html','X-Test-Path':new URL(request.url).pathname}})}};
  const response=await worker.fetch(new Request('https://lab.example/e/'+'a'.repeat(32)),env);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-Test-Path'),'/qr-participant');
  assert.match(response.headers.get('Content-Security-Policy'),/script-src 'self'/);
  assert.equal(await response.text(),'participant page');
});

test('legacy QR admin redirects to login path while metric URL remains public',async()=>{
  const env={ASSETS:{fetch:async request=>new Response('dashboard',{headers:{'X-Test-Path':new URL(request.url).pathname}})}};
  const old=await worker.fetch(new Request('https://lab.example/qr-admin'),env);
  assert.equal(old.status,302);assert.equal(old.headers.get('Location'),'https://lab.example/admin/qr/');
  const admin=await worker.fetch(new Request('https://lab.example/admin/qr/'),env);
  assert.equal(admin.status,403);
  const metric=await worker.fetch(new Request('https://lab.example/metric-lab'),env);
  assert.equal(metric.status,200);assert.equal(metric.headers.get('X-Test-Path'),'/metric-lab');
});

test('Cloudflare Preview has its own QR Durable Object binding',async()=>{
  const config=await readFile(new URL('./wrangler.toml',import.meta.url),'utf8');
  assert.match(config,/\[previews\][\s\S]*\[\[previews\.durable_objects\.bindings\]\][\s\S]*name\s*=\s*"QR_EXPERIMENTS"[\s\S]*class_name\s*=\s*"QrExperiment"/);
});



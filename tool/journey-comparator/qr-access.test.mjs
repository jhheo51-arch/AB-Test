import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyAccessJwt,readAccessIdentity} from './qr-access.mjs';
import {handleQrRequest} from './qr-api.mjs';

const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
async function fixture(){
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'test-key',alg:'RS256',use:'sig'};
  const env={ACCESS_TEAM_DOMAIN:'https://lab-test.cloudflareaccess.com',ACCESS_AUD:'test-audience'};
  const sign=async claims=>{const head=enc({alg:'RS256',typ:'JWT',kid:jwk.kid}),payload=enc(claims),input=head+'.'+payload;const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(input));return input+'.'+Buffer.from(signature).toString('base64url');};
  const claims={iss:env.ACCESS_TEAM_DOMAIN,aud:[env.ACCESS_AUD],sub:'account-user',email:'person@example.test',type:'app',exp:Math.floor(Date.now()/1000)+300,nbf:Math.floor(Date.now()/1000)-1};
  return {env,jwk,sign,claims,fetchCerts:async()=>Response.json({keys:[jwk]})};
}

test('Access JWT validates signature, issuer, audience and time',async()=>{
  const f=await fixture(),jwt=await f.sign(f.claims);
  const request=token=>new Request('https://lab.example/admin/qr/api/results/'+'a'.repeat(32),{headers:{'Cf-Access-Jwt-Assertion':token}});
  assert.equal(await verifyAccessJwt(request(jwt),f.env,{fetchImpl:f.fetchCerts}),true);
  assert.deepEqual(await readAccessIdentity(request(jwt),f.env,{fetchImpl:f.fetchCerts}),{subject:'account-user'});
  assert.equal(await readAccessIdentity(request(await f.sign({...f.claims,type:'service'})),f.env,{fetchImpl:f.fetchCerts}),null);
  assert.equal(await readAccessIdentity(request(await f.sign({...f.claims,email:undefined})),f.env,{fetchImpl:f.fetchCerts}),null);
  assert.equal(await verifyAccessJwt(request(await f.sign({...f.claims,aud:f.env.ACCESS_AUD})),f.env,{fetchImpl:f.fetchCerts}),true);
  assert.equal(await verifyAccessJwt(request(jwt.slice(0,-2)+'xx'),f.env,{fetchImpl:f.fetchCerts}),false);
  assert.equal(await verifyAccessJwt(request(await f.sign({...f.claims,aud:['other']})),f.env,{fetchImpl:f.fetchCerts}),false);
  assert.equal(await verifyAccessJwt(request(await f.sign({...f.claims,iss:'https://evil.example'})),f.env,{fetchImpl:f.fetchCerts}),false);
  assert.equal(await verifyAccessJwt(request(await f.sign({...f.claims,exp:1})),f.env,{fetchImpl:f.fetchCerts}),false);
  assert.equal(await verifyAccessJwt(request(await f.sign({...f.claims,nbf:Math.floor(Date.now()/1000)+300})),f.env,{fetchImpl:f.fetchCerts}),false);
  assert.equal(await verifyAccessJwt(request(await f.sign({...f.claims,exp:Math.floor(Date.now()/1000)+90000})),f.env,{fetchImpl:f.fetchCerts}),false);
  assert.equal(await verifyAccessJwt(request(''),f.env,{fetchImpl:f.fetchCerts}),false);
});

test('admin routes require verified Access and public participant route stays public',async()=>{
  const origin='https://lab.example',id='a'.repeat(32),assetPaths=[];
  const env={ASSETS:{fetch:async request=>{assetPaths.push(new URL(request.url).pathname);return new Response('admin page');}},QR_EXPERIMENTS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({ok:true})})}};
  const deny=async()=>null,allow=async()=>({subject:'account-user'});
  assert.equal((await handleQrRequest(new Request(origin+'/admin/qr/'),env,{readIdentity:deny})).status,403);
  assert.equal((await handleQrRequest(new Request(origin+'/admin/qr/'),env,{readIdentity:allow})).status,200);
  assert.deepEqual(assetPaths,['/qr-admin.html']);
  const post=new Request(origin+'/admin/qr/api/experiments',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
  assert.equal((await handleQrRequest(post,env,{readIdentity:deny})).status,403);
  assert.equal((await handleQrRequest(new Request(origin+'/admin/qr/api/results/'+'a'.repeat(32),{headers:{Authorization:'Bearer old-token'}}),env,{readIdentity:deny})).status,403);
  assert.equal((await handleQrRequest(new Request(origin+'/api/qr/experiments',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'}),env,{readIdentity:allow})).status,404);
  assert.equal((await handleQrRequest(new Request(origin+'/e/'+id),env,{readIdentity:deny})).status,200);
});

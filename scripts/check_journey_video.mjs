import assert from 'node:assert/strict';
import worker from '../tool/journey-comparator/worker.mjs';
const data=new Uint8Array(1024).map((_,i)=>i%256);
const env={ASSETS:{fetch:async()=>new Response(data,{headers:{'Content-Type':'video/mp4'}})}};
for(const [range,status,start,end] of [[null,200,0,1023],['bytes=0-99',206,0,99],['bytes=900-',206,900,1023],['bytes=-20',206,1004,1023],['bytes=1000-99999',206,1000,1023],['bytes=1024-',416],['bytes=-0',416],['bytes=20-10',416],['bytes=0-1,3-5',416]]){
 const response=await worker.fetch(new Request('https://example.test/journey-demo.mp4',{headers:range?{Range:range}:{}}),env);
 assert.equal(response.status,status,range);
 assert.equal(response.headers.get('Accept-Ranges'),'bytes');
 const body=new Uint8Array(await response.arrayBuffer());
 if(status===416)assert.equal(response.headers.get('Content-Range'),'bytes */1024');
 else {assert.deepEqual(body,data.slice(start,end+1));assert.equal(Number(response.headers.get('Content-Length')),end-start+1);}
}
const head=await worker.fetch(new Request('https://example.test/journey-demo.mp4',{method:'HEAD'}),env);
assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'1024');assert.equal((await head.arrayBuffer()).byteLength,0);
console.log('영상 전체/구간/끝부분/잘못된 범위/HEAD 10개 검사 통과');

import qrcode from './qrcode-vendor.mjs';
const $=id=>document.getElementById(id);
const value=id=>$(id).value.trim();
const api=async(path,options={})=>{
  const response=await fetch(path,{...options,headers:{Authorization:'Bearer '+value('admin-token'),...(options.body?{'Content-Type':'application/json'}:{})}});
  const data=await response.json();if(!response.ok)throw Error(data.message||'요청을 완료하지 못했습니다.');return data;
};
const image=async id=>{
  const file=$(id).files[0];if(!file)return null;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>300000||file.size<12)throw Error('PNG·JPEG·WebP 이미지 300KB 이하를 선택해 주세요.');
  return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('이미지를 읽지 못했습니다.'));reader.readAsDataURL(file);});
};
const text=(tag,content)=>{const el=document.createElement(tag);el.textContent=content;return el;};
$('create-form').addEventListener('submit',async event=>{
  event.preventDefault();$('create-error').textContent='';const button=event.submitter;button.disabled=true;
  try{
    const primaryChoice=value('primary-choice'),guardrailChoice=value('guardrail-choice');
    if(guardrailChoice===primaryChoice)throw Error('보호 지표는 주요 지표와 다른 응답을 선택해 주세요.');
    const guardrail=guardrailChoice==='none'?{choice:null,reason:value('guardrail-none-reason')}:{choice:guardrailChoice,maxIncreasePp:Number(value('guardrail-limit'))};
    const plan={schemaVersion:2,project:value('project'),name:value('name'),question:value('question'),variants:{A:{label:value('label-a'),image:await image('image-a')},B:{label:value('label-b'),image:await image('image-b')}},choices:[{key:'yes',label:value('choice-yes')},{key:'no',label:value('choice-no')}],design:{hypothesis:value('hypothesis'),audience:value('audience'),primary:{choice:primaryChoice,denominator:value('primary-denominator')},guardrail,observationDays:Number(value('observation-days')),targetPerArm:Number(value('target-per-arm')),minimumEffectPp:Number(value('minimum-effect-pp')),stoppingRule:value('stopping-rule')}};
    const created=await api('/api/qr/experiments',{method:'POST',body:JSON.stringify({plan}),headers:{Origin:location.origin}});
    $('result-id').value=created.experimentId;$('qr-entry').href=created.entryUrl;$('qr-entry').textContent=created.entryUrl;
    const qr=qrcode(0,'M');qr.addData(created.entryUrl);qr.make();$('qr-svg').innerHTML=qr.createSvgTag(5,4);
    $('created').hidden=false;$('created').scrollIntoView({block:'start'});
  }catch(error){$('create-error').textContent=error.message;}finally{button.disabled=false;}
});
$('load-results').addEventListener('click',async()=>{
  $('result-error').textContent='';$('results').replaceChildren();
  const id=value('result-id');if(!/^[a-f0-9]{32}$/.test(id)){$('result-error').textContent='실험 ID 32자리를 입력해 주세요.';return;}
  try{
    const data=await api('/api/qr/results/'+id);
    if(data.plan?.design){const plan=data.plan,d=plan.design;const guardrail=d.guardrail.choice===null?'미사용: '+d.guardrail.reason:d.guardrail.choice+' 응답 / 허용 증가폭 '+d.guardrail.maxIncreasePp+'%p';$('results').append(text('h3','게시된 실험 계획'));for(const line of [plan.project+' / '+plan.name,'가설: '+d.hypothesis,'대상: '+d.audience,'주요 지표: '+d.primary.choice+' 응답 / 분모 '+(d.primary.denominator==='assigned'?'배정':'노출'),'보호 지표: '+guardrail,'관측 '+d.observationDays+'일 / 안별 목표 '+d.targetPerArm+' / 최소 관심 효과 '+d.minimumEffectPp+'%p','종료 기준: '+d.stoppingRule])$('results').append(text('p',line));}
    else $('results').append(text('p','이 실험은 이전 형식으로 게시되어 사전 설계 기준이 저장되지 않았습니다.'));
    $('results').append(text('p','QR/링크 진입 요청 '+data.scans+'건'));
    const table=document.createElement('table'),head=document.createElement('tr');for(const label of ['안','배정 인원','실제 노출','첫 번째 응답','두 번째 응답'])head.append(text('th',label));table.append(head);
    for(const arm of ['A','B']){const row=document.createElement('tr'),item=data.arms[arm];for(const value of [arm,item.assigned,item.exposed,item.responses.yes,item.responses.no])row.append(text('td',value));table.append(row);}
    $('results').append(table);
    const hours=Object.entries(data.hourly||{}).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,24);
    if(hours.length){$('results').append(text('h3','최근 UTC 시간별 집계'));const hourly=document.createElement('table');for(const [hour,item] of hours){const row=document.createElement('tr');for(const value of [hour,'A '+item.A.assigned+'/'+item.A.exposed+'/'+item.A.responses,'B '+item.B.assigned+'/'+item.B.exposed+'/'+item.B.responses])row.append(text('td',value));hourly.append(row);}$('results').append(hourly);}
  }catch(error){$('result-error').textContent=error.message;}
});



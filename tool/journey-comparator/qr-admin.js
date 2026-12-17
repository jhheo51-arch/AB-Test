import qrcode from './qrcode-vendor.mjs';
const $=id=>document.getElementById(id);
const value=id=>$(id).value.trim();
const api=async(path,options={})=>{
  const response=await fetch(path,{...options,credentials:'same-origin',headers:{...(options.body?{'Content-Type':'application/json'}:{})}});
  const data=await response.json();if(!response.ok)throw Error(data.message||'요청을 완료하지 못했습니다.');return data;
};
const image=async id=>{
  const file=$(id).files[0];if(!file)return null;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>300000||file.size<12)throw Error('PNG·JPEG·WebP 이미지 300KB 이하를 선택해 주세요.');
  return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('이미지를 읽지 못했습니다.'));reader.readAsDataURL(file);});
};
const text=(tag,content)=>{const el=document.createElement(tag);el.textContent=content;return el;};
const drawQr=(target,url)=>{const qr=qrcode(0,'M');qr.addData(url);qr.make();target.innerHTML=qr.createSvgTag(5,4);};
async function loadMine(){
  try{
    const {experiments}=await api('/admin/qr/api/experiments');
    $('mine-list').replaceChildren();
    if(!experiments.length){$('mine-list').append(text('p','아직 게시한 실험이 없습니다.'));return;}
    for(const item of experiments){
      const row=document.createElement('p'),button=text('button','집계 보기');
      button.type='button';button.addEventListener('click',()=>{$('result-id').value=item.experimentId;$('load-results').click();});
      row.append(text('span',item.project+' / '+item.name+' · '),button);$('mine-list').append(row);
    }
  }catch(error){$('mine-error').textContent=error.message;}
}
loadMine();
$('claim-form').addEventListener('submit',async event=>{
  event.preventDefault();$('claim-error').textContent='';
  const button=event.submitter??$('claim-form').querySelector('button[type="submit"]');
  const experimentId=value('claim-id');
  if(!/^[a-f0-9]{32}$/.test(experimentId)){$('claim-error').textContent='실험 ID 32자리를 입력해 주세요.';return;}
  button.disabled=true;
  try{
    const data=await api('/admin/qr/api/experiments/'+experimentId+'/claim',{method:'POST',headers:{Origin:location.origin}});
    await loadMine();$('result-id').value=experimentId;$('load-results').click();
    $('claim-error').textContent=data.alreadyListed?'이미 내 목록에 연결된 실험입니다.':'기존 실험을 가져왔습니다.';
  }catch(error){$('claim-error').textContent=error.message;}finally{button.disabled=false;}
});
$('create-form').addEventListener('submit',async event=>{
  event.preventDefault();$('create-error').textContent='';const button=event.submitter??$('create-form').querySelector('button[type="submit"]');button.disabled=true;
  try{
    const primaryChoice=value('primary-choice'),guardrailChoice=value('guardrail-choice');
    if(guardrailChoice===primaryChoice)throw Error('보호 지표는 주요 지표와 다른 응답을 선택해 주세요.');
    const guardrail=guardrailChoice==='none'?{choice:null,reason:value('guardrail-none-reason')}:{choice:guardrailChoice,maxIncreasePp:Number(value('guardrail-limit'))};
    const sources=value('collection-sources').split(',').map(item=>item.trim()).filter(Boolean);
    const ctaFields=['cta-label-a','cta-url-a','cta-label-b','cta-url-b'].map(value);
    if(ctaFields.some(Boolean)&&!ctaFields.every(Boolean))throw Error('CTA를 사용하려면 A/B 문구와 HTTPS 주소를 모두 입력해 주세요.');
    const cta=ctaFields.every(Boolean)?{A:{label:ctaFields[0],url:ctaFields[1]},B:{label:ctaFields[2],url:ctaFields[3]}}:null;
    const plan={schemaVersion:2,project:value('project'),name:value('name'),question:value('question'),variants:{A:{label:value('label-a'),image:await image('image-a')},B:{label:value('label-b'),image:await image('image-b')}},choices:[{key:'yes',label:value('choice-yes')},{key:'no',label:value('choice-no')}],design:{hypothesis:value('hypothesis'),audience:value('audience'),primary:{choice:primaryChoice,denominator:value('primary-denominator')},guardrail,observationDays:Number(value('observation-days')),targetPerArm:Number(value('target-per-arm')),minimumEffectPp:Number(value('minimum-effect-pp')),stoppingRule:value('stopping-rule')},collection:{timezone:value('collection-timezone'),sources,cta}};
    const created=await api('/admin/qr/api/experiments',{method:'POST',body:JSON.stringify({plan})});
    $('result-id').value=created.experimentId;$('qr-entry').href=created.entryUrl;$('qr-entry').textContent=created.entryUrl;
    drawQr($('qr-svg'),created.entryUrl);
    $('source-links').replaceChildren();for(const source of sources){const url=created.entryUrl+'?src='+encodeURIComponent(source),block=document.createElement('div'),link=text('a',source+' 출처 링크');link.href=url;block.append(text('h3',source),link);const qr=document.createElement('div');qr.setAttribute('role','img');qr.setAttribute('aria-label',source+' 출처 QR 코드');drawQr(qr,url);block.append(qr);$('source-links').append(block);}
    const complete=created.entryUrl+'/complete';$('complete-url').href=complete;$('complete-url').textContent=complete;
    $('created').hidden=false;$('created').scrollIntoView({block:'start'});
    await loadMine();
  }catch(error){$('create-error').textContent=error.message;}finally{button.disabled=false;}
});
$('load-results').addEventListener('click',async()=>{
  $('result-error').textContent='';$('results').replaceChildren();
  const id=value('result-id');if(!/^[a-f0-9]{32}$/.test(id)){$('result-error').textContent='실험 ID 32자리를 입력해 주세요.';return;}
  try{
    const data=await api('/admin/qr/api/results/'+id);
    if(data.plan?.design){const plan=data.plan,d=plan.design;const guardrail=d.guardrail.choice===null?'미사용: '+d.guardrail.reason:d.guardrail.choice+' 응답 / 허용 증가폭 '+d.guardrail.maxIncreasePp+'%p';$('results').append(text('h3','게시된 실험 계획'));for(const line of [plan.project+' / '+plan.name,'가설: '+d.hypothesis,'대상: '+d.audience,'주요 지표: '+d.primary.choice+' 응답 / 분모 '+(d.primary.denominator==='assigned'?'배정':'노출'),'보호 지표: '+guardrail,'관측 '+d.observationDays+'일 / 안별 목표 '+d.targetPerArm+' / 최소 관심 효과 '+d.minimumEffectPp+'%p','종료 기준: '+d.stoppingRule])$('results').append(text('p',line));}
    else $('results').append(text('p','이 실험은 이전 형식으로 게시되어 사전 설계 기준이 저장되지 않았습니다.'));
    $('results').append(text('p','QR/링크 진입 요청 '+(data.entryRequests??data.scans)+'건'));
    const table=document.createElement('table'),head=document.createElement('tr');for(const label of ['안','배정 브라우저','랜딩','실제 노출','첫 번째 응답','두 번째 응답','CTA 클릭','완료 페이지'])head.append(text('th',label));table.append(head);
    for(const arm of ['A','B']){const row=document.createElement('tr'),item=data.arms[arm],collected=Boolean(data.plan?.collection),hasCta=Boolean(data.plan?.collection?.cta);for(const value of [arm,item.assigned,collected?item.landed:'미수집',item.exposed,item.responses.yes,item.responses.no,hasCta?item.clicks:'미수집',hasCta?item.conversions:'미수집'])row.append(text('td',value));table.append(row);}
    $('results').append(table);
    if(data.plan?.collection){$('results').append(text('p','집계 표시 시간대: '+data.plan.collection.timezone+' (원시 사건 시각과 시간별 집계는 UTC)'));const sourceTable=document.createElement('table');const header=document.createElement('tr');for(const label of ['첫 진입 출처','안','배정','랜딩','노출','응답','클릭','완료'])header.append(text('th',label));sourceTable.append(header);for(const [source,arms] of Object.entries(data.sources||{}))for(const arm of ['A','B']){const row=document.createElement('tr'),item=arms[arm],hasCta=Boolean(data.plan.collection.cta);for(const val of [source,arm,item.assigned,item.landed,item.exposed,item.responses,hasCta?item.clicks:'미수집',hasCta?item.conversions:'미수집'])row.append(text('td',val));sourceTable.append(row);}$('results').append(text('h3','출처별 수집'),sourceTable);}
    const hours=Object.entries(data.hourly||{}).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,24);
    if(hours.length){$('results').append(text('h3','최근 UTC 시간별 집계'));const hourly=document.createElement('table');for(const [hour,item] of hours){const row=document.createElement('tr');for(const value of [hour,'A '+item.A.assigned+'/'+item.A.exposed+'/'+item.A.responses,'B '+item.B.assigned+'/'+item.B.exposed+'/'+item.B.responses])row.append(text('td',value));hourly.append(row);}$('results').append(hourly);}
  }catch(error){$('result-error').textContent=error.message;}
});


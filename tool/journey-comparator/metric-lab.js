'use strict';
const $=id=>document.getElementById(id);
const nf=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:3});
const pct=x=>nf.format(x*100)+'%';
const cleanNumber=id=>{const s=$(id).value.trim();return s===''?NaN:Number(s);};
const row=(a,b)=>{const tr=document.createElement('tr');for(const value of [a,b]){const td=document.createElement('td');td.textContent=String(value);tr.append(td);}return tr;};
const pText=p=>p<0.001?'<0.001':nf.format(p);
function loadRecords(){
  try{
    const records=JSON.parse(localStorage.getItem('journey-comparator.history.v1')||'[]');
    if(!Array.isArray(records))throw Error('저장 형식이 올바르지 않습니다.');
    records.forEach((r,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=r.name||r.inputs?.situation||'이름 없는 실험';$('saved').append(o);});
    return records;
  }catch{$('source').textContent='저장 실험을 읽지 못했습니다. 직접 입력은 사용할 수 있습니다.';return [];}
}
const records=loadRecords();
$('saved').addEventListener('change',()=>{
  const i=$('saved').value;if(i==='')return;
  const r=records[Number(i)],v=r?.counts?.values||{};
  for(const [field,key] of [['a-num','hitsA'],['a-den','totalA'],['b-num','hitsB'],['b-den','totalB']])$(field).value=v[key]??'';
  $('confirmed').checked=false;
  $('kind').value='binary';
  $('source').textContent='불러온 집계: '+(r.demo?'합성 예시':'사용자 저장 실험')+' / '+(r.counts?.source||'출처 미상')+'. 설계 조건은 이 화면에서 다시 확인해야 합니다.';
});
$('calculate').addEventListener('click',()=>{
  $('error').textContent='';const result=$('result');result.replaceChildren();
  const aNumerator=cleanNumber('a-num'),aDenominator=cleanNumber('a-den'),bNumerator=cleanNumber('b-num'),bDenominator=cleanNumber('b-den');
  const kind=$('kind').value,confirmed=$('confirmed').checked;
  const sr=kind==='binary'?JourneyMetrics.srm(aDenominator,bDenominator,cleanNumber('allocation')/100):null;
  const r=kind==='binary'?JourneyMetrics.binary({aSuccess:aNumerator,aTotal:aDenominator,bSuccess:bNumerator,bTotal:bDenominator,confirmed:confirmed&&sr.status==='ok'&&!sr.flag}):JourneyMetrics.ratio({aNumerator,aDenominator,bNumerator,bDenominator});
  if(r.status==='invalid'){$('error').textContent=r.reason||'수치를 확인해 주세요.';return;}
  const secondaryEntered=['secondary-name','secondary-a','secondary-b'].some(id=>$(id).value.trim());
  let second=null;
  if(secondaryEntered){
    if(kind!=='binary'||!$('secondary-name').value.trim()){$('error').textContent='두 번째 지표는 이름과 이항 달성 수를 입력해 주세요.';return;}
    second=JourneyMetrics.binary({aSuccess:cleanNumber('secondary-a'),aTotal:aDenominator,bSuccess:cleanNumber('secondary-b'),bTotal:bDenominator,confirmed:r.status==='ok'});
    if(second.status==='invalid'){$('error').textContent='두 번째 지표의 A/B 달성 수를 확인해 주세요.';return;}
  }
  const funnelIds=['scans','landings','assigned','exposed','responded','clicked','converted'];
  const funnelEntered=funnelIds.some(id=>$('f-'+id).value.trim());
  let funnel=null;
  if(funnelEntered){
    funnel=JourneyMetrics.funnel(Object.fromEntries(funnelIds.map(id=>[id,cleanNumber('f-'+id)])));
    if(funnel.status==='invalid'){$('error').textContent=funnel.reason;return;}
  }
  let time=null;
  if($('time-input').value.trim()){
    const lines=$('time-input').value.trim().split(/\r?\n/);
    const parsed=lines.map(line=>{const cells=line.split(',').map(x=>x.trim());return cells.length===4&&[0,2,3].every(i=>/^\d+$/.test(cells[i]))?{hour:Number(cells[0]),arm:cells[1],total:Number(cells[2]),success:Number(cells[3])}:null;});
    time=parsed.includes(null)?{status:'invalid'}:JourneyMetrics.timeBuckets(parsed);
    if(time.status==='invalid'||!$('timezone').value.trim()){$('error').textContent='시간대와 시간별 집계 행을 확인해 주세요.';return;}
  }
  const title=document.createElement('p');title.textContent=($('metric-name').value.trim()||'이름 없는 지표')+' · '+$('role').selectedOptions[0].textContent+' · '+$('unit').value.trim();result.append(title);
  const detail=document.createElement('p');detail.textContent='분모: '+($('denominator').value.trim()||'미정')+' / 귀속 기간: '+($('window').value.trim()||'미정');result.append(detail);
  const table=document.createElement('table');const body=document.createElement('tbody');body.append(row('A',aNumerator+' / '+aDenominator+' = '+pct(r.a)),row('B',bNumerator+' / '+bDenominator+' = '+pct(r.b)),row('B−A',nf.format(r.diffPp)+'%p'),row('상대 변화',r.relative===null?'계산 불가':pct(r.relative)));table.append(body);result.append(table);
  const inference=document.createElement('p');
  inference.textContent=r.status==='ok'?'95% 신뢰구간(B−A): '+nf.format(r.ci[0]*100)+' ~ '+nf.format(r.ci[1]*100)+'%p / Fisher 양측 p='+pText(r.p)+(second?' / Holm 조정 p='+pText(JourneyMetrics.holm([r.p,second.p])[0]):''):'기술 통계만 표시: '+(kind==='ratio'?'단위별 분자·분모와 검증된 분산 추정법이 없습니다.':sr.flag?'배정 비율 이상 원인 확인이 필요합니다.':'실험 조건 또는 배정 비율 입력을 확인해야 합니다.');result.append(inference);
  if(second){const el=document.createElement('p');el.textContent=$('secondary-name').value.trim()+' · A '+pct(second.a)+' / B '+pct(second.b)+' / B−A '+nf.format(second.diffPp)+'%p'+(second.status==='ok'?' / Fisher p='+pText(second.p)+' / Holm 조정 p='+pText(JourneyMetrics.holm([r.p,second.p])[1]):' / 기술 통계만 표시');result.append(el);}
  if(kind==='binary'){
    const diagnostic=document.createElement('p');diagnostic.className=sr.flag?'warning':'hint';
    diagnostic.textContent=sr.status==='invalid'?'배정 비율 입력을 확인해 주세요.':sr.flag?'배정 비율 이상 경고(SRM p='+(sr.p<0.001?'<0.001':nf.format(sr.p))+'): 원인 확인 전 효과를 확정하지 마세요.':'배정 비율 진단 p='+(sr.p<0.001?'<0.001':nf.format(sr.p))+' (배정 인원 분모라는 가정).';result.append(diagnostic);
  }
  if(funnel){const el=document.createElement('p');el.textContent='QR 퍼널: 스캔→랜딩 '+(funnel.landingRate===null?'계산 불가':pct(funnel.landingRate))+' / 배정→실제 노출 '+(funnel.exposureRate===null?'계산 불가':pct(funnel.exposureRate))+' / 실제 노출→응답 '+(funnel.responseRate===null?'계산 불가':pct(funnel.responseRate))+' / 실제 노출→클릭 '+(funnel.clickRate===null?'계산 불가':pct(funnel.clickRate))+' / 배정→전환 '+(funnel.conversionRate===null?'계산 불가':pct(funnel.conversionRate))+' / 포스터 CTR: 측정 불가';result.append(el);}
  if(time){const heading=document.createElement('h3');heading.textContent='시간대별 기술 통계 · '+$('timezone').value.trim();result.append(heading);const t=document.createElement('table');const body=document.createElement('tbody');for(const item of time.rows)body.append(row(item.hour+'시', 'A '+item.A.success+'/'+item.A.total+' · B '+item.B.success+'/'+item.B.total+' · 차이 '+(item.diffPp===null?'비교 불가':nf.format(item.diffPp)+'%p')));t.append(body);result.append(t);}
});


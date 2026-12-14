'use strict';
const $=id=>document.getElementById(id);
const nf=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:3});
const pct=x=>nf.format(x*100)+'%';
const cleanNumber=id=>{const s=$(id).value.trim();return s===''?NaN:Number(s);};
const row=(a,b)=>{const tr=document.createElement('tr');for(const value of [a,b]){const td=document.createElement('td');td.textContent=String(value);tr.append(td);}return tr;};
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
  const title=document.createElement('p');title.textContent=($('metric-name').value.trim()||'이름 없는 지표')+' · '+$('role').selectedOptions[0].textContent+' · '+$('unit').value.trim();result.append(title);
  const detail=document.createElement('p');detail.textContent='분모: '+($('denominator').value.trim()||'미정')+' / 귀속 기간: '+($('window').value.trim()||'미정');result.append(detail);
  const table=document.createElement('table');const body=document.createElement('tbody');body.append(row('A',aNumerator+' / '+aDenominator+' = '+pct(r.a)),row('B',bNumerator+' / '+bDenominator+' = '+pct(r.b)),row('B−A',nf.format(r.diffPp)+'%p'),row('상대 변화',r.relative===null?'계산 불가':pct(r.relative)));table.append(body);result.append(table);
  const inference=document.createElement('p');
  inference.textContent=r.status==='ok'?'95% 신뢰구간(B−A): '+nf.format(r.ci[0]*100)+' ~ '+nf.format(r.ci[1]*100)+'%p / Fisher 양측 p='+(r.p<0.001?'<0.001':nf.format(r.p)):'기술 통계만 표시: '+(kind==='ratio'?'단위별 분자·분모와 검증된 분산 추정법이 없습니다.':sr.flag?'배정 비율 이상 원인 확인이 필요합니다.':'실험 조건 또는 배정 비율 입력을 확인해야 합니다.');result.append(inference);
  if(kind==='binary'){
    const diagnostic=document.createElement('p');diagnostic.className=sr.flag?'warning':'hint';
    diagnostic.textContent=sr.status==='invalid'?'배정 비율 입력을 확인해 주세요.':sr.flag?'배정 비율 이상 경고(SRM p='+(sr.p<0.001?'<0.001':nf.format(sr.p))+'): 원인 확인 전 효과를 확정하지 마세요.':'배정 비율 진단 p='+(sr.p<0.001?'<0.001':nf.format(sr.p))+' (배정 인원 분모라는 가정).';result.append(diagnostic);
  }
});


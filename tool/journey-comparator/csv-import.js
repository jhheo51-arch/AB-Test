/* A/B aggregate CSV contract. No customer rows, network requests or coercion. */
(() => {
  'use strict';
  const headers=['실험명','데이터구분','그룹','배정인원','목표달성인원','수신철회인원','집계시작일','집계종료일','원본자료위치','추출담당자'];
  const limit=65536;
  function parse(text) {
    const errors=[];
    const fail=(message)=>({ok:false,errors:[message]});
    if(typeof text!=='string'||new TextEncoder().encode(text).length>limit)return fail('CSV는 64KB 이하로 올려 주세요. 고객별 원자료가 아니라 A/B 집계 두 행만 사용합니다.');
    text=text.replace(/^\uFEFF/,'');
    if(!text.trim())return fail('파일이 비어 있습니다. 양식을 내려받아 A안과 B안 집계를 채워 주세요.');
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(text))return fail('읽을 수 없는 문자가 있습니다. CSV UTF-8(쉼표로 분리)로 다시 저장해 주세요.');
    const rows=[];let cells=[],value='',quoted=false,closed=false,line=1,start=1;
    const finishCell=()=>{cells.push(value.trim());value='';closed=false;};
    const finishRow=()=>{finishCell();if(cells.some(c=>c!==''))rows.push({cells,line:start});cells=[];start=line+1;};
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){
        if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}
        else{value+=c;if(c==='\n')line++;}
      }else if(c===','){finishCell();}
      else if(c==='\n'||c==='\r'){
        finishRow();if(c==='\r'&&text[i+1]==='\n')i++;line++;
      }else if(c==='"'){
        if(value!==''||closed)return fail(line+'행: 따옴표 위치가 올바르지 않습니다. Excel에서 CSV UTF-8로 다시 저장해 주세요.');
        quoted=true;
      }else{
        if(closed&&!/[ \t]/.test(c))return fail(line+'행: 닫는 따옴표 뒤에는 쉼표나 줄바꿈이 필요합니다.');
        if(!closed)value+=c;
      }
    }
    if(quoted)return fail(start+'행: 닫히지 않은 따옴표가 있습니다.');
    finishRow();
    const columns=rows[0]?.cells||[];
    if(new Set(columns).size!==columns.length)return fail('첫 행에 중복된 열 이름이 있습니다. 내려받은 양식의 열 이름을 한 번씩만 사용하세요.');
    const missing=headers.filter(h=>!columns.includes(h)),unknown=columns.filter(h=>!headers.includes(h));
    if(missing.length||unknown.length)return fail('열 이름을 확인해 주세요.'+(missing.length?' 필요한 열: '+missing.join(', ')+'.':'')+(unknown.length?' 양식에 없는 열 '+unknown.length+'개를 제외하세요.':'')+' 고객별 원자료는 가져오지 않습니다.');
    if(rows.length!==3)return fail('A안과 B안 집계가 각각 한 행씩 필요합니다. 현재 데이터는 '+(rows.length-1)+'행입니다. 여러 기간이나 실험을 합치지 마세요.');
    const data=[];
    const dateValid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
    for(const row of rows.slice(1)){
      if(row.cells.length!==columns.length){errors.push(row.line+'행: 열 수가 양식과 다릅니다. 값 안의 쉼표는 큰따옴표로 감싸 주세요.');continue;}
      const d=Object.fromEntries(columns.map((h,i)=>[h,row.cells[i]]));data.push(d);
      const error=(h,msg)=>errors.push(row.line+'행 '+h+': '+msg);
      for(const h of headers)if(!d[h])error(h,'값을 입력해 주세요. 모르는 인원을 0으로 채우지 마세요.');
      if(d.그룹&&!['A','B'].includes(d.그룹))error('그룹','A 또는 B만 입력하세요.');
      if(d.데이터구분&&!['가상','사용자'].includes(d.데이터구분))error('데이터구분','교육용 예제는 가상, 직접 준비한 집계는 사용자로 입력하세요.');
      for(const h of ['배정인원','목표달성인원','수신철회인원']){
        if(d[h]&&(!/^\d+$/.test(d[h])||!Number.isSafeInteger(Number(d[h]))||Number(d[h])<(h==='배정인원'?1:0)))error(h,(h==='배정인원'?'1 이상':'0 이상')+'의 정수를 입력하세요. 쉼표, %, 소수와 수식은 사용할 수 없습니다.');
      }
      for(const h of ['목표달성인원','수신철회인원'])if(/^\d+$/.test(d[h])&&/^\d+$/.test(d.배정인원)&&Number(d[h])>Number(d.배정인원))error(h,'배정인원보다 많을 수 없습니다.');
      for(const h of ['집계시작일','집계종료일'])if(d[h]&&!dateValid(d[h]))error(h,'실제로 존재하는 날짜를 YYYY-MM-DD로 입력하세요. 예: 2026-11-01.');
      if(dateValid(d.집계시작일)&&dateValid(d.집계종료일)&&d.집계시작일>d.집계종료일)error('집계종료일','시작일과 같거나 그 이후여야 합니다.');
      for(const [h,max] of [['실험명',120],['원본자료위치',300],['추출담당자',80]]){
        if(d[h].length>max)error(h,max+'자 이내로 입력하세요.');
        if(/[\r\n\t]/.test(d[h]))error(h,'한 줄로 입력하세요.');
        if(/^[=+\-@]/.test(d[h]))error(h,'수식으로 해석될 수 있는 시작 문자는 사용할 수 없습니다.');
      }
    }
    if(data.length===2){
      if(new Set(data.map(d=>d.그룹)).size!==2||!data.some(d=>d.그룹==='A')||!data.some(d=>d.그룹==='B'))errors.push('그룹: A와 B가 각각 한 번씩 있어야 합니다. 중복되거나 누락된 그룹을 확인하세요.');
      for(const h of ['실험명','데이터구분','집계시작일','집계종료일','원본자료위치','추출담당자'])if(data[0][h]!==data[1][h])errors.push(h+': A안과 B안에 같은 값을 입력하세요. 같은 실험과 기간의 집계만 비교합니다.');
    }
    if(errors.length)return {ok:false,errors};
    const values={};for(const d of data){values['total'+d.그룹]=String(Number(d.배정인원));values['hits'+d.그룹]=String(Number(d.목표달성인원));values['withdraw'+d.그룹]=String(Number(d.수신철회인원));}
    const d=data[0];
    return {ok:true,name:d.실험명,synthetic:d.데이터구분==='가상',values,provenance:{location:d.원본자료위치,period:d.집계시작일+' ~ '+d.집계종료일,owner:d.추출담당자}};
  }
  globalThis.JourneyCSV=Object.freeze({headers,limit,parse});
})();

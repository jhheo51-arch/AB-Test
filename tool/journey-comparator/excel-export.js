/* Artifact Tool-authored workbook template, filled locally. No network data upload. */
(() => {
  'use strict';
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const encoder=new TextEncoder();
  let templatePromise;
  // Uncompressed ZIP avoids a runtime dependency and keeps the workbook portable.
  function zip(parts) {
    const chunks=[],directory=[];let offset=0;
    const crc32=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
    for(const [path,text] of Object.entries(parts)){
      const name=encoder.encode(path),data=encoder.encode(text),crc=crc32(data);
      const head=new Uint8Array(30+name.length),v=new DataView(head.buffer);
      v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);
      v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);head.set(name,30);
      const central=new Uint8Array(46+name.length),d=new DataView(central.buffer);
      d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);
      d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);central.set(name,46);
      chunks.push(head,data);directory.push(central);offset+=head.length+data.length;
    }
    const size=directory.reduce((s,x)=>s+x.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);
    v.setUint32(0,0x06054b50,true);v.setUint16(8,directory.length,true);v.setUint16(10,directory.length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
    return new Blob([...chunks,...directory,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  async function build(data) {
    if(!templatePromise)templatePromise=fetch('execution-template.json?v=20261208').then(r=>{if(!r.ok)throw Error('template');return r.json();}).catch(e=>{templatePromise=null;throw e;});
    const parts={...await templatePromise},docs=[1,2,3,4].map(i=>new DOMParser().parseFromString(parts['xl/worksheets/sheet'+i+'.xml'],'application/xml'));
    function put(sheet,address,value,width=65) {
      const doc=docs[sheet],rowNo=address.match(/\d+/)[0],row=doc.querySelector('row[r="'+rowNo+'"]');
      const cell=doc.querySelector('c[r="'+address+'"]');if(!row||!cell)throw Error('template cell '+address);
      cell.replaceChildren();cell.removeAttribute('t');
      if(value===null||value===undefined||value==='')return;
      if(typeof value==='number'&&Number.isFinite(value)) {const v=doc.createElementNS(ns,'v');v.textContent=String(value);cell.append(v);}
      else {cell.setAttribute('t','inlineStr');const is=doc.createElementNS(ns,'is'),t=doc.createElementNS(ns,'t');t.setAttribute('xml:space','preserve');t.textContent=String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');is.append(t);cell.append(is);
        const lines=String(value).split('\n').reduce((n,s)=>n+Math.max(1,Math.ceil([...s].reduce((a,c)=>a+(c.charCodeAt(0)>255?2:1),0)/width)),0);
        row.setAttribute('ht',String(Math.max(Number(row.getAttribute('ht'))||20,Math.min(409,lines*15+8))));row.setAttribute('customHeight','1');
      }
    }
    const value=data.values||{},criteria=data.criteria||{},source=data.source||{};
    const count=k=>value[k]===''||value[k]==null?null:Number(value[k]);
    const known=(v,unit)=>v==null?'미설정':v+unit;
    const stamp=new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST';
    const intro='엑셀 수정은 Lab에 자동 반영되지 않습니다. 집계입력 시트만 CSV UTF-8로 저장해 같은 실험에 다시 올리세요. 판정은 Lab에서 다시 계산합니다.';
    put(0,'B5','실험명');put(0,'C5',data.name,100);put(0,'B6','내려받은 시각');put(0,'C6',stamp);
    data.rows.forEach((r,i)=>{put(0,'B'+(i+8),r[1],24);put(0,'C'+(i+8),r[2],100);});
    put(0,'B17','사용 방법');put(0,'C17',intro,100);
    const dates=String(source.period||'').match(/\d{4}-\d{2}-\d{2}/g)||[];
    for(const [i,lane] of ['A','B'].entries()){
      const row=[data.name,data.synthetic?'가상':'사용자',lane,count('total'+lane),count('hits'+lane),count('withdraw'+lane),dates[0]||'',dates[1]||'',source.location||'',source.owner||''];
      row.forEach((v,c)=>put(1,String.fromCharCode(65+c)+(i+2),v,c===0?38:c===8?45:18));
    }
    put(2,'B5','실험명');put(2,'C5',data.name,28);put(2,'B6','판정 기록 시각');put(2,'C6',stamp,28);put(2,'B7','집계 기간');put(2,'C7',source.period||'미입력',28);
    data.checks.forEach((c,i)=>{put(2,'B'+(i+10),c.label,24);put(2,'C'+(i+10),c.status,28);put(2,'D'+(i+10),c.evidence,85);});
    put(2,'B13','B안 최종 확대');put(2,'C13',data.rollout[0],28);put(2,'D13',data.conclusion,85);
    put(2,'B15','판정의 적용 범위');put(2,'D15','이 시트는 내려받을 당시의 기록입니다. 엑셀에서 집계를 바꿔도 이 판정은 바뀌지 않습니다. 수정한 CSV를 Lab에 올리고 새 결과를 받으세요.',85);
    put(2,'B17','판정 당시 A안');put(2,'D17','배정 '+(value.totalA||'미입력')+'명 / 달성 '+(value.hitsA||'미입력')+'명 / 철회 '+(value.withdrawA||'미입력')+'명');
    put(2,'B18','판정 당시 B안');put(2,'D18','배정 '+(value.totalB||'미입력')+'명 / 달성 '+(value.hitsB||'미입력')+'명 / 철회 '+(value.withdrawB||'미입력')+'명');
    put(2,'B20','원본 자료 위치');put(2,'D20',source.location||'미입력',85);put(2,'B21','추출 담당자');put(2,'D21',source.owner||'미입력');
    put(2,'B23','데이터 구분');put(2,'D23',data.synthetic?'교육용 가상 집계':'사용자가 입력한 집계 (원자료 진위는 별도 확인)');
    put(2,'B24','CSV 이력');put(2,'D24',data.csvTrace||'직접 입력');
    const tasks=[
      ['대상과 배정',data.plan.assignment],['A안과 B안',data.rows[2][2]],['성과와 보호 지표',data.plan.metric],
      ['종료 조건',data.plan.stopping+'\n목표 표본(각 안): '+known(criteria.sampleSize,'명')],
      ['최소 개선폭','차이(B−A)의 95% 신뢰구간 하한 > '+known(criteria.minLift,'%p')],
      ['수신 철회 기준','철회율 차이(B−A)의 95% 신뢰구간 상한 ≤ '+known(criteria.maxOptOut,'%p')],
      ['자료 대조',data.plan.data.join('\n')],['실행 승인','첫 안내 시점, 고객 동의, 비용과 운영 여력을 담당자가 확인합니다. 검토 완료는 자동 발송이 아닙니다.']
    ];
    put(3,'B5',data.name,24);
    tasks.forEach((r,i)=>{put(3,'B'+(i+7),r[0],24);put(3,'C'+(i+7),r[1],78);});
    put(3,'B17','집계 후 재판정');put(3,'C17',intro,78);
    put(3,'B19','날짜와 출처');put(3,'C19','집계입력의 시작일과 종료일은 YYYY-MM-DD로 채워 주세요. 원래 기간: '+(source.period||'미입력')+'\n모르는 인원은 빈칸으로 두세요. 0명은 실제 0명을 확인한 경우에만 입력합니다.',78);
    docs.forEach((doc,i)=>{if(doc.querySelector('parsererror'))throw Error('xml');parts['xl/worksheets/sheet'+(i+1)+'.xml']=new XMLSerializer().serializeToString(doc);});
    return zip(parts);
  }
  globalThis.JourneyExcel=Object.freeze({build});
})();

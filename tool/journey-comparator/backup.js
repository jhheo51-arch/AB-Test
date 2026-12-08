/* Versioned, local-only experiment backups. No browser state outside records is exported. */
(function(root){
  'use strict';
  const FORMAT='ab-journey-lab-backup',VERSION=1,LIMIT=5*1024*1024;
  const fail=(path,message)=>{throw Error(path+': '+message);};
  const string=(v,p)=>{if(typeof v!=='string'||v.length>50000)fail(p,'글자 형식 또는 길이가 올바르지 않습니다.');};
  const bool=(v,p)=>{if(typeof v!=='boolean')fail(p,'참/거짓 값이 필요합니다.');};
  const finite=(v,p)=>{if(typeof v!=='number'||!Number.isFinite(v))fail(p,'유한한 숫자가 필요합니다.');};
  const id=(v,p)=>{if(typeof v!=='string'||! /^[a-zA-Z0-9_-]{1,160}$/.test(v))fail(p,'기록 식별자가 올바르지 않습니다.');};
  const date=(v,p)=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T.*Z$/.test(v)||!Number.isFinite(Date.parse(v)))fail(p,'저장 시각이 올바르지 않습니다.');};
  const choice=values=>(v,p)=>{if(!values.includes(v))fail(p,'지원하지 않는 값입니다.');};
  const object=(fields,required=[])=>(v,p)=>{
    if(!v||typeof v!=='object'||Array.isArray(v))fail(p,'객체가 필요합니다.');
    for(const k of required)if(!Object.hasOwn(v,k))fail(p+'.'+k,'필수 항목이 없습니다.');
    for(const k of Object.keys(v)){if(!Object.hasOwn(fields,k))fail(p+'.'+k,'지원하지 않는 항목입니다.');fields[k](v[k],p+'.'+k);}
  };
  const array=(check,min=0,max=50000)=>(v,p)=>{if(!Array.isArray(v)||v.length<min||v.length>max)fail(p,'목록 개수가 허용 범위를 벗어났습니다.');v.forEach((item,i)=>check(item,p+'['+(i+1)+']'));};
  const amount=(v,p)=>{if(typeof v==='number'){finite(v,p);return;}string(v,p);if(v.length>64)fail(p,'인원 입력이 너무 깁니다.');};
  const values=object(Object.fromEntries(['totalA','hitsA','withdrawA','totalB','hitsB','withdrawB'].map(k=>[k,amount])));
  const counts=object({values,source:choice(['manual','sample','sampleEdited','library','csv','csvEdited']),complete:bool},['values','source','complete']);
  const provenance=object({location:string,period:string,owner:string});
  const criteria=object({sampleSize:finite,minLift:finite,maxOptOut:finite});
  const csv=object({fileName:string,importedAt:date,revision:(v,p)=>{if(!Number.isSafeInteger(v)||v<1)fail(p,'적용 횟수가 올바르지 않습니다.');},synthetic:bool,restoredAt:date,
    original:object({name:string,values,provenance},['name','values','provenance'])},['fileName','importedAt','synthetic','original']);
  const verdict=object({values,comparison:object({audit:string,decision:choice(['결과 대기','입력 확인','판단 보류','A안 승자','B안 승자']),reason:string,evidence:string,expansionLower:(v,p)=>{if(v!==null)finite(v,p);},legacySample:bool},['decision','reason','evidence']),rollout:array(string,2,2)},['comparison','rollout']);
  const snapshot=object({name:string,synthetic:bool,demo:bool,counts,provenance,criteria,csvImport:csv,verdict},['verdict']);
  const event=object({id,at:date,kind:choice(['import','update','restore']),before:snapshot,after:snapshot,restoredFrom:object({eventId:id,side:choice(['before','after'])},['eventId','side'])},['id','at','kind','before','after']);
  const record=object({id,backupOriginId:id,name:string,inputs:object({situation:string,a:string,b:string},['situation']),demo:bool,synthetic:bool,
    origin:choice(['sample','gemini','manual','library']),customer:string,step:(v,p)=>{if(!Number.isInteger(v)||v<0||v>3)fail(p,'여정 단계가 올바르지 않습니다.');},category:string,caseId:id,
    plan:object({hypothesis:string,assignment:string,metric:string,stopping:string,a:array(string,4,4),b:array(string,4,4),data:array(string,1,100)},['hypothesis','assignment','metric','stopping','a','b','data']),
    criteria,provenance,counts,csvImport:csv,csvHistory:array(event)},['id','inputs','plan','demo']);
  function validateRecords(records){
    array(record,1,100)(records,'실험');const ids=new Set();
    for(const r of records){
      if(ids.has(r.id))fail('실험','파일 안에 같은 실험 ID가 중복됐습니다.');ids.add(r.id);
      const events=new Set();for(const e of r.csvHistory||[]){
        if(events.has(e.id))fail('이력','같은 이력 ID가 중복됐습니다.');
        if(e.restoredFrom&&!events.has(e.restoredFrom.eventId))fail('이력','복원 대상 이력이 없습니다.');events.add(e.id);
      }
    }
    return records;
  }
  function stable(value){
    if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
    if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
    return JSON.stringify(value);
  }
  async function digest(value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(value)));return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');}
  async function encode(records){
    const clean=JSON.parse(JSON.stringify(records));validateRecords(clean);
    const payload={format:FORMAT,version:VERSION,exportedAt:new Date().toISOString(),records:clean};
    const text=JSON.stringify({...payload,checksum:await digest(payload)},null,2);
    if(new TextEncoder().encode(text).length>LIMIT)fail('백업','5MB를 넘습니다. 실험을 하나씩 선택해 백업해 주세요.');
    return text;
  }
  async function decode(text){
    if(new TextEncoder().encode(text).length>LIMIT)fail('백업','5MB 이하 파일만 가져올 수 있습니다.');
    let data;try{data=JSON.parse(text.replace(/^\uFEFF/,''));}catch{fail('백업','JSON 파일을 읽지 못했습니다. 내려받은 백업 파일을 선택해 주세요.');}
    if(data?.format!==FORMAT||data?.version!==VERSION)fail('백업','지원하지 않는 파일 또는 버전입니다. Journey Lab에서 받은 백업 JSON을 선택해 주세요.');
    object({format:string,version:finite,exportedAt:date,records:validateRecords,checksum:string},['format','version','exportedAt','records','checksum'])(data,'백업');
    const {checksum,...payload}=data;
    if(checksum!==await digest(payload))fail('백업','파일 내용이 변경되거나 손상됐습니다. 원본 백업을 다시 선택해 주세요.');
    return payload;
  }
  function comparable(r){const {id,backupOriginId,...content}=r;return stable(content);}
  function merge(existing,incoming,newId=()=>crypto.randomUUID()){
    const next=[...existing],items=[];
    for(const source of incoming){
      const origin=source.backupOriginId||source.id;
      const candidates=next.filter(r=>r.id===source.id||r.id===origin||r.backupOriginId===origin);
      if(candidates.some(r=>comparable(r)===comparable(source))){items.push({record:source,action:'skip'});continue;}
      const copy=structuredClone(source),collision=next.some(r=>r.id===source.id);
      if(collision){copy.id=newId();copy.backupOriginId=origin;}
      next.push(copy);items.push({record:copy,action:collision?'copy':'add'});
    }
    if(next.length>100)fail('가져오기','합치면 내 실험이 100개를 넘습니다. 기존 기록은 바꾸지 않습니다. 필요한 실험만 백업해 가져와 주세요.');
    return {records:next,items};
  }
  root.JourneyBackup=Object.freeze({encode,decode,merge,validateRecords,limit:LIMIT});
})(globalThis);

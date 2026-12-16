const clean=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;
const validImage=value=>{
  if(value===null)return true;
  if(typeof value!=='string'||value.length>410000)return false;
  const match=/^data:(image\/png|image\/jpeg|image\/webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)return false;
  let bytes;try{bytes=atob(match[2]);}catch{return false;}
  if(bytes.length<12||bytes.length>300000)return false;
  if(match[1]==='image/png')return bytes.startsWith('\x89PNG\r\n\x1a\n');
  if(match[1]==='image/jpeg')return bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216&&bytes.charCodeAt(2)===255;
  return bytes.startsWith('RIFF')&&bytes.slice(8,12)==='WEBP';
};
const positiveNumber=(value,max)=>typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=max;
const positiveInteger=(value,max)=>Number.isInteger(value)&&value>0&&value<=max;

function validateDesign(value,choices){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('실험 설계 계획이 필요합니다.');
  const hypothesis=clean(value.hypothesis,1000),audience=clean(value.audience,500),stoppingRule=clean(value.stoppingRule,500);
  if(!hypothesis||!audience||!stoppingRule)throw Error('가설, 대상과 종료 기준을 입력해 주세요.');
  const keys=new Set(choices.map(item=>item.key));
  const primary=value.primary;
  if(!primary||!keys.has(primary.choice)||!['assigned','exposed'].includes(primary.denominator))throw Error('주요 지표의 응답과 분모를 확인해 주세요.');
  const guardrail=value.guardrail;
  let normalizedGuardrail;
  if(!guardrail||typeof guardrail!=='object')throw Error('보호 지표 또는 미사용 사유가 필요합니다.');
  if(guardrail.choice===null){
    const reason=clean(guardrail.reason,300);
    if(!reason)throw Error('보호 지표를 사용하지 않는 사유가 필요합니다.');
    normalizedGuardrail={choice:null,reason};
  }else{
    if(!keys.has(guardrail.choice)||guardrail.choice===primary.choice||typeof guardrail.maxIncreasePp!=='number'||!Number.isFinite(guardrail.maxIncreasePp)||guardrail.maxIncreasePp<0||guardrail.maxIncreasePp>100)throw Error('보호 지표의 응답과 허용 증가폭을 확인해 주세요.');
    normalizedGuardrail={choice:guardrail.choice,maxIncreasePp:guardrail.maxIncreasePp};
  }
  if(!positiveInteger(value.observationDays,365))throw Error('관측 기간은 1~365일이어야 합니다.');
  if(!positiveInteger(value.targetPerArm,10000000))throw Error('안별 목표 배정 수를 확인해 주세요.');
  if(!positiveNumber(value.minimumEffectPp,100))throw Error('최소 관심 효과는 0보다 큰 %p 값이어야 합니다.');
  return {hypothesis,audience,primary:{choice:primary.choice,denominator:primary.denominator},guardrail:normalizedGuardrail,observationDays:value.observationDays,targetPerArm:value.targetPerArm,minimumEffectPp:value.minimumEffectPp,stoppingRule};
}

function validateCollection(value){
  if(value==null)return null;
  if(typeof value!=='object'||Array.isArray(value))throw Error('수집 설정을 확인해 주세요.');
  let timezone;try{timezone=new Intl.DateTimeFormat('en',{timeZone:value.timezone}).resolvedOptions().timeZone;}catch{throw Error('IANA 시간대를 확인해 주세요.');}
  if(!Array.isArray(value.sources)||value.sources.length>12)throw Error('출처 키는 12개 이하로 입력해 주세요.');
  const sources=value.sources.map(source=>typeof source==='string'&&/^[a-z][a-z0-9_-]{0,30}$/.test(source)?source:null);
  if(sources.includes(null)||new Set(sources).size!==sources.length||sources.includes('default'))throw Error('출처 키는 중복 없는 영문 슬러그여야 합니다.');
  const cta=value.cta;
  if(cta==null)return {timezone,sources,cta:null};
  if(typeof cta!=='object'||Object.keys(cta).sort().join(',')!=='A,B')throw Error('A/B CTA 설정을 확인해 주세요.');
  const normalizedCta={};
  for(const arm of ['A','B']){
    const item=cta[arm],label=clean(item?.label,80);
    let url;try{url=new URL(item?.url);}catch{throw Error('CTA 목적지는 HTTPS URL이어야 합니다.');}
    if(!label||url.protocol!=='https:'||url.username||url.password||url.hash||url.href.length>2000)throw Error('CTA 문구와 HTTPS 목적지를 확인해 주세요.');
    normalizedCta[arm]={label,url:url.href};
  }
  return {timezone,sources,cta:normalizedCta};
}

export function validatePlan(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('실험 계획 형식이 올바르지 않습니다.');
  const project=clean(value.project,80),name=clean(value.name,80),question=clean(value.question,300);
  const variants=value.variants,choices=value.choices;
  if(!project||!name||!question||!variants||Object.keys(variants).sort().join(',')!=='A,B'||!Array.isArray(choices)||choices.length!==2)throw Error('프로젝트, 실험명, 질문, A/B안과 응답 두 개가 필요합니다.');
  const schemaVersion=value.schemaVersion??(value.design?2:1);
  if(![1,2].includes(schemaVersion))throw Error('지원하지 않는 실험 계획 버전입니다.');
  const normalized={schemaVersion,project,name,question,variants:{},choices:[],design:null,collection:null};
  for(const arm of ['A','B']){
    const candidate=variants[arm];
    if(!candidate||!clean(candidate.label,180)||!validImage(candidate.image))throw Error('변형 문구 또는 이미지 형식을 확인해 주세요.');
    normalized.variants[arm]={label:clean(candidate.label,180),image:candidate.image};
  }
  const keys=new Set();
  for(const item of choices){
    const key=item&&typeof item.key==='string'&&/^[a-z][a-z0-9_]{0,20}$/.test(item.key)?item.key:null;
    const label=item&&clean(item.label,80);
    if(!key||!label||keys.has(key))throw Error('응답 키와 문구를 확인해 주세요.');
    keys.add(key);normalized.choices.push({key,label});
  }
  if(schemaVersion===2)normalized.design=validateDesign(value.design,normalized.choices);
  if(value.collection!==undefined)normalized.collection=validateCollection(value.collection);
  return normalized;
}

export function chooseVariant(byte){
  if(!Number.isInteger(byte)||byte<0||byte>255)throw Error('무작위 바이트가 올바르지 않습니다.');
  return byte<128?'A':'B';
}

export function summarize(events,plan){
  const result={scans:0,posterImpressions:null,arms:{A:{assigned:0,exposed:0,responses:{}},B:{assigned:0,exposed:0,responses:{}}}};
  for(const arm of ['A','B'])for(const choice of plan.choices)result.arms[arm].responses[choice.key]=0;
  for(const event of events){
    if(event.type==='scan'){result.scans++;continue;}
    if(!['A','B'].includes(event.arm))continue;
    const arm=result.arms[event.arm];
    if(event.type==='assignment')arm.assigned++;
    if(event.type==='exposure')arm.exposed++;
    if(event.type==='response'&&Object.hasOwn(arm.responses,event.choice))arm.responses[event.choice]++;
  }
  return result;
}



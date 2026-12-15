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

export function validatePlan(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('실험 계획 형식이 올바르지 않습니다.');
  const project=clean(value.project,80),name=clean(value.name,80),question=clean(value.question,300);
  const variants=value.variants,choices=value.choices;
  if(!project||!name||!question||!variants||Object.keys(variants).sort().join(',')!=='A,B'||!Array.isArray(choices)||choices.length!==2)throw Error('프로젝트, 실험명, 질문, A/B안과 응답 두 개가 필요합니다.');
  const normalized={project,name,question,variants:{},choices:[]};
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


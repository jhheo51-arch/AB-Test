import {validatePlan,chooseVariant} from './qr-core.mjs';

const json=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const validParticipant=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const metrics=()=>({assigned:0,landed:0,exposed:0,responses:0,clicks:0,conversions:0});
function upgrade(counts,plan){
  counts.entryRequests??=counts.scans??0;counts.scans??=counts.entryRequests;
  counts.sources??={};
  for(const source of ['default',...(plan.collection?.sources||[])])counts.sources[source]??={A:metrics(),B:metrics()};
  for(const arm of ['A','B'])for(const field of ['landed','clicks','conversions'])counts.arms[arm][field]??=0;
  for(const hour of Object.values(counts.hourly||{}))for(const arm of ['A','B'])for(const field of ['landed','clicks','conversions'])hour[arm][field]??=0;
  return counts;
}
function markHour(counts,arm,field){
  const hour=new Date().toISOString().slice(0,13)+':00Z';
  counts.hourly[hour]??={A:metrics(),B:metrics()};
  counts.hourly[hour][arm][field]++;
}
function mark(counts,person,field){
  counts.arms[person.arm][field]++;
  counts.sources[person.source||'default'][person.arm][field]++;
  markHour(counts,person.arm,field);
}

export class QrExperiment{
  constructor(state){this.storage=state.storage;}
  async fetch(request){
    if(request.method!=='POST')return json(405,{message:'Method not allowed'});
    let body;try{body=await request.json();}catch{return json(400,{message:'Invalid JSON'});}
    const action=new URL(request.url).pathname.slice(1);
    if(['reserve','commit','release','list'].includes(action)){
      const key='owned-experiments';
      if(action==='list'){
        const entries=await this.storage.get(key)||{};
        return json(200,{experiments:Object.entries(entries).filter(([,item])=>item.status==='published').map(([experimentId,item])=>({experimentId,name:item.name,project:item.project,createdAt:item.createdAt})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
      }
      if(typeof body.experimentId!=='string'||!/^[a-f0-9]{32}$/.test(body.experimentId))return json(400,{message:'Invalid experiment ID'});
      const result=await this.storage.transaction(async tx=>{
        const entries=await tx.get(key)||{};
        if(action==='reserve'){
          if(entries[body.experimentId])return {status:409,message:'Experiment already reserved'};
          if(Object.keys(entries).length>=25)return {status:429,message:'Creator experiment limit reached'};
          entries[body.experimentId]={status:'reserved',createdAt:new Date().toISOString()};
        }else if(action==='commit'){
          if(entries[body.experimentId]?.status!=='reserved')return {status:404,message:'Reservation not found'};
          if(typeof body.name!=='string'||typeof body.project!=='string')return {status:400,message:'Invalid experiment summary'};
          entries[body.experimentId]={...entries[body.experimentId],status:'published',name:body.name.slice(0,80),project:body.project.slice(0,80)};
        }else{
          if(entries[body.experimentId]?.status==='reserved')delete entries[body.experimentId];
        }
        await tx.put(key,entries);return {status:200,ok:true};
      });
      return json(result.status,result);
    }
    if(action==='claim-owner'){
      if(typeof body.owner!=='string'||body.owner.length<1||body.owner.length>256)return json(400,{message:'Invalid owner'});
      const result=await this.storage.transaction(async tx=>{
        if(!await tx.get('plan'))return {status:404,message:'Experiment not found'};
        const owner=await tx.get('owner');
        if(owner)return owner===body.owner?{status:200,alreadyOwned:true}:{status:403,message:'Experiment already owned'};
        await tx.put('owner',body.owner);return {status:200,claimed:true};
      });
      return json(result.status,result);
    }
    if(action==='init'){
      let plan;try{plan=validatePlan(body.plan);}catch(error){return json(400,{message:error.message});}
      if(body.owner!==undefined&&(typeof body.owner!=='string'||body.owner.length<1||body.owner.length>256))return json(400,{message:'Invalid owner'});
      const created=await this.storage.transaction(async tx=>{
        if(await tx.get('plan'))return false;
        await tx.put('plan',plan);
        if(body.owner)await tx.put('owner',body.owner);
        await tx.put('counts',upgrade({scans:0,hourly:{},arms:{A:{assigned:0,exposed:0,responses:Object.fromEntries(plan.choices.map(c=>[c.key,0]))},B:{assigned:0,exposed:0,responses:Object.fromEntries(plan.choices.map(c=>[c.key,0]))}}},plan));
        return true;
      });
      if(!created)return json(409,{message:'Published experiment is immutable'});
      return json(200,{ok:true});
    }
    const plan=await this.storage.get('plan');
    if(!plan)return json(404,{message:'Experiment not found'});
    if(action==='results'){
      const owner=await this.storage.get('owner');
      if(!owner||owner!==body.owner)return json(403,{message:'Experiment owner required'});
      const counts=upgrade(await this.storage.get('counts'),plan);
      const safePlan={schemaVersion:plan.schemaVersion??1,project:plan.project,name:plan.name,question:plan.question,variants:{A:{label:plan.variants.A.label},B:{label:plan.variants.B.label}},choices:plan.choices,design:plan.design??null,collection:plan.collection??null};
      return json(200,{...counts,plan:safePlan});
    }
    if(!validParticipant(body.participant))return json(400,{message:'Invalid participant reference'});
    const key='participant:'+body.participant;
    if(action==='visit'){
      if(!Number.isInteger(body.randomByte)||body.randomByte<0||body.randomByte>255)return json(400,{message:'Invalid assignment random value'});
      const source=body.source??'default';if(!['default',...(plan.collection?.sources||[])].includes(source))return json(400,{message:'Unknown source'});
      const value=await this.storage.transaction(async tx=>{
        let person=await tx.get(key),counts=upgrade(await tx.get('counts'),plan);
        if(!person){person={arm:chooseVariant(body.randomByte),source,landed:false,exposed:false,response:null,clicked:false,converted:false,assignedAt:new Date().toISOString()};await tx.put(key,person);mark(counts,person,'assigned');}
        counts.scans++;counts.entryRequests++;await tx.put('counts',counts);return person;
      });
      return json(200,{arm:value.arm,source:value.source||'default',question:plan.question,variant:{label:plan.variants[value.arm].label,hasImage:Boolean(plan.variants[value.arm].image),cta:plan.collection?.cta?.[value.arm]??null},choices:plan.choices,responded:Boolean(value.response),clicked:Boolean(value.clicked),converted:Boolean(value.converted)});
    }
    if(action==='image'){
      const person=await this.storage.get(key),image=person&&plan.variants[person.arm].image;
      return image?json(200,{image}):json(404,{message:'Image not found'});
    }
    if(['landing','exposure','response','click','conversion'].includes(action)){
      const result=await this.storage.transaction(async tx=>{
        const person=await tx.get(key);if(!person)return {status:404,message:'Visit first'};
        const counts=upgrade(await tx.get('counts'),plan);
        if(action==='landing'){
          if(!person.landed){person.landed=true;person.landedAt=new Date().toISOString();mark(counts,person,'landed');await tx.put(key,person);await tx.put('counts',counts);}
          return {status:200,arm:person.arm};
        }
        if(action==='exposure'){
          if(plan.collection&&!person.landed) return {status:409,message:'Landing not recorded'};
          if(!person.exposed){person.exposed=true;person.exposedAt=new Date().toISOString();mark(counts,person,'exposed');await tx.put(key,person);await tx.put('counts',counts);}
          return {status:200,arm:person.arm};
        }
        if(action==='click'){
          if(!plan.collection?.cta)return {status:409,message:'CTA not configured'};
          if(!person.exposed)return {status:409,message:'Exposure not recorded'};
          if(!person.clicked){person.clicked=true;person.clickedAt=new Date().toISOString();mark(counts,person,'clicks');await tx.put(key,person);await tx.put('counts',counts);}
          return {status:200,arm:person.arm,url:plan.collection.cta[person.arm].url};
        }
        if(action==='conversion'){
          if(!person.clicked)return {status:409,message:'Click not recorded'};
          if(!person.converted){person.converted=true;person.convertedAt=new Date().toISOString();mark(counts,person,'conversions');await tx.put(key,person);await tx.put('counts',counts);}
          return {status:200,arm:person.arm};
        }
        if(!person.exposed)return {status:409,message:'Exposure not recorded'};
        if(!plan.choices.some(c=>c.key===body.choice))return {status:400,message:'Invalid choice'};
        if(person.response)return {status:409,message:'Response already recorded'};
        person.response=body.choice;person.respondedAt=new Date().toISOString();counts.arms[person.arm].responses[body.choice]++;counts.sources[person.source||'default'][person.arm].responses++;markHour(counts,person.arm,'responses');
        await tx.put(key,person);await tx.put('counts',counts);return {status:200,arm:person.arm,choice:body.choice};
      });
      return json(result.status,result);
    }
    return json(404,{message:'Unknown action'});
  }
}


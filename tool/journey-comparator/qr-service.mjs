import {validatePlan,chooseVariant} from './qr-core.mjs';

const json=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const validParticipant=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
function markHour(counts,arm,field){
  const hour=new Date().toISOString().slice(0,13)+':00Z';
  counts.hourly[hour]??={A:{assigned:0,exposed:0,responses:0},B:{assigned:0,exposed:0,responses:0}};
  counts.hourly[hour][arm][field]++;
}

export class QrExperiment{
  constructor(state){this.storage=state.storage;}
  async fetch(request){
    if(request.method!=='POST')return json(405,{message:'Method not allowed'});
    let body;try{body=await request.json();}catch{return json(400,{message:'Invalid JSON'});}
    const action=new URL(request.url).pathname.slice(1);
    if(action==='init'){
      let plan;try{plan=validatePlan(body.plan);}catch(error){return json(400,{message:error.message});}
      const created=await this.storage.transaction(async tx=>{
        if(await tx.get('plan'))return false;
        await tx.put('plan',plan);
        await tx.put('counts',{scans:0,hourly:{},arms:{A:{assigned:0,exposed:0,responses:Object.fromEntries(plan.choices.map(c=>[c.key,0]))},B:{assigned:0,exposed:0,responses:Object.fromEntries(plan.choices.map(c=>[c.key,0]))}}});
        return true;
      });
      if(!created)return json(409,{message:'Published experiment is immutable'});
      return json(200,{ok:true});
    }
    const plan=await this.storage.get('plan');
    if(!plan)return json(404,{message:'Experiment not found'});
    if(action==='results'){
      const counts=await this.storage.get('counts');
      const safePlan={schemaVersion:plan.schemaVersion??1,project:plan.project,name:plan.name,question:plan.question,variants:{A:{label:plan.variants.A.label},B:{label:plan.variants.B.label}},choices:plan.choices,design:plan.design??null};
      return json(200,{...counts,plan:safePlan});
    }
    if(!validParticipant(body.participant))return json(400,{message:'Invalid participant reference'});
    const key='participant:'+body.participant;
    if(action==='visit'){
      if(!Number.isInteger(body.randomByte)||body.randomByte<0||body.randomByte>255)return json(400,{message:'Invalid assignment random value'});
      const value=await this.storage.transaction(async tx=>{
        let person=await tx.get(key),counts=await tx.get('counts');
        if(!person){person={arm:chooseVariant(body.randomByte),exposed:false,response:null,assignedAt:new Date().toISOString()};await tx.put(key,person);counts.arms[person.arm].assigned++;markHour(counts,person.arm,'assigned');}
        counts.scans++;await tx.put('counts',counts);return person;
      });
      return json(200,{arm:value.arm,question:plan.question,variant:{label:plan.variants[value.arm].label,hasImage:Boolean(plan.variants[value.arm].image)},choices:plan.choices,responded:Boolean(value.response)});
    }
    if(action==='image'){
      const person=await this.storage.get(key),image=person&&plan.variants[person.arm].image;
      return image?json(200,{image}):json(404,{message:'Image not found'});
    }
    if(action==='exposure'||action==='response'){
      const result=await this.storage.transaction(async tx=>{
        const person=await tx.get(key);if(!person)return {status:404,message:'Visit first'};
        const counts=await tx.get('counts');
        if(action==='exposure'){
          if(!person.exposed){person.exposed=true;person.exposedAt=new Date().toISOString();counts.arms[person.arm].exposed++;markHour(counts,person.arm,'exposed');await tx.put(key,person);await tx.put('counts',counts);}
          return {status:200,arm:person.arm};
        }
        if(!person.exposed)return {status:409,message:'Exposure not recorded'};
        if(!plan.choices.some(c=>c.key===body.choice))return {status:400,message:'Invalid choice'};
        if(person.response)return {status:409,message:'Response already recorded'};
        person.response=body.choice;person.respondedAt=new Date().toISOString();counts.arms[person.arm].responses[body.choice]++;markHour(counts,person.arm,'responses');
        await tx.put(key,person);await tx.put('counts',counts);return {status:200,arm:person.arm,choice:body.choice};
      });
      return json(result.status,result);
    }
    return json(404,{message:'Unknown action'});
  }
}



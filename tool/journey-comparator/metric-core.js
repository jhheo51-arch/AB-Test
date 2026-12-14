(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.JourneyMetrics=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const validInt=x=>Number.isSafeInteger(x)&&x>=0;
  const round=x=>Math.round((x+Number.EPSILON)*1e12)/1e12;
  function wilson(x,n){
    const p=x/n,z=1.959963984540054,z2=z*z,d=1+z2/n;
    const c=(p+z2/(2*n))/d;
    const m=z*Math.sqrt(p*(1-p)/n+z2/(4*n*n))/d;
    return [Math.max(0,c-m),Math.min(1,c+m)];
  }
  function fisher(a,na,b,nb){
    const total=na+nb,success=a+b,lo=Math.max(0,success-nb),hi=Math.min(na,success);
    const facts=new Float64Array(total+1);
    for(let i=2;i<=total;i++)facts[i]=facts[i-1]+Math.log(i);
    const choose=(n,k)=>facts[n]-facts[k]-facts[n-k];
    const denominator=choose(total,success);
    const logP=k=>choose(na,k)+choose(nb,success-k)-denominator;
    const observed=logP(a);
    let p=0;
    for(let k=lo;k<=hi;k++)if(logP(k)<=observed+1e-10)p+=Math.exp(logP(k));
    return Math.min(1,p);
  }
  function binary({aSuccess,aTotal,bSuccess,bTotal,confirmed=true}){
    if(![aSuccess,aTotal,bSuccess,bTotal].every(validInt)||aTotal===0||bTotal===0||aSuccess>aTotal||bSuccess>bTotal||aTotal>200000||bTotal>200000)
      return {status:'invalid',reason:'두 군의 분모는 1~200,000, 성공 수는 0~분모의 정수여야 합니다.'};
    const a=aSuccess/aTotal,b=bSuccess/bTotal,diff=b-a;
    const result={status:confirmed?'ok':'descriptive',a,b,diffPp:round(diff*100),relative:a>0?diff/a:null,p:null,ci:null};
    if(!confirmed)return result;
    const [al,ah]=wilson(aSuccess,aTotal),[bl,bh]=wilson(bSuccess,bTotal);
    result.ci=[Math.max(-1,diff-Math.hypot(b-bl,ah-a)),Math.min(1,diff+Math.hypot(bh-b,a-al))];
    result.p=fisher(aSuccess,aTotal,bSuccess,bTotal);
    return result;
  }
  function ratio({aNumerator,aDenominator,bNumerator,bDenominator}){
    if(![aNumerator,aDenominator,bNumerator,bDenominator].every(validInt)||!aDenominator||!bDenominator)
      return {status:'invalid',reason:'분자·분모는 0 이상의 정수이고 두 분모는 1 이상이어야 합니다.'};
    const a=aNumerator/aDenominator,b=bNumerator/bDenominator;
    return {status:'descriptive',a,b,diffPp:round((b-a)*100),relative:a>0?(b-a)/a:null,p:null,ci:null};
  }
  // Normal survival approximation for a 1-df chi-square goodness-of-fit statistic.
  function erfc(x){
    const t=1/(1+0.3275911*x);
    return (0.254829592*t-0.284496736*t*t+1.421413741*t*t*t-1.453152027*t*t*t*t+1.061405429*t*t*t*t*t)*Math.exp(-x*x);
  }
  function srm(a,b,allocationA=0.5,threshold=0.001){
    if(!validInt(a)||!validInt(b)||a+b===0||!(allocationA>0&&allocationA<1)||!(threshold>0&&threshold<1))return {status:'invalid'};
    const n=a+b,ea=n*allocationA,eb=n*(1-allocationA);
    const chi=(a-ea)**2/ea+(b-eb)**2/eb;
    const p=Math.max(0,Math.min(1,erfc(Math.sqrt(chi/2))));
    return {status:'ok',p,chi,flag:p<threshold,expectedA:ea,expectedB:eb};
  }
  function holm(values){
    if(!Array.isArray(values)||!values.length||values.some(p=>!Number.isFinite(p)||p<0||p>1))throw Error('p값 목록을 확인해 주세요.');
    const sorted=values.map((p,i)=>({p,i})).sort((a,b)=>a.p-b.p);
    const result=new Array(values.length);let previous=0;
    sorted.forEach((entry,j)=>{previous=Math.max(previous,Math.min(1,entry.p*(values.length-j)));result[entry.i]=round(previous);});
    return result;
  }
  function funnel({scans,landings,assigned,exposed,responded,clicked,converted}){
    const values=[scans,landings,assigned,exposed,responded,clicked,converted];
    if(!values.every(validInt)||landings>scans||assigned>landings||exposed>assigned||responded>exposed||clicked>exposed||converted>assigned)
      return {status:'invalid',reason:'QR 퍼널 수치와 단계별 분모를 확인해 주세요.'};
    return {status:'ok',landingRate:scans?landings/scans:null,exposureRate:assigned?exposed/assigned:null,responseRate:exposed?responded/exposed:null,clickRate:exposed?clicked/exposed:null,conversionRate:assigned?converted/assigned:null,posterCtr:null};
  }
  function timeBuckets(input){
    if(!Array.isArray(input)||input.some(r=>!validInt(r.hour)||r.hour>23||!['A','B'].includes(r.arm)||!validInt(r.total)||!validInt(r.success)||r.success>r.total))return {status:'invalid'};
    const byHour=new Map();
    for(const r of input){
      if(!byHour.has(r.hour))byHour.set(r.hour,{hour:r.hour,A:{total:0,success:0},B:{total:0,success:0}});
      const cell=byHour.get(r.hour)[r.arm];cell.total+=r.total;cell.success+=r.success;
    }
    return {status:'ok',rows:[...byHour.values()].sort((a,b)=>a.hour-b.hour).map(r=>({hour:r.hour,A:r.A,B:r.B,diffPp:r.A.total&&r.B.total?round(100*(r.B.success/r.B.total-r.A.success/r.A.total)):null,p:null}))};
  }
  return {binary,ratio,srm,holm,funnel,timeBuckets};
});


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
  return {binary,ratio,srm};
});


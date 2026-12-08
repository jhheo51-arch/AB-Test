/* Add the owner's 50 synthetic portfolio experiments without replacing saved work. */
(function(root){
  'use strict';
  function merge(existing,cases,limit=100){
    const present=new Set(existing.flatMap(r=>[r.caseId,r.id]));
    const added=cases.filter(c=>!present.has(c.id)&&!present.has('portfolio-'+c.id)).map(c=>({
      id:'portfolio-'+c.id,caseId:c.id,name:c.name,category:c.category,synthetic:true,demo:false,origin:'library',
      inputs:structuredClone(c.inputs),plan:structuredClone(c.plan),customer:c.customer||'none',step:c.step||0,
      criteria:structuredClone(c.criteria),provenance:structuredClone(c.provenance),counts:structuredClone(c.counts)
    }));
    if(existing.length+added.length>limit)throw Error('50개 실험을 더하면 저장 한도 '+limit+'개를 넘습니다. 기존 기록은 그대로 유지했습니다.');
    return {records:[...existing,...added],added:added.length};
  }
  root.JourneyPortfolio=Object.freeze({merge});
})(globalThis);

// Run with ego-browser nodejs from a small entry module supplying an existing Page.
// Uses only synthetic fixtures and preserves other experiments in the browser.
export async function checkCsvHistory(page,{root,output,phase='setup'}) {
  const fs=await import('node:fs/promises'),assert=(await import('node:assert/strict')).default;
  await fs.mkdir(output,{recursive:true});
  // Ego creates a new CDP session per CLI invocation; set mobile metrics for every phase.
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  const key='journey-comparator.history.v1', stateFile=output+'/state.json',resultsFile=output+'/result.json';
  const results=phase==='setup'?[]:JSON.parse(await fs.readFile(resultsFile,'utf8'));
  const pass=async name=>{results.push(name);await fs.writeFile(resultsFile,JSON.stringify(results,null,2));console.log('통과: '+name);};
  const records=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const text=selector=>page.evaluate(s=>document.querySelector(s).textContent,selector);
  const upload=async file=>{await page.click('#csv-open');await page.setInputFiles('#csv-file',[file]);await page.waitForSelector('#csv-preview',{state:'visible'});await page.click('#csv-ready');await page.click('#csv-apply');await page.waitForSelector('#csv-dialog',{state:'hidden'});};
  if(phase==='setup'){
    // Caller navigates to the app and has observed its dashboard and example form.
    await page.click('#dash-start');await page.click('#example');
    for(const [key,value] of [['sampleSize','1000'],['minLift','0.5'],['maxOptOut','2']])await page.fill('#criteria-form [name='+key+']',value);
    await page.click('#criteria-form button');
    const fixture=root+'/tool/journey-comparator/aggregate-routine-example.csv';
    let csv=await fs.readFile(fixture,'utf8');
    csv=csv.replaceAll('2026-11-01','2026-11-02').replaceAll('2026-11-28','2026-11-29').replaceAll('정기점검 예약 집계표 (가상)','정기점검 재집계표 (가상)').replaceAll('가상 사례 작성','가상 집계 검토').replace(',175,',',122,');
    await fs.writeFile(output+'/routine-updated.csv',csv);
    await upload(fixture);let all=await records(),base=all[0];
    assert.equal(base.csvHistory.length,1);assert.equal(base.csvHistory[0].kind,'import');assert.equal(base.csvHistory[0].after.verdict.comparison.decision,'B안 승자');
    await pass('처음 가져오기에서 파일명, 적용 시각과 전후 상태 저장');
    await upload(output+'/routine-updated.csv');let latest=(await records()).find(r=>r.id===base.id);
    assert.equal(latest.csvHistory.length,2);assert.equal(latest.csvHistory[1].before.counts.values.hitsB,'175');assert.equal(latest.csvHistory[1].after.counts.values.hitsB,'122');
    assert.equal(latest.csvHistory[1].after.verdict.comparison.decision,'판단 보류');assert.equal(latest.csvHistory[1].before.provenance.owner,'가상 사례 작성');assert.equal(latest.csvHistory[1].after.provenance.owner,'가상 집계 검토');
    assert.equal((await records()).length,all.length);await pass('같은 실험 갱신과 인원, 출처, 판정의 전후 이력 저장');
    await page.reload();await page.click('#csv-history-open');
    const body=await text('#csv-history-list');for(const value of ['routine-updated.csv','aggregate-routine-example.csv','175','122','가상 집계 검토','B안 승자','판단 보류','KST'])assert.ok(body.includes(value),value);
    await pass('새로고침 후 실험별 파일과 시각, 집계, 출처, 판정 표시');
    await page.click('.csv-history-event:first-child [data-restore-side=before]');
    assert.ok((await text('#csv-restore-diff')).includes('175'));assert.ok((await text('#csv-restore-verdict')).includes('확대 검토 가능'));assert.deepEqual((await records()).find(r=>r.id===base.id),latest);
    await pass('복원 전 현재 집계와 선택 집계, 현재 기준 판정 비교, 저장값 불변');
    for(const width of [390,320]){
      await page.cdp('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
      assert.ok(await page.evaluate(()=>{const e=document.querySelector('#csv-history-dialog');return e.scrollWidth<=e.clientWidth+1;}));
      await page.screenshot({path:output+'/restore-'+width+'.png'});
    }
    await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await page.click('#csv-restore-cancel');assert.deepEqual((await records()).find(r=>r.id===base.id),latest);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.restoreSide),'before');
    await pass('390/320 모바일 가로 넘침 없음, 취소 시 보존과 키보드 초점 복귀');
    await fs.writeFile(stateFile,JSON.stringify({id:base.id,base,latest,other:all.filter(r=>r.id!==base.id)},null,2));
  }else if(phase==='restore'){
    const state=JSON.parse(await fs.readFile(stateFile,'utf8'));
    await page.click('.csv-history-event:first-child [data-restore-side=before]');
    await page.evaluate(()=>{window.csvTestSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='journey-comparator.history.v1')throw Error('test quota');return window.csvTestSet.call(this,k,v);};});
    await page.click('#csv-restore-apply');assert.ok((await text('#csv-history-error')).includes('복원하지 않았습니다'));assert.deepEqual((await records()).find(r=>r.id===state.id),state.latest);
    await page.evaluate(()=>{Storage.prototype.setItem=window.csvTestSet;});
    await pass('복원 저장 실패 시 현재 집계와 이력 보존');
    await page.click('#csv-restore-apply');await page.waitForSelector('#csv-history-dialog',{state:'hidden'});
    let current=(await records()).find(r=>r.id===state.id);assert.equal(current.counts.values.hitsB,'175');assert.deepEqual(current.provenance,state.base.provenance);assert.deepEqual(current.criteria,state.base.criteria);assert.deepEqual(current.plan,state.base.plan);
    assert.equal(current.csvHistory.length,3);assert.equal(current.csvHistory[2].kind,'restore');assert.equal(current.csvHistory[2].before.counts.values.hitsB,'122');assert.ok(current.csvImport.restoredAt);assert.deepEqual(current.csvHistory.slice(0,2),state.latest.csvHistory);
    await pass('이전 175명 집계 복원, 기존 이력 유지, 복원 작업을 새 이력으로 기록');
    await page.reload();assert.equal(await page.evaluate(()=>document.querySelector('#hits-b').value),'175');assert.equal(await text('#verdict'),'B안 승자');assert.equal(await text('#general-rollout-status'),'확대 검토 가능');
    await page.click('#rail-home');await page.selectOption('#portfolio-scope','mine');
    const dash=await text('#dash-bars');assert.ok(dash.includes('17.50%'));assert.ok(dash.includes('확대 검토 가능'));await page.screenshot({path:output+'/dashboard-restored.png'});
    await pass('새로고침 후 대시보드 전환율 17.50%, B안 승자와 확대 검토 가능 일치');
    await page.goto(new URL('#studio/'+state.id,await page.url()).href);await page.reload();
    await page.click('#workspace-plan');await page.waitForSelector('#plan-preview',{state:'visible'});
    for(const [selector,name] of [['#plan-md','restored-plan.md'],['#plan-pdf','restored-plan.pdf']]){
      const pending=page.waitForEvent('download',{timeout:45000});await page.click(selector);const download=await pending;await download.saveAs(output+'/'+name);
    }
    const md=await fs.readFile(output+'/restored-plan.md','utf8');for(const value of ['175','가상 사례 작성','2026-11-01','2026-11-28','B안 승자','확대 검토 가능','aggregate-routine-example.csv','이전 집계 복원'])assert.ok(md.includes(value),value);
    assert.ok(!md.includes('가상 집계 검토'));await page.click('#plan-close');
    await pass('실제 PRD 다운로드와 원문에 복원한 집계, 출처, 파일명과 판정 일치');
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');await page.click('#csv-restore-apply');
    assert.equal(await text('#verdict'),'판단 보류');assert.equal((await records()).find(r=>r.id===state.id).counts.values.hitsB,'122');
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');await page.click('#csv-restore-apply');
    current=(await records()).find(r=>r.id===state.id);assert.equal(current.counts.values.hitsB,'175');assert.equal(current.csvHistory.length,5);assert.equal(await text('#verdict'),'B안 승자');
    await pass('복원도 다시 되돌리기 가능, 양쪽 집계와 이력 모두 유지');
    for(const record of state.other)assert.deepEqual((await records()).find(r=>r.id===record.id),record);
    await pass('다른 실험의 집계와 이력 보존');
  }else if(phase==='safeguards'){
    const state=JSON.parse(await fs.readFile(stateFile,'utf8'));
    await page.reload();
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');
    await page.evaluate(({key,id})=>{const all=JSON.parse(localStorage.getItem(key));all.find(r=>r.id===id).name='정기점검 다른 탭 수정 (가상)';localStorage.setItem(key,JSON.stringify(all));},{key,id:state.id});
    const external=await records();await page.click('#csv-restore-apply');assert.ok((await text('#csv-history-error')).includes('저장된 실험이 바뀌었습니다'));assert.deepEqual(await records(),external);await page.reload();
    await pass('비교 중 다른 탭에서 기록이 바뀌면 복원 차단, 최신 기록 보존');
    await page.fill('#criteria-form [name=maxOptOut]','0');await page.click('#criteria-form button');
    const historical=(await records()).find(r=>r.id===state.id).csvHistory.at(-1);
    assert.equal(historical.after.verdict.rollout[0],'확대 검토 가능');await page.click('#csv-history-open');
    await page.click('.csv-history-event:first-child [data-restore-side=after]');
    assert.ok((await text('#csv-restore-verdict')).includes('최종 확대 보류'));await page.click('#csv-restore-apply');
    let current=(await records()).find(r=>r.id===state.id);assert.equal(current.criteria.maxOptOut,0);assert.equal(await text('#general-rollout-status'),'최종 확대 보류');assert.deepEqual(current.csvHistory.at(-2),historical);
    await pass('당시 판정은 보존하고 복원 후에는 변경된 현재 기준으로 재계산');
    await page.fill('#criteria-form [name=maxOptOut]','2');await page.click('#criteria-form button');await page.fill('#hits-b','174');
    await upload(output+'/routine-updated.csv');current=(await records()).find(r=>r.id===state.id);assert.equal(current.csvHistory.at(-1).before.counts.values.hitsB,'174');
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');await page.click('#csv-restore-apply');
    current=(await records()).find(r=>r.id===state.id);assert.equal(current.counts.values.hitsB,'174');assert.equal(current.counts.source,'csvEdited');assert.ok((await text('#count-source')).includes('화면에서 수정'));
    await pass('CSV 이후 직접 수정한 174명도 갱신 직전 이력에 남고 복원 가능');
    const prior=current;
    await page.click('#rail-home');await page.click('#dash-start');await page.click('#example');
    await upload(root+'/tool/journey-comparator/aggregate-routine-example.csv');
    let legacy=(await records())[0],legacyId=legacy.id;assert.notEqual(legacyId,state.id);
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');await page.click('#csv-restore-apply');
    let blank=(await records()).find(r=>r.id===legacyId);assert.ok(!blank.csvImport);assert.equal(blank.csvHistory.length,2);assert.equal(await text('#verdict'),'결과 대기');
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');await page.click('#csv-restore-apply');
    assert.equal((await records()).find(r=>r.id===legacyId).counts.values.hitsB,'175');
    await pass('최초 CSV 적용 전 빈 집계로 복원 후 다시 가져온 집계로 복구 가능');
    // Only the newly created synthetic record is changed to model a legacy browser record.
    await page.evaluate(({key,id})=>{const all=JSON.parse(localStorage.getItem(key));delete all.find(r=>r.id===id).csvHistory;localStorage.setItem(key,JSON.stringify(all));},{key,id:legacyId});await page.reload();
    await page.click('#csv-history-open');assert.ok((await text('#csv-history-limit')).includes('도입 전'));assert.equal(await page.evaluate(()=>document.querySelectorAll('.csv-history-event').length),0);await page.click('#csv-history-close');
    await upload(output+'/routine-updated.csv');legacy=(await records()).find(r=>r.id===legacyId);assert.equal(legacy.csvHistory.length,1);assert.equal(legacy.csvHistory[0].before.counts.values.hitsB,'175');
    await page.click('#csv-history-open');await page.click('.csv-history-event:first-child [data-restore-side=before]');await page.click('#csv-restore-apply');
    assert.equal((await records()).find(r=>r.id===legacyId).counts.values.hitsB,'175');assert.deepEqual((await records()).find(r=>r.id===state.id),prior);
    await pass('기존 CSV 기록 호환, 알 수 없는 과거는 미기록 안내, 이후 이력과 복원 정상');
    await page.click('#csv-history-open');await page.screenshot({path:output+'/history-mobile.png'});await page.click('#csv-history-close');
    await page.click('#rail-home');await page.selectOption('#portfolio-scope','mine');
  }
  console.log({passed:results.length,phase});
}

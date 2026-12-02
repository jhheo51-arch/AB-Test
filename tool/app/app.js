'use strict';
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=x=>Number.isFinite(x)?(x*100).toFixed(2)+'%':'정의 불가',pp=x=>Number.isFinite(x)?(x>=0?'+':'')+(x*100).toFixed(2)+'pp':'미제공',pv=x=>Number.isFinite(x)?(x<.0001?x.toExponential(3):x.toFixed(5)):'미실행',win=x=>({A:'A 우세 근거',B:'B 우세 근거',hold:'승패 보류',not_tested:'판정 미실행'}[x]||'판정 미실행');
const MAX_BYTES=2*1024*1024,MAX_ROWS=50000;
function segmentName(g,n){const names=[...new Set((state.prepared?.cells||[]).map(c=>c.segment).filter(Boolean))];return names[n]||g.label||'집단 '+(n+1);}
let state={revision:1,view:'input',sourceKind:'none',syntheticOrigin:false,hash:null,lineage:null,prepared:null,result:null,llm:null,busy:false},worker=null,job=0,pending=null,inputEpoch=0,inputTask=null,toastTimer;
const rolloutExampleStatus=$('#rollout-example-status');
let rolloutExampleRequest=null;
const rollout=ABRollout.mount(()=>{
 if(inputTask)cancelInput();
 cancelRolloutExample();
 refreshRolloutShare();
});
function refreshRolloutShare(){clearShare();syncInputControls();updateTop();renderReport();}
function cancelRolloutExample(){
 rolloutExampleRequest?.abort();
 rolloutExampleRequest=null;
 rolloutExampleStatus.textContent='';
}
async function loadRolloutExample(button){
 if((rollout.source()==='manual'||rollout.hasFollowup())&&!confirm('현재 승리 조건, A/B 결과와 검토 메모를 새 가상 사례로 바꿀까요?'))return;
 cancelRolloutExample();
 const ticket=startInput('rollout-example',false);
 const request=new AbortController();
 rolloutExampleRequest=request;
 rolloutExampleStatus.textContent='사례를 불러오는 중입니다.';
 try{
  const response=await fetch('examples/projects/'+button.dataset.rolloutExample,{signal:request.signal});
  if(!response.ok)throw Error('Example download failed');
  const record=ABProject.parse(await response.text()).rollout;
  if(rolloutExampleRequest!==request||!ownsInput(ticket))return;
  if(!record)throw Error('Rollout record missing');
  rollout.restore(record);
  refreshRolloutShare();
  const decision=$('#rollout-decision');
  rolloutExampleStatus.textContent=(button.dataset.exampleLabel||button.textContent)+' / '+decision.textContent;
  if(state.view==='input'&&document.activeElement===button){
   decision.focus({preventScroll:true});
   $('#rollout-feedback').scrollIntoView({block:'start'});
  }
 }catch{
  if(rolloutExampleRequest===request)rolloutExampleStatus.textContent='사례를 불러오지 못했습니다. 실행 ZIP을 다시 풀거나 프로젝트 복원에서 JSON을 열어 주세요.';
 }finally{
  if(rolloutExampleRequest===request)rolloutExampleRequest=null;
  finishInput(ticket);
 }
}
// Raw imported metadata survives DOM newline normalization until its own input event.
const rawMeta=new Map();
function setMeta(id,value){rawMeta.set(id,value);$('#'+id).value=value;}
function getMeta(id){return rawMeta.has(id)?rawMeta.get(id):$('#'+id).value;}
let conditions=ABConditions.empty();
function conditionOrigin(v){return ({user_statement:'사용자 진술',legacy_user_confirmation:'구형 파일의 사용자 확인을 유지함 · 당시 근거 없음',legacy_unconfirmed:'구형 파일에서 미확인 · 부정으로 해석하지 않음',synthetic_assumption:'합성 예시 가정 · 실제 실험 확인 아님'}[v.origin]||'사용자 진술')+' · 독립 검증 아님';}
function renderConditions(){for(const k of ABConditions.KEYS){const id=ABConditions.IDS[k];$('#'+id).value=conditions[k].status;$('#'+id+'-evidence').value=conditions[k].evidence;$('#'+id+'-origin').textContent=conditionOrigin(conditions[k]);}}
function readConditions(){for(const k of ABConditions.KEYS){const id=ABConditions.IDS[k];conditions[k].status=$('#'+id).value;/* Evidence is the raw imported string until an actual evidence input event. DOM textarea CR normalization is not an edit. */}return ABConditions.normalize(conditions);}
function clearAssumptions(){conditions=ABConditions.empty();renderConditions();}
function conditionsMarkup(includeEvidence=false){const c=readConditions();return '<h2>실험 조건 기록</h2><p>사용자 진술이며 독립 검증이 아닙니다. 집단 사전성은 전체 추론과 별개입니다. 근거 메모는 공개 보고서·모델 전송에서 제외합니다.</p><dl class="facts">'+ABConditions.KEYS.map(k=>'<dt>'+esc(ABConditions.LABELS[k])+'</dt><dd>'+esc({yes:'확인됨',no:'아님',unknown:'모름'}[c[k].status])+' / '+esc(conditionOrigin(c[k]))+(includeEvidence?'<p>'+esc(c[k].evidence||'근거 메모 없음')+'</p>':'')+'</dd>').join('')+'</dl>';}
const metaIds=['include-segments'];
function notify(t){$('#toast').textContent=t;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',6000);}
function isSynthetic(){return state.syntheticOrigin===true||state.sourceKind.startsWith('synthetic');}
function sourceLabel(){if(state.sourceKind==='project'&&isSynthetic())return '합성 프로젝트 집계 복원 · 원자료 없음';return {none:'입력 전',plan_project:'계획 복원 · 결과 없음',synthetic:'합성 예시 · 실제 엔진 계산',synthetic_edited:'편집된 합성 예시',pasted:'사용자 표 · 출처 미검증',csv:'사용자 CSV · 출처 미검증',project:'프로젝트 집계 복원 · 원자료 없음'}[state.sourceKind]||'사용자 입력';}
function updateTop(){
 $('#revision').textContent='입력 수정 '+state.revision+'회';
 const rolloutSource=rollout.source();
 const rolloutLabels={synthetic:'가상 정기점검 사례',synthetic_edited:'수정한 가상 정기점검 사례',manual:'확대 판단 입력'};
 $('#source-badge').textContent=state.view==='results'?sourceLabel():(rolloutLabels[rolloutSource]??sourceLabel());
}
function go(view){if(view==='results'&&!state.result||view==='share'&&!hasShareResult())return;state.view=view;if(view==='design')designRender();for(const name of ['design','input','results','share','advisor'])$('#'+name+'-view').hidden=name!==view;document.querySelectorAll('[data-view]').forEach(b=>{if(b.closest('nav')||b.id==='advisor-tab'){if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}});if(view==='share')renderReport();updateTop();window.scrollTo(0,0);if(view==='advisor'){ $('#advisor-heading').focus({preventScroll:true});document.dispatchEvent(new Event('advisor-open')); }}
function hasCsvResult(){const overall=state.result?.overall;return Boolean(overall?.A&&overall?.B);}
function hasShareResult(){return Boolean(hasCsvResult()||rollout.current());}
function canShare(){return Boolean(hasShareResult()&&$('#share-confirm').checked&&!inputTask&&!state.busy);}
function clearPrint(){ $('#print-area').replaceChildren(); }
function syncInputControls(){
 $('#prepare').disabled=Boolean(inputTask||state.busy);
 $('#analyze').disabled=Boolean(inputTask||state.busy||!state.prepared||errors(state.prepared.issues)||!$('#confirm-input').checked);
 $('#save-project').disabled=Boolean(inputTask||state.busy);
 $('nav [data-view=share]').disabled=!hasShareResult();
 $('#export-report').disabled=!canShare();$('#print-report').disabled=!canShare();$('#apply-mapping').disabled=Boolean(inputTask||state.busy);$('#open-mapping').disabled=Boolean(inputTask||state.busy);
}
function clearShare(){clearPrint();$('#share-confirm').checked=false;$('#export-report').disabled=true;$('#print-report').disabled=true;}
function cancelInput(){
 cancelRolloutExample();inputEpoch++;inputTask=null;
 if(worker&&state.busy){const stopped=worker;worker=null;stopped.terminate();}
 state.busy=false;const cancelled=pending;pending=null;if(cancelled)cancelled.reject(Error('새 입력으로 작업을 취소했습니다.'));
 syncInputControls();
}
function startInput(kind,invalidate=true){if(invalidate)markChanged(true);else cancelInput();const ticket=inputEpoch;inputTask={ticket,kind};syncInputControls();return ticket;}
function ownsInput(ticket){return inputTask?.ticket===ticket&&inputEpoch===ticket;}
function finishInput(ticket){if(ownsInput(ticket)){inputTask=null;syncInputControls();}}
let lineageSeed=null;
function markChanged(clearPrepared=false){
 if(lineageSeed&&(state.sourceKind!=='project'||$('#format').value!=='aggregate'||$('#data-text').value!==lineageSeed.text))lineageSeed=null;
 if(mappingDraft&&(mappingDraft.raw!==normalizeSimpleSentence($('#data-text').value)||mappingDraft.format!==$('#format').value))resetMapping();cancelInput();state.revision++;state.result=null;state.llm=null;$('#llm-consent').checked=false;clearShare();$('#confirm-input').checked=false;$('#explain').disabled=true;
 $('nav [data-view=results]').disabled=true;$('#stale-warning').hidden=false;job++;
 if(clearPrepared){state.prepared=null;state.hash=null;state.lineage=null;$('#analysis-options').hidden=true;$('#parsed-preview').innerHTML='';$('#issues').innerHTML='';}
 $('#prepare-state').textContent='입력이 변경됐습니다. 다시 확인해 주세요.';syncInputControls();updateTop();
}
function makeWorker(){
 if(worker)return worker;const own=new Worker('worker.js');worker=own;
 own.onmessage=e=>{
  if(worker!==own)return;
  if(e.data.type==='ready'){$('#engine-status').textContent='로컬 계산 준비 완료';return;}
  if(!pending||e.data.id!==pending.id)return;const task=pending;pending=null;state.busy=false;syncInputControls();
  if(task.revision!==state.revision){task.reject(Error('새 입력으로 작업을 취소했습니다.'));return;}
  if(e.data.error){task.reject(Error(e.data.error.message));return;}task.resolve(e.data);
 };
 own.onerror=()=>{if(worker!==own)return;worker=null;own.terminate();state.busy=false;const failed=pending;pending=null;if(failed)failed.reject(Error('계산 작업을 시작하지 못했습니다. 로컬 서버 연결을 확인하고 다시 시도하세요.'));$('#engine-status').textContent='엔진 연결 오류';syncInputControls();};
 return own;
}
function work(type,payload){if(state.busy){notify('현재 처리를 마친 뒤 다시 시도하세요.');return Promise.reject(Error('busy'));}state.busy=true;syncInputControls();const id=++job;return new Promise((resolve,reject)=>{pending={id,revision:state.revision,resolve,reject};makeWorker().postMessage({id,type,...payload});});}
function severity(i){return i.severity||i.level||'warning';}
function errors(issues){return (issues||[]).some(i=>severity(i)==='error');}
function issuesMarkup(issues){return (issues||[]).map(i=>`<div class="issue ${severity(i)==='error'?'error':''}"><strong>${esc(i.code||'ISSUE')}</strong>${esc(i.message||i.detail||'조건을 확인하세요.')}${i.row?' <span class="small">행 '+esc(i.row)+'</span>':''}${i.column?' <span class="small">열 '+esc(i.column)+'</span>':''}</div>`).join('');}
function cellsTable(cells){return `<div class="table-wrap" role="region" tabindex="0" aria-label="확인할 집계"><table><thead><tr><th>범위</th><th>안</th><th>성공 수</th><th>분모</th><th>관측 비율</th></tr></thead><tbody>${cells.map(c=>`<tr><td>${esc(c.segment||'전체/속성 없음')}</td><td>${esc(c.arm)}</td><td class="number">${c.success}</td><td class="number">${c.total}</td><td class="number">${c.total>0?pct(c.success/c.total):'분모 0'}</td></tr>`).join('')}</tbody></table></div>`;}
function normalizeSimpleSentence(text){const m=text.trim().match(/^A\s*[:：]?\s*(\d+)\s*명?\s*중\s*(\d+)\s*명?\s*성공\s*(?:[,;]|\r?\n)\s*B\s*[:：]?\s*(\d+)\s*명?\s*중\s*(\d+)\s*명?\s*성공\s*$/i);return m?'arm,success,total\nA,'+m[2]+','+m[1]+'\nB,'+m[4]+','+m[3]:text;}
async function prepare(){const raw=$('#data-text').value;if(!raw.trim()){notify('표나 CSV 내용을 먼저 넣어 주세요.');return;}if(new TextEncoder().encode(raw).length>MAX_BYTES){$('#issues').innerHTML=issuesMarkup([{code:'FILE_TOO_LARGE',severity:'error',message:'초기 입력 상한 2MiB를 넘었습니다.'}]);return;}const ticket=startInput('prepare');$('#prepare-state').className='note';$('#prepare-state').textContent='브라우저에서 표를 파싱·검증하는 중입니다.';$('#prepare').disabled=true;const revision=state.revision;try{const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));if(!ownsInput(ticket)||revision!==state.revision)return;state.hash=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');const normalized=normalizeSimpleSentence(raw);const canonical=resolveInput(normalized);if(canonical===null)return;const rawDigest=state.hash;const canonicalBuffer=canonical===raw?null:await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));if(!ownsInput(ticket)||revision!==state.revision)return;const canonicalDigest=canonicalBuffer?Array.from(new Uint8Array(canonicalBuffer),x=>x.toString(16).padStart(2,'0')).join(''):rawDigest;const inherited=lineageSeed&&state.sourceKind==='project'&&raw===lineageSeed.text&&$('#format').value==='aggregate'?lineageSeed.lineage:null;const transform=mappingDraft&&$('#mapping-confirm').checked?'column_mapping':normalized!==raw?'fixed_sentence':'identity';const computedLineage=ABLineage.build(rawDigest,canonicalDigest,transform,inherited);const data=await work('prepare',{text:canonical,format:$('#format').value});if(!ownsInput(ticket)||revision!==state.revision)return;state.hash=canonicalDigest;state.lineage=computedLineage;state.prepared=data.prepared;const p=state.prepared;$('#issues').innerHTML=issuesMarkup(p.issues);$('#parsed-preview').innerHTML=p.cells?.length?'<h3>도구가 읽어낸 집계</h3>'+cellsTable(p.cells):'';if(p.sourceRowCount>MAX_ROWS){p.issues.push({code:'TOO_MANY_ROWS',severity:'error',message:'50,000행을 넘는 입력은 미지원입니다.'});$('#issues').innerHTML=issuesMarkup(p.issues);}const ok=p.cells?.length&&!errors(p.issues);$('#analysis-options').hidden=!ok;$('#prepare-state').textContent=ok?'입력 집계를 확인했습니다. 숫자·분모를 확인하고 분석 조건을 선택하세요.':'입력 오류를 먼저 수정하세요. 행을 조용히 제외하지 않습니다.';$('#prepare-state').className='note '+(ok?'':'warn');if(ok){const groups=new Set(p.cells.map(c=>c.segment).filter(Boolean));if(!groups.size){$('#include-segments').checked=false;}}}catch(e){if(ownsInput(ticket)&&revision===state.revision){$('#prepare-state').textContent='입력 확인 실패: '+e.message;$('#prepare-state').className='note warn';$('#issues').innerHTML=issuesMarkup([{code:e.code||'INPUT_ERROR',severity:'error',message:e.message,row:e.row,column:e.column}]);}}finally{finishInput(ticket);}}
function plan(){return {...ABConditions.booleans(readConditions()),includeSegments:$('#include-segments').checked,alpha:.05};}
async function analyze(){if(!state.prepared||!$('#confirm-input').checked||errors(state.prepared.issues))return;const rev=state.revision,epoch=inputEpoch;$('#analyze').disabled=true;$('#prepare-state').textContent='확인한 집계와 조건으로 로컬 계산 중입니다.';try{const data=await work('analyze',{prepared:state.prepared,plan:plan()});if(rev!==state.revision||epoch!==inputEpoch)return;state.result=data.analysis;if(design)design.resultSeen=true;state.resultPlan=plan();renderResults();go('results');$('#prepare-state').textContent='계산 결과를 표시했습니다.';}catch(e){if(rev===state.revision&&epoch===inputEpoch)notify('분석 실패: '+e.message);}finally{if(rev===state.revision&&epoch===inputEpoch)syncInputControls();}}
function experimentMeta(){return {purpose:getMeta('purpose'),metric:getMeta('metric'),window:getMeta('window'),policyA:getMeta('policy-a'),policyB:getMeta('policy-b'),audience:getMeta('audience')};}
function groupResult(g,title,expanded=false){if(!g||!g.A||!g.B)return '<div class="note warn">이 범위의 계산 결과가 없습니다.</div>';return `<h2>${esc(title)}</h2><div class="rate-grid"><div><span>A / 성공 ${g.A.success} · 분모 ${g.A.total}</span><strong>${pct(g.A.rate)}</strong><span class="policy-caption">${esc(experimentMeta().policyA||'A 설명 미기록')}</span></div><div><span>B / 성공 ${g.B.success} · 분모 ${g.B.total}</span><strong>${pct(g.B.rate)}</strong><span class="policy-caption">${esc(experimentMeta().policyB||'B 설명 미기록')}</span></div></div>${ABNarrative.card(ABNarrative.group(state.result,g,g.label?'segment':'overall'))}<p class="observed-effect">관측 차이 B−A <strong>${pp(g.diff)}</strong> · ${win(g.winner)}</p><details class="calc-details" ${expanded?'open':''}><summary>계산 근거 보기</summary><dl class="facts"><dt>관측 위험차 B−A</dt><dd>${pp(g.diff)}</dd><dt>상대 변화 / A 기준</dt><dd>${Number.isFinite(g.relative_change)?pct(g.relative_change):'정의 불가 / 미제공'}</dd><dt>명목 위험차 구간</dt><dd>${Array.isArray(g.ci)?pp(g.ci[0])+' ~ '+pp(g.ci[1]):'추론 조건 미확인 또는 미지원'}</dd><dt>원래 p값</dt><dd>${pv(g.p_raw)}</dd><dt>조정 p값</dt><dd>${pv(g.p_adjusted)}</dd><dt>통계적 승패</dt><dd><strong>${win(g.winner)}</strong></dd></dl></details>`;}
function renderResults(){const r=state.result;if(!r)return;const o=r.overall;$('#experiment-context').innerHTML=ABNarrative.context(experimentMeta());const valid=Boolean(o&&o.A&&o.B);$('#result-title').textContent=valid?win(o.winner):'이 입력으로 판정할 수 없습니다.';$('#result-subtitle').textContent=sourceLabel()+' · '+(r.inference_allowed?'선택한 조건·방법 안의 추론입니다. 실제 적용 승인은 별도입니다.':'추론 조건을 확인하지 못했거나 지원 범위를 벗어나 기술 통계만 보거나 판정을 제한합니다.');$('#stale-warning').hidden=true;$('#result-summary').innerHTML=summaryMarkup(r);$('#overall-results').innerHTML=valid?groupResult(o,'전체 결과'):issuesMarkup(r.issues);const groups=Array.isArray(r.segments)?r.segments:[];$('#segment-results').innerHTML='<h2>집단별 결과와 직접 차이</h2>'+(groups.length?groups.map((g,i)=>'<details open><summary>'+esc(segmentName(g,i))+'</summary>'+groupResult(g,'집단 '+(i+1))+'</details>').join(''):'<p>지원 가능한 집단 결과가 없습니다. 없는 고객 속성이나 집단 결과를 생성하지 않습니다.</p>')+`${ABNarrative.card(ABNarrative.interaction(r))}<h3>집단 간 직접 효과 차이</h3><p class="small">두 집단의 B−A 차이를 직접 비교합니다. 한 집단만 유의하다는 결과와 다릅니다.</p><dl class="facts"><dt>직접 위험차 차이</dt><dd>${pp(r.interaction?.difference??r.interaction?.diff)}</dd><dt>조정 p값</dt><dd>${pv(r.interaction?.p_adjusted)}</dd><dt>집단 차이 판정</dt><dd>${Number.isFinite(r.interaction?.p_adjusted)?(r.interaction.p_adjusted<=.05?'직접 차이 근거 있음 / 적용은 별도':'직접 차이 판정 보류 / 같다는 증명 아님'):'추론 미실행'}</dd></dl>`+issuesMarkup((r.issues||[]).filter(i=>/SEG|GROUP|INTER|EXPLO|MISSING/.test(String(i.code).toUpperCase())));$('#method-details').innerHTML=`<dl class="facts"><dt>검정</dt><dd>Fisher exact 양측 / 고정 두 군 이항</dd><dt>구간</dt><dd>Wilson·Newcombe 명목 95% 근사 구간. Holm 가족 동시 구간이 아닙니다.</dd><dt>비교 가족</dt><dd>${esc(JSON.stringify(r.family))}</dd><dt>조건</dt><dd>${esc(JSON.stringify(state.resultPlan))} / 사용자 확인이며 독립 인증 아님</dd><dt>로컬 입력 SHA-256</dt><dd>${esc(state.hash||'원자료 없음')}</dd><dt>처리</dt><dd>브라우저 Worker 안에서 파싱·집계·계산. 원자료 서버 전송 없음.</dd></dl>`+conditionsMarkup(true)+issuesMarkup(r.issues);$('#rule-explanation').innerHTML=`<p><strong>${valid?win(o.winner):'분석 제한'}</strong></p><p>${!r.inference_allowed?'조건이 확인되지 않으면 비율이 높더라도 실험의 인과 효과나 통계적 승리를 확정하지 않습니다.':o?.winner==='hold'?'승패 보류는 차이 없음이나 동등성·안전의 증명이 아닙니다. 효과와 구간, 필요한 정보량을 함께 검토하세요.':'선택한 비교 가족과 가정 아래의 통계 결과입니다. 비용·동의·보호·적용 범위가 자동으로 충족된 것은 아닙니다.'}</p><p>실제 적용 판단과 보호 상태는 별도로 확인합니다. 결과를 보며 유의할 때까지 실험을 임의 연장하지 마세요.</p>`;$('#method-details').innerHTML+=lineageMarkup();$('#llm-preview').textContent=JSON.stringify(explanationFacts(),null,2);$('#llm-answer').replaceChildren();$('#llm-status').textContent='미요청';$('#llm-consent').checked=false;$('#explain').disabled=true;$('nav [data-view=results]').disabled=!valid;$('#share-confirm').checked=false;$('#export-report').disabled=true;$('#print-report').disabled=true;}
function explanationFacts(){const r=state.result||{},i=r.interaction||{},groups=(r.segments||[]).slice(0,2);return {analysis_status:({ok:'valid',descriptive:'limited',limited:'limited',invalid:'invalid',unsupported:'unsupported'}[r.status]||'limited'),overall_decision:['A','B','hold','not_tested'].includes(r.overall?.winner)?r.overall.winner:'not_tested',segments:groups.map((g,n)=>({id:'G'+(n+1),decision:['A','B','hold','not_tested'].includes(g.winner)?g.winner:'not_tested'})),interaction:Number.isFinite(i.p_adjusted)?(i.p_adjusted<=.05?'supported':'not_supported'):'not_tested',guardrail:'not_assessed',design_user_confirmed:Boolean(r.inference_allowed),adjustment:(r.inference_allowed&&(r.family?.planned_tests>1||r.family?.size>1||r.family?.m>1))?'holm':'none',issues:[...new Set((r.issues||[]).map(x=>x.code))].slice(0,30)};}
async function explain(){if(!state.result||!$('#llm-consent').checked)return;const rev=state.revision;$('#explain').disabled=true;$('#llm-status').textContent='실제 요청 중';$('#llm-answer').textContent='실제 모델 응답을 기다립니다. 계산 결과는 그대로 유지합니다.';try{const response=await fetch('/api/explain',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true,facts:explanationFacts()})});const data=await response.json();if(rev!==state.revision)return;if(!response.ok)throw Error(data.message||data.error||'연결 실패');if(data.source!=='actual_llm_via_existing_hermes_profile')throw Error('설명 출처를 확인하지 못했습니다.');state.llm=data;$('#llm-status').textContent='실제 호출 성공';const container=$('#llm-answer');container.replaceChildren();const origin=document.createElement('p');origin.className='llm-origin';origin.textContent='실제 LLM 응답 / 기존 Hermes '+data.profile+' 프로필';container.append(origin);for(const [title,value] of [['요약',data.answer.summary],['한계',data.answer.cautions.join('\n')],['다음 확인',data.answer.next_steps.join('\n')]]){const h=document.createElement('h3');h.textContent=title;const p=document.createElement('p');p.className='llm-text';p.textContent=value;container.append(h,p);}const refs=document.createElement('p');refs.className='small';refs.textContent='근거 키: '+data.answer.evidence_refs.join(', ')+' / 구조·숫자 금지 검사. 의미의 완전한 검증 아님.';container.append(refs);}catch(e){if(rev===state.revision){$('#llm-status').textContent='호출·검증 실패';$('#llm-answer').textContent=e.message+' 규칙 기반 설명과 원래 계산 결과를 확인하세요.';}}finally{if(rev===state.revision)$('#explain').disabled=!$('#llm-consent').checked;}}
function reportHTML(){
 const hasCsv=hasCsvResult();
 const rolloutReport=ABRollout.report(rollout.current(),esc,
   hasCsv?{audience:'',window:'',purpose:'',policyA:'',policyB:''}:experimentMeta());
 const frame=body=>'<article class="analysis-report"><h1>A/B 실험 판단 보고서</h1>'+body+'</article>';
 if(!hasCsv)return rolloutReport?frame(rolloutReport):'<p>아직 공유할 결과가 없습니다.</p>';
 const r=state.result;const withGroups=$('#share-groups').checked;const safeFamily={m:r.family?.m,method:r.family?.method,alpha:r.family?.alpha,included_hypotheses:(r.family?.hypotheses||[]).map(h=>h.key)};return frame(`<h2>판정 요약</h2><div class="report-verdict"><strong>${win(r.overall.winner)}</strong><p>${esc(sourceLabel())} / 로컬 계산 결과</p></div><h2>실험과 적용 범위</h2><p><strong>목적:</strong> ${esc(getMeta('purpose')||'미기록')}</p><p><strong>성공 사건:</strong> ${esc(getMeta('metric')||'미기록')} / 관측: ${esc(getMeta('window')||'미기록')}</p>${ABNarrative.context(experimentMeta())}<h2>승리 조건과 판단 근거</h2><p>실험 조건을 충족한 비교에서 조정 p값이 0.05 이하일 때 지표가 더 높은 군을 표시합니다. 실제 적용 조건은 다음 행동에 기록합니다.</p><h2>A/B 결과 입력</h2>${groupResult(r.overall,'전체 결과',true)}${withGroups?(r.segments||[]).map((g,i)=>groupResult(g,'집단 '+(i+1)+' / '+(segmentName(g,i)),true)).join('')+ABNarrative.card(ABNarrative.interaction(r))+'<h2>집단 간 직접 차이</h2><p>G1−G2 위험차 차이: '+pp(r.interaction?.diff)+' / 조정 p값: '+pv(r.interaction?.p_adjusted)+'. 직접 검정을 수행하지 못했다면 집단 차이가 입증된 것으로 읽지 않습니다.</p>':'<p>집단 이름과 상세 결과는 공유에서 제외했습니다. 전체만으로 집단 차이를 주장하지 않습니다.</p>'}<h2>다음 행동</h2>${judgmentMarkup()}<p>${esc($('#decision').value||'실제 적용 결정 미기록')}</p><p>${esc($('#revisit').value||'재검토 조건 미기록')}</p><h2>방법과 한계</h2>${conditionsMarkup(false)}<p>Fisher exact 양측, Wilson·Newcombe 명목 95% 근사 구간. 구간은 가족 동시 구간이 아닙니다. 승패는 비교 가족에 따른 조정 p값을 사용합니다. 가족: ${esc(JSON.stringify(safeFamily))}.</p><p>설계 조건은 사용자 확인이며 독립 검증이 아닙니다. 이 CSV 분석은 보호, 안전, 경제성이나 실제 승인을 판정하지 않습니다. ${isSynthetic()?'합성 자료이며 실제 성과가 아닙니다.':''}</p><p>제한 코드: ${esc((r.issues||[]).map(i=>i.code).join(', ')||'없음')}.</p><p>원자료·ID·파일명·LLM 출력은 포함하지 않았습니다.</p>${lineageMarkup()}${rolloutReport?'<hr><p>아래 확대 판단은 위 CSV 분석과 별도로 입력한 집계를 사용합니다.</p>'+rolloutReport:''}`);}
function renderReport(){$('#csv-share-options').hidden=!hasCsvResult();$('#report-preview').innerHTML=reportHTML();renderJudgmentGuide();}
function download(name,text,type){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
const reportLayout = `
.analysis-report>h1{font-size:clamp(1.5rem,4vw,2.25rem);line-height:1.3;margin:0 0 1.4rem}
.analysis-report h2{margin:1.65em 0 .55em;font-size:1.125rem}
.report-verdict{background:#edf3fb;border:1px solid #cbd9ec;border-radius:12px;padding:16px 20px}
.report-verdict strong{font-size:1.25rem}.report-verdict p{margin:.35em 0 0}
.rollout-scope{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.55em 1em}
.rollout-scope dt{font-weight:700}.rollout-scope dd{margin:0}
.report-warning{border-left:4px solid #945900;padding:.6em .9em;background:#fff7e7}
@media(max-width:520px){.rollout-scope{grid-template-columns:minmax(0,1fr)}.rollout-scope dd{margin-bottom:.6em}}
@media print{.report-verdict,.rollout-scope{break-inside:avoid}.analysis-report h2{break-after:avoid}}
`;
const reportStyles=reportLayout+"body{overflow-wrap:anywhere;font:16px/1.8 'Malgun Gothic',sans-serif;color:#202B3A;background:white;max-width:1000px;padding:24px;margin:auto}table{width:100%;border-collapse:collapse}td,th{padding:10px;border-bottom:1px solid #7F8C9F;text-align:left}.table-wrap{overflow:auto}.facts{display:grid;grid-template-columns:170px 1fr}.facts dt,.facts dd{margin:0;padding:10px;border-bottom:1px solid #E5E9F0}.badge{border:1px solid #7F8C9F;padding:8px}.rate-grid{display:flex;gap:30px}.rate-grid strong{font-size:24px;display:block}@media print{body{font-size:12pt;padding:0}}"+".context-panel{margin:0 0 24px}.experiment-context h2{font-size:20px}.experiment-context>.small{margin:6px 0 18px}.policy-pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}.policy-pair>div{padding:17px 18px;border-radius:12px;background:var(--paper,#F5F7FA);min-width:0}.policy-pair>div:nth-child(2){background:var(--soft,#EDF3FF)}.policy-pair span{display:block;font-size:12px;color:var(--muted,#586779);margin-bottom:5px}.policy-pair strong{display:block;font-size:17px;line-height:1.65;font-weight:650;overflow-wrap:anywhere}.context-facts{display:grid;grid-template-columns:85px minmax(0,1fr) 85px minmax(0,1fr);gap:11px 15px;margin:22px 0 0}.context-facts dt,.context-facts dd{margin:0;font-size:13px;line-height:1.8;overflow-wrap:anywhere;min-width:0}.context-facts dt{color:var(--muted,#586779)}.policy-caption{margin-top:10px;font-size:13px!important;font-weight:600!important;color:var(--ink,#202B3A)!important;overflow-wrap:anywhere}.decision-reason{background:var(--paper,#F5F7FA);padding:18px 20px;border-radius:13px;margin:20px 0}.decision-reason h3{font-size:16px;margin:0 0 9px;line-height:1.65}.decision-reason p{font-size:14px;line-height:1.85;margin:8px 0;color:var(--ink,#202B3A)}.decision-reason .next-check{font-size:13px;color:var(--muted,#586779);margin-top:12px}.next-check strong{color:var(--ink,#202B3A);font-weight:650}.policy-inputs{padding-top:5px;margin-top:20px;border-top:1px solid var(--hair,#E5E9F0)}.report-preview .experiment-context{margin:24px 0}.report-preview .context-facts{grid-template-columns:85px minmax(0,1fr)}\n@media(max-width:760px){.context-panel{padding:23px 20px;margin-bottom:18px}.policy-pair{gap:10px}.policy-pair>div{padding:14px 12px}.policy-pair strong{font-size:15px}.context-facts{grid-template-columns:75px minmax(0,1fr);gap:10px 12px}.context-facts dt,.context-facts dd{font-size:13px}.decision-reason{padding:16px}.decision-reason h3{font-size:15px}.decision-reason p{font-size:13px}.policy-caption{font-size:12px!important}}\n@media print{.experiment-context{break-inside:avoid;margin:20px 0}.policy-pair{grid-template-columns:1fr 1fr}.context-facts{grid-template-columns:30mm minmax(0,1fr)}.decision-reason{break-inside:avoid}.experiment-context *,.decision-reason *,.policy-caption{font-size:12pt!important}}\n";
function projectObject(){const {record,draft}=rollout.snapshot();const version=record?.followup?10:(draft||record?.metrics||record?.criteriaEdited?9:record?8:7);return {format:'ab-local-project',version,...(record?{rollout:record}:{}),...(draft?{rollout_plan:draft}:{}),conditions:readConditions(),design:design?ABDesign.normalize(design):null,lineage:state.lineage||lineageSeed?.lineage||ABLineage.empty(),judgment:judgmentObject(),source_kind:state.sourceKind,synthetic:isSynthetic(),source_digest:state.hash,plan:{...plan(),purpose:getMeta('purpose'),metric:getMeta('metric'),window:getMeta('window'),policyA:getMeta('policy-a'),policyB:getMeta('policy-b'),audience:getMeta('audience')},cells:state.prepared?.cells||[],decision:$('#decision').value,revisit:$('#revisit').value,engine_version:state.result?.version||null};}
function csvCell(x){const s=String(x??'');return '"'+s.replace(/"/g,'""')+'"';}
async function restoreProject(file){cancelRolloutExample();const ticket=startInput('restore',false);try{
 if(file.size>ABProject.MAX_BYTES)throw Error('프로젝트 파일은 8MiB 이하여야 합니다.');
 const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());if(!ownsInput(ticket))return;
 const x=ABProject.parse(text);if(!ownsInput(ticket))return;resetMapping();
 design=x.design;designRender();markChanged(true);const fields={purpose:'#purpose',metric:'#metric',window:'#window',policyA:'#policy-a',policyB:'#policy-b',audience:'#audience'};
 for(const [key,id] of Object.entries(fields))setMeta(id.slice(1),x.plan[key]);
 conditions=x.conditions;renderConditions();$('#include-segments').checked=x.plan.includeSegments;
 $('#format').value='aggregate';$('#data-text').value=ABProject.csv(x.cells);$('#decision').value=x.decision;$('#revisit').value=x.revisit;$('#decision-direction').value=x.judgment.direction;$('#decision-checks').value=x.judgment.checks;
 lineageSeed={text:$('#data-text').value,lineage:x.lineage};state.lineage=x.lineage;state.hash=x.lineage.current?.digest||null;state.sourceKind=x.cells.length?'project':'plan_project';state.syntheticOrigin=x.synthetic;rollout.restore(x.rollout,x.rollout_plan);syncInputControls();updateTop();go(x.rollout||x.rollout_plan||x.cells.length?'input':design?'design':'input');
 notify(x.rollout?'확대 판단의 입력을 복원하고 근거를 다시 계산했습니다. 판정과 보고서 저장에서 확인하세요.':x.rollout_plan?'승리 조건을 복원했습니다. 같은 기준으로 A/B 결과를 입력하세요.':'프로젝트 계획과 집계를 복원했습니다. 입력을 확인하고 재분석하세요.');
 }catch(e){if(ownsInput(ticket))notify('복원 실패: '+e.message);}finally{finishInput(ticket);}}

function fillExample(kind){if(design&&!confirm('합성 예시는 현재 설계와 별개입니다. 현재 계획을 비우고 예시를 열까요?'))return;design=null;rawMeta.clear();designRender();lineageSeed=null;resetMapping();markChanged(true);state.sourceKind='synthetic';state.syntheticOrigin=true;$('#format').value=kind==='individual'?'individual':'aggregate';const aggregate='arm,success,total,segment\nA,50,500,new\nB,75,500,new\nA,80,500,existing\nB,75,500,existing';if(kind==='natural'){$('#data-text').value='A: 1000명 중 130명 성공\nB: 1000명 중 150명 성공';$('#include-segments').checked=false;}else if(kind==='aggregate'){$('#data-text').value=aggregate;$('#include-segments').checked=true;}else{const rows=['subject_id,arm,outcome,segment,observed'];for(const g of ['new','existing'])for(const arm of ['A','B']){const success=g==='new'?(arm==='A'?10:15):(arm==='A'?16:15);for(let i=0;i<100;i++)rows.push(['S_'+g+'_'+arm+'_'+i,arm,i<success?1:0,g,1].join(','));}$('#data-text').value=rows.join('\n');$('#include-segments').checked=true;}$('#purpose').value='시승 안내 결과와 고객군 차이를 이해하기';$('#metric').value='합성 예시의 시승 완료 여부';$('#window').value='예시 가정: 개인별 관측 완료';$('#audience').value='합성 예시: 이번 실험에 배정된 신규·기존 고객';$('#policy-a').value='가치 안내';$('#policy-b').value='편의 안내';conditions=ABConditions.empty();for(const k of ABConditions.KEYS)conditions[k]={status:'yes',evidence:'',origin:'synthetic_assumption'};renderConditions();$('#file-note').textContent='합성 예시입니다. 선택된 확인됨은 합성 가정이지 실제 실험 인증이 아닙니다.';updateTop();}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b?.dataset.view&&!b.disabled){go(b.dataset.view);if(b.id==='rollout-to-report')$('#report-heading').focus();}});
$('#rollout-start').onclick=rollout.start;
document.querySelectorAll('[data-rollout-example]').forEach(button=>{
 button.addEventListener('click',()=>loadRolloutExample(button));
});
$('#prepare').addEventListener('click',prepare);$('#analyze').addEventListener('click',analyze);$('#example-aggregate').onclick=()=>fillExample('aggregate');$('#example-individual').onclick=()=>fillExample('individual');$('#example-natural').onclick=()=>fillExample('natural');
$('#data-text').addEventListener('input',()=>{state.sourceKind=isSynthetic()?'synthetic_edited':'pasted';clearAssumptions();markChanged(true);});$('#format').addEventListener('change',()=>{clearAssumptions();markChanged(true);});
for(const id of ['purpose','metric','window','policy-a','policy-b','audience'])$('#'+id).addEventListener('input',()=>{rawMeta.delete(id);markChanged(false);});for(const id of metaIds)$('#'+id).addEventListener('change',()=>markChanged(false));
$('#confirm-input').onchange=syncInputControls;
$('#csv-file').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;e.target.value='';const ticket=startInput('file',false);$('#prepare-state').textContent='브라우저에서 파일을 읽는 중입니다.';try{
 if(f.size>MAX_BYTES)throw Error('2MiB를 넘는 파일은 미지원입니다.');const buffer=await f.arrayBuffer();if(!ownsInput(ticket))return;
 const text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);if(!ownsInput(ticket))return;
 try{ABEngine.parseTable(text);}catch(error){throw Error((error.code?error.code+': ':'')+error.message);}if(!ownsInput(ticket))return;
 lineageSeed=null;resetMapping();markChanged(true);clearAssumptions();rollout.restore(null);syncInputControls();renderReport();$('#data-text').value=text;state.sourceKind='csv';state.syntheticOrigin=false;$('#file-note').textContent='파일을 브라우저에서 읽었습니다. 서버에 보내지 않았습니다. 열과 입력 구조를 확인해 주세요.';$('#prepare-state').textContent='파일을 읽었습니다. 데이터 확인하기를 눌러 주세요.';updateTop();
 }catch(err){if(ownsInput(ticket)){$('#prepare-state').textContent='새 파일을 반영하지 못했습니다. 현재 텍스트를 확인해 주세요.';notify('파일 읽기 실패: '+err.message);}}finally{if(ownsInput(ticket)){e.target.value='';finishInput(ticket);}}});
$('#guide').onclick=()=>{const node=$('#guide-answer');node.hidden=false;node.textContent='규칙 기반 설계 안내: 비교할 두 정책, 성공 사건과 전체 배정 분모, 각자에게 같은 관측 기회, 배정 전 집단, 고정 종료·보호 조건을 정하세요. 결과가 없으면 계획까지만 기록합니다. 문구·집단을 자동 생성한 LLM 응답은 아닙니다.';};
$('#llm-consent').onchange=()=>$('#explain').disabled=!$('#llm-consent').checked||!state.result;$('#explain').onclick=explain;
for(const id of ['decision','revisit'])$('#'+id).addEventListener('input',()=>{clearShare();renderReport();});$('#share-groups').onchange=()=>{clearShare();renderReport();};$('#share-confirm').onchange=()=>{clearPrint();syncInputControls();};
$('#export-report').onclick=()=>{if(!canShare())return;download('AB_RESULT_REPORT.html','<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>A/B 실험 판단 보고서</title><style>'+reportStyles+'.rate-grid>div:nth-child(2),.policy-pair>div:nth-child(2){background:#F5F7FA}.calc-details>summary{display:none}'+'</style></head><body>'+reportHTML()+'</body></html>','text/html;charset=utf-8');notify('선택한 범위의 보고서를 파일로 저장했습니다. 서버 공개는 하지 않았습니다.');};$('#print-report').onclick=()=>{if(canShare()){preparePrint();window.print();}};
function preparePrint(){clearPrint();$('#print-area').innerHTML=canShare()?reportHTML():'<p>현재 확인된 보고서가 없습니다. 분석·공유 범위를 확인한 뒤 인쇄해 주세요.</p>'; }
window.addEventListener('beforeprint',preparePrint);window.addEventListener('afterprint',clearPrint);
$('#save-project').onclick=()=>{if($('#data-text').value.trim()&&(!state.prepared||errors(state.prepared.issues))){notify('입력 오류를 고치고 집계를 확인한 뒤 저장해 주세요. 오류 행을 제외해 저장하지 않습니다.');return;}try{const text=ABProject.stringify(projectObject());download('AB_LOCAL_PROJECT.json',text,'application/json;charset=utf-8');}catch(e){notify('저장 실패: '+e.message);return;}notify('프로젝트를 저장했습니다. 확대 판단을 입력한 경우 근거도 함께 저장됩니다. 집계도 민감할 수 있으니 보관에 유의하세요.');};$('#restore-project').onclick=()=>$('#project-file').click();$('#project-file').onchange=e=>{const f=e.target.files?.[0];if(f)restoreProject(f);e.target.value='';};$('#reset').onclick=()=>{if(confirm('미저장 입력과 결과를 비우고 새 실험을 시작할까요?'))location.reload();};$('#about-button').onclick=()=>$('#about').showModal();$('#close-about').onclick=()=>$('#about').close();
for(const k of ABConditions.KEYS){const id=ABConditions.IDS[k];for(const [suffix,event] of [['','change'],['-evidence','input']])$('#'+id+suffix).addEventListener(event,()=>{conditions[k].origin='user_statement';if(suffix==='-evidence')conditions[k].evidence=$('#'+id+'-evidence').value;readConditions();$('#'+id+'-origin').textContent=conditionOrigin(conditions[k]);markChanged(false);});}
const reportStyle=document.createElement('style');
reportStyle.textContent=reportLayout;
document.head.append(reportStyle);
renderConditions();initWorkflow();initDesign();makeWorker();updateTop();fetch('/api/status').then(r=>r.json()).then(data=>{$('#llm-status').textContent=data.cli_available?'기존 연결 사용 가능 · 호출 전':'CLI 없음 · 미연결';}).catch(()=>{$('#llm-status').textContent='로컬 서버 연결 필요';});

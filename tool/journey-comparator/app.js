'use strict';

const el = (id) => document.getElementById(id);
const form = el('design');
const consent = el('consent');
const status = el('request-status');
const customer = el('customer');
const countsForm = el('counts');
const countNames = ['totalA', 'hitsA', 'totalB', 'hitsB'];
const complete = el('counts-ready');
const ebookHits = el('ebook-hits-b');
const ebookOptOuts = el('ebook-opt-outs-b');
let countSource = 'manual';
const stageNames = ['시작', '대기', '조건 확인', '다음 행동'];
let configured = false;
let busy = false;
let currentPlan = null;
let demo = false;
let ebookCaseActive = false;
let step = 0;
let activeRecord = null;
const HISTORY_KEY = 'journey-comparator.history.v1';
const PORTFOLIO_SEEDED_KEY = HISTORY_KEY + '.portfolio-seeded';
const HISTORY_LIMIT = 100;
const sidebar = el('history-panel');
const historyStatus = el('history-status');
let historyReadFailed = false;
let historyStorageSnapshot = null;
let records = loadHistory();
const selectedRecordIds = new Set();
let deletePending = null;
let deleteBackupBusy = false;
const provenanceFields = Array.from(el('provenance').querySelectorAll('input'));
const caseSourceKey = HISTORY_KEY + '.test-drive.source';

const sample = {
  situation: '정기점검 안내를 받은 고객의 예약을 늘리고 싶어요.',
  a: '첫 안내 다음 날에도 미예약이면 같은 문구로 다시 안내합니다.',
  b: '첫 안내 이틀 뒤에도 미예약이면 같은 문구로 다시 안내합니다.'
};

const ebookCase = {
  id: 'test-drive-ebook-7',
  minimumImprovement: 0.005,
  maxOptOutIncrease: 0.002,
  optOutsA: 27,
  optOutsB: 41,
  presets: {
    winner: {completions: 347, withdrawals: 19},
    review: {completions: 364, withdrawals: 19},
    hold: {completions: 364, withdrawals: 20}
  },
  a: '차량 가치 안내',
  b: '시승 편의 안내',
  counts: {totalA: 3269, hitsA: 298, totalB: 3286, hitsB: 332},
  plan: {
    hypothesis: '차량 가치보다 시승 예약 편의를 강조하면 배정 고객의 28일 시승 완료율이 달라지는지 비교합니다.',
    a: ['시승 경험이 없고 연락에 동의한 잠재 고객을 A안에 배정합니다.', '차량 가치를 강조한 안내를 보냅니다.', '28일 동안 고객의 예약과 방문을 관측합니다.', '배정 고객 중 실제 시승을 마친 고객을 셉니다.'],
    b: ['같은 조건의 잠재 고객을 B안에 배정합니다.', '시승 예약 편의를 강조한 안내를 보냅니다.', 'A안과 같은 28일 동안 예약과 방문을 관측합니다.', '배정 고객 중 실제 시승을 마친 고객을 셉니다.'],
    assignment: '시승 경험이 없고 연락에 동의한 잠재 고객을 A/B에 무작위 배정합니다.',
    metric: '주지표는 배정 고객 중 28일 안에 실제 시승을 완료한 비율입니다. 예약은 진단 지표, 수신 철회는 보호 지표입니다.',
    stopping: '이 가상 사례의 집계는 배정 뒤 28일을 기준으로 합니다. 실제 실험은 사전에 정한 표본 수와 마지막 배정 고객의 관측 완료를 확인합니다.',
    data: ['배정 명부: 고유 고객과 그룹 및 배정 시각', '시승 원장: 실제 시승 완료 여부와 시각', '예약 및 수신 동의 이력: 경로와 보호 지표']
  }
};

function setEbookCase(active) {
  if (ebookCaseActive && !active) {
    const url = new URL(location.href);
    url.searchParams.delete('case');
    history.replaceState(history.state, '', url);
  }
  ebookCaseActive = active;
  el('csv-entry').hidden = active;
  el('manual-entry').hidden = true;
  el('ebook-case').hidden = !active;
  el('design-entry').hidden = active;
  const verdictSlot = el(active ? 'ebook-verdict-slot' : 'outcome-verdict-slot');
  el(active ? 'ebook-detail-slot' : 'outcome-verdict-slot').append(el('verdict-card'));
  verdictSlot.append(el('ebook-result-actions'));
  el('ebook-result-actions').hidden = !active;
  el('general-brief').hidden = active;
  el('ebook-result-detail').hidden = !active;
  el('general-audit').hidden = active;
  el('ebook-statistical-label').hidden = !active;
  el('ebook-expansion').hidden = !active;
  el('ebook-guardrail').hidden = !active;
  el('ebook-final').hidden = !active;
  el('reset-counts').hidden = active;
  for (const lane of ['a', 'b']) {
    el('hits-' + lane + '-label').textContent = active ? '시승 완료 인원' : '목표 달성 인원';
  }
  el('outcome-help').textContent = active
    ? '배정 고객 중 28일 안에 실제 시승을 완료한 인원입니다.'
    : 'A안과 B안의 배정 인원과 목표를 달성한 인원을 넣으세요.';
}

const allCountNames = [...countNames, "withdrawA", "withdrawB"];

function fillCounts(values, source) {
  for (const name of allCountNames) countsForm.elements[name].value = values[name] ?? '';
  complete.checked = source === 'sample';
  countSource = source;
  renderVerdict(source === 'sample');
}

function openEbookCase() {
  el('ebook-result-return').href=new URLSearchParams(location.search).get('reader')==='lab'
    ? './book/35' : 'https://ab-ebook-editorial-preview.jhheo5163.workers.dev/reader#page=35';
  setEbookCase(true);
  showStudio();
  activeRecord = null;
  demo = false;
  step = 0;
  currentPlan = ebookCase.plan;
  const fmt = new Intl.NumberFormat('ko-KR');
  el('ebook-policy-a').textContent = ebookCase.a;
  el('ebook-policy-b').textContent = ebookCase.b;
  el('ebook-count-a').textContent =
    fmt.format(ebookCase.counts.totalA) + '명 중 ' + fmt.format(ebookCase.counts.hitsA) + '명 완료';
  el('ebook-count-b').textContent =
    '배정 ' + fmt.format(ebookCase.counts.totalB) + '명 / 원래 완료 ' + fmt.format(ebookCase.counts.hitsB) + '명';
  ebookHits.max = ebookCase.counts.totalB;
  ebookOptOuts.max = ebookCase.counts.totalB;
  el('ebook-opt-outs-help').textContent =
    'A안 ' + fmt.format(ebookCase.counts.totalA) + '명 중 ' + fmt.format(ebookCase.optOutsA) +
    '명 철회 고정 / B안 원래 ' + fmt.format(ebookCase.optOutsB) + '명 철회';
  const winner = firstCompletionAbove(0);
  const expansion = firstCompletionAbove(ebookCase.minimumImprovement);
  el('ebook-win-threshold').textContent = winner === null
    ? '이 배정 인원에서는 B안 승자 기준에 도달할 수 없습니다.'
    : 'B안 완료 ' + fmt.format(winner) + '명부터 B안 승자입니다.';
  el('ebook-expansion-threshold').textContent = expansion === null
    ? '이 배정 인원에서는 개선폭 기준에 도달할 수 없습니다.'
    : 'B안 완료 ' + fmt.format(expansion) + '명부터 개선폭 기준을 통과합니다.';
  drawPlan();
  resetEbookCounts();
}

function updateEbookCounts() {
  countsForm.elements.hitsB.value = ebookHits.value;
  countSource = ebookHits.valueAsNumber === ebookCase.counts.hitsB ? 'ebook' : 'ebookScenario';
  syncEbookStepper(ebookHits, 'ebook-hits');
  renderVerdict();
}

function syncEbookStepper(input, prefix) {
  el(prefix + '-minus').disabled = input.validity.valid && input.valueAsNumber === 0;
  el(prefix + '-plus').disabled = input.validity.valid && input.valueAsNumber === ebookCase.counts.totalB;
}

function updateEbookOptOuts() {
  syncEbookStepper(ebookOptOuts, 'ebook-opt-outs');
  renderVerdict();
}

function resetEbookCounts() {
  ebookHits.value = ebookCase.counts.hitsB;
  ebookOptOuts.value = ebookCase.optOutsB;
  syncEbookStepper(ebookHits, 'ebook-hits');
  syncEbookStepper(ebookOptOuts, 'ebook-opt-outs');
  fillCounts(ebookCase.counts, 'ebook');
}

function samplePlan(customerState = customer.value) {
  const booked = customerState === 'booked';
  const optedOut = customerState === 'optout';
  function lane(wait, alreadyBooked) {
    return [
      '정기점검 첫 안내를 받습니다.',
      '첫 안내 후 ' + wait + '까지 기다립니다.',
      optedOut ? '고객이 수신을 거부했습니다.' : alreadyBooked ? '고객이 예약을 완료했습니다.' : '아직 예약하지 않았습니다.',
      optedOut ? '재안내 제외 · 수신 거부' : alreadyBooked ? '재안내 제외 · 예약 완료' : '재안내 발송 · 미예약 및 수신 동의'
    ];
  }
  return {
    hypothesis: '같은 리마인드를 다음 날 또는 이틀 뒤에 보내면 예약 완료율이 달라지는지 비교합니다.',
    a: lane('다음 날', false),
    b: lane('이틀 뒤', booked),
    assignment: '첫 안내 대상 중 실험 참여 고객을 같은 시작점에서 A/B에 무작위로 나눕니다.',
    metric: '배정 고객의 예약 완료율을 비교하고 수신 철회율도 함께 확인합니다.',
    stopping: '사전에 정한 표본 수에 도달하고 마지막 배정 고객의 동일한 관측 기간이 끝난 뒤 비교합니다. 기간과 목표 인원은 발송 전에 정합니다.',
    data: ['배정 기록: 고객 식별자, A/B 그룹, 배정 시각', '발송 이력: 첫 안내 및 재안내 시각과 발송 여부', '예약 시스템: 예약 여부와 완료 시각', '수신 동의 이력: 철회 여부와 시각']
  };
}

function loadHistory() {
  try {
    historyStorageSnapshot = localStorage.getItem(HISTORY_KEY);
    const saved = JSON.parse(historyStorageSnapshot ?? '[]');
    if (!Array.isArray(saved)) throw new Error('Invalid stored history');
    const valid = saved.filter(record =>
      typeof record?.id === 'string' && typeof record.inputs?.situation === 'string' &&
      Array.isArray(record.plan?.a) && Array.isArray(record.plan?.b) && Array.isArray(record.plan?.data)
    );
    if (valid.length !== saved.length || saved.length > HISTORY_LIMIT) throw new Error('Invalid stored experiment');
    return valid;
  } catch {
    historyReadFailed = true;
    historyStatus.textContent = '저장된 실험을 읽지 못했습니다. 기존 기록을 보호하기 위해 새 내용은 저장하지 않습니다. 현재 작업은 실험 계획서로 내려받아 보관하세요.';
    return [];
  }
}

function persistHistory(expected = historyStorageSnapshot) {
  if (historyReadFailed) return false;
  try {
    if(localStorage.getItem(HISTORY_KEY)!==expected){
      historyStatus.textContent='다른 탭에서 실험이 바뀌었습니다. 최신 기록을 보호하기 위해 저장을 중단했습니다. 새로고침 후 다시 시도해 주세요.';
      return false;
    }
    const next=JSON.stringify(records);
    localStorage.setItem(HISTORY_KEY,next);
    historyStorageSnapshot=next;
    historyStatus.textContent = '';
    return true;
  } catch {
    historyStatus.textContent = '브라우저에 기록을 저장하지 못했습니다. 새로고침하면 현재 변경 내용을 잃을 수 있으니 실험 계획서를 내려받아 보관하세요.';
    return false;
  }
}

function showStudio(recordId = '') {
  el('studio').hidden = false;
  el('dashboard-back').hidden = false;
  el('dashboard').hidden = true;
  if (!ebookCaseActive) history.replaceState(null, '', './#studio' + (recordId ? '/' + encodeURIComponent(recordId) : ''));
  setCurrentNavigation(ebookCaseActive ? 'rail-case' : 'rail-design');
}

function decideComparison({lower, upper, diff}, ready, metric) {
  let decision;
  let reason;
  decision = '판단 보류';
  if (!ready) {
    reason = '무작위 배정, 사전 표본 수 도달, 관측 완료가 확인되면 승자를 판정할 수 있습니다.';
  } else if (lower <= 0 && upper >= 0) {
    const gap = (Math.abs(diff) * 100).toLocaleString('ko-KR', {maximumSignificantDigits: 3});
    const observed = diff === 0 ? '두 안의 ' + metric + '이 같고' :
      (diff > 0 ? 'B안' : 'A안') + '의 ' + metric + '이 ' + gap + '%p 높지만';
    reason = observed + ', 지금 데이터로는 어느 안이 더 효과적인지 확정하기 어렵습니다.\n두 안의 차이에 대한 95% 신뢰구간에 0이 포함됩니다.';
  } else {
    decision = (lower > 0 ? 'B안' : 'A안') + ' 승자';
    reason = metric === '시승 완료율'
      ? '시승 완료율 차이의 95% 신뢰구간 전체가 0보다 ' + (lower > 0 ? '높습니다. 이 가상 집계에서는 B안 완료율이 더 높습니다.' : '낮습니다. 이 가상 집계에서는 A안 완료율이 더 높습니다.')
      : '목표 달성률 차이의 95% 신뢰구간이 0을 포함하지 않습니다.';
  }
  return {decision, reason};
}

function evaluateRecord(record) {
  const counts = record.counts || {};
  const values = Object.fromEntries(allCountNames.map(name => [name, String(counts.values?.[name] ?? '')]));
  const comparison = evaluateCounts(values, counts.source, record.demo, counts.complete === true);
  const rollout = assessRollout(values, record.criteria, counts.complete === true, comparison);
  return {values, comparison, rollout};
}

function summarizeRecord(record) {
  const {values, comparison, rollout} = evaluateRecord(record);
  const rates = ['A', 'B'].map(lane => {
    const total = values['total'+lane], hits = values['hits'+lane];
    const valid = [total,hits].every(n => n != null && String(n).trim() && Number.isSafeInteger(Number(n))) &&
      Number(total)>0 && Number(hits)>=0 && Number(hits)<=Number(total);
    return lane+'안 '+(valid ? (100*Number(hits)/Number(total)).toFixed(2)+'%' : '—');
  }).join('　/　');
  return {rates, decision:comparison.decision, reason:comparison.reason, rollout};
}

function hasGroupCounts(record) {
  const values = record.counts?.values;
  return ['A', 'B'].every(lane => {
    const total = values?.['total' + lane];
    const hits = values?.['hits' + lane];
    return [total, hits].every(n => n != null && String(n).trim() !== '' && Number.isSafeInteger(Number(n))) &&
      Number(total) > 0 && Number(hits) >= 0 && Number(hits) <= Number(total);
  });
}

function filterExperiments() {
  const search = el('experiment-search');
  const normalize = text => text.normalize('NFC').toLowerCase().replace(/\s+/g, '');
  const query = normalize(search.value);
  const decision = decisionSelect.value;
  const rollout = rolloutSelect.value;
  const rows = el('dash-list').children;
  const recoverable = new Map();
  let matches = 0;
  for (const row of rows) {
    const name = row.querySelector('strong').textContent;
    const period = row.querySelector('.record-metadata dd').textContent;
    const matchesText = normalize(name).includes(query) || normalize(period).includes(query);
    const failed = [];
    if (!matchesText) failed.push(search);
    if (decision && row.dataset.decision !== decision) failed.push(decisionSelect);
    if (rollout && row.dataset.rollout !== rollout) failed.push(rolloutSelect);
    if (failed.length === 1) {
      const control = failed[0];
      recoverable.set(control, (recoverable.get(control) || 0) + 1);
    }
    const matched = failed.length === 0;
    if (!matched && row.contains(document.activeElement)) search.focus();
    row.hidden = !matched;
    if (matched) matches++;
  }
  el('search-result').textContent = '실험 ' + matches + '건';
  const chips = [];
  for (const control of [search, decisionSelect, rolloutSelect]) {
    const value = control.value.trim();
    if (!value) continue;
    const label = control === search ? '검색어 ' + value : value;
    const button = document.createElement('button');
    button.type = 'button';
    const count = !matches && recoverable.get(control);
    button.textContent = count ? label + ' 해제하면 ' + count + '건' : label + ' ×';
    button.setAttribute('aria-label', count ? button.textContent : label + ' 해제');
    button.addEventListener('click', () => {
      control.value = '';
      updateDashboardFilter();
      control.focus();
    });
    chips.push(button);
  }
  if (!matches && rows.length && !recoverable.size) {
    el('search-result').textContent += ' — 조건 하나만 풀어도 결과가 없습니다. 필터 초기화를 눌러 전체 실험을 보세요.';
  }
  el('active-filters').replaceChildren(...chips);
  updateSelection();
}

const dashboardFilterKey = HISTORY_KEY + '.dashboard-filter';
const searchInput = el('experiment-search');
const decisionSelect = el('decision-filter');
const rolloutSelect = el('rollout-filter');
try {
  const saved = JSON.parse(localStorage.getItem(dashboardFilterKey));
  if (typeof saved?.query === 'string') searchInput.value = saved.query;
  if (Array.from(decisionSelect.options).some(option => option.value === saved?.decision)) {
    decisionSelect.value = saved.decision;
  }
  if (Array.from(rolloutSelect.options).some(option => option.value === saved?.rollout)) {
    rolloutSelect.value = saved.rollout;
  }
} catch { /* Use the default controls if browser storage is unavailable. */ }

function updateDashboardFilter() {
  filterExperiments();
  try {
    localStorage.setItem(dashboardFilterKey, JSON.stringify({query: searchInput.value, decision: decisionSelect.value, rollout: rolloutSelect.value}));
  } catch {
    el('search-result').textContent += ' 이 브라우저에 검색 조건을 저장할 수 없습니다.';
  }
}
const entryUrl = new URL(location.href);
const entryFilters = [['decision', decisionSelect], ['rollout', rolloutSelect]];
const requestedFilters = entryFilters.filter(([key, select]) =>
  Array.from(select.options).some(option => option.value && option.value === entryUrl.searchParams.get(key)));
if (entryUrl.searchParams.get('view') === 'history' && requestedFilters.length) {
  searchInput.value = '';
  decisionSelect.value = '';
  rolloutSelect.value = '';
  for (const [key, select] of requestedFilters) select.value = entryUrl.searchParams.get(key);
  updateDashboardFilter();
  for (const [key] of entryFilters) entryUrl.searchParams.delete(key);
  history.replaceState(null, '', entryUrl);
}
window.addEventListener('pageshow', event => {
  if (event.persisted && !el('dashboard').hidden) location.reload();
});
searchInput.addEventListener('input', updateDashboardFilter);
decisionSelect.addEventListener('change', updateDashboardFilter);
rolloutSelect.addEventListener('change', updateDashboardFilter);

el('filter-reset').addEventListener('click', () => {
  searchInput.value = '';
  decisionSelect.value = '';
  rolloutSelect.value = '';
  updateDashboardFilter();
  searchInput.focus();
});

const rolloutStatuses = [
  ['최종 판단 대기', '집계와 기준 확인'],
  ['최종 확대 보류', '확대 보류'],
  ['확대 검토 가능', '확대 검토 가능']
];

function setCurrentNavigation(id) {
  for (const link of document.querySelectorAll('.site-nav a')) {
    link.removeAttribute('aria-current');
  }
  el(id).setAttribute('aria-current', 'page');
}

function recordTasks(record, comparison, values) {
  const tasks = [];
  if (!Number.isFinite(comparison.expansionLower)) {
    tasks.push({label:'집계 입력하기', target:'counts'});
  }
  if (['sampleSize','minLift','maxOptOut'].some(key => !Number.isFinite(record.criteria?.[key]))) {
    tasks.push({label:'사전 기준 확인하기', target:'criteria'});
  }
  if (Number.isFinite(comparison.expansionLower)) {
    if (record.counts?.complete !== true) {
      tasks.push({label:'실험 완료 조건 확인하기', target:'ready'});
    }
    if (['withdrawA','withdrawB'].some(key => !String(values[key]).trim() || !Number.isSafeInteger(Number(values[key])) || Number(values[key]) < 0 || Number(values[key]) > Number(values[key === 'withdrawA' ? 'totalA' : 'totalB']))) {
      tasks.push({label:'수신 철회 집계 확인하기', target:'withdrawal'});
    }
  }
  if (provenanceFields.some(field => !record.provenance?.[field.name]?.trim())) {
    tasks.push({label:'집계 출처 기록하기', target:'source'});
  }
  if (!tasks.length) tasks.push({label:'판정 근거 검토하기', target:'result'});
  return tasks;
}

function focusRecordSection(target) {
  const selectors = {counts:'#total-a', criteria:'#criteria-form input', ready:'#counts-ready', withdrawal:'#withdraw-a', source:'#provenance input', result:'#general-brief'};
  const field = document.querySelector(selectors[target]);
  if (!field) return;
  for (let parent = field.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS') parent.open = true;
  }
  field.focus({preventScroll:true});
  field.scrollIntoView({block:'center'});
}

function recordTaskLink(record, task) {
  const link = document.createElement('a');
  link.href = './?focus=' + task.target + '#studio/' + encodeURIComponent(record.id);
  link.textContent = task.label;
  link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openRecord(record);
    focusRecordSection(task.target);
  };
  return link;
}

function homeNode(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function homeMetric(label,value) {
  const node = homeNode('div',null,'home-metric');
  node.append(homeNode('span',label),homeNode('strong',value));
  return node;
}
function validWithdrawals(values) {
  return ['A','B'].every(lane => String(values['withdraw'+lane] ?? '').trim() !== '' && Number.isSafeInteger(Number(values['withdraw'+lane])) && Number(values['withdraw'+lane])>=0 && Number(values['withdraw'+lane])<=Number(values['total'+lane]));
}
function readiness(record) {
  if (!record) return [];
  const {values,comparison} = evaluateRecord(record);
  return [
    {name:'A/B 집계',ok:Number.isFinite(comparison.expansionLower),target:'counts'},
    {name:'사전 기준',ok:['sampleSize','minLift','maxOptOut'].every(key=>Number.isFinite(record.criteria?.[key])),target:'criteria'},
    {name:'관측 확인',ok:record.counts?.complete===true,target:'ready'},
    {name:'철회 집계',ok:hasGroupCounts(record)&&validWithdrawals(values),target:'withdrawal'},
    {name:'자료 출처',ok:provenanceFields.every(field=>record.provenance?.[field.name]?.trim()),target:'source'}
  ];
}
const readyViewKey=HISTORY_KEY+'.ready-view.v1';
let readyView={status:'',reason:'',open:false};
try {
  const saved=JSON.parse(localStorage.getItem(readyViewKey));
  if(saved&&['','확대 검토 가능','최종 확대 보류','최종 판단 대기'].includes(saved.status)&&['','benefit','withdrawal','both','other'].includes(saved.reason)){
    readyView={status:saved.status,reason:saved.status==='최종 확대 보류'?saved.reason:'',open:saved.open===true};
  }
} catch { /* Invalid saved filters must not affect experiment records. */ }
function saveReadyView(changes){
  readyView={...readyView,...changes};
  try {localStorage.setItem(readyViewKey,JSON.stringify(readyView));return true;}
  catch {return false;}
}
function restoreReadyView(){
  if(readyView.open&&!el('dashboard').hidden&&!historyView&&!location.hash&&!new URL(location.href).searchParams.has('case'))showReadyExperiments();
}
function showDashboardDetail(title,nodes,kind='') {
  el('dashboard-detail').dataset.kind=kind;
  el('dashboard-detail').returnValue='';
  el('dashboard-detail-title').textContent=title;
  el('dashboard-detail-body').replaceChildren(...nodes);
  el('dashboard-detail').showModal();
}
el('dashboard-detail-close').addEventListener('click',()=>el('dashboard-detail').close());
el('dashboard-detail').addEventListener('close',()=>{
  if(el('dashboard-detail').dataset.kind==='ready'&&el('dashboard-detail').returnValue!=='experiment')saveReadyView({open:false});
});
el('home-evidence-more').addEventListener('click',()=>showDashboardRecords('실험별 전환율과 판정',dashboardRecords()));
el('readiness-score').addEventListener('click',showReadyExperiments);
function readyRolloutReasons(record,summary){
  const {values,comparison,rollout}=summary;
  if(rollout[0]==='확대 검토 가능')return [{key:'eligible',text:'개선폭과 수신 철회 기준을 모두 통과했습니다. 운영 조건을 확인한 뒤 확대를 검토하세요.'}];
  if(rollout[0]!=='최종 확대 보류')return [{key:'pending',text:rollout[1]}];
  const {sampleSize,minLift,maxOptOut}=record.criteria;
  const reasons=[];
  if(Math.min(Number(values.totalA),Number(values.totalB))<sampleSize)reasons.push({key:'sample',text:'표본 부족: A안 '+values.totalA+'명, B안 '+values.totalB+'명으로 사전에 정한 각 '+sampleSize+'명에 도달하지 못했습니다.'});
  if(comparison.expansionLower<=minLift/100)reasons.push({key:'benefit',text:'개선폭 부족: 전환율 차이의 95% 신뢰구간 하한 '+signedPoints(comparison.expansionLower)+'가 최소 개선폭 '+signedPoints(minLift/100)+'를 넘지 못했습니다.'});
  const upper=compareRates(Number(values.totalA),Number(values.withdrawA),Number(values.totalB),Number(values.withdrawB)).upper;
  if(upper>maxOptOut/100)reasons.push({key:'withdrawal',text:'수신 철회 기준 초과: 철회율 차이의 95% 신뢰구간 상한 '+signedPoints(upper)+'가 허용 기준 '+signedPoints(maxOptOut/100)+'를 넘었습니다.'});
  if(!reasons.length&&comparison.decision!=='B안 승자')reasons.push({key:'winner',text:'B안 승리 근거 부족: 현재 승자 판정은 '+comparison.decision+'입니다. 이 확대 판정은 B안으로 전환할지를 평가합니다.'});
  return reasons.length?reasons:[{key:'other',text:rollout[1]}];
}
function showReadyExperiments(){
  const ready=dashboardRecords().filter(record=>readiness(record).every(item=>item.ok));
  const entries=ready.map(record=>{const summary=evaluateRecord(record);return {record,summary,reasons:readyRolloutReasons(record,summary)};});
  const intro=homeNode('p','준비 완료는 판단에 필요한 입력을 채웠다는 뜻입니다. B안이 이겨도 개선폭이 부족하거나 수신 철회 기준을 넘으면 확대를 보류합니다.');
  const filters=homeNode('div',null,'ready-filters');filters.setAttribute('role','group');filters.setAttribute('aria-label','준비 완료 실험의 확대 상태');
  const count=homeNode('p',null,'ready-list-count');count.setAttribute('role','status');
  const reasonPanel=homeNode('section',null,'ready-reason-panel');reasonPanel.setAttribute('aria-label','확대 보류 사유');
  const reasonFilters=homeNode('div',null,'ready-filters ready-reason-filters');reasonFilters.setAttribute('role','group');reasonFilters.setAttribute('aria-label','보류 사유로 보기');
  const held=entries.filter(e=>e.summary.rollout[0]==='최종 확대 보류');
  const hasReason=(entry,key)=>key==='both'?['benefit','withdrawal'].every(code=>entry.reasons.some(r=>r.key===code)):key==='other'?entry.reasons.some(r=>!['benefit','withdrawal'].includes(r.key)):entry.reasons.some(r=>r.key===key);
  const overlap=held.filter(e=>hasReason(e,'both')).length;
  const overlapButton=homeNode('button','두 사유 동시 해당 '+overlap+'개','ready-overlap-button');overlapButton.type='button';overlapButton.dataset.reason='both';overlapButton.setAttribute('aria-controls','ready-experiment-list');overlapButton.onclick=()=>select('최종 확대 보류','both');
  reasonPanel.append(homeNode('h3','보류 사유로 보기'),reasonFilters,overlapButton,homeNode('p','겹치는 실험은 양쪽 사유에 포함되므로 사유별 건수의 합은 전체 보류 건수와 다를 수 있습니다.','ready-overlap-note'));
  const list=homeNode('div',null,'ready-experiment-list');list.id='ready-experiment-list';
  const options=[['','전체'],['확대 검토 가능','확대 검토 가능'],['최종 확대 보류','확대 보류']];
  if(entries.some(e=>e.summary.rollout[0]==='최종 판단 대기'))options.push(['최종 판단 대기','판단 대기']);
  function select(status,reason=''){
    const stored=saveReadyView({status,reason,open:true});
    for(const button of filters.children)button.setAttribute('aria-pressed',String(button.dataset.status===status));
    reasonPanel.hidden=status!=='최종 확대 보류';
    for(const button of reasonFilters.children)button.setAttribute('aria-pressed',String(button.dataset.reason===reason));
    overlapButton.setAttribute('aria-pressed',String(reason==='both'));
    const shown=entries.filter(e=>(!status||e.summary.rollout[0]===status)&&(!reason||hasReason(e,reason)));
    count.textContent=reason==='both'?'두 사유 동시 해당 '+shown.length+'개 표시':(status==='최종 확대 보류'?'확대 보류 '+held.length:'준비 완료 '+entries.length)+'개 중 '+shown.length+'개 표시';
    if(!stored)count.textContent+=' 이 브라우저에 필터를 저장할 수 없어 새로고침 후에는 유지되지 않을 수 있습니다.';
    list.replaceChildren(...shown.map(({record,summary,reasons:items})=>{
      const card=homeNode('article',null,'ready-experiment-card');card.dataset.recordId=record.id;card.dataset.rollout=summary.rollout[0];
      card.dataset.reasons=items.map(r=>r.key).join(' ');
      card.append(homeNode('h3',experimentName(record).replace(/\s*[（(]가상[)）]\s*/g,' ').trim()));
      card.append(homeNode('p','승자 판정: '+summary.comparison.decision+' / '+summary.rollout[0],'ready-verdict'));
      const reasons=homeNode('ul',null,'ready-reasons');for(const item of items)reasons.append(homeNode('li',item.text));card.append(reasons);
      const detail=homeNode('details');detail.append(homeNode('summary','집계와 수치 근거'));
      detail.append(homeNode('p',summary.comparison.evidence),homeNode('p',summary.rollout[1]));
      detail.append(homeNode('p',(record.demo||record.synthetic||record.csvImport?.synthetic?'가상 집계':'사용자 입력 집계')+' / '+(record.provenance?.period||'기간 미입력')));
      const open=homeNode('button','실험 열기');open.type='button';open.onclick=()=>{el('dashboard-detail').close('experiment');dashboardOpen(record,'result');};
      card.append(detail,open);return card;
    }));
    if(!shown.length){
      list.append(homeNode('p',reason==='both'?'개선폭 부족과 수신 철회 기준 초과가 동시에 해당하는 실험이 없습니다.':'이 상태에 해당하는 준비 완료 실험이 없습니다.'));
      if(reason==='both'){
        list.append(homeNode('p','철회 기준을 통과하면 이 목록에서 빠집니다. 개선폭 기준을 아직 넘지 못했다면 개선폭 부족 목록에서 확인하세요.'));
        const benefitLink=homeNode('button','개선폭 부족 실험 보기');benefitLink.type='button';benefitLink.onclick=()=>select('최종 확대 보류','benefit');list.append(benefitLink);
      }
    }
  }
  for(const [status,label] of options){
    const button=homeNode('button',label+' '+entries.filter(e=>!status||e.summary.rollout[0]===status).length+'개');button.type='button';button.dataset.status=status;button.setAttribute('aria-controls',list.id);button.onclick=()=>select(status);filters.append(button);
  }
  const reasonOptions=[['','전체 보류'],['benefit','개선폭 부족'],['withdrawal','수신 철회 기준 초과']];
  if(held.some(e=>hasReason(e,'other')))reasonOptions.push(['other','표본 등 기타 사유']);
  for(const [key,label] of reasonOptions){
    const button=homeNode('button',label+' '+held.filter(e=>!key||hasReason(e,key)).length+'개');button.type='button';button.dataset.reason=key;button.setAttribute('aria-controls',list.id);button.onclick=()=>select('최종 확대 보류',key);reasonFilters.append(button);
  }
  select(readyView.status,readyView.reason);showDashboardDetail('준비 완료 실험',[intro,filters,reasonPanel,count,list],'ready');
}
function renderVerificationChart(){
  el('winner-heading').textContent='확인할 항목';
  const all=dashboardRecords(),attention=dashboardAttention().filter(c=>c.target!=='result');
  const ready=all.filter(r=>readiness(r).every(x=>x.ok)).length;
  el('readiness-score').textContent='준비 완료 '+ready+' / '+all.length;
  el('readiness-score').disabled=caseRunState==='loading';
  el('readiness-score').setAttribute('aria-label','준비 완료 실험 '+ready+'개 보기 (전체 '+all.length+'개)');
  el('verification-bars').replaceChildren(...attention.map(group=>{
    const button=homeNode('button',null,'verification-bar');button.type='button';button.disabled=portfolioScope!=='mine'&&caseRunState==='loading';
    const label={'집계 입력 필요':'A/B 집계','사전 기준 확인 필요':'사전 기준','관측 완료 확인 필요':'관측 확인','수신 철회 집계 필요':'철회 집계','자료 출처 입력 필요':'자료 출처'}[group.name];
    button.append(homeNode('span',label));const bar=homeNode('i');bar.style.setProperty('--share',(all.length?group.items.length/all.length*100:0)+'%');button.append(bar,homeNode('strong',group.items.length+'개'));
    button.setAttribute('aria-label',group.name+' '+group.items.length+'개');
    button.onclick=()=>showDashboardRecords(group.name,group.items,group.target);return button;
  }),homeNode('p','항목을 누르면 확인이 필요한 실험이 열립니다. 같은 실험이 여러 항목에 포함될 수 있습니다.','verification-caption'));
}
let caseLibrary=[];
let caseRunState='loading';
let caseSaveError='';
let portfolioScope='all';
try {const saved=localStorage.getItem(HISTORY_KEY+'.portfolio-scope');if(['all','mine','verified'].includes(saved))portfolioScope=saved;}catch{}
const scopeParam=new URL(location.href).searchParams.get('scope');if(['all','mine','verified'].includes(scopeParam))portfolioScope=scopeParam;
// Home always summarizes all records; scope filtering belongs to the history screen.
if(new URL(location.href).searchParams.get('view')!=='history')portfolioScope='all';
for(const id of ['history-scope']){
  el(id).value=portfolioScope;
  el(id).disabled=false;
  el(id).addEventListener('change',event=>{
    portfolioScope=event.target.value;
    for(const key of ['history-scope'])el(key).value=portfolioScope;
    const url=new URL(location.href);if(url.searchParams.has('scope')){url.searchParams.set('scope',portfolioScope);history.replaceState(null,'',url);}
    try{localStorage.setItem(HISTORY_KEY+'.portfolio-scope',portfolioScope);}catch{}
    renderDashboard();
  });
}
Promise.all(['cases.json','case-runs.json'].map(name=>fetch('./'+name).then(r=>{if(!r.ok)throw Error();return r.json();}))).then(([data,evidence])=>{
  if(!Array.isArray(data.cases)||data.cases.length!==50||!Array.isArray(evidence.runs)||evidence.runs.length!==50)throw Error();
  caseLibrary=data.cases.map(c=>{
    const run=evidence.runs.find(r=>r.id===c.id);
    if(!run||run.status!=='PASS'||!run.restored||run.winner!==c.expected.winner||run.rollout!==c.expected.rollout)throw Error();
    return {...c,preview:true,verification:{date:evidence.date,status:run.status,restored:run.restored}};
  });
  if(historyReadFailed)throw Error('저장된 기록을 읽지 못해 50개 실험을 추가하지 않았습니다.');
  const previous=records,stored=localStorage.getItem(HISTORY_KEY);
  if(JSON.stringify(JSON.parse(stored||'[]'))!==JSON.stringify(records))throw Error('다른 탭에서 기록이 바뀌었습니다. 새로고침하면 내 실험을 다시 불러옵니다.');
  const seeded=localStorage.getItem(PORTFOLIO_SEEDED_KEY);
  if(seeded!==null&&seeded!=='v1')throw Error('기본 실험 저장 상태를 읽지 못했습니다. 기존 기록은 그대로 유지됩니다.');
  const merged=seeded==='v1'?{records,added:0}:JourneyPortfolio.merge(records,caseLibrary,HISTORY_LIMIT);
  if(merged.added){
    records=merged.records;
    if(!persistHistory()){records=previous;throw Error('50개 실험을 저장하지 못했습니다. 기존 실험은 그대로입니다. 저장 공간을 확인해 주세요.');}
    if(!scopeParam){
      portfolioScope='all';
      for(const id of ['history-scope'])el(id).value=portfolioScope;
      try{localStorage.setItem(HISTORY_KEY+'.portfolio-scope',portfolioScope);}catch{}
    }
  }
  if(seeded!=='v1')localStorage.setItem(PORTFOLIO_SEEDED_KEY,'v1');
  caseRunState='ready';renderHistory();restoreReadyView();
}).catch(error=>{caseLibrary=[];caseRunState='error';caseSaveError=error.message||'실험을 불러오지 못했습니다.';renderDashboard();restoreReadyView();});
function dashboardRecords(){
  if(portfolioScope==='mine')return records.filter(r=>r.origin!=='library');
  if(portfolioScope==='verified')return records.filter(r=>r.synthetic||r.demo);
  return records;
}
function openHistoryFilter(key='',value=''){
  searchInput.value='';decisionSelect.value='';rolloutSelect.value='';
  if(key==='decision')decisionSelect.value=value;
  if(key==='rollout')rolloutSelect.value=value;
  updateDashboardFilter();location.href='?view=history&scope='+portfolioScope+(key?'&'+key+'='+encodeURIComponent(value):'');
}
el('watch-demo').onclick=()=>{el('demo-error').textContent='';for(const button of document.querySelectorAll('#demo-chapters button'))button.disabled=true;el('demo-player').showModal();el('demo-video').load();};
el('demo-video').addEventListener('loadedmetadata',()=>{for(const button of document.querySelectorAll('#demo-chapters button'))button.disabled=false;});
el('demo-close').onclick=()=>el('demo-player').close();
el('demo-player').addEventListener('close',()=>el('demo-video').pause());
el('demo-video').addEventListener('error',()=>el('demo-error').textContent='영상을 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 열어 주세요.');
for(const button of document.querySelectorAll('#demo-chapters button'))button.onclick=()=>{el('demo-video').currentTime=Number(button.dataset.time);el('demo-video').play().catch(()=>{el('demo-error').textContent='영상의 재생 버튼을 눌러 주세요.';});};
function dashboardOpen(record,target='result') {
  if(record.preview){
    if(record.origin==='library'){
      startNewExperiment();demo=false;currentPlan=structuredClone(record.plan);
      if(!createRecord({...record.inputs},{origin:'library',name:record.name}))return;
      activeRecord.synthetic=true;activeRecord.caseId=record.id;activeRecord.category=record.category;
      activeRecord.criteria={...record.criteria};activeRecord.provenance={...record.provenance};activeRecord.counts=structuredClone(record.counts);
      persistHistory();renderHistory();showCriteria(activeRecord);drawPlan(true);focusRecordSection(hasGroupCounts(record)?target:'counts');return;
    }
    startNewExperiment();el('example').click();
    activeRecord.name=record.name;activeRecord.criteria={...record.criteria};activeRecord.provenance={...record.provenance};
    showCriteria(activeRecord);
    if(hasGroupCounts(record))fillCounts(record.counts.values,'sample');
    drawPlan();focusRecordSection(hasGroupCounts(record)?target:'counts');
  }else{openRecord(record);focusRecordSection(target);}
}
function dashboardAttention(){
  const all=dashboardRecords();
  return [
    {name:'집계 입력 필요',target:'counts',items:all.filter(r=>!hasGroupCounts(r))},
    {name:'확대 보류 근거 확인',target:'result',items:all.filter(r=>evaluateRecord(r).rollout[0]==='최종 확대 보류')},
    {name:'사전 기준 확인 필요',target:'criteria',items:all.filter(r=>!readiness(r)[1].ok)},
    {name:'관측 완료 확인 필요',target:'ready',items:all.filter(r=>hasGroupCounts(r)&&!r.counts?.complete)},
    {name:'수신 철회 집계 필요',target:'withdrawal',items:all.filter(r=>!readiness(r)[3].ok)},
    {name:'자료 출처 입력 필요',target:'source',items:all.filter(r=>!readiness(r)[4].ok)}
  ];
}
function dashboardRecordRow(record,detail=false,target='result'){
  const summary=evaluateRecord(record), valid=hasGroupCounts(record);
  const row=homeNode('button',null,'experiment-overview-row');row.type='button';row.dataset.recordId=record.id;
  const title=experimentName(record).replace(/\s*[（(]가상[)）]\s*/g,' ').trim() || experimentName(record);
  const name=homeNode('strong',title);name.title=title;
  const rates=homeNode('span',valid?['A','B'].map(l=>l+' '+(100*Number(summary.values['hits'+l])/Number(summary.values['total'+l])).toFixed(2)+'%').join(' / '):'A — / B —');
  const verdict=homeNode('small',summary.comparison.decision+' / '+summary.rollout[0]);
  row.append(name,rates,verdict);
  if(detail){
    row.append(homeNode('p',(record.csvImport?(record.csvImport.synthetic?'가상 CSV 집계 / ':'사용자 CSV 집계 / '):record.demo||record.synthetic?'가상 예시 / ':'직접 입력 집계 / ')+(record.provenance?.period||'집계 기간 미입력')));
    if(record.origin==='library')row.append(homeNode('p','A안: '+record.inputs.a+' / B안: '+record.inputs.b));
    row.append(homeNode('p',['A','B'].map(l=>l+'안 달성 '+(summary.values['hits'+l]||'미입력')+'명 / 배정 '+(summary.values['total'+l]||'미입력')+'명').join(', ')));
    row.append(homeNode('p',summary.rollout[1]));
    row.append(homeNode('span',record.preview?'내 실험으로 열고 수정하기':'실험 열기'));
  }
  row.onclick=()=>{el('dashboard-detail').close();dashboardOpen(record,target);};return row;
}
function showDashboardRecords(title,items,target='result'){
  const nodes=[homeNode('p','현재 선택한 실험 범위'+' / '+items.length+'개. 실험별 기간과 목표가 다르므로 전환율을 합산하거나 순위를 매기지 않습니다.')];
  if(!items.length)nodes.push(homeNode('p','해당하는 실험이 없습니다.'));
  nodes.push(...items.map(r=>dashboardRecordRow(r,true,target)));
  showDashboardDetail(title,nodes);
}
function renderDecisionOverview() {
  const all=dashboardRecords(), summaries=all.map(evaluateRecord), n=all.length;
  const loading=portfolioScope!=='mine'&&caseRunState==='loading';
  const completeCount=all.filter(hasGroupCounts).length;
  el('home-context').textContent='저장한 실험을 한눈에';
  if(caseRunState!=='ready')el('home-context').textContent=caseRunState==='error'?caseSaveError:'내 실험을 불러오는 중입니다.';
  el('home-verdict').textContent='전체 실험 현황';
  const metrics=[['전체 실험',n],['집계 입력 완료',completeCount],['집계 입력 전',n-completeCount],
    ['관측 확인',all.filter(r=>r.counts?.complete===true).length],
    ['출처 입력 완료',all.filter(r=>readiness(r)[4].ok).length],['확대 검토 가능',summaries.filter(s=>s.rollout[0]==='확대 검토 가능').length]];
  const metricTable=homeNode('table',null,'overview-table');
  metricTable.append(homeNode('caption','선택한 실험 범위의 현황과 건수','sr-only'));
  const head=homeNode('thead'),headRow=homeNode('tr');
  for(const label of ['항목','건수','항목','건수']){const cell=homeNode('th',label);cell.scope='col';headRow.append(cell);}
  head.append(headRow);metricTable.append(head);
  const body=homeNode('tbody');
  for(let i=0;i<metrics.length;i+=2){
    const row=homeNode('tr');
    for(const [label,count] of metrics.slice(i,i+2)){
      const name=homeNode('th',label);name.scope='row';
      const value=homeNode('td');value.append(homeNode('strong',count+'개'));row.append(name,value);
    }
    body.append(row);
  }
  metricTable.append(body);el('home-metrics').replaceChildren(metricTable);
  el('home-journeys').replaceChildren();
  el('home-scope').textContent=caseRunState==='error'?caseSaveError:caseRunState==='loading'?'내 실험을 불러오는 중입니다.':'내 실험 '+n+'개 / 집계와 출처를 수정하고 백업할 수 있습니다.';
  const next=homeNode('a','전체 실험 기록 보기');next.id='home-next';next.className='home-action';next.href='?view=history&scope='+portfolioScope;next.onclick=e=>{e.preventDefault();openHistoryFilter();};el('home-next').replaceWith(next);
  el('evidence-heading').textContent='실험별 A/B 전환율';el('home-example').hidden=false;
  el('dash-bars').replaceChildren(...all.slice(0,4).map(r=>dashboardRecordRow(r)));
  if(!n)el('dash-bars').append(homeNode('p','아직 저장한 실험이 없습니다. 새 실험을 설계해 보세요.','overview-empty'));
  el('home-chart-note').textContent=n?'달성 인원 ÷ 배정 인원 / 최근에 연 실험부터 표시':'집계를 입력하면 A/B 전환율과 두 판정이 표시됩니다.';
  el('home-reasons').replaceChildren();el('home-reasons').hidden=true;
  el('home-evidence-more').textContent='전체 '+n+'개와 판정 근거 보기';
  el('decision-heading').textContent='전체 실험의 확대 상태';
  el('portfolio-metrics').replaceChildren();el('home-total').textContent='저장한 실험 '+records.length+'개';
  el('home-statuses').replaceChildren(...rolloutStatuses.map(([status,label],i)=>{
    const items=all.filter((r,j)=>summaries[j].rollout[0]===status), total=items.length;
    const link=homeNode('a');link.href='?view=history&rollout='+encodeURIComponent(status);
    link.style.setProperty('--status-color',['#829bb1','#b9761c','#004587'][i]);
    link.append(homeNode('span',label),homeNode('strong',total+'개'));
    const track=homeNode('i',null,'status-track');track.style.setProperty('--share',n?total/n*100+'%':'0%');link.append(track);
    link.onclick=e=>{e.preventDefault();openHistoryFilter('rollout',status);};return link;
  }));
  const distribution=rolloutStatuses.map(([status])=>summaries.filter(s=>s.rollout[0]===status).length);
  const stops=[],colors=['#829bb1','#b9761c','#004587'];let angle=0;
  distribution.forEach((count,i)=>{const end=angle+(n?count/n*360:0);stops.push(colors[i]+' '+angle+'deg '+end+'deg');angle=end;});
  el('portfolio-donut').style.background=n?'conic-gradient('+stops.join(',')+')':'#e1e8ef';
  el('portfolio-donut').setAttribute('aria-label','선택한 실험 '+n+'개. '+rolloutStatuses.map(([,label],i)=>label+' '+distribution[i]+'개').join(', '));
  el('donut-total').replaceChildren(homeNode('small','전체 실험'),homeNode('strong',n+'개'));
  el('winner-counts').replaceChildren(...['A안 승자','B안 승자','판단 보류','결과 대기'].map(status=>{
    const items=all.filter((r,j)=>summaries[j].comparison.decision===status);
    const link=homeNode('a',status+' '+items.length+'개');link.href='?view=history&decision='+encodeURIComponent(status);
    link.onclick=e=>{e.preventDefault();openHistoryFilter('decision',status);};return link;
  }));
  el('portfolio-note').textContent='승자와 확대는 별도 판단입니다. 건수를 누르면 해당 실험을 봅니다.';
  const attention=dashboardAttention();
  renderVerificationChart();
  el('readiness-track').replaceChildren();el('readiness-track').hidden=true;
  el('next-tasks').replaceChildren(...attention.filter(c=>c.target!=='result').sort((a,b)=>b.items.length-a.items.length).map(category=>{
    const li=homeNode('li'),button=homeNode('button',null,'attention-bar');
    button.append(homeNode('span',category.name),homeNode('strong',category.items.length+'개'));
    const track=homeNode('i');track.style.setProperty('--share',n?category.items.length/n*100+'%':'0%');button.append(track);
    button.type='button';button.onclick=()=>showDashboardRecords(category.name,category.items,category.target);
    li.append(button);return li;
  }));
  el('home-presets').replaceChildren();el('home-presets').hidden=true;
  el('home-evidence-more').disabled=loading;
  if(loading){
    for(const node of document.querySelectorAll('#home-metrics strong,#home-statuses strong,#donut-total strong'))node.textContent='—';
    el('dash-bars').replaceChildren(homeNode('p','내 실험을 불러오는 중입니다.','overview-empty'));
    el('readiness-score').textContent='불러오는 중';
    el('home-evidence-more').textContent='실험 기록 불러오는 중';
    for(const link of document.querySelectorAll('#home-next,#home-statuses a,#winner-counts a')){link.setAttribute('aria-disabled','true');link.onclick=e=>e.preventDefault();}
  }
}

function renderDashboard() {
  const visibleRecords=dashboardRecords();
  el('my-experiments').querySelector('small').textContent={all:'내 실험 전체',mine:'직접 추가한 실험',verified:'가상 집계 실험'}[portfolioScope];
  el('dash-empty').textContent=caseRunState==='error'?caseSaveError:caseRunState==='loading'?'내 실험을 불러오는 중입니다.':'아직 저장한 실험이 없습니다. 새 실험을 설계해 보세요.';
  el('dash-empty').hidden = visibleRecords.length > 0;
  el('dash-list').replaceChildren(...visibleRecords.map(record => {
    const row = document.createElement('li');
    row.dataset.recordId=record.id;
    const selection=document.createElement('label');selection.className='record-selection';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='record-select';
    checkbox.checked=selectedRecordIds.has(record.id);checkbox.setAttribute('aria-label',experimentName(record)+' 선택');
    checkbox.addEventListener('change',()=>{if(checkbox.checked)selectedRecordIds.add(record.id);else selectedRecordIds.delete(record.id);updateSelection();});
    selection.append(checkbox,document.createTextNode('선택'));
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('strong');
    title.textContent = experimentName(record);
    const summary = summarizeRecord(record);
    const rates = document.createElement('span');
    rates.textContent = '전환율　' + summary.rates;
    row.dataset.decision = summary.decision;
    row.dataset.rollout = summary.rollout[0];
    const {values, comparison} = evaluateRecord(record);
    const checks = campaignChecks(values, record.criteria, record.counts?.complete === true, comparison);
    const checkList = homeNode('span', null, 'record-checks');
    for (const {key, label, status, evidence, state} of campaignCheckEntries(checks)) {
      const item = homeNode('span', null, 'record-check');
      item.dataset.check = key;
      const heading = homeNode('span', label, 'record-check-label');
      const badge = homeNode('b', status, 'record-check-status');
      badge.dataset.state = state;
      item.append(heading, badge, homeNode('small', evidence, 'record-check-evidence'));
      checkList.append(item);
    }
    const rollout = document.createElement('span');
    rollout.className = 'record-rollout';
    rollout.textContent = 'B안 최종 확대 판단: ' + summary.rollout[0];
    const explanation = document.createElement('small');
    explanation.className = 'record-rollout-reason';
    explanation.textContent = campaignConclusion(checks, summary.rollout);
    button.append(title, rates, checkList, rollout, explanation);
    if(record.csvImport)button.append(homeNode('small',csvTrace(record),'csv-record-note'));
    button.addEventListener('click', () => dashboardOpen(record));
    const source = record.provenance || {};
    const metadata = document.createElement('dl');
    metadata.className = 'record-metadata';
    for (const [label, value] of [['집계 기간', source.period], ['추출 담당자', source.owner]]) {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value?.trim() || '미입력';
      metadata.append(term, description);
    }
    const details = document.createElement('details');
    const toggle = document.createElement('summary');
    toggle.textContent = '원본 자료 위치';
    const locationText = document.createElement('p');
    locationText.textContent = source.location?.trim() || '미입력';
    details.append(toggle, locationText);
    const editor = document.createElement('details');
    const editToggle = document.createElement('summary');
    editToggle.textContent = '출처 수정';
    const form = document.createElement('form');
    const fields = el('provenance').cloneNode(true);
    fields.removeAttribute('id');
    fields.className = 'source-fields';
    const inputs = Array.from(fields.querySelectorAll('input'));
    const save = document.createElement('input');
    save.type = 'submit';
    save.value = '출처 저장';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    const resetSourceFields = () => {
      for (const input of inputs) input.value = record.provenance?.[input.name] || '';
    };
    resetSourceFields();
    editor.addEventListener('toggle', () => {
      if (editor.open) message.textContent = '';
      else resetSourceFields();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const previous = record.provenance;
      const updated = Object.fromEntries(inputs.map(input => [input.name, input.value.trim()]));
      record.provenance = updated;
      if (!persistHistory()) {
        record.provenance = previous;
        message.textContent = '저장하지 못했습니다. 다시 시도해 주세요.';
        return;
      }
      const [period, owner] = metadata.querySelectorAll('dd');
      period.textContent = updated.period || '미입력';
      owner.textContent = updated.owner || '미입력';
      locationText.textContent = updated.location || '미입력';
      editor.open = false;
      editToggle.focus();
      message.textContent = '출처를 저장했습니다.';
      filterExperiments();
      renderDecisionOverview();
    });
    const rename = el('record-name-editor').content.firstElementChild.cloneNode(true);
    const nameInput = rename.querySelector('[name=experimentName]');
    nameInput.value = experimentName(record);
    rename.addEventListener('toggle', () => {
      if (rename.open) {
        nameInput.setCustomValidity('');
        nameInput.focus();
        nameInput.select();
      }
    });
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
    rename.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        nameInput.setCustomValidity('실험명을 입력해 주세요.');
        nameInput.reportValidity();
        return;
      }
      const previous = record.name;
      record.name = name;
      if (!persistHistory()) {
        record.name = previous;
        message.textContent = '이름을 저장하지 못했습니다. 다시 시도해 주세요.';
        return;
      }
      title.textContent = name;
      renderSidebarHistory();
      rename.open = false;
      rename.querySelector('summary').focus();
      message.textContent = '실험명을 저장했습니다.';
      filterExperiments();
    });
    form.append(fields, save);
    editor.append(editToggle, form);
    const downloads = document.createElement('div');
    downloads.className = 'record-downloads';
    const download = document.createElement('button');
    download.type = 'button';
    download.textContent = '실험 계획서 받기';
    download.addEventListener('click', () => previewExperimentPlan(record));
    downloads.append(download);
    const manage = document.createElement('details');
    const manageTitle = document.createElement('summary');
    manageTitle.textContent = '실험 관리';
    if(record.preview){manageTitle.textContent='실행 검증 근거와 PRD';manage.append(manageTitle,homeNode('p',record.verification.date+' 판정 및 저장 복원 통과 / 가상 집계로 실행한 테스트입니다. 수정하려면 내 실험으로 열어 주세요.'),metadata,details,downloads);}else{manage.append(manageTitle,rename,metadata,details,editor,downloads);}
    row.append(selection, button, manage, message);
    return row;
  }));
  renderDecisionOverview();
  filterExperiments();
}

function renderHistory() {
  renderDashboard();
  renderSidebarHistory();
}

function renderSidebarHistory() {
  el('history-empty').hidden = records.length > 0;
  const rows = records.map(record => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    const detail = document.createElement('small');
    button.type = 'button';
    button.disabled = busy;
    button.textContent = experimentName(record).trim().split(/\r?\n/, 1)[0].slice(0, 54);
    detail.textContent = record.origin === 'library' ? '가상 사례에서 시작' : record.origin === 'manual' ? '직접 작성한 설계' : record.demo ? '가상 고객 비교' : 'Gemini 설계';
    button.append(detail);
    if (record.id === activeRecord?.id) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => openRecord(record));
    row.append(button);
    return row;
  });
  el('history-list').replaceChildren(...rows);
  el('new-experiment').disabled = busy;
}

function createRecord(inputs, options = {}) {
  const previous = demo && activeRecord?.demo ? activeRecord : null;
  const id = previous?.id ?? crypto.randomUUID();
  const remaining=records.filter(record=>record.id!==id);
  if(remaining.length>=HISTORY_LIMIT){historyStatus.textContent=status.textContent='저장 한도 '+HISTORY_LIMIT+'개에 도달했습니다. 기존 기록을 삭제하지 않았습니다. 백업 후 저장할 실험을 정리해 주세요.';return false;}
  const before=records,next = {
    id, inputs, demo, name: options.name || previous?.name, origin: options.origin || (demo ? 'sample' : 'gemini'), plan: currentPlan, customer: customer.value, step, criteria: previous?.criteria, provenance: previous?.provenance, counts: previous?.counts
  };
  records = [next, ...remaining];
  if(!persistHistory()){records=before;status.textContent=historyStatus.textContent;return false;}
  activeRecord=next;
  sidebar.open = true;
  renderHistory();
  return true;
}

function openRecord(record) {
  if (records[0] !== record) {
    records = [record, ...records.filter(item => item.id !== record.id)];
    persistHistory();
  }
  setEbookCase(false);
  showStudio(record.id);
  activeRecord = record;
  el('situation').value = asPrompt(record.inputs);
  consent.checked = false;
  status.textContent = '';
  demo = record.demo;
  customer.value = ['booked','none','optout'].includes(record.customer) ? record.customer : 'booked';
  step = Number.isInteger(record.step) && record.step >= 0 && record.step <= 3 ? record.step : 0;
  currentPlan = demo ? samplePlan() : record.plan;
  if (matchMedia('(max-width: 790px)').matches) sidebar.open = false;
  renderHistory();
  drawPlan(true);
  syncForm();
}

function asPrompt(inputs) {
  return [inputs.situation, inputs.a && 'A안: ' + inputs.a, inputs.b && 'B안: ' + inputs.b].filter(Boolean).join('\n');
}

function syncForm() {
  el('generate').disabled = !configured || busy || !consent.checked || !el('situation').value.trim();
  el('manual-start').disabled = busy;
}
function item(text) {
  const element = document.createElement('li');
  element.textContent = text;
  return element;
}
const criteriaForm = el('criteria-form');
const criteriaInputs = Array.from(criteriaForm.querySelectorAll('input'));
let criteriaRecord;
function showCriteria(record) {
  criteriaForm.hidden = !record;
  if (criteriaRecord === record) return;
  criteriaRecord = record;
  for (const input of criteriaInputs) input.value = record?.criteria?.[input.name] ?? '';
  el('criteria-status').textContent = '';
}
criteriaForm.addEventListener('input', () => {
  el('criteria-status').textContent = '변경한 기준을 저장해 주세요.';
});
criteriaForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!activeRecord || !criteriaForm.reportValidity()) return;
  const previous = activeRecord.criteria;
  activeRecord.criteria = Object.fromEntries(criteriaInputs.filter(input => input.value !== '')
    .map(input => [input.name, input.valueAsNumber]));
  if (!persistHistory()) {
    activeRecord.criteria = previous;
    el('criteria-status').textContent = '저장하지 못했습니다. 다시 시도해 주세요.';
    return;
  }
  renderVerdict();
  el('criteria-status').textContent = '이 실험의 기준을 저장했습니다.';
});

function criteriaSummary(criteria = {}) {
  const value = (key, unit) => criteria[key] == null ? '미설정' : String(criteria[key]) + unit;
  return '목표 표본 수(각 안): ' + value('sampleSize', '명') +
    ' / 최소 개선폭: ' + value('minLift', '%p') +
    ' / 수신 철회율 증가 허용 상한: ' + value('maxOptOut', '%p');
}
function drawPlan(focus = false) {
  el('csv-import-status').textContent='';
  el('csv-open').textContent=activeRecord?.csvImport?'CSV 새 파일로 갱신':'CSV 집계 가져오기';
  el('csv-history-open').hidden=!activeRecord?.csvImport&&!activeRecord?.csvHistory?.length;
  showCriteria(activeRecord);
  if (activeRecord) history.replaceState(null, '', '#studio/' + encodeURIComponent(activeRecord.id));
  let source = activeRecord?.provenance;
  el('provenance-status').textContent = '';
  if (ebookCaseActive) {
    try { source = JSON.parse(localStorage.getItem(caseSourceKey)); }
    catch { el('provenance-status').textContent = '저장된 출처를 읽지 못했습니다.'; }
  }
  for (const field of provenanceFields) field.value = source?.[field.name] ?? '';
  for (const field of ['hypothesis', 'assignment', 'metric', 'stopping']) {
    el(field).textContent = currentPlan[field];
  }
  el('load-counts').hidden = !demo;
  el('source').textContent = activeRecord?.origin === 'library' ? '가상 사례에서 시작' : activeRecord?.origin === 'manual' ? '직접 작성한 설계' : ebookCaseActive ? '전자책 7장 시승 예시' : demo ? '가상 정기점검 예시' : 'Gemini 설계';
  el('workspace-plan').hidden = !activeRecord;
  el('demo-controls').hidden = false;
  customer.hidden = !demo;
  document.querySelector('label[for=customer]').hidden = !demo;
  el('step-status').textContent = '현재 단계 ' + (step + 1) + ' / 4 · ' + stageNames[step];
  el('previous').disabled = step === 0;
  el('next').disabled = step === stageNames.length - 1;
  for (const lane of ['a','b']) {
    el('path-' + lane).replaceChildren(...currentPlan[lane].map((text, index) => {
      const node = document.createElement('li');
      const title = document.createElement('strong');
      const detail = document.createElement('p');
      title.textContent = stageNames[index];
      detail.textContent = text;
      node.append(title, detail);
      if (index === step) node.setAttribute('aria-current', 'step');
      return node;
    }));
  }
  el('data-list').replaceChildren(...currentPlan.data.map(item));
  el('copy-status').textContent = '';
  el('workspace').hidden = false;
  if (activeRecord && (activeRecord.step !== step || activeRecord.customer !== customer.value)) {
    activeRecord.step = step;
    activeRecord.customer = customer.value;
    persistHistory();
  }
  if (focus) {
    restoreCounts();
    el('workspace-title').focus();
  }
}

function restoreCounts() {
  const saved = activeRecord?.counts;
  for (const name of allCountNames) countsForm.elements[name].value = saved?.values?.[name] ?? '';
  complete.checked = saved?.complete === true;
  countSource = ['sample', 'sampleEdited','library','csv','csvEdited'].includes(saved?.source) ? saved.source : 'manual';
  renderVerdict();
}

// Same unpaired Newcombe-Wilson interval used in the original A/B engine.
function wilsonBounds(rate, total) {
  const z = 1.959963984540054;
  const zz = z * z;
  const denominator = 1 + zz / total;
  const center = (rate + zz / (2 * total)) / denominator;
  const margin = z * Math.sqrt(rate * (1 - rate) / total + zz / (4 * total * total)) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

function compareRates(totalA, hitsA, totalB, hitsB) {
  const rateA = hitsA / totalA;
  const rateB = hitsB / totalB;
  const diff = rateB - rateA;
  const [lowA, highA] = wilsonBounds(rateA, totalA);
  const [lowB, highB] = wilsonBounds(rateB, totalB);
  const lower = Math.max(-1, diff - Math.hypot(rateB - lowB, highA - rateA));
  const upper = Math.min(1, diff + Math.hypot(highB - rateB, rateA - lowA));
  return {rateA, rateB, diff, lower, upper};
}

function firstCompletionAbove(minimum) {
  const {totalA, hitsA, totalB} = ebookCase.counts;
  for (let hitsB = 0; hitsB <= totalB; hitsB++) {
    if (compareRates(totalA, hitsA, totalB, hitsB).lower > minimum) return hitsB;
  }
  return null;
}

const signedPoints = value => (value >= 0 ? '+' : '') + (100 * value).toFixed(3) + '%p';

function renderEbookExpansion(lower) {
  const status = el('ebook-expansion-status');
  const reason = el('ebook-expansion-reason');
  if (lower === null) {
    status.textContent = '개선폭 판단 대기';
    status.dataset.passed = 'false';
    reason.textContent = '유효한 시승 완료 인원을 입력하면 최소 개선폭 기준을 확인할 수 있습니다.';
    return null;
  }
  const minimum = ebookCase.minimumImprovement;
  const passed = lower > minimum;
  status.textContent = passed ? '개선폭 기준 통과' : '개선폭 기준 미달';
  status.dataset.passed = String(passed);
  reason.textContent = '완료율 차이의 95% 신뢰구간 하한 ' + signedPoints(lower) +
    '가 최소 개선폭 ' + signedPoints(minimum) +
    (passed ? '를 넘었습니다.' : '를 넘지 못했습니다.');
  return passed;
}

function renderEbookRollout(improvementPassed) {
  const rates = el('ebook-guardrail-rates');
  const protection = el('ebook-guardrail-reason');
  const status = el('ebook-rollout-status');
  const reason = el('ebook-rollout-reason');
  const holdExample = ebookCase.presets.hold;
  el('ebook-boundary-note').hidden = ebookHits.valueAsNumber !== holdExample.completions ||
    ebookOptOuts.valueAsNumber !== holdExample.withdrawals;
  let guardrailPassed = null;
  let guardrailUpper = null;
  rates.textContent = '';
  if (ebookOptOuts.validity.valid) {
    const {totalA, totalB} = ebookCase.counts;
    const {rateA, rateB, diff, upper} = compareRates(totalA, ebookCase.optOutsA, totalB, ebookOptOuts.valueAsNumber);
    const limit = ebookCase.maxOptOutIncrease;
    guardrailUpper = upper;
    guardrailPassed = upper <= limit;
    rates.textContent = '철회율 A안 ' + (100 * rateA).toFixed(3) + '%, B안 ' +
      (100 * rateB).toFixed(3) + '% (B−A ' + signedPoints(diff) + ')';
    protection.textContent = '철회율 차이의 95% 신뢰구간 상한 ' + signedPoints(upper) +
      (guardrailPassed ? '는 허용 증가폭 ' + signedPoints(limit) + ' 이내입니다.' :
        '는 허용 증가폭 ' + signedPoints(limit) + '를 넘습니다.');
  } else {
    protection.textContent = 'B안 수신 철회 인원을 0명부터 배정 인원까지 정수로 입력해 주세요.';
  }
  el('ebook-guardrail-status').textContent = guardrailPassed === null ? '철회 판단 대기' : guardrailPassed ? '철회 기준 통과' : '철회 기준 미충족';
  const passed = improvementPassed === true && guardrailPassed === true;
  status.dataset.passed = String(passed);
  if (improvementPassed === null || guardrailPassed === null) {
    status.textContent = '최종 판단 대기';
    reason.textContent = '시승 완료와 수신 철회 집계가 필요합니다.';
  } else {
    status.textContent = passed ? '확대 검토 가능' : '최종 확대 보류';
    reason.textContent = passed ? '입력한 교육용 개선폭과 수신 철회 기준을 모두 충족했습니다. 실제 확대는 비용, 운영 여력과 담당자 승인을 확인한 뒤 결정하세요.' :
      guardrailPassed ? '수신 철회 기준은 통과했지만, 완료율 차이의 구간 하한이 최소 개선폭 +0.5%p를 넘지 못해 확대를 보류합니다.' :
        improvementPassed ? 'B안 승자와 개선폭 통과는 유지됩니다. 철회율 차이의 구간 상한이 허용 증가폭 +0.2%p를 넘어 최종 확대만 보류합니다.' :
          '완료율의 개선폭이 충분하다는 근거와 수신 철회 증가가 허용 범위 안이라는 근거가 모두 부족해 확대를 보류합니다.';
  }
  el('brief-hits').textContent = ebookHits.validity.valid ? 'B안 ' + ebookHits.value + '명' : '입력 확인';
  el('brief-outs').textContent = ebookOptOuts.validity.valid ? 'B안 ' + ebookOptOuts.value + '명' : '입력 확인';
  el('brief-winner').textContent = el('verdict').textContent;
  el('brief-lift').textContent = improvementPassed === null ? '판단 대기' : improvementPassed ? '통과' : '미달';
  el('brief-lift').dataset.state = improvementPassed === null ? 'pending' : improvementPassed ? 'pass' : 'hold';
  el('brief-guardrail').textContent = guardrailPassed === null ? '판단 대기' : guardrailPassed ? '통과' : '미충족';
  el('brief-guardrail').dataset.state = guardrailPassed === null ? 'pending' : guardrailPassed ? 'pass' : 'hold';
  const winner = el('verdict').textContent;
  el('brief-winner').dataset.state = improvementPassed === null ? 'pending' : winner.endsWith('승자') ? 'pass' : 'hold';
  if (improvementPassed === null) {
    el('brief-winner-evidence').textContent = '유효한 B안 완료 인원을 입력해 주세요.';
    el('brief-lift-evidence').textContent = '완료율 차이의 구간 하한을 +0.500%p와 비교합니다.';
  } else {
    const {lower, upper} = compareRates(ebookCase.counts.totalA, ebookCase.counts.hitsA, ebookCase.counts.totalB, ebookHits.valueAsNumber);
    el('brief-winner-evidence').textContent = winner === 'B안 승자'
      ? '완료율 차이 하한 ' + signedPoints(lower) + ' > 0%p'
      : winner === 'A안 승자' ? '완료율 차이 상한 ' + signedPoints(upper) + ' < 0%p'
      : '완료율 차이 구간 ' + signedPoints(lower) + ' ~ ' + signedPoints(upper) + '에 0 포함';
    el('brief-lift-evidence').textContent = '완료율 차이 하한 ' + signedPoints(lower) + (improvementPassed ? ' > ' : ' ≤ ') + '+0.500%p';
  }
  el('brief-guardrail-evidence').textContent = guardrailPassed === null ? '유효한 B안 수신 철회 인원을 입력해 주세요.'
    : '철회율 차이 상한 ' + signedPoints(guardrailUpper) + (guardrailPassed ? ' ≤ ' : ' > ') + '+0.200%p';
  el('brief-final').textContent = status.textContent;
  el('brief-final').dataset.passed = status.dataset.passed;
  el('brief-reason').textContent = reason.textContent;

}

function evaluateCounts(values, countSource, demo, ready, ebookCaseActive = false, badInput = false, invalidScenario = false) {
  const [totalA, hitsA, totalB, hitsB] = countNames.map(name => Number(values[name]));
  const invalid = badInput || countNames.some(name => values[name] !== '' &&
    (!Number.isSafeInteger(Number(values[name])) || Number(values[name]) < (name.startsWith('total') ? 1 : 0)));
  const hasInput = countNames.some(name => values[name] !== '');
  let decision = '결과 대기';
  let reason = '두 안의 집계가 들어오면 판정을 표시합니다.';
  let evidence = '';
  let expansionLower = null;
  const legacySample = !demo && !ebookCaseActive && ['sample', 'sampleEdited'].includes(countSource);
  if (legacySample) {
    reason = '이전 버전에서 저장한 가상 집계입니다. 집계 비우기를 눌러 직접 입력하세요.';
  } else if (invalidScenario) {
    decision = '입력 확인';
    reason = 'B안 배정 인원 범위 안에서 0 이상의 정수를 입력해 주세요.';
  } else if (invalid || (values.totalA !== '' && values.hitsA !== '' && hitsA > totalA) ||
      (values.totalB !== '' && values.hitsB !== '' && hitsB > totalB)) {
    decision = '입력 확인';
    reason = '배정 인원은 1 이상의 정수, 목표 달성 인원은 0 이상이며 배정 인원 이하여야 합니다.';
  } else if (countNames.every(name => values[name] !== '')) {
    const {rateA, rateB, diff, lower, upper} = compareRates(totalA, hitsA, totalB, hitsB);
    expansionLower = lower;
    const points = value => (100 * value).toFixed(3) + '%p';
    const rate = value => (100 * value).toFixed(2) + '%';
    evidence = 'A안 ' + rate(rateA) + ' · B안 ' + rate(rateB) +
      ' · 차이(B−A) ' + points(diff) + ' · 95% 신뢰구간 ' + points(lower) + ' ~ ' + points(upper);
    ({decision, reason} = decideComparison({lower, upper, diff}, ready || ebookCaseActive, ebookCaseActive ? '시승 완료율' : demo ? '예약률' : '전환율'));
  } else if (hasInput) {
    reason = 'A안과 B안의 배정 인원과 목표 달성 인원을 모두 입력해 주세요.';
  }
  const origin = ['csv','csvEdited'].includes(countSource) ? 'CSV로 가져온 집계'+(countSource==='csvEdited'?' (화면에서 수정)':'') : countSource==='library' ? '가상 캠페인 사례 집계' : ebookCaseActive ? '가상 시승 집계' :
    ['sample','sampleEdited'].includes(countSource) ? '가상 정기점검 집계' : '직접 입력';
  const audit = origin + ' / 배정 인원, 목표 달성 인원 순서: ' +
    ['A','B'].map(lane => lane + '안 ' + (values['total'+lane] || '미입력') + '명, ' +
      (values['hits'+lane] || '미입력') + '명').join(' / ');
  return {audit, decision, reason, evidence, expansionLower, legacySample};
}

function campaignChecks(values, criteria, ready, comparison) {
  const pending = (status, evidence) => ({status, evidence, state:'pending'});
  const check = (passed, evidence) => ({status:passed?'통과':'미충족',evidence,state:passed?'pass':'hold'});
  const checks = {
    winner:pending(comparison.decision, comparison.reason),
    lift:pending('판단 대기','유효한 배정 인원과 목표 달성 인원을 입력해 주세요.'),
    guardrail:pending('판단 대기','유효한 배정 인원과 목표 달성 인원을 입력해 주세요.')
  };
  if (comparison.expansionLower === null) return checks;
  const {totalA,totalB,hitsA,hitsB} = values;
  const interval = compareRates(Number(totalA),Number(hitsA),Number(totalB),Number(hitsB));
  if (ready) {
    const bWins = comparison.decision === 'B안 승자', aWins = comparison.decision === 'A안 승자';
    checks.winner = {status:comparison.decision,state:bWins||aWins?'pass':'hold',evidence:bWins
      ? '목표 달성률 차이 하한 '+signedPoints(interval.lower)+' > 0%p'
      : aWins ? '목표 달성률 차이 상한 '+signedPoints(interval.upper)+' < 0%p'
      : '목표 달성률 차이 구간 '+signedPoints(interval.lower)+' ~ '+signedPoints(interval.upper)+'에 0 포함'};
  }
  if (Number.isFinite(criteria?.minLift)) {
    const passed = interval.lower > criteria.minLift/100;
    checks.lift = check(passed,'목표 달성률 차이 하한 '+signedPoints(interval.lower)+(passed?' > ':' ≤ ')+signedPoints(criteria.minLift/100));
    if (!passed) checks.lift.status = '미달';
  } else checks.lift = pending('기준 미설정','실험 전 기준에서 최소 개선폭을 저장해 주세요.');
  const validWithdrawal = ['A','B'].every(lane => {
    const raw = values['withdraw'+lane], count = Number(raw);
    return raw != null && String(raw).trim() !== '' && Number.isSafeInteger(count) && count >= 0 && count <= Number(values['total'+lane]);
  });
  if (!validWithdrawal) checks.guardrail = pending('입력 확인','수신 철회 인원을 0명부터 각 안의 배정 인원까지 정수로 입력해 주세요.');
  else if (!Number.isFinite(criteria?.maxOptOut)) checks.guardrail = pending('기준 미설정','실험 전 기준에서 수신 철회율 증가 허용 상한을 저장해 주세요.');
  else {
    const upper = compareRates(Number(totalA),Number(values.withdrawA),Number(totalB),Number(values.withdrawB)).upper;
    const passed = upper <= criteria.maxOptOut/100;
    checks.guardrail = check(passed,'철회율 차이 상한 '+signedPoints(upper)+(passed?' ≤ ':' > ')+signedPoints(criteria.maxOptOut/100));
  }
  return checks;
}

function campaignConclusion(checks, rollout) {
  if (rollout[0] === '최종 판단 대기' || !rollout[1].includes('\n')) return rollout[1];
  if (rollout[0] === '확대 검토 가능') return 'B안 승자이며 개선폭과 수신 철회 기준을 모두 통과했습니다. 실제 확대는 비용, 운영 여력과 담당자 승인을 확인한 뒤 결정하세요.';
  const liftFailed = checks.lift.state === 'hold', withdrawalFailed = checks.guardrail.state === 'hold';
  if (liftFailed && withdrawalFailed) return '개선폭이 충분하다는 근거와 수신 철회 증가가 허용 범위 안이라는 근거가 모두 부족해 확대를 보류합니다.';
  if (withdrawalFailed) return 'B안 승자와 개선폭 통과는 유지됩니다. 철회율 차이의 구간 상한이 허용 기준을 넘어 최종 확대만 보류합니다.';
  if (liftFailed) return '수신 철회 기준은 통과했지만, 목표 달성률 차이의 구간 하한이 최소 개선폭을 넘지 못해 확대를 보류합니다.';
  return 'B안의 우위가 확인되지 않아 B안으로의 확대를 보류합니다.';
}

function campaignCheckEntries(checks) {
  return [['winner','1. 목표 달성률 승자'],['lift','2. 최소 개선폭'],['guardrail','3. 수신 철회 기준']]
    .map(([key,label]) => ({key,label,...checks[key]}));
}

function assessRollout(values, criteria, ready, comparison) {
  const pending = reason => ['최종 판단 대기', reason];
  if (comparison.expansionLower === null) return pending('두 안의 유효한 배정 인원과 달성 인원이 필요합니다.');
  if ([criteria?.sampleSize, criteria?.minLift, criteria?.maxOptOut].some(v => !Number.isFinite(v))) {
    return pending('실험 전 기준에서 목표 표본 수, 최소 개선폭, 수신 철회율 증가 허용 상한을 모두 저장해 주세요.');
  }
  const a = Number(values.totalA), b = Number(values.totalB);
  const sample = '배정 A안 ' + a + '명, B안 ' + b + '명 / 목표 각 ' + criteria.sampleSize + '명';
  if (Math.min(a,b) < criteria.sampleSize) return ['최종 확대 보류', sample + '으로 목표 표본 수에 도달하지 못했습니다.'];
  if (!ready) return pending(sample + '. 무작위 배정 및 관측 완료 여부를 확인해 주세요.');
  const withdrawals = ['withdrawA','withdrawB'].map(k => values[k]);
  if (withdrawals.some(v => v == null || String(v).trim() === '')) return pending('각 안의 수신 철회 인원을 입력해 주세요. 철회가 없으면 0을 입력하세요.');
  const [wa, wb] = withdrawals.map(Number);
  if (![wa,wb].every(n => Number.isSafeInteger(n) && n >= 0) || wa > a || wb > b) {
    return pending('철회 인원은 0명부터 각 안의 배정 인원까지 정수로 입력해 주세요.');
  }
  const upper = compareRates(a, wa, b, wb).upper;
  const benefit = comparison.expansionLower > criteria.minLift / 100;
  const safe = upper <= criteria.maxOptOut / 100;
  const status = benefit && safe && comparison.decision === 'B안 승자' ? '확대 검토 가능' : '최종 확대 보류';
  return [status, [sample + ' 충족.',
    '전환율 차이의 95% 신뢰구간 하한 ' + signedPoints(comparison.expansionLower) + ' / 최소 개선폭 ' + criteria.minLift + '%p: ' + (benefit ? '통과.' : '미달.'),
    '수신 철회 A안 ' + wa + '명, B안 ' + wb + '명. 철회율 차이의 95% 신뢰구간 상한 ' + signedPoints(upper) + ' / 허용 상한 ' + criteria.maxOptOut + '%p: ' + (safe ? '허용 범위 이내.' : '허용 범위 초과.')
  ].join('\n')];
}

function renderVerdict(save = false) {
  const values = Object.fromEntries(allCountNames.map(name => [name, countsForm.elements[name].value]));
  const badInput = countNames.some(name => !countsForm.elements[name].validity.valid);
  const comparison =
    evaluateCounts(values, countSource, demo, complete.checked, ebookCaseActive, badInput, ebookCaseActive && !ebookHits.validity.valid);
  const {audit, decision, reason, evidence, expansionLower, legacySample} = comparison;
  for (const field of document.querySelectorAll('.withdrawal-input')) field.hidden = ebookCaseActive;
  el('general-rollout').hidden = ebookCaseActive;
  if (!ebookCaseActive) {
    const rollout = assessRollout(values, activeRecord?.criteria, complete.checked, comparison);
    const checks = campaignChecks(values, activeRecord?.criteria, complete.checked, comparison);
    for (const [key,check] of Object.entries(checks)) {
      const badge = el('general-'+key);
      badge.textContent = check.status;
      badge.dataset.state = check.state;
      el('general-'+key+'-evidence').textContent = check.evidence;
    }
    const [status] = rollout;
    el('general-rollout-status').textContent = status;
    el('general-rollout-status').dataset.passed = String(status === '확대 검토 가능');
    el('general-rollout-reason').textContent = campaignConclusion(checks,rollout);
    el('general-audit').textContent = [reason,evidence,rollout[1]].join('\n');
  }
  for (const name of allCountNames) countsForm.elements[name].readOnly = ebookCaseActive || legacySample;
  complete.disabled = legacySample;
  el('audit-input').textContent = audit;
  el('verdict').textContent = decision;
  el('verdict').dataset.winner = String(decision.endsWith('승자'));
  el('verdict-reason').textContent = reason;
  el('verdict-evidence').textContent = evidence;
  if (ebookCaseActive) renderEbookRollout(renderEbookExpansion(expansionLower));
  el('result-progress').textContent = decision;
  el('count-source').textContent = countSource==='library' ? '가상 캠페인 사례 집계 / 실제 고객 성과 아님' : legacySample ? '이 기록에 저장된 이전 가상 집계' :
    countSource === 'sample' ? '가상 집계 · 정기점검 예약 예시' :
    countSource === 'sampleEdited' ? '수정한 가상 집계' :
    countSource === 'ebook' ? '전자책 7장 사례 1 / 28일 가상 시승 완료 집계' :
    countSource === 'ebookScenario' ? '수정한 가상 시승 완료 집계' : '';
  complete.closest('label').hidden = ebookCaseActive;
  if (save && activeRecord) {
    activeRecord.counts = {values, complete: complete.checked, source: countSource};
    persistHistory();
  }
  if(activeRecord?.csvImport&&['csv','csvEdited'].includes(countSource))el('count-source').textContent=csvTrace(activeRecord);
}

countsForm.addEventListener('submit', event => event.preventDefault());
countsForm.addEventListener('input', event => {
  if (event.target !== complete && countSource === 'sample') countSource = 'sampleEdited';
  if (event.target !== complete && countSource === 'csv') countSource = 'csvEdited';
  renderVerdict(true);
});
el('load-counts').addEventListener('click', () => {
  if (demo && !ebookCaseActive) fillCounts({totalA: 1000, hitsA: 120, totalB: 1000, hitsB: 175}, 'sample');
});
function addEbookStepper(input, prefix, initial, update) {
  input.addEventListener('input', update);
  for (const [suffix, delta] of [['minus', -1], ['plus', 1]]) {
    el(prefix + '-' + suffix).addEventListener('click', () => {
      const value = input.validity.valid ? input.valueAsNumber : initial;
      input.value = Math.max(0, Math.min(ebookCase.counts.totalB, value + delta));
      update();
    });
  }
}
addEbookStepper(ebookHits, 'ebook-hits', ebookCase.counts.hitsB, updateEbookCounts);
addEbookStepper(ebookOptOuts, 'ebook-opt-outs', ebookCase.optOutsB, updateEbookOptOuts);
el('ebook-count-reset').addEventListener('click', resetEbookCounts);
function showEbookVerdict() {
  const target = el('case-brief');
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
}
el('ebook-verdict').addEventListener('click', showEbookVerdict);
el('ebook-edit-counts').addEventListener('click', () => {
  ebookHits.focus({preventScroll: true});
  el('ebook-scenario').scrollIntoView({block: 'start'});
});
for (const button of document.querySelectorAll('[data-ebook-preset]')) {
  button.addEventListener('click', () => {
    const {completions, withdrawals} = ebookCase.presets[button.dataset.ebookPreset];
    ebookHits.value = completions;
    ebookOptOuts.value = withdrawals;
    syncEbookStepper(ebookOptOuts, 'ebook-opt-outs');
    updateEbookCounts();
    showEbookVerdict();
  });
}
el('reset-counts').addEventListener('click', () => {
  countsForm.reset();
  countSource = 'manual';
  renderVerdict(true);
});

el('example').addEventListener('click', () => {
  setEbookCase(false);
  el('situation').value = asPrompt(sample);
  consent.checked = false;
  status.textContent = '';
  demo = true;
  step = 0;
  customer.value = 'booked';
  currentPlan = samplePlan();
  if(!createRecord({...sample}))return;
  drawPlan(true);
  syncForm();
});
function startNewExperiment() {
  setEbookCase(false);
  showStudio();
  activeRecord = null;
  currentPlan = null;
  form.reset();
  status.textContent = '';
  el('workspace').hidden = true;
  if (matchMedia('(max-width: 790px)').matches) sidebar.open = false;
  renderHistory();
  syncForm();
  el('situation').focus();
}
el('new-experiment').addEventListener('click', startNewExperiment);
el('manual-start').addEventListener('click', () => {
  startNewExperiment();
  el('manual-design').reset();
  el('design-entry').hidden = true;
  el('manual-entry').hidden = false;
  el('manual-design').elements.name.focus();
});
el('manual-cancel').addEventListener('click', startNewExperiment);
el('manual-design').addEventListener('input', event => event.target.setCustomValidity?.(''));
el('manual-design').addEventListener('submit', event => {
  event.preventDefault();
  const manualForm = event.currentTarget;
  for (const field of manualForm.querySelectorAll('input,textarea')) {
    field.setCustomValidity(field.value.trim() ? '' : '공백만 입력할 수 없습니다.');
  }
  const values = Object.fromEntries(new FormData(manualForm).entries());
  const data = values.data.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  if (data.length > 6) manualForm.elements.data.setCustomValidity('집계 항목은 6개 이하로 적어 주세요.');
  if (!manualForm.reportValidity()) return;
  currentPlan = Object.fromEntries(['hypothesis','assignment','metric','stopping'].map(key => [key,values[key].trim()]));
  currentPlan.a = stageNames.map((_,i) => values['a'+i].trim());
  currentPlan.b = stageNames.map((_,i) => values['b'+i].trim());
  currentPlan.data = data;
  demo = false; step = 0; activeRecord = null;
  if(!createRecord({situation:currentPlan.hypothesis,a:currentPlan.a.join(' / '),b:currentPlan.b.join(' / ')}, {origin:'manual',name:values.name.trim()}))return;
  el('manual-entry').hidden = true;
  el('design-entry').hidden = false;
  el('situation').value = asPrompt(activeRecord.inputs);
  status.textContent = '직접 작성한 계획입니다. 실험 전에 정한 기준을 기록하고 PRD를 내려받으세요.';
  drawPlan(true);
  el('criteria-form').scrollIntoView({block:'start'});
  criteriaInputs[0].focus({preventScroll:true});
});
el('workspace-plan').addEventListener('click', () => {if(activeRecord) previewExperimentPlan(activeRecord);});
el('ebook-start-campaign').addEventListener('click', startNewExperiment);
customer.addEventListener('change', () => { currentPlan = samplePlan(); drawPlan(); });
el('previous').addEventListener('click', () => { if (step > 0) { step--; drawPlan(); } });
el('next').addEventListener('click', () => { if (step < 3) { step++; drawPlan(); } });
el('copy').addEventListener('click', async () => {
  const p = currentPlan;
  try {
    const result = ['승자 판정: ' + el('verdict').textContent];
    if (ebookCaseActive) {
      result.unshift('전자책 7장 가상 시승 사례 / B안 완료 ' + (ebookHits.value || '미입력') +
        '명, 수신 철회 ' + (ebookOptOuts.value || '미입력') + '명');
      result.push(el('verdict-evidence').textContent, el('ebook-expansion-status').textContent,
        el('ebook-expansion-reason').textContent, el('ebook-guardrail-reason').textContent,
        el('ebook-rollout-status').textContent, el('ebook-rollout-reason').textContent);
    }
    await navigator.clipboard.writeText([
      'A/B 고객 여정 준비표', p.hypothesis, 'A안: ' + p.a.join(' / '), 'B안: ' + p.b.join(' / '),
      '배정: ' + p.assignment, '지표: ' + p.metric, '종료: ' + p.stopping, ...p.data, ...result
    ].join('\n'));
    el('copy-status').textContent = '복사했습니다.';
  } catch {
    el('copy-status').textContent = '자동 복사에 실패했습니다. 화면의 내용을 선택해 복사해 주세요.';
  }
});
form.addEventListener('input', (event) => {
  if (event.target !== consent) consent.checked = false;
  syncForm();
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (el('generate').disabled) return;
  const inputs = {situation: el('situation').value.trim(), a: '', b: ''};
  busy = true;
  status.textContent = 'Gemini에 실험 설계를 요청했습니다. 응답을 기다리는 중입니다.';
  el('workspace').hidden = true;
  el('example').disabled = true;
  renderHistory();
  for (const input of form.querySelectorAll('textarea,input')) input.disabled = true;
  syncForm();
  try {
    const response = await fetch('/api/design', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...inputs, confirmed: true})
    });
    const payload = await response.json();
    if (!response.ok) throw Error(payload.message);
    currentPlan = payload.plan;
    demo = false;
    step = 0;
    status.textContent = 'Gemini 초안에 예약 대상과 배정 후 관측 규칙을 적용했습니다. 첫 안내 시점은 실행 전에 확인하세요.';
    if(!createRecord(inputs))return;
    drawPlan(true);
  } catch (error) {
    status.textContent = error.message || 'Gemini 응답을 받지 못했습니다.';
    if (currentPlan) drawPlan();
  } finally {
    busy = false;
    consent.checked = false;
    el('example').disabled = false;
    renderHistory();
    for (const input of form.querySelectorAll('textarea,input')) input.disabled = false;
    syncForm();
  }
});

if (matchMedia('(max-width: 790px)').matches) sidebar.open = false;
renderHistory();

const historyView = new URLSearchParams(location.search).get('view') === 'history';
setCurrentNavigation(historyView ? 'rail-records' : 'rail-home');
el('dashboard').classList.toggle('history-view', historyView);
for (const panel of document.querySelectorAll('.dash-heading,.dash-overview,.home-panel')) panel.hidden = historyView;
document.querySelector('.dash-bottom').hidden = !historyView;
if (historyView) el('dashboard').setAttribute('aria-labelledby', 'my-experiments');
el('rail-design').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  startNewExperiment();
});
el('dash-start').addEventListener('click', startNewExperiment);
if (new URLSearchParams(location.search).get('case') === ebookCase.id) openEbookCase();
else if (location.hash) restoreStudioLocation();

function restoreStudioLocation() {
  const saved = records.find(record => location.hash === '#studio/' + encodeURIComponent(record.id));
  if (saved) {
    const target = new URLSearchParams(location.search).get('focus');
    openRecord(saved);
    if (target) focusRecordSection(target);
  }
  else startNewExperiment();
}
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#studio')) restoreStudioLocation();
  else if (!location.hash) location.reload();
});

fetch('/api/status').then((response) => {
  if (!response.ok) throw Error();
  return response.json();
}).then((result) => {
  configured = result.configured;
  el('connection').textContent = configured ? 'Gemini 연결됨' : 'Gemini 미연결';
  if (!configured) status.textContent = 'Gemini 키가 없어도 정기점검 예시를 체험할 수 있습니다.';
  syncForm();
}).catch(() => {
  el('connection').textContent = '예시 체험 가능';
  status.textContent = '설계 서버에 연결하지 못했습니다. 정기점검 예시는 열 수 있습니다.';
});

el('provenance').addEventListener('input', () => {
  const source = Object.fromEntries(provenanceFields.map(field => [field.name, field.value]));
  let saved = false;
  if (activeRecord) {
    const previous = activeRecord.provenance;
    activeRecord.provenance = source;
    saved = persistHistory();
    if (!saved) activeRecord.provenance = previous;
    renderDecisionOverview();
  } else if (ebookCaseActive) {
    try { localStorage.setItem(caseSourceKey, JSON.stringify(source)); saved = true; }
    catch { saved = false; }
  }
  el('provenance-status').textContent = saved ? '이 브라우저에 저장했습니다.' : '브라우저에 저장하지 못했습니다.';
});

function experimentName(record) {
  return record.name || (record.demo ? '정기점검 예약 예시' : record.inputs.situation);
}

function filenamePart(value, fallback) {
  const cleaned = (value || '').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim();
  // Keep both fields within common filesystem byte limits, including Korean titles.
  let result = '';
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const character of cleaned) {
    bytes += encoder.encode(character).length;
    if (bytes > 110) break;
    result += character;
  }
  return result.replace(/[. ]+$/, '') || fallback;
}

function previewExperimentPlan(record) {
  const text = id => el(id).textContent.trim();
  const plan = record ? (record.demo ? samplePlan(record.customer) : record.plan) : currentPlan;
  const isEbook = !record && ebookCaseActive;
  let results, generalRollout;
  if (record) {
    const {values, comparison, rollout} = evaluateRecord(record);
    const {audit, decision, reason, evidence} = comparison;
    const checks = campaignChecks(values,record.criteria,record.counts?.complete === true,comparison);
    generalRollout = rollout;
    results = [...campaignCheckEntries(checks).map(check => check.label+': '+check.status+'\n'+check.evidence),
      'B안 최종 확대 판단: '+rollout[0], campaignConclusion(checks,rollout),
      '상세 집계와 계산 근거', audit, reason, evidence];
  } else {
    results = ['audit-input', 'verdict', 'verdict-reason', 'verdict-evidence'].map(text);
  }
  const name = record ? experimentName(record) : '전자책 7장 시승 사례';
  const source = record?.provenance || {};
  const fieldValue = field => (record ? source[field.name] : field.value)?.trim() || '[미입력]';
  const period = fieldValue(provenanceFields.find(field => field.name === 'period'));
  const policies = isEbook ? ebookCase : record.inputs;
  const rule = isEbook ? '시승 완료율 차이 하한 > +0.5%p, 철회율 차이 상한 ≤ +0.2%p.'
    : criteriaSummary(record?.criteria);
  const next = isEbook ? text('ebook-rollout-status') : generalRollout.join('\n');
  const rows = [
    ['실험 전', '결정할 질문', plan.hypothesis],
    ['실험 전', '대상과 배정', plan.assignment],
    ['실험 전', 'A안과 B안', 'A안: ' + (policies.a || plan.a.join(' / ')) + '\nB안: ' + (policies.b || plan.b.join(' / '))],
    ['실험 전', '성공 지표와 보호 지표', plan.metric],
    ['실험 전', '종료와 판정 기준', plan.stopping + '\n주지표의 비율 차이(B−A)의 95% 신뢰구간이 0을 포함하면 승자 판단을 보류합니다.\n' + rule],
    ['실험 전', '수집할 집계', plan.data.join('\n')],
    ['집계 시', '자료 출처', provenanceFields.map(field => field.labels[0].textContent.trim() + ': ' + fieldValue(field)).concat(record?.csvImport?[csvTrace(record),'원본 파일 가져온 시각: '+record.csvImport.importedAt,...(record.csvImport.restoredAt?['이전 집계 복원 시각: '+record.csvImport.restoredAt]:[])]:[]).join('\n')],
    ['실험 후', '결과와 다음 행동', [...results, ...(isEbook ? ['수신 철회: A안 ' + ebookCase.optOutsA + '명 / B안 ' + (ebookOptOuts.value || '미입력') + '명', text('ebook-expansion-reason'), text('ebook-guardrail-reason')] : []), next].filter(Boolean).join('\n')]
  ];
  const cell = value => String(value).replace(/·/g, ',').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/\|/g, '&#124;').replace(/\r?\n/g, '<br>');
  const body = '# 실험 계획서 (PRD)\n\n실험명: ' + name + '\n\n| 작성 시점 | 항목 | 내용 |\n|---|---|---|\n' +
    rows.map(row => '| ' + row.map(cell).join(' | ') + ' |').join('\n') + '\n';
  const basename = [filenamePart(name, '실험명 미입력'), filenamePart(period === '[미입력]' ? '' : period, '기간 미입력'), '실험계획서'].join('_');
  el('plan-name').textContent = name;
  el('plan-rows').replaceChildren(...rows.map(([phase, label, content]) => {
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    const stage = document.createElement('small');
    stage.textContent = phase;
    heading.append(stage, label);
    const paragraph = document.createElement('p');
    paragraph.textContent = content;
    section.append(heading, paragraph);
    return section;
  }));
  el('plan-status').textContent = '';
  el('plan-excel').hidden = !record;
  el('plan-excel').onclick = async () => {
    if (!record) return;
    const button=el('plan-excel');button.disabled=true;
    el('plan-status').textContent='엑셀 실행표 준비 중…';
    try {
      const {values,comparison,rollout}=evaluateRecord(record);
      const checks=campaignChecks(values,record.criteria,record.counts?.complete===true,comparison);
      const blob=await JourneyExcel.build({name,plan,rows,values,criteria:record.criteria,
        source,synthetic:record.synthetic==null?record.demo===true:record.synthetic===true,checks:campaignCheckEntries(checks),rollout,
        conclusion:campaignConclusion(checks,rollout),csvTrace:record.csvImport?csvTrace(record):''});
      savePlanBlob(blob,basename.replace(/실험계획서$/,'실험실행표')+'.xlsx');
      el('plan-status').textContent='엑셀을 준비했습니다. 수정한 집계입력 시트는 CSV UTF-8로 저장해 다시 올리세요. 판정기록은 다운로드 시점의 결과입니다.';
    } catch { el('plan-status').textContent='엑셀을 준비하지 못했습니다. 다시 눌러 주세요.'; }
    finally {button.disabled=false;}
  };
  el('plan-md').onclick = () => savePlanBlob(new Blob(['\uFEFF', body], {type:'text/markdown;charset=utf-8'}), basename + '.md');
  el('plan-pdf').onclick = async () => {
    const button = el('plan-pdf');
    button.disabled = true;
    el('plan-status').textContent = 'PDF 준비 중…';
    try {
      const engine = await loadPlanPdf();
      const pdfRows = rows.map(row => [...row]);
      pdfRows[2][2] = ['a','b'].map(lane => wrapPlanPdf(lane.toUpperCase()+'안: '+(isEbook ? ebookCase[lane]+' / 배정 후 28일 관측' : policies[lane] || plan[lane][3]+' / 대기: '+plan[lane][1]),350,2,10.5)).join('\n');
      pdfRows[3][1] = '성공 지표와\n보호 지표';
      pdfRows[5][2] = plan.data.map(value => wrapPlanPdf(value,350,1,10.5)).join('\n');
      pdfRows[6][2] = provenanceFields.map(field => wrapPlanPdf(field.labels[0].textContent.trim()+': '+fieldValue(field),350,1,10.5)).join('\n');
      if(record?.csvImport)pdfRows[6][2]+='\n'+wrapPlanPdf(csvTrace(record),350,1,10.5);
      const pdfCriteria = record?.criteria || (isEbook ? {minLift:0.5,maxOptOut:0.2} : {});
      const criterionText = (key,unit) => pdfCriteria[key] == null ? '미설정' : pdfCriteria[key]+unit;
      pdfRows[4][2] = '목표 표본(각 안): '+criterionText('sampleSize','명')+'\n최소 개선폭: '+criterionText('minLift','%p')+'\n수신 철회율 증가 허용 상한: '+criterionText('maxOptOut','%p')+'\n'+wrapPlanPdf(plan.stopping,350,2,10.5);
      if (record) {
        const {values, comparison, rollout} = evaluateRecord(record);
        const count = key => values[key] || '미입력';
        const checks = campaignChecks(values,record.criteria,record.counts?.complete === true,comparison);
        const lines = [
          ...['A','B'].map(lane => lane+'안 배정 '+count('total'+lane)+'명 / 달성 '+count('hits'+lane)+'명 / 철회 '+count('withdraw'+lane)+'명'),
          ...campaignCheckEntries(checks).map(check => check.label+': '+check.status+'\n'+check.evidence),
          'B안 최종 확대: '+rollout[0],
          rollout[0]==='최종 판단 대기' || !rollout[1].includes('\n') ? rollout[1] : '목표 표본 수 도달 / 관측과 배정 확인 완료'
        ];
        pdfRows[7][2] = lines.join('\n');
      }
      if (isEbook) {
        const c = ebookCase.counts;
        pdfRows[7][2] = [
          '승자: '+text('verdict')+' / '+text('ebook-rollout-status'),
          'A안 배정 '+c.totalA+'명 / 달성 '+c.hitsA+'명 / 철회 '+ebookCase.optOutsA+'명',
          'B안 배정 '+c.totalB+'명 / 달성 '+(ebookHits.value || '미입력')+'명 / 철회 '+(ebookOptOuts.value || '미입력')+'명',
          text('ebook-expansion-reason'), text('ebook-guardrail-reason')
        ].join('\n');
      }
      const budgets = [2,2,4,2,5,6,record?.csvImport?4:3,11];
      const table = pdfRows.map(([phase, label, content], index) => [
        {text:phase, color:'#546579'}, {text:label, color:'#123d62'}, {text:content}
      ]);
      for(let i=0;i<table.length;i++) table[i][2].text = wrapPlanPdf(pdfRows[i][2],350,budgets[i],10.5);
      const spec = {
        pageSize:'A4', pageMargins:[33,30,33,28], defaultStyle:{font:'Plan',fontSize:10.5,lineHeight:1.12},
        info:{title:name + ' 실험 계획서'},
        content:[
          {text:'한 페이지 실험 PRD',color:'#185988',fontSize:12},
          {text:wrapPlanPdf(name,520,2,18),fontSize:18,margin:[0,5,0,10]},
          {table:{headerRows:1,widths:[45,86,'*'],body:[
            ['시점','항목','내용'].map(text => ({text,color:'white',fillColor:'#184d78'})), ...table
          ]},layout:{
            vLineWidth:() => 0,hLineWidth:() => 0.45,hLineColor:() => '#c9d5df',
            paddingTop:() => 5,paddingBottom:() => 5,paddingLeft:() => 5,paddingRight:() => 5
          }},
          {text:'1쪽 요약입니다. 긴 설명은 …로 줄였습니다. 전체 여정과 작성 내용은 Markdown 받기에 보존됩니다.\n승자 판단은 목표 달성률 차이의 95% 구간에 0이 포함되는지 확인합니다.\n승자와 확대 판단은 다릅니다. 실제 적용 전 원자료와 운영 조건을 함께 확인하세요.',fontSize:9,color:'#546579',margin:[0,9,0,0]}
        ]
      };
      const pdf = engine.createPdf(spec);
      const blob = await new Promise(resolve => pdf.getBlob(resolve));
      savePlanBlob(blob, basename + '.pdf');
      el('plan-status').textContent = 'PDF를 준비했습니다.';
    } catch {
      el('plan-status').textContent = 'PDF를 준비하지 못했습니다. 다시 눌러 주세요.';
    } finally { button.disabled = false; }
  };
  el('plan-preview').showModal();
  el('plan-preview').scrollTop = 0;
}

let pdfEnginePromise;
let planMeasure;
function wrapPlanPdf(value,width,maxLines,size) {
  planMeasure.font = size+'px PlanMeasure';
  const lines=[];
  for(const paragraph of String(value).replace(/·/g, ',').replace(/\r/g,'').split('\n')) {
    let line='';
    for(const char of paragraph) {
      if(line && planMeasure.measureText(line+char).width>width){
        const space=line.lastIndexOf(' ');
        if(space>line.length/2){lines.push(line.slice(0,space));line=line.slice(space+1);}
        else {lines.push(line);line='';}
      }
      line+=char;
    }
    lines.push(line);
  }
  if(lines.length>maxLines) {
    lines.length=maxLines;
    let last=lines[maxLines-1];
    while(last && planMeasure.measureText(last+'…').width>width) last=last.slice(0,-1);
    lines[maxLines-1]=last+'…';
  }
  return lines.join('\n');
}
function loadPlanPdf() {
  if (!pdfEnginePromise) pdfEnginePromise = (async () => {
    if (!window.pdfMake) await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './pdfmake-0.2.23.min.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    const response = await fetch('./JourneyPlanRegular.ttf');
    if (!response.ok) throw Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    const measureFont = new FontFace('PlanMeasure',bytes);
    await measureFont.load();
    document.fonts.add(measureFont);
    planMeasure = document.createElement('canvas').getContext('2d');
    const chunks = [];
    for (let i=0; i<bytes.length; i+=16384) chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
    window.pdfMake.addVirtualFileSystem({'plan.ttf':btoa(chunks.join(''))});
    window.pdfMake.fonts = {Plan:{normal:'plan.ttf'}};
    return window.pdfMake;
  })().catch(error => { pdfEnginePromise = null; throw error; });
  return pdfEnginePromise;
}

el('plan-close').onclick = () => el('plan-preview').close();
function savePlanBlob(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
el('download-plan').addEventListener('click', () => previewExperimentPlan(activeRecord));
el('general-plan').addEventListener('click', () => {if(activeRecord) previewExperimentPlan(activeRecord);});

// CSV values and provenance are applied together only after explicit review.
let csvPending=null,csvReadToken=0,csvTargetId=null;
function csvTrace(record){
  const meta=record?.csvImport;if(!meta)return '';
  const changed=record.name!==meta.original.name||JSON.stringify(record.provenance)!==JSON.stringify(meta.original.provenance)||allCountNames.some(k=>String(record.counts?.values?.[k]??'')!==meta.original.values[k]);
  return 'CSV: '+meta.fileName+' / '+(meta.synthetic?'가상 집계':'사용자 집계')+((meta.revision||1)>1?' / '+meta.revision+'번째 적용':'')+(meta.restoredAt?' / 이전 집계 복원':'')+(changed?' / 가져온 뒤 화면에서 수정':'');
}
function csvError(messages){
  const box=el('csv-errors');box.hidden=false;box.replaceChildren(homeNode('h3','파일을 적용하지 않았습니다.'),...messages.map(message=>homeNode('p',message)));
  box.focus();el('csv-file').setAttribute('aria-invalid','true');
}
function csvReset(){
  csvPending=null;csvReadToken++;el('csv-preview').hidden=true;el('csv-apply').disabled=true;el('csv-ready').checked=false;el('csv-errors').hidden=true;el('csv-loading').textContent='';el('csv-file').removeAttribute('aria-invalid');
  el('csv-changes').hidden=true;el('csv-preview-result').replaceChildren();el('csv-apply').textContent='현재 실험에 적용';
}
el('csv-open').onclick=()=>{
  csvReset();el('csv-file').value='';csvTargetId=activeRecord?.id;
  el('csv-target').textContent='현재 실험: '+(activeRecord?experimentName(activeRecord):'선택되지 않음');
  el('csv-title').textContent=activeRecord?.csvImport?'새 파일의 변경 내용을 확인하세요':'가져올 집계와 출처를 확인하세요';
  el('csv-dialog').showModal();
  if(!activeRecord||ebookCaseActive)csvError(['내 실험을 먼저 열거나 새 실험에서 정기점검 예시로 시작해 주세요.']);
};
el('csv-close').onclick=()=>el('csv-dialog').close();
el('csv-dialog').addEventListener('close',()=>{csvReset();csvTargetId=null;});
function csvPreviewVerdict(){
  if(!csvPending)return;
  const parsed=csvPending.parsed;
  const record={...csvPending.before,name:parsed.name,counts:{values:parsed.values,source:'csv',complete:el('csv-ready').checked}};
  const {comparison,rollout}=evaluateRecord(record);
  const result=el('csv-preview-result');result.replaceChildren();
  if(csvPending.before.csvImport){
    const before=evaluateRecord(csvPending.before);
    el('csv-verdict-summary').textContent='현재: '+before.comparison.decision+' / '+before.rollout[0]+'\n적용 후: '+comparison.decision+' / '+rollout[0]+(!el('csv-ready').checked?' (새 파일 관측 미확인)':'');
    result.append(homeNode('h3','판정은 어떻게 바뀌나요?'));
    if(!el('csv-ready').checked)result.append(homeNode('p','새 파일은 관측 완료 미확인 상태입니다. 아래 적용 후 판정은 이를 반영합니다. 기존 확인을 자동으로 이어받지 않습니다.','csv-ready-note'));
    const cards=homeNode('div',null,'csv-verdict-comparison');cards.append(csvVerdictCard('현재 저장된 판정',csvPending.before),csvVerdictCard('새 파일 적용 후 판정',record));result.append(cards);
  }else result.append(csvVerdictCard('적용 후 판정',record));
}
function csvPreviewChanges(){
  const {parsed,before,fileName}=csvPending,updating=Boolean(before.csvImport);
  el('csv-changes').hidden=!updating;el('csv-new-counts').hidden=updating;el('csv-preview-source').hidden=updating;
  el('csv-apply').textContent=updating?'변경 내용으로 갱신':'현재 실험에 적용';
  if(!updating)return;
  let changed=0;
  const row=(label,oldValue,newValue,numeric=false)=>{
    const a=String(oldValue??'').trim(),b=String(newValue??'').trim(),different=a!==b;
    if(different)changed++;
    const tr=homeNode('tr');tr.className=different?'csv-changed':'';
    const th=homeNode('th',label);th.scope='row';const current=homeNode('td',a||'미입력'),next=homeNode('td',b||'미입력');
    let detail=different?'변경':'변경 없음';
    if(different&&numeric&&/^\d+$/.test(a)&&Number.isSafeInteger(Number(a))){const delta=Number(b)-Number(a);detail=Math.abs(delta).toLocaleString('ko-KR')+'명 '+(delta>0?'증가':delta<0?'감소':'표기 변경');}
    next.append(homeNode('small',detail));tr.append(th,current,next);return tr;
  };
  el('csv-count-changes').replaceChildren(...['A','B'].flatMap(lane=>[['total','배정'],['hits','목표 달성'],['withdraw','수신 철회']].map(([key,label])=>row(lane+'안 '+label,before.counts?.values?.[key+lane],parsed.values[key+lane],true))));
  el('csv-source-changes').replaceChildren(row('실험명',experimentName(before),parsed.name),row('데이터 구분',before.csvImport.synthetic?'가상':'사용자',parsed.synthetic?'가상':'사용자'),...['location','period','owner'].map((key,i)=>row(['원본 자료 위치','집계 기간','추출 담당자'][i],before.provenance?.[key],parsed.provenance[key])));
  el('csv-change-summary').textContent=changed?changed+'개 입력 항목이 바뀝니다. 새 파일의 관측 완료 여부도 다시 확인하세요.':'집계와 출처 등 입력 항목은 같습니다. 파일과 관측 확인 상태를 확인한 뒤 적용하세요.';
  el('csv-file-change').textContent='기존 파일: '+before.csvImport.fileName+' / 새 파일: '+fileName;
}
el('csv-ready').addEventListener('change',csvPreviewVerdict);
el('csv-file').addEventListener('change',async()=>{
  csvReset();const token=csvReadToken,file=el('csv-file').files[0];if(!file)return;
  if(!activeRecord||activeRecord.id!==csvTargetId){csvError(['선택한 실험이 바뀌었습니다. 창을 닫고 해당 실험에서 다시 가져와 주세요.']);return;}
  if(!/\.csv$/i.test(file.name)){csvError(['.csv 파일만 가져올 수 있습니다. Excel 파일은 CSV UTF-8로 저장해 주세요.']);return;}
  if(file.size>JourneyCSV.limit){csvError(['CSV는 64KB 이하로 올려 주세요. A/B 집계 두 행만 사용합니다.']);return;}
  el('csv-loading').textContent='파일의 집계와 출처를 확인하고 있습니다.';
  try{
    const buffer=await file.arrayBuffer();
    if(token!==csvReadToken||!el('csv-dialog').open)return;
    if(!activeRecord||activeRecord.id!==csvTargetId)throw Error('선택한 실험이 바뀌었습니다. 창을 닫고 해당 실험에서 다시 가져와 주세요.');
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw Error('CSV UTF-8(쉼표로 분리)로 다시 저장해 주세요. 현재 파일의 글자를 읽을 수 없습니다.');}
    const parsed=JourneyCSV.parse(text);
    if(!parsed.ok){csvError(parsed.errors);return;}
    csvPending={parsed,fileName:file.name,targetId:activeRecord.id,revision:JSON.stringify(activeRecord),stored:localStorage.getItem(HISTORY_KEY),before:structuredClone(activeRecord)};
    el('csv-preview-name').textContent=parsed.name;
    el('csv-kind').textContent=parsed.synthetic?'교육용 가상 집계입니다. 실제 고객 캠페인 성과가 아닙니다.':'사용자가 준비한 집계입니다. 도구가 원자료의 진위를 확인한 것은 아닙니다.';
    el('csv-preview-counts').replaceChildren(...['A','B'].map(lane=>{const tr=document.createElement('tr'),th=homeNode('th',lane+'안');th.scope='row';tr.append(th,...['total','hits','withdraw'].map(key=>homeNode('td',parsed.values[key+lane])));return tr;}));
    el('csv-preview-source').replaceChildren(...[['원본 자료 위치',parsed.provenance.location],['집계 기간',parsed.provenance.period],['추출 담당자',parsed.provenance.owner]].flatMap(([k,v])=>[homeNode('dt',k),homeNode('dd',v)]));
    el('csv-criteria').textContent='유지할 사전 기준: '+criteriaSummary(activeRecord.criteria);
    csvPreviewChanges();el('csv-preview').hidden=false;el('csv-apply').disabled=false;csvPreviewVerdict();el('csv-loading').textContent='검사가 끝났습니다. 확인 후 현재 실험에 적용해 주세요.';
  }catch(error){if(token===csvReadToken)csvError([error.message||'파일을 읽지 못했습니다. 다시 선택해 주세요.']);}
  finally{if(token===csvReadToken&&el('csv-errors').hidden===false)el('csv-loading').textContent='';}
});
el('csv-apply').onclick=()=>{
  if(!csvPending)return;
  if(!csvStateUnchanged(csvPending)){csvPending=null;el('csv-apply').disabled=true;csvError(['미리보기 이후 저장된 실험이 바뀌었습니다. 새로고침한 뒤 파일을 다시 선택해 주세요.']);return;}
  const parsed=csvPending.parsed;
  const next={...activeRecord,name:parsed.name,synthetic:parsed.synthetic,provenance:{...parsed.provenance},counts:{values:{...parsed.values},source:'csv',complete:el('csv-ready').checked},csvImport:{fileName:csvPending.fileName,importedAt:new Date().toISOString(),revision:activeRecord.csvImport?(activeRecord.csvImport.revision||1)+1:1,synthetic:parsed.synthetic,original:{name:parsed.name,values:{...parsed.values},provenance:{...parsed.provenance}}}};
  if(!parsed.synthetic)delete next.caseId;
  appendCsvEvent(next,activeRecord,activeRecord.csvImport?'update':'import');
  const previous=records;records=records.map(record=>record.id===next.id?next:record);
  if(!persistHistory()){records=previous;csvError(['브라우저에 저장하지 못해 기존 실험은 바꾸지 않았습니다. 저장 공간이나 브라우저 설정을 확인한 뒤 다시 시도해 주세요.']);return;}
  activeRecord=next;el('csv-dialog').close();renderHistory();drawPlan(true);
  el('csv-import-status').textContent='CSV 집계와 출처를 저장했습니다. 대시보드와 실험 PRD에 같은 값이 반영됩니다.';
  focusRecordSection('result');
};

// Snapshots deliberately exclude the journey and the history itself.
function csvSnapshot(record){
  const snapshot={};
  for(const key of ['name','synthetic','demo','counts','provenance','criteria','csvImport'])if(record[key]!==undefined)snapshot[key]=structuredClone(record[key]);
  snapshot.verdict=structuredClone(evaluateRecord(record));
  return snapshot;
}
function appendCsvEvent(next,before,kind,restoredFrom=null){
  const event={id:crypto.randomUUID(),at:new Date().toISOString(),kind,before:csvSnapshot(before),after:csvSnapshot(next)};
  if(restoredFrom)event.restoredFrom=restoredFrom;
  next.csvHistory=[...(before.csvHistory||[]),event];
}
function csvStateUnchanged(pending){
  try{return activeRecord?.id===pending.targetId&&JSON.stringify(activeRecord)===pending.revision&&localStorage.getItem(HISTORY_KEY)===pending.stored;}catch{return false;}
}
function csvTime(at){return at?new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})+' KST':'기록 없음';}
function csvVerdictCard(label,snapshot){
  const verdict=snapshot.verdict||evaluateRecord(snapshot),section=homeNode('section');
  const checks=campaignChecks(verdict.values||evaluateRecord(snapshot).values,snapshot.criteria,snapshot.counts?.complete===true,verdict.comparison);
  const list=homeNode('div',null,'csv-judgment-checks');
  for(const check of campaignCheckEntries(checks)){
    const item=homeNode('div',null,'csv-judgment-check');item.dataset.check=check.key;
    const badge=homeNode('strong',check.status);badge.dataset.state=check.state;
    item.append(homeNode('h5',check.label),badge,homeNode('p',check.evidence));list.append(item);
  }
  section.append(homeNode('h4',label),list,homeNode('strong','B안 최종 확대 판단: '+verdict.rollout[0]),homeNode('p',campaignConclusion(checks,verdict.rollout)));
  const detail=homeNode('details'),summary=homeNode('summary','집계와 계산 근거');
  detail.append(summary,homeNode('p',verdict.comparison.reason),homeNode('p',verdict.comparison.evidence),homeNode('p',verdict.rollout[1]));section.append(detail);
  return section;
}
function csvHistoryTable(before,after,labels=['변경 전','변경 후']){
  const table=homeNode('table',null,'csv-history-table'),head=homeNode('thead'),tr=homeNode('tr'),body=homeNode('tbody');
  table.append(homeNode('caption','집계와 출처 비교 (인원 단위: 명)'));
  for(const text of ['항목',...labels]){const th=homeNode('th',text);th.scope='col';tr.append(th);}head.append(tr);
  const fields=[['파일명',s=>s.csvImport?.fileName||'CSV 없음'],['실험명',s=>s.name||'미입력'],['데이터 구분',s=>s.csvImport?(s.csvImport.synthetic?'가상':'사용자'):'CSV 이전'],
    ...['A','B'].flatMap(lane=>[['total','배정'],['hits','달성'],['withdraw','철회']].map(([key,label])=>[lane+'안 '+label,s=>s.counts?.values?.[key+lane]])),
    ...['location','period','owner'].map((key,i)=>[['원본 자료 위치','집계 기간','추출 담당자'][i],s=>s.provenance?.[key]]),
    ['관측 확인',s=>s.counts?.complete?'확인':'미확인'],['사전 기준',s=>criteriaSummary(s.criteria)]];
  for(const [label,get] of fields){
    const a=String(get(before)??'미입력'),b=String(get(after)??'미입력'),row=homeNode('tr'),th=homeNode('th',label);th.scope='row';
    const td=homeNode('td',b);td.append(homeNode('small',a===b?'변경 없음':'변경'));row.className=a===b?'':'csv-changed';row.append(th,homeNode('td',a),td);body.append(row);
  }
  table.append(head,body);return table;
}
let csvRestorePending=null,csvRestoreTrigger=null;
function csvHistoryError(message){const box=el('csv-history-error');box.hidden=false;box.textContent=message;box.focus();}
function prepareCsvRestore(snapshot,label,ref,trigger){
  if(!activeRecord)return;
  csvRestoreTrigger=trigger;
  const next={...activeRecord};
  for(const key of ['name','synthetic','counts','provenance','csvImport']){
    if(snapshot[key]===undefined)delete next[key];else next[key]=structuredClone(snapshot[key]);
  }
  // Observation confirmation belongs to the saved aggregate; thresholds belong to the experiment.
  if(next.csvImport){next.csvImport.revision=(activeRecord.csvImport?.revision||0)+1;next.csvImport.restoredAt=new Date().toISOString();}
  if(!next.synthetic)delete next.caseId;
  try{csvRestorePending={next,targetId:activeRecord.id,revision:JSON.stringify(activeRecord),stored:localStorage.getItem(HISTORY_KEY),ref};}
  catch{csvHistoryError('저장된 기록을 읽지 못해 복원하지 않았습니다. 새로고침 후 다시 확인해 주세요.');return;}
  el('csv-history-error').hidden=true;el('csv-restore-apply').disabled=false;
  el('csv-restore-target').textContent='선택한 기록: '+label+' / '+(snapshot.csvImport?.fileName||'CSV 적용 전 집계');
  el('csv-restore-criteria').textContent='현재 기준: '+criteriaSummary(activeRecord.criteria)+' / 관측 확인: '+(snapshot.counts?.complete?'저장 당시 확인 상태 복원':'미확인 상태 복원');
  el('csv-restore-diff').replaceChildren(csvHistoryTable(activeRecord,next,['현재','복원 후']));
  el('csv-restore-verdict').replaceChildren(csvVerdictCard('현재 판정',activeRecord),csvVerdictCard('복원 후 현재 기준 판정',next));
  el('csv-restore-preview').hidden=false;el('csv-restore-title').focus();
}
el('csv-history-open').onclick=()=>{
  if(!activeRecord)return;
  csvRestorePending=null;el('csv-restore-preview').hidden=true;el('csv-history-error').hidden=true;
  el('csv-history-target').textContent='현재 실험: '+experimentName(activeRecord);
  const events=activeRecord.csvHistory||[],list=el('csv-history-list');list.replaceChildren();
  const legacy=!events.length||events[0].before?.csvImport;
  el('csv-history-limit').textContent=legacy?'이력 기능 도입 전의 과거 변경은 복원할 수 없습니다. 남아 있는 현재 값과 이후 갱신부터 기록합니다.':'최초 가져오기부터 모든 갱신과 복원을 기록합니다. 화면에서 직접 수정한 값은 다음 갱신 또는 복원 직전 값으로 함께 보관합니다.';
  if(!events.length)list.append(homeNode('p','아직 저장된 갱신 이력이 없습니다. 다음 CSV 적용부터 변경 전후를 보관합니다.'));
  events.slice().reverse().forEach((event,index)=>{
    const detail=homeNode('details',null,'csv-history-event'),summary=homeNode('summary');
    const type={import:'처음 가져오기',update:'파일 갱신',restore:'이전 집계 복원'}[event.kind]||'갱신';
    summary.append(homeNode('strong',type+' / '+csvTime(event.at)),homeNode('span',event.after.csvImport?.fileName||'CSV 적용 전 집계'));
    const before=event.before.verdict||evaluateRecord(event.before),after=event.after.verdict||evaluateRecord(event.after);
    const verdict=homeNode('p','승자: '+before.comparison.decision+' → '+after.comparison.decision+'\n확대: '+before.rollout[0]+' → '+after.rollout[0],'csv-history-summary');
    summary.append(homeNode('span','B안 달성 '+(event.before.counts?.values?.hitsB??'미입력')+'명에서 '+(event.after.counts?.values?.hitsB??'미입력')+'명 / '+after.comparison.decision+' / '+after.rollout[0]));
    detail.append(summary,verdict);
    const cards=homeNode('div',null,'csv-verdict-comparison');cards.append(csvVerdictCard('변경 전 당시 판정',event.before),csvVerdictCard('변경 후 당시 판정',event.after));
    const actions=homeNode('div',null,'csv-actions');
    for(const side of ['before','after']){
      const button=homeNode('button',(side==='before'?'변경 전':'변경 후')+' 집계 복원 비교');button.type='button';button.dataset.restoreSide=side;
      button.onclick=()=>prepareCsvRestore(event[side],csvTime(event.at)+' '+(side==='before'?'변경 전':'변경 후'),{eventId:event.id,side},button);actions.append(button);
    }
    detail.append(actions,csvHistoryTable(event.before,event.after),cards);list.append(detail);if(index===0)detail.open=true;
  });
  el('csv-history-dialog').showModal();
};
el('csv-history-close').onclick=()=>el('csv-history-dialog').close();
el('csv-history-dialog').addEventListener('close',()=>{csvRestorePending=null;csvRestoreTrigger=null;});
el('csv-restore-cancel').onclick=()=>{csvRestorePending=null;el('csv-restore-preview').hidden=true;el('csv-history-error').hidden=true;csvRestoreTrigger?.focus();};
el('csv-restore-apply').onclick=()=>{
  if(!csvRestorePending)return;
  if(!csvStateUnchanged(csvRestorePending)){csvRestorePending=null;el('csv-restore-apply').disabled=true;csvHistoryError('복원 비교 이후 저장된 실험이 바뀌었습니다. 새로고침 후 이력을 다시 열어 주세요.');return;}
  const next=csvRestorePending.next;
  if(next.csvImport)next.csvImport.restoredAt=new Date().toISOString();
  appendCsvEvent(next,activeRecord,'restore',csvRestorePending.ref);
  const previous=records;records=records.map(record=>record.id===next.id?next:record);
  if(!persistHistory()){records=previous;csvHistoryError('저장하지 못해 복원하지 않았습니다. 현재 집계와 이력은 그대로입니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.');return;}
  activeRecord=next;el('csv-history-dialog').close();renderHistory();drawPlan(true);
  el('csv-import-status').textContent='이전 집계를 복원하고 새 이력으로 저장했습니다. 대시보드와 PRD도 복원한 값으로 갱신됐습니다.';
  focusRecordSection('result');
};

function updateSelection(){
  const visible=[...el('dash-list').children].filter(row=>!row.hidden);
  const visibleIds=new Set(visible.map(row=>row.dataset.recordId));
  for(const id of selectedRecordIds)if(!visibleIds.has(id))selectedRecordIds.delete(id);
  for(const row of el('dash-list').children){
    const checked=selectedRecordIds.has(row.dataset.recordId);
    row.querySelector('.record-select').checked=checked;
    row.classList.toggle('is-selected',checked);
  }
  const count=selectedRecordIds.size,all=el('select-visible');
  all.checked=visible.length>0&&count===visible.length;all.indeterminate=count>0&&count<visible.length;all.disabled=!visible.length;
  el('selection-count').textContent=count+'개 선택';el('selection-clear').disabled=!count;
  el('delete-open').disabled=!count||historyReadFailed;
}
el('select-visible').onchange=event=>{
  selectedRecordIds.clear();
  if(event.target.checked)for(const row of el('dash-list').children)if(!row.hidden)selectedRecordIds.add(row.dataset.recordId);
  updateSelection();
};
el('selection-clear').onclick=()=>{selectedRecordIds.clear();updateSelection();};
function deleteError(message){el('delete-error').hidden=false;el('delete-error').textContent=message;el('delete-error').focus();}
function deletionUnchanged(pending){
  return pending&&localStorage.getItem(HISTORY_KEY)===pending.stored&&JSON.stringify(records)===pending.memory;
}
el('delete-open').onclick=()=>{
  el('delete-error').hidden=true;el('delete-backup-status').textContent='';el('delete-ready').checked=false;el('delete-apply').disabled=true;el('delete-backup').disabled=false;
  deleteBackupBusy=false;deletePending=null;
  el('delete-dialog').showModal();
  try{
    if(historyReadFailed)throw Error('저장된 기록을 읽지 못했습니다. 기존 기록을 보호하기 위해 삭제를 중단합니다.');
    const stored=localStorage.getItem(HISTORY_KEY),saved=JSON.parse(stored||'[]');
    if(JSON.stringify(saved)!==JSON.stringify(records))throw Error('다른 탭에서 실험이 바뀌었습니다. 새로고침 후 다시 선택해 주세요.');
    const selection=JourneyPortfolio.remove(saved,[...selectedRecordIds]);
    deletePending={...selection,stored,memory:JSON.stringify(records)};
    el('delete-summary').textContent=selection.removed.length+'개 삭제 예정 / 삭제 후 내 실험 '+selection.remaining.length+'개';
    el('delete-apply').textContent=selection.removed.length+'개 삭제';
    el('delete-items').replaceChildren(...selection.removed.map(record=>{
      const li=homeNode('li');li.append(homeNode('strong',experimentName(record)),homeNode('span','CSV 이력 '+(record.csvHistory?.length||0)+'개 / '+(record.provenance?.period||'집계 기간 미입력')));return li;
    }));
    el('delete-title').focus();
  }catch(error){el('delete-items').replaceChildren();el('delete-summary').textContent='아직 삭제하지 않았습니다.';el('delete-backup').disabled=true;deleteError(error.message);}
};
el('delete-ready').onchange=()=>{el('delete-apply').disabled=!deletePending||!el('delete-ready').checked||deleteBackupBusy;};
for(const id of ['delete-close','delete-cancel'])el(id).onclick=()=>el('delete-dialog').close();
el('delete-dialog').addEventListener('close',()=>{deletePending=null;deleteBackupBusy=false;el('delete-ready').checked=false;});
el('delete-backup').onclick=async()=>{
  const pending=deletePending;if(!pending||deleteBackupBusy)return;
  deleteBackupBusy=true;el('delete-backup').disabled=true;el('delete-apply').disabled=true;el('delete-error').hidden=true;
  el('delete-backup-status').textContent='선택한 실험과 CSV 이력의 백업을 준비하고 있습니다.';
  try{
    if(!deletionUnchanged(pending))throw Error('확인 이후 실험이 바뀌었습니다. 창을 닫고 새로고침해 주세요.');
    const json=await JourneyBackup.encode(pending.removed);
    if(deletePending!==pending||!el('delete-dialog').open)return;
    if(!deletionUnchanged(pending))throw Error('백업 준비 중 실험이 바뀌었습니다. 창을 닫고 새로고침해 주세요.');
    const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    savePlanBlob(new Blob([json],{type:'application/json;charset=utf-8'}),'Journey-Lab_삭제전백업_'+pending.removed.length+'개_'+stamp+'.json');
    el('delete-backup-status').textContent='백업 파일을 준비했습니다. 브라우저에서 다운로드가 완료됐는지 확인한 후 삭제하세요.';
  }catch(error){
    if(deletePending===pending){el('delete-backup-status').textContent='백업하지 못했습니다. 아직 삭제하지 않았습니다.';el('delete-ready').checked=false;deleteError(error.message||'백업에 실패했습니다.');}
  }finally{if(deletePending===pending){deleteBackupBusy=false;el('delete-backup').disabled=false;el('delete-apply').disabled=!el('delete-ready').checked;}}
};
el('delete-apply').onclick=()=>{
  const pending=deletePending;if(!pending||!el('delete-ready').checked||deleteBackupBusy)return;
  try{
    if(!deletionUnchanged(pending))throw Error('확인 이후 다른 탭에서 실험이 바뀌었습니다. 창을 닫고 새로고침 후 다시 선택해 주세요.');
    // Persist the catalog initialization first. If the record write fails,
    // existing records remain intact and no deletion is reported as successful.
    localStorage.setItem(PORTFOLIO_SEEDED_KEY,'v1');
    const previous=records;records=pending.remaining;
    if(!persistHistory()){records=previous;throw Error('저장하지 못해 삭제를 취소했습니다. 기존 실험은 그대로 유지됩니다.');}
    if(activeRecord&&!records.some(r=>r.id===activeRecord.id)){activeRecord=null;currentPlan=null;el('workspace').hidden=true;}
    selectedRecordIds.clear();el('delete-dialog').close();renderHistory();
    el('deletion-status').textContent=pending.removed.length+'개 실험을 삭제했습니다. 내 실험 '+records.length+'개가 남았습니다. 백업 파일이 있으면 실험 백업 / 가져오기에서 복원할 수 있습니다.';
    el('deletion-status').focus();
  }catch(error){el('delete-ready').checked=false;el('delete-apply').disabled=true;deleteError(error.message||'삭제하지 못했습니다.');}
};

let backupPending=null,backupReadToken=0;
function backupError(message){const box=el('backup-errors');box.hidden=false;box.textContent=message;box.focus();}
function resetBackup(){backupPending=null;backupReadToken++;el('backup-preview').hidden=true;el('backup-view').hidden=true;el('backup-apply').disabled=true;el('backup-errors').hidden=true;el('backup-status').textContent='';}
function backupScopes(){
  const select=el('backup-scope');select.replaceChildren();
  const all=homeNode('option','내 실험 전체 ('+records.length+'개)');all.value='all';select.append(all);
  for(const r of records){const option=homeNode('option',experimentName(r));option.value=r.id;select.append(option);}
  el('backup-export').disabled=!records.length||historyReadFailed;
}
el('backup-open').onclick=()=>{resetBackup();el('backup-file').value='';backupScopes();el('backup-dialog').showModal();if(historyReadFailed)backupError('현재 저장된 기록을 읽지 못해 가져오기를 중단합니다. 기존 브라우저 기록을 먼저 확인해 주세요.');};
el('backup-close').onclick=()=>el('backup-dialog').close();
el('backup-dialog').addEventListener('close',resetBackup);
el('backup-view').onclick=()=>{el('backup-dialog').close();portfolioScope='all';openHistoryFilter();};
el('backup-export').onclick=async()=>{
  const button=el('backup-export');button.disabled=true;el('backup-errors').hidden=true;
  try{
    // Back up durable values, not unsaved form edits or another tab's stale in-memory copy.
    const saved=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]'),scope=el('backup-scope').value;
    const selected=scope==='all'?saved:saved.filter(r=>r.id===scope);
    if(!selected.length)throw Error('백업할 실험이 없습니다. 실험을 저장한 뒤 다시 열어 주세요.');
    const json=await JourneyBackup.encode(selected),stamp=new Date().toISOString().replace(/[:.]/g,'-');
    savePlanBlob(new Blob([json],{type:'application/json;charset=utf-8'}),'Journey-Lab_실험백업_'+selected.length+'개_'+stamp+'.json');
    el('backup-status').textContent=selected.length+'개 실험과 CSV 이력을 백업 파일로 준비했습니다. 브라우저 다운로드를 확인하세요.';
  }catch(error){backupError(error.message||'백업하지 못했습니다.');}finally{button.disabled=!records.length||historyReadFailed;}
};
el('backup-file').addEventListener('change',async()=>{
  resetBackup();const token=backupReadToken,file=el('backup-file').files[0];if(!file)return;
  try{
    if(historyReadFailed)throw Error('현재 브라우저 기록을 읽지 못해 가져오기를 중단했습니다.');
    if(!/\.json$/i.test(file.name))throw Error('Journey Lab에서 받은 .json 백업 파일을 선택해 주세요.');
    if(file.size>JourneyBackup.limit)throw Error('5MB 이하의 백업 파일을 선택해 주세요.');
    el('backup-status').textContent='파일 형식과 이력을 확인하고 있습니다.';
    const buffer=await file.arrayBuffer();let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw Error('UTF-8 백업 JSON을 읽지 못했습니다. 원본 파일을 선택해 주세요.');}
    const payload=await JourneyBackup.decode(text);
    if(token!==backupReadToken||!el('backup-dialog').open)return;
    const stored=localStorage.getItem(HISTORY_KEY),existing=JSON.parse(stored||'[]');
    if(existing.length)JourneyBackup.validateRecords(existing);
    const merged=JourneyBackup.merge(existing,payload.records);
    backupPending={...merged,stored};
    const counts=merged.items.reduce((a,item)=>(a[item.action]++,a),{add:0,copy:0,skip:0});
    el('backup-summary').textContent='새 실험 '+counts.add+'개 / 별도 사본 '+counts.copy+'개 / 동일 기록 '+counts.skip+'개 건너뜀';
    el('backup-date').textContent='백업 시각: '+csvTime(payload.exportedAt)+' / 파일: '+file.name;
    el('backup-items').replaceChildren(...merged.items.map(({record,action})=>{
      const card=homeNode('article',null,'backup-item'),s=summarizeRecord(record);
      card.append(homeNode('h4',experimentName(record)),homeNode('strong',{add:'새 실험으로 추가',copy:'기존 실험을 유지하고 별도 사본으로 추가',skip:'같은 내용이 있어 건너뜀'}[action]),homeNode('p','CSV 이력 '+(record.csvHistory?.length||0)+'개 / '+s.rates),homeNode('p','승자: '+s.decision+' / '+s.rollout[0]),homeNode('p',s.reason),homeNode('p','집계 기간: '+(record.provenance?.period||'미입력')+'\n출처: '+(record.provenance?.location||'미입력')+'\n추출 담당자: '+(record.provenance?.owner||'미입력')));return card;
    }));
    el('backup-preview').hidden=false;el('backup-apply').disabled=counts.add+counts.copy===0;
    el('backup-status').textContent=counts.add+counts.copy?'아직 저장하지 않았습니다. 확인 후 가져오기를 누르세요.':'모두 같은 기록입니다. 기존 실험과 이력은 그대로 유지됩니다.';
    el('backup-summary').focus();
  }catch(error){if(token===backupReadToken){backupPending=null;el('backup-file').value='';el('backup-status').textContent='';backupError(error.message||'파일을 가져오지 못했습니다.');}}
});
el('backup-apply').onclick=()=>{
  if(!backupPending)return;
  try{
    if(localStorage.getItem(HISTORY_KEY)!==backupPending.stored)throw Error('미리보기 이후 브라우저 기록이 바뀌었습니다. 파일을 다시 선택해 주세요.');
    const previous=records;records=backupPending.records;
    if(!persistHistory(backupPending.stored)){records=previous;throw Error('저장 공간 부족 또는 브라우저 설정으로 가져오지 못했습니다. 기존 기록은 바꾸지 않았습니다.');}
    if(activeRecord)activeRecord=records.find(r=>r.id===activeRecord.id)||activeRecord;
    const added=backupPending.items.filter(item=>item.action!=='skip').length;
    backupPending=null;el('backup-file').value='';el('backup-preview').hidden=true;backupScopes();renderHistory();
    el('backup-view').hidden=false;
    el('backup-status').textContent=added+'개 실험을 저장했습니다. 실험 기록에서 내 실험을 선택해 열거나, 새로고침해도 이어서 사용할 수 있습니다.';
  }catch(error){backupPending=null;el('backup-file').value='';el('backup-apply').disabled=true;backupError(error.message);}
};

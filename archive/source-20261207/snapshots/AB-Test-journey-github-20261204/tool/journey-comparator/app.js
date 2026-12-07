'use strict';

const el = (id) => document.getElementById(id);
const form = el('design');
const situation = el('situation');
const designFields = [...form.querySelectorAll('textarea')];
const stoppingFields = [...form.querySelectorAll('.composer-stopping input')];
const stoppingEditor = el('stopping-editor');
const stoppingEditForm = el('edit-stopping');
const stoppingEditFields = [...stoppingEditForm.querySelectorAll('input[name]')];
const stoppingChangeReason = el('stopping-change-reason');
const stoppingLabels = Object.fromEntries(stoppingEditFields.map(field => [field.name, field.labels[0].textContent]));
const stoppingPrefixes = stoppingEditFields.map(field => stoppingLabels[field.name] + ' | ');
const missingStoppingValue = '사전 확정 필요';
const stoppingTimeFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Seoul'
});
let showMissingFields = false;
const consent = el('consent');
const status = el('request-status');
const customer = el('customer');
const differencesOnly = el('differences-only');
const sharePreview = el('share-preview');
const sharePreviewText = el('share-preview-text');
let sharePreviewSaveTimer = null;
let returnToStageOnPreviewClose = false;
const countsForm = el('counts');
const countNames = ['totalA', 'hitsA', 'totalB', 'hitsB'];
const complete = el('counts-ready');
let countSource = 'manual';
const stageNames = ['시작', '대기', '조건 확인', '다음 행동'];
let configured = false;
let busy = false;
let currentPlan = null;
let demo = false;
let step = 0;
let activeRecord = null;
const HISTORY_KEY = 'journey-comparator.history.v1';
const HISTORY_LIMIT = 30;
const DEMO_RECORD_ID = 'routine-service-demo';
const sidebar = el('history-panel');
const historyStatus = el('history-status');
let records = loadHistory();

const sample = {
  situation: '첫 정기점검 문자를 받은 고객의 예약을 늘리고 싶어요.',
  a: '첫 문자 다음 날, 수신에 동의한 미예약 고객에게 같은 문자를 다시 보내요.',
  b: '첫 문자 이틀 뒤, 수신에 동의한 미예약 고객에게 같은 문자를 다시 보내요.'
};
for (const field of designFields) field.placeholder = sample[field.name];

function samplePlan() {
  const booked = customer.value === 'booked';
  const optedOut = customer.value === 'optout';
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
    reasons: [
      '',
      '첫 문자 후 재안내 시점을 A안은 다음 날, B안은 이틀 뒤로 잡았습니다.',
      booked ? '고객은 A안이 예약 여부를 확인한 뒤, B안이 확인하기 전에 예약했습니다.' : '',
      booked
        ? 'A안은 다음 날에도 미예약이라 재안내하고, B안은 이틀 뒤 확인했을 때 이미 예약해 재안내하지 않습니다.'
        : optedOut
          ? '두 발송 시점 전에 수신을 거부해 두 안 모두 재안내하지 않습니다.'
          : '두 발송 시점까지 미예약이고 수신에 동의해 두 안 모두 재안내합니다.'
    ],
    assignment: '첫 안내 대상 중 실험 참여 고객을 같은 시작점에서 A/B에 무작위로 나눕니다.',
    metric: '배정 고객의 예약 완료율을 비교하고 수신 철회율도 함께 확인합니다.',
    stopping: '목표 표본 수 | 사전 확정 필요\n관측 기간 | 사전 확정 필요\n실험 시작 전에 두 기준을 확정합니다. 목표 표본 수에 도달하고 마지막 배정 고객의 관측 기간이 끝나면 비교합니다.',
    data: ['배정 기록: 고객 식별자, A/B 그룹, 배정 시각', '발송 이력: 첫 안내 및 재안내 시각과 발송 여부', '예약 시스템: 예약 여부와 완료 시각', '수신 동의 이력: 철회 여부와 시각']
  };
}

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    if (Array.isArray(saved)) return saved.filter((record) =>
      typeof record?.id === 'string' && typeof record.inputs?.situation === 'string' &&
      Array.isArray(record.plan?.a) && Array.isArray(record.plan?.b) && Array.isArray(record.plan?.data)
    ).slice(0, HISTORY_LIMIT);
  } catch {
    historyStatus.textContent = '저장된 실험을 읽지 못했습니다.';
  }
  return [];
}

function persistHistory() {
  clearTimeout(sharePreviewSaveTimer);
  sharePreviewSaveTimer = null;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(records));
    return true;
  } catch {
    historyStatus.textContent = '브라우저에 기록을 저장하지 못했습니다.';
    return false;
  }
}

function renderHistory() {
  el('history-empty').hidden = records.length > 0;
  const rows = records.map(record => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    const detail = document.createElement('small');
    button.type = 'button';
    button.disabled = busy;
    button.textContent = record.demo ? '정기점검 예시' : record.inputs.situation.trim().split(/\r?\n/, 1)[0].slice(0, 54);
    detail.textContent = record.demo ? '가상 고객 비교' : 'Gemini 설계';
    button.append(detail);
    if (record.id === activeRecord?.id) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => openRecord(record));
    row.append(button);
    return row;
  });
  el('history-list').replaceChildren(...rows);
  el('new-experiment').disabled = busy;
}

function createRecord(inputs) {
  const id = demo ? DEMO_RECORD_ID : crypto.randomUUID();
  activeRecord = {
    id, inputs, demo, plan: currentPlan, customer: customer.value, step,
    differencesOnly: false, sharePreviewOpen: false
  };
  differencesOnly.checked = activeRecord.differencesOnly;
  returnToStageOnPreviewClose = false;
  sharePreview.open = activeRecord.sharePreviewOpen;
  resetStoppingEditor();
  records = [activeRecord, ...records.filter(record => record.id !== activeRecord.id)].slice(0, HISTORY_LIMIT);
  persistHistory();
  sidebar.open = true;
  renderHistory();
}

function openRecord(record) {
  rememberRecordView();
  activeRecord = record;
  differencesOnly.checked = record.differencesOnly === true;
  sharePreview.open = record.sharePreviewOpen === true;
  returnToStageOnPreviewClose = sharePreview.open && record.resumeAtSharePreview === true;
  populateDesignFields({...record.inputs, ...record.stoppingEdits});
  consent.checked = false;
  status.textContent = '';
  demo = record.demo;
  customer.value = ['booked','none','optout'].includes(record.customer) ? record.customer : 'booked';
  step = Number.isInteger(record.step) && record.step >= 0 && record.step < stageNames.length ? record.step : 0;
  currentPlan = demo ? samplePlan() : record.plan;
  resetStoppingEditor();
  if (matchMedia('(max-width: 790px)').matches) sidebar.open = false;
  renderHistory();
  drawPlan();
  restoreCounts();
  restoreSharePreviewScroll();
  syncForm();
  if (returnToStageOnPreviewClose) {
    sharePreviewText.focus({preventScroll: true});
    sharePreview.scrollIntoView({block: 'start', behavior: 'instant'});
  } else {
    showSavedStage();
  }
}

function showSavedStage() {
  const visibleStage = el('journey-stage-' + step) ??
    el('journey-stages').rows[0] ?? el('journey-empty').rows[0];
  visibleStage.focus({preventScroll: true});
  visibleStage.scrollIntoView({block: 'center', behavior: 'instant'});
}

function setDifferencesOnly(enabled) {
  if (!activeRecord) return;
  differencesOnly.checked = enabled;
  activeRecord.differencesOnly = enabled;
  persistHistory();
  drawJourneyStages();
  if (!enabled || !el('journey-stage-' + step)) showSavedStage();
}

function populateDesignFields(inputs) {
  if (!inputs.a && !inputs.b) {
    // Older records may have all three answers stored together.
    const parts = inputs.situation.split(/^[ \t]*(상황|A안|B안)[ \t]*[:：][ \t]*/gim);
    if (parts.length === 7 && !parts[0].trim() &&
        parts[1] === '상황' && parts[3].toUpperCase() === 'A안' && parts[5].toUpperCase() === 'B안') {
      inputs = {...inputs, situation: parts[2].trim(), a: parts[4].trim(), b: parts[6].trim()};
    }
  }
  for (const field of [...designFields, ...stoppingFields]) field.value = inputs[field.name] ?? '';
  showMissingFields = false;
}

function syncForm() {
  const inputs = {};
  let allValid = true;
  for (const field of designFields) {
    const value = field.value.trim();
    const tooLong = value.length > field.maxLength;
    inputs[field.name] = value;
    allValid = allValid && Boolean(value) && !tooLong;
    let message = '';
    if (!value && showMissingFields) message = field.dataset.requiredMessage;
    if (tooLong) message = field.maxLength + '자 이내로 적어 주세요.';
    const feedback = el(field.id + '-feedback');
    if (feedback.textContent !== message) feedback.textContent = message;
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
  for (const field of stoppingFields) inputs[field.name] = field.value.trim();
  el('generate').disabled = !configured || busy || !consent.checked || !allValid;
  return inputs;
}
function item(text) {
  const element = document.createElement('li');
  element.textContent = text;
  return element;
}

function getJourneyStages() {
  return stageNames.map((name, index) => {
    const texts = [currentPlan.a[index], currentPlan.b[index]].map(text => String(text ?? '').trim());
    const [a, b] = texts.map(text => text.replace(/\s+/g, ' '));
    const reason = currentPlan.reasons?.[index];
    const explanation = typeof reason === 'string' ? reason.trim() : '';
    return {name, index, texts, different: a !== b, explanation};
  });
}

function getVisibleStages() {
  return getJourneyStages().filter(stage => !differencesOnly.checked || stage.different);
}

function getStagePosition(stages) {
  return Math.max(0, stages.findIndex(stage => stage.index === step));
}

function drawJourneyStages() {
  const stages = getVisibleStages();
  const position = getStagePosition(stages);
  const current = stages[position];
  const rows = stages.flatMap(({name, index, texts, different, explanation}) => {
    const row = document.createElement('tr');
    row.id = 'journey-stage-' + index;
    row.tabIndex = differencesOnly.checked && index === current.index ? 0 : -1;
    const title = document.createElement('th');
    title.scope = 'row';
    title.textContent = name;
    row.append(title);
    if (index === current.index) row.setAttribute('aria-current', 'step');

    if (different) row.classList.add('journey-difference');

    for (const text of texts) {
      const detail = document.createElement('td');
      detail.textContent = text || '내용 없음';
      row.append(detail);
    }
    if (!different && !(demo && explanation)) return [row];

    const explanationRow = document.createElement('tr');
    explanationRow.className = 'journey-explanation';
    if (different) explanationRow.classList.add('journey-difference');
    const cell = explanationRow.insertCell();
    cell.colSpan = 3;
    cell.id = 'journey-explanation-' + index;
    row.setAttribute('aria-describedby', cell.id);
    const badge = document.createElement('span');
    badge.className = 'journey-difference-label';
    badge.textContent = different ? '차이 있음' : '같은 행동';
    cell.append(badge, ' ', explanation || '이 단계의 차이 이유는 저장된 설명에 없습니다.');
    return [row, explanationRow];
  });
  el('journey-stages').replaceChildren(...rows);
  el('journey-empty').hidden = Boolean(current);
  const movementHint = el('journey-movement-hint');
  movementHint.hidden = !differencesOnly.checked || !current;
  movementHint.textContent = stages.length === 1
    ? '차이 단계가 1개라 이동할 수 없어요'
    : '← → 방향키로 차이 단계 이동';
  el('previous').disabled = position === 0;
  el('next').disabled = position >= stages.length - 1;
  const statusLabel = differencesOnly.checked ? '현재 차이 단계 ' : '현재 단계 ';
  el('step-status').textContent = current
    ? statusLabel + (position + 1) + ' / ' + stages.length + ' · ' + current.name
    : '차이가 있는 단계 0개';
}

function moveStage(offset, focusDestination = false) {
  const stages = getVisibleStages();
  const destination = stages[getStagePosition(stages) + offset];
  if (!destination) return;

  step = destination.index;
  drawPlan();
  if (differencesOnly.checked) {
    const row = el('journey-stage-' + step);
    if (focusDestination) row.focus({preventScroll: true});
    row.scrollIntoView({block: 'nearest', behavior: 'instant'});
  }
}

function getStoppingLines() {
  const lines = typeof currentPlan.stopping === 'string' ? currentPlan.stopping.split(/\r?\n/) : [];
  if (!stoppingPrefixes.every((prefix, index) => lines[index]?.startsWith(prefix))) {
    lines.unshift(...stoppingPrefixes.map(prefix => prefix + missingStoppingValue));
  }

  const edits = activeRecord?.stoppingEdits;
  if (edits) {
    stoppingEditFields.forEach(({name}, index) => {
      lines[index] = stoppingPrefixes[index] + (edits[name] || missingStoppingValue);
    });
  }
  return lines;
}

function resetStoppingEditor() {
  const lines = getStoppingLines();
  stoppingEditor.hidden = false;
  stoppingEditor.open = false;
  stoppingChangeReason.value = '';
  el('stopping-save-status').textContent = '';
  el('stopping-history-status').textContent = '';
  drawStoppingHistory();
  stoppingEditFields.forEach((field, index) => {
    const value = lines[index].slice(stoppingPrefixes[index].length);
    field.value = value === missingStoppingValue ? '' : value;
  });
}

function drawStopping() {
  el('stopping').textContent = getStoppingLines().join('\n');
}

function stoppingChangeDetails(change) {
  const details = stoppingLabels[change.field] + ' | 변경 전 ' + change.before + ' / 변경 후 ' + change.after;
  return change.reason ? details + ' | 변경 이유 ' + change.reason : details;
}

function stoppingChangeTime(change) {
  return stoppingTimeFormat.format(new Date(change.at)) + ' (한국시간)';
}

function drawStoppingHistory() {
  const history = activeRecord?.stoppingHistory ?? [];
  const current = getStoppingLines();
  el('stopping-history').hidden = !history.length;
  el('stopping-history-list').replaceChildren(...history.map(change => {
    const row = document.createElement('li');
    const time = document.createElement('time');
    const details = document.createElement('p');
    time.dateTime = change.at;
    time.textContent = stoppingChangeTime(change);
    details.textContent = stoppingChangeDetails(change);
    row.append(time, details);
    const index = stoppingEditFields.findIndex(field => field.name === change.field);
    if (current && index !== -1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '이전 값으로 되돌리기';
      button.setAttribute('aria-label', '이전 값으로 되돌리기 (' + stoppingLabels[change.field] + ' ' + change.before + ')');
      button.disabled = current[index] === stoppingPrefixes[index] + change.before;
      button.addEventListener('click', () => restoreStoppingValue(change));
      row.append(button);
    }
    return row;
  }));
}

function drawPlan(focus = false) {
  for (const field of ['hypothesis', 'assignment', 'metric']) {
    el(field).textContent = currentPlan[field];
  }
  drawStopping();
  el('source').textContent = demo ? '가상 정기점검 예시' : 'Gemini 설계';
  el('demo-controls').hidden = false;
  customer.hidden = !demo;
  document.querySelector('label[for=customer]').hidden = !demo;
  drawJourneyStages();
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
  } else {
    updateSharePreview();
  }
}

function restoreCounts() {
  const saved = activeRecord?.counts;
  for (const name of countNames) countsForm.elements[name].value = saved?.values?.[name] ?? '';
  complete.checked = saved?.complete === true;
  countSource = ['sample', 'sampleEdited'].includes(saved?.source) ? saved.source : 'manual';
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

function showCountErrors(values) {
  const errors = {};
  for (const name of countNames) {
    const input = countsForm.elements[name];
    if (input.validity.badInput ||
        (values[name] !== '' && (!input.validity.valid || !Number.isSafeInteger(Number(values[name]))))) {
      errors[name] = input.min === '1' ? '배정 인원은 1명 이상의 정수로 입력해 주세요.' :
        '목표 달성 인원은 0 이상의 정수로 입력해 주세요.';
    }
  }
  for (const group of ['A', 'B']) {
    const total = 'total' + group;
    const hits = 'hits' + group;
    if (!errors[total] && !errors[hits] && values[total] !== '' && Number(values[hits]) > Number(values[total])) {
      errors[hits] = '목표 달성 인원은 배정 인원을 넘을 수 없어요.';
    }
  }
  for (const name of countNames) {
    const input = countsForm.elements[name];
    el(input.id + '-feedback').textContent = errors[name] ?? '';
    if (errors[name]) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
  return Object.keys(errors).length > 0;
}

function renderVerdict(save = false) {
  const values = Object.fromEntries(countNames.map(name => [name, countsForm.elements[name].value]));
  const [totalA, hitsA, totalB, hitsB] = countNames.map(name => Number(values[name]));
  const invalid = showCountErrors(values);
  const hasInput = countNames.some(name => values[name] !== '' || countsForm.elements[name].validity.badInput);
  let decision = '결과 대기';
  let reason = '두 안의 집계가 들어오면 판정을 표시합니다.';
  let evidence = '';
  let leading = false;
  const stopping = getStoppingLines();
  const missingCriteria = stoppingEditFields.filter((field, index) => {
    const value = stopping[index].slice(stoppingPrefixes[index].length).trim();
    return !value || value === missingStoppingValue;
  }).map(field => stoppingLabels[field.name]);
  complete.disabled = countSource !== 'sample' && missingCriteria.length > 0;
  if (complete.disabled) complete.checked = false;
  const criteriaMessage = complete.disabled
    ? '종료 기준 입력 및 수정에서 다음 항목을 저장해 주세요. ' + missingCriteria.join(', ') : '';
  el('counts-ready-help').textContent = criteriaMessage;
  if (invalid) {
    decision = '입력 확인';
    reason = '집계 입력칸 아래에 표시된 내용을 확인해 주세요.';
  } else if (countNames.every(name => values[name] !== '')) {
    const rateA = hitsA / totalA;
    const rateB = hitsB / totalB;
    const diff = rateB - rateA;
    const [lowA, highA] = wilsonBounds(rateA, totalA);
    const [lowB, highB] = wilsonBounds(rateB, totalB);
    const lower = Math.max(-1, diff - Math.hypot(rateB - lowB, highA - rateA));
    const upper = Math.min(1, diff + Math.hypot(highB - rateB, rateA - lowA));
    const points = value => (100 * value).toFixed(3) + '%p';
    const rate = value => (100 * value).toFixed(2) + '%';
    evidence = 'A안 ' + rate(rateA) + ' · B안 ' + rate(rateB) +
      ' · 차이(B−A) ' + points(diff) + ' · 95% 신뢰구간 ' + points(lower) + ' ~ ' + points(upper);
    decision = '판단 보류';
    if (criteriaMessage) {
      reason = criteriaMessage;
    } else if (!complete.checked) {
      reason = '집계가 입력됐습니다. 무작위 배정, 사전 표본 수 도달, 관측 완료를 확인하면 목표 지표의 우세 여부를 표시합니다.';
    } else if (lower <= 0 && upper >= 0) {
      reason = '차이의 신뢰구간에 0이 포함됩니다. 현재 집계로 어느 안이 더 높은지 확정하기 어렵습니다.';
    } else {
      leading = true;
      decision = (lower > 0 ? 'B안' : 'A안') + ' 목표 달성률 우세';
      reason = '목표 달성률 차이의 95% 신뢰구간이 0을 포함하지 않습니다.';
    }
  } else if (hasInput) {
    reason = 'A안과 B안의 배정 인원과 목표 달성 인원을 모두 입력해 주세요.';
  }
  el('verdict').textContent = decision;
  el('verdict').dataset.leading = String(leading);
  el('verdict-reason').textContent = reason;
  el('verdict-evidence').textContent = evidence;
  el('count-source').textContent = countSource === 'sample' ? '가상 집계 예시' :
    countSource === 'sampleEdited' ? '수정한 가상 집계' : '';
  updateSharePreview();
  if (save && activeRecord) {
    activeRecord.counts = {values, complete: complete.checked, source: countSource};
    persistHistory();
  }
}

countsForm.addEventListener('submit', event => event.preventDefault());
countsForm.addEventListener('input', event => {
  if (event.target !== complete) {
    complete.checked = false;
    if (countSource === 'sample') countSource = 'sampleEdited';
  }
  renderVerdict(true);
});
function loadExampleCounts(hitsB) {
  const sampleCounts = {totalA: 1000, hitsA: 120, totalB: 1000, hitsB};
  for (const name of countNames) countsForm.elements[name].value = sampleCounts[name];
  complete.checked = true;
  countSource = 'sample';
  renderVerdict(true);
}
el('load-counts').addEventListener('click', () => loadExampleCounts(175));
el('load-close-counts').addEventListener('click', () => loadExampleCounts(122));
el('reset-counts').addEventListener('click', () => {
  countsForm.reset();
  countSource = 'manual';
  renderVerdict(true);
});

el('example').addEventListener('click', () => {
  const saved = records.find(record => record.id === DEMO_RECORD_ID);
  if (saved) {
    sidebar.open = true;
    openRecord(saved);
    return;
  }
  populateDesignFields(sample);
  consent.checked = false;
  status.textContent = '';
  demo = true;
  step = 0;
  customer.value = 'booked';
  currentPlan = samplePlan();
  createRecord({...sample});
  drawPlan(true);
  syncForm();
});
el('new-experiment').addEventListener('click', () => {
  rememberRecordView();
  activeRecord = null;
  currentPlan = null;
  form.reset();
  showMissingFields = false;
  differencesOnly.checked = false;
  status.textContent = '';
  el('workspace').hidden = true;
  if (matchMedia('(max-width: 790px)').matches) sidebar.open = false;
  renderHistory();
  syncForm();
  situation.focus();
});
customer.addEventListener('change', () => {
  const savedStageId = 'journey-stage-' + step;
  const previousSavedStage = el(savedStageId);
  const shownStage = previousSavedStage ?? el('journey-stages').rows[0];
  currentPlan = samplePlan();
  drawPlan();
  if (!differencesOnly.checked) return;

  const savedStageReappeared = !previousSavedStage && el(savedStageId);
  const shownStageDisappeared = shownStage && !el(shownStage.id);
  if (savedStageReappeared || shownStageDisappeared) showSavedStage();
});
differencesOnly.addEventListener('change', () => setDifferencesOnly(differencesOnly.checked));
el('show-all-stages').addEventListener('click', () => setDifferencesOnly(false));
el('previous').addEventListener('click', () => moveStage(-1));
el('next').addEventListener('click', () => moveStage(1));
el('workspace').addEventListener('keydown', event => {
  if (!differencesOnly.checked || event.defaultPrevented || event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  if (event.target === customer || !event.target.closest('.journey-comparison, #demo-controls')) return;

  event.preventDefault();
  moveStage(event.key === 'ArrowLeft' ? -1 : 1, true);
});
function prepareShareText() {
  const plan = currentPlan;
  const inputs = activeRecord?.inputs;
  const stages = getJourneyStages();
  const differences = stages.filter(stage => stage.different);
  const customerImpact = demo
    ? ['가상 고객 | ' + customer.selectedOptions[0].textContent, stages.at(-1).explanation]
    : differences.map(({name, texts, explanation}) =>
      '- ' + name + ' | ' + (explanation || 'A안 ' + (texts[0] || '내용 없음') + ' / B안 ' + (texts[1] || '내용 없음')));
  const verdictLabel = countSource === 'manual' ? '현재 집계 판정' : '가상 집계 판정';
  const verdict = el('verdict').textContent;
  const source = el('count-source').textContent;
  const missingCriteriaHold = verdict === '판단 보류' && complete.disabled;
  const currentStatus = '현재 집계 상태' + (source ? ' (' + source + ')' : '') + ' | ' + verdict +
    (missingCriteriaHold ? ' (종료 기준 미확정)' : '');
  const verdictReason = missingCriteriaHold
    ? '사전에 정한 목표 표본 수와 관측 기간이 모두 확인되기 전에는 우세를 판정할 수 없습니다.'
    : el('verdict-reason').textContent;
  const evidence = el('verdict-evidence').textContent;
  const stoppingHistory = (activeRecord?.stoppingHistory ?? []).map(change =>
    '- ' + stoppingChangeTime(change) + ' | ' + stoppingChangeDetails(change));
  const counts = ['A', 'B'].map(group => {
    const hits = Number(countsForm.elements['hits' + group].value).toLocaleString('ko-KR');
    const total = Number(countsForm.elements['total' + group].value).toLocaleString('ko-KR');
    return group + '안 ' + hits + '/' + total + '명';
  });
  return [
    ['A/B 실험 준비표', currentStatus, demo ? '가상 정기점검 예시' : '', inputs?.situation],
    ['무엇을 비교하나요?', plan.hypothesis, '- A안 | ' + (inputs?.a || plan.a.join(' / ')),
      '- B안 | ' + (inputs?.b || plan.b.join(' / '))],
    ['고객에게 어떤 차이가 생기나요?', ...customerImpact, customerImpact.length ? '' : 'A안과 B안의 차이 단계가 없어요.'],
    ['어떤 지표를 확인하나요?', plan.metric],
    ['언제 비교하나요?', el('stopping').textContent],
    ...(stoppingHistory.length ? [['종료 기준 변경 이력', ...stoppingHistory]] : []),
    ['실험 배정', plan.assignment],
    ['필요한 데이터', ...plan.data.map(line => '- ' + line)],
    [verdictLabel, verdict, evidence && '배정 인원 중 목표 달성 인원 | ' + counts.join(', '), evidence,
      verdictReason,
      missingCriteriaHold && '다음 확인 | 본사 CRM의 실험계획서나 승인 기록에서 사전 표본 목표와 관측 기간을 찾고, 캠페인 배정 기록과 예약 시스템의 집계 마감 기록을 대조하세요. 사전 기준, 안별 목표 도달, 마지막 배정 고객까지의 관측 완료 중 하나라도 확인되지 않으면 보류를 유지하고, 모두 확인되면 우세 여부를 다시 검토하세요.',
      el('rollout-note').textContent],
    ...(demo ? [[
      '별도 가상 사례 | B안 확대 보류',
      '위 집계와 별개의 예시입니다. 안별 목표 640명에 대해 각각 680명을 배정하고, 배정 후 9일 관측을 마쳤다고 가정합니다.',
      '- 예약 완료율 | A안 88/680명(12.94%), B안 121/680명(17.79%). B안이 4.85%p 높아 가상 개선 기준인 2.00%p 이상을 충족했습니다.',
      '- 수신 철회율 | A안 4/680명(0.59%), B안 10/680명(1.47%). B안이 0.88%p 높아 가상 보호 기준인 최대 0.50%p 증가를 넘었습니다.',
      '예약 완료율은 개선 기준을 충족했습니다. 수신 철회율이 보호 기준을 초과해 다음 회차에 B안 확대를 보류합니다.',
      '다음 확인 | CRM 수신 동의 변경 이력과 지점별 문자 발송 이력을 고객 식별자로 연결해 같은 관측 기간의 배정 고객당 철회를 한 번만 세고, 지점과 발송 시점별로 확인하세요. 집계를 확인할 수 없거나 B안 철회율 증가폭이 +0.50%p를 넘으면 확대 보류를 유지하세요. 허용치 이내라면 예약 완료율 개선폭이 +2.00%p 이상인지 확인한 뒤 확대를 다시 검토하세요.'
    ]] : [])
  ].map(section => section.filter(Boolean).join('\n')).join('\n\n');
}

function applyStoppingEdits(edits, reason, confirmation) {
  if (!activeRecord) return null;
  const previous = getStoppingLines();

  const changes = [];
  const at = new Date().toISOString();
  activeRecord.stoppingEdits = Object.fromEntries(stoppingEditFields.map((field, index) => {
    const before = previous[index].slice(stoppingPrefixes[index].length);
    const value = edits[field.name] ?? (before === missingStoppingValue ? '' : before);
    const after = value || missingStoppingValue;
    if (before !== after) changes.push({field: field.name, before, after, at, reason});
    return [field.name, value];
  }));
  if (changes.length) {
    activeRecord.stoppingHistory = [...changes, ...(activeRecord.stoppingHistory ?? [])];
    drawStoppingHistory();
  }
  drawStopping();
  const needsRecheck = changes.length > 0 && (complete.checked || activeRecord.counts?.complete);
  if (changes.length > 0) {
    complete.checked = false;
    if (activeRecord.counts) activeRecord.counts.complete = false;
  }
  renderVerdict();
  const saved = persistHistory();
  let message = saved ? confirmation : '화면에 반영했지만 이 브라우저에 저장하지 못했습니다.';
  if (needsRecheck) message += ' 집계 완료 조건을 다시 확인해 주세요.';
  return {saved, message, changed: changes.length > 0};
}

function restoreStoppingValue(change) {
  const value = change.before === missingStoppingValue ? '' : change.before;
  const result = applyStoppingEdits({[change.field]: value}, '이력에서 이전 값으로 복원', '이전 값으로 되돌렸습니다.');
  if (!result) return;
  stoppingEditForm.elements[change.field].value = value;
  el('stopping-save-status').textContent = '';
  el('stopping-history-status').textContent = result.message;
  el('stopping-history-title').focus();
}

stoppingEditForm.addEventListener('submit', event => {
  event.preventDefault();
  const edits = Object.fromEntries(stoppingEditFields.map(field => [field.name, field.value.trim()]));
  const reason = stoppingChangeReason.value.trim();
  const result = applyStoppingEdits(edits, reason, '종료 기준을 저장했습니다.');
  if (!result) return;

  if (result.saved && result.changed) stoppingChangeReason.value = '';
  el('stopping-history-status').textContent = '';
  el('stopping-save-status').textContent = result.saved && !result.changed && reason
    ? '바뀐 종료 기준을 저장할 때 변경 이유도 기록됩니다.' : result.message;
});
stoppingEditForm.addEventListener('input', () => { el('stopping-save-status').textContent = ''; });
for (const button of stoppingEditForm.querySelectorAll('[data-clear-stopping]')) {
  button.addEventListener('click', () => {
    const field = stoppingEditForm.elements[button.dataset.clearStopping];
    field.value = '';
    field.focus();
    el('stopping-save-status').textContent = '';
  });
}

function updateSharePreview() {
  if (!currentPlan) return;
  const text = prepareShareText();
  if (sharePreviewText.textContent !== text) {
    sharePreviewText.textContent = text;
    el('copy-status').textContent = '';
  }
}

function restoreSharePreviewScroll() {
  if (sharePreview.open) sharePreviewText.scrollTop = activeRecord?.sharePreviewScrollTop ?? 0;
}

function rememberSharePreviewScroll() {
  if (!activeRecord || !sharePreview.open) return false;
  const position = sharePreviewText.scrollTop;
  if (position === (activeRecord.sharePreviewScrollTop ?? 0)) return false;

  activeRecord.sharePreviewScrollTop = position;
  return true;
}

function rememberRecordView() {
  if (!activeRecord || el('workspace').hidden) return;

  const scrollChanged = rememberSharePreviewScroll();
  const {top, bottom, height} = sharePreviewText.getBoundingClientRect();
  const visibleHeight = Math.min(bottom, innerHeight) - Math.max(top, 0);
  const watchingPreview = sharePreview.open && height > 0 &&
    visibleHeight >= Math.min(height, innerHeight) / 2;
  const viewChanged = watchingPreview !== (activeRecord.resumeAtSharePreview === true);
  if (viewChanged) activeRecord.resumeAtSharePreview = watchingPreview;
  if (viewChanged || scrollChanged || sharePreviewSaveTimer !== null) persistHistory();
}

sharePreview.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !sharePreview.open || !returnToStageOnPreviewClose) return;
  event.preventDefault();
  sharePreview.open = false;
});

sharePreview.addEventListener('toggle', () => {
  if (!activeRecord || sharePreview.open === (activeRecord.sharePreviewOpen === true)) return;
  activeRecord.sharePreviewOpen = sharePreview.open;
  if (sharePreview.open) {
    restoreSharePreviewScroll();
  } else {
    activeRecord.resumeAtSharePreview = false;
    if (returnToStageOnPreviewClose) {
      returnToStageOnPreviewClose = false;
      showSavedStage();
    }
  }
  persistHistory();
});

sharePreviewText.addEventListener('scroll', () => {
  if (!rememberSharePreviewScroll()) return;
  clearTimeout(sharePreviewSaveTimer);
  sharePreviewSaveTimer = setTimeout(persistHistory, 120);
});
window.addEventListener('pagehide', rememberRecordView);

el('copy').addEventListener('click', async () => {
  const record = activeRecord;
  try {
    await navigator.clipboard.writeText(sharePreviewText.textContent);
    if (activeRecord !== record) return;
    el('copy-status').textContent = '공유용 준비표를 복사했습니다.';
  } catch {
    if (activeRecord !== record) return;
    sharePreview.open = true;
    el('copy-status').textContent = '자동 복사에 실패했습니다. 미리보기에서 내용을 선택해 복사해 주세요.';
  }
});
form.addEventListener('input', (event) => {
  if (event.target !== consent) consent.checked = false;
  showMissingFields = true;
  syncForm();
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMissingFields = true;
  const inputs = syncForm();
  if (el('generate').disabled) return;
  rememberRecordView();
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
    customer.value = 'booked';
    status.textContent = 'Gemini가 두 여정과 실험 계획을 설계했습니다.';
    createRecord(inputs);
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

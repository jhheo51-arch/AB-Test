const MODEL = 'gemini-3.1-flash-lite';
const FILES = new Set(['/', '/app.js', '/style.css', '/PretendardVariable.woff2', '/Pretendard-LICENSE.txt']);
const HEADERS = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
const TEXT = { type:'string' };
const STEPS = { type:'array', items:TEXT, minItems:4, maxItems:4 };
const FIELDS = {
  hypothesis: TEXT, a: STEPS, b: STEPS, reasons: STEPS, assignment: TEXT, metric: TEXT,
  targetSampleSize: TEXT, observationWindow: TEXT, data: { type:'array', items:TEXT, minItems:1, maxItems:6 }
};
const STOPPING_LABELS = {targetSampleSize:'목표 표본 수', observationWindow:'관측 기간'};
const INPUT_LIMITS = { situation:1800, a:500, b:500, targetSampleSize:120, observationWindow:120 };
const SENSITIVE = /@|https?:\/\/|AIza[\w-]{20,}|sk-(?:proj-)?[\w-]{16,}|(?<!\d)01[016789][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<!\d)\d{6}-\d{7}(?!\d)/i;
const INSTRUCTIONS = [
  '공개 또는 가상 캠페인 A/B 실험을 한국어로 설계합니다. 상황에 A안과 B안이 함께 적혔다면 분리하세요.',
  'A안과 B안은 각각 시작, 대기, 조건 확인, 다음 행동 순으로 짧게 작성하세요. 미완료 고객만 다시 안내하는 조건이 있다면 다음 행동에도 명시하세요.',
  '가설에는 바뀌는 조건과 측정할 목표 행동을 쓰세요.',
  '같은 단계는 A안과 B안에 같은 문장으로 쓰세요. reasons는 같은 단계 순서로 쓰고, 차이가 있는 경우 어떤 설정 또는 조건 때문에 달라지는지 짧은 한 문장으로 설명하세요. 같은 단계에는 빈 문자열을 넣으세요.',
  '고객 단위 무작위 배정과 목표 지표, 보호 지표, 필요한 원천 기록을 제안하세요. 연락처 자체는 요구하지 마세요.',
  '입력에 targetSampleSize 또는 observationWindow 필드가 있으면 그 값을 그대로 사용하고, 빈 값은 빈 문자열로 유지하세요. 해당 필드가 없다면 다음 발췌 규칙을 적용하세요.',
  'targetSampleSize는 사용자가 정한 목표 표본 수, observationWindow는 사용자가 정한 관측 기간을 입력에서 그대로 발췌하세요. 각 값에는 단위와 적용 범위, 기간의 시작 기준을 입력에 적힌 표현 그대로 포함하세요.',
  '예를 들어 “목표 표본 수는 A안과 B안 각각 640명입니다”에서 “A안과 B안 각각 640명”을 반환하세요. 항목별로 명시한 값이 없으면 빈 문자열을 반환하세요. 숫자를 계산하거나 추천하지 마세요.',
  '정하지 않은 값은 확인 필요로 표시하고, 실제 발송이나 승자, 결과 수치를 만들지 마세요.'
].join(' ');

function json(status, value) {
  return Response.json(value, { status, headers: HEADERS });
}
function error(status, message) {
  return json(status, { message });
}

async function limitedJson(stream, maxBytes) {
  if (!stream) throw new Error('Missing body');
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal:true });
  let text = '';
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) throw new Error('Body too large');
      text += decoder.decode(value, { stream:true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function readInputs(body) {
  if (!body || body.confirmed !== true ||
      Object.keys(body).some(key => key !== 'confirmed' && !Object.hasOwn(INPUT_LIMITS, key))) throw new Error('Invalid input');
  const inputs = {};
  for (const [field, limit] of Object.entries(INPUT_LIMITS)) {
    if (Object.hasOwn(STOPPING_LABELS, field) && !Object.hasOwn(body, field)) continue;
    const value = body[field];
    if (typeof value !== 'string' || value.length > limit || SENSITIVE.test(value)) throw new Error('Invalid input');
    inputs[field] = value.trim();
  }
  if (!inputs.situation) throw new Error('Missing situation');
  return inputs;
}

function readPlan(result, inputs) {
  const candidate = result.candidates[0];
  if (candidate.finishReason !== 'STOP') throw new Error('Incomplete response');
  const plan = JSON.parse(candidate.content.parts.filter(part => !part.thought).map(part => part.text).join(''));
  if (!plan || Object.keys(plan).length !== Object.keys(FIELDS).length) throw new Error('Invalid plan');
  for (const [field, schema] of Object.entries(FIELDS)) {
    const value = plan[field];
    if (schema.type === 'array' &&
      (!Array.isArray(value) || value.length < schema.minItems || value.length > schema.maxItems)) throw new Error('Invalid list');
    const entries = schema.type === 'array' ? value : [value];
    if (entries.some(entry => typeof entry !== 'string' || entry.length > 700 ||
        (field !== 'reasons' && !Object.hasOwn(STOPPING_LABELS, field) && !entry.trim()))) throw new Error('Invalid text');
  }
  const inputTexts = [inputs.situation, inputs.a, inputs.b];
  const stopping = Object.entries(STOPPING_LABELS).map(([key,label]) => {
    const value = plan[key].trim();
    delete plan[key];
    const supplied = inputs[key] ?? (inputTexts.some(text => text.includes(value)) ? value : '');
    return label + ' | ' + (supplied || '사전 확정 필요');
  });
  stopping.push('실험 시작 전에 두 기준을 확정합니다. 목표 표본 수에 도달하고 마지막 배정 고객의 관측 기간이 끝나면 비교합니다.');
  plan.stopping = stopping.join('\n');
  return plan;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = env.GEMINI_API_KEY?.trim();
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/api/status') return json(200, { configured:Boolean(key) });
      if (!FILES.has(url.pathname)) return error(404, '페이지를 찾을 수 없습니다.');
      const asset = await env.ASSETS.fetch(request);
      const headers = new Headers(asset.headers);
      for (const [name, value] of Object.entries(HEADERS)) headers.set(name, value);
      return new Response(asset.body, { status:asset.status, headers });
    }
    if (url.pathname !== '/api/design' || request.method !== 'POST') return error(404, '요청 경로를 찾을 수 없습니다.');
    if (request.headers.get('Origin') !== url.origin) return error(403, '비교기 화면에서 다시 요청해 주세요.');
    if (!key) return error(503, '공개 미리보기의 Gemini 연결을 준비하고 있습니다.');
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return error(415, '요청 형식을 확인해 주세요.');
    let inputs;
    try {
      inputs = readInputs(await limitedJson(request.body, 12000));
    } catch {
      return error(400, '공개 또는 가상 상황을 입력해 주세요. 연락처, 키, 링크는 빼 주세요.');
    }
    try {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      const perAddress = await env.DESIGN_PER_ADDRESS.limit({ key:ip });
      const perLocation = perAddress.success && await env.DESIGN_PER_LOCATION.limit({ key:'design' });
      if (!perLocation || !perLocation.success) return error(429, '설계 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
      const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent', {
        method:'POST', headers: { 'x-goog-api-key':key, 'Content-Type':'application/json' },
        signal:AbortSignal.timeout(20000),
        body:JSON.stringify({
          systemInstruction:{ parts:[{ text:INSTRUCTIONS }] },
          contents:[{ parts:[{ text:JSON.stringify(inputs) }] }],
          generationConfig:{
            responseMimeType:'application/json',
            responseJsonSchema:{ type:'object', properties:FIELDS, required:Object.keys(FIELDS), additionalProperties:false },
            maxOutputTokens:1500
          }
        })
      });
      if (upstream.status === 429) return error(429, 'Gemini 사용 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
      if (!upstream.ok) return error(502, 'Gemini 모델 설정 또는 키 권한을 확인해 주세요.');
      return json(200, { plan:readPlan(await limitedJson(upstream.body, 65536), inputs) });
    } catch {
      return error(502, 'Gemini의 설계 응답을 확인하지 못했습니다. 다시 시도해 주세요.');
    }
  }
};

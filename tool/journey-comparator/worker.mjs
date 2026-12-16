import {handleQrRequest} from './qr-api.mjs';
export {QrExperiment} from './qr-service.mjs';

const MODEL = 'gemini-3.1-flash-lite';
const FILES = new Set(['/', '/book.css', '/app.js', '/backup.js', '/csv-import.js', '/aggregate-template.csv', '/aggregate-routine-example.csv', '/verification.json', '/cases.json', '/pdfmake-0.2.23.min.js', '/JourneyPlanRegular.ttf', '/pdfmake-LICENSE.txt', '/style.css', '/fox.webp', '/favicon.png', '/favicon-ab.svg', '/case-runs.json', '/journey-demo.mp4', '/journey-demo.vtt', '/ab-journey-lab.png', '/PretendardVariable.woff2', '/Pretendard-LICENSE.txt']);
FILES.add('/portfolio.js');
FILES.add('/excel-export.js');
FILES.add('/execution-template.json');
for(const path of ['/metric-lab.html','/metric-lab','/metric-lab.js','/metric-lab.css','/metric-core.js','/qr-admin.html','/qr-admin','/qr-admin.js','/qr-participant.html','/qr-participant','/qr-participant.js','/qr-complete.html','/qr-complete.js','/qr.css','/qrcode-vendor.mjs'])FILES.add(path);
const HEADERS = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
const TEXT = { type:'string' };
const STEPS = { type:'array', items:TEXT, minItems:4, maxItems:4 };
const FIELDS = {
  hypothesis: TEXT, a: STEPS, b: STEPS, assignment: TEXT, metric: TEXT,
  stopping: TEXT, data: { type:'array', items:TEXT, minItems:1, maxItems:6 }
};
const INPUT_LIMITS = { situation:1800, a:500, b:500 };
const SENSITIVE = /@|https?:\/\/|AIza[\w-]{20,}|sk-(?:proj-)?[\w-]{16,}|(?<!\d)01[016789][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<!\d)\d{6}-\d{7}(?!\d)/i;
const INSTRUCTIONS = [
  '공개 또는 가상 캠페인 A/B 실험을 한국어로 설계합니다. 상황에 A안과 B안이 함께 적혔다면 분리하세요.',
  'A안과 B안은 각각 시작, 대기, 조건 확인, 다음 행동 순으로 짧게 작성하세요. 예약을 늘리기 위한 재안내라면 조건 확인은 예약 미완료와 수신 동의 여부이며 이미 예약한 고객은 재안내에서 제외하세요. 점검 서비스 미완료를 예약 미완료로 바꿔 쓰지 마세요. 첫 안내가 입력에 없으면 실제 발송한 것으로 가정하지 말고 확인 필요라고 적으세요.',
  '고객 단위 무작위 배정과 목표 지표, 보호 지표를 제안하세요. 연락처 자체는 요구하지 마세요.',
  'data 항목에는 이 캠페인에 맞춰 “기록 이름: 가져올 집계와 집계 방법”으로 쓰세요. A/B별 배정 인원은 배정 명부에서, A/B별 목표 달성 인원은 상황에 맞는 예약·구매 등 사건 기록에서 각각 별도 항목으로 안내하세요. 같은 관측 기간에 고객을 한 번만 세고, 필요하면 수신 철회 기록도 추가하세요. 사용자가 언급하지 않은 시스템 이름은 가정하지 마세요.',
  '관측 기간은 고객별 배정 시각부터 시작하고 두 안에 똑같이 적용하세요. 발송이나 최초 노출부터 시작한다고 쓰지 마세요. 종료 조건에는 사전 표본 목표 도달과 마지막 배정 고객의 사전 관측 기간 완료를 함께 제시하세요. 중간 결과나 검정력을 보고 종료를 결정하지 마세요.',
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
  if (!body || Object.keys(body).length !== 4 || body.confirmed !== true) throw new Error('Invalid input');
  const inputs = {};
  for (const [field, limit] of Object.entries(INPUT_LIMITS)) {
    const value = body[field];
    if (typeof value !== 'string' || value.length > limit || SENSITIVE.test(value)) throw new Error('Invalid input');
    inputs[field] = value.trim();
  }
  if (!inputs.situation) throw new Error('Missing situation');
  return inputs;
}

function readPlan(result) {
  const candidate = result.candidates[0];
  if (candidate.finishReason !== 'STOP') throw new Error('Incomplete response');
  const plan = JSON.parse(candidate.content.parts.filter(part => !part.thought).map(part => part.text).join(''));
  if (!plan || Object.keys(plan).length !== Object.keys(FIELDS).length) throw new Error('Invalid plan');
  for (const [field, schema] of Object.entries(FIELDS)) {
    const value = plan[field];
    if (schema.type === 'array' &&
      (!Array.isArray(value) || value.length < schema.minItems || value.length > schema.maxItems)) throw new Error('Invalid list');
    const entries = schema.type === 'array' ? value : [value];
    if (entries.some(entry => typeof entry !== 'string' || !entry.trim() || entry.length > 700)) throw new Error('Invalid text');
  }
  return plan;
}

function alignPlanWithInput(plan, inputs) {
  const request = [inputs.situation, inputs.a, inputs.b].join(' ');
  if (!/예약/.test(request) || !/재안내/.test(request)) return plan;
  const observation = request.match(/(?:배정\s*후\s*|마지막\s*(?:배정\s*)?고객(?:까지|의)?\s*)?(\d{1,3})일(?:\s*동안)?\s*관측|관측\s*기간(?:은|:)?\s*(\d{1,3})일/);
  const days = observation ? Number(observation[1] || observation[2]) : 28;
  const duration = Number.isInteger(days) && days > 0 && days <= 365 ? days : 28;
  const assumption = observation ? '' : ` ${duration}일은 예시 기본값이며 실험 전에 확정해야 합니다.`;
  const laneText = [inputs.a || request.match(/A안(?:은|:)?\s*([^]*?)(?=B안|$)/)?.[1] || '', inputs.b || request.match(/B안(?:은|:)?\s*([^]*?)(?=각 안|목표|$)/)?.[1] || ''];
  const dayLabels = ['다음 날', '이틀 뒤'];
  const dayPatterns = [/다음 날|익일|1일/, /이틀 뒤|2일/];
  for (const [index, lane] of ['a', 'b'].entries()) {
    const timing = dayPatterns[index].test(laneText[index]) ? dayLabels[index] : '입력한 시점';
    plan[lane][0] = '고객을 배정합니다. 첫 안내 발송 시점은 실행 전 확인이 필요합니다.';
    plan[lane][1] = '첫 안내 후 ' + timing + '까지 기다립니다.';
    plan[lane][2] = '예약 미완료와 수신 동의를 확인하고 이미 예약했거나 철회한 고객은 제외합니다.';
    plan[lane][3] = '해당 고객에게만 ' + timing + ' 재안내를 발송합니다.';
  }
  plan.data = [
    '배정 명부: A/B별 고유 고객 수와 고객별 배정 시각',
    `예약 사건 기록: 고객별 배정 후 ${duration}일 안의 예약 완료 여부와 고유 달성 인원`,
    '수신 동의 이력: 같은 기간의 A/B별 고유 수신 철회 인원',
    '발송 기록: 첫 안내와 재안내 시각 및 실제 발송 여부'
  ];
  plan.metric = `목표 지표: 배정 후 ${duration}일 이내 정기점검 예약 완료율 / 보호 지표: 배정 후 ${duration}일 이내 수신 철회율`;
  plan.stopping = `사전에 정한 A/B별 표본 수에 도달하고 마지막 배정 고객의 배정 후 ${duration}일 관측이 끝나면 결과를 비교합니다.${assumption}`;
  return plan;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const qrResponse = await handleQrRequest(request, env);
    if(qrResponse){
      const headers=new Headers(qrResponse.headers);
      for(const [name,value] of Object.entries(HEADERS))headers.set(name,value);
      return new Response(qrResponse.body,{status:qrResponse.status,headers});
    }
    const key = env.GEMINI_API_KEY?.trim();
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/api/status') return json(200, { configured:Boolean(key) });
      if (!FILES.has(url.pathname) && !/^\/book\/[1-9]\d{0,2}(?:\.webp)?$/.test(url.pathname)) return error(404, '페이지를 찾을 수 없습니다.');
      if (url.pathname === '/journey-demo.mp4') {
        // Assets bindings do not guarantee byte ranges. Supply them explicitly
        // so native media controls and chapter links can seek reliably.
        const asset = await env.ASSETS.fetch(new Request(request.url));
        if (!asset.ok) return asset;
        const bytes = await asset.arrayBuffer(), size = bytes.byteLength;
        const headers = new Headers({...HEADERS, 'Content-Type':'video/mp4', 'Accept-Ranges':'bytes', 'Cache-Control':'public, max-age=300'});
        let start=0, end=size-1, status=200;
        const range=request.method==='GET'&&request.headers.get('Range');
        if(range){
          const match=/^bytes=(\d*)-(\d*)$/.exec(range);
          if(!match||!match[1]&&!match[2]){headers.set('Content-Range','bytes */'+size);return new Response(null,{status:416,headers});}
          start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
          end=match[1]&&match[2]?Math.min(Number(match[2]),size-1):size-1;
          if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end){headers.set('Content-Range','bytes */'+size);return new Response(null,{status:416,headers});}
          status=206;headers.set('Content-Range',`bytes ${start}-${end}/${size}`);
        }
        headers.set('Content-Length',String(end-start+1));
        return new Response(request.method==='HEAD'?null:bytes.slice(start,end+1),{status,headers});
      }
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
      if (upstream.status >= 500) return error(503, 'Gemini 서비스가 일시적으로 응답하지 못했습니다. 잠시 후 다시 시도하거나 정기점검 예시를 이용해 주세요.');
      if (upstream.status === 404) return error(502, '설정된 Gemini 모델을 찾지 못했습니다. 운영자가 모델 설정을 확인해야 합니다.');
      if (!upstream.ok) return error(502, 'Gemini 모델 설정 또는 키 권한을 확인해 주세요.');
      return json(200, { plan:alignPlanWithInput(readPlan(await limitedJson(upstream.body, 65536)), inputs) });
    } catch (cause) {
      if (cause.name === 'TimeoutError' || cause.name === 'AbortError') return error(504, 'Gemini 응답 시간이 초과됐습니다. 잠시 후 다시 시도하거나 정기점검 예시를 이용해 주세요.');
      if (cause.message === 'Incomplete response') return error(502, 'Gemini 설계가 끝까지 생성되지 않았습니다. 다시 시도해 주세요.');
      return error(502, 'Gemini의 설계 형식을 확인하지 못했습니다. 다시 시도해 주세요.');
    }
  }
};



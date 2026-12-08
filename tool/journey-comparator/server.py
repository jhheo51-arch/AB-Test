"""Local preview and Gemini design endpoint for the journey comparison prototype."""

import argparse
from functools import partial
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import re
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent
MODEL = 'gemini-3.1-flash-lite'
STATIC = {
    '/': ('index.html', 'text/html'),
    '/style.css': ('style.css', 'text/css'),
    '/PretendardVariable.woff2': ('PretendardVariable.woff2', 'font/woff2'),
    '/Pretendard-LICENSE.txt': ('Pretendard-LICENSE.txt', 'text/plain'),
    '/favicon-ab.svg': ('favicon-ab.svg', 'image/svg+xml'),
    '/case-runs.json': ('case-runs.json', 'application/json'),
    '/journey-demo.mp4': ('journey-demo.mp4', 'video/mp4'),
    '/journey-demo.vtt': ('journey-demo.vtt', 'text/vtt'),
    '/favicon.png': ('favicon.png', 'image/png'),
    '/fox.webp': ('fox.webp', 'image/webp'),
    '/ab-journey-lab.png': ('ab-journey-lab.png', 'image/png'),
    '/pdfmake-0.2.23.min.js': ('pdfmake-0.2.23.min.js', 'text/javascript'),
    '/JourneyPlanRegular.ttf': ('JourneyPlanRegular.ttf', 'font/ttf'),
    '/pdfmake-LICENSE.txt': ('pdfmake-LICENSE.txt', 'text/plain'),
    '/app.js': ('app.js', 'text/javascript'),
    '/portfolio.js': ('portfolio.js', 'text/javascript'),
    '/backup.js': ('backup.js', 'text/javascript'),
    '/excel-export.js': ('excel-export.js', 'text/javascript'),
    '/execution-template.json': ('execution-template.json', 'application/json'),
    '/csv-import.js': ('csv-import.js', 'text/javascript'),
    '/aggregate-template.csv': ('aggregate-template.csv', 'text/csv'),
    '/aggregate-routine-example.csv': ('aggregate-routine-example.csv', 'text/csv'),
    '/verification.json': ('verification.json', 'application/json'),
    '/cases.json': ('cases.json', 'application/json'),
}
TEXT = {'type': 'string'}
STEPS = {'type': 'array', 'items': TEXT, 'minItems': 4, 'maxItems': 4}
FIELDS = {
    'hypothesis': TEXT, 'a': STEPS, 'b': STEPS, 'assignment': TEXT,
    'metric': TEXT, 'stopping': TEXT,
    'data': {'type': 'array', 'items': TEXT, 'minItems': 1, 'maxItems': 6},
}
SENSITIVE = re.compile(r'@|https?://|AIza[\w-]{20,}|sk-(?:proj-)?[\w-]{16,}|(?<!\d)01[016789][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<!\d)\d{6}-\d{7}(?!\d)', re.I)


def align_plan_with_input(plan, inputs):
    request = ' '.join(inputs.get(name, '') for name in ('situation', 'a', 'b'))
    if not all(word in request for word in ('예약', '재안내')):
        return plan
    observation = re.search(r'(?:배정\s*후\s*|마지막\s*(?:배정\s*)?고객(?:까지|의)?\s*)?(\d{1,3})일(?:\s*동안)?\s*관측|관측\s*기간(?:은|:)?\s*(\d{1,3})일', request)
    days = int(observation.group(1) or observation.group(2)) if observation else 28
    duration = days if 0 < days <= 365 else 28
    assumption = '' if observation else f' {duration}일은 예시 기본값이며 실험 전에 확정해야 합니다.'
    first = inputs.get('a') or re.search(r'A안(?:은|:)?\s*(.*?)(?=B안|$)', request, re.S)
    second = inputs.get('b') or re.search(r'B안(?:은|:)?\s*(.*?)(?=각 안|목표|$)', request, re.S)
    lanes = [first if isinstance(first, str) else first.group(1) if first else '',
             second if isinstance(second, str) else second.group(1) if second else '']
    for lane, source, pattern, label in zip(('a', 'b'), lanes, (r'다음 날|익일|1일', r'이틀 뒤|2일'), ('다음 날', '이틀 뒤')):
        timing = label if re.search(pattern, source) else '입력한 시점'
        plan[lane] = [
            '고객을 배정합니다. 첫 안내 발송 시점은 실행 전 확인이 필요합니다.',
            f'첫 안내 후 {timing}까지 기다립니다.',
            '예약 미완료와 수신 동의를 확인하고 이미 예약했거나 철회한 고객은 제외합니다.',
            f'해당 고객에게만 {timing} 재안내를 발송합니다.',
        ]
    plan['data'] = [
        '배정 명부: A/B별 고유 고객 수와 고객별 배정 시각',
        f'예약 사건 기록: 고객별 배정 후 {duration}일 안의 예약 완료 여부와 고유 달성 인원',
        '수신 동의 이력: 같은 기간의 A/B별 고유 수신 철회 인원',
        '발송 기록: 첫 안내와 재안내 시각 및 실제 발송 여부',
    ]
    plan['metric'] = f'목표 지표: 배정 후 {duration}일 이내 정기점검 예약 완료율 / 보호 지표: 배정 후 {duration}일 이내 수신 철회율'
    plan['stopping'] = f'사전에 정한 A/B별 표본 수에 도달하고 마지막 배정 고객의 배정 후 {duration}일 관측이 끝나면 결과를 비교합니다.{assumption}'
    return plan


def design(inputs, key):
    instruction = (
        '공개 또는 가상 CRM A/B 실험을 한국어로 설계합니다. 상황에 A안과 B안이 함께 적혔다면 거기서 분리합니다. a와 b에 각각 시작, 대기, '
        '조건 확인, 다음 행동 순서로 한 문장씩 씁니다. 두 안의 차이를 가설에 설명합니다. '
        '고객 단위 무작위 배정, 지표와 보호 지표, 사전 표본과 관측 완료 기준을 제안합니다. 예약 재안내에서는 예약 미완료와 수신 동의를 확인하고 예약한 고객은 제외합니다. 정기점검 서비스 미완료를 예약 미완료 대신 쓰지 않습니다. 첫 안내가 명시되지 않으면 발송을 가정하지 말고 확인 필요로 표시합니다. '
        'data에는 “기록 이름: 가져올 집계와 집계 방법” 형태로 A/B별 배정 인원과 목표 달성 인원을 각각 별도 항목으로 안내합니다. '
        '배정 명부와 캠페인에 맞는 예약·구매 등 기록을 구분하고, 고객별 배정 시각부터 같은 관측 기간에 고객을 한 번만 세도록 안내합니다. 최초 노출이나 발송 시각부터 관측한다고 쓰지 않습니다. '
        '정해지지 않은 값은 확인 필요로 표시하고, 사용자 입력에 없는 발송과 기존 결과, 성과 수치, 승자를 만들지 마세요. '
        '진행을 도울 짧은 계획만 작성합니다.'
    )
    payload = {
        'systemInstruction': {'parts': [{'text': instruction}]},
        'contents': [{'parts': [{'text': json.dumps(inputs, ensure_ascii=False)}]}],
        'generationConfig': {
            'responseMimeType': 'application/json',
            'responseJsonSchema': {'type': 'object', 'properties': FIELDS, 'required': list(FIELDS), 'additionalProperties': False},
            'maxOutputTokens': 1500,
        },
    }
    request = urllib.request.Request(
        f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent',
        data=json.dumps(payload, ensure_ascii=False).encode(),
        headers={'x-goog-api-key': key, 'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        result = json.loads(response.read(65537))
    candidate = result['candidates'][0]
    if candidate.get('finishReason') != 'STOP':
        raise ValueError('Incomplete result')
    plan = json.loads(''.join(p['text'] for p in candidate['content']['parts'] if not p.get('thought')))
    if not isinstance(plan, dict) or set(plan) != set(FIELDS):
        raise ValueError('Unexpected fields')
    for name, schema in FIELDS.items():
        value = plan[name]
        if schema['type'] == 'array':
            if not isinstance(value, list) or not schema['minItems'] <= len(value) <= schema['maxItems']:
                raise ValueError('Invalid list')
            items = value
        else:
            items = [value]
        if any(not isinstance(item, str) or not 1 <= len(item.strip()) <= 700 for item in items):
            raise ValueError('Invalid text')
    return align_plan_with_input(plan, inputs)


class Handler(BaseHTTPRequestHandler):
    def __init__(self, *args, key, **kwargs):
        self.key = key
        super().__init__(*args, **kwargs)

    @property
    def host(self):
        return f'127.0.0.1:{self.server.server_port}'

    def send(self, status, data, content_type='application/json'):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', content_type + '; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get('Host') != self.host:
            return self.send(403, {'message': '로컬 주소를 확인해 주세요.'})
        if self.path == '/api/status':
            return self.send(200, {'configured': bool(self.key)})
        asset_path = self.path.partition('?')[0]
        if asset_path not in STATIC:
            return self.send(404, {'message': '페이지를 찾을 수 없습니다.'})
        name, mime = STATIC[asset_path]
        data = (ROOT / name).read_bytes()
        if mime == 'video/mp4':
            start, end, status = 0, len(data) - 1, 200
            requested = self.headers.get('Range')
            if requested:
                match = re.fullmatch(r'bytes=(\d*)-(\d*)', requested)
                if not match or not any(match.groups()):
                    return self.send(416, {'message': '지원하지 않는 영상 범위입니다.'})
                first, last = match.groups()
                start = int(first) if first else max(0, len(data) - int(last))
                end = min(int(last), end) if first and last else end
                if start > end:
                    return self.send(416, {'message': '영상 범위를 벗어났습니다.'})
                status = 206
            self.send_response(status)
            self.send_header('Content-Type', mime)
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Length', str(end - start + 1))
            if status == 206:
                self.send_header('Content-Range', f'bytes {start}-{end}/{len(data)}')
            self.end_headers()
            self.wfile.write(data[start:end + 1])
            return
        self.send(200, data, mime)

    def do_POST(self):
        if self.headers.get('Host') != self.host or self.headers.get('Origin') != 'http://' + self.host:
            return self.send(403, {'message': '작업실 화면에서 다시 요청해 주세요.'})
        if self.path != '/api/design':
            return self.send(404, {'message': '요청 경로를 찾을 수 없습니다.'})
        if not self.key:
            return self.send(503, {'message': 'Gemini 키를 서버에 연결해 주세요.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 12000 or self.headers.get_content_type() != 'application/json':
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict) or set(body) != {'situation', 'a', 'b', 'confirmed'} or body['confirmed'] is not True:
                raise ValueError()
            limits = {'situation': 1800, 'a': 500, 'b': 500}
            inputs = {}
            for field, limit in limits.items():
                value = body[field]
                if not isinstance(value, str) or len(value) > limit or SENSITIVE.search(value):
                    raise ValueError()
                inputs[field] = value.strip()
            if not inputs['situation']:
                raise ValueError()
        except (ValueError, UnicodeError):
            return self.send(400, {'message': '공개 또는 가상 상황을 적어 주세요. 연락처, 키, 링크는 빼 주세요.'})
        try:
            self.send(200, {'plan': design(inputs, self.key)})
        except urllib.error.HTTPError as error:
            message = 'Gemini 사용 한도를 확인해 주세요.' if error.code == 429 else 'Gemini 모델 설정 또는 키 권한을 확인해 주세요.'
            self.send(502, {'message': message})
        except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError):
            self.send(502, {'message': 'Gemini의 설계 응답을 확인하지 못했습니다. 다시 시도해 주세요.'})


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8780)
    args = parser.parse_args()
    with HTTPServer(('127.0.0.1', args.port), partial(Handler, key=os.environ.get('GEMINI_API_KEY', '').strip())) as server:
        print(f'AB_LOCAL_URL=http://127.0.0.1:{server.server_port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

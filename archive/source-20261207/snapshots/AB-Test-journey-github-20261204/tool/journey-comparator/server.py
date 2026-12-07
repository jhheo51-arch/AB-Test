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
    '/app.js': ('app.js', 'text/javascript'),
    '/PretendardVariable.woff2': ('../app/fonts/PretendardVariable.woff2', 'font/woff2'),
    '/Pretendard-LICENSE.txt': ('../app/fonts/LICENSE.txt', 'text/plain'),
}
TEXT = {'type': 'string'}
STEPS = {'type': 'array', 'items': TEXT, 'minItems': 4, 'maxItems': 4}
FIELDS = {
    'hypothesis': TEXT, 'a': STEPS, 'b': STEPS, 'reasons': STEPS, 'assignment': TEXT,
    'metric': TEXT, 'targetSampleSize': TEXT, 'observationWindow': TEXT,
    'data': {'type': 'array', 'items': TEXT, 'minItems': 1, 'maxItems': 6},
}
STOPPING_LABELS = {'targetSampleSize': '목표 표본 수', 'observationWindow': '관측 기간'}
SENSITIVE = re.compile(r'@|https?://|AIza[\w-]{20,}|sk-(?:proj-)?[\w-]{16,}|(?<!\d)01[016789][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<!\d)\d{6}-\d{7}(?!\d)', re.I)


def design(inputs, key):
    instruction = (
        '공개 또는 가상 CRM A/B 실험을 한국어로 설계합니다. 상황에 A안과 B안이 함께 적혔다면 거기서 분리합니다. a와 b에 각각 시작, 대기, '
        '조건 확인, 다음 행동 순서로 한 문장씩 씁니다. 가설에는 바뀌는 조건과 측정할 목표 행동을 씁니다. '
        '같은 단계는 A안과 B안에 같은 문장으로 씁니다. reasons는 같은 단계 순서로 쓰고, 차이가 있는 경우 '
        '어떤 설정 또는 조건 때문에 달라지는지 짧은 한 문장으로 설명합니다. 같은 단계에는 빈 문자열을 넣습니다. '
        '고객 단위 무작위 배정, 원천 기록으로 확인할 목표 지표와 보호 지표, 필요한 최소 기록을 제안합니다. '
        '입력에 targetSampleSize 또는 observationWindow 필드가 있으면 그 값을 그대로 사용하고, 빈 값은 빈 문자열로 유지합니다. 해당 필드가 없다면 다음 발췌 규칙을 적용합니다. '
        'targetSampleSize는 사용자가 정한 목표 표본 수, observationWindow는 사용자가 정한 관측 기간을 입력에서 그대로 발췌합니다. '
        '각 값에는 단위와 적용 범위, 기간의 시작 기준을 입력에 적힌 표현 그대로 포함합니다. '
        '예를 들어 “목표 표본 수는 A안과 B안 각각 640명입니다”에서 “A안과 B안 각각 640명”을 반환합니다. '
        '항목별로 명시한 값이 없으면 빈 문자열을 반환합니다. 숫자를 계산하거나 추천하지 마세요. '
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
        if any(not isinstance(item, str) or len(item.strip()) > 700 or
               (name != 'reasons' and name not in STOPPING_LABELS and not item.strip()) for item in items):
            raise ValueError('Invalid text')
    stopping = []
    for name, label in STOPPING_LABELS.items():
        value = plan.pop(name).strip()
        if name in inputs:
            value = inputs[name]
        elif not any(value in inputs[field] for field in ('situation', 'a', 'b')):
            value = ''
        stopping.append(f'{label} | {value or "사전 확정 필요"}')
    stopping.append('실험 시작 전에 두 기준을 확정합니다. 목표 표본 수에 도달하고 마지막 배정 고객의 관측 기간이 끝나면 비교합니다.')
    plan['stopping'] = '\n'.join(stopping)
    return plan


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
        if content_type.startswith('text/') or content_type == 'application/json':
            content_type += '; charset=utf-8'
        self.send_header('Content-Type', content_type)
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
        if self.path not in STATIC:
            return self.send(404, {'message': '페이지를 찾을 수 없습니다.'})
        name, mime = STATIC[self.path]
        self.send(200, (ROOT / name).read_bytes(), mime)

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
            required = {'situation', 'a', 'b', 'confirmed'}
            if not isinstance(body, dict) or not required <= set(body) <= required | set(STOPPING_LABELS) or body['confirmed'] is not True:
                raise ValueError()
            limits = {'situation': 1800, 'a': 500, 'b': 500, 'targetSampleSize': 120, 'observationWindow': 120}
            inputs = {}
            for field, limit in limits.items():
                if field not in body:
                    continue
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

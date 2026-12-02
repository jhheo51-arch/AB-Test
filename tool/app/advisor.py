"""Gemini advice for a fixed public example. Browser data is outside this contract."""
from http.client import HTTPException, HTTPSConnection
from pathlib import Path
import json
import os
import threading


MODEL = 'gemini-3.1-flash-lite'
LOCK = threading.Lock()
TASKS = {
    'design': '정기점검 안내를 비교할 실험을 설계해 주세요. 가설, 무작위 배정, 주지표와 보호 지표, 관측 종료 기준을 제안하세요.',
    'explain': '관측 방문율이 더 높아도 확대를 보류하는 이유를 설명해 주세요. 지표와 운영 조건을 구분하세요.',
    'follow_up': '확대 판단을 다시 검토하기 위한 확인이나 후속 실험을 제안해 주세요. 먼저 확인할 일부터 제시하세요.',
}
CASE = Path(__file__).resolve().parent / 'examples/projects/routine-service-original-hold.json'
SCHEMA = {
    'type': 'object',
    'properties': {
        'answer': {'type': 'string'},
        'next_steps': {'type': 'array', 'items': {'type': 'string'}, 'minItems': 1, 'maxItems': 3},
    },
    'required': ['answer', 'next_steps'],
    'additionalProperties': False,
}


class AdvisorError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


def request_advice(body):
    if (not isinstance(body, dict) or set(body) != {'task', 'confirmed'}
            or body['confirmed'] is not True or type(body['task']) is not str or body['task'] not in TASKS):
        raise AdvisorError(400, 'ADVICE_PAYLOAD_REJECTED', '공개 가상 사례의 질문을 고르고 전송을 확인해 주세요.')
    key = os.environ.get('GEMINI_API_KEY', '').strip()
    if not key:
        raise AdvisorError(503, 'GEMINI_NOT_CONFIGURED', 'Gemini 연결 설정이 필요합니다. 무료 프로젝트 키를 실행 환경에 설정해 주세요.')
    if not LOCK.acquire(blocking=False):
        raise AdvisorError(429, 'ADVICE_BUSY', '다른 상담 요청을 처리하고 있습니다.')
    try:
        return generate_answer(key, body['task'])
    finally:
        LOCK.release()


def generate_answer(key, task):
    try:
        case = json.loads(CASE.read_text(encoding='utf-8'))['rollout']
        facts = {'input': case['input'], 'decision': case['decision'], 'reasons': case['reasons']}
    except (OSError, ValueError, KeyError, TypeError):
        raise AdvisorError(503, 'ADVICE_CASE_UNAVAILABLE', '공개 가상 사례 파일을 읽을 수 없습니다.') from None
    prompt = (
        '한국어 A/B 테스트 상담 도우미입니다. 아래 사례는 공개 가상 정기점검 안내입니다. '
        'A군은 관리 필요성, B군은 예약 편의를 강조했습니다. 관측 기간은 배정 후 28일입니다. '
        '앱 판정과 수치를 바꾸거나 없는 결과, 표본 수, 인과관계, 승인 여부를 만들지 마세요. '
        '후속 실험은 제안임을 밝히고, 기존 실험의 종료 규칙을 결과에 맞춰 바꾸도록 제안하지 마세요. '
        '답은 두세 문장, 다음 확인은 짧은 목록으로 작성하세요.\n'
        + TASKS[task] + '\n공개 가상 사례: ' + json.dumps(facts, ensure_ascii=False)
    )
    payload = json.dumps({
        'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
        'generationConfig': {'responseMimeType': 'application/json', 'responseJsonSchema': SCHEMA, 'maxOutputTokens': 800},
    }, ensure_ascii=False).encode('utf-8')
    connection = HTTPSConnection('generativelanguage.googleapis.com', timeout=20)
    try:
        connection.request('POST', f'/v1beta/models/{MODEL}:generateContent', body=payload,
                           headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
        response = connection.getresponse()
        if response.status in (401, 403):
            raise AdvisorError(502, 'GEMINI_AUTH_FAILED', 'Gemini 인증 또는 프로젝트의 모델 접근 권한을 확인해 주세요.')
        if response.status == 429:
            raise AdvisorError(429, 'GEMINI_QUOTA', 'Gemini 프로젝트의 무료 사용 한도나 요청 간격을 확인해 주세요.')
        if response.status != 200:
            raise AdvisorError(502, 'GEMINI_REQUEST_FAILED', 'Gemini 요청이 실패했습니다. 모델 접근과 서비스 상태를 확인해 주세요.')
        raw = response.read(65537)
        if len(raw) > 65536:
            raise ValueError('Gemini response too large')
        candidate = json.loads(raw)['candidates'][0]
        if candidate.get('finishReason') != 'STOP':
            raise ValueError('Gemini response did not finish')
        answer = json.loads(''.join(part['text'] for part in candidate['content']['parts'] if not part.get('thought')))
        return validate_answer(answer)
    except TimeoutError:
        raise AdvisorError(504, 'GEMINI_TIMEOUT', 'Gemini 응답 시간이 초과됐습니다.') from None
    except (OSError, HTTPException):
        raise AdvisorError(502, 'GEMINI_CONNECTION_FAILED', 'Gemini 서버에 연결하지 못했습니다.') from None
    except (ValueError, TypeError, KeyError, IndexError, AttributeError):
        raise AdvisorError(502, 'GEMINI_RESPONSE_INVALID', 'Gemini가 사용할 수 있는 상담 답변을 반환하지 않았습니다.') from None
    finally:
        connection.close()


def validate_answer(answer):
    if not isinstance(answer, dict) or set(answer) != {'answer', 'next_steps'}:
        raise ValueError('Unexpected advisor fields')
    summary, steps = answer['answer'], answer['next_steps']
    if (not isinstance(summary, str) or not 1 <= len(summary.strip()) <= 800
            or not isinstance(steps, list) or not 1 <= len(steps) <= 3
            or any(not isinstance(step, str) or not 1 <= len(step.strip()) <= 300 for step in steps)):
        raise ValueError('Invalid advisor answer')
    return {'answer': summary.strip(), 'next_steps': [step.strip() for step in steps]}

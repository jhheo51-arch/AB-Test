"""Gemini advice for a fixed public example. Browser data is outside this contract."""
from http.client import HTTPException, HTTPSConnection
from pathlib import Path
import json
import os
import re
import threading


MODEL = 'gemini-3.1-flash-lite'
LOCK = threading.Lock()
QUESTION_LIMIT = 500
CASE_STOP = '이 가상 정기점검 사례에서는 사전에 정한 표본 수에 도달하고 마지막 배정 고객의 28일 관측이 끝나면 실험을 종료합니다.'
CASE_STOP_CHECKS = (
    '사전에 정한 목표 표본 수와 실제 배정 인원을 비교하세요.',
    '마지막으로 배정된 고객의 28일 관측이 끝났는지 확인하세요.',
    '중간에 전환율이 비슷해 보여도 사전에 정한 종료 기준을 따르세요.',
)
# Basic checks catch common accidental pastes before any external request.
PERSONAL_OR_SECRET = re.compile(r'@|https?://|AIza[\w-]{20,}|sk-(?:proj-)?[\w-]{16,}|(?<!\d)01[016789][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<!\d)\d{6}-\d{7}(?!\d)', re.I)
TASKS = {
    'design': '새 실험을 설계하세요. hypothesis는 방문 완료율에 대한 검증 가설, randomization은 고객 단위 무작위 A/B 배정이며 분모에 수신 여부와 무관하게 각 군에 배정된 모든 고객을 포함합니다. metrics는 배정 후 방문 완료율을 주지표로, 수신 철회율을 보호 지표로 정의합니다. stopping_rule은 사전 표본 목표에 도달하고 마지막 배정 고객의 28일 관측이 끝날 때 종료합니다. 표본 수 계산에 필요한 입력을 설명하고 임의로 정하지 마세요.',
    'explain': '확대 보류 근거를 설명하세요. goal은 방문 완료율 차이의 보정 신뢰구간 하한이 최소 개선폭보다 낮다는 뜻입니다. guardrail은 수신 철회율 차이의 신뢰구간 상한이 허용 상한보다 높다는 뜻입니다. operations는 센터 수용량과 비용 확인 후 재검토한다는 뜻입니다. 각 항목에는 그 조건이 확대 판단에 어떤 영향을 주는지 쓰세요. 숫자는 화면에서 도구가 표시하므로 답변에 숫자를 쓰지 마세요. 관측 차이가 더 높다는 사실과 최소 기준 충족의 근거를 구분하세요.',
    'follow_up': '확대 판단을 다시 검토하기 위한 확인이나 후속 실험을 제안해 주세요. 먼저 확인할 일부터 제시하세요.',
    'custom': '사용자가 직접 입력한 A/B 테스트 질문에 답하세요. 공개 가상 사례의 수치를 인용할 때는 주어진 근거를 사용하세요. 주제가 A/B 테스트 범위를 벗어나면 그 범위에서 다시 질문하도록 안내하세요.',
}
CASE = Path(__file__).resolve().parent / 'examples/projects/routine-service-original-hold.json'
FIELDS = {
    'design': ('hypothesis', 'randomization', 'metrics', 'stopping_rule'),
    'explain': ('goal', 'guardrail', 'operations'),
    'follow_up': ('answer', 'next_steps'),
    'custom': ('answer', 'next_steps'),
}
CASE_DESCRIPTION = ('공개 가상 정기점검 안내 사례입니다. A군은 차량 관리 필요성을, '
                    'B군은 예약 편의를 강조합니다. 관측 기간은 배정 후 28일입니다.')


def is_case_stopping_question(task, question):
    if task != 'custom' or not re.search(r'종료|끝(?:내|낼|나)|중단|멈추|멈출', question):
        return False
    return bool(re.search(r'이 사례|정기점검|전환율.*비슷|비슷.*전환율', question))


def response_schema(task, case_stopping=False):
    fields = FIELDS[task]
    properties = {field: {'type': 'string'} for field in fields}
    if 'next_steps' in fields:
        properties['next_steps'] = {'type': 'array', 'items': {'type': 'string'}, 'minItems': 1, 'maxItems': 3}
    if case_stopping:
        properties['answer']['enum'] = [CASE_STOP]
        properties['next_steps']['items']['enum'] = list(CASE_STOP_CHECKS)
    return {'type': 'object', 'properties': properties, 'required': list(fields), 'additionalProperties': False}


class AdvisorError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


def request_advice(body):
    message = '질문을 고르거나 직접 입력한 뒤 전송을 확인해 주세요.'
    if not isinstance(body, dict) or body.get('confirmed') is not True:
        raise AdvisorError(400, 'ADVICE_PAYLOAD_REJECTED', message)
    task = body.get('task')
    if not isinstance(task, str) or task not in TASKS:
        raise AdvisorError(400, 'ADVICE_PAYLOAD_REJECTED', message)
    question = ''
    if task == 'custom':
        if set(body) != {'task', 'confirmed', 'question'} or not isinstance(body['question'], str):
            raise AdvisorError(400, 'ADVICE_PAYLOAD_REJECTED', message)
        question = body['question'].strip()
        if not 1 <= len(question) <= QUESTION_LIMIT:
            raise AdvisorError(400, 'ADVICE_QUESTION_LENGTH', '질문을 500자 이내로 입력해 주세요.')
        if PERSONAL_OR_SECRET.search(question):
            raise AdvisorError(400, 'ADVICE_SENSITIVE_TEXT', '질문에서 링크, 연락처, 키로 보이는 내용을 빼고 다시 입력해 주세요.')
    elif set(body) != {'task', 'confirmed'}:
        raise AdvisorError(400, 'ADVICE_PAYLOAD_REJECTED', message)
    key = os.environ.get('GEMINI_API_KEY', '').strip()
    if not key:
        raise AdvisorError(503, 'GEMINI_NOT_CONFIGURED', 'Gemini 연결 설정이 필요합니다. 무료 프로젝트 키를 실행 환경에 설정해 주세요.')
    if not LOCK.acquire(blocking=False):
        raise AdvisorError(429, 'ADVICE_BUSY', '다른 상담 요청을 처리하고 있습니다.')
    try:
        return generate_answer(key, task, question)
    finally:
        LOCK.release()


def generate_answer(key, task, question=''):
    context = CASE_DESCRIPTION
    case_stopping = is_case_stopping_question(task, question)
    if task != 'design':
        try:
            case = json.loads(CASE.read_text(encoding='utf-8'))['rollout']
            facts = {'decision': case['decision'], 'reasons': case['reasons']}
            context += '\n공개 사례의 도구 판정: ' + json.dumps(facts, ensure_ascii=False)
        except (OSError, ValueError, KeyError, TypeError):
            raise AdvisorError(503, 'ADVICE_CASE_UNAVAILABLE', '공개 가상 사례 파일을 읽을 수 없습니다.') from None
    prompt = (
        '한국어 A/B 테스트 상담입니다. 기존 판정이나 수치를 바꾸거나, 없는 결과와 승인 여부를 만들지 마세요. '
        'MDE는 실험 전에 표본 수를 설계할 때 사용하는 최소 검출 효과이며 실험 종료 조건으로 쓰지 않습니다. '
        '전환율이 비슷해 보여도 결과를 보고 종료 기준을 바꾸도록 제안하지 마세요. 각 항목은 짧게 작성하세요.\n'
        + TASKS[task] + '\n' + context
    )
    if case_stopping:
        prompt += '\n이 질문에는 공개 가상 정기점검 사례의 고정 종료 기준을 안내하세요. ' + CASE_STOP
    parts = [{'text': prompt}]
    if question:
        parts.append({'text': '사용자 질문: ' + question})
    payload = json.dumps({
        'contents': [{'role': 'user', 'parts': parts}],
        'generationConfig': {'responseMimeType': 'application/json', 'responseJsonSchema': response_schema(task, case_stopping), 'maxOutputTokens': 1400},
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
        return validate_answer(answer, task, case_stopping)
    except TimeoutError:
        raise AdvisorError(504, 'GEMINI_TIMEOUT', 'Gemini 응답 시간이 초과됐습니다.') from None
    except (OSError, HTTPException):
        raise AdvisorError(502, 'GEMINI_CONNECTION_FAILED', 'Gemini 서버에 연결하지 못했습니다.') from None
    except (ValueError, TypeError, KeyError, IndexError, AttributeError):
        raise AdvisorError(502, 'GEMINI_RESPONSE_INVALID', 'Gemini가 사용할 수 있는 상담 답변을 반환하지 않았습니다.') from None
    finally:
        connection.close()


def validate_answer(answer, task, case_stopping=False):
    if not isinstance(answer, dict) or set(answer) != set(FIELDS[task]):
        raise ValueError('Unexpected advisor fields')
    def clean(text, limit=800):
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= limit:
            raise ValueError('Invalid advisor answer')
        if task == 'explain' and any(char.isdigit() for char in text):
            raise ValueError('The UI supplies authoritative comparison values')
        return text.strip()
    if 'next_steps' in FIELDS[task]:
        steps = answer['next_steps']
        if not isinstance(steps, list) or not 1 <= len(steps) <= 3:
            raise ValueError('Invalid next steps')
        summary = clean(answer['answer'])
        steps = [clean(step, 300) for step in steps]
        if case_stopping and (summary != CASE_STOP or any(step not in CASE_STOP_CHECKS for step in steps)):
            raise ValueError('Invalid case stopping rule or checks')
        return {'answer': summary, 'next_steps': steps}
    return {field: clean(answer[field]) for field in FIELDS[task]}

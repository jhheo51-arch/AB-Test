"""Check the advice UI and HTTP contract with a simulated upstream response."""
from http.client import HTTPConnection
from pathlib import Path
import json
import os
import sys
import threading
from unittest.mock import Mock, patch

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import advisor
from server import AppServer, Handler


def check_advice():
    api = AppServer(('127.0.0.1', 0), Handler, None, 'mira')
    base = f'http://127.0.0.1:{api.server_port}'
    worker = threading.Thread(target=api.serve_forever, daemon=True)
    worker.start()

    def request(path, body=None, origin=base):
        client = HTTPConnection('127.0.0.1', api.server_port, timeout=6)
        try:
            client.request('GET' if body is None else 'POST', path,
                           None if body is None else json.dumps(body),
                           {'Origin': origin, 'Content-Type': 'application/json'})
            response = client.getresponse()
            return response.status, json.loads(response.read())
        finally:
            client.close()

    upstream = Mock()
    answer = {'answer': '검사용 응답입니다.', 'next_steps': ['센터 수용량을 확인하세요.']}
    design = dict(zip(advisor.FIELDS['design'], (
        '예약 편의를 강조하면 방문율이 높아질 것이다.', '고객을 무작위로 A/B에 나눕니다.',
        '방문 완료율과 수신 철회율을 확인합니다.', '대상 고객의 28일 관측을 마친 뒤 종료합니다.',
    )))
    explanation = dict(zip(advisor.FIELDS['explain'], (
        '보정 신뢰구간 하한이 최소 개선폭보다 낮습니다.', '신뢰구간 상한이 허용 상한보다 높습니다.',
        '센터 수용량과 비용이 미확인입니다.',
    )))

    def fake_answer(value, finish='STOP'):
        upstream.getresponse.return_value.read.return_value = json.dumps({'candidates': [{
            'finishReason': finish, 'content': {'parts': [{'text': json.dumps(value, ensure_ascii=False)}]},
        }]}).encode('utf-8')
        upstream.getresponse.return_value.status = 200

    fake_answer(answer)
    try:
        with patch.object(advisor, 'HTTPSConnection', return_value=upstream) as connection, sync_playwright() as browser_tools:
            browser = browser_tools.chromium.launch(channel='chrome')
            page = browser.new_page(viewport={'width': 375, 'height': 812})
            with patch.dict(os.environ, {'GEMINI_API_KEY': ''}):
                assert request('/api/advice/status') == (200, {'configured': False, 'model': advisor.MODEL, 'natural_question': True})
                assert request('/api/advice', {'task': 'design', 'confirmed': True})[0] == 503
                page.goto(base)
                page.locator('#advisor-tab').click()
                expect(page.locator('#advisor-tab')).to_have_attribute('aria-current', 'page')
                expect(page.locator('#advisor-heading')).to_be_focused()
                expect(page.locator('#advisor-status')).to_contain_text('Gemini 미연결')
                expect(page.locator('#advisor-send')).to_be_disabled()
                page.locator('nav [data-view="input"]').click()
                expect(page.locator('#advisor-view')).to_be_hidden()
            assert connection.call_count == 0
            with patch.dict(os.environ, {'GEMINI_API_KEY': 'SYNTHETIC_TEST_KEY'}):
                assert request('/api/advice', {'task': 'design', 'confirmed': False})[0] == 400
                assert request('/api/advice', {'task': 'text', 'confirmed': True})[0] == 400
                assert request('/api/advice', {'task': 'design', 'confirmed': True, 'csv': 'PRIVATE_ROW'})[0] == 400
                assert request('/api/advice', {'task': 'design', 'confirmed': True}, origin='http://example.invalid')[0] == 403
                assert connection.call_count == 0
                page.locator('#rollout-example').click()
                expect(page.locator('#rollout-decision')).to_have_text('확대 보류')
                page.locator('#rollout-feedback [data-view="advisor"]').click()
                expect(page.locator('#advisor-send')).to_be_disabled()
                expect(page.locator('#advisor-consent')).to_be_enabled()
                fake_answer(design)
                page.locator('#advisor-consent').check()
                page.locator('#advisor-send').click()
                expect(page.locator('#advisor-answer dt')).to_have_text(['가설', '무작위 배정', '지표', '종료 기준'])
                expect(page.locator('#advisor-answer dd')).to_have_text(list(design.values()))
                expect(page.locator('#advisor-basis')).to_be_hidden()
                design_prompt = json.loads(upstream.request.call_args.kwargs['body'])['contents'][0]['parts'][0]['text']
                assert '공개 사례의 도구 판정' not in design_prompt and '센터 수용량 미확인' not in design_prompt
                fake_answer(explanation)
                page.locator('#advisor-task').select_option('explain')
                page.locator('#advisor-consent').check()
                page.locator('#advisor-send').click()
                expect(page.locator('#advisor-answer dd')).to_have_text(list(explanation.values()))
                for index, evidence in enumerate(('+0.286%p / 최소 개선폭 +0.500%p', '+0.265%p / 허용 상한 +0.200%p')):
                    expect(page.locator('#advisor-basis li').nth(index)).to_contain_text(evidence)
                expect(page.locator('#advisor-send')).to_be_disabled()
                assert connection.call_count == 2
                args, kwargs = upstream.request.call_args
                assert args == ('POST', f'/v1beta/models/{advisor.MODEL}:generateContent')
                assert kwargs['headers']['x-goog-api-key'] == 'SYNTHETIC_TEST_KEY'
                body = json.loads(kwargs['body'])
                assert set(body) == {'contents', 'generationConfig'}
                prompt = body['contents'][0]['parts'][0]['text']
                assert advisor.TASKS['explain'] in prompt and '센터 수용량 미확인' in prompt
                assert 'PRIVATE_ROW' not in prompt and 'SYNTHETIC_TEST_KEY' not in prompt
                for text, code in (('가' * 501, 'ADVICE_QUESTION_LENGTH'), ('example@example.test로 결과를 보내 줘', 'ADVICE_SENSITIVE_TEXT')):
                    assert request('/api/advice', {'task': 'custom', 'question': text, 'confirmed': True})[1]['error'] == code
                assert connection.call_count == 2
                stopping_answer = {'answer': advisor.CASE_STOP, 'next_steps': list(advisor.CASE_STOP_CHECKS)}
                fake_answer(stopping_answer)
                page.locator('#advisor-consent').check()
                question = '두 그룹의 전환율이 비슷하면 실험을 언제 끝내야 해?'
                page.locator('#advisor-question').fill(question)
                expect(page.locator('#advisor-send')).to_be_disabled()
                expect(page.locator('#advisor-basis')).to_be_hidden()
                page.locator('#advisor-consent').check()
                page.locator('#advisor-send').click()
                expect(page.locator('#advisor-answer p')).to_have_text(stopping_answer['answer'])
                expect(page.locator('#advisor-answer li')).to_have_text(stopping_answer['next_steps'])
                custom_payload = json.loads(upstream.request.call_args.kwargs['body'])
                custom_parts = custom_payload['contents'][0]['parts']
                assert custom_parts[1] == {'text': '사용자 질문: ' + question}
                assert advisor.TASKS['custom'] in custom_parts[0]['text'] and connection.call_count == 3
                schema = custom_payload['generationConfig']['responseJsonSchema']['properties']
                assert schema['answer']['enum'] == [advisor.CASE_STOP]
                assert schema['next_steps']['items']['enum'] == list(advisor.CASE_STOP_CHECKS)
                assert not advisor.is_case_stopping_question('custom', 'MDE는 어떻게 정하나요?')
                fake_answer({**stopping_answer, 'next_steps': ['MDE 도달 여부를 종료 기준으로 점검하세요.']})
                assert request('/api/advice', {'task': 'custom', 'question': question, 'confirmed': True})[1]['error'] == 'GEMINI_RESPONSE_INVALID'
                assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
                fake_answer({**explanation, 'goal': '+0.999%p'})
                assert request('/api/advice', {'task': 'explain', 'confirmed': True})[1]['error'] == 'GEMINI_RESPONSE_INVALID'
                fake_answer({'hypothesis': '종료 기준 등 누락'})
                assert request('/api/advice', {'task': 'design', 'confirmed': True})[1]['error'] == 'GEMINI_RESPONSE_INVALID'
                upstream.getresponse.return_value.status = 429
                assert request('/api/advice', {'task': 'follow_up', 'confirmed': True})[1]['error'] == 'GEMINI_QUOTA'
                fake_answer({'answer': 'invalid', 'next_steps': []})
                assert request('/api/advice', {'task': 'follow_up', 'confirmed': True})[1]['error'] == 'GEMINI_RESPONSE_INVALID'
                fake_answer(answer)
                assert request('/api/advice', {'task': 'follow_up', 'confirmed': True})[0] == 200
            browser.close()
        print('PASS simulated Gemini handshake, presets, natural questions, consent, browser result and error recovery')
    finally:
        api.shutdown()
        api.server_close()
        worker.join(timeout=6)


if __name__ == '__main__':
    check_advice()

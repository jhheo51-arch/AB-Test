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
                assert request('/api/advice/status') == (200, {'configured': False, 'model': advisor.MODEL})
                assert request('/api/advice', {'task': 'design', 'confirmed': True})[0] == 503
                page.goto(base)
                page.locator('.rollout-paths [data-open-advisor]').click()
                expect(page.locator('#advisor-status')).to_contain_text('Gemini 미연결')
                expect(page.locator('#advisor-send')).to_be_disabled()
                page.locator('#advisor-close').click()
            assert connection.call_count == 0
            with patch.dict(os.environ, {'GEMINI_API_KEY': 'SYNTHETIC_TEST_KEY'}):
                assert request('/api/advice', {'task': 'design', 'confirmed': False})[0] == 400
                assert request('/api/advice', {'task': 'text', 'confirmed': True})[0] == 400
                assert request('/api/advice', {'task': 'design', 'confirmed': True, 'csv': 'PRIVATE_ROW'})[0] == 400
                assert request('/api/advice', {'task': 'design', 'confirmed': True}, origin='http://example.invalid')[0] == 403
                assert connection.call_count == 0
                page.locator('#rollout-example').click()
                expect(page.locator('#rollout-decision')).to_have_text('확대 보류')
                page.locator('#rollout-feedback [data-open-advisor]').click()
                expect(page.locator('#advisor-send')).to_be_disabled()
                page.locator('#advisor-task').select_option('explain')
                page.locator('#advisor-consent').check()
                page.locator('#advisor-send').click()
                expect(page.locator('#advisor-result p')).to_have_text(answer['answer'])
                expect(page.locator('#advisor-result li')).to_have_text(answer['next_steps'])
                expect(page.locator('#advisor-send')).to_be_disabled()
                assert connection.call_count == 1
                args, kwargs = upstream.request.call_args
                assert args == ('POST', f'/v1beta/models/{advisor.MODEL}:generateContent')
                assert kwargs['headers']['x-goog-api-key'] == 'SYNTHETIC_TEST_KEY'
                body = json.loads(kwargs['body'])
                assert set(body) == {'contents', 'generationConfig'}
                prompt = body['contents'][0]['parts'][0]['text']
                assert advisor.TASKS['explain'] in prompt and '센터 수용량 미확인' in prompt
                assert 'PRIVATE_ROW' not in prompt and 'SYNTHETIC_TEST_KEY' not in prompt
                upstream.getresponse.return_value.status = 429
                assert request('/api/advice', {'task': 'follow_up', 'confirmed': True})[1]['error'] == 'GEMINI_QUOTA'
                fake_answer({'answer': 'invalid', 'next_steps': []})
                assert request('/api/advice', {'task': 'follow_up', 'confirmed': True})[1]['error'] == 'GEMINI_RESPONSE_INVALID'
                fake_answer(answer)
                assert request('/api/advice', {'task': 'follow_up', 'confirmed': True})[0] == 200
            browser.close()
        print('PASS simulated Gemini handshake, confirmation, public payload, browser result and error recovery')
    finally:
        api.shutdown()
        api.server_close()
        worker.join(timeout=6)


if __name__ == '__main__':
    check_advice()

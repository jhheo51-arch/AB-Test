'use strict';

{
  const dialog = document.querySelector('#advisor-dialog');
  const status = dialog.querySelector('#advisor-status');
  const task = dialog.querySelector('#advisor-task');
  const consent = dialog.querySelector('#advisor-consent');
  const send = dialog.querySelector('#advisor-send');
  const result = dialog.querySelector('#advisor-result');
  let configured = false;
  let busy = false;

  function sync() {
    send.disabled = !configured || !consent.checked || busy;
    task.disabled = busy;
    consent.disabled = busy || !configured;
  }

  async function openAdvisor() {
    dialog.showModal();
    if (busy) return;
    consent.checked = false;
    configured = false;
    result.hidden = true;
    status.textContent = '로컬 Gemini 설정을 확인하고 있습니다.';
    sync();
    try {
      const response = await fetch('/api/advice/status');
      if (!response.ok) throw Error();
      configured = (await response.json()).configured === true;
      status.textContent = configured ? '질문을 고르고 전송을 확인해 주세요.' :
        'Gemini 미연결. 무료 프로젝트의 키를 실행 환경에 설정한 뒤 앱을 다시 열어 주세요.';
    } catch {
      status.textContent = '로컬 서버의 설정을 확인하지 못했습니다.';
    }
    sync();
  }

  async function requestAdvice() {
    if (send.disabled) return;
    busy = true;
    result.hidden = true;
    status.textContent = 'Gemini에 공개 가상 사례를 보내고 있습니다.';
    sync();
    try {
      const response = await fetch('/api/advice', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({task: task.value, confirmed: consent.checked})
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message || 'Gemini 요청에 실패했습니다.');
      result.querySelector('p').textContent = data.answer.answer;
      result.querySelector('ul').replaceChildren(...data.answer.next_steps.map(step => {
        const item = document.createElement('li');
        item.textContent = step;
        return item;
      }));
      result.hidden = false;
      status.textContent = 'Gemini가 답변을 생성했습니다.';
    } catch (error) {
      status.textContent = error.message || 'Gemini 요청에 실패했습니다.';
    } finally {
      busy = false;
      consent.checked = false;
      sync();
    }
  }

  document.querySelectorAll('[data-open-advisor]').forEach(button => button.addEventListener('click', openAdvisor));
  dialog.querySelector('#advisor-close').addEventListener('click', () => dialog.close());
  consent.addEventListener('change', sync);
  send.addEventListener('click', requestAdvice);
}

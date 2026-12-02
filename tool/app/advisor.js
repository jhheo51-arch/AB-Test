'use strict';

{
  const panel = document.querySelector('#advisor-view');
  const status = panel.querySelector('#advisor-status');
  const task = panel.querySelector('#advisor-task');
  const questionField = panel.querySelector('#advisor-question-field');
  const questionInput = panel.querySelector('#advisor-question');
  const consent = panel.querySelector('#advisor-consent');
  const send = panel.querySelector('#advisor-send');
  const result = panel.querySelector('#advisor-result');
  const basis = panel.querySelector('#advisor-basis');
  const content = panel.querySelector('#advisor-answer');
  const labels = {
    design: {hypothesis:'가설', randomization:'무작위 배정', metrics:'지표', stopping_rule:'종료 기준'},
    explain: {goal:'방문 완료율', guardrail:'수신 철회율', operations:'운영 조건'},
  };
  let configured = false;
  let busy = false;

  function sync() {
    send.disabled = !configured || !consent.checked || busy;
    task.disabled = busy;
    questionInput.disabled = busy;
    consent.disabled = busy || !configured;
  }

  async function checkStatus() {
    if (busy || configured) return;
    status.textContent = '로컬 Gemini 설정을 확인하고 있습니다.';
    sync();
    try {
      const response = await fetch('/api/advice/status');
      if (!response.ok) throw Error();
      const settings = await response.json();
      configured = settings.configured === true;
      questionField.hidden = settings.natural_question !== true;
      if (!configured) {
        status.textContent = 'Gemini 미연결. 무료 프로젝트의 키를 실행 환경에 설정한 뒤 앱을 다시 열어 주세요.';
      } else {
        status.textContent = questionField.hidden ? '예시를 골라 주세요. 직접 입력은 새 실행본에서 사용할 수 있습니다.' :
          '질문을 직접 쓰거나 예시를 골라 주세요.';
      }
    } catch {
      status.textContent = '로컬 서버의 설정을 확인하지 못했습니다.';
    }
    sync();
  }

  function listItem(text) {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }

  async function showComparison() {
    const response = await fetch('examples/projects/routine-service-original-hold.json');
    if (!response.ok) throw Error('도구의 공개 가상 사례를 불러오지 못했습니다.');
    const reasons = ABProject.parse(await response.text()).rollout.reasons;
    const goal = reasons[0];
    const guard = reasons[1];
    basis.querySelector('ul').replaceChildren(
      listItem(`${goal.passed ? '최소 개선폭 충족' : '최소 개선폭 미충족'}. ${goal.reason}`),
      listItem(`${guard.passed ? '허용 상한 이내' : '허용 상한 초과'}. ${guard.reason}`)
    );
    basis.hidden = false;
  }

  function showAnswer(question, answer) {
    content.replaceChildren();
    if (question === 'follow_up' || question === 'custom') {
      const summary = document.createElement('p');
      summary.textContent = answer.answer;
      const steps = document.createElement('ul');
      steps.append(...answer.next_steps.map(listItem));
      content.append(summary, steps);
    } else {
      const list = document.createElement('dl');
      for (const [field, title] of Object.entries(labels[question])) {
        if (typeof answer?.[field] !== 'string') throw Error('실행 중인 상담 서버를 종료한 뒤 새 버전으로 다시 열어 주세요.');
        const term = document.createElement('dt');
        const description = document.createElement('dd');
        term.textContent = title;
        description.textContent = answer[field];
        list.append(term, description);
      }
      content.append(list);
    }
    result.hidden = false;
  }

  async function requestAdvice() {
    if (send.disabled) return;
    const typed = questionField.hidden ? '' : questionInput.value.trim();
    const question = typed ? 'custom' : task.value;
    const payload = {task: question, confirmed: consent.checked};
    if (typed) payload.question = typed;
    busy = true;
    result.hidden = true;
    status.textContent = 'Gemini에 질문을 보내고 있습니다.';
    sync();
    try {
      if (question === 'explain') await showComparison();
      const response = await fetch('/api/advice', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message || 'Gemini 요청에 실패했습니다.');
      showAnswer(question, data.answer);
      status.textContent = 'Gemini가 답변을 생성했습니다.';
    } catch (error) {
      status.textContent = error.message || 'Gemini 요청에 실패했습니다.';
    } finally {
      busy = false;
      consent.checked = false;
      sync();
    }
  }

  document.addEventListener('advisor-open', checkStatus);
  function resetConfirmation() {
    result.hidden = true;
    basis.hidden = true;
    consent.checked = false;
    if (configured) status.textContent = '질문을 확인하고 전송에 동의해 주세요.';
    sync();
  }
  task.addEventListener('change', resetConfirmation);
  questionInput.addEventListener('input', resetConfirmation);
  consent.addEventListener('change', sync);
  send.addEventListener('click', requestAdvice);
}

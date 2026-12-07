(() => {
  
  const lessons = [...document.querySelectorAll('.study')];
  const keys = [
    'denominator maturity randomization estimand units itt',
    'diagnostic business-threshold effect guardrail ci primary',
    'mde power sequential pvalue alpha multiplicity',
    'post-treatment srm peeking aa sensitivity twyman',
    'interference bandit interaction factorial segments cluster',
    'did counterfactual ltv holdout oec incrementality'
  ];
  const aliases = {
    randomization: ['무작위 할당', '랜덤 배정'], maturity: ['관측 기간 성숙'],
    units: ['배정 단위와 분석 단위','배정단위 분석단위', '배정 단위, 분석 단위', '배정 단위 및 분석 단위'],
    itt: ['intention to treat', '배정 기준 분석'], effect: ['absolute effect and relative effect','절대 효과 상대 효과', '절대 효과, 상대 효과', '절대 효과 및 상대 효과'],
    alpha: ['1종 오류','type I error','type 1 error'], power: ['statistical power'],
    'business-threshold': ['최소 개선폭'], pvalue: ['p value','p값','유의 확률'],
    factorial: ['factorial design','요인 실험','요인 설계'], multiplicity: ['다중 검정'], aa: ['A/A 실험'],
    oec: ['OEC']
  };
  const cards = new Map(lessons.flatMap(s => [...s.querySelectorAll('.card')]).map(card => {
    const link = card.querySelector('a');
    return [link.hash.slice(3), {card, link}];
  }));
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[\s,·/()_-]/g, '');
  const days = [...document.querySelectorAll('.quiz')].map((quiz, i) => {
    const answers = [...document.querySelectorAll('.answer')[i].querySelectorAll('p')];
    return { title: quiz.querySelector('h1').textContent, items: [...quiz.querySelectorAll('.question')].map((el, n) => {
      const key = keys[i].split(' ')[n];
      const {card, link} = cards.get(key);
      const answer = answers[n].textContent.replace(/^\d+\s*/, '');
      const variants = [answer, ...answer.split(/[()]/), ...(aliases[key] || [])];
      // Some cards teach two related concepts, while the question asks for only one.
      if (!['alpha','power','oec','effect','units','factorial'].includes(key)) variants.push(...card.querySelector('small').textContent.split(',').map(x=>x.trim()));
      return {question: el.querySelector('span').textContent.replace(/^\d+\s*/, ''), answer, card, link,
        accepted: new Set(variants.filter(x => x.trim()).map(normalize))};
    })};
  });
  const element = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const button = (label, fn, cls='wb-secondary') => {
    const el = element('button',cls,label); el.type='button'; el.addEventListener('click',fn); return el;
  };
  const storageKey = 'campaign-vocabulary-practice-1';
  let states = {};
  try { states = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  if (typeof states !== 'object' || Array.isArray(states)) states={};
  function save() { try {localStorage.setItem(storageKey,JSON.stringify(states));} catch {} }
  const fresh = () => ({values:Array(6).fill(''), solved:Array(6).fill(false), phase:'input'});
  function stateFor(i) {
    let s=states[i];
    if (!s || !['input','result','retry'].includes(s.phase) ||
        !Array.isArray(s.values) || s.values.length!==6 || !s.values.every(v=>typeof v==='string') ||
        !Array.isArray(s.solved) || s.solved.length!==6 || !s.solved.every(v=>typeof v==='boolean')) {
      s=states[i]=fresh();
    }
    return s;
  }
  const app=element('main','wb'); app.setAttribute('aria-label','캠페인 실험 단어장');
  document.body.prepend(app);
  document.documentElement.classList.add('workbook-enabled');
  const head=element('header','wb-head');
  const brand=element('strong','','캠페인 실험 단어장');
  const home=element('a','','전자책');home.href='./';
  const overviewLink=element('a','','학습 현황');overviewLink.href='#progress';
  const headLinks=element('div','wb-head-links');headLinks.append(overviewLink,home);head.append(brand,headLinks);
  const box=element('div','wb-day');
  const select=element('select');select.setAttribute('aria-label','학습할 날짜');
  days.forEach((d,i)=>select.add(new Option('DAY '+String(i+1).padStart(2,'0')+ ' / 06',String(i))));
  const title=element('h1');
  const nav=element('nav','wb-nav');nav.setAttribute('aria-label','학습 방식');
  const body=element('div','wb-body');body.tabIndex=-1;
  const study=button('단어 학습',()=>go(day,'study'));const quiz=button('복습 문제',()=>go(day,'quiz'));
  nav.append(study,quiz);box.append(select,title);app.append(head,box,nav,body);
  let day=0,mode='study';
  function go(i,m) {
    const hash='#'+(m==='quiz'?'quiz':'day')+(i+1);
    if (location.hash===hash) readRoute(); else location.hash=hash;
  }
  function beginRetry(s) {
    if(s.phase!=='result') return;
    s.values=s.values.map((value,index)=>s.solved[index]?value:'');
    s.phase='retry';
    save();
  }
  function showOverview() {
    const heading=element('h1','','6일 학습 현황');
    const complete=days.filter((_,i)=>stateFor(i).solved.every(Boolean)).length;
    const summary=element('p','wb-summary','완료 '+complete+' / 6일');
    const list=element('div','wb-days');
    days.forEach((lesson,i)=>{
      const s=stateFor(i);
      const remaining=s.solved.filter(v=>!v).length;
      const filled=s.values.filter(v=>v.trim()).length;
      const graded=s.phase!=='input';
      let status='시작 전', kind='new';
      if(graded){
        status=remaining?'오답 '+remaining+'개 이어풀기':'학습 완료';
        kind=remaining?'missed':'complete';
      } else if(filled){
        status=filled+'/6 입력 · 이어풀기';
        kind='draft';
      }
      const card=button('',()=>{
        if(graded && remaining) beginRetry(s);
        go(i,graded||filled?'quiz':'study');
      },'wb-day-card');
      card.dataset.status=kind;
      card.append(element('small','','DAY '+String(i+1).padStart(2,'0')),
        element('strong','',lesson.title),element('span','wb-day-status',status));
      list.append(card);
    });
    body.replaceChildren(heading,summary,list);
  }
  function readRoute() {
    const route=/^#(quiz|day)([1-6])b?$/.exec(location.hash);
    box.hidden=!route;nav.hidden=!route;overviewLink.hidden=!route;
    if(!route){
      showOverview();window.scrollTo(0,0);return;
    }
    day=route ? Number(route[2])-1 : 0; mode=route?.[1]==='quiz'?'quiz':'study';
    select.value=String(day);title.textContent=days[day].title;
    study.setAttribute('aria-pressed',String(mode==='study'));quiz.setAttribute('aria-pressed',String(mode==='quiz'));
    render();window.scrollTo(0,0);
  }
  select.addEventListener('change',()=>go(Number(select.value),'study'));
  window.addEventListener('hashchange',readRoute);
  function afterAction() {save();render();body.focus();body.scrollIntoView({block:'start'});}
  function render() {
    body.replaceChildren();
    if (mode==='study') {
      const grid=element('div','wb-grid');let i=0;
      for(const section of lessons.slice(day*2,day*2+2)) for(const card of section.querySelectorAll('.card')){
        const c=card.cloneNode(true);c.className='wb-card';
        const en=c.querySelector('small');en.prepend(String(++i).padStart(2,'0')+'　/　');
        c.prepend(en);c.querySelector('a').target='_blank';c.querySelector('a').rel='noopener';grid.append(c);
      }
      body.append(grid,button('학습한 단어 복습하기',()=>go(day,'quiz'),'wb-primary'));return;
    }
    const s=stateFor(day),items=days[day].items;
    const missed=items.map((_,i)=>i).filter(i=>!s.solved[i]);
    if(s.phase==='result') {
      const score=element('div','wb-score');score.setAttribute('role','status');
      score.append(element('h2','',missed.length?'6문제 중 '+(6-missed.length)+'개 정답':'6문제 모두 정답이에요'));
      if(missed.length) score.append(element('p','','틀린 단어의 시승 사례를 읽고 다시 풀어 보세요.'));
      body.append(score);
      for(const i of missed) {
        const item=items[i], c=element('article','wb-card wb-review');
        c.append(element('small','','문제 '+(i+1)+' · 오답'),element('h3','',item.question),
          element('p','','내 답　'+s.values[i]),element('strong','','정답　'+item.answer),
          item.card.querySelector('.example').cloneNode(true));
        const a=item.link.cloneNode(true);a.target='_blank';a.rel='noopener';c.append(a);body.append(c);
      }
      if(missed.length)body.append(button('틀린 '+missed.length+'문제 다시 풀기',()=>{beginRetry(s);afterAction();},'wb-primary'));
      else {
        if(day<5)body.append(button('다음 날 단어 학습',()=>go(day+1,'study'),'wb-primary'));
        body.append(button('오늘 여섯 문제 다시 풀기',()=>{states[day]=fresh();afterAction();}));
      }
      return;
    }
    const retry=s.phase==='retry';
    const form=element('form','wb-form');
    form.append(element('h2','',retry?'오답 다시 풀기':'오늘의 여섯 문제'),
      element('p','wb-help',retry?'맞힌 문제는 그대로 두고 남은 답만 입력하세요.':'시승 사례에서 떠오르는 용어를 입력하세요. 제시된 약어도 사용할 수 있습니다.'));
    for(const i of (retry?missed:items.map((_,i)=>i))) {
      const label=element('label','wb-question');
      label.append(element('small','','문제 '+String(i+1).padStart(2,'0')),element('span','',items[i].question));
      const input=element('input');input.type='text';input.required=true;input.maxLength=120;
      input.autocomplete='off';input.placeholder='용어 입력';input.value=s.values[i];
      input.addEventListener('input',()=>{input.setCustomValidity('');s.values[i]=input.value;save();});
      label.append(input);form.append(label);
    }
    const grade=element('button','wb-primary','채점하기');grade.type='submit';form.append(grade);
    form.addEventListener('submit',ev=>{
      ev.preventDefault();
      for(const input of form.querySelectorAll('input'))if(!input.value.trim()){input.setCustomValidity('답을 입력하세요.');input.reportValidity();return;}
      for(const i of missed)s.solved[i]=items[i].accepted.has(normalize(s.values[i]));
      s.phase='result';afterAction();
    });
    body.append(form);
  }
  readRoute();
})();

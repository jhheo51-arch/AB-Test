(() => {
  const el = id => document.getElementById(id);
  let book, current = 1, single = false;
  function route() {
    current = Math.max(1, Math.min(book.total, Number(/page=(\d+)/.exec(location.hash)?.[1]) || 1));
    render();
  }
  function go(number) {
    const hash = '#page=' + Math.max(1, Math.min(book.total, number));
    if (location.hash === hash) route(); else location.hash = hash;
  }
  function render() {
    const start = single ? current : current - (current % 2 === 0 ? 1 : 0);
    const end = single ? start : Math.min(book.total, start + 1);
    const nodes = [];
    for (let n = start; n <= end; n++) {
      const p = book.pages[n - 1], sheet = document.createElement('article');
      sheet.className = 'sheet';sheet.setAttribute('aria-label', n + '쪽');
      const img = document.createElement('img');img.src = 'reader-pages/' + n + '.webp';img.alt = n + '쪽';img.width=p.width;img.height=p.height;
      const text = document.createElement('p');text.className='page-text';text.textContent=p.text;
      sheet.append(img,text);
      for (const link of p.links) {
        const a=document.createElement('a');a.href=link.href;a.setAttribute('aria-label',link.label);a.title=link.label;
        for(const k of ['left','top','width','height'])a.style[k]=link[k]+'%';
        if(link.href.startsWith('https://')){a.target='_blank';a.rel='noopener';}
        sheet.append(a);
      }
      nodes.push(sheet);
    }
    el('reader').replaceChildren(...nodes);el('reader').classList.toggle('single',single);
    el('reader').scrollLeft=0;
    el('position').textContent=(single?start:start+'–'+end)+' / '+book.total+'쪽';
    el('page-number').value=current;
    el('prev').disabled=start===1;el('next').disabled=end===book.total;
    el('prev').onclick=()=>go(start-(single?1:2));el('next').onclick=()=>go(end+1);
  }
  for(const mode of ['single','spread']) el(mode).onclick=()=>{
    single=mode==='single';el('single').setAttribute('aria-pressed',String(single));el('spread').setAttribute('aria-pressed',String(!single));if(book)render();
  };
  el('zoom').onclick=()=>{const enabled=el('reader').classList.toggle('zoomed');el('zoom').setAttribute('aria-pressed',String(enabled));el('zoom').textContent=enabled?'화면에 맞춤':'확대';};
  el('jump').onsubmit=e=>{e.preventDefault();if(book)go(Number(el('page-number').value));};
  document.addEventListener('keydown',e=>{
    if(!book || /INPUT|BUTTON|A|SELECT|TEXTAREA/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey)return;
    if(el('reader').classList.contains('zoomed'))return;
    if(e.key==='ArrowLeft'){e.preventDefault();el('prev').click();}
    if(e.key==='ArrowRight'){e.preventDefault();el('next').click();}
  });
  window.addEventListener('hashchange',()=>{if(book)route();});
  fetch('reader-pages/pages.json').then(r=>{if(!r.ok)throw Error('load');return r.json();}).then(data=>{book=data;route();}).catch(()=>{el('load-status').textContent='책을 불러오지 못했습니다. 새로고침하거나 위의 PDF 받기를 이용해 주세요.';});
})();

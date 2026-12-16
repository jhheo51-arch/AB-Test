const id=/^\/e\/([a-f0-9]{32})\/complete$/.exec(location.pathname)?.[1];
const message=document.getElementById('message');
if(!id)message.textContent='실험 주소를 확인해 주세요.';
else fetch('/api/qr/experiments/'+id+'/conversion',{method:'POST',credentials:'same-origin'})
  .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.message||'완료를 확인하지 못했습니다.');message.textContent='완료 페이지 방문이 기록됐습니다.';})
  .catch(error=>{message.textContent=error.message;});


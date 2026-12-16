const $=id=>document.getElementById(id);
const id=/^\/e\/([a-f0-9]{32})$/.exec(location.pathname)?.[1];
const base='/api/qr/experiments/'+id;
async function send(path,method='GET',body){
  const response=await fetch(base+path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const data=await response.json();if(!response.ok)throw Error(data.message||'요청을 완료하지 못했습니다.');return data;
}
async function start(){
  if(!id)throw Error('실험 주소를 확인해 주세요.');
  const source=new URLSearchParams(location.search).get('src');
  const data=await send(source?'?src='+encodeURIComponent(source):'');$('question').textContent=data.question;$('variant-label').textContent=data.variant.label;
  await send('/landing','POST');
  if(data.variant.hasImage){$('variant-image').src=base+'/image';await $('variant-image').decode();$('variant-image').hidden=false;}
  if(data.responded)$('message').textContent='이미 응답했습니다. 참여해 주셔서 감사합니다.';
  await new Promise(requestAnimationFrame);
  await send('/exposure','POST');
  if(!data.responded)for(const choice of data.choices){
    const button=document.createElement('button');button.type='button';button.textContent=choice.label;
    button.addEventListener('click',async()=>{
      for(const item of $('choices').querySelectorAll('button'))item.disabled=true;
      try{await send('/response','POST',{choice:choice.key});$('choices').replaceChildren();$('message').textContent='응답이 기록됐습니다. 감사합니다.';}
      catch(error){$('message').textContent=error.message;for(const item of $('choices').querySelectorAll('button'))item.disabled=false;}
    });$('choices').append(button);
  }
  if(data.variant.cta){const button=document.createElement('button');button.type='button';button.textContent=data.variant.cta.label;button.addEventListener('click',async()=>{button.disabled=true;try{const result=await send('/click','POST');location.assign(result.url);}catch(error){$('message').textContent=error.message;button.disabled=false;}});$('cta').append(button);}
}
start().catch(error=>{$('question').textContent='실험을 열지 못했습니다.';$('message').textContent=error.message;});



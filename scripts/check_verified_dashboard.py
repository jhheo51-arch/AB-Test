"""Verified portfolio, preserved user records, failure states and video regression."""
import argparse,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--url',default='http://127.0.0.1:8846/');p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
checks=[];errors=[];requests=[];expect.set_options(timeout=30000)
def passed(name):
 checks.append({'name':name,'status':'PASS'});print(name,flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge');context=browser.new_context(viewport={'width':390,'height':844});page=context.new_page()
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url) if r.url.endswith('/api/design') else None)
 def home():page.locator('#rail-home').click();expect(page.locator('#home-metrics strong')).to_have_count(6)
 def metrics(values):expect(page.locator('#home-metrics strong')).to_have_text([str(v)+'개' for v in values])
 def layout(prefix):
  for w,h in [(390,844),(1366,768),(1497,616)]:
   page.set_viewport_size({'width':w,'height':h});page.evaluate('document.fonts.ready')
   dims=page.evaluate('[document.documentElement.scrollWidth,document.documentElement.scrollHeight]');assert dims==[w,h],(dims,w,h)
   boxes=page.locator('#dashboard > :is(.home-panel,.decision-card)').evaluate_all('es=>es.map(e=>[e.getBoundingClientRect().height,e.clientHeight,e.scrollHeight])')
   assert len(boxes)==4 and max(b[0] for b in boxes)-min(b[0] for b in boxes)<1,boxes
   assert all(b[2]<=b[1]+1 for b in boxes),boxes
   page.screenshot(path=str(args.output/f'{prefix}-{w}.png'))
  page.set_viewport_size({'width':390,'height':844})
 page.goto(args.url);metrics([50,45,5,35,50,50]);layout('baseline')
 assert page.evaluate("localStorage.getItem('journey-comparator.history.v1')") is None
 expect(page.locator('#home-statuses strong')).to_have_text(['20개','25개','5개']);passed('50개 검증 기록 기본 표시, 임의 저장 없음, 동일 크기 네 영역')
 expect(page.locator('link[rel=icon]')).to_have_attribute('href','favicon-ab.svg?v=20261208')
 assert page.locator('#nav-book img').count()==0 and page.locator('#case-library').count()==0;passed('새 AB 아이콘, 전자책 사진과 사례 50개 버튼 제거')
 page.locator('#home-statuses a').filter(has_text='확대 보류').click();expect(page.locator('#dash-list>li:visible')).to_have_count(25)
 page.locator('#filter-reset').click();expect(page.locator('#dash-list>li:visible')).to_have_count(50)
 page.locator('#experiment-search').fill('정기점검');expect(page.locator('#dash-list>li:visible')).to_have_count(5)
 page.locator('#history-scope').select_option('verified');page.reload();expect(page.locator('#history-scope')).to_have_value('verified');expect(page.locator('#dash-list>li:visible')).to_have_count(5);passed('상태별 기록, 검색과 범위 변경 후 새로고침 복원')
 home();page.locator('#portfolio-scope').select_option('mine');metrics([0]*6);page.reload();expect(page.locator('#portfolio-scope')).to_have_value('mine');metrics([0]*6)
 page.locator('#portfolio-scope').select_option('all');metrics([50,45,5,35,50,50]);page.locator('#dash-bars .experiment-overview-row').first.click()
 expect(page.locator('#verdict')).to_have_text('B안 승자');expect(page.locator('#general-rollout-status')).to_have_text('확대 검토 가능');home();metrics([50,45,5,35,50,49]);passed('내 실험 0개에서 원본 복사, 전체 합산 중복 방지')
 page.locator('#dash-bars .experiment-overview-row').first.click();page.locator('#withdraw-b').fill('30');expect(page.locator('#verdict')).to_have_text('B안 승자');expect(page.locator('#general-rollout-status')).to_have_text('최종 확대 보류');home()
 expect(page.locator('#home-statuses strong')).to_have_text(['20개','26개','4개']);expect(page.locator('#winner-counts')).to_contain_text('B안 승자 25개');page.reload();expect(page.locator('#home-statuses strong')).to_have_text(['20개','26개','4개']);passed('철회 증가 시 승자 유지, 확대 분포 변경과 복원')
 page.locator('#portfolio-scope').select_option('verified');expect(page.locator('#home-statuses strong')).to_have_text(['20개','25개','5개']);metrics([50,45,5,35,50,50]);passed('원본 50개는 수정한 내 실험과 독립 유지')
 page.locator('#portfolio-scope').select_option('mine');page.locator('#home-statuses a').filter(has_text='확대 보류').click();expect(page.locator('#dash-list>li:visible')).to_have_count(1);expect(page.locator('#dash-list')).to_contain_text('30명');passed('보류 건수에서 같은 수정 기록 열기')
 home();page.locator('#portfolio-scope').select_option('verified');page.locator('#verification-bars button').first.click();expect(page.locator('#dashboard-detail .experiment-overview-row')).to_have_count(5)
 page.locator('#dashboard-detail .experiment-overview-row').first.click();expect(page.locator('#total-a')).to_be_focused();expect(page.locator('#verdict')).to_have_text('결과 대기');home();passed('집계 누락 목록에서 해당 입력란으로 이동')
 page.locator('#home-verification').click();expect(page.locator('#dashboard-detail-body details')).to_have_count(5);page.keyboard.press('Escape');expect(page.locator('#home-verification')).to_be_focused();passed('30개 기능 검증 보존과 키보드 복귀')
 page.locator('#watch-demo').click();page.wait_for_function('()=>document.querySelector("#demo-video").readyState>=1');duration=page.locator('#demo-video').evaluate('v=>v.duration');assert 174<duration<176
 page.locator('#demo-chapters button[data-time="116"]').click();page.wait_for_function('()=>document.querySelector("#demo-video").currentTime>=116&&!document.querySelector("#demo-video").paused')
 page.screenshot(path=str(args.output/'video-mobile.png'));page.locator('#demo-close').click();assert page.locator('#demo-video').evaluate('v=>v.paused');expect(page.locator('#watch-demo')).to_be_focused();passed('영상 재생, PRD 구간 이동, 닫으면 정지')
 page.route('**/case-runs.json',lambda route:route.abort());page.reload();expect(page.locator('#home-context')).to_contain_text('불러오기 실패');expect(page.locator('#home-context')).to_be_visible();page.locator('#portfolio-scope').select_option('mine');expect(page.locator('#home-metrics strong').first).to_have_text('2개');passed('자료 연결 실패를 정상 0건과 구분하고 내 실험 보존')
 page.unroute('**/case-runs.json');page.reload();page.locator('#portfolio-scope').select_option('all');metrics([50,45,5,35,50,48]);layout('edited')
 slow=context.new_page();slow.add_init_script("const originalFetch=window.fetch;window.fetch=(url,...rest)=>String(url).includes('case-runs.json')?new Promise(resolve=>setTimeout(resolve,2500)).then(()=>originalFetch(url,...rest)):originalFetch(url,...rest);")
 slow.goto(args.url+'?scope=verified',wait_until='domcontentloaded');expect(slow.locator('#verification-bars button').first).to_be_disabled();expect(slow.locator('#home-metrics strong').first).to_have_text('—');expect(slow.locator('#home-metrics strong').first).to_have_text('50개');expect(slow.locator('#verification-bars button').first).to_be_enabled();slow.close();passed('느린 연결에서 0건 오표시와 빈 누락 목록 방지')
 assert not errors,errors;assert not requests,requests;passed('자바스크립트 오류와 불필요한 Gemini 호출 0건')
 browser.close()
(args.output/'result.json').write_text(json.dumps({'url':args.url,'checks':checks,'errors':errors,'designRequests':requests,'videoDuration':duration},ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'passed':len(checks),'errors':errors},ensure_ascii=False))

"""Check portfolio counts, read-only demo, drill-down, restoration and layout."""
import argparse,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--url',default='http://127.0.0.1:8844/');p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
checks=[];errors=[];requests=[]
expect.set_options(timeout=30000)
def passed(name):checks.append({'name':name,'status':'PASS'})
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge');context=browser.new_context(viewport={'width':390,'height':844});page=context.new_page();page.set_default_timeout(15000)
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url) if r.url.endswith('/api/design') else None)
 def home():page.locator('#rail-home').click();expect(page.locator('#home-metrics strong')).to_have_count(6)
 def metrics(values):expect(page.locator('#home-metrics strong')).to_have_text([str(v)+'개' for v in values])
 def layout(prefix):
  for w,h in [(390,844),(1366,768),(1497,616)]:
   page.set_viewport_size({'width':w,'height':h});page.evaluate('document.fonts.ready')
   dims=page.evaluate('[document.documentElement.scrollWidth,document.documentElement.scrollHeight]');assert dims==[w,h],(prefix,dims,w,h)
   boxes=page.locator('#dashboard > :is(.home-panel,.decision-card)').evaluate_all('es=>es.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height,e.clientHeight,e.scrollHeight])')
   assert len(boxes)==4 and max(b[1] for b in boxes)-min(b[1] for b in boxes)<1,boxes
   assert all(b[3]<=b[2]+1 for b in boxes),boxes
   page.screenshot(path=str(args.output/f'{prefix}-{w}.png'))
  page.set_viewport_size({'width':390,'height':844})
 def close():page.keyboard.press('Escape')
 page.goto(args.url,wait_until='domcontentloaded');expect(page.locator('#home-verification')).to_have_text('검증 기록 30개',timeout=30000)
 metrics([0]*6);assert page.evaluate("localStorage.getItem('journey-comparator.history.v1')") is None;layout('empty');passed('빈 기록은 실제 0개, 네 영역 동일 크기와 전체 로고 표시')
 page.locator('#dashboard-demo').click();metrics([50,45,5,35,50,50]);expect(page.locator('#home-context')).to_contain_text('저장 기록과 별도')
 expect(page.locator('#home-statuses strong')).to_have_text(['20개','25개','5개']);expect(page.locator('#winner-counts')).to_contain_text('B안 승자 25개');layout('demo');passed('가상 50개 사례의 현황과 승자 및 확대 분포')
 page.locator('#home-statuses a').filter(has_text='확대 보류').click();expect(page.locator('#dashboard-detail .experiment-overview-row')).to_have_count(25);close()
 page.locator('#home-evidence-more').click();expect(page.locator('#dashboard-detail .experiment-overview-row')).to_have_count(50);expect(page.locator('#dashboard-detail-body')).to_contain_text('달성 120명 / 배정 1000명');close();passed('상태별 전체 목록과 전환율 분모 및 판정 근거')
 assert page.evaluate("localStorage.getItem('journey-comparator.history.v1')") is None
 page.reload(wait_until='domcontentloaded');metrics([0]*6);passed('가상 둘러보기는 실제 기록을 만들지 않고 새로고침 시 실제 기록으로 복귀')
 page.locator('#dashboard-demo').click();page.locator('#dash-bars .experiment-overview-row').first.click();expect(page.locator('#verdict')).to_have_text('B안 승자');expect(page.locator('#general-rollout-status')).to_have_text('확대 검토 가능');home();metrics([1,1,0,1,1,1]);passed('선택한 가상 예시만 별도 실험으로 저장')
 page.locator('#dash-bars .experiment-overview-row').first.click();page.locator('#withdraw-b').fill('30');home()
 expect(page.locator('#home-statuses strong')).to_have_text(['0개','1개','0개']);expect(page.locator('#winner-counts')).to_contain_text('B안 승자 1개');expect(page.locator('#dash-bars')).to_contain_text('B안 승자 / 최종 확대 보류');passed('철회 증가 시 승자 유지, 전체 확대 상태와 실험 행 동시 변경')
 page.locator('#home-statuses a').filter(has_text='확대 보류').click();expect(page.locator('#dash-list > li:visible')).to_have_count(1);home();passed('실제 보류 건수에서 해당 실험 기록 열기')
 page.locator('#dashboard-demo').click();page.locator('#home-evidence-more').click();page.locator('#dashboard-detail [data-record-id=case-002]').click();expect(page.locator('#verdict')).to_have_text('판단 보류');home();metrics([2,2,0,2,2,2]);expect(page.locator('#home-statuses strong')).to_have_text(['0개','2개','0개']);passed('서로 다른 두 실험을 전체 집계하고 이전 기록 보존')
 page.locator('#dash-start').click();page.locator('#example').click();home();metrics([3,2,1,2,2,3]);expect(page.locator('#dash-bars')).to_contain_text('A — / B —');expect(page.locator('#readiness-score')).to_have_text('통과 30 / 30')
 page.locator('#home-tasks-more').click();page.locator('#dashboard-detail-body > button').filter(has_text='집계 입력 필요').click();expect(page.locator('#dashboard-detail .experiment-overview-row')).to_have_count(1);page.locator('#dashboard-detail .experiment-overview-row').click();expect(page.locator('#total-a')).to_be_focused();home();passed('미입력 실험을 0%와 구분하고 해당 집계 입력으로 이동')
 page.reload(wait_until='domcontentloaded');metrics([3,2,1,2,2,3]);expect(page.locator('#home-statuses strong')).to_have_text(['1개','2개','0개']);layout('saved');passed('새로고침 후 세 실험의 전체 현황 복원과 동일 네 영역')
 expect(page.locator('#verification-bars .verification-bar strong')).to_have_text(['6/6','11/11','7/7','5/5','1/1']);page.locator('#verification-bars .verification-bar').nth(1).click();expect(page.locator('#dashboard-detail-body li')).to_have_count(11);close();page.locator('#home-verification').click();expect(page.locator('#dashboard-detail-body details')).to_have_count(5)
 for d in page.locator('#dashboard-detail-body details').all():d.locator('summary').click()
 expect(page.locator('#dashboard-detail-body li')).to_have_count(30);expect(page.locator('#dashboard-detail-body')).to_contain_text('실제 사용자의 검증 결과는 아닙니다');close();expect(page.locator('#home-verification')).to_be_focused();passed('30개 자동 기능 검사 기록 공개와 키보드 복귀')
 assert not errors,errors;assert not requests,requests;passed('자바스크립트 오류 및 불필요한 Gemini 요청 0건')
 browser.close()
(args.output/'result.json').write_text(json.dumps({'url':args.url,'checks':checks,'errors':errors,'designRequests':requests},ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps({'passed':len(checks),'errors':errors},ensure_ascii=False))


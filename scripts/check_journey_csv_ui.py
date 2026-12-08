"""CSV browser regression: synthetic aggregates only, isolated browser storage."""
import argparse,json,csv,io
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import pymupdf as fitz
p=argparse.ArgumentParser();p.add_argument('--url',required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
root=Path(__file__).resolve().parents[1];fixture=root/'tool/journey-comparator/aggregate-routine-example.csv'
checks=[];errors=[];posts=[];expect.set_options(timeout=20000)
def passed(name):checks.append(name);print('통과: '+name,flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge');context=browser.new_context(viewport={'width':390,'height':844});page=context.new_page()
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:posts.append(r.url) if r.method=='POST' else None)
 page.goto(args.url);page.get_by_role('button',name='＋ 새 실험 설계',exact=True).click()
 page.locator('#example').click();expect(page.locator('#csv-open')).to_be_visible()
 for key,value in [('sampleSize','1000'),('minLift','0.5'),('maxOptOut','2')]:page.locator(f'#criteria-form [name={key}]').fill(value)
 page.locator('#criteria-form button').click()
 def stored():return json.loads(page.evaluate("localStorage.getItem('journey-comparator.history.v1')"))
 def upload(file=fixture):
  page.locator('#csv-open').click();page.locator('#csv-file').set_input_files(file);expect(page.locator('#csv-preview')).to_be_visible()
 before=stored();upload()
 expect(page.locator('#csv-preview-counts')).to_contain_text('175');expect(page.locator('#csv-ready')).not_to_be_checked();assert stored()==before
 page.screenshot(path=str(args.output/'preview-mobile.png'))
 assert page.locator('#csv-dialog').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
 page.locator('#csv-close').click();expect(page.locator('#csv-open')).to_be_focused();assert stored()==before;passed('미리보기와 취소는 기존 기록을 바꾸지 않음, 모바일 가로 넘침 없음')
 for filename in ['aggregate-template.csv','aggregate-routine-example.csv']:
  with page.expect_download() as dl:page.locator(f'#csv-entry a[href="{filename}"]').click()
  dl.value.save_as(args.output/filename);assert (args.output/filename).read_bytes().startswith(b'\xef\xbb\xbf')
 passed('빈 양식과 가상 예제 CSV를 실제 다운로드, UTF-8 BOM 확인')
 upload(args.output/'aggregate-routine-example.csv');page.locator('#csv-apply').click()
 expect(page.locator('#verdict')).to_have_text('판단 보류');expect(page.locator('#general-rollout-status')).to_have_text('최종 판단 대기')
 assert stored()[0]['counts']['complete'] is False;passed('관측 확인 없는 CSV는 승자와 확대를 확정하지 않음')
 upload();page.locator('#csv-ready').check();expect(page.locator('#csv-preview-result')).to_contain_text('B안 승자');page.locator('#csv-apply').click()
 expect(page.locator('#verdict')).to_have_text('B안 승자');expect(page.locator('#general-rollout-status')).to_have_text('확대 검토 가능')
 data=stored()[0];assert data['counts']['values']=={'totalA':'1000','hitsA':'120','withdrawA':'0','totalB':'1000','hitsB':'175','withdrawB':'0'}
 assert data['criteria']==before[0]['criteria'];assert data['plan']==before[0]['plan'];assert data['provenance']['owner']=='가상 사례 작성'
 page.reload();expect(page.locator('#hits-b')).to_have_value('175');expect(page.locator('#verdict')).to_have_text('B안 승자');passed('가상 정기점검 CSV 적용, 여정과 사전 기준 유지, 새로고침 복원')
 page.locator('#rail-home').click();page.locator('#portfolio-scope').select_option('mine');expect(page.locator('#home-metrics strong').first).to_have_text('1개')
 expect(page.locator('#dash-bars')).to_contain_text('12.00%');expect(page.locator('#dash-bars')).to_contain_text('17.50%');expect(page.locator('#home-statuses')).to_contain_text('확대 검토 가능')
 boxes=page.locator('#dashboard > :is(.home-panel,.decision-card)').evaluate_all('es=>es.map(e=>e.getBoundingClientRect().height)');assert len(boxes)==4 and max(boxes)-min(boxes)<1
 assert page.evaluate('document.documentElement.scrollHeight')==844;page.screenshot(path=str(args.output/'dashboard-mobile.png'))
 page.locator('#dash-bars button').first.click();page.locator('#rail-records').click();page.locator('#history-scope').select_option('mine');expect(page.locator('#dash-list')).to_contain_text('가상 사례 작성');expect(page.locator('#dash-list')).to_contain_text('2026-11-01 ~ 2026-11-28');expect(page.locator('#dash-list')).to_contain_text('aggregate-routine-example.csv');passed('대시보드 전환율과 상태, 실험 카드의 기간과 출처, 동일 크기 네 영역')
 page.locator('#dash-list .resume').first.click() if page.locator('#dash-list .resume').count() else page.locator('#dash-list>li button').first.click()
 # Open the document from the result panel, preserving all imported values.
 page.locator('details').filter(has=page.locator('#download-plan')).locator('summary').click();page.locator('#download-plan').click()
 expect(page.locator('#plan-rows')).to_contain_text('가상 사례 작성');expect(page.locator('#plan-rows')).to_contain_text('B안 승자')
 for selector,filename in [('#plan-md','imported-plan.md'),('#plan-pdf','imported-plan.pdf')]:
  with page.expect_download(timeout=45000) as dl:page.locator(selector).click()
  dl.value.save_as(args.output/filename)
 md=(args.output/'imported-plan.md').read_text(encoding='utf8');doc=fitz.open(args.output/'imported-plan.pdf');assert len(doc)==1
 pdftext=''.join(p.get_text() for p in doc)
 for text in ['175','120','가상 사례 작성','2026-11-01','2026-11-28','정기점검 예약 집계표','B안 승자','aggregate-routine-example.csv']:
  assert text in md,text;assert text in pdftext,text
 doc[0].get_pixmap(matrix=fitz.Matrix(1.5,1.5)).save(args.output/'prd-page.png');doc.close();page.locator('#plan-close').click();passed('실제 내려받은 PRD PDF 1쪽과 Markdown의 집계, 출처, 판정 근거 일치')
 # Invalid files must never alter the stored record or leave an older valid preview usable.
 lines=fixture.read_text(encoding='utf-8-sig').splitlines();invalids=[('missing.csv','\n'.join(lines[:2]).encode('utf8'),'각각 한 행'),('over.csv','\n'.join(lines).replace(',175,',',1001,').encode('utf8'),'배정인원보다'),('bad.csv',b'\xff\xfe\xff','UTF-8'),('big.csv',b'x'*65537,'64KB'),('wrong.xlsx',b'abc','.csv')]
 baseline=stored()
 for name,buffer,reason in invalids:
  upload();page.locator('#csv-file').set_input_files({'name':name,'mimeType':'text/csv','buffer':buffer});expect(page.locator('#csv-errors')).to_contain_text(reason);expect(page.locator('#csv-apply')).to_be_disabled();expect(page.locator('#csv-preview')).not_to_be_visible();expect(page.locator('#csv-errors')).to_be_focused();assert stored()==baseline
  if name=='over.csv':page.screenshot(path=str(args.output/'error-mobile.png'))
  page.locator('#csv-close').click()
 passed('잘못된 행, 인원 초과, 인코딩, 용량, 확장자의 이유 표시와 기존 기록 보호')
 upload();page.locator('#csv-ready').check();page.evaluate("()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='journey-comparator.history.v1')throw Error('test quota');return window.originalSetItem.call(this,k,v)};}")
 page.locator('#csv-apply').click();expect(page.locator('#csv-errors')).to_contain_text('저장하지 못해');assert stored()==baseline;page.evaluate('()=>{Storage.prototype.setItem=window.originalSetItem;}');page.locator('#csv-close').click();expect(page.locator('#hits-b')).to_have_value('175');passed('저장 실패 때 파일 적용 취소와 기존 집계 유지')
 page.locator('#hits-b').fill('122');expect(page.locator('#verdict')).to_have_text('판단 보류');expect(page.locator('#count-source')).to_contain_text('화면에서 수정');page.reload();expect(page.locator('#hits-b')).to_have_value('122');expect(page.locator('#count-source')).to_contain_text('화면에서 수정')
 page.locator('#rail-home').click();expect(page.locator('#dash-bars')).to_contain_text('12.20%');expect(page.locator('#dash-bars')).to_contain_text('판단 보류');passed('가져온 뒤 수정한 숫자와 출처 표시, 보류 판정과 대시보드 동기화')
 slow=context.new_page();slow.route('**/app.js',lambda route: ( __import__('time').sleep(1),route.continue_()))
 slow.goto(args.url,wait_until='commit');expect(slow.locator('#portfolio-scope')).to_be_disabled();expect(slow.locator('#portfolio-scope')).to_be_enabled();slow.locator('#portfolio-scope').select_option('mine');expect(slow.locator('#home-metrics strong').first).to_have_text('1개');slow.close();passed('느린 초기화 동안 범위 선택을 보호하고 준비 후 내 실험 유지')
 assert not errors,errors;assert not posts,posts;passed('자바스크립트 오류와 외부 POST 전송 0건')
 browser.close()
(args.output/'result.json').write_text(json.dumps({'url':args.url,'passed':len(checks),'checks':checks,'errors':errors,'posts':posts},ensure_ascii=False,indent=2),encoding='utf8')

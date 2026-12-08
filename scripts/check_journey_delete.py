"""Delete only synthetic experiments in a fresh Chrome test context, never the user's profile."""
import argparse,json
from pathlib import Path
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--url',required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
root=Path(__file__).resolve().parents[1];base=args.url.rstrip('/');key='journey-comparator.history.v1'
report={'url':base,'date':datetime.now(timezone.utc).isoformat(),'physicalPhone':False,'synthetic':True,'checks':[],'errors':[]}
expect.set_options(timeout=20000)
def data(page):return page.evaluate('(k)=>JSON.parse(localStorage.getItem(k)||"[]")',key)
def passed(name):
 report['checks'].append(name);save()
def save():(out/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
def history(page):
 page.locator('#rail-records').click();page.locator('#history-scope').select_option('all');page.locator('#filter-reset').click()
 expect(page.locator('#home-context')).not_to_contain_text('불러오는 중')
def select(page,ids):
 if page.locator('#selection-clear').is_enabled():page.locator('#selection-clear').click()
 for rid in ids:page.locator(f'#dash-list > li[data-record-id="{rid}"] .record-select').check()
def modal(page):
 page.locator('#delete-open').click();expect(page.locator('#delete-dialog')).to_be_visible()
def apply(page):page.locator('#delete-ready').check();page.locator('#delete-apply').click()
def backup(page,name):
 with page.expect_download(timeout=45000) as e:page.locator('#delete-backup').click()
 e.value.save_as(out/name)
 return out/name
def restore(page,path):
 page.locator('#backup-open').click();page.locator('#backup-file').set_input_files(path)
 expect(page.locator('#backup-preview')).to_be_visible();page.locator('#backup-apply').click();page.locator('#backup-view').click()
def csv_apply(page,path):
 page.locator('#csv-open').click();page.locator('#csv-file').set_input_files(path);expect(page.locator('#csv-preview')).to_be_visible()
 page.locator('#csv-ready').check();page.locator('#csv-apply').click()
def stats(page,n):
 page.locator('#rail-home').click();expect(page.locator('#home-metrics strong').first).to_have_text(str(n)+'개')
 counts=page.locator('#home-statuses strong').all_text_contents();assert sum(int(c.replace('개','')) for c in counts)==n
 return counts

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
 context=browser.new_context(viewport={'width':390,'height':844});page=context.new_page()
 page.on('pageerror',lambda e:report['errors'].append(str(e)))
 try:
  page.goto(base);expect(page.locator('#home-metrics strong').first).to_have_text('50개')
  page.locator('#dash-start').click();page.locator('#example').click()
  for name,value in [('sampleSize','1000'),('minLift','0.5'),('maxOptOut','2')]:page.locator(f'#criteria-form [name={name}]').fill(value)
  page.locator('#criteria-form button').click()
  fixture=root/'tool/journey-comparator/aggregate-routine-example.csv'
  csv_apply(page,fixture);csv_apply(page,root/'tool/journey-comparator/qa/backup-owned50/routine-updated.csv')
  custom=data(page)[0];assert len(custom['csvHistory'])==2
  ids=[custom['id'],'portfolio-case-001'];before=data(page)
  counts_before=stats(page,51);history(page)
  select(page,ids);expect(page.locator('#selection-count')).to_have_text('2개 선택')
  page.locator('#selection-count').scroll_into_view_if_needed();page.screenshot(path=str(out/'selected-records.png'))
  modal(page);expect(page.locator('#delete-apply')).to_be_disabled()
  expect(page.locator('#delete-items')).to_contain_text('CSV 이력 2개')
  assert page.evaluate('document.activeElement.id')=='delete-title'
  for _ in range(4):
   page.keyboard.press('Tab');assert page.evaluate('document.querySelector("#delete-dialog").contains(document.activeElement)')
  path=backup(page,'selected-before-delete.json');payload=json.loads(path.read_text(encoding='utf-8'))['records']
  assert payload==[r for r in before if r['id'] in ids]
  assert len(next(r for r in payload if r['id']==custom['id'])['csvHistory'])==2
  passed('확인 체크 전 삭제 비활성, 키보드 초점 유지, 선택한 두 실험과 CSV 이력 전체를 실제 백업')
  for width in [390,320]:
   page.set_viewport_size({'width':width,'height':844})
   assert page.locator('#delete-dialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
   page.locator('#delete-title').scroll_into_view_if_needed();page.screenshot(path=str(out/f'delete-preview-{width}.png'))
  for width,height in [(375,812),(844,390)]:
   page.set_viewport_size({'width':width,'height':height});page.emulate_media(reduced_motion='reduce',color_scheme='dark')
   page.evaluate('document.documentElement.style.fontSize="20px"')
   assert page.locator('#delete-dialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
   page.locator('#delete-ready').scroll_into_view_if_needed();expect(page.locator('#delete-ready')).to_be_visible()
  page.evaluate('document.documentElement.style.fontSize=""');page.emulate_media(color_scheme='light');page.set_viewport_size({'width':320,'height':844})
  page.keyboard.press('Escape');assert data(page)==before
  expect(page.locator('#delete-dialog')).not_to_be_visible()
  passed('390px와 320px 확인 창 가로 넘침 없음, Escape 취소 시 모든 기록 유지')
  modal(page);page.locator('#delete-cancel').click();assert data(page)==before
  stale=context.new_page();stale.goto(base+'/?view=history&scope=all')
  stale_row=stale.locator(f'#dash-list > li[data-record-id="{custom["id"]}"]')
  stale_row.get_by_text('실험 관리',exact=True).click();stale_row.get_by_text('실험명 변경',exact=True).click()
  modal(page);apply(page);expect(page.locator('#delete-dialog')).not_to_be_visible()
  remaining=data(page);assert remaining==[r for r in before if r['id'] not in ids]
  stale_row.locator('[name=experimentName]').fill('삭제 전 화면의 늦은 수정')
  stale_row.locator('input[value="이름 저장"]').click()
  assert data(stale)==remaining;expect(stale.locator('#history-status')).to_contain_text('다른 탭')
  stale.close();passed('삭제 전부터 열려 있던 다른 탭의 저장으로 삭제한 실험이 되살아나지 않음')
  page.reload();expect(page.locator('#search-result')).to_have_text('실험 49건');assert data(page)==remaining
  counts_after=stats(page,49)
  # Removed one final hold (custom 122) and one expansion candidate (base 175).
  assert list(map(lambda x:int(x.replace('개','')),counts_after))==[int(counts_before[0].replace('개','')),int(counts_before[1].replace('개',''))-1,int(counts_before[2].replace('개',''))-1]
  page.screenshot(path=str(out/'dashboard-after-delete.png'))
  passed('두 실험만 삭제, 새로고침 후 49개 유지와 보류 및 확대 검토 가능 건수 각각 1 감소')
  history(page);restore(page,path);page.reload();expect(page.locator('#search-result')).to_have_text('실험 51건')
  for old in payload:assert next(r for r in data(page) if r['id']==old['id'])==old
  passed('삭제 전 백업을 가져오면 원래 ID, 집계, 출처, 기준과 CSV 이전 이력 모두 복원')
  page.locator('#experiment-search').fill('없는-실험-검색어');expect(page.locator('#selection-count')).to_have_text('0개 선택')
  expect(page.locator('#select-visible')).to_be_disabled();expect(page.locator('#delete-open')).to_be_disabled()
  page.locator('#filter-reset').click();select(page,ids)
  page.locator('#experiment-search').fill('없는-실험-검색어');expect(page.locator('#selection-count')).to_have_text('0개 선택')
  page.locator('#filter-reset').click();page.locator('#experiment-search').fill('정기점검')
  visible=page.locator('#dash-list > li:visible').count();page.locator('#select-visible').check()
  expect(page.locator('#selection-count')).to_have_text(str(visible)+'개 선택')
  modal(page);assert page.locator('#delete-items > li').count()==visible;page.locator('#delete-cancel').click()
  passed('검색 결과만 모두 선택, 숨겨진 선택 제거와 결과가 없는 경우 삭제 방지')
  page.locator('#filter-reset').click();select(page,ids);modal(page)
  saved=data(page)
  page.evaluate("""()=>{window.originalSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='journey-comparator.history.v1')throw new DOMException('Test quota','QuotaExceededError');return originalSet.call(this,k,v);};}""")
  apply(page);expect(page.locator('#delete-error')).to_contain_text('기존 실험은 그대로')
  assert data(page)==saved
  page.evaluate('()=>{Storage.prototype.setItem=window.originalSet;}');page.locator('#delete-cancel').click()
  passed('저장 실패를 주입하면 삭제 성공으로 표시하지 않고 기존 모든 실험 보존')
  select(page,ids);modal(page)
  other=context.new_page();other.goto(base+'/?view=history&scope=all')
  row=other.locator(f'#dash-list > li[data-record-id="{custom["id"]}"]')
  row.get_by_text('실험 관리',exact=True).click();row.get_by_text('실험명 변경',exact=True).click()
  row.locator('[name=experimentName]').fill('다른 탭에서 수정한 정기점검')
  row.locator('input[value="이름 저장"]').click()
  external=data(other);apply(page);expect(page.locator('#delete-error')).to_contain_text('다른 탭')
  assert data(page)==external
  page.locator('#delete-cancel').click();other.close();page.reload()
  passed('다른 탭의 변경을 감지하면 삭제 중단, 최신 수정값과 기록 보존')
  page.locator('#filter-reset').click();page.locator('#select-visible').check();modal(page)
  expect(page.locator('#delete-summary')).to_contain_text('51개 삭제 예정')
  apply(page);page.reload();expect(page.locator('#search-result')).to_have_text('실험 0건')
  assert data(page)==[];expect(page.locator('#delete-open')).to_be_disabled()
  stats(page,0);page.reload();expect(page.locator('#home-metrics strong').first).to_have_text('0개')
  assert data(page)==[];page.screenshot(path=str(out/'dashboard-empty.png'))
  passed('전체 삭제 후 0개 빈 상태와 재시작 유지, 기본 50개 자동 재생성 없음')
  history(page);restore(page,path);page.reload();expect(page.locator('#search-result')).to_have_text('실험 2건')
  assert {r['id'] for r in data(page)}==set(ids)
  assert next(r for r in data(page) if r['id']==custom['id'])==custom
  passed('전체 삭제 뒤 선택 백업만 복원하면 두 실험과 CSV 이력만 복원, 50개 재생성 없음')
  legacy=[{**before[1],'id':'legacy-full-'+str(i),'caseId':None} for i in range(100)]
  legacy_context=browser.new_context(viewport={'width':390,'height':844})
  legacy_context.add_init_script('if(!localStorage.getItem('+json.dumps(key)+'))localStorage.setItem('+json.dumps(key)+','+json.dumps(json.dumps(legacy))+');')
  full=legacy_context.new_page();full.goto(base+'/?view=history&scope=all')
  expect(full.locator('#home-context')).to_contain_text('저장 한도 100개')
  select(full,['legacy-full-0']);modal(full);apply(full);full.reload()
  expect(full.locator('#search-result')).to_have_text('실험 99건');assert len(data(full))==99
  passed('저장 한도 100개인 기존 브라우저도 선택 삭제로 공간 확보, 새로고침 후 99개 유지')
  assert report['errors']==[];report['passed']=len(report['checks']);report['complete']=True
 except Exception as error:
  report['complete']=False;report['failure']=str(error);page.screenshot(path=str(out/'failure.png'));raise
 finally:save();browser.close()
print(json.dumps({'complete':report['complete'],'passed':report.get('passed')}))

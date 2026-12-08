"""Replace synthetic CSV aggregates in the same experiment and verify previews."""
import argparse,csv,io,json
from pathlib import Path
import pymupdf
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--url',required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
root=Path(__file__).resolve().parents[1];fixture=root/'tool/journey-comparator/aggregate-routine-example.csv'
data=list(csv.reader(io.StringIO(fixture.read_text(encoding='utf-8-sig'))))
for row in data[1:]:
 row[6]='2026-11-02';row[7]='2026-11-29';row[8]='정기점검 재집계표 (가상)';row[9]='가상 집계 검토'
data[2][4]='122'
out=io.StringIO(newline='');csv.writer(out).writerows(data);updated=args.output/'routine-updated.csv';updated.write_bytes(out.getvalue().encode('utf-8-sig'))
checks=[];errors=[];posts=[];expect.set_options(timeout=25000)
def passed(name):checks.append(name);print('통과: '+name,flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge');ctx=browser.new_context(viewport={'width':390,'height':844});page=ctx.new_page()
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:posts.append(r.url) if r.method=='POST' else None)
 page.goto(args.url);page.get_by_role('button',name='＋ 새 실험 설계',exact=True).click();page.locator('#example').click()
 for key,value in [('sampleSize','1000'),('minLift','0.5'),('maxOptOut','2')]:page.locator(f'#criteria-form [name={key}]').fill(value)
 page.locator('#criteria-form button').click()
 def records():return json.loads(page.evaluate("localStorage.getItem('journey-comparator.history.v1')"))
 def upload(file):
  page.locator('#csv-open').click();page.locator('#csv-file').set_input_files(file);expect(page.locator('#csv-preview')).to_be_visible()
 upload(fixture);expect(page.locator('#csv-changes')).to_be_hidden();page.locator('#csv-ready').check();page.locator('#csv-apply').click();expect(page.locator('#verdict')).to_have_text('B안 승자');baseline=records()
 # Legacy imports did not store a revision number. Exercise compatibility.
 page.evaluate("()=>{let r=JSON.parse(localStorage.getItem('journey-comparator.history.v1'));delete r[0].csvImport.revision;localStorage.setItem('journey-comparator.history.v1',JSON.stringify(r));}");page.reload();baseline=records();expect(page.locator('#csv-open')).to_have_text('CSV 새 파일로 갱신');passed('이전 버전 CSV 기록에서 갱신 버튼 제공')
 upload(updated);expect(page.locator('#csv-ready')).not_to_be_checked();expect(page.locator('#csv-new-counts')).to_be_hidden()
 row=page.locator('#csv-count-changes tr').filter(has_text='B안 목표 달성');expect(row).to_contain_text('175');expect(row).to_contain_text('122');expect(row).to_contain_text('53명 감소')
 expect(page.locator('#csv-change-summary')).to_contain_text('4개 입력 항목');expect(page.locator('#csv-source-changes')).to_contain_text('2026-11-01 ~ 2026-11-28');expect(page.locator('#csv-source-changes')).to_contain_text('2026-11-02 ~ 2026-11-29');expect(page.locator('#csv-source-changes')).to_contain_text('가상 집계 검토');assert records()==baseline;passed('인원 감소와 출처 세 항목 변경을 저장 전 비교')
 old=page.locator('.csv-verdict-comparison section').nth(0);new=page.locator('.csv-verdict-comparison section').nth(1)
 expect(old).to_contain_text('B안 승자');expect(old).to_contain_text('확대 검토 가능');expect(new).to_contain_text('최종 판단 대기');page.locator('#csv-ready').check();expect(new).to_contain_text('판단 보류');expect(new).to_contain_text('최종 확대 보류');expect(new).to_contain_text('신뢰구간');expect(page.locator('#csv-verdict-summary')).to_contain_text('현재: B안 승자 / 확대 검토 가능');expect(page.locator('#csv-verdict-summary')).to_contain_text('적용 후: 판단 보류 / 최종 확대 보류');assert records()==baseline;passed('관측 재확인 전후 판정 비교와 기존 판정 유지')
 for w in [390,320]:
  page.set_viewport_size({'width':w,'height':844});assert page.locator('#csv-dialog').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
  for selector,name in [('#csv-count-changes','counts'),('#csv-source-changes','source'),('#csv-preview-result','decision')]:
   page.locator(selector).scroll_into_view_if_needed();page.screenshot(path=str(args.output/f'{name}-{w}.png'))
 page.set_viewport_size({'width':390,'height':844});page.locator('#csv-close').click();expect(page.locator('#csv-open')).to_be_focused();assert records()==baseline;passed('모바일 390/320 비교표와 판정 가로 넘침 없음, 취소와 키보드 복귀')
 upload(updated);page.locator('#csv-file').set_input_files({'name':'invalid.csv','mimeType':'text/csv','buffer':updated.read_bytes().replace(b',122,',b',1001,')});expect(page.locator('#csv-errors')).to_contain_text('배정인원보다');expect(page.locator('#csv-preview')).to_be_hidden();expect(page.locator('#csv-apply')).to_be_disabled();assert records()==baseline;page.locator('#csv-close').click();passed('오류 파일로 바꾸면 이전 비교 폐기, 기존 기록 보존')
 upload(updated);page.locator('#csv-ready').check();page.evaluate("()=>{window.setItemOriginal=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='journey-comparator.history.v1')throw Error('test quota');return window.setItemOriginal.call(this,k,v)};}");page.locator('#csv-apply').click();expect(page.locator('#csv-errors')).to_contain_text('저장하지 못해');assert records()==baseline;page.evaluate('()=>{Storage.prototype.setItem=window.setItemOriginal;}');page.locator('#csv-close').click();passed('갱신 저장 실패 시 기존 집계와 적용 횟수 보존')
 # Compare against the currently edited values, not only the previous CSV snapshot.
 page.locator('#hits-b').fill('174');edited=records();upload(updated);expect(page.locator('#csv-count-changes tr').filter(has_text='B안 목표 달성')).to_contain_text('52명 감소');expect(page.locator('#csv-count-changes tr').filter(has_text='B안 목표 달성')).to_contain_text('174');page.locator('#csv-close').click();assert records()==edited;page.locator('#hits-b').fill('175');passed('직접 수정한 현재 저장값을 기준으로 비교')
 upload(updated);page.locator('#csv-ready').check();page.locator('#csv-apply').click();expect(page.locator('#verdict')).to_have_text('판단 보류');expect(page.locator('#general-rollout-status')).to_have_text('최종 확대 보류')
 latest=records();assert len(latest)==1 and latest[0]['id']==baseline[0]['id'];assert latest[0]['criteria']==baseline[0]['criteria'];assert latest[0]['plan']==baseline[0]['plan'];assert latest[0]['csvImport']['revision']==2;assert latest[0]['csvImport']['fileName']=='routine-updated.csv';assert latest[0]['provenance']['owner']=='가상 집계 검토';passed('같은 실험 갱신, 새 파일명과 적용 횟수 저장, 여정과 기준 유지')
 page.reload();expect(page.locator('#hits-b')).to_have_value('122');expect(page.locator('#count-source')).to_contain_text('routine-updated.csv');expect(page.locator('#count-source')).to_contain_text('2번째 적용');page.locator('#rail-home').click();page.locator('#portfolio-scope').select_option('mine');expect(page.locator('#home-metrics strong').first).to_have_text('1개');expect(page.locator('#dash-bars')).to_contain_text('12.20%');expect(page.locator('#dash-bars')).to_contain_text('최종 확대 보류')
 page.screenshot(path=str(args.output/'dashboard-mobile.png'));page.locator('#rail-records').click();page.locator('#history-scope').select_option('mine');expect(page.locator('#dash-list')).to_contain_text('가상 집계 검토');expect(page.locator('#dash-list')).to_contain_text('2026-11-02 ~ 2026-11-29');expect(page.locator('#dash-list')).to_contain_text('routine-updated.csv');passed('새로고침 후 대시보드와 기록 카드의 최신 숫자, 출처, 판정 일치')
 page.locator('#dash-list>li button').first.click();page.get_by_role('button',name='실험 PRD 받기',exact=True).click();expect(page.locator('#plan-rows')).to_contain_text('가상 집계 검토')
 for selector,name in [('#plan-md','updated-plan.md'),('#plan-pdf','updated-plan.pdf')]:
  with page.expect_download(timeout=45000) as dl:page.locator(selector).click()
  dl.value.save_as(args.output/name)
 md=(args.output/'updated-plan.md').read_text(encoding='utf8');doc=pymupdf.open(args.output/'updated-plan.pdf');assert len(doc)==1;text=doc[0].get_text()
 for value in ['122','120','정기점검 재집계표','가상 집계 검토','2026-11-02','2026-11-29','판단 보류','최종 확대 보류','routine-updated.csv']:
  assert value in md,value;assert value in text,value
 for value in ['가상 사례 작성','aggregate-routine-example.csv']:assert value not in text,value
 doc[0].get_pixmap(matrix=pymupdf.Matrix(1.5,1.5)).save(args.output/'updated-prd-page.png');doc.close();page.locator('#plan-close').click();passed('실제 PRD PDF 1쪽과 Markdown에 최신 집계, 출처, 판정 반영')
 upload(updated);expect(page.locator('#csv-change-summary')).to_contain_text('입력 항목은 같습니다');expect(page.locator('#csv-ready')).not_to_be_checked();page.locator('#csv-close').click();passed('동일 파일 재선택 시 변경 없음과 관측 재확인 안내')
 assert not errors,errors;assert not posts,posts;passed('자바스크립트 오류와 외부 POST 전송 0건')
 browser.close()
(args.output/'result.json').write_text(json.dumps({'url':args.url,'passed':len(checks),'checks':checks,'errors':errors,'posts':posts},ensure_ascii=False,indent=2),encoding='utf8')

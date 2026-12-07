"""Open, judge, save and restore every synthetic case through the real UI."""
import argparse,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import pymupdf

parser=argparse.ArgumentParser();parser.add_argument('--url',default='http://127.0.0.1:8844/');parser.add_argument('--output',type=Path,required=True)
args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
cases=json.loads((Path(__file__).resolve().parents[1]/'tool/journey-comparator/cases.json').read_text(encoding='utf8'))['cases']
results=[];errors=[];requests=[];pdfs=[]
expect.set_options(timeout=30000)
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge');context=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True);page=context.new_page();page.set_default_timeout(30000)
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url) if r.url.endswith('/api/design') else None)
 def home():
  page.locator('#rail-home').click();expect(page.locator('#home-metrics strong')).to_have_count(6)
 def layout(prefix):
  for w,h in [(390,844),(1366,768),(1497,616)]:
   page.set_viewport_size({'width':w,'height':h});page.evaluate('document.fonts.ready')
   dims=page.evaluate('[document.documentElement.scrollWidth,document.documentElement.scrollHeight]');assert dims==[w,h],(prefix,dims,w,h)
   sizes=page.locator('#dashboard > :is(.home-panel,.decision-card)').evaluate_all('es=>es.map(e=>[e.getBoundingClientRect().height,e.clientHeight,e.scrollHeight])')
   assert len(sizes)==4 and max(s[0] for s in sizes)-min(s[0] for s in sizes)<1,sizes
   assert all(s[2]<=s[1]+1 for s in sizes),sizes
   page.screenshot(path=str(args.output/f'{prefix}-{w}.png'))
  page.set_viewport_size({'width':390,'height':844})
 page.goto(args.url,wait_until='domcontentloaded');expect(page.locator('#case-library')).to_be_enabled();expect(page.locator('#readiness-score')).to_have_text('통과 30 / 30')
 page.locator('#dashboard-demo').click();expect(page.locator('#home-metrics strong')).to_have_text(['50개','45개','5개','35개','50개','50개'])
 expect(page.locator('#home-statuses strong')).to_have_text(['20개','25개','5개']);layout('preview50')
 assert page.evaluate("localStorage.getItem('journey-comparator.history.v1')") is None
 page.locator('#dashboard-demo').click();page.locator('#case-library').click()
 expect(page.locator('#case-result-count')).to_have_text('50 / 50개');page.locator('#case-category').select_option('시승');expect(page.locator('#case-result-count')).to_have_text('5 / 50개')
 page.locator('#case-verdict').select_option('확대 검토 가능');expect(page.locator('#case-result-count')).to_have_text('0 / 50개');page.keyboard.press('Escape')
 for i,case in enumerate(cases):
  page.locator('#case-library').click();page.locator('#case-search').fill(case['name']);expect(page.locator('#case-result-count')).to_have_text('1 / 50개')
  page.locator(f'#case-library-list [data-record-id="{case["id"]}"]').click()
  expect(page.locator('#source')).to_have_text('가상 사례에서 시작')
  expect(page.locator('#path-a li')).to_have_count(4);expect(page.locator('#path-b li')).to_have_count(4)
  expect(page.locator('#path-a')).to_contain_text(case['inputs']['a']);expect(page.locator('#path-b')).to_contain_text(case['inputs']['b'])
  expect(page.locator('#verdict')).to_have_text(case['expected']['winner']);expect(page.locator('#general-rollout-status')).to_have_text(case['expected']['rollout'])
  expect(page.locator('#count-source')).to_contain_text('가상 캠페인')
  page.reload(wait_until='domcontentloaded');expect(page.locator('#source')).to_have_text('가상 사례에서 시작')
  expect(page.locator('#verdict')).to_have_text(case['expected']['winner']);expect(page.locator('#general-rollout-status')).to_have_text(case['expected']['rollout'])
  for field in ['totalA','hitsA','totalB','hitsB','withdrawA','withdrawB']:
   expect(page.locator(f'#counts [name={field}]')).to_have_value(str(case['counts']['values'].get(field,'')))
  history=page.evaluate("JSON.parse(localStorage.getItem('journey-comparator.history.v1'))")
  assert len(history)==i+1 and history[0]['caseId']==case['id']
  if i in (0,4,49):
   page.locator('#workspace-plan').click()
   with page.expect_download() as download:page.locator('#plan-pdf').click()
   path=args.output/f'{case["id"]}-prd.pdf';download.value.save_as(path)
   with pymupdf.open(path) as doc:
    assert len(doc)==1;doc[0].get_pixmap(matrix=pymupdf.Matrix(1.5,1.5)).save(args.output/f'{case["id"]}-prd.png')
   pdfs.append({'case':case['id'],'pages':1});page.locator('#plan-close').click()
  home();expect(page.locator('#home-metrics strong').first).to_have_text(str(i+1)+'개')
  results.append({'id':case['id'],'name':case['name'],'scenario':case['scenario'],'winner':case['expected']['winner'],'rollout':case['expected']['rollout'],'status':'PASS','restored':True})
  (args.output/'result.json').write_text(json.dumps({'url':args.url,'synthetic':True,'cases':results,'errors':errors,'designRequests':requests,'pdfs':pdfs},ensure_ascii=False,indent=2),encoding='utf8')
  print(case['id'],'PASS',flush=True)
 expect(page.locator('#home-metrics strong')).to_have_text(['50개','45개','5개','35개','50개','50개']);expect(page.locator('#home-statuses strong')).to_have_text(['20개','25개','5개']);layout('saved50')
 page.locator('#home-statuses a').filter(has_text='확대 보류').click();expect(page.locator('#dash-list > li:visible')).to_have_count(25);home()
 page.locator('#verification-bars .verification-bar').nth(1).click();expect(page.locator('#dashboard-detail-body li')).to_have_count(11);page.keyboard.press('Escape')
 assert not errors,errors;assert not requests,requests
 browser.close()
print(json.dumps({'passed':len(results),'pdfPages':pdfs,'errors':errors,'restoredRecords':50},ensure_ascii=False))

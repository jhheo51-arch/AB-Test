"""Verify the no-LLM experiment and PRD flow in an isolated mobile browser."""
import argparse, functools, http.server, json, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import pymupdf

parser=argparse.ArgumentParser()
parser.add_argument('--local',action='store_true')
parser.add_argument('--url',default='https://ab-journey-preview.jhheo5163.workers.dev/')
parser.add_argument('--output',type=Path,default=Path(tempfile.gettempdir())/'journey-manual-check')
args=parser.parse_args(); args.output.mkdir(exist_ok=True,parents=True)
root=Path(__file__).resolve().parents[1]
if args.local:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self,*args):pass
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root/'tool/journey-comparator')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    args.url=f'http://127.0.0.1:{server.server_port}/'
values={
 'name':'직접 설계한 예약 링크 비교',
 'hypothesis':'가상 정기점검 캠페인에서 상담 링크 대신 예약 바로가기 링크를 안내하면 예약 완료율이 높아지는지 확인합니다.',
 'a0':'정기점검 대상 고객에게 첫 안내', 'a1':'1일 대기','a2':'미예약이며 수신 동의 유지','a3':'상담 문의 링크로 재안내',
 'b0':'정기점검 대상 고객에게 첫 안내', 'b1':'1일 대기','b2':'미예약이며 수신 동의 유지','b3':'예약 바로가기 링크로 재안내',
 'assignment':'수신 동의한 미예약 고객을 고객 단위로 1:1 무작위 배정합니다. 이미 예약한 고객은 제외합니다.',
 'metric':'배정 고객의 28일 내 예약 완료율. 보호 지표는 수신 철회율입니다.',
 'stopping':'실험 전에 정한 각 안의 목표 표본 수에 도달하고 마지막 배정 고객의 28일 관측을 마치면 종료합니다.',
 'data':'캠페인 배정 명부: A/B별 고유 배정 고객 수\n예약 완료 기록: 같은 고객과 관측 기간의 예약 완료 인원\n수신 동의 이력: 같은 관측 기간의 수신 철회 인원'}
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge')
    context=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
    p=context.new_page(); api=[]; errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/api/status',lambda r:r.fulfill(json={'configured':False}))
    p.route('**/api/design',lambda r:(api.append(r.request.url),r.abort()))
    p.goto(args.url); p.locator('#dash-start').click(); p.locator('#manual-start').click()
    p.locator('#manual-design button[type=submit]').click()
    assert p.evaluate("localStorage.getItem('journey-comparator.history.v1')") is None
    for key,value in values.items():p.locator(f'#manual-design [name={key}]').fill(value)
    p.locator('#manual-design [name=data]').fill('\n'.join(['집계']*7))
    p.locator('#manual-design button[type=submit]').click()
    expect(p.locator('#manual-entry')).to_be_visible()
    p.locator('#manual-design [name=data]').fill(values['data'])
    p.locator('#manual-design button[type=submit]').click()
    expect(p.locator('#source')).to_have_text('직접 작성한 설계')
    expect(p.locator('#verdict')).to_have_text('결과 대기')
    for key,value in [('sampleSize','1000'),('minLift','0.5'),('maxOptOut','2')]:
        p.locator(f'#criteria-form [name={key}]').fill(value)
    p.locator('#criteria-form button').click()
    p.locator('#workspace-plan').click()
    expect(p.locator('#plan-rows')).to_contain_text('상담 문의 링크')
    expect(p.locator('#plan-rows')).to_contain_text('캠페인 배정 명부')
    with p.expect_download() as dl:p.locator('#plan-md').click()
    dl.value.save_as(args.output/'실험전_PRD.md')
    assert '결과 대기' in (args.output/'실험전_PRD.md').read_text(encoding='utf-8-sig')
    p.locator('#plan-close').click()
    for key,value in [('total-a','1000'),('hits-a','120'),('total-b','1000'),('hits-b','175'),('withdraw-a','0'),('withdraw-b','0')]:
        p.locator('#'+key).fill(value)
    p.locator('#counts-ready').check()
    expect(p.locator('#general-rollout-status')).to_have_text('확대 검토 가능')
    p.locator('#withdraw-b').fill('30')
    expect(p.locator('#verdict')).to_have_text('B안 승자')
    expect(p.locator('#general-rollout-status')).to_have_text('최종 확대 보류')
    p.reload(wait_until='domcontentloaded'); expect(p.locator('#source')).to_have_text('직접 작성한 설계',timeout=30000)
    expect(p.locator('#hits-b')).to_have_value('175')
    expect(p.locator('#withdraw-b')).to_have_value('30')
    p.locator('#workspace-plan').click()
    with p.expect_download(timeout=60000) as dl:p.locator('#plan-pdf').click()
    dl.value.save_as(args.output/'실험후_PRD.pdf')
    with pymupdf.open(args.output/'실험후_PRD.pdf') as pdf:
        assert len(pdf)==1, f'PRD가 {len(pdf)}쪽입니다.'
        text=''.join(page.get_text() for page in pdf)
        assert all(x in text for x in ['직접 설계한','175','최종 확대 보류','예약 바로가기'])
        for i,page in enumerate(pdf):page.get_pixmap(matrix=pymupdf.Matrix(1,1)).save(args.output/f'prd-page-{i+1}.png')
    p.locator('#plan-close').click()
    p.locator('#rail-home').click(); expect(p.locator('#home-total')).not_to_have_text('',timeout=30000)
    expect(p.locator('#home-context')).to_contain_text(values['name'])
    expect(p.locator('#home-verdict')).to_contain_text('최종 확대 보류')
    assert p.evaluate('document.documentElement.scrollWidth')==390
    p.screenshot(path=str(args.output/'manual-mobile.png'))
    # Long, multiline plans must remain one-page PDFs while Markdown preserves the full text.
    p.locator('#dash-start').click(); p.locator('#manual-start').click()
    for key,value in values.items():
        long = ('장문 검증 '+value+' ')*60
        limit=80 if key=='name' else 1800 if key=='hypothesis' else 700
        if key=='data':long='\n'.join(('집계 항목 '+str(i)+' '+'가상 자료 설명 '*45)[:480] for i in range(6));limit=3000
        p.locator(f'#manual-design [name={key}]').fill(long[:limit])
    p.locator('#manual-design button[type=submit]').click(); p.locator('#workspace-plan').click()
    with p.expect_download(timeout=60000) as dl:p.locator('#plan-pdf').click()
    dl.value.save_as(args.output/'장문_PRD.pdf')
    with pymupdf.open(args.output/'장문_PRD.pdf') as pdf:
        assert len(pdf)==1, f'장문 PRD가 {len(pdf)}쪽입니다.'
        assert '…' in pdf[0].get_text()
        assert all(0<=b[0]<b[2]<=pdf[0].rect.width and 0<=b[1]<b[3]<=pdf[0].rect.height for b in pdf[0].get_text('blocks') if b[4].strip())
        pdf[0].get_pixmap(matrix=pymupdf.Matrix(1,1)).save(args.output/'prd-long-page-1.png')
    with p.expect_download() as dl:p.locator('#plan-md').click()
    dl.value.save_as(args.output/'장문_PRD.md')
    assert len((args.output/'장문_PRD.md').read_text(encoding='utf-8-sig'))>9000
    assert not api and not errors,(api,errors)
    result={'url':args.url,'status':'PASS','designRequests':len(api),'pageErrors':errors,'checks':['빈 계획 차단','집계 항목 제한','AI 없이 작성','기준 저장','실험 전 PRD 내려받기','승자와 확대 보류','새로고침 복원','실험 후 PDF','모바일 홈 반영']}
    (args.output/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    context.close();browser.close()
print('직접 설계, PRD, 판정과 복원 검사 통과 / Gemini 요청 0건')

"""Record the live Journey Lab demo with synthetic counts; never publish the video."""
import argparse
import json
import subprocess
import time
from pathlib import Path
import imageio_ffmpeg
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser()
parser.add_argument('--output',type=Path,required=True)
parser.add_argument('--quick',action='store_true')
parser.add_argument('--manual-only',action='store_true',help='Record direct design without depending on Gemini availability')
args=parser.parse_args()
out=args.output.resolve(); out.mkdir(parents=True,exist_ok=True)
base='https://ab-journey-preview.jhheo5163.workers.dev/'
timeline=[]; checks={}; errors=[]
expect.set_options(timeout=30000)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge')
    options={} if args.quick else {'record_video_dir':str(out/'raw'),'record_video_size':{'width':1600,'height':900}}
    context=browser.new_context(viewport={'width':1600,'height':900},accept_downloads=True,**options)
    page=context.new_page(); started=time.monotonic(); video=page.video
    requests=[]; phase='ai'; pdf_pages={}
    page.on('request',lambda r:requests.append({'phase':phase,'url':r.url}) if r.url.endswith('/api/design') else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""addEventListener('DOMContentLoaded',()=>{
      const dot=document.createElement('div');
      dot.style.cssText='position:fixed;left:-100px;top:-100px;width:22px;height:22px;border:3px solid #127ac4;background:#a5dbff66;border-radius:50%;pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%);';
      document.body.append(dot);
      addEventListener('mousemove',e=>{dot.style.left=e.clientX+'px';dot.style.top=e.clientY+'px'});
      addEventListener('mousedown',()=>dot.style.background='#127ac4bb');
      addEventListener('mouseup',()=>dot.style.background='#a5dbff66');
    });""")
    def mark(title,text,seconds=4):
        now=time.monotonic()-started
        if timeline:timeline[-1]['end']=now
        timeline.append({'start':now,'end':None,'title':title,'text':text})
        page.wait_for_timeout(80 if args.quick else seconds*1000)
        page.screenshot(path=str(out/f"scene-{len(timeline):02}.png"))
    def click(selector):
        locator=page.locator(selector);locator.scroll_into_view_if_needed()
        box=locator.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2,steps=18)
        page.wait_for_timeout(20 if args.quick else 300);locator.click()
    def focus(selector):
        page.locator(selector).evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        page.wait_for_timeout(30 if args.quick else 400)
    def fill(selector,value):
        page.locator(selector).fill(str(value));page.wait_for_timeout(30 if args.quick else 180)
    def criteria(sample,lift,guard):
        for key,value in [('sampleSize',sample),('minLift',lift),('maxOptOut',guard)]:fill(f'#criteria-form [name={key}]',value)
        click('#criteria-form button')
    def provenance(location):
        click('details:has(#provenance) > summary')
        for key,value in [('location',location),('period','2026-11'),('owner','시연용 CRM 담당자(가상)')]:fill(f'#provenance [name={key}]',value)
        focus('#provenance')
    def counts(a_total,a_hits,b_total,b_hits,a_withdraw,b_withdraw):
        for key,value in [('total-a',a_total),('hits-a',a_hits),('total-b',b_total),('hits-b',b_hits),('withdraw-a',a_withdraw),('withdraw-b',b_withdraw)]:fill('#'+key,value)
        page.locator('#counts-ready').check()
    def download(selector,name):
        with page.expect_download(timeout=60000) as dl:click(selector)
        target=out/name;dl.value.save_as(target);return target
    def pdf_view(path):
        import pymupdf,base64
        with pymupdf.open(path) as document:
            assert len(document)==1,(path.name,len(document))
            pdf_pages[path.name]=len(document)
            raw=document[0].get_pixmap(matrix=pymupdf.Matrix(1.6,1.6)).tobytes('png')
        viewer=out/'PRD_파일미리보기.html'
        viewer.write_text('<!doctype html><html lang="ko"><meta charset="utf-8"><title>내려받은 PRD 파일</title><style>body{margin:0;background:#edf1f5;font-family:Arial,sans-serif}header{height:44px;background:#17374f;color:white;display:flex;align-items:center;justify-content:space-between;padding:0 28px;font-size:18px}main{text-align:center;padding:12px}img{height:820px;box-shadow:0 4px 20px #132a4133}</style><header><span>내려받은 PDF 파일 미리보기</span><span>1 / 1 페이지</span></header><main><img alt="실제 다운로드한 PRD 한 페이지" src="data:image/png;base64,'+base64.b64encode(raw).decode()+'"></main></html>',encoding='utf8')
        saved=page.url;page.goto(viewer.as_uri());return saved
    page.goto(base,wait_until='domcontentloaded');page.evaluate('document.fonts.ready')
    expect(page.locator('#home-total')).not_to_have_text('',timeout=30000)
    assert page.evaluate("localStorage.getItem('journey-comparator.history.v1')") is None
    mark('기록이 없는 화면에서 새 실험을 만듭니다','50개 가상 사례를 둘러본 뒤, Gemini 설계와 직접 작성으로 PRD와 결과까지 확인합니다.' if not args.manual_only else '50개 가상 사례를 둘러본 뒤, 빈 양식부터 직접 설계하고 PRD와 결과를 만들어 보겠습니다.',4)
    expect(page.locator('#case-library')).to_be_enabled()
    click('#case-library');expect(page.locator('#case-result-count')).to_have_text('50 / 50개')
    mark('50개 가상 캠페인에서 내 업무와 가까운 사례를 찾습니다','10개 분야의 여정, 집계와 예상 판정을 준비했습니다. 실제 캠페인 성과는 아닙니다.',5)
    page.locator('#case-category').select_option('정기점검');expect(page.locator('#case-result-count')).to_have_text('5 / 50개')
    mark('분야와 판정으로 사례를 좁혀 볼 수 있습니다','사례를 열면 내 실험에 복사됩니다. 여기서는 빈 화면부터 새로 만들어 보겠습니다.',5)
    page.keyboard.press('Escape');click('#dashboard-demo');expect(page.locator('#home-metrics strong').first).to_have_text('50개')
    mark('대시보드는 최근 한 건이 아닌 전체 실험을 집계합니다','가상 50개 현황과 확대 상태를 봅니다. 오른쪽 아래 30개 검증 이력은 별도 기능 검사 기록입니다.',6)
    click('#dashboard-demo');expect(page.locator('#home-metrics strong').first).to_have_text('0개')
    if not args.manual_only:
        click('#dash-start')
        expect(page.locator('#situation')).to_have_value('')
        mark('상황과 비교할 두 안을 직접 입력합니다','정기점검 예약을 늘리기 위해, 재안내 시점만 다르게 비교합니다.',3)
        fill('#situation','가상 정기점검 캠페인입니다. 예약을 늘리고 싶어요. A안은 첫 안내 다음 날, B안은 이틀 뒤 미예약 고객에게만 재안내합니다. 배정 후 28일 내 예약 완료율과 수신 철회율을 봅니다.')
        mark('A안은 다음 날, B안은 이틀 뒤 재안내합니다','공개 또는 가상 입력의 전송에 동의한 뒤 설계를 요청합니다.',3)
        page.locator('#consent').check()
        expect(page.locator('#generate')).to_be_enabled(timeout=30000)
        mark('Gemini에 실제 설계를 요청합니다','응답을 받으면 두 여정과 필요한 집계를 함께 검토합니다.',0.5)
        with page.expect_response('**/api/design',timeout=60000) as received:click('#generate')
        response=received.value
        assert response.ok,f'Gemini HTTP {response.status}: {response.json().get("message","")}'
        checks['GeminiResponse']={'status':response.status,'body':response.json()}
        expect(page.locator('#source')).to_have_text('Gemini 설계',timeout=30000)
        expect(page.locator('#path-a li')).to_have_count(4);expect(page.locator('#path-b li')).to_have_count(4)
        expect(page.locator('#verdict')).to_have_text('결과 대기')
        checks['Gemini']={'a':page.locator('#path-a').inner_text(),'b':page.locator('#path-b').inner_text(),'verdict':page.locator('#verdict').inner_text()}
        assert any(word in checks['Gemini']['a'] for word in ['1일','다음 날','하루']),checks['Gemini']['a']
        assert any(word in checks['Gemini']['b'] for word in ['2일','이틀']),checks['Gemini']['b']
        focus('#workspace')
        mark('설계가 생겼지만, 아직 승자는 정하지 않습니다','두 여정의 시작, 대기, 조건과 다음 행동을 확인합니다. 집계가 없으므로 결과 대기입니다.',5)
        focus('#criteria-form');criteria(1000,0.5,2)
        mark('실험 전에 정할 기준을 기록합니다','가상 예시로 각 안 1,000명, 최소 개선폭 0.5%p, 철회 허용 상한 2%p를 저장합니다.',5)
        focus('#data-list')
        mark('배정 명부와 예약 기록에서 집계를 준비합니다','같은 고객과 관측 기간을 기준으로 배정 인원, 예약 완료 인원과 수신 철회 인원을 셉니다.',5)
        provenance('가상 정기점검 배정/예약/수신 철회 집계표')
        mark('원본 자료 위치와 추출 이력을 남깁니다','실제 캠페인에서는 CRM에서 발송하고 관측을 마친 뒤, 출처가 있는 집계를 가져옵니다.',5)
        focus('#counts')
        mark('이제 관측을 마친 상황의 가상 집계를 넣습니다','A안은 1,000명 중 120명, B안은 1,000명 중 175명입니다. 실제 고객 자료는 아닙니다.',2)
        counts(1000,120,1000,175,0,0)
        expect(page.locator('#verdict')).to_have_text('B안 승자')
        expect(page.locator('#general-rollout-status')).to_have_text('확대 검토 가능')
        focus('#verdict-card')
        mark('입력한 집계로 B안 승자와 확대 조건을 확인합니다','Gemini는 설계를 제안합니다. A안 12%, B안 17.5%의 가상 집계 판정은 도구가 계산합니다.',6)
        checks['aiOutcome']=page.locator('#verdict-card').inner_text()
        page.reload(wait_until='domcontentloaded')
        expect(page.locator('#source')).to_have_text('Gemini 설계')
        expect(page.locator('#hits-b')).to_have_value('175')
        expect(page.locator('#general-rollout-status')).to_have_text('확대 검토 가능')
        checks['aiRestored']=True
        click('#rail-home');expect(page.locator('#home-total')).not_to_have_text('',timeout=30000)
        mark('작성한 실험은 대시보드에서 이어서 봅니다','설계와 집계, 기준을 이 브라우저에 저장합니다. 다음은 Gemini 없이 직접 만드는 방법입니다.',4)
    phase='manual'
    click('#dash-start');click('#manual-start')
    expect(page.locator('#manual-design [name=name]')).to_have_value('')
    mark('AI 제안이 필요 없으면 직접 설계를 선택합니다','빈 양식에 본인이 정한 가설과 여정을 적습니다. 이 경로는 Gemini에 전송하지 않습니다.',5)
    fill('#manual-design [name=name]','직접 설계한 시승 안내 비교')
    fill('#manual-design [name=hypothesis]','가상 시승 캠페인에서 차량 가치 소개보다 예약 편의를 강조하면 배정 후 28일 내 시승 완료가 늘어나는지 확인합니다.')
    mark('확인할 문제와 가설을 먼저 적습니다','이번에는 사용자가 직접 차량 가치 안내와 시승 예약 편의 안내를 비교하기로 정합니다.',4)
    steps={'a0':'수신 동의한 미시승 고객 배정','a1':'차량 가치 안내 후 7일 대기','a2':'미예약이며 수신 동의 유지','a3':'차량 장점 중심 재안내','b0':'수신 동의한 미시승 고객 배정','b1':'예약 편의 안내 후 7일 대기','b2':'미예약이며 수신 동의 유지','b3':'예약 가능한 일정과 간편 신청 링크 재안내'}
    for key,value in steps.items():fill(f'#manual-design [name={key}]',value)
    focus('.manual-lanes')
    mark('A안과 B안의 네 단계를 직접 구성합니다','대상과 안내 시점은 맞추고, 비교하려는 메시지 내용만 다르게 정합니다.',5)
    fields={'assignment':'수신 동의한 미시승 고객을 고객 단위로 1:1 무작위 배정합니다. 이미 시승한 고객은 제외합니다.','metric':'배정 고객의 28일 내 시승 완료율. 보호 지표는 수신 철회율입니다.','stopping':'각 안의 사전 목표 표본 수에 도달하고 마지막 배정 고객의 28일 관측이 끝나면 종료합니다.','data':'캠페인 배정 명부: A/B별 고유 배정 고객 수\n시승 완료 기록: 같은 고객과 28일 관측 기간의 시승 완료 인원\n수신 동의 이력: 같은 관측 기간의 수신 철회 인원'}
    for key,value in fields.items():fill(f'#manual-design [name={key}]',value)
    focus('#manual-design [name=assignment]')
    mark('배정 방법, 지표와 종료 기준도 직접 정합니다','어떤 기록에서 집계를 가져올지 적어, 실행 담당자가 같은 방법으로 준비하도록 합니다.',5)
    click('#manual-design button[type=submit]')
    expect(page.locator('#source')).to_have_text('직접 작성한 설계')
    expect(page.locator('#verdict')).to_have_text('결과 대기')
    criteria(3000,0.5,0.2)
    mark('직접 작성한 계획에 사전 기준을 저장합니다','이 시승 예시는 각 안 3,000명 이상, 최소 개선폭 0.5%p와 철회 허용 상한 0.2%p를 사용합니다.',5)
    provenance('가상 시승 배정/완료/수신 철회 집계표')
    click('#workspace-plan')
    mark('집계를 넣기 전에 실험 PRD를 내려받습니다','같은 문서로 대상, 여정, 기준과 데이터 준비를 합의합니다. PDF는 한 쪽, Markdown은 전체 내용입니다.',5)
    before_pdf=download('#plan-pdf','시승_실험전_PRD.pdf')
    download('#plan-md','시승_실험전_PRD.md')
    saved=pdf_view(before_pdf)
    mark('실제로 받은 PDF는 A4 한 페이지입니다','실험 전 계획만 들어 있으므로 결과는 대기입니다. 담당자는 이 문서를 기준으로 캠페인을 준비합니다.',6)
    page.goto(saved,wait_until='domcontentloaded');expect(page.locator('#source')).to_have_text('직접 작성한 설계',timeout=30000)
    focus('#counts')
    mark('실행과 28일 관측을 마친 상황을 가정합니다','가상 집계로 A안 3,269명 중 298명, B안 3,286명 중 364명 완료를 입력합니다.',2)
    counts(3269,298,3286,364,27,19)
    expect(page.locator('#verdict')).to_have_text('B안 승자')
    expect(page.locator('#general-rollout-status')).to_have_text('확대 검토 가능')
    focus('#verdict-card')
    mark('B안 완료 364명, 철회 19명이면 확대 검토가 가능합니다','B안 승자뿐 아니라 개선폭과 수신 철회 기준도 함께 충족한 결과입니다.',6)
    checks['manual19']=page.locator('#general-rollout').inner_text()
    focus('#withdraw-b')
    mark('완료는 유지하고, B안 철회만 20명으로 바꿉니다','관측값이 달라졌을 때 승자와 최종 확대 판단이 어떻게 달라지는지 확인합니다.',2)
    fill('#withdraw-b',20)
    expect(page.locator('#verdict')).to_have_text('B안 승자')
    expect(page.locator('#general-rollout-status')).to_have_text('최종 확대 보류')
    expect(page.locator('#general-rollout-reason')).to_contain_text('+0.201%p')
    focus('#verdict-card')
    mark('B안은 이겼지만, 전체 확대는 보류합니다','철회율 차이의 95% 상한 +0.201%p가 사전 허용 기준 +0.200%p를 넘었기 때문입니다.',7)
    checks['manual20']=page.locator('#general-rollout').inner_text()
    click('#workspace-plan')
    after_pdf=download('#plan-pdf','시승_실험후_PRD.pdf')
    download('#plan-md','시승_실험후_PRD.md')
    saved=pdf_view(after_pdf)
    mark('결과와 판단 근거까지 같은 한 페이지 PRD에 남깁니다','20명은 이 가상 사례의 경계입니다. 내 캠페인에서는 실험 전에 정한 기준으로 판단합니다.',6)
    page.goto(saved,wait_until='domcontentloaded');expect(page.locator('#withdraw-b')).to_have_value('20',timeout=30000)
    page.reload(wait_until='domcontentloaded');expect(page.locator('#withdraw-b')).to_have_value('20',timeout=30000)
    click('#rail-home');expect(page.locator('#home-total')).not_to_have_text('',timeout=30000)
    expect(page.locator('#home-metrics strong').first).to_have_text('1개' if args.manual_only else '2개')
    expect(page.locator('#home-statuses')).to_contain_text('확대 보류1개')
    mark('다시 열어도 설계와 집계, 판단이 이어집니다','설계와 기준, 집계가 함께 저장됩니다. 전체 실험의 상태와 필요한 작업을 대시보드에서 확인합니다.',6)
    click('.nav-book');expect(page.locator('nav.single')).to_contain_text('96쪽')
    mark('전자책에서 판단의 배경과 방법을 함께 살펴봅니다','최신 본책은 96쪽입니다. 도구에서 실행하고, 책에서 기준과 사례를 다시 확인합니다.',5)
    timeline[-1]['end']=time.monotonic()-started
    assert not errors,errors
    assert len([r for r in requests if r['phase']=='ai'])==(0 if args.manual_only else 1)
    assert not [r for r in requests if r['phase']=='manual']
    checks['requests']=requests;checks['pdfPages']=pdf_pages
    context.close()
    if video:video.save_as(out/'capture.webm')
    browser.close()
(out/'evidence.json').write_text(json.dumps({'url':base,'synthetic':True,'checks':checks,'pageErrors':errors,'timeline':timeline},ensure_ascii=False,indent=2),encoding='utf8')
if args.quick:
    print('전체 경로와 한 페이지 PRD 검사 통과');raise SystemExit()

offset=timeline[0]['start']; duration=timeline[-1]['end']-offset
def stamp(s):
    cs=round(max(s,0)*100); return f'{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}'
ass='''[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Brand,Malgun Gothic,26,&H00584700,&H00FFFFFF,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,160,160,18,1
Style: Label,Malgun Gothic,21,&H0067594E,&H00FFFFFF,&H00FFFFFF,&H00000000,0,0,0,0,100,100,0,0,1,0,0,9,160,160,20,1
Style: Title,Malgun Gothic,33,&H00584700,&H00FFFFFF,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,2,80,80,59,1
Style: Subtitle,Malgun Gothic,26,&H004E4033,&H00FFFFFF,&H00FFFFFF,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,70,70,18,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''
ass+=f'Dialogue: 0,0:00:00.00,{stamp(duration)},Brand,,0,0,0,,AB Journey Lab  |  설계부터 판단까지\n'
ass+=f'Dialogue: 0,0:00:00.00,{stamp(duration)},Label,,0,0,0,,공개 웹 실제 조작 / 가상 집계\n'
for cue in timeline:
    for style,key in [('Title','title'),('Subtitle','text')]:
        ass+=f"Dialogue: 0,{stamp(cue['start']-offset)},{stamp(cue['end']-offset)},{style},,0,0,0,,{cue[key]}\n"
(out/'captions.ass').write_text(ass,encoding='utf-8-sig')
ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
subprocess.run([ffmpeg,'-y','-ss',str(offset),'-i','capture.webm','-t',str(duration),'-vf',"pad=1920:1080:160:60:color=0xf0f5fa,ass=captions.ass",'-r','30','-c:v','libx264','-crf','18','-preset','medium','-pix_fmt','yuv420p','-an','-movflags','+faststart','AB_Journey_Lab_demo_2026-12-07.mp4'],cwd=out,check=True,stdout=subprocess.DEVNULL,stderr=open(out/'encode.log','w',encoding='utf8'))
print(json.dumps({'video':str(out/'AB_Journey_Lab_demo_2026-12-07.mp4'),'seconds':round(duration,2),'audio':'무음, 한국어 자막'},ensure_ascii=False))

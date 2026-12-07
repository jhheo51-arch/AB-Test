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
args=parser.parse_args()
out=args.output.resolve(); out.mkdir(parents=True,exist_ok=True)
base='https://ab-journey-preview.jhheo5163.workers.dev/'
timeline=[]; checks={}; errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge')
    options={} if args.quick else {'record_video_dir':str(out/'raw'),'record_video_size':{'width':1600,'height':900}}
    context=browser.new_context(viewport={'width':1600,'height':900},**options)
    page=context.new_page(); started=time.monotonic(); video=page.video
    page.on('pageerror',lambda e:errors.append(str(e)))
    # A visual pointer follows real dispatched mouse events. No application values are changed.
    page.add_init_script("""addEventListener('DOMContentLoaded',()=>{
      const dot=document.createElement('div'); dot.id='demo-pointer';
      dot.style.cssText='position:fixed;left:-100px;top:-100px;width:22px;height:22px;border:3px solid #127ac4;background:#a5dbff66;border-radius:50%;pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%);';
      document.body.append(dot);
      addEventListener('mousemove',e=>{dot.style.left=e.clientX+'px';dot.style.top=e.clientY+'px'});
      addEventListener('mousedown',()=>dot.style.background='#127ac4bb');
      addEventListener('mouseup',()=>dot.style.background='#a5dbff66');
    });""")
    def mark(title,text,seconds):
        now=time.monotonic()-started
        if timeline: timeline[-1]['end']=now
        timeline.append({'start':now,'end':None,'title':title,'text':text})
        page.wait_for_timeout(80 if args.quick else seconds*1000)
    def click(selector):
        locator=page.locator(selector); locator.scroll_into_view_if_needed()
        box=locator.bounding_box(); page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2,steps=20)
        page.wait_for_timeout(50 if args.quick else 450); locator.click()
    def focus(selector):
        page.locator(selector).evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        page.wait_for_timeout(80 if args.quick else 550)
    def shot(name): page.screenshot(path=str(out/(name+'.png')))
    def highlight(selector,on=True):
        page.locator(selector).evaluate("(e,on)=>{e.style.outline=on?'3px solid #147db5':'';e.style.outlineOffset=on?'5px':''}",on)
    page.goto(base); page.evaluate('document.fonts.ready')
    expect(page.locator('#home-next')).to_have_text('시승 사례로 체험')
    mark('B안이 이겼습니다. 바로 확대해도 될까요?','AB Journey Lab에서 승자와 실제 확대 판단을 나눠 봅니다.',5)
    shot('01-dashboard')
    click('#home-next')
    expect(page.locator('#ebook-case')).to_be_visible()
    focus('#ebook-case')
    mark('두 가지 시승 안내를 비교합니다','가상 집계입니다. A안은 차량 가치, B안은 시승 편의를 안내합니다.',5)
    shot('02-case')
    click('[data-ebook-preset=review]')
    expect(page.locator('#ebook-rollout-status')).to_have_text('확대 검토 가능')
    expect(page.locator('#verdict')).to_have_text('B안 승자')
    expect(page.locator('#ebook-expansion-status')).to_contain_text('통과')
    checks['19명']={'winner':page.locator('#verdict').inner_text(),'lift':page.locator('#ebook-expansion-status').inner_text(),'rollout':page.locator('#ebook-rollout-status').inner_text(),'guardrail':page.locator('#ebook-guardrail-reason').inner_text()}
    mark('완료 364명, 수신 철회 19명','B안 승자이며, 개선폭과 철회 기준을 충족해 확대 검토가 가능합니다.',9)
    shot('03-review')
    click('#ebook-edit-counts'); focus('#ebook-scenario')
    mark('완료는 그대로, 수신 철회만 한 명 늘립니다','B안 완료 364명을 유지하고, 철회 19명을 20명으로 바꿉니다.',3)
    click('#ebook-opt-outs-plus')
    expect(page.locator('#ebook-hits-b')).to_have_value('364')
    expect(page.locator('#ebook-opt-outs-b')).to_have_value('20')
    page.wait_for_timeout(100 if args.quick else 3000)
    shot('04-change')
    click('#ebook-verdict')
    expect(page.locator('#verdict')).to_have_text('B안 승자')
    expect(page.locator('#ebook-expansion-status')).to_contain_text('통과')
    expect(page.locator('#ebook-rollout-status')).to_have_text('최종 확대 보류')
    checks['20명']={'winner':page.locator('#verdict').inner_text(),'lift':page.locator('#ebook-expansion-status').inner_text(),'rollout':page.locator('#ebook-rollout-status').inner_text(),'guardrail':page.locator('#ebook-guardrail-reason').inner_text()}
    mark('B안 승자는 유지되고, 최종 확대만 보류됩니다','성과가 좋아도 고객 불편이 허용 범위 안인지 따로 확인해야 합니다.',9)
    shot('05-hold')
    highlight('#ebook-guardrail')
    mark('철회율 차이의 추정 상한이 기준을 넘었습니다','95% 신뢰구간 상한 +0.201%p가 이 사례의 허용 기준 +0.200%p보다 높습니다.',8)
    shot('06-evidence')
    highlight('#ebook-guardrail',False)
    highlight('#ebook-boundary-note')
    mark('20명은 이 사례에서만 나온 경계입니다','내 캠페인에서는 최소 개선폭과 철회 허용 기준을 실험 전에 정합니다.',6)
    highlight('#ebook-boundary-note',False)
    click('#ebook-start-campaign')
    expect(page.locator('#design-entry')).to_be_visible()
    page.locator('#situation').fill('정기점검 예약을 늘리고 싶어요. A안은 다음 날 재안내, B안은 이틀 뒤 재안내해요.')
    mark('다음은 내 캠페인으로 비교해 보세요','상황과 A안, B안을 적어 설계를 시작합니다. 이 영상에서는 실제 발송하지 않습니다.',5)
    shot('07-next')
    timeline[-1]['end']=time.monotonic()-started
    assert not errors,errors
    context.close()
    if video: video.save_as(out/'capture.webm')
    browser.close()
(out/'evidence.json').write_text(json.dumps({'url':base,'synthetic':True,'checks':checks,'pageErrors':errors,'timeline':timeline},ensure_ascii=False,indent=2),encoding='utf8')
if args.quick:
    print('영상 경로 사전 검사 통과'); raise SystemExit()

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
ass+=f'Dialogue: 0,0:00:00.00,{stamp(duration)},Brand,,0,0,0,,AB Journey Lab  |  승자 다음의 결정\n'
ass+=f'Dialogue: 0,0:00:00.00,{stamp(duration)},Label,,0,0,0,,공개 웹 실제 조작 / 가상 시승 집계\n'
for cue in timeline:
    for style,key in [('Title','title'),('Subtitle','text')]:
        ass+=f"Dialogue: 0,{stamp(cue['start']-offset)},{stamp(cue['end']-offset)},{style},,0,0,0,,{cue[key]}\n"
(out/'captions.ass').write_text(ass,encoding='utf-8-sig')
ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
subprocess.run([ffmpeg,'-y','-ss',str(offset),'-i','capture.webm','-t',str(duration),'-vf',"pad=1920:1080:160:60:color=0xf0f5fa,ass=captions.ass",'-r','30','-c:v','libx264','-crf','18','-preset','medium','-pix_fmt','yuv420p','-an','-movflags','+faststart','AB_Journey_Lab_demo_2026-12-07.mp4'],cwd=out,check=True,stdout=subprocess.DEVNULL,stderr=open(out/'encode.log','w',encoding='utf8'))
print(json.dumps({'video':str(out/'AB_Journey_Lab_demo_2026-12-07.mp4'),'seconds':round(duration,2),'audio':'무음, 한국어 자막'},ensure_ascii=False))

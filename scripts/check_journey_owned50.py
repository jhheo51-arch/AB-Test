"""UI checks for editable 50 experiments. Storage injection only for explicit fault/legacy fixtures."""
import argparse, json
from pathlib import Path
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright, expect

p=argparse.ArgumentParser();p.add_argument('--url',required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
url=args.url.rstrip('/');key='journey-comparator.history.v1'
report={'url':url,'testedAt':datetime.now(timezone.utc).isoformat(),'physicalPhone':False,'synthetic':True,'checks':[],'errors':[]}
expect.set_options(timeout=20000)
def data(page): return page.evaluate('(k)=>JSON.parse(localStorage.getItem(k)||"[]")',key)
def passed(name):
    report['checks'].append(name)
    (out/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
def ready(page): page.wait_for_function("JSON.parse(localStorage.getItem('journey-comparator.history.v1')||'[]').length===50")
def export(page,name):
    page.locator('#rail-records').click();page.locator('#backup-open').click()
    page.locator('#backup-scope').select_option('all')
    with page.expect_download() as event: page.locator('#backup-export').click()
    event.value.save_as(out/name);page.locator('#backup-close').click()
    return out/name
def seed(context,records,quota=False):
    context.add_init_script("""(()=>{const k=%s;if(!sessionStorage.getItem('fixture')){localStorage.setItem(k,JSON.stringify(%s));localStorage.setItem(k+'.portfolio-scope','mine');sessionStorage.setItem('fixture','1');}%s})();""" % (json.dumps(key),json.dumps(records),"const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='journey-comparator.history.v1')throw new DOMException('Fixture quota','QuotaExceededError');return original.call(this,k,v);};" if quota else ''))

with sync_playwright() as pw:
    chrome=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
    edge=pw.chromium.launch(executable_path='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless=True)
    try:
        context=chrome.new_context(viewport={'width':390,'height':844});page=context.new_page()
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.goto(url);ready(page);baseline=data(page)
        assert len({r['id'] for r in baseline})==50 and all(r['synthetic'] and not r.get('preview') for r in baseline)
        expect(page.locator('#home-scope')).to_contain_text('50')
        assert '실행 검증 기록' not in page.locator('body').inner_text()
        page.screenshot(path=str(out/'dashboard-50.png'))
        page.reload();ready(page);assert data(page)==baseline
        passed('기본 50개가 내 실험에 저장되고 새로고침해도 중복 없이 유지')
        page.locator('#rail-records').click();page.locator('#history-scope').select_option('all')
        row=page.locator('#dash-list > li').first
        row.locator('summary').filter(has_text='실험 관리').click()
        row.get_by_text('실험명 변경',exact=True).click()
        row.locator('[name=experimentName]').fill('정기점검 직접 관리 실험')
        row.locator('input[value="이름 저장"]').click()
        assert data(page)[0]['name']=='정기점검 직접 관리 실험'
        page.goto(url+'/#studio/portfolio-case-001');page.reload()
        page.locator('#hits-b').fill('122');page.locator('#hits-b').blur()
        expect(page.locator('#verdict')).to_have_text('판단 보류')
        page.reload();expect(page.locator('#hits-b')).to_have_value('122')
        assert data(page)[0]['name']=='정기점검 직접 관리 실험'
        page.locator('#rail-home').click()
        expect(page.locator('#dash-bars')).to_contain_text('정기점검 직접 관리 실험')
        expect(page.locator('#dash-bars')).to_contain_text('12.20%')
        passed('50개 중 정기점검 실험 이름과 집계를 직접 수정, 재시작과 대시보드 반영')
        backup=export(page,'all-50-backup.json');payload=json.loads(backup.read_text(encoding='utf-8'))['records']
        assert payload==data(page) and len(payload)==50
        passed('전체 백업에 수정한 실험과 나머지 49개 포함')
        other=edge.new_context(viewport={'width':390,'height':844}).new_page();other.goto(url);ready(other)
        before=data(other);other.locator('#rail-records').click();other.locator('#backup-open').click()
        other.locator('#backup-file').set_input_files(backup)
        expect(other.locator('#backup-summary')).to_contain_text('별도 사본 1개')
        assert data(other)==before
        other.locator('#backup-apply').click();other.locator('#backup-view').click();other.reload()
        after=data(other);assert len(after)==51
        copied=next(r for r in after if r.get('backupOriginId')=='portfolio-case-001')
        assert copied['name']==payload[0]['name'] and copied['counts']==payload[0]['counts']
        assert all(next(r for r in after if r['id']==old['id'])==old for old in before)
        passed('Edge 전체 가져오기에서 같은 49개 중복 방지, 변경된 1개는 사본으로 보존')
        for width in [390,320]:
            page.locator('#rail-home').click();page.set_viewport_size({'width':width,'height':844})
            expect(page.locator('#home-metrics strong').first).to_have_text('50개')
            expect(page.locator('#dash-bars')).to_contain_text('정기점검 직접 관리 실험')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
            page.screenshot(path=str(out/f'dashboard-{width}.png'))
        passed('390px와 320px 모바일 크기에서 전체 대시보드 가로 넘침 없음')

        # Fault fixtures are synthetic storage setup, not real phone/user activity.
        legacy=[{**baseline[0],'id':'legacy-copy'}, {**baseline[1],'id':'other-user-record','caseId':None,'name':'기존 독립 실험'}]
        ctx=chrome.new_context();seed(ctx,legacy);oldpage=ctx.new_page();oldpage.goto(url)
        oldpage.wait_for_function("JSON.parse(localStorage.getItem('journey-comparator.history.v1')).length===51")
        assert data(oldpage)[:2]==legacy
        expect(oldpage.locator('#portfolio-scope')).to_have_value('all')
        oldpage.reload();assert len(data(oldpage))==51
        passed('기존 사례 사본과 별도 실험 보존, 첫 통합 때 전체 범위로 전환, 중복 없음')
        ctx=chrome.new_context();seed(ctx,legacy,quota=True);fail=ctx.new_page();fail.goto(url)
        expect(fail.locator('#home-context')).to_contain_text('저장하지 못했습니다')
        assert data(fail)==legacy
        passed('저장 공간 부족을 주입하면 실패 안내, 기존 기록 보존')
        capacity=[{**baseline[0],'id':'existing-'+str(i),'caseId':None} for i in range(100)]
        ctx=chrome.new_context();seed(ctx,capacity);full=ctx.new_page();full.goto(url)
        expect(full.locator('#home-context')).to_contain_text('저장 한도 100개')
        assert data(full)==capacity
        full.locator('#dash-start').click();full.locator('#example').click()
        assert data(full)==capacity
        expect(full.locator('#history-status')).to_contain_text('저장 한도 100개')
        passed('100개 한도에서 초기 통합과 새 설계가 기존 기록을 삭제하지 않고 중단')
        assert report['errors']==[]
        report['passed']=len(report['checks']);report['complete']=True
    except Exception as error:
        report['complete']=False;report['failure']=str(error);raise
    finally:
        (out/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        chrome.close();edge.close()
print(json.dumps({'passed':report.get('passed'),'complete':report['complete']}))

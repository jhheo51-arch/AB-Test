"""Exercise actual installed Chrome and Edge with synthetic CSVs and UI downloads.

Each product gets a fresh isolated context. No existing user profile is opened.
No storage injection: experiment creation, imports, restores and exports use the UI.
"""
import argparse
import csv
import io
import json
from datetime import datetime, timezone
from pathlib import Path

import pymupdf
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--url', required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
base_url = args.url.rstrip('/')
key = 'journey-comparator.history.v1'
executables = {
    'chrome': Path('C:/Program Files/Google/Chrome/Application/chrome.exe'),
    'edge': Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'),
}
for executable in executables.values():
    assert executable.is_file(), f'Installed browser missing: {executable}'

fixture = root / 'tool/journey-comparator/aggregate-routine-example.csv'
rows = list(csv.reader(io.StringIO(fixture.read_text(encoding='utf-8-sig'))))
for row in rows[1:]:
    row[6:10] = ['2026-11-02', '2026-11-29', '정기점검 재집계표 (가상)', '가상 집계 검토']
rows[2][4] = '122'
stream = io.StringIO(newline='')
csv.writer(stream).writerows(rows)
updated = out / 'routine-updated.csv'
updated.write_bytes(stream.getvalue().encode('utf-8-sig'))

report = {'url': base_url, 'testedAt': datetime.now(timezone.utc).isoformat(),
          'synthetic': True, 'headless': True, 'viewport': {'width': 390, 'height': 844},
          'products': {}, 'checks': [], 'pageErrors': [], 'postRequests': []}
expect.set_options(timeout=20000)

def save_report():
    (out / 'result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

def passed(name):
    report['checks'].append(name)
    save_report()
    print('통과: ' + name, flush=True)

def records(page):
    return json.loads(page.evaluate('(key)=>localStorage.getItem(key)', key) or '[]')

def open_record(page, record_id):
    page.goto(base_url + '/#studio/' + record_id)
    page.reload()
    expect(page.locator('#workspace')).to_be_visible()

def csv_apply(page, path):
    page.locator('#csv-open').click()
    page.locator('#csv-file').set_input_files(path)
    expect(page.locator('#csv-preview')).to_be_visible()
    page.locator('#csv-ready').check()
    page.locator('#csv-apply').click()
    expect(page.locator('#csv-dialog')).not_to_be_visible()

def backup_export(page, record_id, name):
    page.locator('#rail-records').click()
    page.locator('#backup-open').click()
    page.locator('#backup-scope').select_option(record_id)
    with page.expect_download(timeout=45000) as download:
        page.locator('#backup-export').click()
    path = out / name
    download.value.save_as(path)
    report.setdefault('downloads', {})[name] = download.value.suggested_filename
    page.locator('#backup-close').click()
    return path

def backup_preview(page, path):
    page.locator('#backup-open').click()
    page.locator('#backup-file').set_input_files(path)
    expect(page.locator('#backup-preview')).to_be_visible()
    assert page.evaluate("document.activeElement.id") == 'backup-summary'

def apply_backup(page):
    page.locator('#backup-apply').click()
    page.locator('#backup-view').click()
    page.reload()

def check_current(page, hits, winner, rollout, owner, period):
    expect(page.locator('#hits-a')).to_have_value('120')
    expect(page.locator('#total-a')).to_have_value('1000')
    expect(page.locator('#total-b')).to_have_value('1000')
    expect(page.locator('#hits-b')).to_have_value(str(hits))
    expect(page.locator('#verdict')).to_have_text(winner)
    expect(page.locator('#general-rollout-status')).to_have_text(rollout)
    current = next(r for r in records(page) if str(r['counts']['values']['hitsB']) == str(hits))
    assert current['provenance']['owner'] == owner
    assert current['provenance']['period'] == period

def check_dashboard(page, rate, winner, rollout, name):
    page.locator('#rail-home').click()
    page.locator('#portfolio-scope').select_option('mine')
    for value in [rate, winner, rollout]:
        expect(page.locator('#dash-bars')).to_contain_text(value)
    page.screenshot(path=str(out / name))

def download_prd(page, prefix, values):
    page.locator('#workspace-plan').click()
    for selector, suffix in [('#plan-md', '.md'), ('#plan-pdf', '.pdf')]:
        with page.expect_download(timeout=45000) as download:
            page.locator(selector).click()
        download.value.save_as(out / (prefix + suffix))
    md = (out / (prefix + '.md')).read_text(encoding='utf-8')
    with pymupdf.open(out / (prefix + '.pdf')) as pdf:
        assert len(pdf) == 1, 'PRD must be one page'
        text = pdf[0].get_text()
        for value in values:
            assert value in md, ('Markdown', value)
            assert value in text, ('PDF', value)
        pdf[0].get_pixmap(matrix=pymupdf.Matrix(1.4, 1.4)).save(out / (prefix + '.png'))
    page.locator('#plan-close').click()

with sync_playwright() as pw:
    browsers, pages = {}, {}
    try:
        for product, executable in executables.items():
            browser = pw.chromium.launch(executable_path=str(executable), headless=True)
            browsers[product] = browser
            context = browser.new_context(viewport=report['viewport'], device_scale_factor=1)
            page = context.new_page()
            page.on('pageerror', lambda e, product=product: report['pageErrors'].append({'browser': product, 'error': str(e)}))
            page.on('request', lambda r, product=product: report['postRequests'].append({'browser': product, 'url': r.url}) if r.method == 'POST' else None)
            page.goto(base_url + '/?view=history&scope=mine')
            page.wait_for_function("JSON.parse(localStorage.getItem('journey-comparator.history.v1')||'[]').length===50")
            assert all(r['synthetic'] and not r.get('preview') for r in records(page))
            report['products'][product] = {'executable': str(executable), 'version': browser.version,
                                          'userAgent': page.evaluate('navigator.userAgent')}
            pages[product] = page
        chrome, edge = pages['chrome'], pages['edge']
        baseline = {name: records(page) for name, page in pages.items()}
        passed('실제 설치된 Chrome과 Edge 실행, 각각 독립 저장 공간에 수정 가능한 기본 50개 확인')

        chrome.goto(base_url + '/')
        chrome.locator('#dash-start').click()
        chrome.locator('#example').click()
        for field, value in [('sampleSize', '1000'), ('minLift', '0.5'), ('maxOptOut', '2')]:
            chrome.locator(f'#criteria-form [name={field}]').fill(value)
        chrome.locator('#criteria-form button').click()
        csv_apply(chrome, fixture)
        first = records(chrome)[0]
        assert len(first['csvHistory']) == 1
        expect(chrome.locator('#verdict')).to_have_text('B안 승자')
        csv_apply(chrome, updated)
        latest = records(chrome)[0]
        assert latest['id'] == first['id'] and len(latest['csvHistory']) == 2
        assert latest['csvHistory'][1]['before']['counts']['values']['hitsB'] == '175'
        assert latest['csvHistory'][1]['after']['counts']['values']['hitsB'] == '122'
        expect(chrome.locator('#verdict')).to_have_text('판단 보류')
        passed('Chrome에서 정기점검 생성, 175명 CSV를 122명 새 CSV로 갱신, 두 이력 저장')

        chrome_backup = backup_export(chrome, latest['id'], 'chrome-backup.json')
        source = json.loads(chrome_backup.read_text(encoding='utf-8'))['records']
        assert source == [next(r for r in records(chrome) if r['id'] == latest['id'])]
        assert len(source) == 1 and len(source[0]['csvHistory']) == 2
        passed('Chrome 실제 백업 다운로드에 집계, 출처, 설계, 기준과 두 이력 전체 일치')

        backup_preview(edge, chrome_backup)
        expect(edge.locator('#backup-summary')).to_contain_text('새 실험 1개')
        assert records(edge) == baseline['edge']
        edge.locator('#backup-summary').scroll_into_view_if_needed()
        edge.screenshot(path=str(out / 'edge-import-preview.png'))
        apply_backup(edge)
        assert next(r for r in records(edge) if r['id'] == latest['id']) == source[0]
        assert [r for r in records(edge) if r['id'] != latest['id']] == baseline['edge']
        open_record(edge, latest['id'])
        check_current(edge, 122, '판단 보류', '최종 확대 보류', '가상 집계 검토', '2026-11-02 ~ 2026-11-29')
        passed('Chrome 백업을 Edge로 가져온 뒤 새로고침, 모든 필드와 현재 판정 일치')

        edge.locator('#csv-history-open').click()
        expect(edge.locator('.csv-history-event')).to_have_count(2)
        for value in ['routine-updated.csv', 'aggregate-routine-example.csv', '175', '122', '가상 집계 검토', 'B안 승자', '판단 보류']:
            expect(edge.locator('#csv-history-list')).to_contain_text(value)
        edge.screenshot(path=str(out / 'edge-history-imported.png'))
        passed('Edge CSV 이전 이력의 파일명, 시각, 전후 인원, 출처와 당시 판정 보존')

        edge.locator('.csv-history-event').first.locator('[data-restore-side=before]').click()
        assert next(r for r in records(edge) if r['id'] == latest['id']) == source[0]
        edge.locator('#csv-restore-apply').click()
        edge.reload()
        restored = records(edge)[0]
        assert restored['counts']['values']['hitsB'] == '175'
        assert restored['provenance'] == first['provenance']
        assert restored['criteria'] == latest['criteria'] and restored['plan'] == latest['plan']
        assert restored['csvHistory'][:2] == latest['csvHistory'] and len(restored['csvHistory']) == 3
        assert restored['csvHistory'][2]['kind'] == 'restore'
        check_current(edge, 175, 'B안 승자', '확대 검토 가능', '가상 사례 작성', '2026-11-01 ~ 2026-11-28')
        passed('Edge에서 이전 175명 집계 복원, 새로고침 후 원출처와 B안 승자 및 확대 검토 가능 유지')

        check_dashboard(edge, '17.50%', 'B안 승자', '확대 검토 가능', 'edge-dashboard-restored.png')
        open_record(edge, latest['id'])
        download_prd(edge, 'edge-restored-prd', ['175', '120', '정기점검 예약 집계표', '가상 사례 작성', '2026-11-01', '2026-11-28', 'B안 승자', '확대 검토 가능', 'aggregate-routine-example.csv'])
        passed('Edge 복원 후 대시보드 17.50%, 실제 PRD PDF 1쪽과 Markdown에 같은 집계, 출처와 판정')

        edge_backup = backup_export(edge, latest['id'], 'edge-restored-backup.json')
        exported = json.loads(edge_backup.read_text(encoding='utf-8'))['records'][0]
        assert exported == records(edge)[0] and len(exported['csvHistory']) == 3
        before = records(chrome)
        backup_preview(chrome, edge_backup)
        expect(chrome.locator('#backup-summary')).to_contain_text('별도 사본 1개')
        assert records(chrome) == before
        apply_backup(chrome)
        all_chrome = records(chrome)
        assert len(all_chrome) == 52
        assert next(r for r in all_chrome if r['id'] == latest['id']) == before[0]
        copied = next(r for r in all_chrome if r.get('backupOriginId') == latest['id'])
        assert copied['backupOriginId'] == latest['id']
        assert {k: v for k, v in copied.items() if k not in ['id', 'backupOriginId']} == {k: v for k, v in exported.items() if k not in ['id', 'backupOriginId']}
        passed('Edge 복원본을 Chrome에 가져와 새로고침, 원래 122명 기록 보존하며 175명 사본과 세 이력 복원')

        open_record(chrome, copied['id'])
        expect(chrome.locator('#hits-b')).to_have_value('175')
        expect(chrome.locator('#verdict')).to_have_text('B안 승자')
        chrome.locator('#csv-history-open').click()
        expect(chrome.locator('.csv-history-event')).to_have_count(3)
        chrome.locator('.csv-history-event').first.locator('[data-restore-side=before]').click()
        chrome.locator('#csv-restore-apply').click()
        chrome.reload()
        final = next(r for r in records(chrome) if r['id'] == copied['id'])
        assert final['counts']['values']['hitsB'] == '122' and len(final['csvHistory']) == 4
        assert final['csvHistory'][:3] == exported['csvHistory']
        assert final['provenance'] == latest['provenance']
        expect(chrome.locator('#verdict')).to_have_text('판단 보류')
        expect(chrome.locator('#general-rollout-status')).to_have_text('최종 확대 보류')
        passed('Chrome에서 가져온 복원 이력을 다시 122명으로 되돌리기, 과거 세 이력 보존하며 네 번째 복원 기록 추가')

        check_dashboard(chrome, '12.20%', '판단 보류', '최종 확대 보류', 'chrome-dashboard-restored.png')
        open_record(chrome, copied['id'])
        download_prd(chrome, 'chrome-restored-prd', ['122', '120', '정기점검 재집계표', '가상 집계 검토', '2026-11-02', '2026-11-29', '판단 보류', '최종 확대 보류', 'routine-updated.csv'])
        passed('Chrome 재복원 후 대시보드 12.20%, 실제 PRD PDF 1쪽과 Markdown의 출처 및 판정 일치')

        for name, page, file in [('chrome', chrome, edge_backup), ('edge', edge, chrome_backup)]:
            page.locator('#rail-records').click()
            backup_preview(page, file)
            saved = records(page)
            for width in [390, 320]:
                page.set_viewport_size({'width': width, 'height': 844})
                assert page.locator('#backup-dialog').evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
                page.locator('#backup-summary').scroll_into_view_if_needed()
                page.screenshot(path=str(out / f'{name}-preview-{width}.png'))
            page.keyboard.press('Escape')
            assert records(page) == saved
        passed('Chrome과 Edge 각각 390px 및 320px 가져오기 창 가로 넘침 없음, 취소 시 저장값 보존')

        assert report['pageErrors'] == [], report['pageErrors']
        assert report['postRequests'] == [], report['postRequests']
        passed('두 브라우저의 JavaScript 오류와 외부 POST 요청 0건')
        report['passed'] = len(report['checks'])
        report['complete'] = True
        save_report()
    except Exception as error:
        report['complete'] = False
        report['failure'] = str(error)
        save_report()
        for name, page in pages.items():
            page.screenshot(path=str(out / f'{name}-failure.png'))
        raise
    finally:
        for browser in browsers.values():
            browser.close()

print(json.dumps({'passed': report['passed'], 'products': report['products']}, ensure_ascii=False), flush=True)

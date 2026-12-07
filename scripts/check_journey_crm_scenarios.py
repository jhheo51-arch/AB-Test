"""Thirty CRM user scenarios against the public Journey Lab.
Uses isolated browser contexts. Only scenario 4 calls real Gemini.
Scenarios 3, 5, 28 and 29 explicitly simulate unavailable dependencies/storage.
"""
import argparse
import json
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="https://ab-journey-preview.jhheo5163.workers.dev/")
parser.add_argument("--only", default="")
parser.add_argument("--output", default=str(Path(tempfile.gettempdir()) / "journey-crm-30.json"))
args = parser.parse_args()
BASE = args.url
KEY = "journey-comparator.history.v1"
names = [
"첫 방문에서 예시 찾기", "빈 질문과 동의 없는 전송 차단", "AI 연결 없이 가상 사례 체험",
"실제 Gemini 자연어 설계와 복원", "AI 요청 실패 후 가상 예시로 계속하기", "예약 여부별 네 단계 여정",
"한쪽 집계 누락", "명확한 B안 승자", "비슷한 전환율 판단 보류", "명확한 A안 승자",
"관측 완료 미확인", "양쪽 달성 인원 0명", "달성 인원이 배정 인원 초과", "음수 인원 입력",
"소수 인원 입력", "배정 인원 0명", "안전한 정수 범위 초과", "사전 기준 누락",
"목표 표본 미달", "철회 미입력과 0명 구분", "철회 인원 범위 초과",
"346명과 347명 승자 경계", "363명과 364명 개선폭 경계", "철회 19명과 20명 및 원래 집계 복원",
"서로 다른 두 실험 저장과 복원", "이름과 출처 수정 후 계획서 내려받기", "검색과 판정 필터 복원 및 초기화",
"손상된 저장 기록 보호", "브라우저 저장 거부 안내", "모바일 네 영역과 입력 바로가기"
]

def sample(p):
    p.goto(BASE)
    p.locator("#dash-start").click()
    p.locator("#example").click()
    expect(p.locator("#workspace")).to_be_visible()

def counts(p, a=120, b=175, n=1000, ready=True):
    for key,value in [("total-a",n),("hits-a",a),("total-b",n),("hits-b",b)]:
        p.locator("#"+key).fill(str(value))
    p.locator("#counts-ready").set_checked(ready)

def criteria(p, n=1000):
    for key,value in [("sampleSize",n),("minLift",0.5),("maxOptOut",2)]:
        p.locator(f"#criteria-form input[name={key}]").fill(str(value))
    p.locator("#criteria-form button").click()

def home(p):
    p.locator("#rail-home").click()
    # Static HTML is visible before the deferred app script restores the dashboard.
    # Wait for its rendered summary, then independently check the saved conclusion.
    expect(p.locator("#home-total")).not_to_have_text("",timeout=30000)
    expect(p.locator("#home-context")).to_contain_text("최근 실험")
def source(p):
    home(p)
    p.locator("#next-tasks a",has_text="출처").click()
    for key,value in [("location","가상 예약 집계표"),("period","2026-11"),("owner","검증용 CRM팀")]:
        p.locator(f"#provenance input[name={key}]").fill(value)

def run(i,p):
    if i == 1:
        p.goto(BASE)
        expect(p.locator("#home-next")).to_have_text("시승 사례로 체험")
        p.locator("#home-next").click()
        expect(p.locator("#rail-case")).to_have_attribute("aria-current","page")
        expect(p.locator("#ebook-case")).to_contain_text("가상")
    elif i == 2:
        p.goto(BASE); p.locator("#dash-start").click()
        expect(p.locator("#generate")).to_be_disabled()
        p.locator("#situation").fill("정기점검 예약, A안 다음 날 재안내, B안 이틀 뒤 재안내")
        expect(p.locator("#generate")).to_be_disabled()
        p.locator("#consent").check(); p.locator("#situation").fill("   ")
        expect(p.locator("#generate")).to_be_disabled()
    elif i == 3:
        p.route("**/api/status",lambda r:r.fulfill(json={"configured":False}))
        sample(p)
        expect(p.locator("#source")).to_contain_text("가상")
        expect(p.locator("#path-a li")).to_have_count(4)
    elif i == 4:
        p.goto(BASE); p.locator("#dash-start").click()
        p.locator("#situation").fill("가상 정기점검 캠페인입니다. 예약을 늘리고 싶어요. A안은 첫 안내 다음 날 미예약 고객에게 재안내, B안은 이틀 뒤 미예약 고객에게 재안내해요.")
        p.locator("#consent").check()
        expect(p.locator("#generate")).to_be_enabled(timeout=15000)
        with p.expect_response("**/api/design", timeout=60000) as received:
            p.locator("#generate").click()
        response=received.value
        assert response.ok, f"실제 Gemini 요청 HTTP {response.status}: {response.json().get('message','응답 없음')}"
        expect(p.locator("#source")).to_have_text("Gemini 설계",timeout=15000)
        expect(p.locator("#path-a li")).to_have_count(4)
        expect(p.locator("#path-b li")).to_have_count(4)
        assert any(t in p.locator("#path-a").inner_text() for t in ["1일","다음 날","다음날","하루","24시간"])
        assert any(t in p.locator("#path-b").inner_text() for t in ["2일","이틀","48시간"])
        original=p.locator("#path-a").text_content()
        expect(p.locator("#verdict")).to_have_text("결과 대기")
        p.reload()
        expect(p.locator("#path-a")).to_have_text(original)
        return {"journeyA":p.locator("#path-a").inner_text(),"journeyB":p.locator("#path-b").inner_text(),"source":p.locator("#source").inner_text()}
    elif i == 5:
        p.route("**/api/design",lambda r:r.fulfill(status=503,json={"message":"검증용 일시적 연결 실패"}))
        p.route("**/api/status",lambda r:r.fulfill(json={"configured":True}))
        p.goto(BASE); p.locator("#dash-start").click()
        p.locator("#situation").fill("가상 실험 A안 하루 뒤 B안 이틀 뒤")
        p.locator("#consent").check(); p.locator("#generate").click()
        expect(p.locator("#request-status")).to_contain_text("실패")
        p.locator("#example").click(); expect(p.locator("#workspace")).to_be_visible()
    elif i == 6:
        sample(p)
        for value in ["booked","none","optout"]:
            p.locator("#customer").select_option(value)
            for _ in range(3):
                if p.locator("#next").is_enabled(): p.locator("#next").click()
            expect(p.locator("#path-a li")).to_have_count(4)
        expect(p.locator("#path-a")).to_contain_text("수신 거부")
    elif 7 <= i <= 21:
        sample(p)
        if i == 7:
            p.locator("#total-a").fill("1000")
            expect(p.locator("#verdict")).to_have_text("결과 대기")
        elif i in [8,9,10,11,12]:
            a,b,ready={8:(120,175,True),9:(120,122,True),10:(175,120,True),11:(120,175,False),12:(0,0,True)}[i]
            counts(p,a,b,ready=ready)
            expect(p.locator("#verdict")).to_have_text({8:"B안 승자",9:"판단 보류",10:"A안 승자",11:"판단 보류",12:"판단 보류"}[i])
            assert "NaN" not in p.locator("#verdict-card").inner_text()
        elif i in [13,14,15,16,17]:
            counts(p)
            key,value={13:("hits-b","1001"),14:("hits-b","-1"),15:("hits-b","1.5"),16:("total-b","0"),17:("total-b","9007199254740992")}[i]
            p.locator("#"+key).fill(value)
            expect(p.locator("#verdict")).to_have_text("입력 확인")
            p.reload(); expect(p.locator("#verdict")).to_have_text("입력 확인")
        elif i == 18:
            counts(p)
            expect(p.locator("#general-rollout-status")).to_have_text("최종 판단 대기")
            home(p); expect(p.locator("#next-tasks")).to_contain_text("사전 기준")
        elif i == 19:
            counts(p); criteria(p,1500)
            expect(p.locator("#general-rollout-status")).to_have_text("최종 확대 보류")
            expect(p.locator("#general-rollout-reason")).to_contain_text("도달하지")
        elif i == 20:
            counts(p); criteria(p)
            expect(p.locator("#general-rollout-status")).to_have_text("최종 판단 대기")
            p.locator("#withdraw-a").fill("0"); p.locator("#withdraw-b").fill("0")
            expect(p.locator("#general-rollout-status")).to_have_text("확대 검토 가능")
        else:
            counts(p); criteria(p)
            p.locator("#withdraw-a").fill("0"); p.locator("#withdraw-b").fill("1001")
            expect(p.locator("#general-rollout-status")).to_have_text("최종 판단 대기")
            expect(p.locator("#general-rollout-reason")).to_contain_text("정수")
    elif i in [22,23,24]:
        p.goto(BASE+"?case=test-drive-ebook-7")
        expect(p.locator("#ebook-hits-b")).to_have_value("332")
        if i == 22:
            p.locator("#ebook-hits-b").fill("346"); expect(p.locator("#verdict")).to_have_text("판단 보류")
            p.locator("#ebook-hits-b").fill("347"); expect(p.locator("#verdict")).to_have_text("B안 승자")
        elif i == 23:
            p.locator("#ebook-hits-b").fill("363"); expect(p.locator("#ebook-expansion-status")).to_contain_text("미달")
            p.locator("#ebook-hits-b").fill("364"); expect(p.locator("#ebook-expansion-status")).to_contain_text("통과")
        else:
            for preset,decision in [("review","확대 검토 가능"),("hold","최종 확대 보류")]:
                p.locator(f'[data-ebook-preset={preset}]').click()
                expect(p.locator("#verdict")).to_have_text("B안 승자")
                expect(p.locator("#ebook-expansion-status")).to_contain_text("통과")
                expect(p.locator("#ebook-rollout-status")).to_have_text(decision)
            p.locator("#ebook-count-reset").click()
            expect(p.locator("#ebook-hits-b")).to_have_value("332")
            expect(p.locator("#ebook-opt-outs-b")).to_have_value("41")
    elif i == 25:
        sample(p); counts(p,120,122); first=p.url
        sample(p); counts(p,120,175); second=p.url
        assert first!=second
        p.goto(first); expect(p.locator("#hits-b")).to_have_value("122")
        p.goto(second); p.reload(); expect(p.locator("#hits-b")).to_have_value("175")
        home(p); p.locator("#rail-records").click()
        expect(p.locator("#dash-list > li")).to_have_count(2)
    elif i == 26:
        sample(p); counts(p); source(p)
        p.locator("#rail-records").click()
        row=p.locator("#dash-list > li").first
        row.locator("details > summary").first.click()
        row.get_by_text("실험명 변경",exact=True).click()
        row.locator("[name=experimentName]").fill("강북 정기점검")
        row.locator("input[type=submit]").first.click()
        p.reload()
        expect(row).to_contain_text("강북 정기점검")
        row.locator("details > summary").first.click()
        row.get_by_role("button",name="실험 계획서 받기").click()
        expect(p.locator("#plan-rows")).to_contain_text("가상 예약 집계표")
        expect(p.locator("#plan-rows")).to_contain_text("검증용 CRM팀")
        with p.expect_download() as dl: p.locator("#plan-md").click()
        download=dl.value
        assert "강북" in download.suggested_filename and "2026-11" in download.suggested_filename
        body=Path(download.path()).read_text(encoding="utf-8-sig")
        assert "175" in body and "B안 승자" in body
        with p.expect_download(timeout=60000) as dl: p.locator("#plan-pdf").click()
        pdf_path=Path(dl.value.path())
        assert pdf_path.read_bytes().startswith(b"%PDF")
        import pymupdf
        with pymupdf.open(pdf_path) as pdf:
            text="".join(page.get_text() for page in pdf)
            assert all(value in text for value in ["강북","175","가상 예약 집계표","검증용 CRM팀"])
            pdf[0].get_pixmap(matrix=pymupdf.Matrix(1,1)).save(str(Path(args.output).with_name("crm-plan-preview.png")))
    elif i == 27:
        sample(p); counts(p,120,122); source(p)
        sample(p); counts(p,120,175); source(p)
        p.locator("#rail-records").click()
        p.locator("#experiment-search").fill("2026-11")
        p.locator("#decision-filter").select_option(label="판단 보류")
        expect(p.locator("#dash-list > li:visible")).to_have_count(1)
        p.reload(); expect(p.locator("#decision-filter")).to_have_value("판단 보류")
        expect(p.locator("#dash-list > li:visible")).to_have_count(1)
        p.locator("#filter-reset").click(); p.reload()
        expect(p.locator("#dash-list > li:visible")).to_have_count(2)
    elif i == 28:
        p.goto(BASE); p.evaluate("(k)=>localStorage.setItem(k,'{broken')",KEY); p.reload()
        expect(p.locator("#history-status")).to_be_visible()
        expect(p.locator("#history-status")).to_contain_text("읽지")
        p.locator("#dash-start").click(); p.locator("#example").click()
        assert p.evaluate("(k)=>localStorage.getItem(k)",KEY)=="{broken"
    elif i == 29:
        p.add_init_script("Storage.prototype.setItem = function(){throw new DOMException('검증용 저장 거부','QuotaExceededError')}")
        sample(p)
        expect(p.locator("#history-status")).to_be_visible()
        expect(p.locator("#history-status")).to_contain_text("저장하지")
    elif i == 30:
        sample(p); counts(p,120,175); criteria(p)
        p.locator("#withdraw-a").fill("0"); p.locator("#withdraw-b").fill("30")
        home(p)
        for w,h in [(390,844),(1366,768),(1497,616)]:
            p.set_viewport_size({"width":w,"height":h}); p.evaluate("document.fonts.ready")
            dims=p.evaluate("[document.documentElement.scrollWidth,document.documentElement.scrollHeight]")
            assert dims==[w,h],dims
            boxes=p.locator("#dashboard > :is(.decision-card,.home-panel)").evaluate_all("es=>es.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height])")
            assert max(x[0] for x in boxes)-min(x[0] for x in boxes)<1
            assert max(x[1] for x in boxes)-min(x[1] for x in boxes)<1,boxes
            p.screenshot(path=str(Path(args.output).with_name(f"crm-layout-{w}.png")),full_page=True)
        p.locator("#home-next").click(); expect(p.locator("#verdict")).to_be_focused()

output=Path(args.output)
output.parent.mkdir(parents=True,exist_ok=True)
results=json.loads(output.read_text(encoding="utf8")) if args.only and output.exists() else {}
selected=[int(s) for s in args.only.split(",")] if args.only else range(1,31)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    for i in selected:
        context=browser.new_context(viewport={"width":390,"height":844},accept_downloads=True)
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        try:
            evidence=run(i,page)
            assert not errors,errors
            result={"name":names[i-1],"status":"PASS","url":BASE}
            if evidence: result["evidence"]=evidence
        except Exception as error:
            result={"name":names[i-1],"status":"FAIL","error":str(error)[:1600],"pageErrors":errors,"url":BASE}
            try: page.screenshot(path=str(output.with_name(f"crm-fail-{i}.png")),full_page=True)
            except Exception: pass
        results[str(i)]=result
        output.write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf8")
        print(i,result["status"],names[i-1],result.get("error","")[:160],flush=True)
        context.close()
    browser.close()

raise SystemExit(1 if any(results[str(i)]['status'] != 'PASS' for i in selected) else 0)

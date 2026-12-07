"""Regression checks for the ebook case and independent experiment records."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GITHUB = "https://github.com/jhheo51-arch/AB-Test#readme"
EBOOK = "https://ab-ebook-editorial-preview.jhheo5163.workers.dev/#booking-vs-completion"
CASE = "https://ab-journey-preview.jhheo5163.workers.dev/?case=test-drive-ebook-7"
LOCAL = (ROOT / "tool/journey-comparator/index.html").as_uri()
HISTORY_KEY = "journey-comparator.history.v1"


def open_case(page, live):
    if not live:
        page.goto(LOCAL + "?case=test-drive-ebook-7")
        return
    assert page.goto(GITHUB, wait_until="domcontentloaded").ok
    expect(page.get_by_text("철회 20명은 이 시승 사례에서만 나온 경계입니다.", exact=True)).to_be_visible()
    page.get_by_role("link", name="전자책 7장 도표에서 시작", exact=True).tap()
    expect(page).to_have_url(EBOOK)
    expect(page.locator(".comparison-withdrawal")).to_contain_text("20명일 때 +0.201%p")
    page.get_by_role("link", name="A/B 고객 여정 비교기 열기", exact=True).tap()
    expect(page).to_have_url(CASE)


def verify_case(browser, width, live):
    page = browser.new_page(viewport={"width": width, "height": 844}, is_mobile=True, has_touch=True)
    open_case(page, live)
    winner = page.locator("#verdict")
    benefit = page.locator("#ebook-expansion-status")
    rollout = page.locator("#ebook-rollout-status")
    completion = page.get_by_role("spinbutton", name="B안 완료 인원", exact=True)
    withdrawal = page.get_by_role("spinbutton", name="B안 수신 철회 인원", exact=True)
    expect(completion).to_have_value("332")
    expect(withdrawal).to_have_value("41")
    completion.fill("346")
    expect(winner).to_have_text("판단 보류")
    page.get_by_role("button", name="347명 · 개선폭 미달").tap()
    expect(completion).to_have_value("347")
    expect(winner).to_have_text("B안 승자")
    expect(benefit).to_have_text("개선폭 기준 미달")
    expect(withdrawal).to_have_value("19")
    expect(rollout).to_have_text("최종 확대 보류")
    completion.fill("363")
    expect(benefit).to_have_text("개선폭 기준 미달")
    page.get_by_role("button", name="364명 · 철회 19명", exact=True).tap()
    expect(completion).to_have_value("364")
    expect(withdrawal).to_have_value("19")
    expect(rollout).to_have_text("확대 검토 가능")
    expect(page.locator("#ebook-boundary-note")).to_be_hidden()
    expect(page.locator("#ebook-guardrail-reason")).to_contain_text("+0.166%p")
    page.get_by_role("button", name="집계 다시 조절").tap()
    expect(completion).to_be_focused()
    page.get_by_role("button", name="B안 수신 철회 인원 1명 늘리기").tap()
    expect(withdrawal).to_have_value("20")
    expect(completion).to_have_value("364")
    page.get_by_role("button", name="완료율 판정하기").tap()
    expect(winner).to_have_text("B안 승자")
    expect(benefit).to_have_text("개선폭 기준 통과")
    expect(rollout).to_have_text("최종 확대 보류")
    for selector in ("#verdict", "#ebook-expansion-status", "#ebook-rollout-status"):
        expect(page.locator(selector)).to_be_in_viewport()
    expect(page.locator("#ebook-guardrail-reason")).to_contain_text("+0.201%p")
    expect(page.locator("#ebook-boundary-note")).to_be_visible()
    expect(page.locator("#ebook-boundary-note")).to_contain_text("이 사례의 집계에서만 나온 경계")
    assert page.evaluate("document.documentElement.scrollWidth===innerWidth")
    page.get_by_role("button", name="원래 집계로 되돌리기").tap()
    expect(completion).to_have_value("332")
    expect(withdrawal).to_have_value("41")
    expect(page.locator("#ebook-boundary-note")).to_be_hidden()
    if live:
        page.locator("#ebook-result-return").tap()
        expect(page).to_have_url(EBOOK)
        expect(page.locator("#booking-vs-completion h3")).to_be_in_viewport()
        page.get_by_role("link", name="A/B 고객 여정 비교기 열기", exact=True).tap()
        expect(page).to_have_url(CASE)
    page.get_by_role("button", name="내 캠페인으로 비교하기", exact=True).tap()
    expect(page.get_by_role("textbox", name="비교할 상황과 두 가지 안")).to_be_focused()
    expect(page.get_by_role("textbox", name="비교할 상황과 두 가지 안")).to_have_value("")
    assert "?case=" not in page.url
    page.reload()
    expect(page.get_by_role("heading", name="어떤 고객 여정을 비교할까요?")).to_be_visible()
    page.get_by_role("button", name="정기점검 예시로 시작").tap()
    page.locator("#load-counts").tap()
    expect(winner).to_have_text("B안 승자")
    expect(page.locator("#ebook-guardrail")).not_to_be_visible()
    page.close()


def verify_legacy_counts(browser):
    page = browser.new_page()
    page.goto(LOCAL)
    page.evaluate("""key => localStorage.setItem(key, JSON.stringify([{
      id: 'old-gemini', inputs:{situation:'이전 설계'}, demo:false,
      plan:{a:['첫 안내','대기','미예약','재안내'], b:['첫 안내','대기','미예약','재안내'],
            data:['예약 기록'], hypothesis:'비교 목적', assignment:'무작위 배정',
            metric:'예약률', stopping:'사전 표본과 관측 완료'},
      counts:{values:{totalA:1000,hitsA:120,totalB:1000,hitsB:175}, complete:true, source:'sample'}
    }]))""", HISTORY_KEY)
    page.reload()
    page.get_by_role("button", name="이전 설계 Gemini 설계").click()
    expect(page.locator("#verdict")).to_have_text("결과 대기")
    expect(page.locator("#hits-b")).to_have_value("175")
    expect(page.locator("#hits-b")).to_have_attribute("readonly", "")
    expect(page.locator("#counts-ready")).to_be_disabled()
    expect(page.locator("#load-counts")).not_to_be_visible()
    page.locator("#reset-counts").click()
    expect(page.locator("#hits-b")).to_have_value("")
    expect(page.locator("#hits-b")).to_be_editable()
    expect(page.locator("#counts-ready")).to_be_enabled()
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="begin at the public GitHub README")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        for width in (320, 390, 430):
            verify_case(browser, width, args.live)
            print(f"PASS {width}px: case, thresholds, reset and independent sample", flush=True)
        if not args.live:
            verify_legacy_counts(browser)
            print("PASS legacy sample is preserved and excluded from individual decisions", flush=True)
        browser.close()

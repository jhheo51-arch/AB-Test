"""Check the public mobile dashboard, decision boundaries and saved example."""
from pathlib import Path
from urllib.parse import urljoin
from playwright.sync_api import expect, sync_playwright

URL = "https://ab-journey-preview.jhheo5163.workers.dev/"
ASSETS = Path(__file__).resolve().parents[1] / "tool/journey-comparator"


def check_layout(page):
    page.goto(URL)
    start = page.locator("#dash-start")
    case = page.get_by_role("link", name="시승 사례로 체험")
    expect(start).to_be_in_viewport()
    expect(case).to_be_in_viewport()
    assert abs(start.bounding_box()["y"] - case.bounding_box()["y"]) < 4
    assert page.evaluate("innerWidth === document.documentElement.scrollWidth")
    expect(page.locator("figcaption")).to_have_text("가상 시승 사례의 28일 완료율")


def check_case(page):
    page.get_by_role("link", name="시승 사례로 체험").tap()
    hits = page.locator("#ebook-hits-b")
    withdrawal = page.locator("#ebook-opt-outs-b")
    winner = page.locator("#verdict")
    benefit = page.locator("#ebook-expansion-status")
    rollout = page.locator("#ebook-rollout-status")
    expect(hits).to_have_value("332")
    hits.fill("346")
    expect(winner).to_have_text("판단 보류")
    hits.fill("347")
    expect(winner).to_have_text("B안 승자")
    expect(benefit).to_have_text("개선폭 기준 미달")
    hits.fill("363")
    expect(benefit).to_have_text("개선폭 기준 미달")
    hits.fill("364")
    for count, limit, decision in [(19, "+0.166%p", "확대 검토 가능"), (20, "+0.201%p", "최종 확대 보류")]:
        withdrawal.fill(str(count))
        expect(hits).to_have_value("364")
        expect(winner).to_have_text("B안 승자")
        expect(benefit).to_have_text("개선폭 기준 통과")
        expect(rollout).to_have_text(decision)
        expect(page.locator("#ebook-guardrail-reason")).to_contain_text(limit)
        print(count, limit, decision, flush=True)
    page.locator("#ebook-count-reset").tap()
    expect(hits).to_have_value("332")
    expect(withdrawal).to_have_value("41")


def check_history(page):
    page.goto(URL)
    page.locator("#dash-start").tap()
    page.locator("#example").tap()
    page.locator("#load-counts").tap()
    expect(page.locator("#verdict")).to_have_text("B안 승자")
    for hits, wording in [(122, "B안의 예약률이 0.2%p 높지만"), (118, "A안의 예약률이 0.2%p 높지만"), (120, "두 안의 예약률이 같고")]:
        page.locator("#hits-b").fill(str(hits))
        expect(page.locator("#verdict-reason")).to_contain_text(wording)
    page.locator("#hits-b").fill("122")
    page.locator("#dashboard-back").tap()
    row = page.locator("#dash-list button")
    expect(row).to_contain_text("B안의 예약률이 0.2%p 높지만")
    page.reload()
    for text in ["12.00%", "12.20%", "판단 보류", "95% 신뢰구간에 0이 포함"]:
        expect(row).to_contain_text(text)
    row.tap()
    expect(page.locator("#hits-b")).to_have_value("122")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        for width in (320, 390, 430):
            page = browser.new_page(viewport={"width": width, "height": 844}, is_mobile=True, has_touch=True)
            check_layout(page)
            if width == 390:
                for selector, attr, filename in [(".rail-brand img", "src", "fox.webp"), ("link[rel=icon]", "href", "favicon.png")]:
                    address = urljoin(URL, page.locator(selector).get_attribute(attr))
                    assert page.request.get(address).body() == (ASSETS / filename).read_bytes()
                check_case(page)
                check_history(page)
            page.close()
        print("PASS public mobile dashboard")

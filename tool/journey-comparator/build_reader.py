"""Build the dashboard's paginated reader from the published book PDF."""
from html import escape
from pathlib import Path
import sys

import pymupdf
from PIL import Image

output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)
source = Path(__file__).resolve().parents[2] / "e-book" / "ebook.pdf"
with pymupdf.open(source) as book:
    total = len(book)
    pages = []
    for number, page in enumerate(book, 1):
        w, h = page.rect.width, page.rect.height
        pixels = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
        Image.frombytes("RGB", (pixels.width, pixels.height), pixels.samples).save(
            output / f"{number}.webp", quality=90, method=4)
        links = []
        for item in page.get_links():
            if item["kind"] == pymupdf.LINK_GOTO and item["page"] >= 0:
                url = str(item["page"] + 1)
            elif item.get("uri", "").startswith(("https://", "http://")):
                url = item["uri"]
            else:
                continue
            box = item["from"]
            label = " ".join(page.get_textbox(box + (-2, -2, 2, 2)).split()) or url
            if item["kind"] == pymupdf.LINK_GOTO:
                destinations = [("spread", url), ("single", url + "#single")]
            else:
                destinations = [("", url)]
            for mode, destination in destinations:
                links.append(f'<a class="{mode}" href="{escape(destination, quote=True)}" aria-label="{escape(label, quote=True)}"><rect x="{box.x0}" y="{box.y0}" width="{box.width}" height="{box.height}" fill="transparent"/></a>')
        picture = f'<image href="{number}.webp" width="{w}" height="{h}"/>'
        start = number if number % 2 else number - 1
        if start + 2 <= total:
            picture += f'<a class="spread" href="{start+2}" aria-label="다음 두 쪽"><rect width="{w}" height="{h}" fill="transparent"/></a>'
        if number < total:
            picture += f'<a class="single" href="{number+1}#single" aria-label="다음 쪽"><rect width="{w}" height="{h}" fill="transparent"/></a>'
        pages.append(f'<svg viewBox="0 0 {w} {h}" aria-label="{number}쪽"><desc>{escape(page.get_text())}</desc>{picture}{"".join(links)}</svg>')
    for number in range(1, total + 1):
        start = number if number % 2 else number - 1
        end = min(start + 1, total)
        prev = f'<a href="{start-2}" rel="prev">‹ 이전</a>' if start > 1 else '<span>‹ 이전</span>'
        nxt = f'<a href="{start+2}" rel="next">다음 ›</a>' if end < total else '<span>다음 ›</span>'
        single_prev = f'<a href="{number-1}#single" rel="prev">‹ 이전</a>' if number > 1 else '<span>‹ 이전</span>'
        single_next = f'<a href="{number+1}#single" rel="next">다음 ›</a>' if number < total else '<span>다음 ›</span>'
        html = f"""<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TRI-V 실험 판단법 | {number}쪽</title><link rel="stylesheet" href="/book.css">
<body id="single"><header><a href="/">‹ 대시보드</a><b>TRI-V 실험 판단법</b><a class="spread" href="2">목차</a><a class="single" href="2#single">목차</a></header>
<div class="view-mode" role="group" aria-label="페이지 보기 방식"><a class="two-mode" href="{number}">두 쪽 보기</a><a class="one-mode" href="#single">한 쪽 보기</a></div><main class="page-{number-start+1}">{"".join(pages[start-1:end])}</main>
<nav class="spread" aria-label="책장 넘기기">{prev}<strong>{start}–{end} / {total}쪽</strong>{nxt}</nav><nav class="single" aria-label="책장 넘기기">{single_prev}<strong>{number} / {total}쪽</strong>{single_next}</nav></body></html>"""
        (output / f"{number}.html").write_text(html, encoding="utf-8")

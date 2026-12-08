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
        if '--html-only' not in sys.argv:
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
                destinations = [("spread", url)]
            else:
                if url == 'https://ab-journey-preview.jhheo5163.workers.dev/?case=test-drive-ebook-7':
                    url += '&reader=lab'
                destinations = [("", url)]
            for mode, destination in destinations:
                links.append(f'<a class="{mode}" href="{escape(destination, quote=True)}" aria-label="{escape(label, quote=True)}"><rect x="{box.x0}" y="{box.y0}" width="{box.width}" height="{box.height}" fill="transparent"/></a>')
        picture = f'<image href="{number}.webp" width="{w}" height="{h}"/>'
        start = number if number % 2 else number - 1
        if start + 2 <= total:
            picture += f'<a class="spread" href="{start+2}" aria-label="다음 두 쪽"><rect width="{w}" height="{h}" fill="transparent"/></a>'
        pages.append(f'<svg viewBox="0 0 {w} {h}" aria-label="{number}쪽"><desc>{escape(page.get_text())}</desc>{picture}{"".join(links)}</svg>')
    for number in range(1, total + 1):
        start = number if number % 2 else number - 1
        end = min(start + 1, total)
        prev = f'<a href="{start-2}" rel="prev">‹ 이전</a>' if start > 1 else '<span>‹ 이전</span>'
        nxt = f'<a href="{start+2}" rel="next">다음 ›</a>' if end < total else '<span>다음 ›</span>'
        guide = '<aside class="case-guide"><strong>읽은 기준을 직접 확인해 보세요</strong><p>원래 집계로 시작합니다. 완료 364명과 철회 19명, 20명을 차례로 비교하세요. +0.5%p와 +0.2%p는 이 사례의 교육용 기준이며 실제 발송 승인이 아닙니다.</p><a href="/?case=test-drive-ebook-7&amp;reader=lab">Journey Lab에서 7장 사례 확인하기</a></aside>' if start == 35 else ''
        html = f"""<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TRI-V 실험 판단법 | {start}–{end}쪽</title><link rel="stylesheet" href="/book.css?v=paired-20261208">
<body><header><a href="/">‹ 대시보드</a><b>TRI-V 실험 판단법</b><a href="2">목차</a><a href="35">7장 사례</a></header>
<label class="zoom-control"><input id="book-zoom" type="checkbox"> 두 쪽 확대</label><div class="book-viewport"><main>{"".join(pages[start-1:end])}</main></div>
<nav aria-label="책장 넘기기">{prev}<strong>{start}–{end} / {total}쪽</strong>{nxt}</nav>{guide}</body></html>"""
        (output / f"{number}.html").write_text(html, encoding="utf-8")

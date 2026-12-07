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
            links.append(f'<a href="{escape(url, quote=True)}" aria-label="{escape(label, quote=True)}"><rect x="{box.x0}" y="{box.y0}" width="{box.width}" height="{box.height}" fill="transparent"/></a>')
        picture = f'<image href="{number}.webp" width="{w}" height="{h}"/>'
        if number < total:
            picture = f'<a href="{number+1}" aria-label="책장을 눌러 다음 쪽으로">{picture}</a>'
        prev = f'<a href="{number-1}" rel="prev">‹ 이전 쪽</a>' if number > 1 else '<span>‹ 이전 쪽</span>'
        nxt = f'<a href="{number+1}" rel="next">다음 쪽 ›</a>' if number < total else '<span>다음 쪽 ›</span>'
        html = f"""<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>승자 다음의 결정 | {number}쪽</title><link rel="stylesheet" href="/book.css">
<header><a href="/">‹ 대시보드</a><b>승자 다음의 결정</b><a href="2">목차</a></header><main><svg viewBox="0 0 {w} {h}" aria-label="{number}쪽"><desc>{escape(page.get_text())}</desc>{picture}{''.join(links)}</svg></main>
<nav aria-label="책장 넘기기">{prev}<strong>{number} / {total}쪽</strong>{nxt}</nav></html>"""
        (output / f"{number}.html").write_text(html, encoding="utf-8")

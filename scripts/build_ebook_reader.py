"""Render the canonical PDF and preserve its links for the standalone web reader."""
import json
from pathlib import Path
import sys
import pymupdf as fitz
from PIL import Image

root = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]) / 'reader-pages'
output.mkdir(parents=True, exist_ok=True)
with fitz.open(root / 'e-book/ebook.pdf') as book:
    pages = []
    for i, page in enumerate(book, 1):
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
        Image.frombytes('RGB', (pix.width, pix.height), pix.samples).save(output / f'{i}.webp', quality=90, method=4)
        links = []
        for item in page.get_links():
            if item['kind'] == fitz.LINK_GOTO and item['page'] >= 0:
                href = f'#page={item["page"] + 1}'
            elif item.get('uri', '').startswith(('https://', 'http://')):
                href = item['uri']
            else:
                continue
            rect = item['from']
            links.append(dict(href=href, label=' '.join(page.get_textbox(rect + (-2,-2,2,2)).split()) or '관련 자료 열기',
                left=rect.x0/page.rect.width*100, top=rect.y0/page.rect.height*100,
                width=rect.width/page.rect.width*100, height=rect.height/page.rect.height*100))
        pages.append(dict(number=i, width=page.rect.width, height=page.rect.height, text=page.get_text(), links=links))
    (output / 'pages.json').write_text(json.dumps(dict(title='TRI-V 실험 판단법', total=len(book), pages=pages), ensure_ascii=False), encoding='utf-8')
print(f'Rendered {len(pages)} pages and {sum(len(p["links"]) for p in pages)} links')

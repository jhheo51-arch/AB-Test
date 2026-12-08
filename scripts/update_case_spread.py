"""Prepare and replace only pages 35–36, preserving the other 94 pages.

python scripts/update_case_spread.py prepare <spread.html> <ebook_base_url>
Print that HTML with Chromium (CSS page size, backgrounds enabled), then:
python scripts/update_case_spread.py apply <spread.pdf> <output.pdf>

Use a separate output path, verify it, then replace e-book/ebook.pdf.
The 96-page canonical PDF is the base; do not repaginate the full book for
this local correction. The two sections in print.html are the editable source.
"""
from pathlib import Path
import re
import sys
import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]


def prepare(output, base_url):
    source = (ROOT / 'e-book/print.html').read_text(encoding='utf-8')
    head = source[:source.index('</head>')].replace('<head>', f'<head><base href="{base_url.rstrip("/")}/">')
    pages = re.findall(r'<section class="case-spread-page".*?</section>', source, re.S)
    assert len(pages) == 2
    style = '''<style>
    @page{size:190mm 255mm;margin:15mm 15mm 17mm;
      @bottom-left{content:"CRM A/B 테스트 실무"}
      @bottom-right{content:none}}
    .case-spread-page[data-case-page="35"]{page:case35}
    .case-spread-page[data-case-page="36"]{page:case36}
    @page case35{@bottom-right{content:"35"}}
    @page case36{@bottom-right{content:"36"}}
    </style>'''
    Path(output).write_text(head + style + '</head><body><main class="reading">' + '\n'.join(pages) + '</main></body></html>', encoding='utf-8')


def apply(rendered, output):
    source = ROOT / 'e-book/ebook.pdf'
    assert Path(output).resolve() != source.resolve(), 'Verify a separate output before replacing the canonical PDF'
    book, spread = fitz.open(source), fitz.open(rendered)
    assert len(book) == 96 and len(spread) == 2
    assert 'B안이 이겨도 확대는 보류할 수 있다' in spread[1].get_text()
    # Keep page objects and incoming links. Replace only their painted content
    # and outgoing link annotations, without redacting or deleting any page.
    guide = next(link for link in book[34].get_links() if link['kind'] == fitz.LINK_GOTO)
    for offset in range(2):
        page = book[34 + offset]
        for link in page.get_links():
            page.delete_link(link)
        xref = book.get_new_xref()
        book.update_object(xref, '<<>>')
        book.update_stream(xref, b'')
        page.set_contents(xref)
        assert page.rect == spread[offset].rect
        page.show_pdf_page(page.rect, spread, offset)
        for link in spread[offset].get_links():
            if link.get('uri', '').endswith('#materials-case-1'):
                page.insert_link({'kind':fitz.LINK_GOTO, 'from':link['from'], 'page':guide['page'], 'to':guide['to']})
            elif link.get('uri', '').startswith('https://ab-journey-preview.jhheo5163.workers.dev/'):
                page.insert_link({'kind':fitz.LINK_URI, 'from':link['from'], 'uri':link['uri']})
            else:
                raise ValueError(f'Unmapped spread link: {link}')
        # Chromium omits a fragment link when its target is outside the
        # two-page print fragment. Restore that one full-book destination.
        if offset == 0 and not any(l['kind'] == fitz.LINK_GOTO for l in page.get_links()):
            boxes = spread[offset].search_for('사례 자료 길잡이')
            assert len(boxes) == 1
            page.insert_link({'kind':fitz.LINK_GOTO, 'from':boxes[0], 'page':guide['page'], 'to':guide['to']})
    book.save(output, garbage=4, deflate=True)
    with fitz.open(output) as final, fitz.open(source) as before:
        assert len(final) == 96 and final.get_toc() == before.get_toc()
        assert any('case=test-drive-ebook-7' in link.get('uri', '') for link in final[34].get_links())
        for number in range(96):
            if number not in (34, 35):
                assert final[number].get_pixmap().digest == before[number].get_pixmap().digest, number + 1
        assert not any('127.0.0.1' in link.get('uri', '') for page in final for link in page.get_links())
    print('96 pages; 94 unchanged page renders; preserved TOC and case links.')


if __name__ == '__main__':
    if sys.argv[1] == 'prepare':
        prepare(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'apply':
        apply(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit('Use prepare or apply')

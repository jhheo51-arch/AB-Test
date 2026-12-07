from pathlib import Path
from html import escape
import re
from playwright.sync_api import sync_playwright
from pymupdf import open as open_pdf, Point, LINK_GOTO, LINK_NAMED

ROOT=Path(__file__).resolve().parent
source=ROOT/'ebook-source.html'
out=source.read_text(encoding='utf-8').replace(' loading="lazy"', '')
path=ROOT/'ebook.html'
ids=list(dict.fromkeys(re.findall(r'<span class="folio" data-id="([^"]+)">',out)))
probes='<div class="ref-probes">'+''.join(f'<a href="#{escape(key,quote=True)}">XREF{i:03d}Q</a>' for i,key in enumerate(ids))+'</div>'
def render(page,file):
    page.goto(path.as_uri(),wait_until='load')
    page.evaluate('document.fonts.ready')
    assert page.locator('img').evaluate_all('(images) => images.every(img => img.complete && img.naturalWidth > 0)')
    page.pdf(path=str(file),print_background=True,prefer_css_page_size=True,outline=True,tagged=True)
with sync_playwright() as w:
    browser=w.chromium.launch(channel='msedge')
    page=browser.new_page()
    path.write_text(out.replace('</main>',probes+'</main>',1),encoding='utf-8')
    pdf=ROOT/'승자 다음의 결정.pdf'
    render(page,pdf)
    destinations={}
    with open_pdf(pdf) as doc:
        refs=doc.resolve_names()
        print('probe pages',len(doc),'destinations',len(refs),'sample',list(refs.items())[:2],flush=True)
        for i,key in enumerate(ids):
            d=refs.get(key)
            if d is not None: destinations[key]=d['page']+1
        print('mapped',len(destinations),'of',len(ids),'unmapped',[k for k in ids if k not in destinations],flush=True)
    assert len(destinations)==len(ids)
    def folios(m): return m[1]+str(destinations[m[2]])+m[3]
    out=re.sub(r'(<span class="folio" data-id="([^"]+)">)\d+(</span>)',folios,out)
    path.write_text(out,encoding='utf-8')
    render(page,pdf)
    with open_pdf(pdf) as doc:
        print('final pages',len(doc),flush=True)
        names=doc.resolve_names()
        assert all(names[k]['page']+1==n for k,n in destinations.items())
        for sheet in doc:
            for link in sheet.get_links():
                if link['kind']!=LINK_NAMED or link.get('nameddest') not in names:
                    continue
                dest=names[link['nameddest']]
                number=dest['page']
                x,y=dest['to']
                sheet.delete_link(link)
                sheet.insert_link({'kind':LINK_GOTO,'from':link['from'],'page':number,
                    'to':Point(x,max(0,doc[number].rect.height-y))})
        metadata=doc.metadata
        metadata.update({'title':'승자 다음의 결정','author':'허재혁'})
        doc.set_metadata(metadata)
        doc.set_pagemode('UseOutlines')
        doc.saveIncr()
    browser.close()

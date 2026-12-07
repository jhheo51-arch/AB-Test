# A/B Test 편집 원본과 도구 작업 소스

2026년 12월 7일에 보관한 전자책 편집 원본과 A/B Test 도구 작업 소스입니다. 현재 전자책은 [e-book](../../e-book/)에 있고, 고객 여정 비교기는 [tool/journey-comparator](../../tool/journey-comparator/)에 있습니다.

## 전자책 편집 원본

[ebook/ebook-source.html](ebook/ebook-source.html)에서 편집 원본을 열 수 있습니다. PDF를 만들려면 Python에 Playwright와 PyMuPDF를 설치하고 Microsoft Edge를 사용할 수 있는 환경에서 `python ebook/build_pdf.py`를 실행합니다. 결과물은 `ebook/`에 생성됩니다.

## A/B Test 도구 작업 소스

각 폴더는 작업 당시 수정된 소스만 담고 있습니다. 복원할 때는 기준 커밋의 원래 파일과 비교합니다.

| 작업 | 기준 커밋 | 파일 수 |
| --- | --- | ---: |
| [확대 후속 판단](snapshots/AB-Test-followup/) | `3062fc505736b38d7b9872ae96a854cb880f4985` | 3 |
| [고객 여정 비교기](snapshots/AB-Test-journey-github-20261204/) | `24beba2b7d6f0efe9f9ea2801668dfb50ffe2fac` | 7 |

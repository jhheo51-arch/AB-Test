# A/B Test

2026-12-08: **실험 계획서 미리보기 → 엑셀 실행표 받기**에서 같은 실험의 실행계획, 집계입력, 판정기록과 실행체크를 XLSX로 받습니다. 집계입력 시트만 CSV UTF-8로 저장해 다시 가져오면 Lab에서 재판정합니다. 엑셀 판정기록은 다운로드 시점의 기록입니다. [사용 방법](tool/journey-comparator/README.md#엑셀-실행표-받기), [전자책과 Lab, 발표 정합성 및 실제 Excel 검사](tool/journey-comparator/QA-ALIGNMENT-EXCEL.md).

2026-12-08: 정기점검 재안내 설계의 대상은 예약 미완료이면서 수신에 동의한 고객으로 통일했습니다. 이미 예약했거나 수신을 철회한 고객은 제외하고, 결과는 각 고객의 배정 시각부터 정한 기간을 관측한 뒤 비교합니다. [Journey Lab](https://ab-journey-preview.jhheo5163.workers.dev/)에서 상황과 A/B안을 자연어로 입력해 설계할 수 있습니다. 기간을 입력하지 않으면 28일을 **예시 기본값**으로 표시해 실험 전 확정을 요구합니다. Gemini의 초안에 이 규칙을 적용하며, 첫 안내 시각도 실행 전에 확인해야 합니다. [발표 시연용 계획서](presentation/final-implementation/routine-experiment-prd.pdf)는 배정 후 28일 기준입니다.

[예약 조건과 관측 기간 재검증](tool/journey-comparator/QA-BOOKING-CONSISTENCY.md)에는 기간 미입력, 명시한 28일과 다른 기간을 입력한 실제 Gemini 결과, 시연 계획서와 영상의 일치 여부를 기록했습니다.

2026-12-08: 기본 50개를 수정과 백업이 가능한 **내 실험**에 통합했습니다. 실제 휴대폰은 현재 연결할 기기가 없어 미검증입니다. [최신 변경과 확인 범위](tool/journey-comparator/QA-OWNED-EXPERIMENTS.md).

CRM A/B 테스트의 설계·분석·판단을 돕는 공개 프로젝트입니다. 전자책 저자는 허재혁입니다.

| 작업 | 진입점 |
| --- | --- |
| 전자책 최신본 | [안내](e-book/README.md), [두 쪽 펼침 보기](https://ab-ebook-editorial-preview.jhheo5163.workers.dev/reader), [PDF 다운로드 (96쪽)](https://github.com/jhheo51-arch/AB-Test/raw/refs/heads/main/e-book/ebook.pdf), [원고](e-book/ebook.md) |
| JH Motors 시승 실험 실습팩 | [ZIP 바로 받기](https://raw.githubusercontent.com/jhheo51-arch/AB-Test/main/practice/jh-motors-test-drive-v13.zip) · [검증한 16행 CSV 바로 받기](https://raw.githubusercontent.com/jhheo51-arch/AB-Test/main/practice/JH-Motors-intervals-0.8-0.15-v13.csv) · 전자책 35쪽의 합성 고객 6,555명으로 배정 후 28일 시승 완료율, 예약률과 수신 철회율을 검산합니다. 고객별 CSV, SQLite, 열 설명서, 검산표와 SQL을 담았습니다. 압축을 풀고 `python verify_stats.py`를 실행하면 세 지표의 B−A 차이, 95% 신뢰구간과 양측 p값을 전자책 35쪽과 대조합니다. `python practice_boundary.py --intervals --compare`로 네 기준의 경계 전후 조합, 전체 95% 구간과 판정 이유를 한 번에 확인합니다. 같은 명령에 `--csv intervals.csv`를 추가하면 화면의 각 행을 기준과 함께 새 CSV 파일로 저장합니다. `python practice_boundary.py --intervals --min-improvement-pp 1 --max-withdrawal-pp 0.1`은 기준만으로 최소 완료 인원과 최대 철회 인원을 찾습니다. 최소 완료 직전과 최대 철회 직후도 조합해 B−A 전체 95% 신뢰구간과 확대 판정 이유를 보여줍니다. `--intervals`만 실행하면 0.8%p와 0.15%p를 적용합니다. `python practice_boundary.py --compare`를 실행하면 전자책 기본값(0.5%p, 0.2%p)과 최소 개선폭만 1%p, 철회 허용폭만 0.1%p, 둘 다 변경한 경우의 경계를 한 표로 확인합니다. 인원을 지정하지 않고 `python practice_boundary.py --find`를 실행하면 B안 예약 고객 수 범위에서 우세와 확대 검토에 필요한 최소 완료 인원을 찾고, 배정 고객 수 범위에서 허용되는 최대 철회 인원을 찾습니다. `python practice_boundary.py --find --min-improvement-pp 1 --max-withdrawal-pp 0.1`을 실행하면 기본 기준과 입력 기준을 한 표로 비교합니다. 두 숫자의 단위는 퍼센트포인트(%p)입니다. 압축 안의 **확대판정표.md**에서 완료 346·347·363·364명과 철회 19·20명의 여덟 조합을 확인하세요. `python practice_boundary.py`로 같은 표를 다시 계산할 수 있습니다. |
| 판단 기록 | [웹 양식](e-book/record.html), [작성 예시](e-book/record-example.md) |
| A/B Journey Lab | [실험 대시보드 열기](https://ab-journey-preview.jhheo5163.workers.dev/), [사용법과 실제 검증](tool/journey-comparator/README.md), [30개 시나리오 검사](tool/journey-comparator/QA-30.md), [전체 실험 대시보드 검증](tool/journey-comparator/QA-PORTFOLIO-DASHBOARD.md) |
| CRM A/B 테스트 도구 | [공유 보고서 예시](tool/app/examples/ROUTINE_SERVICE_ROLLOUT_REPORT.md), [현재 앱](tool/app/README.md), [최신 다운로드](tool/downloads/README.md), [시연 영상](tool/app/help/walkthrough.mp4), [제품 합의](tool/prd/README.md), [남은 과제](tool/ROADMAP.md) |
| A/B 실험노트 영상 | [제작 안내](video-production/README.md) |
| 구현 발표 최신본 | [12쪽 발표 PDF](presentation/final-implementation/implementation-talk.pdf), [영상 포함 PowerPoint](presentation/final-implementation/implementation-talk.pptx), [12분 7초 발표 대본](presentation/final-implementation/speaker-script.pdf), [1분 시연 영상](tool/journey-comparator/journey-demo.mp4) |

첫 독자용 본책은 96쪽입니다. 35쪽의 시승 사례와 85~86쪽의 핵심 개념을 함께 읽으세요. [별책 《캠페인 실험 단어장》 PDF 받기](https://github.com/jhheo51-arch/AB-Test/raw/refs/heads/main/e-book/vocabulary.pdf)에서 36개 용어를 6개 주제별로 뜻과 시승 사례로 익히고, 주제마다 여섯 문제를 푼 뒤 20쪽에서 정답을 확인할 수 있습니다. [단어장 웹에서 읽기](https://ab-ebook-editorial-preview.jhheo5163.workers.dev/vocabulary.html)에서는 주제별로 답을 입력하고 채점합니다. 여섯 문제를 채점하면 그 주제의 학습이 완료됩니다. 첫 화면에서 주제별 진행 상태를 확인하세요. 입력 중인 답과 채점 결과는 같은 브라우저에 저장됩니다. [웹 전체 용어 해설](https://ab-ebook-editorial-preview.jhheo5163.workers.dev/#_10)에서는 용어별 상세 설명을 계속 제공합니다.

## 실험 선택 삭제와 삭제 전 백업

1. **실험 기록**에서 지울 실험의 **선택**을 체크합니다. 검색한 결과만 한꺼번에 고르려면 **현재 목록 모두 선택**을 누르세요. 검색이나 필터로 숨겨진 실험은 선택에서 빠집니다.
2. **선택 삭제**에서 실험명, 집계 기간, 함께 삭제될 CSV 이력 개수와 삭제 후 남을 실험 수를 확인합니다.
3. 보관하려면 **선택 실험 백업 받기**를 눌러 JSON 파일을 받습니다. 실제 다운로드 완료를 확인하세요. 백업에는 선택한 실험의 설계, 집계, 출처, 사전 기준과 CSV 이력이 들어갑니다.
4. 삭제 확인란을 체크하고 **N개 삭제**를 누릅니다. 취소하거나 Escape를 누르면 지우지 않습니다. 복원하려면 **실험 백업 / 가져오기**에서 삭제 전 파일을 가져옵니다.

삭제는 현재 브라우저에만 적용됩니다. 기본 50개도 삭제할 수 있고 새로고침해도 다시 추가되지 않습니다. 대시보드 건수와 상태별 건수도 남은 실험으로 다시 계산합니다. 백업 없이 삭제한 기록은 앱에서 되돌릴 수 없습니다. 다른 브라우저와 이미 받은 파일은 삭제되지 않으며 백업 가져오기는 병합 방식입니다. 브라우저의 사이트 데이터 전체를 지우면 첫 방문 상태로 돌아갑니다.

[삭제와 복원 확인 결과](tool/journey-comparator/QA-DELETE.md).

## 실험과 CSV 이력 백업

[Journey Lab 실험 기록](https://ab-journey-preview.jhheo5163.workers.dev/?view=history&scope=all)에서 **실험 백업 / 가져오기**를 누르세요. 내 실험 전체 또는 하나를 JSON 파일로 받고, 다른 브라우저에서 같은 메뉴로 가져옵니다. 설계, 집계, 출처, 사전 기준과 CSV 갱신 및 복원 이력을 함께 옮깁니다. 적용 전에 추가할 실험과 현재 판정을 확인합니다. 같은 기록은 건너뛰고 내용이 달라진 같은 ID의 실험은 별도 사본으로 추가해 기존 기록을 유지합니다.

자동 동기화는 아닙니다. 기본 50개도 백업하며 API 키와 원본 CSV는 백업하지 않습니다. 백업에는 입력한 자료 위치와 담당자 등이 포함되므로 공유 전 확인하세요. [사용법](tool/journey-comparator/README.md#실험과-csv-이력-백업), [검증 결과와 제한](tool/journey-comparator/QA-BACKUP.md).

2026-12-08 실제 설치된 Chrome과 Edge에서 백업을 양방향으로 옮기는 12개 항목을 통과했습니다. 새로고침 후 집계, 출처, 판정과 CSV 이력이 유지되고 과거 집계 복원 뒤 대시보드와 한 페이지 PRD도 일치합니다. [브라우저별 검증과 증빙](tool/journey-comparator/QA-BACKUP.md#chrome과-edge-양방향-실제-검증).

## CRM LOOP 가상 재방문 사례 검증

로컬 실습에서 가상 캠페인 운영표를 최초 배정 기준으로 정리해 14일째 누적 결과를 비교했습니다. 진입 제외 6명을 빼면 미발송군은 6명 중 1명, 발송군은 14명 중 2명이 재방문했습니다. 이 시점의 결과로 확대 또는 추가 관찰을 선택하고, 이유와 재검토 조건을 저장한 뒤 복원하는 흐름을 자동 조작으로 확인했습니다. 실제 참여자가 혼자 판단을 마치는 사용성은 미검증입니다.

## 전자책 소개

### TRI-V 실험 판단법

**저자: 허재혁**

“어느 쪽의 숫자가 더 높은가?”에서 멈추지 않고, **그 결과를 믿을 수 있는지, 누구에게 적용할 수 있는지, 그래서 어떤 행동을 할지**까지 연결하는 CRM A/B 테스트 실무서입니다.

캠페인 결과를 해석하고 다음 실행을 제안해야 하는 CRM·마케팅 실무자, 분석 담당자와 판단 근거를 함께 정리하려는 독자를 대상으로 합니다. 교육용 합성 CRM 사례를 따라 실험 설계부터 결과 검토와 결정 기록까지 살펴봅니다.

**책에서 다루는 내용**

- **비교 가능한 실험 만들기:** 배정, 분석 단위, 분모와 관측 기간 등 결과를 해석하기 전에 확인할 조건.
- **평균 아래의 고객 읽기:** 전체 결과와 고객군별 결과를 구분하고 적용 범위를 검토하는 방법.
- **차이와 불확실성 이해하기:** 효과 크기, 신뢰구간, 유의확률과 필요한 정보량을 판단에 연결하는 방법.
- **회사에서 실행할 결정으로 옮기기:** 사업적 충분성, 고객 보호와 운영 조건, 다음 행동과 재검토 기준을 함께 기록하는 방법.

TRI-V는 저자가 기존 통계 원칙과 실무 판단을 연결하기 위해 제안한 프레임워크이며, 새로운 통계 검정법이나 현장 성과가 입증된 이론이라는 뜻은 아닙니다. 판단 기록 양식과 작성 예시도 함께 제공합니다.

[전자책 안내](e-book/README.md) · [두 쪽 펼침 보기](https://ab-ebook-editorial-preview.jhheo5163.workers.dev/reader) / [PDF 다운로드 (96쪽)](https://github.com/jhheo51-arch/AB-Test/raw/refs/heads/main/e-book/ebook.pdf) · [판단 기록 양식](e-book/record.html) · [작성 예시](e-book/record-example.md)

#### 전자책 7장 시승 사례 체험

[개인 사이트 홈](https://jaehyeokheo.com/)의 **전자책 7장 사례 보기**에서도 같은 도표를 바로 열 수 있습니다.

1. [전자책 35–36쪽에서 시작](https://ab-ebook-editorial-preview.jhheo5163.workers.dev/reader#page=35)을 열고 **Journey Lab에서 7장 사례 확인하기**를 누릅니다.
2. 원래 가상 집계가 채워집니다. A안은 배정 3,269명, 완료 298명, 수신 철회 27명입니다. B안은 배정 3,286명, 완료 332명, 수신 철회 41명입니다. B안의 완료와 철회 인원을 각각 바꿀 수 있습니다.
3. **B안 완료 인원**을 364명으로 두면 **B안 승자**와 **개선폭 기준 통과**가 표시됩니다. 완료율 차이의 95% 신뢰구간 하한 +0.502%p가 최소 개선폭 +0.5%p를 넘습니다. 347명도 B안 승자이며, 개선폭 기준에는 미달합니다.
4. **B안 수신 철회 인원**을 19명으로 입력한 뒤 `+` 버튼을 눌러 20명으로 바꾸세요. 철회율 차이(B−A)의 95% 신뢰구간 상한이 +0.166%p에서 +0.201%p로 올라 교육용 허용 증가폭 +0.2%p를 넘습니다. 승자와 개선폭 판정은 그대로 표시되고, 최종 판단이 **확대 검토 가능**에서 **최종 확대 보류**로 바뀝니다. **철회 20명은 이 시승 사례에서만 나온 경계입니다.** 내 캠페인에서는 B안의 철회율이 A안보다 얼마나 더 높을 수 있는지 추정한 상한을 실험 전에 정한 허용 기준과 비교하세요.
5. **원래 집계로 되돌리기**를 누르면 B안 완료 332명과 수신 철회 41명이 복원됩니다. **전자책 35–36쪽으로 돌아가기**를 누르면 출발한 읽기본의 같은 두 쪽이 열립니다.

**세 가지 판정 확인하기**를 누르면 완료율 승자, 최소 개선폭, 수신 철회 기준을 각각 표시합니다. 각 줄에서 상태와 신뢰구간의 하한 또는 상한을 기준값과 비교할 수 있습니다. 그 아래 최종 확대 판단에는 어떤 기준 때문에 보류하는지 적었습니다. 상세 집계는 **집계와 계산 근거 자세히 보기**에서 펼칩니다.

비교기 상단의 **347명 · 개선폭 미달**, **364명 · 철회 19명**, **364명 · 철회 20명** 버튼으로 해당 조건과 결과를 바로 열 수 있습니다. 첫 예시는 수신 철회 19명으로 설정해 개선폭 판단을 따로 보여줍니다. **집계 다시 조절**로 입력칸에 돌아옵니다.

결과 아래 **내 캠페인으로 비교하기**를 누르면 가상 집계가 비워진 새 설계 입력창이 열립니다. 상황과 A안 및 B안을 한 문장으로 적으면 Gemini가 두 여정과 함께 A/B 배정 인원, 목표 달성 인원을 가져올 기록을 안내합니다.

내 캠페인에서도 **목표 달성률 승자 / 최소 개선폭 / 수신 철회 기준**을 각각 표시합니다. 저장한 사전 기준과 실제 입력한 집계를 비교하며, 기준이 없으면 통과로 처리하지 않습니다. **이 결과로 PRD 받기**를 누르면 같은 상태와 수치, 출처를 담은 한 페이지 PDF와 전체 Markdown을 받을 수 있습니다. [정기점검 예시로 확인한 결과](tool/journey-comparator/QA-CAMPAIGN-CHECKS.md).

PDF **35쪽**에는 원래 집계와 도표, **36쪽**에는 인원을 바꾼 비교표가 있습니다. 완료 364명일 때 철회 19명은 확대 검토 가능, 20명은 최종 확대 보류이며 두 경우 모두 B안 승자와 개선폭 통과는 유지됩니다. 35쪽의 **Journey Lab에서 이 사례 확인하기** 버튼으로 같은 사례를 엽니다.

## 도구 소개

### A/B 고객 여정 비교기

**CSV 집계 가져오기:** 실험의 **A/B 결과 비교**에서 빈 양식 또는 정기점검 가상 예제를 내려받습니다. A/B 두 행에 집계와 출처를 채워 가져오면 대시보드와 한 페이지 PRD에 함께 반영됩니다. 오류는 적용 전에 이유를 안내하며 관측 완료는 별도 확인합니다. [사용 방법](tool/journey-comparator/README.md#csv-집계-가져오기), [검증 기록](tool/journey-comparator/QA-CSV-IMPORT.md), [빈 CSV 양식](https://ab-journey-preview.jhheo5163.workers.dev/aggregate-template.csv)

기존 CSV 실험은 **CSV 새 파일로 갱신**에서 현재값과 새 파일의 인원, 출처와 판정을 비교한 뒤 같은 실험에 반영합니다. 새로고침 후 대시보드와 PRD도 최신값을 사용합니다. [갱신 사용법](tool/journey-comparator/README.md#새-csv로-같은-실험-갱신하기), [갱신 검사](tool/journey-comparator/QA-CSV-UPDATE.md)

**CSV 갱신 이력**에서는 실험별 적용 시각, 파일명, 인원과 출처의 변경, 당시 판정을 확인합니다. 변경 전후 중 원하는 집계를 현재 값과 비교한 뒤 복원하면 대시보드와 PRD도 바뀝니다. 복원도 새 이력으로 남습니다. 현재 사전 기준은 유지하므로 과거 판정과 복원 후 판정이 다를 수 있습니다. 이력은 같은 브라우저에만 저장되며 기능 도입 전의 과거 변경은 복원할 수 없습니다. [복원 사용법](tool/journey-comparator/README.md#csv-이력-확인과-이전-집계-복원), [검증 결과](tool/journey-comparator/QA-CSV-HISTORY.md)

**대시보드 최신 구성:** 50개를 수정 가능한 내 실험으로 저장합니다. 내 실험 전체, 직접 추가한 실험, 가상 집계 실험 중 범위를 고르고 각 실험의 전환율, 승자, 확대 판단과 확인할 항목을 같은 집계에 반영합니다. 실제 고객 캠페인 50건의 성과는 아닙니다. [대시보드 열기](https://ab-journey-preview.jhheo5163.workers.dev/)에서 상단 **시연영상 보기**를 누르면 실제 Gemini 설계와 직접 작성, 한 페이지 PRD 활용을 확인할 수 있습니다. [최신 변경과 확인 범위](tool/journey-comparator/QA-OWNED-EXPERIMENTS.md)


캠페인 운영자가 상황과 A안, B안을 자연어로 적으면 Gemini가 두 여정을 설계합니다. **정기점검 예시로 시작**하면 가상 고객의 경로를 비교할 수 있습니다. **집계 입력으로 이동**에서 A/B별 배정 인원과 목표 달성 인원을 입력하면 승자 또는 보류 이유가 표시됩니다. 이전 설계와 집계는 왼쪽 **실험 기록**에서 다시 열 수 있습니다.

공개 화면에서 실제 Gemini가 정기점검 다음 날과 이틀 뒤 재안내 여정을 설계하는 것을 확인했습니다. 가상 집계에서는 A안 120/1,000명과 B안 175/1,000명에서 **B안 승자**, B안을 122명으로 바꾸면 **판단 보류**가 표시됐습니다. 새로고침 후 122명 집계와 보류 이유도 복원됐습니다. Gemini 키는 Cloudflare Worker의 서버 비밀값으로 관리합니다. [공개 미리보기](https://ab-journey-preview.jhheo5163.workers.dev/) · [사용법과 검증 상세](tool/journey-comparator/README.md)

### CRM A/B 테스트 작업실

**실험 결과를 가져와 차이와 한계를 확인하고, 자신의 판단 근거를 남기는 로컬 분석 앱**입니다. CRM 발송이나 고객 관리를 대신하는 플랫폼이 아니라, 외부에서 수행한 A/B 테스트 한 건의 검토에 집중합니다.

CSV나 표를 가지고 있지만 열 연결, 통계 결과 해석, 판단 기록과 공유 과정이 끊겨 있는 실무자를 대상으로 합니다.

가상 정기점검 사례에서 두 군의 입력값, 확대 기준, 보류 이유 네 가지를 바로 볼 수 있습니다. [공유 보고서 예시 보기](tool/app/examples/ROUTINE_SERVICE_ROLLOUT_REPORT.md)

#### 최신 실행본

실험 전에 **내 기준과 결과 입력**에서 기준을 저장하고, 관측이 끝나면 **이 기준으로 결과 입력**을 선택합니다. **판단 보고서 보기**에서 공유 범위를 확인하고 HTML을 저장할 수 있습니다. [최신 실행 ZIP](https://github.com/jhheo51-arch/AB-Test/releases/download/tool-ai-20261202-v3.1/AB_Test_Workspace.zip)에서는 가상 정기점검 사례로 이 흐름을 확인할 수 있습니다. 상단 **AI 상담** 탭에서 예시를 고르거나 자연어로 직접 질문할 수 있습니다. Gemini를 사용하려면 [로컬 키 설정](tool/app/README.md)을 따르세요.

#### 첫 MVP에서 검증한 내용

| 항목 | 이번 범위 |
| --- | --- |
| 목표 | 실험 대상, 분석 고객군, 실제 적용 범위와 확대 판단의 근거를 한 보고서에서 확인할 수 있도록 정리합니다. |
| 첫 MVP | 기존 확대 판단 보고서에 **실험 대상 / 분석 고객군 / 적용 범위**를 각각 표시합니다. 가상 정기점검 원래 사례는 A/B 전체 집계를 비교하며, 고객군별 효과는 **미확인**, 최종 판단은 **확대 보류**입니다. 최신 실행본에서도 확인할 수 있습니다. [실행 방법](tool/app/README.md#실행) |
| 확인 방법 | 도구 첫 화면에서 **원래 사례**를 열고 **판정과 보고서 저장**을 선택합니다. 미리보기와 내려받은 HTML에서 세 항목과 판정을 대조합니다. |
| 검증 완료 | v5 계획서에 적은 경계값 점검을 배포 실행본에서 완료했습니다. 최소 개선폭을 +0.28%p에서 +0.29%p로 바꾸자 방문 기준만 충족에서 미충족으로 바뀌었습니다. 다른 보류 이유와 최종 **확대 보류**는 유지됐습니다. |

##### 최소 개선폭 경계값 검증

배포된 실행본에서 가상 정기점검 **원래 사례**를 열고 최소 방문 개선폭만 바꿨습니다. 방문 완료율 개선폭의 보정 신뢰구간 하한은 두 경우 모두 **+0.286%p**였습니다.

| 최소 개선폭 입력 | 방문 기준 | 다른 보류 이유 | 최종 판정 |
| --- | --- | --- | --- |
| +0.28%p | **충족** | 수신 철회율 차이의 상한 +0.265%p가 허용 기준 +0.200%p를 초과, 센터 수용량과 비용 각각 미확인 | **확대 보류** |
| +0.29%p | **미충족** | 수신 철회율 차이의 상한 +0.265%p가 허용 기준 +0.200%p를 초과, 센터 수용량과 비용 각각 미확인 | **확대 보류** |

방문 기준의 충족 여부만 달라졌습니다. 다른 보류 이유와 최종 판정은 두 경우 모두 같았고, 공유 보고서에도 동일하게 표시됐습니다.

#### 가상 정기점검 프로젝트 JSON

방문 완료율 개선폭의 신뢰구간 하한은 **+0.500%p 이상**, 수신 철회율 증가의 신뢰구간 상한은 **+0.200%p 이하**여야 합니다. 실행 ZIP을 풀고 도구 첫 화면의 **가상 정기점검 사례 바로 열기**에서 세 사례를 열 수 있습니다. JSON은 ZIP의 `examples/projects/` 폴더와 아래 링크에서 받을 수 있습니다.

| 사례 JSON 다운로드 | 방문 하한 / 철회 상한 | 센터 수용량 / 비용 | 자동 판정과 이유 |
| --- | --- | --- | --- |
| [원래 사례](https://github.com/jhheo51-arch/AB-Test/releases/download/tool-rollout-report-20261123/routine-service-original-hold.json) | +0.286%p / +0.265%p, 둘 다 미충족 | 미확인 / 미확인 | **확대 보류.** 방문 하한은 최소값 미만이고 철회 상한은 허용값을 초과했습니다. |
| [수치 충족, 운영 미확인](https://github.com/jhheo51-arch/AB-Test/releases/download/tool-rollout-report-20261123/routine-service-metrics-met-hold.json) | +0.808%p / +0.135%p, 둘 다 충족 | 미확인 / 미확인 | **확대 보류.** 수치 기준을 충족했지만 수용량과 비용 확인이 필요합니다. |
| [수치와 운영 조건 충족](https://github.com/jhheo51-arch/AB-Test/releases/download/tool-rollout-report-20261123/routine-service-edited-review.json) | +0.808%p / +0.135%p, 둘 다 충족 | 충족 확인 / 충족 확인 | **확대 검토 가능.** 수치 기준과 운영 조건이 모두 충족된 가상 입력입니다. |

**현재 할 수 있는 작업**

1. **자료 확인:** CSV·표 입력, 열 역할과 원본 A/B 값 연결, 입력 오류 확인.
2. **결과 분석:** 성공 여부·비율형 두 군 결과와 지원 조건을 충족한 집단별 비교.
3. **해석과 판단:** 관측 차이와 통계적 판정을 구분해 읽고, 검토 방향·근거·확인 조건·재검토 시점 작성.
4. **저장과 공유:** 방문 완료율과 수신 철회 기준으로 확대 여부를 판단하고, 수용량과 비용 확인 상태, 입력값과 보류 이유를 프로젝트와 HTML/PDF 보고서에 기록합니다.
5. **선택적 설명:** 별도 설정과 동의 후 LLM에 최소 판정 상태를 전달해 설명 요청. 계산 자체는 LLM이 수행하지 않습니다.

기본 계산은 브라우저 안에서 처리합니다. 시연 영상은 앱 안에서 열고 닫을 수 있어 입력하던 작업을 이어갈 수 있습니다. 자동 적용 승인을 내리거나 고객 목록을 만들어 발송하지 않습니다.

**아직 지원하지 않는 것:** 자유로운 상황 설명에서 후보·실험 계획을 생성하는 전체 설계 대화, 시간·금액·순차·군집 분석, CRM 고객 관리·발송 운영. 책에서 설명하는 모든 방법이 앱에 구현된 것은 아닙니다.

[도구 안내](tool/README.md) · [새 실행 ZIP](https://github.com/jhheo51-arch/AB-Test/releases/download/tool-ai-20261202-v3.1/AB_Test_Workspace.zip) · [시연 영상](tool/app/help/walkthrough.mp4) · [지원 범위와 실행 방법](tool/app/README.md)

**책과 도구의 관계:** 책은 실험과 판단의 기준을 설명하고, 도구는 그중 현재 지원하는 입력·계산·기록 절차를 실행하도록 돕습니다. 계산 결과가 실제 적용 승인이나 현장 효과의 증명을 대신하지는 않습니다.

## 처음 방문하셨나요?

- **책 읽기**는 [두 쪽 펼침 보기](https://ab-ebook-editorial-preview.jhheo5163.workers.dev/reader)에서 시작합니다. [PDF 다운로드 (96쪽)](https://github.com/jhheo51-arch/AB-Test/raw/refs/heads/main/e-book/ebook.pdf)로 저장할 수 있습니다. 오프라인 HTML은 [읽기본 파일](e-book/ebook.html)과 e-book/assets 폴더를 같은 위치에 둡니다.
- **웹에서 고객 여정 비교하기:** [공개 미리보기](https://ab-journey-preview.jhheo5163.workers.dev/)를 열고 **새 실험 설계**에서 **정기점검 예시로 시작**을 누르세요.
- **도구 사용하기:** [새 실행 ZIP](https://github.com/jhheo51-arch/AB-Test/releases/download/tool-ai-20261202-v3.1/AB_Test_Workspace.zip)을 내려받아 압축을 풀고 `launch.cmd`를 실행하세요. Windows와 Python 3가 필요합니다. 실행 창에 표시된 로컬 주소를 Chrome/Edge에서 엽니다. [실행 안내](tool/app/README.md)
- **사용법 보기:** [시연 영상 MP4](tool/app/help/walkthrough.mp4)를 내려받거나, 실행한 앱의 **시연 영상 보기**를 누르세요. GitHub에서 바로 재생되지 않으면 파일 페이지의 다운로드 버튼을 이용하세요.

기본 CSV 확인·통계 계산은 LLM 없이 사용할 수 있습니다. 선택 기능인 LLM 설명에는 별도의 Hermes 설치·프로필·모델 인증 설정이 필요하며, 연결 설정과 이용 비용은 사용자 환경에 따릅니다. 로컬 작업실의 설계 안내는 규칙 기반이며, 웹 비교기의 Gemini 설계는 위 공개 미리보기에서 사용할 수 있습니다.

## 보관 원칙

- 전자책은 GitHub 현재 트리에 버전 표시 없는 최신본 한 세트만 둡니다.
- 이전 판과 제작 입력, 원자료 및 감사 기록은 로컬에 보존하고 Git 추적에서 제외합니다. 기존 Git 커밋 이력은 지우거나 재작성하지 않습니다.
- 본문은 재개발하지 않고 실제 오류와 읽기 장애만 최소 수정합니다. 출판과 판매는 진행하지 않습니다.
- 전자책 사례는 교육용 합성 자료입니다. AI 검수 및 자동 검사와 실제 독자시험 또는 현장 효용은 다릅니다.
- 도구는 실험 한 건의 설계와 분석을 다룹니다. 고객 DB 관리나 실제 발송 및 범용 CRM 플랫폼으로 확장하지 않습니다.

## 이용 조건

저장소 공개는 프로젝트 전체에 오픈소스 라이선스를 부여한다는 뜻이 아닙니다. 재사용·수정·재배포 전 자료별 이용 조건을 확인하세요. 포함된 글꼴·라이브러리에는 각각의 라이선스 고지가 적용됩니다. 프로젝트 전체의 별도 라이선스는 아직 지정하지 않았습니다.

## 확인 명령

```bash
python scripts/check_latest_ebook.py
python scripts/refresh_project_status.py
```

첫 명령은 최신본 해시와 상대 링크를 검사하고 두 번째는 그 결과로 [현재 상태](PROJECT_STATUS.json)를 갱신합니다. 이전 제작 스크립트는 로컬 보관 입력이 필요하므로 새 clone에서 바로 재생성할 수 있다고 가정하지 않습니다. [실행 범위](scripts/README.md), [프로젝트 요약](PROJECT_SUMMARY.md)

### 50개 가상 캠페인으로 체험하기

2026-12-08 실제 Gemini로 빈 화면에서 정기점검 여정을 설계하고 집계 판정과 복원을 다시 확인했습니다. 당시에는 직접 작성과 한 페이지 PRD 과정을 유지한 2분 55초 영상을 검증했습니다. 현재 공개본은 [발표용 1분 영상](presentation/final-implementation/README.md)입니다. [실제 응답과 검증 결과](tool/journey-comparator/QA-GEMINI-LIVE.md)를 확인하세요.

[AB Journey Lab](https://ab-journey-preview.jhheo5163.workers.dev/)의 **실험 기록**에서 업무에 맞는 여정을 고르세요. 50개 모두 내 실험에 저장되며 집계와 판단을 수정하고 복원합니다. [50개 사례별 검사 결과](tool/journey-comparator/QA-CASES-50.md)에 검증 범위와 사용 제한을 기록했습니다. 30개 기능 검사 이력과 50개 가상 캠페인은 구분합니다.

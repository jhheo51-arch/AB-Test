# 실험과 CSV 이력 백업 검증

검사일: 2026-12-08. [공개 웹 실험 기록](https://ab-journey-preview.jhheo5163.workers.dev/?view=history&scope=mine).

## 문제 정의

CRM 담당자가 브라우저를 바꿔도 저장한 설계와 집계, 자료 출처와 이전 CSV 변경을 잃지 않아야 합니다. 가져오기가 기존 실험을 덮어쓰거나 이력을 중복 생성하면 안 됩니다.

## 문제 해결

실험 기록에서 전체 또는 개별 실험을 JSON으로 받습니다. 파일 형식과 이력 참조, SHA-256을 검사한 뒤 가져올 항목과 계산된 판정을 미리 보여줍니다. 동일 내용은 건너뛰고 ID가 같은 다른 내용은 별도 사본으로 추가합니다. 가져오기 전후의 과거 이력은 그대로 보관하며 현재 결과는 앱의 계산 규칙으로 다시 구합니다.

## 결과 검토

### 코드 검사

`node scripts/check_journey_backup.mjs`의 25개 검사를 통과했습니다. 전체 필드 왕복, 미완료 입력 보존, 손상과 형식 오류, 알 수 없는 항목과 위험 속성, 버전, 크기 및 개수 제한, 동일 기록 생략, 충돌 사본과 재가져오기, 이력 참조를 검사합니다. [검사 코드](../../scripts/check_journey_backup.mjs).

기존 CSV 파서의 33개 검사와 JavaScript 구문 검사, 배포 사전 검사도 통과했습니다.

### 모바일 화면과 실제 파일

Ego 브라우저에서 실제 버튼으로 파일을 내려받아 저장 공간이 분리된 `127.0.0.1`과 `localhost` 사이에 가져왔습니다. 원본 저장 공간은 지우지 않았습니다. 이는 저장 공간 독립성 검사이며 서로 다른 브라우저 제품 사이의 검사와는 구분합니다.

| 확인 | 관찰한 결과 |
|---|---|
| 전체 백업 | 내 실험 3개를 실제 JSON 파일로 다운로드 |
| 적용 전 | 추가 3개와 집계, 출처, 판정, 이력 개수 표시. 적용 전 저장값 불변 |
| 가져오기와 새로고침 | 설계, 집계, 출처, 사전 기준, 2개 및 8개의 CSV 이력과 빈 집계 기록이 원본과 구조적으로 일치 |
| 이전 집계 | 가져온 이력에서 B안 174명을 122명으로 복원. B안 승자에서 판단 보류로 변경 |
| 대시보드 | 복원 후 12.20%와 판단 보류 반영 |
| 실제 PRD | 내려받은 PDF 1쪽과 Markdown에 122명, 재집계 출처, 기간, 담당자 및 판정 일치. PDF 전 페이지 렌더링에서 잘림 없음 |
| 동일 파일 | 같은 내용은 건너뛰고 추가 버튼 비활성화 |
| 충돌 | 수정된 같은 ID의 실험은 사본으로 추가. 기존 122명 집계와 이력 보존 |
| 사본 중복 | 사본까지 존재하는 파일을 재선택해도 추가 중복 없음 |
| 개별 백업 | 선택한 실험 하나와 8개 이력만 실제 파일에 포함 |
| 손상 파일 | 내용이 바뀐 파일 거부, 기존 기록 보존 |
| 저장 실패 | 저장 실패 주입 시 집계와 이력 보존. 같은 파일을 재선택해 재시도 성공 |
| 화면 폭 | 390×844와 320×844에서 가져오기 창 가로 넘침 없음 |

자료는 교육용 가상 집계입니다. 실제 캠페인 성과나 사람 대상 사용성 검사가 아닙니다. 초기 검사에서는 전용 브라우저 제어 도구의 경로 오류로 제품 간 복원을 확인하지 못했습니다. 이후 아래의 설치된 Chrome과 Edge 실행 검사로 이 항목을 완료했습니다. 실제 휴대폰은 미검증이며 모바일 화면 크기로 확인했습니다.

### 공개 웹 확인

공개 웹에서도 다른 저장 공간에서 받은 실험 하나와 8개 CSV 이력을 가져온 뒤 원본과 전체 필드가 일치함을 확인했습니다. 기존 공개 브라우저 기록은 모두 보존됐습니다. 공개 웹에서 개별 백업과 전체 백업을 실제로 내려받았습니다. 개별 백업의 기록은 가져온 원본과 일치합니다.

가져온 정기점검 가상 실험은 양쪽 배정 1,000명, A안 달성 120명과 B안 174명, 양쪽 철회 0명입니다. 각 안 표본 목표 1,000명, 최소 개선폭 0.5%p, 철회율 증가 허용 상한 2%p는 검증용 예시 기준입니다. 가져온 과거 이력에서 B안 122명으로 되돌리면 판단 보류, 대시보드 12.20%로 바뀌고 출처와 기간, 담당자도 당시 값으로 복원됩니다. PDF는 1쪽이며 Markdown과 함께 같은 집계와 판정을 확인했습니다. 공개 모바일 390px와 320px 미리보기의 가로 넘침 없음, 키보드 취소 후 저장값 유지도 확인했습니다.

[실제 받은 가상 실험 백업](qa/backup-public/public-backup.json), [가져오기 390px](qa/backup-public/public-preview-390.png), [가져오기 320px](qa/backup-public/public-preview-320.png), [가져온 뒤 과거 이력 복원](qa/backup-public/public-history.png), [대시보드](qa/backup-public/public-dashboard.png), [실제 PRD PDF](qa/backup-public/public-plan.pdf), [Markdown](qa/backup-public/public-plan.md), [PDF 전체 렌더링](qa/backup-public/public-plan.png).

검증 중 발견한 저장 실패 후 같은 파일 재선택 문제를 수정하고 재시도 성공을 확인했습니다. 공개 배포의 HTML, JavaScript와 CSS가 로컬 소스와 일치합니다. 최종 배포 ID는 `e73b94b3-bd2e-4e36-837e-1532fe4d8354`입니다. 전체 브라우저 백업과 검사 재개용 상태 파일은 공개하지 않습니다.

## Chrome과 Edge 양방향 실제 검증

2026-12-08 공개 웹에서 12개 검사 항목을 통과했습니다. 전용 제어 도구 오류가 계속되어 설치된 두 브라우저의 실행 파일을 Playwright에서 직접 실행했습니다. Ego나 사용자 에이전트 문자열만 바꾼 검사가 아닙니다. 두 제품에 각각 빈 검사용 저장 공간을 만들었으며 개인 브라우저 프로필은 열지 않았습니다. 검사는 창을 띄우지 않는 자동 실행 모드(headless)입니다.

| 제품 | 실제 실행 파일 | 실행 중 확인한 버전 |
|---|---|---|
| Google Chrome | `C:/Program Files/Google/Chrome/Application/chrome.exe` | 158.0.8127.108 |
| Microsoft Edge | `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` | 158.0.4370.61 |

입력, CSV 가져오기, 백업 다운로드, 파일 가져오기와 이전 집계 복원은 화면의 버튼과 파일 입력란을 사용했습니다. 저장 공간에 실험을 직접 주입하지 않았으며 저장값 읽기는 전후 일치 검증에만 사용했습니다.

| 순서 | 확인 결과 |
|---|---|
| Chrome에서 준비 | 정기점검 예시를 열고 사전 기준 저장. B안 달성 175명의 CSV를 적용한 뒤 122명 새 CSV로 갱신해 이력 2개 생성 |
| Chrome에서 백업 | 실제 JSON 다운로드. 설계, 집계, 출처, 기준, 관측 확인과 CSV 이력 전체가 저장값과 일치 |
| Edge로 가져오기 | 적용 전 기존 저장값 불변. 가져온 뒤 새로고침해 원래 ID와 모든 필드가 일치 |
| Edge의 판정과 이력 | B안 122명, 판단 보류 및 최종 확대 보류. 파일명, 시각, 변경 전후 인원, 출처와 당시 판정 보존 |
| Edge에서 이전 집계 복원 | 175명으로 복원 후 새로고침. 원출처 복원, B안 승자 및 확대 검토 가능. 기존 이력 2개 유지하고 복원 이력 1개 추가 |
| Edge의 대시보드와 PRD | 17.50%, B안 승자, 확대 검토 가능 일치. 실제 내려받은 PDF 1쪽과 Markdown에 집계, 출처와 판정 일치 |
| Edge에서 재백업 후 Chrome으로 이동 | 기존 Chrome의 122명 실험을 덮어쓰지 않고 175명 사본 추가. 새로고침 뒤 사본에 이력 3개와 모든 내용 유지 |
| Chrome에서 다시 과거 집계 복원 | 가져온 사본을 122명으로 복원. 기존 이력 3개 유지하고 네 번째 복원 이력 추가 |
| Chrome의 대시보드와 PRD | 12.20%, 판단 보류 및 최종 확대 보류 일치. PDF 1쪽과 Markdown에 재집계 출처와 기간, 담당자 및 판정 일치 |
| 모바일과 오류 | 두 제품 각각 390×844와 320×844 가져오기 창에서 가로 넘침 없음. 취소 시 저장값 유지. JavaScript 오류 0건, 외부 POST 요청 0건 |

두 PRD의 전체 페이지를 이미지로 열어 표, 한글, 수치와 쪽 아래 내용이 잘리지 않는지 확인했습니다. 기준과 가상 집계의 분모는 앞의 정기점검 검증과 같습니다. 실제 고객 성과나 원자료의 진위를 검증한 결과는 아닙니다.

[12개 실행 결과와 버전](qa/backup-cross-browser/result.json), [검사 코드](../../scripts/check_journey_backup_browsers.py), [Chrome에서 받은 백업](qa/backup-cross-browser/chrome-backup.json), [Edge 복원 후 받은 백업](qa/backup-cross-browser/edge-restored-backup.json).

| 증빙 | Edge | Chrome |
|---|---|---|
| 대시보드 | [175명 복원 후](qa/backup-cross-browser/edge-dashboard-restored.png) | [122명 재복원 후](qa/backup-cross-browser/chrome-dashboard-restored.png) |
| PRD PDF | [1쪽 PDF](qa/backup-cross-browser/edge-restored-prd.pdf) | [1쪽 PDF](qa/backup-cross-browser/chrome-restored-prd.pdf) |
| PRD 원문 | [Markdown](qa/backup-cross-browser/edge-restored-prd.md) | [Markdown](qa/backup-cross-browser/chrome-restored-prd.md) |
| PDF 전체 렌더링 | [이미지](qa/backup-cross-browser/edge-restored-prd.png) | [이미지](qa/backup-cross-browser/chrome-restored-prd.png) |
| 모바일 390px | [가져오기](qa/backup-cross-browser/edge-preview-390.png) | [가져오기](qa/backup-cross-browser/chrome-preview-390.png) |
| 모바일 320px | [가져오기](qa/backup-cross-browser/edge-preview-320.png) | [가져오기](qa/backup-cross-browser/chrome-preview-320.png) |

재현하려면 Windows에 Chrome과 Edge, Python의 Playwright와 PyMuPDF가 있어야 합니다. 저장소 루트에서 아래 명령을 실행합니다. 기존 개인 기록을 사용하지 않고 각 브라우저의 독립된 검사용 환경에서 가상 실험을 만듭니다.

```powershell
python scripts/check_journey_backup_browsers.py --url https://ab-journey-preview.jhheo5163.workers.dev --output qa/backup-cross-browser
```

### 사용 제한

파일은 암호화되지 않습니다. 입력한 설계, 자료 위치와 담당자 등 저장된 내용을 포함하므로 안전하게 보관해야 합니다. 기본 50개도 내 실험에 저장되어 백업에 포함됩니다. API 키와 원본 CSV 파일은 제외합니다. 최대 5MB, 가져온 뒤 내 실험 100개까지이며 파일을 통한 수동 이동입니다. 원자료의 진위, 원본 시스템과의 일치, 실제 관측 완료를 검증하는 기능이 아닙니다. SHA-256은 변경 탐지에 사용하며 발급자 인증이나 전자서명이 아닙니다.

### 앞으로 추진

Chrome과 Edge 사이의 양방향 이동과 복원 검사는 완료했습니다. 실제 휴대폰, Safari와 Firefox, 확장 프로그램 및 기업 정책이 적용된 개인 프로필은 이번 범위에 포함하지 않았습니다. 해당 환경을 지원해야 할 때 같은 파일 왕복 검사를 실행하고 집계, 출처, 이력 및 PRD 일치를 완료 기준으로 삼습니다. 팀 자동 동기화가 필요해지면 권한과 서버 이력, 동시 변경을 설계한 뒤 별도로 검증합니다.

## 실제 휴대폰 확인 상태와 50개 통합

2026-12-08 연결된 실제 휴대폰이 없고, 사용자도 현재 연결할 기기가 없다고 답했습니다. 실제 휴대폰의 파일 선택, 다운로드, 새로고침 후 저장과 과거 CSV 복원은 미검증입니다. 모바일 화면 크기로 실행한 PC 브라우저 검사를 실제 기기 검사로 간주하지 않습니다.

50개를 수정 가능한 내 실험에 통합한 이후에는 기본 50개를 보존하면서 Chrome과 Edge 양방향 검사를 다시 실행했습니다. 최신 결과와 증빙은 [내 실험 통합 확인](QA-OWNED-EXPERIMENTS.md)을 따릅니다. 위의 기존 실행 결과는 변경 전 기록입니다.

실제 기기가 준비되면 PC 백업 가져오기, 새로고침, CSV 이력 선택과 이전 집계 복원, 대시보드 및 PRD 일치 순서로 확인합니다. 전후 집계, 출처와 모든 이력이 일치하고 휴대폰에서 PRD 파일이 열릴 때 완료로 기록합니다.

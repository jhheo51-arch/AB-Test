# QR 실험 Worker 배포 설정

기존 `ab-journey-preview` Worker와 이 디렉터리의 `wrangler.toml`을 사용한다. 새 Worker를 만들지 않는다.

- Git 저장소: `jhheo51-arch/AB-Test`
- 프로덕션 브랜치: `main`
- 루트 디렉터리: `tool/journey-comparator`
- 빌드 명령: `python3 -m venv .qr-build-venv && .qr-build-venv/bin/pip install -r requirements-qr-build.txt && PYTHON=.qr-build-venv/bin/python node stage-preview.mjs`
- 배포 명령: `npx wrangler deploy`
- 런타임 비밀값: `QR_ADMIN_TOKEN` (기존 `GEMINI_API_KEY`와 별개, Git에 넣지 않음)

2026-12-15: 기존 Worker의 Git 연결은 `AB-Test`/`main`으로 확인했고 프로덕션 및 프리뷰 빌드의 루트·명령을 위 값으로 저장했다. 프리뷰 URL도 활성화했다. 이 설정만으로 새 버전이 배포되거나 런타임 비밀값이 생성된 것은 아니다.

첫 프리뷰 빌드는 설정 저장 전에 잡힌 기본값(`npm run build`, 루트 `/`)으로 실패했다. 오류는 저장소 루트에 `package.json`이 없다는 것이며 QR 코드 실행 오류가 아니다. 이후 저장된 프리뷰 설정을 다시 조회해 위 명령과 루트가 유지되는 것을 확인했다.

기존 PR 프리뷰는 생성 당시의 기본 빌드 설정을 별도로 보존했다. 해당 프리뷰의 빌드 명령·루트를 직접 위 값으로 바꾼 뒤 빌드가 성공했고, 배포 단계에서 `previews` 및 프리뷰 전용 Durable Object 바인딩이 없어 멈췄다. `wrangler.toml`에 같은 바인딩 이름을 프리뷰에 선언해 저장소를 운영과 분리한다.

배포 후 `/`, `/metric-lab.html`, `/qr-admin.html`, `/book/35`, `/excel-export.js`를 확인한다. QR 실험은 생성→단일 링크 진입→A/B 배정→노출→응답 1회→관리자 집계를 실제 서버에서 검증한다. 시간별 집계는 UTC 기준이다. QR 진입 요청을 실제 스캔 수나 CTR로 해석하지 않는다.

Cloudflare 정적 자산의 기본 HTML 처리에서 `*.html`은 확장자 없는 URL로 307 이동한다. Worker가 `/metric-lab`과 `/qr-admin`을 허용하고 QR 참여 HTML을 내부에서 `/qr-participant`로 요청하는 이유다. 기존 전자책의 `/book/35` 경로도 유지한다.

## 2026-12-16 운영 검증

- PR #7을 `main`에 병합한 뒤 기존 Worker의 `/`, `/metric-lab.html`, `/qr-admin.html`, `/book/35`, `/excel-export.js`와 QR 정적 자산이 HTTP 200임을 확인했다.
- `QR_ADMIN_TOKEN`이 Cloudflare secret 목록에 있음을 이름만 재조회했다. 값은 Git과 이 문서에 기록하지 않았다.
- 운영 서버에서 실험 생성→진입→B 배정→노출 1건→첫 응답 1건→중복 응답 409→관리자 결과 1건을 확인했다.
- QR SVG를 번들된 생성기로 만들고 별도 디코더로 읽어 진입 URL과 일치함을 확인했다. 실제 휴대폰 카메라 스캔은 수행하지 않았다.
- Node 자동 테스트 20개가 통과했고 운영 지표·QR JavaScript 및 CSS의 해시가 검사한 소스와 일치했다. 운영 대시보드와 지표 화면은 Chrome에서 렌더링됐다.
- 이미지 없는 실험의 Chrome 화면에서 깨진 이미지 아이콘을 재현한 뒤 PR #8의 CSS 수정이 운영 사이트에 배포된 것을 확인했다. 동일 링크를 Chrome으로 다시 열어 아이콘이 사라졌음을 확인했다.
- 이미지가 있는 실험은 로컬 API 통합 검사에서 배정된 안의 PNG 바이트·MIME·미인증 요청 거절을 확인했다. 운영 서버에서는 A/B에 서로 다른 PNG를 업로드해 B안을 배정받았고, 전달된 이미지 바이트·MIME가 B안 원본과 일치했다. 노출 1건·응답 1건을 관리자 결과에서 재확인하고 Chrome 참여 화면에서 파란 이미지와 응답 버튼을 확인했다.

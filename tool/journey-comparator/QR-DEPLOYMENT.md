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

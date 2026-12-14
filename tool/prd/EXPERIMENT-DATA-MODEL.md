# A/B Journey Lab 실험 데이터 모델

상태: **2단계 설계 명세 초안**. 데이터 구조와 계약을 제안한다. 스키마, QR 수집기, 배정기, 통계 분석 또는 서버가 구현되었다는 뜻은 아니다.

## 목적

1단계 [제품 헌장](JOURNEY-LAB-CHARTER.md)의 실험 유형을 공통 데이터 모델로 표현한다. 기존 Lab은 브라우저에 실험 기록을 저장하고 A/B 집계 CSV를 가져오는 구조다. 이번 명세는 기존 분석 기록을 보존하면서 프로젝트별 실험과 QR 이벤트 수집을 확장할 때 사용할 정규 모델을 제안한다.

프로젝트는 관련 실험을 모으는 작업 단위다. QR은 프로젝트 자체가 아니라 **실험 진입점**에 연결한다. 기본 무작위 QR 실험의 QR은 실험에 진입시킨 뒤 배정기를 통해 한 변형으로 안내한다. 따라서 QR 코드가 특정 변형을 뜻한다고 가정하지 않는다. 포스터나 매장 위치가 다르면 같은 실험에 진입하는 별도 QR 진입점을 둘 수 있다.

## 관계 개요

```mermaid
erDiagram
    PROJECT ||--o{ EXPERIMENT : groups
    EXPERIMENT ||--|{ VARIANT : defines
    EXPERIMENT ||--o{ ENTRY_POINT : receives_visitors
    EXPERIMENT ||--o{ PARTICIPANT_REF : scopes
    PARTICIPANT_REF ||--o{ PRESENTATION : participates
    PRESENTATION ||--o{ EXPOSURE : groups
    PARTICIPANT_REF ||--o{ ASSIGNMENT : receives
    VARIANT ||--o{ ASSIGNMENT : assigned_to
    ASSIGNMENT ||--o{ EXPOSURE : produces
    VARIANT ||--o{ EXPOSURE : shown_as
    PRESENTATION ||--o{ EVENT : records
    EXPOSURE ||--o{ EVENT : followed_by
    ENTRY_POINT ||--o{ EVENT : attributes
    EXPERIMENT ||--o{ METRIC_DEFINITION : measures
    EXPERIMENT ||--o{ DATA_SOURCE : imports
    EXPERIMENT ||--o{ ANALYSIS_SNAPSHOT : summarizes
    ANALYSIS_SNAPSHOT ||--o| TRI_V_DECISION : informs
```

관계는 제품 개념 수준이다. 저장소의 현재 localStorage/JSON 구조를 그대로 바꾸거나 새 백엔드를 선택하는 구현 명세는 아니다.

## 핵심 객체

| 객체 | 책임 | 필수 연결과 경계 |
|---|---|---|
| **Project** | 제품·캠페인·조사 주제 아래 실험을 모음 | 안정된 `project_id`, 이름, 생성·수정 시각, 보관 상태. 참여자 응답을 프로젝트 차원의 개인 프로필로 만들지 않음 |
| **Experiment** | 가설, 유형, 대상, 실행·관측 계획의 기준점 | `project_id`, `experiment_id`, 유형, 상태, 설계 버전, 기준 시간대. 실험 유형은 무작위 노출·선호도 비교·CRM 여정·단순 자극 중 하나 |
| **Variant** | 실험에서 제시하거나 비교하는 A/B/n 안 | `experiment_id`, 안정된 키(A/B/…), 라벨, 대조안 여부, 불변 콘텐츠 버전 참조. 이미지·문구·화면은 자산 참조/버전으로 연결 |
| **EntryPoint** | QR 또는 링크로 실험에 들어오는 경로 | `experiment_id`, 진입점 ID, QR/링크 종류, 불투명한 경로 키, 배치·매체 정보(선택), 활성·종료 상태. URL 비밀 토큰과 개인정보를 보고서에 넣지 않음 |
| **ParticipantRef** | 실험 내 반복 방문/이벤트 연결을 위한 가명 참조 | 실험 범위의 무작위 식별자와 식별자 생성 방식. 실제 이름·전화·메일·고객 ID는 기본 모델에 포함하지 않으며 실험 간 추적 키로 재사용하지 않음 |
| **PresentationSession** | 참여자가 실험 페이지에 들어와 본 변형들을 한 번의 방문으로 묶음 | `presentation_id`, 참여자 참조, 진입점, 화면 모드, 실제 표시 순서, 시작 시각. 무작위 노출은 보통 한 변형, 선호도 비교는 여러 변형을 연결 |
| **Assignment** | 무작위 노출 실험의 변형 배정 기록 | 참여자 참조, 변형, 배정 방식·버전, 배정 시각, 선택적 사전 층화 키. 배정 뒤 재방문해도 정책에 따라 같은 변형을 재사용 |
| **Exposure** | 어떤 변형이 실제 화면에 렌더링됐는지 기록 | 참여자 참조, 변형, 노출 시각, 콘텐츠 버전, 진입점, 배정 참조(무작위 실험일 때). 배정됐지만 화면에 노출되지 않은 경우와 분리 |
| **Event** | 응답·선택·클릭·전환 등의 관측 이벤트 | 실험, 이벤트 ID, 이벤트 종류, 발생·수신 시각, 참여자/노출/진입점 연결(가능한 범위), 타입이 정해진 값. 중복 전송 방지를 위한 이벤트 ID |
| **MetricDefinition** | 어떤 이벤트를 어떤 분석 지표로 볼지 설명 | 이름, 지표 유형, 역할(주/보조/보호/진단), 분자·분모 이벤트 또는 집계 정의 참조, 분석 단위와 귀속 창. 계산 규칙은 3단계에서 확정 |
| **DataSource** | CSV·표·이벤트 자료의 출처와 계보 기록 | 입력 종류, 파일명 또는 설명, 가져온 시각, 기간, 사용자 제공 출처, 처리 버전, 무결성 요약. 고객별 원자료를 자동 보관하지 않음 |
| **AnalysisSnapshot** | 특정 데이터와 분석 버전에서 나온 재현 가능한 결과 묶음 | 실험 설계 버전, 지표 정의 버전, 자료 계보, 계산 버전, 생성 시각, 상태. 통계 계산 세부사항은 3단계 계약에 따름 |
| **TRI-V Decision** | 결과를 본 뒤 사람이 기록한 판단 | 분석 스냅샷 참조, V1 근거·제한, V2 적용 대상, V3 선택·다음 행동, 작성·수정 시각. 계산 결과나 실행 승인을 대체하지 않음 |

### ID 및 버전 규칙

- 프로젝트·실험·변형·진입점·참여자 참조·배정·노출·이벤트·자료 원천·분석 스냅샷은 서로 구분되는 무작위 ID를 사용한다. 사용자 입력 이름을 식별자로 사용하지 않는다.
- 콘텐츠·실험 계획·지표 정의·배정 정책·분석 방법은 변경 가능한 현재값만 덮어쓰지 않고, 결과에 영향을 주는 변경을 버전으로 추적한다.
- 시각은 UTC로 저장하고, 실험의 표시·시간대 분석 기준은 별도 IANA 시간대(예: `Asia/Seoul`)로 기록한다. 원본 이벤트 시각과 서버 수신 시각은 구분한다.
- 공통 envelope에는 `schema_version`, `record_id`, `created_at`, `updated_at` 및 출처 유형을 둔다. 알 수 없는 필드·버전은 조용히 버리지 말고 가져오기 단계에서 거절 또는 격리한다.

## 필드 최소 계약

아래 필드와 열거값은 저장 형식 설계를 검토하기 위한 최소 계약이다. 구현용 JSON Schema는 아니다. 필수는 객체가 생성되면 반드시 있어야 하는 값이며, 조건부 필드는 해당 상황에만 요구한다.

| 객체 | 필수 필드와 타입 | 조건·선택 필드 |
|---|---|---|
| Project | `project_id: string`, `name: string`, `timezone: IANA timezone`, `created_at: RFC3339 UTC`, `status: active\|archived` | `description: string`, `updated_at` |
| Experiment | `experiment_id: string`, `project_id: string`, `type: randomized_exposure\|preference\|crm_journey\|stimulus_comparison`, `status: draft\|ready\|running\|stopped\|closed\|archived`, `timezone`, `design_version: integer`, `created_at` | `hypothesis`, `population`, `unit: participant\|session\|customer\|other`, `planned_start_at`, `planned_end_at`, `assignment_policy_ref`, `metric_ids: string[]` |
| Variant | `variant_id: string`, `experiment_id: string`, `key: string`, `content_version: string`, `is_control: boolean` | `label`, `stimulus: {title?, body?, image_asset_ref?, action_label?}` |
| EntryPoint | `entry_point_id: string`, `experiment_id: string`, `kind: qr\|link`, `public_code: opaque string`, `status: active\|paused\|ended`, `created_at` | `placement`, `channel`, `campaign_tag`; do not store a participant identity in the URL |
| ParticipantRef | `participant_ref_id: string`, `experiment_id: string`, `scope: participant\|session`, `key_origin: first_party_random\|session_only`, `created_at` | `expires_at`; no cross-experiment key |
| PresentationSession | `presentation_id: string`, `experiment_id: string`, `participant_ref_id: string`, `entry_point_id: string`, `mode: single_variant\|multi_variant_preference`, `started_at: RFC3339 UTC` | `presentation_order: variant_id[]`, `completed_at` |
| Assignment | `assignment_id: string`, `experiment_id: string`, `participant_ref_id: string`, `variant_id: string`, `method: randomized`, `method_version: string`, `assigned_at: RFC3339 UTC` | `stratum_key`, `allocation_version`; only for randomized assignment |
| Exposure | `exposure_id: string`, `experiment_id: string`, `presentation_id: string`, `variant_id: string`, `content_version: string`, `exposed_at: RFC3339 UTC` | `assignment_id` (randomized mode), `entry_point_id` |
| Event | `event_id: string`, `experiment_id: string`, `type: qr_scan\|landing_view\|response\|click\|conversion\|consent_withdrawal`, `occurred_at: RFC3339 UTC`, `received_at: RFC3339 UTC`, `value: typed object` | `participant_ref_id`, `presentation_id`, `exposure_id`, `assignment_id`, `entry_point_id`, `idempotency_key` |
| MetricDefinition | `metric_id: string`, `experiment_id: string`, `name: string`, `kind: binary\|ratio\|count\|continuous\|preference`, `role: primary\|secondary\|guardrail\|diagnostic`, `definition_version: integer` | `numerator_event`, `denominator_event`, `analysis_unit`, `attribution_window`, `direction`; exact definitions are Phase 3 |
| DataSource | `data_source_id: string`, `experiment_id: string`, `kind: csv_aggregate\|table\|qr_events\|synthetic\|legacy_aggregate`, `imported_at: RFC3339 UTC` | `period_start`, `period_end`, `source_label`, `content_digest`, `parser_version` |
| AnalysisSnapshot | `analysis_id: string`, `experiment_id: string`, `design_version: integer`, `metric_definition_versions: object`, `data_source_ids: string[]`, `method_version: string`, `status: ok\|descriptive\|limited\|invalid\|unsupported`, `created_at` | `result_digest`, `limitations: string[]` |
| TRI-V Decision | `decision_id: string`, `analysis_id: string`, `v1: object`, `v2: object`, `v3: object`, `recorded_at: RFC3339 UTC` | `revisit_condition`, `reviewer_label`; free text is not automatically anonymized |

### 관계와 유효성 제약

- 프로젝트 ID와 실험 ID는 전역에서 안정적으로 구분하며 모든 하위 객체의 `experiment_id`는 같은 실험을 가리켜야 한다. 다른 실험의 변형·참여자 참조를 연결한 자료는 거절한다.
- 무작위 노출 실험은 활성 변형 두 개 이상을 가져야 한다. 한 `participant_ref_id`의 배정 정책이 고정이면 유효 기간에 서로 다른 변형으로 재배정하지 않는다. 재배정이 필요한 설계는 별도 배정 층/시점 규칙을 명시한다.
- 무작위 노출에서 노출된 `variant_id`는 해당 배정의 `variant_id`와 일치해야 한다. 배정 기록만 있고 실제 렌더링이 확인되지 않으면 노출로 세지 않는다.
- 선호도 비교는 하나의 `presentation_id` 아래 여러 변형 노출과 표시 순서를 연결한다. 이 모드에는 무작위 A/B arm 배정을 만들지 않는다. 표시 순서 무작위화는 별도 정책 기록이다.
- `qr_scan` 이벤트에는 `entry_point_id`가 필요하다. `landing_view`는 presentation 또는 session 참조와 연결한다. `response`, `click`, `conversion`은 알려진 노출·배정·참여자 참조를 연결하되, 연결할 근거가 없으면 값을 추정하지 않고 제한 상태를 남긴다.
- 동일 `event_id` 또는 idempotency key의 재전송은 중복 효과를 만들지 않는다. 원본 발생 시각과 서버 수신 시각을 덮어쓰지 않는다.
- 자유 입력 응답은 기본 이벤트 값으로 수집하지 않는다. 실험 설계가 꼭 요구하고 별도 고지·보존·공유 정책을 정한 경우에만 선택형 필드로 허용한다. 대시보드·LLM·보고서에는 원문 응답을 기본 포함하지 않는다.
- 과거 집계 입력은 `DataSource.kind=legacy_aggregate` 등 출처와 함께 보존한다. 해당 입력에서 없는 참여자·assignment·exposure·event 행을 생성하지 않는다.

## 실험 유형별 기록 규칙

### 무작위 노출 실험 — QR 기본 경로

하나의 실험 진입 QR을 통해 접속한 참여자는 사전에 정한 무작위 배정 정책에 따라 A/B 중 한 변형만 배정·노출한다. 순서는 진입 이벤트 → 참여자 참조 생성/재사용 → 배정 → 변형 렌더링 → 노출 확인 → 응답·클릭·전환 이벤트다. **QR 스캔, 랜딩 진입, 실제 변형 노출은 별개 기록**이다. 배정 이벤트만으로 노출을 계산하지 않는다.

다시 방문한 사람의 배정 지속 방식은 실험 설계에 명시한다. 참가자 참조를 유지할 수 없으면 세션 단위 관측으로 표시하고, 중복 방문을 고유 인원으로 추정하지 않는다. 브라우저 지문이나 IP 주소를 참여자 식별자로 삼지 않는다.

### 선호도 비교

두 안을 함께 보여주는 설문은 무작위 노출과 다른 `experiment_type`으로 저장한다. 각 안의 실제 표시 순서와 선택·평가 응답을 기록한다. A/B 배정이 없는데도 변형별 무작위 실험이나 인과 효과로 해석하지 않는다. 순서 무작위화가 필요한 경우 이는 안 배정이 아니라 표시 순서 정책으로 기록한다.

### CRM 여정 및 단순 자극 비교

기존 CRM 실험의 집계 CSV와 사전 기준은 새 모델에서 출처가 표시된 **집계 결과 입력**으로 연결할 수 있어야 한다. 기존 기록만으로 개인별 배정·노출·전환 이벤트를 복원했다고 가정하지 않는다. 이름·문구·이미지 비교도 배정과 측정 계획이 확인되기 전에는 계산 가능 유형을 자동 확정하지 않는다.

## 시간대 및 QR 출처

- 이벤트 발생 시각은 UTC 기준의 절대 시각으로 저장하고, 해당 실험이 지정한 시간대를 사용해 화면에서 현지 일자·시간대로 집계한다.
- 시간대별 결과는 원본 이벤트를 시간 버킷으로 나눈 파생 집계이며 원본 이벤트를 덮어쓰지 않는다. 버킷 경계, 날짜 경계와 관측 기간은 분석 계약에서 명시한다.
- QR의 배치·매체·캠페인 식별은 진입점 메타데이터로 저장한다. QR을 스캔한 횟수는 인쇄물이 실제로 노출된 횟수나 서로 다른 사람 수와 같다고 보지 않는다.
- 동일 참여자에게 한 변형을 고정할지, 시간대·장소를 층화 배정에 사용할지, 비정상 트래픽을 어떻게 처리할지는 실험 설계와 분석 계약에서 정한다. 이 문서만으로 정확한 CTR/CVR 분모나 유효 노출 기준을 확정하지 않는다.

## 데이터 출처, 개인정보와 호환성

- 기본 집계와 대시보드에는 개인 이름, 전화번호, 이메일, 원본 고객 ID를 넣지 않는다. 참여자 연결은 실험 범위의 가명 참조 또는 세션 참조를 사용한다. 실험 간 식별·프로파일링을 기본 동작으로 만들지 않는다.
- 원본 CSV, 고객별 행 또는 외부 API 비밀값을 QR 이벤트에 복사하지 않는다. 저장·전송·보존 기간과 참여자 고지는 별도 보안·개인정보 명세에서 정한 뒤 구현한다.
- 기존 CRM 작업실의 JSON 백업, CSV 집계 및 브라우저 로컬 저장은 별도 현재 형식이다. 전환 시 원래 값과 데이터 구분을 보존하고, 합성·사용자 입력·QR 수집 자료를 구별한다.
- 과거의 집계 기록에는 출처 유형을 `legacy_aggregate`로 표시할 수 있지만, 알 수 없는 개인 배정·노출·시각·QR 스캔은 만들어내지 않는다. 기존 파일의 마이그레이션 정책은 별도 확정 전까지 비파괴 읽기/가져오기를 우선한다.


### 예시: 실제 이벤트 연결

다음은 같은 실험 진입점에서 한 참여자가 A안에 배정된 교육용 기록의 형태를 보여준다. 실제 ID·이벤트 정책·저장 경로의 확정값은 아니다.

```json
{
  "participant_ref": {
    "participant_ref_id": "prf_example",
    "experiment_id": "exp_example",
    "scope": "session",
    "key_origin": "session_only"
  },
  "presentation": {
    "presentation_id": "prs_example",
    "experiment_id": "exp_example",
    "participant_ref_id": "prf_example",
    "entry_point_id": "qr_main",
    "mode": "single_variant",
    "started_at": "2026-12-14T01:00:00Z"
  },
  "assignment": {
    "assignment_id": "asn_example",
    "experiment_id": "exp_example",
    "participant_ref_id": "prf_example",
    "variant_id": "var_a",
    "method": "randomized",
    "method_version": "policy_v1",
    "assigned_at": "2026-12-14T01:00:01Z"
  },
  "exposure": {
    "exposure_id": "xps_example",
    "experiment_id": "exp_example",
    "presentation_id": "prs_example",
    "variant_id": "var_a",
    "assignment_id": "asn_example",
    "content_version": "v1",
    "exposed_at": "2026-12-14T01:00:02Z"
  },
  "event": {
    "event_id": "evt_example",
    "experiment_id": "exp_example",
    "type": "response",
    "presentation_id": "prs_example",
    "exposure_id": "xps_example",
    "assignment_id": "asn_example",
    "occurred_at": "2026-12-14T01:00:10Z",
    "received_at": "2026-12-14T01:00:10Z",
    "value": { "kind": "choice", "choice_key": "interested" }
  }
}
```

## 예시: QR 무작위 실험 envelope

다음은 필드 관계를 설명하는 기획 예시이며 확정 JSON Schema가 아니다.

```json
{
  "schema_version": 1,
  "project": { "project_id": "prj_example", "name": "신제품 안내" },
  "experiment": {
    "experiment_id": "exp_example",
    "type": "randomized_exposure",
    "status": "draft",
    "timezone": "Asia/Seoul",
    "assignment_policy_ref": "policy_v1"
  },
  "variants": [
    { "variant_id": "var_a", "key": "A", "content_version": "v1", "asset_ref": "asset_a" },
    { "variant_id": "var_b", "key": "B", "content_version": "v1", "asset_ref": "asset_b" }
  ],
  "entry_points": [
    { "entry_point_id": "qr_main", "kind": "qr", "placement": "poster_main" }
  ],
  "metric_refs": ["metric_primary", "metric_guardrail"]
}
```

예시 ID와 자산 참조는 설명용이며 실사용 대상이나 데이터가 아니다. QR의 최종 URL 형식, 참여자 저장 방식, 암호화, 데이터베이스 및 이벤트 전달 API는 구현 승인 뒤 별도 설계한다.

## 2단계 완료 기준

- [x] 프로젝트와 실험의 계층을 정의해 프로젝트별 QR 및 여러 실험을 표현할 수 있다.
- [x] 변형·QR 진입점·무작위 배정·실제 노출을 서로 다른 개념으로 구분했다.
- [x] 무작위 노출과 선호도 조사의 데이터 차이를 명시했다.
- [x] 응답·클릭·전환과 시간·출처·자료 계보의 연결 원칙을 정의했다.
- [x] 기존 집계 CSV/JSON을 개인 단위 이력으로 허위 승격하지 않는 호환 경계를 두었다.
- [x] 핵심 객체의 필수 필드·타입·상태 열거값과 관계 제약을 명시했다.
- [x] 무작위 노출과 선호도 비교 모두 표현하는 presentation/session 관계와 이벤트 예시를 추가했다.
- [x] 기존 입력 계약과 분석 상태 열거값을 대조하고 일치시켰다.
- [x] 통계 분모, p값 계산, QR 추적 구현 및 저장 기술은 후속 단계로 남겼다.

## 다음 단계

3단계의 기획 산출물은 [지표 및 통계 판정 계약](METRICS-AND-STATISTICS.md)이다. CTR·CVR의 분모, 분석 단위, 귀속 창, p값·신뢰구간 표기, SRM 경고와 시간대 비교를 구체화한다. 3단계 문서는 기획 제안이며, ratio metric 추론과 QR 계측은 별도 구현·검증 전까지 미구현이다.

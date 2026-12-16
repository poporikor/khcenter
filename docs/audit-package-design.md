# M2.5 지도점검·감사 원스톱 패키지(확장 4) 확정 설계 및 DB 스키마

작성: 2026-12-13 · 상태: **PRD v1.8 원문 대조 확정본** (로컬 구현·검증 대상; 운영 DB 반영·원격 push·서버 배포 없음)

기준 문서:
- **PRD v1.8 원문** (`C:\Users\이동규\.orca\bots\khcenter\경희언어발달센터_올인원솔루션_PRD.md` — §2.1, §2.5.1, §4.2.1, §4.4 TH-09, §4.5 VC-21, §4.8 OWN-10, §4.10 AU-01~10, §6.2, §7.1~7.3, §8.1, §12 Q25~Q28)
- 기존 마이그레이션 `db/migrations/001_init.sql` ~ `011_payroll.sql`
- 기존 설계 문서 `docs/payroll-design.md`, `docs/payment-gateway-design.md`

표기: **[확정]** PRD v1.8 원문 및 코드베이스 대조 확정 · **[M0 확인 대기]** 현장 실물·지침 대조 필요(PRD §12 Q25~Q28)

---

## 1. 기존 스키마(`001~011`) 대조 및 핵심 결정 **[확정]**

### 1.1 기존 마이그레이션 정합성

| 마이그레이션 | 주요 테이블·규칙 | M2.5(`012_audit_package.sql`) 반영 방식 |
|---|---|---|
| `001_init.sql`, `003_note_jsonb_tenant_members.sql` | `tenants`, `users`, `tenant_members`, `staff`, `guardians`, `clients`, `client_guardians`, `appointments`, `session_notes`, `notification_outbox` | 모든 신규 테이블 `tenant_id` + `UNIQUE (id, tenant_id)` 복합 FK + `ENABLE`/`FORCE ROW LEVEL SECURITY`. 역할 판정은 `app.current_role()`(`tenant_members` 조회)만 신뢰. |
| `005_service_types_overlap.sql`, `006_service_areas_note_domain.sql` | `service_types`, `service_overlap_rules`, `client_service_registrations`, `service_areas` | AG-02(`overlap_voucher`) 매트릭스는 기존 `service_overlap_rules` + `app.guard_service_registration()` 유지(다중 병행 허용, 금지 조합만 차단, 예외는 `owner` 전용). `audit_guard_rules`의 `AG-02` 행이 전역/사업별 활성·강도 설정을 제어. |
| `007_consent_records.sql` | `consent_documents`, `consent_records` | append-only 동의 원장. AU-02 체크리스트(`consent.coverage`)가 활성 아동의 필수 동의서 징구율을 자동 점검. |
| `008_appointment_service_link.sql` | `appointments.service_registration_id` | 회기-사업 연결. AG-06/AG-07 및 AU-03 `[별표 2]` 라(제공관련서류) 사업별 분류의 기준. |
| `009_audio_assets_ai_drafts.sql` | `audio_assets`, `ai_drafts` | 로컬 파일 포인터 패턴(`storage_key` 상대 경로 정규식 차단 + `sha256` + `size_bytes` + `mime_type`, DB BLOB 금지)을 감사 첨부파일·ZIP 패키지에 동일 적용. |
| `010_service_profiles_vouchers_payments.sql` | `service_profile_versions`, `voucher_accounts`, `payments`, `audit_logs` | `audit_logs` 재사용(가드 예외·규칙 변경·소급결제 승인/반려·출납부 취소·패키지 생성/다운로드·점검관 링크 열람 기록). |
| `011_payroll.sql` | `payroll_policy_versions`..`payroll_disputes` | 직원 참조는 `staff`가 아닌 **`users(id, tenant_id)`** 로 통일(원장·실장·치료사 전체 종사자 포괄). 마감 기간·불변 원장·`owner` 전용 승인 트리거 패턴 계승. |

### 1.2 핵심 확인 사항 3가지

1. **`audit_guard_rules` 신설 (`001~011` 미존재)**: `012_audit_package.sql`에서 `CREATE TABLE IF NOT EXISTS audit_guard_rules`로 신설하고 PRD v1.8 §6.2 컬럼(`service_type_id`, `code`, `severity`, `params`, `active_from`, `active_to`)과 AG-01~07 기본 행을 DB 시드 함수(`app.seed_audit_guard_rules_defaults`)로 주입한다.
2. **종사자 FK 통일**: `staff_hr_documents` 등 종사자 전체(원장·실장·치료사)를 대상으로 하는 테이블은 `011_payroll.sql`과 동일하게 `users(id, tenant_id)`를 참조한다.
3. **`voucher_approvals` 미구현 대응**: `voucher_approvals`가 아직 `001~011`에 없으므로 1차 구현에서 AG-06(`consecutive_payment`)·AG-07(`retro_payment`)과 `retro_payment_cases`는 `appointments` + `payments` + `client_service_registrations` + 수기 `approval_no` 기준으로 동작하며, 추후 `voucher_approvals` 도입 시 FK만 추가할 수 있게 확장 지점을 유지한다.

---

## 2. PRD v1.8 기준 확정: AG-01~07 & AU-01~10

### 2.1 감사 방어 가드 AG-01~07 (PRD v1.8 §4.2.1 · §6.2 확정) **[확정]**

> 적용 원칙: ① 모든 규칙은 `audit_guard_rules` DB 설정 행으로 관리(**코드 상수 금지**) ② 모든 경고·예외 통과는 **사유·행위자·시각**을 `audit_logs`에 기록 ③ 오탐으로 정상 회기가 막히지 않도록 **`warn` 기본·`block` 최소** ④ `service_type_id IS NULL`은 테넌트 공통 기본값, 지정 시 사업별 덮어쓰기.

| 규칙 번호 | `code` (PRD §6.2) | 규칙명 | 기본 `severity` | 트리거 조건 | 기본 동작 | 기본 `params` |
|---|---|---|---|---|---|---|
| **AG-01** | `school_morning` | 학령기 아동 평일 오전 배정 경고 | `warn` | 만 6세 이상(취학) 아동의 평일 09:00~12:00 회기 배정 | 경고 + **사유 필수**(방학·휴교·학교 방문·원격수업 등), 사유 없으면 저장 차단 | `{"min_age_years":6,"weekday_only":true,"start_hour":9,"end_hour":12,"require_reason":true}` |
| **AG-02** | `overlap_voucher` | 금지 바우처 조합 차단(다중 이용 허용) | `block` | 같은 아동에게 `service_overlap_rules` 금지 조합 동시 등록 | 다중 이용 정상 통과, 금지 조합만 차단. 예외는 사유·증빙 후 **원장 승인** | `{"use_overlap_matrix":true,"allow_multi_non_conflicting":true,"owner_exception_required":true}` |
| **AG-03** | `price_cap` | 공시 단가 임의 상향 차단 | `block` | 청구·수납·본인부담 단가 > 사업 프로필 유효 단가 | 차단 + "단가 변경은 새 버전 행으로" 안내 | `{"block_above_profile_price":true,"require_new_version_for_change":true}` |
| **AG-04** | `copay_unpaid` | 본인부담금 미납 아동 출석 처리 경고 | `warn` | 미납 잔액 > 0 인 아동 회기의 출석·완료 확정 | 경고 + 지침상 미납 서비스 중단 안내 및 중지 신청서 초안 | `{"unpaid_threshold_krw":1,"suggest_suspension_notice":true,"require_reason":true}` |
| **AG-05** | `quota_exceed` | 월·학기·연 회기 한도 초과 배정 차단 | `block` | 사업 프로필의 회기·금액 한도 초과 | 잔여 1~2회 경고 → 초과 시 차단 | `{"warn_at_remaining":2,"block_on_exceed":true}` |
| **AG-06** | `consecutive_payment` | **치료사 연속결제 경고** (v1.8) | `warn` | **동일 치료사의 직전 회기 종료 후 기준 시간(기본 5분) 이내** 다음(다른) 아동의 시작·결제 입력 | 경고 + **사유 필수**(인접 교실·이동 없이 대기·보호자 요청 등), 사유 없으면 저장 차단. 사유는 감사로그·감사 패키지에 포함 | `{"min_gap_minutes":5,"scope":"same_therapist_next_client","require_reason":true,"allowed_reasons":["인접 교실","이동 없이 대기","보호자 요청","시간 조정","기타"]}` |
| **AG-07** | `retro_payment` | **소급결제 사후 서류 강제 연결** (v1.8) | `warn` | **소급결제** 발생(제공일 이후 결제 또는 승인 취소 후 재결제 포함) | 당일 안에 **소급결제 사유서 + 해당 회기 제공기록지** 작성·연결 알림 → 미완료 시 **감사 패키지 미완료 플래그(AU-09)** 및 ZIP 생성 전 경고 | `{"same_day_doc_required":true,"include_cancel_repay":true,"require_reason_doc":true,"require_session_note":true,"require_owner_approval":true,"flag_in_audit_package":true,"max_retro_days":14}` |

### 2.2 지도점검·감사 대비 AU-01~10 및 연계 화면 (PRD v1.8 §4.10 · §4.4 · §4.5 · §4.8 확정) **[확정]**

점검 3축 대응: ① **연 1회 정기 현장 지도·점검**(`장애아동 복지지원법 시행규칙 제9조 · [별표 2]` 장부 가~자) ② **상시 온라인 이상결제 모니터링**(FDS 연속·소급결제, AG-06/07) ③ **3년 주기 품질평가**(`사회서비스 이용권법 제30조 · 시행규칙 제19조`, 2027 평가 대상 기간 `2026.1.1~12.31`).

| ID | 요구사항 | 우선순위 | 1차 구현 범위 |
|---|---|---|---|
| **AU-01** | 원클릭 '지도점검·감사 패키지' 화면 (점검 기간 + 대상 사업 6종 복수 선택) | M2.5 | `/audit` 상단 기간·사업 다중 필터 + 원클릭 조립/저장 + `/api/audit/checklist`, `/api/audit/export` |
| **AU-02** | 누락 체크리스트 선행 표시 (미서명/미승인 일지, 6개월 평가, 소급결제 사유서, 자격·4대보험·배상보험·보수교육 만료, 상담기록·일정표, 본인부담 미납, 한도 초과, 사례회의·만족도) | M2.5 | `audit_checklist_items` DB 행 + 자동검증 레지스트리, 미완료 건수·2탭 이동 링크, **0건 항목 자동 접힘** |
| **AU-03** | 감사 제출용 PDF/ZIP 일괄 출력 (`[별표 2]` 가~자 폴더·파일명 규칙 고정 + 목차 + ZIP) | M2.5 | 순수 Node ZIP 빌더(UTF-8 파일명·CRC32·SHA-256) + `[별표 2]` 가~자 폴더 구조 + 인쇄/PDF 목차 뷰(`/audit/export/[id]/print`) + 다운로드 감사로그 |
| **AU-04** | '치료사 인사·기관 서류' 탭 (TH-09 연계: 인사카드·근로계약서·자격증·4대보험·배상책임보험·보수교육·제공인력 명부, 만료 D-30·D-7 알림, 미보유 인력 목록) | M2.5 | `/audit?tab=hr` CRUD·만료 D-30/D-7 배지·미보유 인력 탐지·인력 명부 출력 |
| **AU-05** | 시설 안전·소방 점검 일지 (반기 1회 180일 기본값, 적합/보완/조치완료, 다음 예정일 D-30 알림) | M2.5 | `/audit?tab=org` 시설 안전·소방 일지 등록·조치 완료 전환·미조치 유지 |
| **AU-06** | 기관 운영규정·연혁 기록부 (운영규정 버전 보관, 개원·지정·인력·사업 변경 연혁 타임라인) | M2.5 | `/audit?tab=org` `org_profile` 일반현황·배상보험·운영규정 버전·연혁 누적 |
| **AU-07** | 월간 사례회의·보호자/인력 만족도·자체평가 기록 (2027 품질평가 대비) | M2.5 | `/audit?tab=quality` 사례회의록(치료사 초안→원장/실장 승인), 만족도(익명/기명·응답률·평균·개선조치 환류) |
| **AU-08** | 사업별 분리 회계·금전출납부 출력 (VC-21 연계, `별표 2` 2·3-바·사) | M2.5 | `/audit?tab=cashbook` `cashbook_entries.service_type_id` 기반 사업별 수입/지출 집계(사업별 합계 = 총계 차액 0원 검증) + CSV 다운로드 + 예산·결산 초안 |
| **AU-09** | 연속결제·소급결제 사후 서류 연결 (AG-06·AG-07) → 패키지 미완료 플래그 | M2.5 | `/audit?tab=guards` + 일정/수납 입력 훅 연동, 미해결 건 시 AU-02/AU-03 경고 및 명단 표시 |
| **AU-10** | 점검관용 읽기전용 감사 링크 (기간제 토큰, 만료 후 403, 열람 로그) | C (1차 기초 포함) | `audit_share_links`(SHA-256 토큰 해시) + `/api/audit/share/[token]` + `/audit-share/[token]` (만료·폐기 시 403, 열람 로그 기록) |
| **OWN-10** | 원장 모바일 홈 '감사 D-day 카드' (연 1회 점검 + 2027 품질평가 D-day, 미완료 건수 2개 숫자 → AU-02 이동) | M2.5 | `/` 원장 모바일 홈 카드 추가 (미완료 0건이면 "준비 완료") |

### 2.3 `[별표 2]` 장부 순서(가~자) ZIP 폴더 구조 (AU-03)

```text
00_목차_및_누락체크리스트/목차_체크리스트.csv
00_목차_및_누락체크리스트/점검_요약.json
01_가_연혁기록부_및_운영규정/기관일반현황_연혁_운영규정.json
02_나_인사카드/제공인력_인사서류_현황.csv
03_다_제공인력관계서류/제공인력_명부.csv
04_라_제공관련서류/{사업코드}/제공기록지_및_일정목록.csv
05_마_모니터링_평가서류/사례회의록_및_만족도_집계.csv
06_바_예산서_결산서/사업별_분리회계_예산결산_초안.csv
07_사_금전출납부_증명서류/사업별_금전출납부.csv
08_아_4대보험_결제영수증/수납내역_및_소급결제_사유서.csv
09_자_시설안전_각종증명서류/시설안전점검_동의서_연속결제사유.csv
manifest.json
```

> 1차 구현은 순수 Node.js(`node:zlib` + CRC32 + UTF-8 플래그) ZIP 패키징과 흑백 인쇄용 목차/서식 뷰(`/audit/export/[id]/print`)로 완성한다. M0 실물 양식 수집(Q5·Q20) 후 `hwpx`/개별 PDF 렌더러를 동일 `manifest` 구조에 결합한다.

---

## 3. 실장(`manager`) 권한 경계 및 역할별 RLS 매트릭스 **[확정]**

PRD v1.8 §2.1("실장/행정: 등록·일정·결제 정리·수납·문서 출력 / 돈(단가·급여·장부)과 임상(일지) 분리"), §4.2.1(AG-02 예외 원장 승인), §4.1(DOC-15 사유서 원장 승인), §4.8(OWN-07·09 원장 행위 감사로그·위임), §7.3 및 기존 `005`/`010`/`011` 패턴에 따라 다음 경계를 **DB RLS + DB 트리거**로 이중 강제한다.

### 3.1 원장(`owner`) vs 실장(`manager`) 경계 요약

- **원장(`owner`) 전용 (실장 차단 — RLS 또는 DB 트리거 `42501`)**:
  1. `audit_guard_rules` 규칙 추가·수정(임계치·severity·활성 여부 변경)
  2. `retro_payment_cases` 승인(`approved`) / 반려(`rejected`) 확정
  3. `cashbook_entries` 전표 취소(`voided`) 처리
  4. `audit_share_links` 점검관용 외부 읽기전용 링크 발급·폐기
  5. `staff_hr_documents` · `facility_safety_logs` · `case_meetings` 삭제(`DELETE`)
- **원장(`owner`) + 실장(`manager`) 허용 (감사로그 필수)**:
  1. `org_profile` 조회·편집(일반현황·운영규정·연혁)
  2. `staff_hr_documents` 조회·등록·수정·검증(`verified`)
  3. `facility_safety_logs` 조회·등록·수정·조치 완료 처리
  4. `case_meetings` 조회·등록·수정·승인(`approved`)
  5. `satisfaction_surveys` 조회·등록·개선조치(`action_taken`) 기록
  6. `retro_payment_cases` 조회·사건 등록·증빙 보완(단, 승인/반려는 트리거 차단)
  7. `cashbook_entries` 조회·전표 입력·메모 수정·CSV 내보내기(단, `voided`는 트리거 차단)
  8. `audit_checklist_items` 조회·항목 설정·수동 점검 상태 갱신
  9. `audit_export_packages` 생성·조회·ZIP 다운로드(다운로드 시 `audit_logs` 필수 기록)

### 3.2 테이블별 RLS 접근 권한 매트릭스 (11개 테이블)

| 테이블 | `owner` (원장) | `manager` (실장) | `therapist` (치료사) | `guardian` (보호자) |
|---|---|---|---|---|
| `audit_guard_rules` | SELECT / INSERT / UPDATE | SELECT | SELECT | **차단** |
| `org_profile` | SELECT / INSERT / UPDATE | SELECT / INSERT / UPDATE | SELECT | **차단** |
| `staff_hr_documents` | SELECT / INSERT / UPDATE / DELETE | SELECT / INSERT / UPDATE | 본인 SELECT + `pending` INSERT | **차단** |
| `facility_safety_logs` | SELECT / INSERT / UPDATE / DELETE | SELECT / INSERT / UPDATE | SELECT | **차단** |
| `case_meetings` | SELECT / INSERT / UPDATE / DELETE | SELECT / INSERT / UPDATE | 전체·참여·담당아동 SELECT, 본인 `draft` 작성/수정 | **차단** |
| `satisfaction_surveys` | SELECT / INSERT / UPDATE | SELECT / INSERT / UPDATE | **차단** | 본인 비익명 SELECT + 온라인 INSERT |
| `retro_payment_cases` | SELECT / INSERT / UPDATE (승인/반려 전용) | SELECT / INSERT / UPDATE (승인/반려 트리거 차단) | 담당 회기 SELECT | **차단** |
| `cashbook_entries` | SELECT / INSERT / UPDATE (`voided` 전용) | SELECT / INSERT / UPDATE (`voided` 트리거 차단) | **차단** | **차단** |
| `audit_checklist_items` | SELECT / INSERT / UPDATE | SELECT / INSERT / UPDATE | **차단** | **차단** |
| `audit_export_packages` | SELECT / INSERT / UPDATE | SELECT / INSERT / UPDATE | **차단** | **차단** |
| `audit_share_links` | SELECT / INSERT / UPDATE / DELETE | SELECT | **차단** | **차단** |

---

## 4. DB 스키마 승격 요약 (`db/migrations/012_audit_package.sql`)

승격 배치 파일:
- 마이그레이션: `db/migrations/012_audit_package.sql`
- 롤백 스크립트: `db/rollbacks/012_audit_package_down.sql`
- 가짜 시드 연동: `scripts/seed.mjs` (`appendOnlyTables`에 `retro_payment_cases`, `cashbook_entries`, `audit_export_packages` 추가 + M2.5 가짜 시드)

핵심 불변·보안 장치:
- 11개 테이블 전부 `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`.
- 주민등록번호·계좌비밀번호·카드번호 컬럼 **미존재**. `staff_hr_documents.pii_masked_confirmed`로 마스킹 확인 기록.
- `retro_payment_cases`, `cashbook_entries`, `audit_export_packages`는 `khcenter_app`에 `DELETE` 미부여 + `BEFORE DELETE` 트리거 차단(`42501`).
- `audit_share_links`는 원본 토큰을 저장하지 않고 `token_hash`(SHA-256 64자 hex)만 저장하며, 좁은 `SECURITY DEFINER` 함수 `app.lookup_audit_share_link(text)`로만 익명 점검관 요청을 검증·열람 로그 기록한다.

---

## 5. M0 확인 대기 항목 (PRD §12 Q25~Q28) **[M0 확인 대기]**

1. **Q25**: 제주시/서귀포시 실제 지도점검 통보문·점검표 실물 — 입수 시 `audit_checklist_items` 설정 행만 갱신(코드 변경 불필요).
2. **Q26**: 배상책임보험·4대보험·보수교육 증빙 보관 형태(증권 PDF/가입확인서).
3. **Q27**: 2027 품질평가 29개 지표별 자동 증빙 세부 매핑.
4. **Q28**: 기존 사업 회계와 바우처 분리 회계의 세부 계정과목(세목 코드) 확정 여부.

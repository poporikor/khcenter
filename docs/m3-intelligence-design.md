# M3 지능화 설계 (PRD v1.8 §4.6 AI-03/05/06/10/11/12 · §4.2 CH-16/17 · §4.1 문서함 · §8.1 M3)

작성: 2026-12-17 · 상태: **설계 초안 (설계 전용 · 애플리케이션 코드 미작성 · 운영 배포·병합 없음)**

기준 문서:
- **PRD v1.8** (`C:\Users\이동규\.orca\bots\khcenter\경희언어발달센터_올인원솔루션_PRD.md` — §4.6 AI 표, §5.3~5.7, §4.2 CH-16/17, §4.1 DOC-06/14, §6.2, §7.1, §8.1 M3)
- 기존 마이그레이션 `db/migrations/001_init.sql` ~ `012_audit_package.sql`
- 기존 설계 문서 `docs/audit-package-design.md`, `docs/payroll-design.md`
- 기존 구현 `src/lib/{notes,schedule,voucher,payroll,audit,consent,data,transcribe,i18n}.ts`, `src/app/(app)/*`, `test/*.test.mjs`

제약 (PRD §5.7 + 프로젝트 규칙):
- **유료 외부 AI 호출 금지** — 오너 승인 없이는 LLM/STT를 실제로 호출하지 않는다. M3는 **전부 규칙 기반**으로 1차 구현하고, 문장화 지점만 `src/lib/ai/adapter.ts`의 **mock provider**(로컬 사전/템플릿) 뒤로 숨긴다. 나중에 유료 LLM 승인 시 provider만 교체.
- **실제 아동 데이터 금지** — 시드·데모는 가짜 데이터만.
- **모든 변경은 브랜치 → PR(base: mvp) → CI green → merge**.
- `AGENTS.md`, `docs/payroll-decisions.md`는 커밋하지 않는다.

---

## 1. 기존 스키마 대조 — 재사용 가능한 것

| 기존 요소 | M3 재사용 방식 |
|---|---|
| `session_notes`(001, 003) — `content jsonb`(`domain·goal·activity·child_response·evaluation·next_plan`), `goal_scores jsonb`, `status(note_status: draft→review→approved)`, `approved_by/at` | **AI-03/05/11/12의 1차 입력**. 목표 점수 시계열은 승인된 노트의 `goal_scores` + `appointments.start_at`으로 계산. AI-03은 **승인된 노트만** 원본으로 사용(PRD §5.4). |
| `appointments`(001, 004) — `kind(regular/single/makeup)`, `status`, `start_at/end_at` | AI-06(노쇼→보강 매칭), AI-10(회기·출결 통계), CH-17(6개월 회기 수). |
| `ai_drafts`(009) — `kind CHECK (kind='note')`, `model IN ('browser','mock','manual')` | AI 초안 흔적 감사로그 재사용. `kind` CHECK를 `'note' | 'parent_report' | 'play_mission' | 'match_suggestion' | 'growth_report'`로 확장하는 **신규 마이그레이션 1건** 필요(데이터 없음, ALTER만). `model`은 `mock` 그대로 사용 → 유료 호출 불가 정책을 스키마 차단으로 강제. |
| `guardian link`(CH-09, `src/app/(app)/clients/guardian-link-forms.tsx`) | CH-16 보호자 리포트 패키지의 진입점 — 기존 링크·열람로그 패턴 그대로 확장. |
| `consent_records`(007) — 서명 시각·문서 버전 패턴 | CH-16의 `[서식 11호]` 부모 확인 전자서명은 동일 append-only 패턴으로 별도 테이블 신설(동의 원장과 분리, RLS 동일). |
| `voucher_accounts`(010) + `payments`(010) + `voucher-rules.ts` | CH-16 ①소멸 예정 잔여 횟수 — 잔여 계산 로직 재사용(달 경계 = 만료일 기준). |
| `notification_outbox`(001) | AI-10 주간 카드 알림, CH-17 6개월 도래 D-30 알림, 미서명 알림. |
| `audit_logs`(010) | 리포트 생성·승인·반려·발송·서명·열람 전부 기록(§5.7 라벨링·승인 워크플로의 흔적). |
| `service_areas`(006) / `transcribe.ts`(AI-01/02 mock 전사) | 도메인 어휘 기반 **용어→생활언어 사전**의 소스. AI-01/02의 `mock` 모델 패턴 그대로. |
| `src/lib/*-rules.ts` 패턴(pure functions + 테스트) | 모든 M3 계산을 `src/lib/intelligence-rules.ts` 같은 순수 모듈로 — DB 없이 단위 테스트 가능. |
| `src/lib/i18n/{ko,en,ja,tl,vi}.ts` | 5개 국어 키 신규 추가. |

## 2. 신규 마이그레이션 `013_intelligence.sql` (1건으로 묶음)

모든 테이블 `tenant_id` + `UNIQUE (id, tenant_id)` 복합 FK + `ENABLE`/`FORCE ROW LEVEL SECURITY`, 역할 판정은 `app.current_tenant_id()` / `app.current_role()` — 기존 011/012 패턴 그대로.

| 테이블 | 용도 | 주요 컬럼 |
|---|---|---|
| `report_documents` | AI-03 부모 리포트 · AI-10 주간 리포트 · AI-12/CH-17 성장 리포트 초안의 **원장(공통) 저장소** | `kind CHECK IN ('parent_monthly','weekly_improvement','growth_6m','guardian_package')`, `client_id nullable`(weekly는 테넌트 단위), `period_start/period_end`, `payload jsonb`(계산 결과·문장), `status CHECK ('draft','review','approved','rejected','published')`, `rejected_reason`, `source_note_ids uuid[]`, `model text CHECK (model='mock')`(**유료 호출 스키마 차단**), `approved_by/at`, `published_at` |
| `play_missions` | AI-11 5분 놀이 미션 (치료사 승인 → CH-16에 노출 → 완료 체크) | `appointment_id` FK(발의 회기), `title`, `duration_minutes CHECK (<=5)`, `status CHECK ('draft','approved','sent','done','skipped')`, `completed_at`, `linked_note_id`(완료 반영한 다음 회기 노트), `payload jsonb` |
| `guardian_signatures` | CH-16 `[서식 11호]` 부모 확인 전자서명 | `client_id`, `month_key text`(YYYY-MM), `signed_at`, `ip inet`, `doc_version text`, `payload jsonb`(문서 요약 해시) — `(client_id, month_key)` UNIQUE |
| `ai_drafts.kind` CHECK 확장 | 위 4종 초안의 생성 흔적 | ALTER만 |

선택: `goal_targets`(목표 3개 추적 — AI-05 "목표 3개")는 1차 구현에서 **신설하지 않는다**. 노트의 `content.goal` 문장 + `goal_scores`로 충분하고, 목표를 별도 엔티티로 뽑는 것은 사용 패턴 확인 후(Slice 4 이후) 결정 — 불필요한 스키마 회피.

RLS 요약: `report_documents`·`play_missions`는 staff 전체 select, `approved/published` 상태만 보호자 링크에서 열람 가능(`app.current_role()='guardian_link'` 정책은 기존 guardian link 패턴을 따름 — 012 `audit_share_links` 열람 정책 참조). `guardian_signatures`는 insert만 보호자 링크 허용.

## 3. AI 어댑터 (mock, 유료 호출 없음)

`src/lib/ai/adapter.ts`: `generateReport(kind, context) → { sentences: string[], model: 'mock' }`
- **AI-03**: 슬라이드식 규칙 — 전문용어 사전(`service_areas` 도메인 어휘 + 수기 사전 테이블 없이 코드 내 상수로 시작, §5.4 "전문용어 금지·진단·예후 단정 금지" 필터) + 템플릿 문장("이번 달 ○회 중 ○회 참여", "집에서 이어갈 활동 2~3개"는 AI-11 미션 제목 인용).
- **AI-10**: 규칙 계산(전환율·미작성·미수금·사용률) + **조치 3개는 순위 규칙**(미작성 많은 치료사, 미수금 상위, 소멸 잔여 상위 아동) — LLM 문장화는 mock 템플릿.
- **AI-06**: 후보 3개는 **제약 휴리스틱**(같은 아동·같은 치료사·시간 공백·makeup kind) — LLM은 후보 설명만(§5.6). 차단 판정 없음.
- **AI-11**: 미션 후보 2~3개는 규칙(월 목표 도메인 → 도메인별 놀이 템플릿 매핑, 5분 이내) + 치료사 승인.
- **금지 출력 필터**(§5.7): 진단명 단정·예후·완치·보호자 비교 표현은 어댑터 출력 검증 함수(`filterForbidden`)로 1차 차단 + 테스트.
- 라벨링: 모든 리포트 UI에 "AI 초안" 배지 + `model`·`created_at` 표기.

## 4. 기능별 매핑

| ID | 기능 | 우선 | 규칙 vs AI | 재사용 | 신규 테이블 | 화면/라우트 | 테스트 | i18n 키 |
|---|---|---|---|---|---|---|---|---|
| **AI-05** | 경과 요약·목표 달성도 시각화 (목표 3개 추적, 효과 단정 금지) | 1 | **순수 규칙** (시계열 집계) | `session_notes.goal_scores`, `appointments` | 없음 | `/clients/[id]` 하단 "목표 달성도" 섹션(SVG 스파크라인 — 차트 라이브러리 신규 의존성 없음) | `test/intelligence-rules.test.mjs`(집계 순수함수) | `reports.goalTrend.*` |
| **AI-10** | 주간 개선 리포트 (전환율·미작성·미수금·사용률 + 조치 3개) | 1 | 규칙 계산 + mock 문장화 | `appointments`, `session_notes`, `payments`, `notification_outbox` | `report_documents(kind='weekly_improvement')` | 원장 홈 `/` 주간 카드 + `/reports` 목록 | 순수함수 + DB 테스트 | `reports.weekly.*` |
| **AI-03** | 부모용 리포트 변환 (전문용어→생활언어, 월 1회, 원장 승인 후 발송) | 2 | 규칙+사전 + mock 어댑터 | `session_notes(approved)`, `ai_drafts` | `report_documents(kind='parent_monthly')` | `/reports` 목록·승인·미리보기(보호자 화면 시뮬레이션) | 사전 변환·금지어 필터 순수함수 + RLS·승인 워크플로 DB 테스트 | `reports.parent.*` |
| **AI-11** | 가정 연계 5분 놀이 미션 (치료사 승인 후 보호자 리포트 포함, 완료 체크 → 다음 회기 기록 반영) | 3 | 규칙(도메인→놀이 템플릿) + mock | `session_notes.content.next_plan/goal` | `play_missions` | 노트 편집 화면 내 "미션 제안" 패널 + `/reports` 승인 | 미션 생성·5분 검증 순수함수 + DB 테스트 | `reports.mission.*` |
| **CH-16** | 보호자 리포트 패키지 (①소멸 잔여 ②미션 ③서식 11호 서명 ④지난달 대비 변화) | 3 | ①④ 규칙, ② AI-11 결과 재사용 | guardian link, `voucher_accounts`, `consent_records` 패턴 | `guardian_signatures`, `report_documents(kind='guardian_package')` | 보호자 링크 화면에 패키지 섹션 + `/reports`에서 발송·미서명 알림 | 서명 기록·중복 방지 DB 테스트, 잔여 계산 순수함수 | `reports.guardianPackage.*`, `reports.sign.*` |
| **AI-06** | 노쇼·보강 매칭 추천 (후보 3개, 원클릭) | 4 | **제약 휴리스틱** (LLM 없음 — §5.6) | `appointments(makeup)`, `schedule.ts` | 없음(추천은 계산, 확정은 기존 일정 쓰기) | `/schedule` 노쇼 회기 클릭 → 추천 모달 | 매칭 휴리스틱 순수함수 테스트 | `reports.matching.*` |
| **AI-12/CH-17** | 6개월 성장 리포트 초안 (`[서식 11-1호]` 연동, D-30 알림, 원장 승인 후 발행) | 4 | 규칙(회기 수·목표 점수 추이·변화 요약) + mock | `session_notes`, `appointments`, DOC-14 서식 매핑 | `report_documents(kind='growth_6m')` | `/reports/growth` + 보호자 링크 열람 | 6개월 기간 계산·초안 생성 순수함수 + 승인·발행 DB 테스트 | `reports.growth.*` |

## 5. 순차 구현 계획 (각 단계 독립 출고 가능, 브랜치→PR→CI→merge)

**Slice 1 (추천 첫 슬라이스) — 읽기 전용 지능화: AI-05 + AI-10**
- 가장 작고 가치 있는 조각: **마이그레이션 0건**(weekly는 기존 `report_documents` 없이 홈 카드로 실시간 계산 — 테이블 도입을 Slice 2와 함께 하면 스키마를 한 번에 확정할 수 있다).
- `src/lib/intelligence-rules.ts` 순수 함수(목표 점수 시계열·참여율·미작성·미수금·사용률·조치 3개 순위) + `/clients/[id]` 달성도 섹션 + 원장 홈 주간 카드 + i18n 5개국어 + `test/intelligence-rules.test.mjs`.
- 출고 단위: "원장이 주간 지표를 홈 카드에서, 아동별 목표 흐름을 상세 화면에서 본다". DB 쓰기 없음 → 리스크 최소.

**Slice 2 — AI-03 부모 리포트 + 승인 워크플로 기반 (마이그레이션 013 1/2)**
- `013_intelligence.sql` 전체(4개 테이블 + `ai_drafts.kind` 확장)를 한 번에 적용 — 이후 슬라이스는 마이그레이션 없음.
- `src/lib/ai/adapter.ts`(mock) + 용어 사전 + 금지어 필터 + `report_documents` 승인 워크플로(draft→review→approved→published, 반려 사유) + `/reports` 화면.
- 테스트: 사전 변환·필터 순수함수, RLS·승인 불변성 DB 테스트(`test/report-db.test.mjs`).

**Slice 3 — AI-11 놀이 미션 + CH-16 보호자 리포트 패키지**
- `play_missions`·`guardian_signatures` 연결, 노트 화면 미션 패널, 보호자 링크 패키지 4블록, 미서명 → `notification_outbox` 원장 알림.
- 테스트: 미션 생성/승인/완료 반영, 서명 중복·RLS, CH-16 ①잔여 계산(기존 voucher-rules 재사용 검증).

**Slice 4 — AI-06 보강 매칭 + AI-12/CH-17 6개월 성장 리포트**
- `/schedule` 추천 모달(휴리스틱 후보 3개 → 기존 일정 쓰기로 확정), `/reports/growth`(6개월 기간·점수 추이·변화 요약, DOC-14 `[서식 11-1호]` 인쇄 연결), D-30 도래 알림.
- 테스트: 매칭 휴리스틱, 6개월 경계 계산, 성장 리포트 승인·발행.

## 6. 제약 재확인

- 유료 AI 없음: `report_documents.model CHECK (model='mock')`과 `ai_drafts.model` 제약이 코드 실수를 스키마에서 막음. 실제 LLM 도입은 **오너 승인 후 별도 마이그레이션(provider 컬럼 확장)**.
- 실제 아동 데이터 금지: 시드는 가짜 데이터만(`owner@khcenter.test` 계열 기존 시드 패턴).
- 문서: `[서식 11호]`·`[서식 11-1호]` 실물 hwpx 좌표 정합은 미구현 M1 항목(§8.1.1)과 동일하게 **Q로 열어두고**, 1차는 기존 인쇄/PDF 패턴.

---

## 오너 확인 질문 (별도·짧은 목록)

1. **부모 리포트 발송 경로**: 보호자 링크 열람만(1차)으로 충분한지, 별도 문자/알림톡 발송(비용)까지가 필요한지 — 월 1회 승인 후 발송의 "발송" 정의.
2. **용어 사전 범위**: `service_areas` 도메인 어휘 외에 센터가 자주 쓰는 전문용어 20~30개 목록을 제공해 주실 수 있는지(규칙 사전 품질의 핵심).
3. **`[서식 11호]` 전자서명 효력**: 이름 서명 수준으로 충분한지, 실물 날인과 병행 규칙, IP·시각 기록 범위.
4. **6개월 성장 리포트 `[서식 11-1호]`**: 센터 실물 양식 공유 가능 여부(인쇄 정합) — §12 Q5/Q20과 동일한 미해결 항목의 연장.
5. **주간 개선 리포트 채널**: 원장 모바일 카드만으로 충분한지, 매주 월 발송 알림(문자 비용)이 필요한지.
6. **유료 LLM 사용 승인 여부**: 전부 규칙·mock으로 1차 구현 — 나중에 품질이 부족하다고 판단될 때 월 예상 비용(회기당 수 원 수준, §5.3) 안내 후 승인 요청.

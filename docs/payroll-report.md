# 치료사 급여 관리 구현 보고

기준 설계: `docs/payroll-design.md` (PRD v1.7 §4.5.1 예외 엔진 PE-01~PE-04, §6.2 `payroll_events`)

## 1. 구현 범위
- **DB 스키마 (`db/migrations/011_payroll.sql`)**:
  - `payroll_policy_versions` (적용일 기반 append-only 버전, UPDATE/DELETE 차단 트리거·권한 제한)
  - `staff_payroll_profiles` (치료사별 개별 급여 기준 적용일 버전, append-only)
  - `staff_shifts` (예정 근무표: regular/substitute/training/etc)
  - `work_attendance` (출퇴근: face_terminal/nfc/manual, confidence, device_id 중복 제거, 수동 보정 사유 필수 CHECK)
  - `payroll_periods` (기간 마감 상태 open/review/closed, 마감·재개 원장 권한 가드)
  - `payroll_events` (급여 원장: session/cancel/no_show/makeup/substitute/handover/hourly/adjustment, `pay_period`/`attribution_period` 분리, `offset_of_event_id` 1회 상계 유니크, `policy_snapshot` jsonb, `explanation` 산출 근거 문장, **마감 기간 UPDATE·DELETE 금지 및 비정정 INSERT 차단 DB 트리거**)
  - `payroll_statements` (마감 확정 스냅샷: `gross_amount`, `external_deduction_amount`, `external_deduction_note`, `net_reference_amount`, `breakdown` 두 축 합계)
  - `payroll_disputes` (치료사 이의 제기 및 원장 수용·기각, 수용 시 다음 기간 정정 행 자동 반영)
  - 모든 신규 테이블 `tenant_id` + `FORCE ROW LEVEL SECURITY` 적용(원장·실장 전체, 치료사 본인만, 보호자 전면 차단) 및 치료사 명세 열람·이의 제기용 `audit_logs` 기록 정책 추가.
- **센터 관리자 급여 기준 설정 (`/payroll/settings`)**:
  - 급여방식 4종(회기당 단가제 / 매출 배분제 / 시급제 / 혼합제), 단가·센터:치료사 배분율·사업별 오버라이드·치료사별 개별 오버라이드, 당일취소 기준시각·지급률·노쇼 지급률·고정 대기수당·보강 상계, 일지 승인 조건 ON/OFF, 마감일·지급일·기본 집계 축·실장 마감 위임, 대기/휴게·회기 중복 차감(분), 커스텀 수당/차감 항목을 값과 적용일(`effective_from`)로 수정 가능.
  - 임시 기본값 프리셋: 회기당 단가제(25,000원) / 센터50:치료사50 / 당일취소 50%(00:00 기준) / 노쇼 50% / 일지 승인 조건 OFF(경고만) / 매월 말일 마감→익월 10일 지급.
- **급여 정산 및 역할별 화면 (`/payroll`, 모바일 원장 홈 `/`)**:
  - 원장·실장: 월 이동, 기간 상태·마감일/지급일 표시, 원장 후보 자동 산출, 치료사별 요약·산출 근거 문장 펼치기, 예외 원장 탭(PE-01~04), 근무표·출퇴근 및 이상 탐지(§9 신뢰도 85% 미만·누락·근무표 밖·중복), 확정 명세서 및 외부 공제 참고 수기 입력(§6), 이의·정정 처리, 최근 급여 감사 로그.
  - 치료사: 본인 급여 원장·확정 명세·출퇴근 보정 요청·이의 제기만 열람/제출(열람 시 `audit_logs` 기록).
  - 보호자: 접근 시 홈 리다이렉트 및 RLS 전면 차단.
  - 모바일 원장 홈: "이번 달 급여 예상" 카드 1개 추가(`/payroll` 연결).

## 2. 마이그레이션 적용 및 롤백 방법
- **적용**:
  ```bash
  npm run db:migrate
  npm run db:seed   # 로컬 가짜 시드 데이터만 사용 (실데이터 금지)
  ```
- **롤백 (로컬/비운영 또는 백업 후 실행)**:
  ```bash
  psql "$ADMIN_DATABASE_URL" -d khcenter_mvp -v ON_ERROR_STOP=1 -f db/rollbacks/011_payroll_down.sql
  ```
  - `011_payroll_down.sql`은 신규 급여 테이블 8개, 트리거/헬퍼 함수 6개, `audit_logs` 치료사 급여 정책, `schema_migrations`의 `011_payroll.sql` 항목을 트랜잭션으로 일괄 롤백한다.

## 3. 검증 결과 (가짜 시드·로컬 임시 PostgreSQL 16)
- `psql -f db/rollbacks/011_payroll_down.sql` → `npm run db:migrate` → `npm run db:seed` (2회 연속 실행): 롤백·재적용·멱등 시드 모두 통과
- `npm run typecheck` (`tsc --noEmit`): 통과 (오류 0)
- `npm run lint` (`eslint`): 통과 (오류 0, 기존 `scripts/capture-note-sheet.mjs` 미사용 import 경고 1건만 존재)
- `npm run check:tokens`: 통과 (`Sage Ivory token check passed`)
- `npm test`: **58건 통과, 0 실패** (신규 급여 규칙 단위 테스트 8건 + DB/RLS/마감 불변성/PE-02/출퇴근 가드 통합 테스트 1건 + 기존 49건)
- `npm run build` (`next build`): 통과 (`/payroll`, `/payroll/settings`, `/` 정상 빌드; 신규 경고 없음)
- 검증 종료 후 임시 포터블 PostgreSQL 프로세스 및 임시 폴더 정리 완료. 원격 push·프로덕션 배포 없음.

## 4. 오너 확인 필요 사항
세부 질문은 `docs/center-questions.md` E절(19~26번)에 정리했다.
- 실제 급여 방식(4종 중 택일 또는 치료사별 혼합), 사업별 지급 단가·배분율
- 당일취소 기준 시각(`00:00` / `09:00` / 전일 `18:00` 등), 당일취소·노쇼 지급률 또는 고정 대기수당, 보강 시 상계 적용 여부
- 일지 승인 조건 ON/OFF 여부
- 마감일·지급일 및 기본 마감 축(귀속월/결제월)
- 실장 마감 권한 위임 여부
- 시급·혼합제 시 대기·휴게시간 차감 및 회기 중복 차감 방식, 보강 단가 동일 여부
- 세무·4대보험 외부 공제 안내문 및 센터 커스텀 수당/차감 항목

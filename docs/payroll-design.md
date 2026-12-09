# 치료사 급여 관리 설계 (설계 문서)

작성: 2026-12-09 · 상태: 설계만 (코드·서버 변경 없음)

기준 문서: PRD v1.7 §4.5.1 치료사 급여 예외 엔진, §6.2 데이터 모델(`payroll_events`).

표기: **[확인]** PRD·공개 자료로 확인 · **[추정]** 근거 있는 추정 · **[미확인]** 근거 없음(오너 확인 필요)

---

## 1. 범위와 전제

- 급여는 "회기 수 × 단가"로 끝나지 않는다. 이 문서는 **출퇴근·회기·수납 데이터를 급여 원장으로 모아 정산하고, 예외를 근거와 함께 남기는 설계**까지다.
- **세금·4대보험·원천징수·퇴직금은 범위 밖**이다(법적 판단 필요). 이 문서는 연계 지점만 표시한다.
- 급여 계산 결과는 **원장이 확정**한다. 시스템은 후보 계산·근거 제시까지만 하고, 확정·지급은 사람이 한다.

## 2. 세 가지 시계의 연계

급여는 성격이 다른 세 데이터를 맞춰야 한다. 섞으면 반드시 틀어진다.

| 데이터 | 출처 | 쓰임 |
|---|---|---|
| **근무시간** | 예정 근무표(`staff_shifts`) + 실제 출퇴근(`work_attendance`) | 시급제 근무시간, 지각·조퇴·결근 판정 |
| **회기 실적** | `appointments`(예정·출결) + 승인 일지 | 회기당 단가, 취소·노쇼·보강 |
| **수납·정산** | `payments`·`voucher_approvals` | 급여 재원 확인, 귀속월·결제월 분리(PE-04) |

연계 규칙:
- **회기당 급여는 출결이 기준**이고, 일지 승인은 지급 조건이 될 수 있다(센터 정책). "회기 진행 + 일지 승인"일 때만 지급하는 설정을 허용한다 **[추정: 센터 관행 확인 필요]**.
- 시급제와 회기제가 섞이면 같은 사람에게 **두 원장을 따로** 둔다(겹쳐 계산 금지).
- 근무표 밖의 회기(대타·리퍼)는 근무표가 아니라 **회기 이벤트**로 잡는다(PE-03).

## 3. PRD §4.5.1 예외 엔진과의 연결

PRD 규칙을 그대로 구현 전제로 삼고, 각 규칙이 어느 데이터를 쓰는지 명시한다.

| 규칙 | 입력 | 출력(원장 행) | 근거 표기 |
|---|---|---|---|
| **PE-01** 당일 취소·노쇼 지급률 | `appointments.status`, 취소 시각, 회기 유형, 치료사별 정책 | `payroll_events.kind='cancel'\|'no_show'`, 지급률 스냅샷 | "당일취소 50% 1건 12,500원" |
| **PE-02** 취소 수당 후 보강 상계 | 취소 지급 행 + 보강 회기 | 보강 `makeup` 행 + **음수 상계 행**(`offset_of_event_id`) | "취소수당 상계 −12,500원(8/12 보강 완료)" |
| **PE-03** 리퍼·대타 귀속 | 바우처 결제의 제공인력 ID, 대타 이벤트 | `substitute`·`handover` 행, 귀속 치료사 | "대타(김○○→박○○) 귀속: 박○○" |
| **PE-04** 결제월·귀속월 분리 | `payments.paid_on`, 회기 완료일 | `pay_period`(결제월)와 `attribution_period`(귀속월) 분리 | 명세서 두 축 합계 |

원칙(PRD 그대로):
- 급여는 `appointments` 조인으로 즉석 계산하지 않고 **`payroll_events` 원장**에서 계산한다.
- 지급률·상계는 **`policy_snapshot`(jsonb)** 에 그 시점 값을 남긴다. 요율·지급률 변경은 **적용일이 있는 새 행**으로만 추가하고, 지난 정산은 바꾸지 않는다.
- 명세서만 보고 "왜 이 금액인지" 설명할 수 있어야 한다 → **산출 문장**을 행마다 생성한다.

## 4. 데이터 모델 (제안)

```sql
-- 예정 근무표: 누가 언제 근무 예정인가
CREATE TABLE staff_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  kind text NOT NULL DEFAULT 'regular' CHECK (kind IN ('regular','substitute','training','etc')),
  note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

-- 실제 출퇴근: 얼굴인식 단말·수동 보정
CREATE TABLE work_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  shift_id uuid REFERENCES staff_shifts(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('in','out')),
  occurred_at timestamptz NOT NULL,
  source text NOT NULL CHECK (source IN ('face_terminal','nfc','manual')),
  confidence numeric(4,3),            -- 얼굴인식 신뢰도(0~1), 수동이면 NULL
  device_id text,
  adjusted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  adjust_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 급여 원장 (PRD §6.2 확장)
CREATE TABLE payroll_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  appointment_id uuid,
  kind text NOT NULL CHECK (kind IN
    ('session','cancel','no_show','makeup','substitute','handover','hourly','adjustment')),
  pay_period date NOT NULL,            -- 결제월(PE-04)
  attribution_period date NOT NULL,    -- 귀속월(PE-04, 기본 마감 축)
  quantity numeric(6,2),               -- 회기 수 또는 시간
  unit_amount integer,
  settled_amount integer NOT NULL,     -- 실제 지급액(음수 가능: 상계)
  offset_of_event_id uuid REFERENCES payroll_events(id),
  policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  explanation text NOT NULL,           -- "당일취소 50% 1건 12,500원"
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (settled_amount <> 0 OR kind = 'adjustment')
);
CREATE UNIQUE INDEX payroll_events_offset_uq ON payroll_events (offset_of_event_id)
  WHERE offset_of_event_id IS NOT NULL;   -- 상계는 1회만

-- 급여 기간 마감
CREATE TABLE payroll_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period date NOT NULL,                -- YYYY-MM-01
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','review','closed')),
  closed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  closed_at timestamptz,
  note text,
  UNIQUE (tenant_id, period)
);

-- 기간 확정 시점의 지급 명세(스냅샷)
CREATE TABLE payroll_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period_id uuid NOT NULL REFERENCES payroll_periods(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  total_amount integer NOT NULL,
  breakdown jsonb NOT NULL,            -- kind별 합계·건수
  issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (period_id, staff_id)
);

-- 정정·이의
CREATE TABLE payroll_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  period_id uuid REFERENCES payroll_periods(id) ON DELETE SET NULL,
  event_id uuid REFERENCES payroll_events(id) ON DELETE SET NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  resolution text,
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
```

모든 표에 `tenant_id`와 **FORCE RLS**를 건다.

## 5. 급여 방식 가정 (미확인)

센터의 실제 급여 방식은 **오너 확인 전까지 미확정**이다. 설계는 세 가지를 모두 수용하도록 열어 둔다.

| 방식 | 원장 행 | 비고 |
|---|---|---|
| **시급** | `kind='hourly'`, `quantity=근무시간` | 실제 출퇴근과 근무표 차이를 어떻게 볼지 정책 필요 |
| **회기당 단가** | `kind='session'` 등 | 회기 유형·사업별 단가. 사업 프로필 단가와 별개인 **치료사 지급 단가** |
| **혼합** | 두 원장 병행 | 고정급(월급)은 `kind='adjustment'` 또는 별도 항목 |

**[미확인]** 실제 방식, 치료사별로 다른지, 취소·노쇼 지급률 기본값, 일지 승인 조건, 마감일(월말/익월 초), 지급일.

## 6. 4대보험·세금·원천징수 (범위 밖)

- 이 시스템은 **지급액 계산까지만** 한다. 원천징수·4대보험·소득세 신고는 하지 않는다.
- 연계 지점만 표시: `payroll_statements`에 `gross_amount`(총액)와 `external_deduction_note`(외부 공제 안내문) 필드를 두고, 실제 공제는 회계·세무 쪽에서 처리한 값을 **수기 입력**한다.
- 근로자성 판단(프리랜서/직원)은 법적 판단이므로 시스템이 결정하지 않는다 **[확인: 범위 밖]**.

## 7. 권한

- **원장(owner)**: 모든 치료사 급여·명세·정정·마감 권한. 급여 마감·재개는 원장만.
- **실장(manager)**: 마감 전 초안 조회·근무표 편집. 지급액 마감은 불가(설정으로 위임 가능 **[추정]**).
- **치료사(therapist)**: **본인 명세와 본인 회기·근무 이력만** 열람. 다른 치료사 금액은 보이지 않는다(RLS로 차단). 이의 제기 가능.
- **보호자(guardian)**: 접근 불가.
- 급여 관련 열람도 감사 로그에 남긴다(누가 언제 누구 명세를 봤는지).

## 8. 정정·이의 처리와 감사

- **정정**: 마감 전에는 원장이 이벤트를 수정할 수 있다(수정 이력 남김). 마감 후에는 **정정 행(`kind='adjustment'`)** 을 새로 추가하고 사유를 남긴다. 과거 행은 지우지 않는다.
- **이의**: 치료사가 명세·이벤트에 이의를 제기 → `payroll_disputes` 생성. 원장이 수용/기각하며, 수용 시 다음 기간 정정 행으로 반영.
- **감사**: 이벤트 생성·수정·마감·재개·명세 발행·열람을 `audit_logs`에 기록한다(기존 테이블 사용). 마감된 기간의 이벤트는 UPDATE 금지 트리거로 막는다.

## 9. 출퇴근 위조·누락 보완 (확장 1 연계)

확장 1의 얼굴인식 단말은 2D 카메라라 사진 위조가 가능하다. 다음을 설계에 넣는다.

- **다중 신호**: 얼굴인식 + NFC 카드(또는 PIN) 중 2개를 요구하는 옵션. 기본은 얼굴 1개, 대리 출퇴근 위험이 크면 2개.
- **생체 위조 저항**: 등록 시 여러 프레임·움직임(눈 깜빡임 등) 검사, 인식 실패 시 재시도 제한.
- **신뢰도 기록**: `confidence`를 저장하고, 임계값 미만은 **자동 확정하지 않고 확인 필요**로 표시.
- **누락 보완**: 출퇴근 기록이 없는 근무는 ① 근무표 기준 자동 후보 ② 본인 보정 요청 ③ 원장 승인 순으로 채운다. 보정은 `source='manual'`, `adjusted_by`, `adjust_reason` 필수.
- **이상 탐지**: 같은 시각 다중 인식, 비정상 시간대, 근무표 밖 인식은 목록으로 띄워 원장이 확인.
- **단말 장애 대비**: 네트워크 단절 시 로컬 큐에 저장 후 재전송. 서버는 `device_id`·`occurred_at`으로 중복 제거.

## 10. 화면(개요)

- **원장**: 기간 선택 → 치료사별 예상 급여(회기·시급·예외) → 근거 문장 펼치기 → 마감 → 명세 발행. 예외(취소·노쇼·상계·대타)는 별도 탭으로 모아 보여 준다.
- **치료사**: 내 명세(기간), 내 회기·취소·보강 이력, 이의 제기.
- **모바일 원장 홈**: "이번 달 급여 예상" 카드 1개(OWN-05와 연결), 상세는 PC.

## 11. 미확인·추정 목록

- **[미확인]** 급여 방식(시급/회기당/혼합), 치료사별 차이, 고정급 여부.
- **[미확인]** 취소·노쇼 지급률 기본값(0/50/100%/고정 대기수당)과 당일 취소의 기준 시각.
- **[미확인]** 일지 승인을 지급 조건으로 두는지.
- **[미확인]** 마감·지급일, 귀속월 기본값(PRD는 "기본: 귀속월").
- **[미확인]** 실장 위임 범위(마감까지 가능한지).
- **[추정]** 출퇴근-회기 시간 중복 계산 방식(회기 중 이동·대기 시간 처리).
- **[추정]** 보강 회기의 지급 단가가 원회기와 같은지.

## 12. 하지 않은 것

코드 구현, 서버 변경, 세무·4대보험 처리, 실제 급여 데이터 입력은 하지 않았다. 이 문서는 로컬 커밋만 한다(push 금지).

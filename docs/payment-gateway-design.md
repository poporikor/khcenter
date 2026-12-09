# PG 결제창 연동 설계 (설계 문서)

작성: 2026-12-09 · 상태: 설계만 (구현·계약·서버 변경 없음)

범위: 바우처로그의 **수납 기록**에 PG 결제를 붙이는 설계. 결제 자체는 PG(기준: 나이스페이)가 처리하고, 우리는 **결제 결과만 저장**한다. 카드번호·트랙데이터는 우리 시스템을 거치지 않는다.

표기: **[확인]** 공개 문서로 확인 · **[추정]** 일반 관행/경험에 근거, 미확인 · **[미확인]** 근거 없음

---

## 1. 전제와 범위

- 대상은 **비대면 결제창**(카드·간편결제·계좌이체·가상계좌)과 **현금영수증 발급**. 대면 IC/MSR 결제는 이 설계 범위가 아니다(기존 VAN 단말 사용).
- 전자바우처(SSIS) 승인은 별도 경로다. 이 문서는 **본인부담금·자비 수납**만 다룬다.
- 기존 `payments` 테이블(`db/migrations/010_service_profiles_vouchers_payments.sql`)은 **수납 사실**을 기록하고, PG 거래 상세는 별도 테이블에 둔다.

## 2. 결제 흐름

1. **수납 생성** — 직원이 아동·회기·금액·구분(`private`/`copay`)을 확정하고 `payments` 행을 `pending`으로 만든다. 이때 서버가 **주문번호(order_id)** 를 발급하고 금액을 서버에 고정한다(클라이언트 금액 신뢰 금지).
2. **결제창 호출** — 서버가 결제 세션을 만들고, 앱은 PG 결제창(JS SDK/리다이렉트)을 띄운다. 전달값: `clientId`(공개 키), `orderId`, `amount`, `goodsName`, `returnUrl`. **[확인]** 나이스페이 JS SDK `AUTHNICE.requestPay({...})` 형태.
3. **결과 수신** — 리다이렉트/콜백으로 `transactionId(tid)`·`orderId`·`amount`·`status`를 받는다. **이 값만으로 결제 완료 처리하지 않는다.**
4. **승인 검증(서버)** — 서버가 PG 조회/승인 API로 `tid`를 조회해 **금액·주문번호·상태**를 우리 DB와 대조한다. 불일치면 실패 처리하고 감사 로그를 남긴다. **[확인]** 나이스페이 REST API + 시크릿 키 Basic 인증 구조.
5. **저장** — 검증 통과 시 `payments`를 `paid`로, `payment_transactions`에 PG 거래를 기록하고 `payment_events`에 원본 응답을 남긴다. 모두 **한 트랜잭션**으로 커밋한다.
6. **화면 반영** — 수납 목록·원장 홈의 미수금이 갱신된다.

실패·취소·타임아웃: `pending`으로 남기고, 웹훅이나 재조회로 최종 상태를 확정한다. 사용자가 창을 닫아도 결제가 됐을 수 있으므로 **웹훅/조회가 진실의 원천**이다.

## 3. 데이터 모델 (제안)

기존 `payments`(테넌트·아동·사업·회기·월·구분·금액·수납일·수단·메모)에 아래를 더한다.

```sql
-- payments 확장: 상태와 주문번호
ALTER TABLE payments
  ADD COLUMN status text NOT NULL DEFAULT 'paid'
    CHECK (status IN ('pending','paid','partially_refunded','refunded','failed','cancelled')),
  ADD COLUMN order_id text,
  ADD COLUMN paid_at timestamptz;
CREATE UNIQUE INDEX payments_order_id_uq ON payments (tenant_id, order_id)
  WHERE order_id IS NOT NULL;

-- PG 거래: 카드번호 없음. tid와 금액·상태만.
CREATE TABLE payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('nicepay','tosspayments','inicis','portone')),
  tid text NOT NULL,                       -- PG 거래번호
  order_id text NOT NULL,
  method text NOT NULL,                    -- card | easy_pay | bank_transfer | vbank | cash_receipt
  amount integer NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('ready','approved','cancelled','partial_cancelled','failed')),
  approved_at timestamptz,
  card_name text,                          -- 발급사명 정도만(마스킹 불필요한 정보)
  receipt_url text,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,  -- PG 응답 원문(민감정보 제거 후)
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider, tid),
  FOREIGN KEY (payment_id, tenant_id) REFERENCES payments(id, tenant_id) ON DELETE CASCADE
);

-- 웹훅 멱등성: 같은 이벤트를 두 번 처리하지 않는다.
CREATE TABLE payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider text NOT NULL,
  event_id text NOT NULL,                  -- PG가 준 이벤트 식별자(없으면 tid+status+해시)
  tid text,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_id)
);

-- 취소·환불 이력(부분취소 포함)
CREATE TABLE payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES payment_transactions(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  reason text,
  status text NOT NULL CHECK (status IN ('requested','done','failed')),
  pg_refund_id text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

원칙:
- **카드번호·유효기간·CVC·트랙데이터는 어떤 테이블에도 두지 않는다.**
- `raw`에는 PG 응답에서 카드 상세를 제거한 뒤 저장한다(마스킹 유틸을 통과).
- `payments.amount`는 수납 원장의 권위 값이고, PG 금액과 반드시 대조한다.

## 4. 취소·부분취소·환불

- 전액 취소: `tid`로 취소 요청 → 성공 시 `payment_transactions.status='cancelled'`, `payments.status='refunded'`, `payment_refunds` 기록.
- 부분 취소: 누적 취소액 ≤ 결제액을 DB 제약과 서버 검증으로 보장. `payments.status='partially_refunded'`.
- 환불은 **원거래 취소**가 원칙. 계좌 환불이 필요하면 PG 부가서비스(나이스페이 자금이체) 별도 절차 **[확인: 요금표에 자금이체 항목 있음]**.
- 취소도 멱등: 같은 `refund_request_id`로 두 번 호출해도 한 번만 반영.

## 5. 웹훅: 서명·금액 재검증·멱등성

1. **서명 검증** — PG가 제공하는 서명/시크릿 검증을 통과하지 못한 요청은 401로 버리고 저장하지 않는다.
2. **금액 재검증** — 웹훅 본문의 금액을 `payments.amount`와 비교. 불일치면 `failed`가 아니라 **검토 필요** 상태로 두고 감사 로그를 남긴다.
3. **멱등성** — `payment_events(provider, event_id)` UNIQUE로 중복을 차단. 처리 전 `processed_at IS NULL` 확인, 처리 후 갱신.
4. **응답** — 처리 성공 시 200을 빠르게 반환하고, 무거운 작업은 큐로 넘긴다(기존 `worker/index.mjs` 활용).
5. 웹훅이 유실되면 **재조회 배치**(예: 10분 주기로 `pending` 재확인)가 안전망이다.

## 6. 정산 대사

- 매일 PG 정산 파일/API의 거래 목록과 `payment_transactions`를 대조한다: 일치/금액 불일치/PG에만 있음/우리에만 있음.
- 정산 금액 = 승인 합계 − 취소 합계 − 수수료. 수수료는 PG 정산 내역을 그대로 기록하고 우리가 재계산하지 않는다.
- 대사 결과는 `settlement_checks`(일자·PG·총액·불일치 건수)로 남기고, 불일치는 원장 화면에 표시한다. **[추정]** 나이스페이 정산·대사 API 제공(매뉴얼에 "정산·대사" 항목 확인).

## 7. 현금영수증

- 현금·계좌이체 수납에 대해 **현금영수증 발급**(소득공제/지출증빙)을 PG API로 요청한다. **[확인]** 나이스페이 매뉴얼에 "현금영수증" API 있음.
- 발급 결과의 `receipt_url`/승인번호를 `payment_transactions`에 저장하고 수납 화면에서 다시 열람·취소할 수 있게 한다.
- 발급 실패는 수납 실패가 아니다. 별도 상태로 남기고 재발급을 허용한다.

## 8. RLS 테넌트 격리

- 새 테이블 모두 `tenant_id`를 두고 **FORCE RLS**를 건다. 정책은 기존 테이블과 같은 형태(앱 역할은 `tenant_id = current_setting('app.tenant_id')::uuid`).
- 교차 테넌트 참조 차단: `payment_transactions(payment_id, tenant_id)` 복합 FK, `payment_refunds(transaction_id)` 조인 시 테넌트 확인.
- 웹훅 처리는 **테넌트를 모르는 상태**에서 들어온다 → 서명 검증 후 `order_id`로 테넌트를 찾아 컨텍스트를 세팅한 뒤에만 쓰기. 이 경로는 전용 DB 역할을 쓰고, 실패 시 아무것도 쓰지 않는다.
- 정산 대사 배치는 테넌트별로 반복 실행한다(전체 조회 금지).

## 9. 키·시크릿 관리

- `clientId`(공개)만 앱에 넣는다. **시크릿 키는 서버 환경변수**(`/etc/voucherlog/voucherlog.env`, root 600)에만 둔다.
- 채널·문서·커밋에 키를 쓰지 않는다. 로그에도 남기지 않는다(마스킹).
- 키 회전 시 이중 키 기간을 두고 교체한다.
- 웹훅 서명 시크릿은 PG 콘솔에서 발급받아 같은 파일에 보관한다.

## 10. 전자바우처 승인과의 분리 UX

- 수납 화면에서 **두 흐름을 시각적으로 분리**한다:
  - `전자바우처 승인` — SSIS에서 처리(우리는 결과만 기록). 버튼은 SSIS 안내/링크.
  - `본인부담·자비 수납` — PG 결제창 호출.
- 한 수납 건이 두 흐름을 함께 가질 수 있다(바우처 승인 + 본인부담 카드). 이때 화면은 두 줄로 나눠 보여 주고, 합계는 별도 표기한다.
- 바우처 승인 상태(`approved`/`not_approved`)를 `payments`와 분리해 저장해, PG 결제 성공이 바우처 승인을 대신하지 않게 한다.

## 11. 테스트 샌드박스 계획

- 나이스페이 **샌드박스/테스트 상점아이디**로 진행 **[확인: 매뉴얼에 샌드박스·웹로그 항목]**.
- 시나리오: 정상 승인 / 사용자 취소 / 승인 후 창 닫기 / 위변조 금액 / 중복 웹훅 / 부분취소 2회 / 전액취소 / 현금영수증 발급·취소 / 정산 대사 불일치.
- 테스트 카드·계좌는 PG가 제공하는 테스트 수단만 쓴다. 실카드 금지.
- 자동화: `test/payments.test.mjs`(DB 제약·멱등성), 웹훅은 서명 검증 단위 테스트 + 로컬 재생.

## 12. PG 비교 (나이스페이 기준)

| 항목 | 나이스페이 | 토스페이먼츠 | KG이니시스 | 포트원(구 아임포트) |
|---|---|---|---|---|
| 성격 | PG | PG | PG | 여러 PG를 묶는 결제 연동 서비스 |
| 결제창·카드 | 제공 **[확인]** | 제공 **[추정]** | 제공 **[추정]** | 제공 **[추정]** |
| 간편결제 | 제공 **[확인]** | 제공 **[추정]** | 제공 **[추정]** | 제공 **[추정]** |
| 현금영수증 | 제공 **[확인]** | **[미확인]** | **[미확인]** | **[추정: PG 위임]** |
| 빌링(정기) | 제공 **[확인]** | **[추정]** | **[추정]** | **[추정]** |
| 정산·대사 API | 제공 **[확인]** | **[미확인]** | **[미확인]** | **[추정]** |
| 공개 요금 | 카드 3.20%/2.90%, 정산 5일/3일 **[확인]** | **[미확인]** | **[미확인]** | PG별 상이 **[추정]** |
| 계약 난이도 | 온라인 신청·전자계약 **[확인]** | **[추정]** | **[추정]** | 여러 PG 계약 필요 **[추정]** |

- 나이스페이를 기준으로 잡은 이유: 공개 문서·요금표가 가장 명확했고, 현금영수증·정산 항목이 매뉴얼에 드러나 있다.
- 토스페이먼츠·KG이니시스·포트원은 **문서를 열어 확인하지 않았으므로** 비교표 값은 추정이다. 실제 도입 전 각사 문서로 재확인해야 한다.

## 13. 바우처 수납 관리 (승인 결과 관리)

전제(오너 확정): 센터에는 **전자바우처 전용 결제 단말기 K-1000**(나이스정보통신·광우정보통신 제조)이 이미 있다. 승인번호 형식과 통신·연동 사양은 공개 정보로 확인하지 못했으므로 **[미확인]** 으로 열어 둔다. 바우처 승인은 그 단말기·SSIS에서 하고, 바우처로그는 **승인 결과를 받아 회기·수납과 매칭하는 관리 시스템**이다. 바우처로그가 승인을 대신하지 않는다.

### 13.0 K-1000 단말기 전제 (공개 자료 확인 결과)

- **모델**: K-1000. 제조·공급은 나이스정보통신·광우정보통신. **[확인: 오너]**
- **공개 사양**: 통신 방식, 영수증·거래내역 출력 방식, 연동 포트(시리얼/USB/이더넷)에 대한 공개 문서를 찾지 못했다. **[미확인]**
- **추정**: 전자바우처 승인 단말은 보통 ① 카드 리더 ② 내장 또는 연결 프린터 ③ 유선/무선 통신을 갖추고, 승인 결과에 **승인번호·승인일시·금액**을 남긴다. 다만 K-1000의 실제 포트 구성과 출력 형식은 확인하지 못했다.
- **설계에 미치는 영향**: 승인번호 형식을 모르므로 스키마에서 `approval_no`를 **자유 문자열**로 두고, 형식 검증은 하지 않는다. 유일성은 `(tenant_id, approval_no)`로만 보장한다. 형식이 확인되면 검증 규칙과 정규화(하이픈·공백 제거)를 추가한다.
- **내역 확보 경로**: 단말기 자체 출력(영수증) 외에 SSIS 제공기관 시스템에서 내려받는 방법을 1차로 본다. 형식은 오너가 추후 전달 예정이라 **[미확인]**.

### 13.1 승인 결과 입력 방식 비교

| 방식 | 입력 | 장점 | 단점·리스크 |
|---|---|---|---|
| 수기 입력 | 승인번호·금액·일시·아동 | 즉시, 추가 인프라 없음 | 오타·누락, 건수 많으면 느림 |
| 영수증 사진 | 단말기 영수증 촬영 → OCR → 사람 확인 | 증빙 보관, 수기보다 빠름 | OCR 오인식, 확인 단계 필요, 민감정보 마스킹 |
| SSIS 거래내역 업로드 | 제공기관 시스템에서 받은 엑셀/CSV 업로드 → 자동 매칭 | 대량·정확, 월 대사에 적합 | **파일 형식 미확인**, 컬럼 매핑 필요, 내려받기 주기 확인 필요 |
| 공식 연동(API) | SSIS와 직접 연동 | 자동·실시간 | **가능 여부 미확인**. 사회보장정보원 제공기관 시스템에 공개 API가 있다는 근거를 찾지 못했다. |

권장: **업로드를 1차**, **수기 입력을 보조**, **영수증 사진을 증빙**. 셋을 같은 `voucher_approvals`에 적재하고, 업로드 → 수기 순으로 신뢰한다. 같은 승인번호가 두 경로로 들어오면 중복으로 처리한다.

### 13.2 데이터 모델

```sql
CREATE TABLE voucher_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  approval_no text NOT NULL,                -- 단말기/SSIS 승인번호
  approved_at timestamptz NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  voucher_kind text NOT NULL,               -- 6종 중 하나(사업 프로필에서 조회)
  source text NOT NULL CHECK (source IN ('manual','receipt_ocr','ssis_upload','api')),
  client_id uuid,                           -- 매칭 후 채움
  appointment_id uuid,                      -- 매칭 후 채움
  payment_id uuid,                          -- 수납 행과 매칭
  status text NOT NULL DEFAULT 'unmatched'
    CHECK (status IN ('unmatched','matched','duplicate','mismatch','cancelled')),
  reference_file text,                      -- 업로드 파일·영수증 경로
  memo text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, approval_no)
);
```

- `approval_no`는 **테넌트 안에서 유일**하게 잡아 중복 입력을 막는다.
- 매칭 전에는 `client_id`·`appointment_id`가 비어 있고, 매칭 후 채운다. 취소·재승인은 행을 지우지 않고 `status`로 남긴다(감사 추적).

### 13.3 매칭 규칙

우선순위: **승인번호가 이미 연결된 행 → 아동+일시+금액 완전 일치 → 아동+일시(금액만 다름) → 수동 매칭**.

- 회기(`appointments`)·아동(`clients`)·바우처 종류(사업 프로필 6종, 회당 정산)를 기준으로 잡는다.
- 금액은 `service_profile_versions.unit_price`(그 회기 시점의 적용 버전)와 비교한다. 과거 회기는 그때 유효했던 버전으로만 본다.
- 자동 매칭은 **한 건이 정확히 하나의 회기에만** 붙을 때만 확정한다. 후보가 둘 이상이면 `unmatched`로 두고 사람이 고른다.

예외 처리:
• **미매칭**: 후보 없음/여러 개. 원장 화면에 "확인 필요"로 모아 보여 주고, 회기를 골라 수동 매칭.
• **중복**: 같은 `approval_no` 재입력 → `duplicate`, 기존 건 유지. 업로드 파일 자체가 같은 경우 파일 해시로 차단.
• **금액 불일치**: 승인금액 ≠ 회기 단가·분납 합계 → `mismatch`, 저장은 하되 수납 확정은 보류.
• **시점 불일치**: 승인일이 회기일과 크게 다르면(예: 다음 달) 경고만 하고 막지 않는다. 센터 관행 확인 필요.

### 13.4 취소·재승인·월 정산 대사

- **취소**: 승인 취소는 `status='cancelled'`로 바꾸고 연결된 수납·잔여 회기를 되돌린다. 행 삭제 금지.
- **재승인**: 취소 후 새 승인번호로 다시 승인 → 새 행. 이전 행과 `memo`로 연결해 이력을 남긴다.
- **월 정산 대사**: SSIS 월 정산 내역과 `voucher_approvals`를 대조한다. ① 승인 합계 ② 건수 ③ 아동별 합계를 비교하고, 불일치는 목록으로 낸다. 바우처 잔여(`voucher_accounts.remaining_sessions`)도 함께 검산한다.
- 잔여 회기 계산은 승인 확정 시 차감, 취소 시 복원. 수동 조정은 감사 로그와 함께만 허용한다(기존 `audit_logs` 사용).

### 13.5 주민번호 미저장·보호자 공개 범위와의 정합

- 승인번호·금액·일시·아동 내부번호만 저장한다. **주민등록번호는 저장하지 않는다**(PRD 원칙). 영수증 사진은 OCR 후 **주민번호·카드번호 영역을 마스킹**한 사본만 보관하고, 원본은 보관하지 않거나 짧은 보존 기간 후 파기한다.
- 보호자에게는 **치료사가 공유/확정한 일지**만 공개한다(기존 규칙). 바우처 승인·수납 내역은 원칙적으로 보호자 화면에 노출하지 않고, 필요하면 "결제 완료/미납" 여부만 보여 준다. 승인번호·금액 상세는 직원 전용.
- `voucher_approvals`에도 FORCE RLS와 `tenant_id` 정책을 건다.

### 13.6 카드(PG)와 바우처를 한 화면에서 구분

수납 화면은 한 건에 여러 결제 줄을 가질 수 있게 한다.

```
[수납] 김하늘 · 2026-12-09 10:00 회기
 ├ 바우처   승인 1건, 32,000원  (전용 단말기/SSIS)   상태: 승인됨
 ├ 본인부담 카드  12,000원      (PG 결제창)          상태: 결제완료
 └ 합계 44,000원 / 미수 0원
```

- **바우처 줄**: 승인번호·승인일시·매칭된 회기를 보여 주고, "승인 입력"·"업로드" 버튼.
- **카드 줄**: PG 결제 상태·수단·취소 버튼.
- 두 줄은 **색·아이콘·라벨로 구분**하고, 합계는 별도 계산한다. 바우처 승인 성공이 카드 결제를 대신하지 않고, 그 반대도 아니다.
- 원장 홈 요약: `바우처 승인 대기`, `미매칭 승인`, `카드 미수`를 각각 분리 표시.

## 14. 미확인·추정 목록

- **[추정]** 나이스페이 REST 엔드포인트 경로·필드명. 샌드박스에서 확정해야 한다.
- **[미확인]** 웹훅 서명 방식(헤더명·알고리즘)과 재전송 정책.
- **[미확인]** 정산 파일 제공 형식(API/파일/이메일).
- **[추정]** 부분취소 가능 횟수·최소금액 제한.
- **[미확인]** 가맹점 심사 요건(업종·서류·보증보험 한도)과 실제 수수료 협의 결과.
- **[미확인]** 토스페이먼츠·KG이니시스·포트원 세부 기능·요금.
- **[미확인]** K-1000(나이스정보통신·광우정보통신)의 공개 사양(통신 방식·영수증/내역 출력·연동 포트)과 승인번호 형식. 공개 자료를 찾지 못했다.
- **[미확인]** SSIS 거래내역 파일 형식·주기(오너가 추후 전달 예정).
- **[미확인]** SSIS 제공기관 시스템에서 내려받는 거래내역 파일 형식(엑셀/CSV 컬럼)과 내려받기 경로.
- **[미확인]** SSIS 공식 연동(API) 가능 여부 — 근거를 찾지 못했다.

## 15. 하지 않은 것

가맹점 신청·계약·유료 이용·코드 구현·서버 변경은 하지 않았다. 바우처 승인 연동(SSIS API)도 구현하지 않았다. 이 문서는 로컬 커밋만 한다(push 금지).

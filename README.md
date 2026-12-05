# 경희언어심리지원센터 운영 MVP — 공통 골격

Next.js(App Router) + TypeScript + Tailwind + shadcn 스타일 컴포넌트, PostgreSQL RLS 기반 멀티테넌트 골격입니다. 실제 아동 데이터가 아닌 가짜 시드만 사용합니다.

## 로컬 실행

전제: Node.js 20.9+ (개발기 Node 26), PostgreSQL 16 로컬 인스턴스.

```bash
npm install
cp .env.example .env.local   # AUTH_SECRET을 임의의 32바이트 hex로 채웁니다.
npm run db:setup             # khcenter_app 역할/khcenter_mvp DB 생성, 마이그레이션, 시드
npm run dev                  # http://localhost:3000
```

`db:setup`은 로컬 `postgres/postgres` 관리자 계정을 기본값으로 사용합니다. 다르면 `ADMIN_DATABASE_URL`을 바꾸세요. `.env.local`은 커밋하지 않습니다.

### 데모 계정 (모두 가짜 데이터)

| 역할 | 이메일 | 비밀번호 |
| --- | --- | --- |
| 원장 | owner@khcenter.test | Owner1234! |
| 실장 | manager@khcenter.test | Manager1234! |
| 치료사 | therapist@khcenter.test | Therapist1234! |
| 보호자 | guardian@khcenter.test | Guardian1234! |

## 명령

| 명령 | 내용 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run build` | 프로덕션 빌드 |
| `npm test` | RLS 격리·쓰기 거부·보호자 범위·일지 버전·입력 검증 회귀 테스트 (Postgres 필요) |
| `npm run check:tokens` | Sage Ivory 외 기본 gray/slate 클래스 차단 검사 |
| `npm run worker` | pg-boss `notification-outbox` 최소 워커 (로그만, 실제 발송 없음) |
| `npm run screenshot` | Chrome CDP로 로그인·등록→수정→보호자 연결→검색·일지·보호자 화면 확인 및 캡처 |

## 구현 범위

- 넷 역할(owner/manager/therapist/guardian) 로그인, HMAC 서명 세션 쿠키, scrypt 비밀번호 해시. 역할의 유일한 출처는 `tenant_members.role`이며 RLS도 이 테이블을 읽습니다.
- 아동(`clients`)·보호자(`guardians`) N:M(`client_guardians`)과 역할 플래그
- 원장/실장 아동·보호자 등록·수정, 보호자 연결과 법정대리인/결제/알림/서명/리포트 역할 지정. 서버 액션과 RLS가 치료사·보호자의 쓰기를 거부
- 아동 목록 이름·보호자 이름·보호자 연락처 검색, 20명 단위 페이지 나눔. 시드에 가짜 아동 200명(보호자 120명, N:M 연결 포함)
- 입력값은 서버에서 검증(이름·생년월일·관계·연락처·이메일·길이). 주민등록번호 등 고유식별정보 필드는 받지 않음
- 일정(`appointments`), 회기 일지(`session_notes`: jsonb 6필드 `domain/goal/activity/child_response/evaluation/next_plan`, `goal_scores` jsonb, status `draft|review|approved`) + 수정 시 이전 버전을 남기는 DB 트리거(`session_note_revisions`)
- 원장/실장/치료사 대시보드: 오늘 일정·진행률·미작성 일지, 치료사는 본인 담당 범위
- 보호자: 연결된 아동과 그 일정만 조회
- 모든 업무 테이블 `tenant_id` + RLS. 교차 테넌트 쓰기는 DB가 거부
- `notification_outbox` 최소 테이블, pg-boss 별도 워커 엔트리
- PWA manifest·service worker·아이콘(설치 가능, 오프라인 쓰기 없음)
- Sage Ivory 토큰과 WCAG AA 대비를 고려한 화면

## 의도적으로 뺀 것 (다음 마일스톤)

- 음성/AI, hwpx/PDF 서식, 전자계약, 문자·알림톡 실제 발송, 정산·급여, 예약 인박스
- 감사로그 테이블, 사업 프로필(`service_types`)·등급·잔여 횟수, 예약 전환 파이프라인
- 오프라인 쓰기 큐

## 데이터 격리 검증

`npm test`가 다음을 실제 앱 역할(`khcenter_app`)로 검사합니다.

- 테넌트 A 원장이 테넌트 B 아동·일정을 0건으로 조회
- 테넌트 A 세션에서 테넌트 B 행 INSERT 시 RLS `WITH CHECK` 거부(42501)
- 치료사는 본인 담당 아동/일정/일지만 조회
- 치료사·보호자는 아동·보호자·연결 INSERT가 RLS `WITH CHECK`로 거부되고 UPDATE는 0행
- 보호자는 `client_guardians`가 유효하고 `can_view_report=true`인 아동만, 승인된 일지만 조회
- 세션에 조작된 `app.role`을 넣어도 `tenant_members.role` 기준으로만 권한이 결정
- 일지 본문은 6키 jsonb만 허용하고, 승인 일지에 6키가 없으면 DB CHECK가 거부
- 일지 UPDATE 시 버전 증가와 이전 버전 보존

브라우저 확인 캡처: `docs/screenshots/` (데스크톱과 390px 모바일의 로그인·대시보드·아동 목록/등록/수정·보호자 연결·검색·일정·일지/버전, 치료사/보호자 권한).

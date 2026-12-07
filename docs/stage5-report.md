# 5단계 구현 보고 (사업 프로필·바우처 잔여·수납·원장 모바일 홈)

## 범위
- 사업 프로필 6종: 기존 시드 사업에 기본 버전 행을 채우고, 화면에서 사업 추가·복제와 새 버전 저장을 지원.
- 버전은 적용일이 있는 새 행으로만 추가. DB 권한상 앱 역할은 수정·삭제 불가.
- 아동별 바우처: 활성 사업별 등급·이용 기간·월/학기 한도·잔여 수기 등록, 차감, 소멸 임박 표시, 감사로그.
- 수납: 자비·본인부담을 회기/월 단위로 입력하고 예상 수입·수납·미수금 간이 집계.
- 원장 모바일 홈(390px): 오늘 회기 진행률, 미작성 일지, 미수금, 예상 수입, 잔여 부족 아동, 회기/일지/수납 바로가기.
- 일지 화면: `/notes`에서 최근/미작성 일지 확인.

## 주요 파일
- `db/migrations/010_service_profiles_vouchers_payments.sql`
- `scripts/seed.mjs`, `scripts/verify-stage5.mjs`
- `src/app/(app)/services/*`, `src/app/(app)/clients/[id]/voucher/*`, `src/app/(app)/payments/*`, `src/app/(app)/notes/page.tsx`
- `src/lib/service-profile-rules.ts`, `service-profiles.ts`, `voucher-rules.ts`, `voucher.ts`, `billing-rules.ts`, `billing.ts`, `audit.ts`
- `src/components/service-badge.tsx`, `src/components/app-nav.tsx`, `src/app/(app)/page.tsx`
- 테스트: `test/service-profile.test.mjs`, `test/billing.test.mjs`, `test/voucher.test.mjs`, `test/stage5-db.test.mjs`

## 검증 결과
- `npm test`: 34건 통과, 0 실패 (신규 12건 포함)
- `npm run typecheck`: 통과
- `npm run lint`: 0 오류, 1 경고(기존 `scripts/capture-note-sheet.mjs` 미사용 import)
- `npm run check:tokens`: 통과
- `npm run build`: 통과 (기존 오디오 route의 Turbopack 파일 추적 경고 5건)
- `npm run verify:stage5`: 통과
- `npm run verify:services`: 통과 (기존 검증 스크립트에 상태 메시지 대기 추가)
- `npm run db:migrate`, `npm run db:seed`: 통과

## 스크린샷
- `docs/screenshots/stage5/01-service-profiles-1440.png`, `01-service-profiles-390.png`
- `docs/screenshots/stage5/02-client-voucher-1440.png`, `02-client-voucher-390.png`
- `docs/screenshots/stage5/03-payments-1440.png`, `03-payments-390.png`
- `docs/screenshots/stage5/04-owner-home-1440.png`, `04-owner-home-390.png`

## 남은 이슈 / 대기
- PRD v1.7 원문이 저장소에 없어 §4.9.5는 기존 `biz-*` 6색 토큰을 그대로 사용했고, 세부 수치는 기존 시드/합리적 기본값으로 두었다. 센터 회신 시 값만 새 버전으로 교체하면 된다.
- 센터 확인 질문 8가지, Web Speech 안내, hwpx 센터 서식, M2 정산/급여, 전자 동의서, 예약 문자, 네이버 예약 인박스, 보호자 리포트, 감사 방어 가드, 일지 로컬 초안은 의도적으로 대기 상태다.
- 원격 push·배포·외부 API·클라우드 DB는 사용하지 않았다. `kilo.json`은 `.gitignore`에 추가했다.

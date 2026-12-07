# 5단계 마무리 보완 보고 (앱 이름·i18n 준비)

## 1) 앱 이름 `바우처로그 (VoucherLog)`
- 공식명 상수: `src/lib/app.ts` (`APP_NAME`, `APP_NAME_EN`, `APP_FULL_NAME`, `APP_DESCRIPTION`).
- 루트 metadata title/template/description/openGraph/appleWebApp: `src/app/layout.tsx`.
- PWA manifest name/short_name/description: `src/app/manifest.ts`.
- 앱 헤더: 기존 센터 로고(테넌트명 `경희언어심리지원센터`)는 그대로 두고 `바우처로그 / VOUCHERLOG` 워드마크를 함께 표시.
- 로그인 화면: 센터 로고 아래 `바우처로그 (VoucherLog)` 표시.
- 검증 스크립트가 title·header·manifest에 앱 이름이 있고 header 브랜드 alt에 테넌트명이 남아 있는지 확인.

## 2) i18n 키/사전 구조
- `src/lib/i18n/ko.ts`: 타입 `Messages`와 한국어 기본 사전.
- `src/lib/i18n/en.ts`, `ja.ts`, `vi.ts`, `tl.ts`: 동일 키 구조. 실제 번역 전이라 한국어 값을 그대로 둠.
- `src/lib/i18n/index.ts`: `Locale`, `locales`, `defaultLocale`, `getMessages(locale)`, `formatMessage(template, values)`.
- 5단계 새 화면(사업 프로필, 바우처 잔여, 수납, 일지, 원장 모바일 홈, 신규 nav 라벨)의 JSX 텍스트를 사전 키로 이동.
- 화면에 표시되는 검증 오류는 규칙에서 키를 반환하고 서버 액션에서 사전 값으로 변환하도록 정리.
- 언어 선택 UI는 넣지 않음. 기존 화면 전체 이전은 하지 않음.

## 검증
- `npm test`: 37건 통과, 0 실패 (i18n 키 구조/보간 테스트 3건 추가)
- `npm run typecheck`: 통과
- `npm run lint`: 0 오류, 1 경고(기존 `scripts/capture-note-sheet.mjs` 미사용 import)
- `npm run check:tokens`: 통과
- `npm run build`: 통과 (기존 오디오 route Turbopack 경고 5건)
- `npm run verify:stage5`: 통과, 1440/390 스크린샷 재생성
- `npm run verify:services`: 통과

## 스크린샷
`docs/screenshots/stage5/` 아래 01~04의 1440·390 파일을 갱신했다.

## 남은 이슈
- en/ja/vi/tl 값은 아직 한국어 원문이다. 실제 번역과 언어 선택 UI는 다음 단계다.
- 기존 화면(로그인·아동·일정·일지 상세 등)은 이번에 i18n으로 옮기지 않았다.
- 원격 push·배포는 하지 않았다.

# 브라우저 시험 보고 (음성·재생·일정·접근성)

환경: Chrome 158 headless, 별도 포트 3300(개발 서버, 시험 후 종료). 스크린샷: `docs/screenshots/browser-qa/` (1440·390).

- 마이크는 **가짜**(`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-audio-capture=<한국어 TTS wav>`).
- Web Speech: 객체는 있고 `start`·`audiostart`까지 가지만 이 환경에서 변환 결과(`result`)가 나오지 않았다. headless는 `no-speech`로 끝나고, 창이 있는 Chrome은 `speechstart`까지 감지한 뒤 결과 없이 종료. 그래서 앱은 예시(더미) 변환(`model=mock`)으로 대체됐다. 실제 한국어 인식 성공은 확인하지 못했다(원인은 인식 서비스 접근 불가로 추정, 확인 못 함).
- 통과: 녹음→변환(mock 대체)→원문·오디오 보관→활동 칸 붙이기→임시저장 / 마이크 거부→직접 입력→보관 / 재생(담당 치료사·원장·실장 200, 다른 치료사 404, 보호자 403) / 반복 일정 "이 회기만" 수정(시리즈에서 분리), "이 회기부터 전체" 수정, 이 회기만 취소, 보강(사업·길이 상속), 중복 보강 차단.
- axe-core(wcag2a/aa·2.1·2.2aa·best-practice): 38개 화면×너비 위반 0건.
- Lighthouse(개발 서버, 로그인 상태, 4개 화면): 접근성·권장사항·SEO 모두 100. 성능은 개발 서버라 참고용(모바일 51–65, 데스크톱 75–82). 실패 항목은 개발 빌드의 `valid-source-maps` 뿐.
- 재생은 Range 미지원(전체 응답, 10MB 이하). 새로 녹음한 직후엔 새로고침해야 재생 목록에 나온다.

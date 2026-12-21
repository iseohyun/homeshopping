# Common GUI 동기화 기록

> 원본: https://iseohyun.com/#/sh-standard/webapp-common-gui/rules/changes.md
> 이 파일은 `common-gui-sync` 절차가 고친다. 「확인한 판」 뒤에 나온 항목만 다음에 묻는다.

- 확인한 판: v0.7.0 (2026-12-21)
- 화면 틀: 씀
- 계열: 없음

## 이 앱이 표준과 다르게 한 것

| 항목 | 이 앱 | 까닭 |
| :--- | :--- | :--- |
| 헤더 바탕 · 패널 바탕 | 헤더는 가라앉은 면(`--sunken`), 패널은 표면(`--surface`) — 표준 틀은 헤더 표면 · 패널 가라앉은 면 | 이 앱이 처음부터 쓴 모양 |
| 헤더 메뉴 단추 | 세 칸 모두 둠(전체 · 반쪽은 패널 여닫기, 모바일은 서랍) | 패널 머리에도 닫기 단추가 있음 |

## Common 항목

| 항목 ID | 판 | 결정 | 날짜 | 메모 |
| :--- | :--- | :--- | :--- | :--- |
| series | v0.7.0 | 해당 없음 | 2026-12-21 | 계열을 따르지 않음 |
| screen-axis | v0.7.0 | 적용 | 2026-12-21 | `hooks/useAxis.ts`(600 · 1280). 패널 상태를 칸마다 따로(전체 열림 · 반쪽 덮는 패널 처음 닫힘 · 모바일 서랍), 칸이 바뀌면 덮는 패널 · 서랍을 닫음. 960 · 560 경계는 600으로 |
| shared-files | v0.7.0 | 적용 | 2026-12-21 | `src/styles/`에 shell.css · theme-icon.css(v0.7.0) · icon-roles.json 복사, `main.tsx`가 tokens → shell → theme-icon → app 차례로. 틀은 cg- 클래스(앱 클래스와 함께), app.css에는 덧칠만 |
| icon-roles | v0.7.0 | 적용 | 2026-12-21 | 로그인 · 설정 단추 없음(헤더 화면별 설정만). `icon-roles.json`만 받음 |
| check-app | v0.7.0 | 적용 | 2026-12-21 | 동기화 때 `check-app.mjs`로 확인 |
| rail-icon-only | v0.6.7 | 적용 | 2026-12-21 | 이미 아이콘만(`title` · `aria-label`) |
| docs-standard | v0.6.6 | 적용 | 2026-12-19 | `docs/spec/` 및 `docs/IMPLEMENTATION_STATUS.md` 구조 적용 |
| theme-icon | v0.6.5 | 적용 | 2026-12-19 | `theme-icon.css` 복사, 화면별 설정·전체 설정 테마 아이콘 11종 적용 |
| toast | v0.6.5 | 적용 | 2026-12-19 | 헤더 오른쪽 아래 토스트 구현 |
| narrow-no-box | v0.6.5 | 적용 | 2026-12-19 | 960px 이하 카드 테두리·여백 걷기 적용 |

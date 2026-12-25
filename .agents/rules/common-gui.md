# Common GUI 동기화 기록

> 원본: https://iseohyun.com/#/sh-standard/webapp-common-gui/rules/changes.md
> 이 파일은 `common-gui-sync` 절차가 고친다. 「확인한 판」 뒤에 나온 항목만 다음에 묻는다.

- 확인한 판: v0.8.0 (2026-12-24)
- 화면 틀: 씀
- 계열: 없음

## 이 앱이 표준과 다르게 한 것

- 없음 (v0.8.0 동기화로 기존 헤더/패널 바탕 예외 및 601px 이상 햄버거 예외를 모두 표준에 맞춤)

## Common 항목

| 항목 ID | 판 | 결정 | 날짜 | 메모 |
| :--- | :--- | :--- | :--- | :--- |
| year-holiday-bottom-bar-default | 다음 판(미정) | 적용 | 2026-12-25 | 잔디 상단·전체 설정에 `오늘표시`(기본 켜짐, `outline: 2px solid var(--alert)`) · `휴일 글자`(기본 켜짐, `3·1절`=`31`, 대체공휴일 본래 첫 글자) · `휴일 모양`(`아래변` 기본 / `정사각형` 선택, `휴일표시` 해제 시 비활성화) 동기화 적용 |
| loading-stage-typing-and-logo | 다음 판(미정) | 적용 | 2026-12-25 | `LoadingStage.tsx` 구현: 화면 정중앙 홈쇼핑 TV/신호 애니메이션 로고 + 완성 길이 사전 확보(`visibility: hidden` ghost) 좌→우 타이핑 멘트(지우기 없이 1.6초 대기 후 다음 문구 시작, `prefers-reduced-motion` 대응) |
| css-gzip-budget-and-surface-header | v0.8.0 | 적용 | 2026-12-24 | `tokens.css`(v0.6.5) · `shell.css`(v0.7.3) · `theme-icon.css`(v0.7.1) · `assets/icons.svg`(v0.7.1) 동기화, 헤더 `--surface` · 패널 `--sunken` 표준화, `theme-color` 동적 동기화, `768px` 비표준 경계 `600px`로 통일 |
| bottom-sheet-and-dialog | v0.8.0 | 적용 | 2026-12-24 | `window.confirm`/`alert`/`prompt` 미사용, LIFO `Esc` 닫기(검색어 → 서랍 → 고정해제 패널) 적용 |
| install-button-opt-in-and-device-wipe | v0.8.0 | 해당 없음 | 2026-12-24 | PWA 설치 단추 및 개인 로그인 데이터 캐시 미사용 |
| non-shell-bare-profiles-and-tokens-json | v0.8.0 | 적용 | 2026-12-24 | `<head>` Anti-FOUC 동기 테마/글자크기 적용 + 자가치유 `ErrorBoundary`(다시 시도 · 설정 초기화 후 복구 · 새로 고침) |
| i18n-and-filter-list-enhancements | v0.8.0 | 적용 | 2026-12-24 | 다국어 미사용; 본문 상단 활성 필터 칩(`#태그 ×`), 2단계 `Esc` 검색, `sticky` 표 헤더, `aria-sort` 적용 |
| address-input-search-standard | v0.8.0 | 해당 없음 | 2026-12-24 | 주소 검색 입력 폼 없음 |
| header-title-owner-updated-meta | v0.8.0 | 해당 없음 | 2026-12-24 | 개인 소유 문서/일정 상세 화면 없음 |
| drawer-per-rail-width-and-pin | v0.8.0 | 적용 | 2026-12-24 | 레일 아이콘별 서랍 폭(`homeshopping_panel_widths_v1`) · 고정(`homeshopping_panel_pins_v1`, 기본 덮기/고정 시 밀어내기) 기억, 헤더 닫기 왼쪽 `.cg-panel-pin` 배치 |
| map-loading-overlay | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-neighbor-admin-dynamic | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-world-detail-and-seam | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-remote-no-border | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-zindex-isolation | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-display-standard | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-callouts-and-settings-sync | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-dynamic-roads-threshold | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| map-settings-plans-ui | v0.8.0 | 해당 없음 | 2026-12-24 | 지도 기능 없음 |
| byos-data-standard | v0.8.0 | 해당 없음 | 2026-12-24 | 공개 읽기 전용 크롤링 DB 앱 (BYOS 개인 저장소 미사용) |
| share-sheet-owner-and-mode | v0.8.0 | 해당 없음 | 2026-12-24 | BYOS 문서 공유 서랍 미사용 (DB 화면 필터 URL 복사만 제공) |
| auto-manual-version-sync | v0.8.0 | 적용 | 2026-12-24 | `src/utils/versionSync.ts` (`YYYYMMDDvN` 단조 비교, 유휴 자동 새로고침 + 1회 가드 + 폴백 배너, 패널·정보 버전 클릭 수동 확인/캐시 정리) |
| opensource-attribution-table-and-transit | v0.8.0 | 적용 | 2026-12-24 | `정보 › 사용된 오픈소스` 카테고리별 2열 표(라이브러리·아이콘·수집 7개사 출처) 구현 |
| settings-drawer-fit-and-footer-link | v0.8.0 | 적용 | 2026-12-24 | 설정 서랍 `calc(100dvh - var(--header-h) - 12px)` 내부 스크롤 + 12종 테마 아이콘(`custom` 포함) + 하단 단독 행 `상세 설정으로 →` |
| settings-sections | v0.8.0 | 적용 | 2026-12-24 | 중복 `<h1>` 제거, border 없는 접기/펼치기 `details.set-group` 4개, 헤더 `Undo2` 되돌아가기 버튼, 레일 설정 하이라이트 |
| qna-page | v0.8.0 | 적용 | 2026-12-24 | `InfoView`에 실시간 검색 QnA 구현, 레일 정보 클릭 시 기본 QnA 페이지 표시 |
| year-view-settings | v0.8.0 | 적용 | 2026-12-24 | 잔디 상단 설정·전체 설정에 `요일표시` · `월 표시` · `휴일표시` 동기화, 601px+ 1~12월 한 줄 무스크롤 · 600px- 반년 2줄 분할 |
| share-opt-in | v0.8.0 | 적용 | 2026-12-24 | 헤더 공유 버튼을 URL 필터 쿼리가 연동되는 DB 화면에서만 노출 |
| menu-mobile-only-and-search-pos | v0.8.0 | 적용 | 2026-12-24 | `.cg-menu-btn` 601px 이상 숨김, 모바일(≤600px)에서만 노출 |
| drawer-resize-swipe | v0.8.0 | 적용 | 2026-12-24 | `.cg-resizer` 드래그 폭 조절(180~560px · 더블클릭 복원) 및 모바일 좌·우 엣지 스와이프 |
| rail-top-home | v0.8.0 | 적용 | 2026-12-24 | 레일 위쪽 맨 위에 앱 대표 홈 아이콘(`Tv`) 배치 |
| rail-bottom | v0.8.0 | 적용 | 2026-12-24 | 레일 아래쪽 3종(`설정` · `계정/문의` · `정보`) 배치 |
| rail-side | v0.8.0 | 적용 | 2026-12-24 | 전체 설정에 레일 위치(`left`/`right`) 토글 추가 및 `.cg-shell[data-side]` 연동 |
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

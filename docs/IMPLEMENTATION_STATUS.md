# HomeShopping 구현 현황

> 최종 수정: 2026-12-19 · 기준 설계서: [SPEC v0.1](spec/README.md)

| 설계 절 | 기능 / 작업 | 상태 | 관련 파일 | 비고 |
| :---: | --- | :---: | --- | --- |
| SPEC 1.3 · 4.2 | 프로젝트 신설 (Vite + React + TS + 단일 CSS + 이원화 버전) | 완료 | `package.json`, `vite.config.ts`, `src/version.ts`, `.agents/rules/project_architecture.md` | 2026-12-19 확정 및 구성 |
| SPEC 2.2 · 2.3 | 7개 홈쇼핑(빅4 + 특화 3사) 공통 수집 필드 사전 조사 | 완료 | `docs/spec/02_크롤링_사전조사.md`, `src/data/channels.ts` | 공통 5개 영역 + 표준 JSON 스키마 초안 작성 |
| SPEC 3.2 | WebApp Common GUI v0.6.6 화면 틀 (레일·패널·헤더·탭·토스트) | 완료 | `src/App.tsx`, `src/styles/tokens.css`, `src/styles/app.css` | `.agents/rules/common-gui.md` 동기화 기록 완료 |
| SPEC 3.2.1 | 레일 `Info` 페이지 (빅4 + 특화 3사 크롤링 사이트 안내) | 완료 | `src/components/InfoView.tsx`, `src/App.tsx` | 레일 하단 Info 버튼 및 헤더 탭 연결 |
| SPEC 4.2 | GitHub Pages 배포 및 커스텀 도메인(`homeshopping.iseohyun.com`) | 완료 | `public/CNAME`, `.github/workflows/deploy.yml` | GitHub Actions 자동 빌드·배포 |
| SPEC 2.5 | 탈부착형 7개사 어댑터 및 스캔 기록(중복 스킵) 크롤러 | 완료 | `scripts/adapters/*.mjs`, `scripts/crawl-schedules.mjs`, `public/data/crawl-history.json` | 7개사 독립 어댑터 분리, 중복 스캔 자동 스킵 검증, 방송인/프로그램 빈칸 정리 |
| SPEC 3.2 · 3.3 | Common GUI 헤더 필터(로그 자석 가격 범위)/설정(11종 `data-skin` 테마 · 확장 표시열 8종) · Sticky 표 헤더 | 완료 | `src/App.tsx`, `src/components/ScheduleDbView.tsx`, `src/components/PriceRangeSlider.tsx`, `src/components/SettingsView.tsx` | 상단 요약 지면 제거, `data-skin` 테마 수정, 생략 열 추가 토글, 로그 스케일 5단위 자석 가격 바 |
| SPEC 3.4 | 레일 `분석` 페이지 (AI 키워드 3분류 · 사이드바 접기/펼치기 순위 · `Ctrl` 복수 선택 · 다중 잔디그래프) | 완료 | `src/utils/keywordClassifier.ts`, `src/hooks/useAnalysisData.ts`, `src/components/AnalysisSidebar.tsx`, `src/components/AnalysisView.tsx`, `src/components/SettingsView.tsx` | 노이즈(가격·성별·홍보어) 자동 제외, `상품`/`브랜드`/`일반 단어` AI 분류 + 설정 편집, 필터 복수 선택, 사이드바 20+10개 페이징·직접 입력, 다중 잔디그래프 하이라이트 |
| SPEC 2.5 · 4.2 | 수집 중 실시간 반영 파이프라인 (로컬 폴링 · 채널별 원자적 체크포인트 · 독립 `data` 브랜치 증분 동기화) | 완료 | `src/utils/dataSource.ts`, `src/App.tsx`, `src/components/AnalysisView.tsx`, `src/components/InfoView.tsx`, `scripts/lib/data-store.mjs`, `scripts/sync-data-branch.mjs` | 로컬 5초/원격 30초 폴링 + `AnalysisView` 증분 캐시 + GitHub Raw `data` 브랜치 우선 조회 및 `./data` 자동 폴백 |

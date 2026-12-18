# HomeShopping 구현 현황

> 최종 수정: 2026-12-19 · 기준 설계서: [SPEC v0.1](spec/README.md)

| 설계 절 | 기능 / 작업 | 상태 | 관련 파일 | 비고 |
| :---: | --- | :---: | --- | --- |
| SPEC 1.3 · 4.2 | 프로젝트 신설 (Vite + React + TS + 단일 CSS + 이원화 버전) | 완료 | `package.json`, `vite.config.ts`, `src/version.ts`, `.agents/rules/project_architecture.md` | 2026-12-19 확정 및 구성 |
| SPEC 2.2 · 2.3 | 7개 홈쇼핑(빅4 + 특화 3사) 공통 수집 필드 사전 조사 | 완료 | `docs/spec/02_크롤링_사전조사.md`, `src/data/channels.ts` | 공통 5개 영역 + 표준 JSON 스키마 초안 작성 |
| SPEC 3.2 | WebApp Common GUI v0.6.6 화면 틀 (레일·패널·헤더·탭·토스트) | 완료 | `src/App.tsx`, `src/styles/tokens.css`, `src/styles/app.css` | `.agents/rules/common-gui.md` 동기화 기록 완료 |
| SPEC 3.2.1 | 레일 `Info` 페이지 (빅4 + 특화 3사 크롤링 사이트 안내) | 완료 | `src/components/InfoView.tsx`, `src/App.tsx` | 레일 하단 Info 버튼 및 헤더 탭 연결 |
| SPEC 4.2 | GitHub Pages 배포 및 커스텀 도메인(`homeshopping.iseohyun.com`) | 완료 | `public/CNAME`, `.github/workflows/deploy.yml` | GitHub Actions 자동 빌드·배포 |
| SPEC 2.5 | 7개사 실제 편성표 엔드포인트 실측 및 크롤러 구현 | 미구현 | `scripts/` (예정) | Q-01 ~ Q-04 확정 후 착수 |
| SPEC 3.3 | 실시간/일자별 편성표 뷰 · 필터 · 검색 · 비교 UI | 미구현 | `src/components/` (예정) | Q-05 확정 및 크롤러 연동 후 구현 |

# HomeShopping 프로젝트 아키텍처 규칙

> 기준 확정일: 2026-12-19

## 1. 기술 스택
- **프론트엔드**: Vite + React 18 + TypeScript (strict 모드)
- **아이콘**: `lucide-react` (WebApp Common GUI 아이콘 규칙 준수)
- **호스팅**: 정적 호스팅 기준 (`base: './'` 상대 경로 빌드)
- **데이터 수집**: Node.js 기반 크롤러 스크립트(`scripts/`)로 7개 TV홈쇼핑 일일 편성표·상품 정보 수집 후 정적 JSON 생성 예정

## 2. CSS 스타일링 아키텍처 (2026-12-19 확정)
- **단일 중앙 집중형 CSS** 채택
  - `src/styles/tokens.css`: WebApp Common GUI 디자인 토큰 원본 유지
  - `src/styles/app.css`: 화면 틀(레일·패널·헤더·탭·본문) 및 뷰 스타일 통합 관리
- 컴포넌트별 `.module.css`나 Tailwind를 임의로 혼용하지 않는다.

## 3. 이원화 버전 관리 및 캐시 버스팅 (2026-12-19 확정)
- `src/version.ts`에서 단일 관리:
  - `SEMVER`: 정식 시맨틱 버전(예: `0.1.0`) — **사용자의 명시적 승인 시에만 갱신**
  - `BUILD_TAG`: 일자 기반 캐시 버스팅 태그(`YYYYMMDDvN`) — **코드 수정 및 빌드 시 자동 갱신** (`index.html`의 `<meta name="build">`와 동기화)
- `vite.config.ts`에서 빌드 산출물 파일명에 `BUILD_TAG`를 포함한다.

## 4. 문서 작성 표준 (2026-12-19 확정)
- WebApp Common GUI `v0.6.6` 「문서 작성 표준(`docs-standard.md`)」을 따른다.
- 모든 기획·사전 조사·확정 규칙·미결 사항(`Q-xx`)은 `docs/spec/`에, 구현 진행 상태는 `docs/IMPLEMENTATION_STATUS.md`에 기록한다.
- 대화가 갑자기 삭제되어도 `docs/`만으로 전체 맥락을 즉시 복구할 수 있도록 작업이 끝날 때마다 문서를 갱신한다.

## 5. 빌드 및 Git 안전 규칙
- 주요 변경 완료 전 반드시 `npm.cmd run build`를 실행해 TypeScript 및 번들 오류 0개(Exit Code 0)를 검증한다.
- 로컬 `git commit` 및 원격 `git push`는 사용자의 명시적 승인이 있을 때만 수행한다.

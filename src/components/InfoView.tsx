/**
 * @file InfoView.tsx
 * @description 서비스 정보 페이지: QnA(실시간 검색), 사이트 소개(7개 홈쇼핑·수집 항목·변경이력), 사용된 오픈소스, 도움말/단축키를 렌더링한다.
 */
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search, X } from 'lucide-react';
import { CHANNELS, COMMON_CRAWL_FIELDS } from '../data/channels';
import { type DataSourceMode, fetchCrawlHistory } from '../utils/dataSource';
import { BUILD_TAG, SEMVER } from '../version';

export type InfoSubView = 'qna' | 'about' | 'opensource' | 'help';

interface InfoViewProps {
  subView: InfoSubView;
  dataSourceMode: DataSourceMode;
  indexUpdatedAt: string | null;
  onCheckVersionManual: () => void;
}

interface CrawlRecord {
  channel_code: string;
  channel_name: string;
  broadcast_date: string;
  status: string;
  scanned_at: string;
  adapter_version?: string;
  total_broadcasts?: number;
  total_items?: number;
  duration_ms?: number;
}

interface CrawlHistory {
  updated_at: string | null;
  records: Record<string, CrawlRecord>;
}

const QNA_ITEMS: Array<{ q: string; a: string; tags: string[] }> = [
  {
    q: '어느 홈쇼핑 채널의 편성표를 수집하나요?',
    a: '국내 빅4 TV홈쇼핑(CJ온스타일 · 현대홈쇼핑 · GS샵 · 롯데홈쇼핑)과 특화 홈쇼핑 3사(NS홈쇼핑 · 홈앤쇼핑 · 공영홈쇼핑) 등 총 7개사의 매일 방송 편성표와 상품 정보를 자동 수집합니다.',
    tags: ['채널', '수집 대상', '빅4'],
  },
  {
    q: '데이터는 언제, 어떻게 갱신되나요?',
    a: 'GitHub Actions 스케줄러가 매일 자동 크롤링해 원격 data 브랜치에 저장하며, 사전 분석 캐시(analysis-cache.json)도 매일 자동 빌드됩니다. 배포 화면은 30초마다(로컬 개발 시 5초마다) 최신 인덱스를 자동 동기화합니다.',
    tags: ['갱신', '실시간', '크롤링'],
  },
  {
    q: '수집된 데이터를 CSV · 엑셀 · JSON · ZIP으로 내려받을 수 있나요?',
    a: '네. 왼쪽 레일의 분석(막대그래프) 화면 상단 「다운로드」 탭에서 쇼핑몰 복수 선택, 시작일~종료일, 표준/전체 필드 범위, 파일 형식(CSV · JSON · ZIP · 엑셀 통합 1시트 · 엑셀 쇼핑몰별 시트)을 골라 일괄 내려받을 수 있습니다. 분석용 경량 통합 캐시(analysis-cache.json)도 한 번에 다운로드할 수 있습니다.',
    tags: ['다운로드', '엑셀', 'CSV', 'ZIP'],
  },
  {
    q: '원본 크기(수백 MB)에 비해 CSV나 엑셀 파일 용량이 훨씬 작은 이유는 무엇인가요?',
    a: '원본 JSON에는 각 쇼핑몰 API 원본(raw)과 들여쓰기 공백이 포함되어 전체의 약 88%를 차지합니다. 「표준 필드」로 내려받으면 공통 22개 항목만 깔끔하게 추출되며, 엑셀(.xlsx)은 내부적으로 ZIP(DEFLATE) 무손실 압축을 적용하기 때문에 상품 건수는 100% 유지되면서 용량만 크게 줄어듭니다.',
    tags: ['용량', 'raw', '압축'],
  },
  {
    q: '잔디 그래프에서 여러 키워드를 비교하려면 어떻게 하나요?',
    a: '분석 > 「잔디 그래프」 탭 우측 상단의 「그래프 추가」 버튼으로 비교 그래프를 여러 개 추가할 수 있습니다. 각 그래프 카드를 클릭해 선택한 뒤 왼쪽 사이드바 키워드를 클릭하면 해당 그래프에 반영되며, Ctrl(또는 Cmd) + 클릭으로 복수 키워드를 합쳐 볼 수 있습니다.',
    tags: ['잔디 그래프', '키워드', '비교'],
  },
  {
    q: '키워드가 잘못 분류(상품/브랜드/일반 단어/제외)된 경우 직접 바꿀 수 있나요?',
    a: '네. 전체 설정 > 「키워드 분류 설정」에서 원하는 키워드의 분류를 직접 지정하거나 새 단어를 추가할 수 있으며, 변경 사항은 브라우저에 저장되어 즉시 반영됩니다.',
    tags: ['키워드', '분류', 'AI'],
  },
  {
    q: '수집데이터 최상단 그래프의 "수집일 기준"과 "방송일 기준" 차이는 무엇인가요?',
    a: '「수집일 기준」(기본)은 크롤러가 실제로 그 날짜에 수집(스캔)한 데이터 양을 보여 주고, 「방송일 기준」은 편성표의 방송 날짜별 데이터 분포를 보여 줍니다. 검색어 필터를 입력하면 상품명·브랜드·카테고리가 일치하는 상품 건수 추이를 바로 확인할 수 있습니다.',
    tags: ['그래프', '수집일', '방송일'],
  },
  {
    q: '최신 버전이 반영되지 않거나 화면이 구판으로 보일 때는 어떻게 하나요?',
    a: '유휴 상태에서 자동으로 새 빌드를 감지해 새로고침하며, 왼쪽 서랍 하단 또는 「사이트 소개」의 버전 표시를 클릭하면 즉시 최신 버전을 수동 확인하고 앱 셸 캐시를 정리한 뒤 새로고침합니다.',
    tags: ['버전', '캐시', '업데이트'],
  },
];

const SHORTCUTS_LIST: Array<{ key: string; desc: string }> = [
  { key: 'M', desc: '사이드바 서랍 열기 / 닫기' },
  { key: 'F', desc: '검색 및 필터 패널 열기 / 닫기' },
  { key: '/', desc: '필터 패널을 열고 검색 입력 칸으로 이동' },
  { key: ',', desc: '화면별 설정 서랍 열기 / 닫기' },
  { key: 'Esc', desc: '검색어 지우기(1회) → 열린 패널·서랍·모달 닫기(2회)' },
];

/**
 * SPEC 3.2.1 — Common GUI v0.8.0 정보 서랍 본문 (QnA 기본 · 사이트 소개 · 사용된 오픈소스 · 도움말)
 * 보조 페이지이므로 중복 <h1>은 출력하지 않는다.
 */
export function InfoView({
  subView,
  dataSourceMode,
  indexUpdatedAt,
  onCheckVersionManual,
}: InfoViewProps) {
  const big4 = CHANNELS.filter((c) => c.group === 'big4');
  const specialized = CHANNELS.filter((c) => c.group === 'specialized');
  const [history, setHistory] = useState<CrawlHistory | null>(null);
  const [qnaQuery, setQnaQuery] = useState<string>('');

  useEffect(() => {
    if (subView !== 'about') return;
    let cancelled = false;
    fetchCrawlHistory<CrawlHistory>(dataSourceMode)
      .then((d) => {
        if (!cancelled) setHistory(d);
      })
      .catch((err) => console.warn('스캔 이력 로드 실패:', err));
    return () => {
      cancelled = true;
    };
  }, [subView, dataSourceMode, indexUpdatedAt]);

  const historyRows = history?.records
    ? Object.values(history.records).sort((a, b) => b.scanned_at.localeCompare(a.scanned_at))
    : [];

  const filteredQna = useMemo(() => {
    const q = qnaQuery.trim().toLowerCase();
    if (!q) return QNA_ITEMS;
    return QNA_ITEMS.filter(
      (item) =>
        item.q.toLowerCase().includes(q) ||
        item.a.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [qnaQuery]);

  if (subView === 'qna') {
    return (
      <div className="prose-container">
        <p className="page-lead">
          홈쇼핑 편성표 수집·분석·다운로드에 대해 자주 묻는 질문과 답변입니다.
        </p>

        <div className="qna-search">
          <div className="filter-search">
            <Search size={14} className="filter-search-icon" aria-hidden="true" />
            <input
              id="qna-q"
              type="text"
              value={qnaQuery}
              onChange={(e) => setQnaQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && qnaQuery) {
                  e.stopPropagation();
                  setQnaQuery('');
                }
              }}
              placeholder="질문이나 키워드로 실시간 검색 (예: 엑셀, 잔디, 수집일)"
              aria-label="QnA 검색"
            />
            {qnaQuery && (
              <button
                type="button"
                className="filter-search-clear"
                aria-label="검색어 지우기"
                onClick={() => setQnaQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {filteredQna.length === 0 ? (
          <div className="card-box">
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              검색어와 일치하는 QnA 항목이 없습니다.
            </p>
          </div>
        ) : (
          <div className="qna-list">
            {filteredQna.map((item, idx) => (
              <details key={idx} className="card-box qna-item" open={idx < 3 || Boolean(qnaQuery)}>
                <summary className="qna-question">
                  <span className="qna-badge">Q</span>
                  <span>{item.q}</span>
                </summary>
                <div className="qna-answer">
                  <span className="qna-badge qna-badge-a">A</span>
                  <div>
                    <p style={{ margin: 0 }}>{item.a}</p>
                    <div className="qna-tags">
                      {item.tags.map((t) => (
                        <button
                          key={t}
                          type="button"
                          className="badge qna-tag-btn"
                          onClick={() => setQnaQuery(t)}
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (subView === 'opensource') {
    return (
      <div className="prose-container">
        <p className="page-lead">
          이 웹앱에서 사용하는 오픈소스 라이브러리, 아이콘, 디자인 표준 및 수집 데이터 출처 목록입니다.
        </p>

        <section className="card-box">
          <h2>라이브러리 · 아이콘 · 도구</h2>
          <table className="data-table sticky-table">
            <thead>
              <tr>
                <th style={{ width: '180px' }}>항목</th>
                <th>내용</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>React / React DOM</strong>
                </td>
                <td>
                  <a href="https://react.dev/" target="_blank" rel="noreferrer">
                    React
                  </a>{' '}
                  (`v18.3.1`, UI 렌더링 프레임워크) · MIT License
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Vite / TypeScript</strong>
                </td>
                <td>
                  <a href="https://vite.dev/" target="_blank" rel="noreferrer">
                    Vite
                  </a>{' '}
                  (`v5.4.10`) · TypeScript (`~5.6.2`, 정적 번들 빌드) · MIT / Apache-2.0
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Lucide Icons</strong>
                </td>
                <td>
                  <a href="https://lucide.dev/" target="_blank" rel="noreferrer">
                    lucide-react
                  </a>{' '}
                  (`v0.460.0`, 인터페이스 벡터 아이콘) · ISC License
                </td>
              </tr>
              <tr>
                <td>
                  <strong>fflate</strong>
                </td>
                <td>
                  <a href="https://github.com/101arrowz/fflate" target="_blank" rel="noreferrer">
                    fflate
                  </a>{' '}
                  (`v0.8.2`, 브라우저 스트리밍 ZIP 및 OOXML `.xlsx` 압축) · MIT License
                </td>
              </tr>
              <tr>
                <td>
                  <strong>WebApp Common GUI</strong>
                </td>
                <td>
                  <a
                    href="https://iseohyun.com/#/sh-standard/webapp-common-gui/rules/screen.md"
                    target="_blank"
                    rel="noreferrer"
                  >
                    SH Standard WebApp Common GUI
                  </a>{' '}
                  (`v0.8.0`, `tokens.css` · `shell.css` · `theme-icon.css`) · MIT License
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="card-box">
          <h2>수집 편성표 출처 (국내 TV홈쇼핑 7개사)</h2>
          <table className="data-table sticky-table">
            <thead>
              <tr>
                <th style={{ width: '180px' }}>항목</th>
                <th>내용</th>
              </tr>
            </thead>
            <tbody>
              {CHANNELS.map((ch) => (
                <tr key={ch.code}>
                  <td>
                    <strong>{ch.name}</strong>
                  </td>
                  <td>
                    <a href={ch.scheduleUrl} target="_blank" rel="noreferrer">
                      공식 방송 편성표 ({ch.code})
                    </a>{' '}
                    · {ch.focus} · 각 사 공개 편성 정보
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    );
  }

  if (subView === 'help') {
    return (
      <div className="prose-container">
        <p className="page-lead">
          키보드 단축키와 빠른 화면 조작 안내입니다. 입력 칸에 글자를 쓰는 동안에는 단축키가 동작하지 않습니다.
        </p>

        <section className="card-box">
          <h2>키보드 단축키</h2>
          <table className="data-table sticky-table">
            <thead>
              <tr>
                <th style={{ width: '120px' }}>단축키</th>
                <th>동작</th>
              </tr>
            </thead>
            <tbody>
              {SHORTCUTS_LIST.map((row) => (
                <tr key={row.key}>
                  <td>
                    <kbd className="kbd-chip">{row.key}</kbd>
                  </td>
                  <td>{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card-box">
          <h2>서랍 · 패널 조작 팁</h2>
          <ul className="help-tip-list">
            <li>
              넓은 화면에서 사이드바 헤더의 <strong>고정(핀)</strong> 버튼을 켜면 패널이 본문을 밀어내며 고정되고, 끄면 본문 위로 덮어 열립니다. 폭과 고정 상태는 레일 메뉴별로 따로 기억됩니다.
            </li>
            <li>
              패널 안쪽 가장자리를 드래그해 폭(180~560px)을 조절할 수 있으며, 더블클릭하면 기본 폭으로 되돌아갑니다.
            </li>
            <li>
              모바일(600px 이하)에서는 화면 가장자리를 안쪽으로 밀어(스와이프) 서랍을 여닫을 수 있습니다.
            </li>
          </ul>
        </section>
      </div>
    );
  }

  // subView === 'about'
  return (
    <div className="prose-container">
      <p className="page-lead">
        국내 주요 TV홈쇼핑 7개사의 매일 방송 편성표와 상품 정보를 수집·통합해 비교·분석할 수 있도록 만든 크롤링 기반 웹앱입니다.
      </p>

      <div className="info-banner" id="info-overview">
        <strong>크롤링 수집 대상 안내 (총 7개 TV홈쇼핑)</strong>
        이 사이트는 우리나라 <b>빅4 TV홈쇼핑</b>(CJ온스타일 · 현대홈쇼핑 · GS샵 · 롯데홈쇼핑)과{' '}
        <b>특화 홈쇼핑 3사</b>(NS홈쇼핑 · 홈앤쇼핑 · 공영홈쇼핑)의 일일 방송 편성표 및 상품 정보를 매일 크롤링하여
        표준화된 형식으로 제공합니다.
      </div>

      <section className="card-box" id="info-channels">
        <h2>수집 대상 홈쇼핑 채널 (빅4 + 특화 3사)</h2>
        <table className="data-table sticky-table">
          <thead>
            <tr>
              <th>구분</th>
              <th>채널명</th>
              <th>코드</th>
              <th>주요 특성</th>
              <th>공식 편성표</th>
            </tr>
          </thead>
          <tbody>
            {[...big4, ...specialized].map((ch) => (
              <tr key={ch.code}>
                <td>
                  <span className={`badge ${ch.group === 'big4' ? 'badge-big4' : 'badge-spec'}`}>
                    {ch.group === 'big4' ? '빅4' : '특화 3사'}
                  </span>
                </td>
                <td>
                  <strong>{ch.name}</strong>
                </td>
                <td>
                  <code>{ch.code}</code>
                </td>
                <td>{ch.focus}</td>
                <td>
                  <a href={ch.scheduleUrl} target="_blank" rel="noreferrer">
                    바로가기 <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card-box" id="info-history">
        <h2>최근 크롤링 스캔 기록 (중복 스캔 방지 이력)</h2>
        <p style={{ marginTop: 0, fontSize: '0.86rem', color: 'var(--muted)' }}>
          이미 성공 스캔된 채널·일자는 자동으로 건너뛰며, 각 채널 어댑터는 독립 모듈로 탈부착할 수 있습니다.
        </p>
        {historyRows.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem' }}>
            기록된 스캔 이력이 없습니다.
          </p>
        ) : (
          <table className="data-table sticky-table">
            <thead>
              <tr>
                <th>기준일</th>
                <th>채널</th>
                <th>스캔 시각</th>
                <th>방송 / 상품</th>
                <th>어댑터</th>
              </tr>
            </thead>
            <tbody>
              {historyRows.slice(0, 21).map((rec) => (
                <tr key={`${rec.channel_code}:${rec.broadcast_date}`}>
                  <td>{rec.broadcast_date}</td>
                  <td>
                    <strong>{rec.channel_name}</strong>
                  </td>
                  <td>{rec.scanned_at.replace('T', ' ').slice(0, 19)}</td>
                  <td>
                    {rec.total_broadcasts ?? 0}건 / {rec.total_items ?? 0}건
                  </td>
                  <td>
                    <code>v{rec.adapter_version || '-'}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card-box" id="info-fields">
        <h2>공통 수집 데이터 항목</h2>
        <p style={{ marginTop: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>
          JSON 파일에는 원본(<code>raw</code>) 포함 최대한 많은 정보를 누적 저장하고, 화면에는 공통 항목만 정리해 표시합니다.
        </p>
        <table className="data-table sticky-table">
          <thead>
            <tr>
              <th>분류</th>
              <th>공통 수집 항목</th>
              <th>적용 범위</th>
            </tr>
          </thead>
          <tbody>
            {COMMON_CRAWL_FIELDS.map((row) => (
              <tr key={row.category}>
                <td>
                  <strong>{row.category}</strong>
                </td>
                <td>{row.fields}</td>
                <td>{row.coverage}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card-box" id="info-meta">
        <h2>문서 정보</h2>
        <table className="data-table">
          <tbody>
            <tr>
              <th>정식 버전</th>
              <td>v{SEMVER}</td>
            </tr>
            <tr>
              <th>빌드 표시</th>
              <td>
                <button
                  type="button"
                  className="ctrl-btn version-check-btn"
                  title="클릭하여 최신 버전 확인 및 캐시 갱신"
                  onClick={onCheckVersionManual}
                >
                  <code>{BUILD_TAG}</code>
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>최신 버전 확인</span>
                </button>
              </td>
            </tr>
            <tr>
              <th>적용 표준</th>
              <td>WebApp Common GUI v0.8.0 (화면 틀 · 서랍 고정/리사이즈 · 설정 · 잔디 · 버전 동기화)</td>
            </tr>
            <tr>
              <th>설계 문서</th>
              <td>
                저장소 <code>docs/spec/README.md</code> 및 <code>docs/IMPLEMENTATION_STATUS.md</code>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card-box" id="info-changelog">
        <h2>변경 이력</h2>
        <table className="data-table sticky-table">
          <thead>
            <tr>
              <th>버전</th>
              <th>날짜</th>
              <th>내용</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>v0.1.0</td>
              <td>2026-12-19</td>
              <td>
                <span className="badge">추가</span> 프로젝트 신설, WebApp Common GUI 화면 틀·헤더 필터/설정 패널·전체 설정 페이지·Sticky 표 헤더, 탈부착형 7개 채널 어댑터 및 스캔 이력 중복 방지 구현
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { CHANNELS, COMMON_CRAWL_FIELDS } from '../data/channels';
import { type DataSourceMode, fetchCrawlHistory } from '../utils/dataSource';
import { BUILD_TAG, SEMVER } from '../version';

interface InfoViewProps {
  dataSourceMode: DataSourceMode;
  indexUpdatedAt: string | null;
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

/**
 * SPEC 3.2.1 — 레일 하단 '정보(Info)' 아이콘으로 여는 문서 정보 페이지
 * 우리나라 빅4 TV홈쇼핑 + 특화 홈쇼핑 3사 크롤링 사이트임을 명시적으로 안내하고,
 * 최근 스캔 기록(중복 스캔 방지 이력)과 변경 이력을 보여 준다.
 */
export function InfoView({ dataSourceMode, indexUpdatedAt }: InfoViewProps) {
  const big4 = CHANNELS.filter((c) => c.group === 'big4');
  const specialized = CHANNELS.filter((c) => c.group === 'specialized');
  const [history, setHistory] = useState<CrawlHistory | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCrawlHistory<CrawlHistory>(dataSourceMode)
      .then((d) => {
        if (!cancelled) setHistory(d);
      })
      .catch((err) => console.warn('스캔 이력 로드 실패:', err));
    return () => {
      cancelled = true;
    };
  }, [dataSourceMode, indexUpdatedAt]);

  const historyRows = history?.records
    ? Object.values(history.records).sort((a, b) => b.scanned_at.localeCompare(a.scanned_at))
    : [];

  return (
    <div className="prose-container">
      <h1 className="page-heading">서비스 안내 · 문서 정보</h1>
      <p className="page-lead">
        국내 주요 TV홈쇼핑 7개사의 매일 방송 편성표와 상품 정보를 수집·통합해 비교할 수 있도록 만든 크롤링 기반 웹앱입니다.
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
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem' }}>기록된 스캔 이력이 없습니다.</p>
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
                <code>{BUILD_TAG}</code>
              </td>
            </tr>
            <tr>
              <th>적용 표준</th>
              <td>WebApp Common GUI v0.6.6 (화면 틀 · 필터 · 전체 설정 · 문서 작성 표준)</td>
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
                <span className="badge">추가</span> 프로젝트 신설, WebApp Common GUI v0.6.6 화면 틀·헤더 필터/설정 패널·전체 설정 페이지·Sticky 표 헤더, 탈부착형 7개 채널 어댑터 및 스캔 이력 중복 방지 구현
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}

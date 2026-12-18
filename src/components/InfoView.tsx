import { ExternalLink } from 'lucide-react';
import { CHANNELS, COMMON_CRAWL_FIELDS } from '../data/channels';
import { BUILD_TAG, SEMVER } from '../version';

/**
 * SPEC 3.2 — 레일 하단 '정보(Info)' 아이콘으로 여는 문서 정보 페이지
 * 우리나라 빅4 TV홈쇼핑 + 특화 홈쇼핑 3사 크롤링 사이트임을 명시적으로 안내한다.
 */
export function InfoView() {
  const big4 = CHANNELS.filter((c) => c.group === 'big4');
  const specialized = CHANNELS.filter((c) => c.group === 'specialized');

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
        <div className="table-scroll">
          <table className="data-table">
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
                    <span className={`badge ${ch.group === 'big4' ? 'badge-big4' : ''}`}>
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
        </div>
      </section>

      <section className="card-box" id="info-fields">
        <h2>공통 수집 데이터 항목 (사전 조사 기준)</h2>
        <p style={{ marginTop: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>
          7개사 모두 [방송 스케줄 1] : [포함 상품 N] 구조로 편성표를 운영하며, 아래 공통 필드를 표준 스키마로 정규화해 수집합니다.
        </p>
        <div className="table-scroll">
          <table className="data-table">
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
        </div>
      </section>

      <section className="card-box" id="info-meta">
        <h2>문서 정보</h2>
        <div className="table-scroll">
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
                <td>WebApp Common GUI v0.6.6 (화면 틀 · 문서 작성 표준)</td>
              </tr>
              <tr>
                <th>설계 문서</th>
                <td>
                  저장소 <code>docs/spec/README.md</code> 및 <code>docs/IMPLEMENTATION_STATUS.md</code>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="card-box" id="info-changelog">
        <h2>변경 이력</h2>
        <div className="table-scroll">
          <table className="data-table">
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
                  <span className="badge">추가</span> 프로젝트 신설, WebApp Common GUI v0.6.6 화면 틀 적용, 레일 Info 페이지(빅4 + 특화 3사 크롤링 안내) 구현
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

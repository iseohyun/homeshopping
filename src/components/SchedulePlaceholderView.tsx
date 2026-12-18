import { CHANNELS, COMMON_CRAWL_FIELDS } from '../data/channels';

interface SchedulePlaceholderViewProps {
  selectedChannel: string;
  onSelectChannel: (code: string) => void;
  onOpenInfo: () => void;
}

/**
 * SPEC 3.1 — 메인 편성표 화면 (크롤러 연동 전 초기 스캐폴드)
 */
export function SchedulePlaceholderView({
  selectedChannel,
  onSelectChannel,
  onOpenInfo,
}: SchedulePlaceholderViewProps) {
  const filteredChannels =
    selectedChannel === 'ALL'
      ? CHANNELS
      : CHANNELS.filter((ch) => ch.code === selectedChannel);

  return (
    <div className="main-inner">
      <h1 className="page-heading">오늘의 홈쇼핑 편성표</h1>
      <p className="page-lead">
        국내 빅4 + 특화 홈쇼핑 3사(총 7개 채널)의 일일 방송 정보를 한곳에서 조회·비교합니다.
      </p>

      <div className="chip-row" role="group" aria-label="홈쇼핑 채널 필터">
        <button
          type="button"
          className={`chip-btn ${selectedChannel === 'ALL' ? 'is-active' : ''}`}
          onClick={() => onSelectChannel('ALL')}
        >
          전체 7개사
        </button>
        {CHANNELS.map((ch) => (
          <button
            key={ch.code}
            type="button"
            className={`chip-btn ${selectedChannel === ch.code ? 'is-active' : ''}`}
            onClick={() => onSelectChannel(ch.code)}
          >
            {ch.name}
          </button>
        ))}
      </div>

      <section className="card-box">
        <h2>크롤러 연동 준비 중 (사전 조사 단계 완료)</h2>
        <p style={{ marginTop: 0, fontSize: '0.9rem' }}>
          현재 7개 홈쇼핑사의 공통 수집 데이터 항목(방송 스케줄 · 상품 기본 정보 · 가격 · 혜택/배송 조건)에 대한
          사전 조사가 완료되었으며, 다음 단계에서 채널별 JSON API 및 HTML 크롤러를 연동합니다.
        </p>
        <p style={{ marginBottom: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>
          수집 대상 채널 상세 정보와 표준 스키마 요약은 왼쪽 레일의 <b>정보(Info)</b> 아이콘 또는{' '}
          <button
            type="button"
            onClick={onOpenInfo}
            style={{
              border: 0,
              background: 'none',
              padding: 0,
              color: 'var(--accent, var(--accent-theme))',
              cursor: 'pointer',
              fontWeight: 700,
              textDecoration: 'underline',
            }}
          >
            서비스 안내 페이지
          </button>
          에서 확인할 수 있습니다.
        </p>
      </section>

      <section className="card-box">
        <h2>선택된 채널 ({filteredChannels.length}개)</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>구분</th>
                <th>채널명</th>
                <th>주요 취급 카테고리</th>
                <th>수집 상태</th>
              </tr>
            </thead>
            <tbody>
              {filteredChannels.map((ch) => (
                <tr key={ch.code}>
                  <td>
                    <span className={`badge ${ch.group === 'big4' ? 'badge-big4' : ''}`}>
                      {ch.group === 'big4' ? '빅4' : '특화 3사'}
                    </span>
                  </td>
                  <td>
                    <strong>{ch.name}</strong>
                  </td>
                  <td>{ch.focus}</td>
                  <td>사전 조사 완료 · 크롤러 구현 예정</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card-box">
        <h2>표준 통합 스키마 요약 ({COMMON_CRAWL_FIELDS.length}개 영역)</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>영역</th>
                <th>공통 필드</th>
                <th>적용 범위</th>
              </tr>
            </thead>
            <tbody>
              {COMMON_CRAWL_FIELDS.map((item) => (
                <tr key={item.category}>
                  <td>
                    <strong>{item.category}</strong>
                  </td>
                  <td>{item.fields}</td>
                  <td>{item.coverage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

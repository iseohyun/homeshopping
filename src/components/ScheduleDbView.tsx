/**
 * @file ScheduleDbView.tsx
 * @description 홈쇼핑 편성표 DB 뷰: 선택 채널·일자의 방송 상품 표, 정렬, 활성 필터 칩 및 확장 열 표시를 렌더링한다.
 */
import { useMemo } from 'react';
import { ArrowUpDown, ExternalLink, X } from 'lucide-react';
import type { HomeShoppingChannel } from '../data/channels';
import type { ChannelDailySchedule } from '../types/schedule';
import type { FilterState, SortOrder, VisibleColumns } from '../types/settings';
import { LoadingStage } from './LoadingStage';

interface ScheduleDbViewProps {
  channel: HomeShoppingChannel;
  schedule: ChannelDailySchedule | null;
  loading: boolean;
  error: string | null;
  filter: FilterState;
  sortOrder: SortOrder;
  visibleColumns: VisibleColumns;
  onChangeFilter: (patch: Partial<FilterState>) => void;
  onToggleSortOrder: () => void;
  onResetFilter: () => void;
}

function formatPrice(value: number | null): string {
  if (value === null || value <= 0) return '';
  return `${value.toLocaleString('ko-KR')}원`;
}

/**
 * SPEC 3.3 — 누적 JSON 기반 홈쇼핑 편성표 공통 리스트 뷰
 * - 상단 제목/요약 블록으로 지면을 낭비하지 않고 바로 표로 시작한다.
 * - 검색·대표상품·가격범위 필터는 헤더 FilterPanel 한 곳에서만 제어한다.
 * - 설정의 표시 열에서 생략된 열(브랜드·카테고리·할인율·배송/혜택·상품코드)을 눌러 추가 표시할 수 있다.
 * - 방송인/프로그램 정보가 없으면 빈칸으로 출력한다.
 */
export function ScheduleDbView({
  channel,
  schedule,
  loading,
  error,
  filter,
  sortOrder,
  visibleColumns,
  onChangeFilter,
  onToggleSortOrder,
  onResetFilter,
}: ScheduleDbViewProps) {
  const isFiltered = Boolean(
    filter.query.trim() ||
      filter.onlyRepresentative ||
      filter.priceMin !== null ||
      filter.priceMax !== null
  );

  const filteredItems = useMemo(() => {
    if (!schedule?.items) return [];
    const q = filter.query.trim().toLowerCase();
    const list = schedule.items.filter((item) => {
      if (filter.onlyRepresentative && !item.is_representative) return false;

      if (filter.priceMin !== null || filter.priceMax !== null) {
        const price = item.benefit_price ?? item.sale_price ?? item.normal_price;
        if (price === null) return false;
        if (filter.priceMin !== null && price < filter.priceMin) return false;
        if (filter.priceMax !== null && price > filter.priceMax) return false;
      }

      if (!q) return true;
      const hay = `${item.product_name} ${item.broadcaster || ''} ${item.program_name || ''} ${item.brand_name || ''} ${item.category || ''} ${item.start_time}`.toLowerCase();
      return hay.includes(q);
    });
    return sortOrder === 'desc' ? [...list].reverse() : list;
  }, [schedule, filter, sortOrder]);

  const colCount =
    1 +
    (visibleColumns.time ? 1 : 0) +
    (visibleColumns.brand ? 1 : 0) +
    (visibleColumns.category ? 1 : 0) +
    (visibleColumns.host ? 1 : 0) +
    (visibleColumns.price ? 1 : 0) +
    (visibleColumns.discount ? 1 : 0) +
    (visibleColumns.benefits ? 1 : 0) +
    (visibleColumns.productId ? 1 : 0);

  if (loading) {
    return (
      <div className="main-inner">
        <LoadingStage
          messages={[
            `${channel.name} 편성표 데이터를 불러오는 중입니다...`,
            '방송 상품과 가격 정보를 정리하고 있습니다...',
          ]}
          subtitle={`홈쇼핑 DB · ${channel.name}`}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="main-inner">
        <div className="card-box">
          <p style={{ margin: 0, color: 'var(--alert)' }}>{error}</p>
        </div>
      </div>
    );
  }

  if (!schedule) {
    return (
      <div className="main-inner">
        <div className="card-box">
          <p style={{ margin: 0, color: 'var(--muted)' }}>
            선택한 채널({channel.name})에 저장된 일자별 JSON 데이터가 없습니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="main-inner main-inner-flush">
      {isFiltered && (
        <div className="active-filter-chips active-filter-chips-flush" role="region" aria-label="적용된 필터">
          {filter.query.trim() && (
            <button
              type="button"
              className="filter-chip"
              onClick={() => onChangeFilter({ query: '' })}
            >
              <span>#검색: {filter.query.trim()}</span>
              <X size={11} aria-hidden="true" />
            </button>
          )}
          {filter.onlyRepresentative && (
            <button
              type="button"
              className="filter-chip"
              onClick={() => onChangeFilter({ onlyRepresentative: false })}
            >
              <span>#대표 상품만</span>
              <X size={11} aria-hidden="true" />
            </button>
          )}
          {(filter.priceMin !== null || filter.priceMax !== null) && (
            <button
              type="button"
              className="filter-chip"
              onClick={() => onChangeFilter({ priceMin: null, priceMax: null })}
            >
              <span>
                #가격: {filter.priceMin !== null ? `${filter.priceMin.toLocaleString()}원` : '0원'} ~{' '}
                {filter.priceMax !== null ? `${filter.priceMax.toLocaleString()}원` : '제한 없음'}
              </span>
              <X size={11} aria-hidden="true" />
            </button>
          )}
          <span className="badge">{filteredItems.length}건 표시</span>
          <button type="button" className="ctrl-btn" onClick={onResetFilter}>
            모두 해제
          </button>
        </div>
      )}

      <section className="table-card">
        <table className="data-table schedule-table sticky-table">
          <thead>
            <tr>
              {visibleColumns.time && (
                <th
                  style={{ width: '112px' }}
                  aria-sort={sortOrder === 'asc' ? 'ascending' : 'descending'}
                >
                  <button
                    type="button"
                    className="th-sort-btn"
                    title="방송시간 정렬 전환"
                    onClick={onToggleSortOrder}
                  >
                    <span>방송시간</span>
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
              )}
              {visibleColumns.brand && <th style={{ width: '110px' }}>브랜드</th>}
              <th>상품명</th>
              {visibleColumns.category && <th style={{ width: '96px' }}>카테고리</th>}
              {visibleColumns.host && <th style={{ width: '160px' }}>방송인 · 프로그램</th>}
              {visibleColumns.price && <th style={{ width: '124px', textAlign: 'right' }}>가격</th>}
              {visibleColumns.discount && <th style={{ width: '74px', textAlign: 'right' }}>할인율</th>}
              {visibleColumns.benefits && <th style={{ width: '180px' }}>배송 · 혜택</th>}
              {visibleColumns.productId && <th style={{ width: '110px' }}>상품코드</th>}
            </tr>
          </thead>
          <tbody>
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="empty-cell">
                  <div>조건에 맞는 방송 상품이 없습니다.</div>
                  {isFiltered && (
                    <button
                      type="button"
                      className="ctrl-btn"
                      style={{ marginTop: '10px' }}
                      onClick={onResetFilter}
                    >
                      필터 초기화
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              filteredItems.map((item) => {
                const displayPrice = item.benefit_price ?? item.sale_price ?? item.normal_price;
                const hostText = item.broadcaster || item.program_name || '';
                return (
                  <tr key={item.broadcast_id}>
                    {visibleColumns.time && (
                      <td className="col-time">
                        <strong>{item.start_time || ''}</strong>
                        {item.end_time ? <span className="time-end"> ~ {item.end_time}</span> : null}
                      </td>
                    )}
                    {visibleColumns.brand && <td className="col-sub">{item.brand_name || ''}</td>}
                    <td className="col-name">
                      <div className="item-title-line">
                        {!item.is_representative && <span className="badge badge-sub">연관</span>}
                        {item.product_url ? (
                          <a href={item.product_url} target="_blank" rel="noreferrer" className="product-link">
                            {item.product_name}
                            <ExternalLink size={12} className="ext-icon" />
                          </a>
                        ) : (
                          <span>{item.product_name}</span>
                        )}
                      </div>
                    </td>
                    {visibleColumns.category && <td className="col-sub">{item.category || ''}</td>}
                    {visibleColumns.host && (
                      <td className="col-host">
                        {item.broadcaster ? (
                          <span className="host-name">{item.broadcaster}</span>
                        ) : hostText ? (
                          <span className="pgm-name">{hostText}</span>
                        ) : null}
                      </td>
                    )}
                    {visibleColumns.price && (
                      <td className="col-price">
                        {item.is_consultation || !displayPrice ? (
                          <span className="badge">상담·별도</span>
                        ) : (
                          <div>
                            <strong>{formatPrice(displayPrice)}</strong>
                            {!visibleColumns.discount && item.discount_rate && item.discount_rate > 0 ? (
                              <span className="dc-rate"> {item.discount_rate}%</span>
                            ) : null}
                          </div>
                        )}
                      </td>
                    )}
                    {visibleColumns.discount && (
                      <td className="col-price">
                        {item.discount_rate && item.discount_rate > 0 ? (
                          <span className="dc-rate">{item.discount_rate}%</span>
                        ) : null}
                      </td>
                    )}
                    {visibleColumns.benefits && (
                      <td className="col-sub">
                        {item.benefit_tags && item.benefit_tags.length > 0 ? (
                          <div className="benefit-tags">
                            {item.benefit_tags.slice(0, 3).map((tag, idx) => (
                              <span key={idx} className="badge badge-sub">
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : item.free_shipping ? (
                          <span className="badge badge-sub">무료배송</span>
                        ) : null}
                      </td>
                    )}
                    {visibleColumns.productId && (
                      <td className="col-sub">
                        <code>{item.product_id || ''}</code>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

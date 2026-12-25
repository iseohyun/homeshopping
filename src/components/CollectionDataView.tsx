/**
 * @file CollectionDataView.tsx
 * @description 수집데이터 탭 메인 뷰: 일자별 수집량 추이 그래프, 수집 완성도 매트릭스, 채널별 현황 대시보드 및 파일별 상세 목록을 제공한다.
 */
import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, ExternalLink, FileJson, Loader2, Search, X } from 'lucide-react';
import { CHANNELS } from '../data/channels';
import type { FlatAnalysisRecord } from '../hooks/useAnalysisData';
import type { ScheduleIndex } from '../types/schedule';
import { type DataSourceMode, getChannelScheduleUrl } from '../utils/dataSource';
import { formatBytes } from '../utils/collectionFormat';
import { downloadUrlAsFile } from '../utils/exportData';
import { CollectionCompletenessMatrix } from './CollectionCompletenessMatrix';
import { CollectionTrendChart } from './CollectionTrendChart';
import { LoadingStage } from './LoadingStage';
import { YearNavigator, getLogHeatLevel } from './YearNavigator';

export type CollectionSubView = 'dashboard' | 'details';

interface CollectionDataViewProps {
  subView: CollectionSubView;
  scheduleIndex: ScheduleIndex | null;
  dataSourceMode: DataSourceMode;
  analysisRecords: FlatAnalysisRecord[];
  analysisLoading: boolean;
  refreshingIndex?: boolean;
  onManualRefresh?: () => void;
  onOpenScheduleInDb: (channelCode: string, dateStr: string) => void;
  onToast?: (message: string) => void;
}

interface CollectedFileEntry {
  channelCode: string;
  channelName: string;
  groupLabel: string;
  date: string;
  fileName: string;
  count: number;
  sizeBytes: number;
  scannedAt: string;
  downloadUrl: string;
}

type DetailSortKey = 'date_desc' | 'date_asc' | 'size_desc' | 'count_desc';

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const DETAIL_PAGE_SIZE = 100;

function formatScannedAt(iso: string): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  return iso.slice(0, 16).replace('T', ' ');
}

function buildYearGrid(year: number) {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const dec31 = new Date(Date.UTC(year, 11, 31));
  const startDow = jan1.getUTCDay();
  const cells: Array<{ date: string | null; month: number }> = [];

  for (let i = 0; i < startDow; i++) {
    cells.push({ date: null, month: -1 });
  }
  for (let d = new Date(jan1); d <= dec31; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    cells.push({ date: iso, month: d.getUTCMonth() });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: null, month: -1 });
  }

  const weeks: Array<Array<{ date: string | null; month: number }>> = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const monthStarts: Array<{ weekIdx: number; label: string }> = [];
  let prevMonth = -1;
  weeks.forEach((week, wIdx) => {
    const firstValid = week.find((c) => c.date !== null);
    if (firstValid && firstValid.month !== prevMonth) {
      monthStarts.push({ weekIdx: wIdx, label: `${firstValid.month + 1}월` });
      prevMonth = firstValid.month;
    }
  });

  return { weeks, monthStarts };
}

/**
 * 분석 > 수집데이터 뷰
 * - 대시보드: 쇼핑몰별 수집일/상품수/용량 요약 표 + 일자별 수집 데이터 잔디그래프
 * - 수집상세: 수집 파일 목록 (이름 · 방송일 · 수집일 · 상품 수 · 크기 · 다운로드 링크)
 */
export function CollectionDataView({
  subView,
  scheduleIndex,
  dataSourceMode,
  analysisRecords,
  analysisLoading,
  refreshingIndex,
  onManualRefresh,
  onOpenScheduleInDb,
  onToast,
}: CollectionDataViewProps) {
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [detailQuery, setDetailQuery] = useState<string>('');
  const [detailSort, setDetailSort] = useState<DetailSortKey>('date_desc');
  const [detailLimit, setDetailLimit] = useState<number>(DETAIL_PAGE_SIZE);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const handleDownloadEntry = async (entry: CollectedFileEntry) => {
    const key = `${entry.channelCode}_${entry.date}`;
    if (downloadingKey === key) return;
    setDownloadingKey(key);
    try {
      const fileName = `${entry.channelCode}_${entry.date}.json`;
      await downloadUrlAsFile(entry.downloadUrl, fileName);
      onToast?.(`다운로드 완료: ${fileName}`);
    } catch (err) {
      console.error('개별 JSON 다운로드 오류:', err);
      onToast?.('JSON 파일 다운로드에 실패했습니다');
    } finally {
      setDownloadingKey((curr) => (curr === key ? null : curr));
    }
  };

  // 전체 파일 엔트리 생성 (index.json 기반, 0ms 즉시 연산)
  const allEntries = useMemo<CollectedFileEntry[]>(() => {
    if (!scheduleIndex) return [];
    const list: CollectedFileEntry[] = [];
    for (const ch of CHANNELS) {
      const dates = scheduleIndex.channels?.[ch.code] || [];
      for (const date of dates) {
        const count = scheduleIndex.counts?.[ch.code]?.[date] ?? 0;
        const sizeBytes = scheduleIndex.sizes?.[ch.code]?.[date] ?? 0;
        const scannedAt = scheduleIndex.scanned_at?.[ch.code]?.[date] ?? '';
        list.push({
          channelCode: ch.code,
          channelName: ch.name,
          groupLabel: ch.group === 'big4' ? '빅4' : '특화 3사',
          date,
          fileName: `${ch.code}/${date}.json`,
          count,
          sizeBytes,
          scannedAt,
          downloadUrl: getChannelScheduleUrl(ch.code, date, dataSourceMode),
        });
      }
    }
    return list;
  }, [scheduleIndex, dataSourceMode]);

  // 채널별 요약 행
  const channelSummaries = useMemo(() => {
    return CHANNELS.map((ch) => {
      const dates = [...(scheduleIndex?.channels?.[ch.code] || [])].sort((a, b) =>
        b.localeCompare(a)
      );
      let totalItems = 0;
      let totalSize = 0;
      for (const d of dates) {
        totalItems += scheduleIndex?.counts?.[ch.code]?.[d] ?? 0;
        totalSize += scheduleIndex?.sizes?.[ch.code]?.[d] ?? 0;
      }
      const newest = dates[0] || null;
      const oldest = dates[dates.length - 1] || null;
      const avgPerDay = dates.length > 0 ? Math.round(totalItems / dates.length) : 0;
      return {
        channel: ch,
        dayCount: dates.length,
        totalItems,
        avgPerDay,
        totalSize,
        oldest,
        newest,
      };
    });
  }, [scheduleIndex]);

  const grandTotals = useMemo(() => {
    let totalDays = 0;
    let totalItems = 0;
    let totalSize = 0;
    const uniqueDates = new Set<string>();
    for (const row of channelSummaries) {
      totalDays += row.dayCount;
      totalItems += row.totalItems;
      totalSize += row.totalSize;
    }
    for (const entry of allEntries) {
      uniqueDates.add(entry.date);
    }
    return {
      totalFiles: totalDays,
      uniqueDateCount: uniqueDates.size,
      totalItems,
      totalSize,
    };
  }, [channelSummaries, allEntries]);

  // 잔디그래프용 연도 목록
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const e of allEntries) {
      const y = Number(e.date.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) years.add(y);
    }
    const sorted = [...years].sort((a, b) => b - a);
    if (sorted.length === 0) return [new Date().getFullYear()];
    return sorted;
  }, [allEntries]);

  // 기본 연도는 데이터가 가장 많은 연도(예: 2026년) 우선
  const defaultYear = useMemo(() => {
    const yearCounts = new Map<number, number>();
    for (const e of allEntries) {
      const y = Number(e.date.slice(0, 4));
      if (Number.isFinite(y)) yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
    }
    let best = availableYears[0];
    let bestCnt = -1;
    for (const [y, cnt] of yearCounts.entries()) {
      if (cnt > bestCnt) {
        best = y;
        bestCnt = cnt;
      }
    }
    return best;
  }, [allEntries, availableYears]);

  const activeYear = selectedYear ?? defaultYear;

  const { weeks, monthStarts } = useMemo(() => buildYearGrid(activeYear), [activeYear]);

  // 일자별 수집 데이터 집계 (잔디그래프용)
  const dayStatsMap = useMemo(() => {
    const map = new Map<
      string,
      { totalItems: number; totalSize: number; entries: CollectedFileEntry[] }
    >();
    for (const e of allEntries) {
      if (channelFilter !== 'ALL' && e.channelCode !== channelFilter) continue;
      const cur = map.get(e.date);
      if (cur) {
        cur.totalItems += e.count;
        cur.totalSize += e.sizeBytes;
        cur.entries.push(e);
      } else {
        map.set(e.date, {
          totalItems: e.count,
          totalSize: e.sizeBytes,
          entries: [e],
        });
      }
    }
    return map;
  }, [allEntries, channelFilter]);

  const { maxDayCount, yearTotalItems, yearActiveDays } = useMemo(() => {
    const prefix = `${activeYear}-`;
    let max = 0;
    let total = 0;
    let days = 0;
    for (const [date, st] of dayStatsMap.entries()) {
      if (!date.startsWith(prefix)) continue;
      if (st.totalItems > max) max = st.totalItems;
      total += st.totalItems;
      if (st.totalItems > 0) days++;
    }
    return { maxDayCount: max, yearTotalItems: total, yearActiveDays: days };
  }, [dayStatsMap, activeYear]);

  // 수집상세 필터 + 정렬
  const filteredDetails = useMemo(() => {
    const q = detailQuery.trim().toLowerCase();
    const filtered = allEntries.filter((e) => {
      if (channelFilter !== 'ALL' && e.channelCode !== channelFilter) return false;
      if (!q) return true;
      return (
        e.fileName.toLowerCase().includes(q) ||
        e.channelName.toLowerCase().includes(q) ||
        e.date.includes(q) ||
        e.scannedAt.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (detailSort === 'date_asc') {
        return a.date.localeCompare(b.date) || a.channelCode.localeCompare(b.channelCode);
      }
      if (detailSort === 'size_desc') {
        return b.sizeBytes - a.sizeBytes || b.date.localeCompare(a.date);
      }
      if (detailSort === 'count_desc') {
        return b.count - a.count || b.date.localeCompare(a.date);
      }
      return b.date.localeCompare(a.date) || a.channelCode.localeCompare(b.channelCode);
    });
    return sorted;
  }, [allEntries, channelFilter, detailQuery, detailSort]);

  const filteredDetailStats = useMemo(() => {
    let items = 0;
    let bytes = 0;
    for (const e of filteredDetails) {
      items += e.count;
      bytes += e.sizeBytes;
    }
    return { items, bytes };
  }, [filteredDetails]);

  if (!scheduleIndex) {
    return (
      <div className="main-inner">
        <LoadingStage
          messages={[
            '수집 데이터 인덱스를 불러오는 중입니다...',
            '7개 홈쇼핑 일별 수집 현황을 정리하고 있습니다...',
          ]}
          subtitle="홈쇼핑 DB · 수집데이터"
        />
      </div>
    );
  }

  if (subView === 'details') {
    const visibleDetails = filteredDetails.slice(0, detailLimit);
    const remaining = Math.max(0, filteredDetails.length - visibleDetails.length);

    return (
      <div className="main-inner">
        <section className="card-box collection-section">
          <div className="section-head-inline">
            <div>
              <h2>수집 데이터 상세 목록</h2>
              <p className="collection-sub-desc">
                표시 중 {filteredDetails.length.toLocaleString()}개 파일 ·{' '}
                {filteredDetailStats.items.toLocaleString()}건 ·{' '}
                {formatBytes(filteredDetailStats.bytes)}
              </p>
            </div>
            <div className="collection-detail-controls">
              <div className="filter-search collection-search-box">
                <Search size={14} className="filter-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  value={detailQuery}
                  onChange={(e) => {
                    setDetailQuery(e.target.value);
                    setDetailLimit(DETAIL_PAGE_SIZE);
                  }}
                  placeholder="파일명 · 쇼핑몰 · 날짜 검색"
                  aria-label="수집 파일 검색"
                />
                {detailQuery && (
                  <button
                    type="button"
                    className="filter-search-clear"
                    aria-label="검색어 지우기"
                    onClick={() => setDetailQuery('')}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <label className="collection-sort-wrap">
                <ArrowUpDown size={13} aria-hidden="true" />
                <select
                  className="kw-settings-select"
                  value={detailSort}
                  onChange={(e) => setDetailSort(e.target.value as DetailSortKey)}
                  aria-label="정렬 기준"
                >
                  <option value="date_desc">방송일 최신순</option>
                  <option value="date_asc">방송일 오래된순</option>
                  <option value="size_desc">파일 크기 큰 순</option>
                  <option value="count_desc">상품 수 많은 순</option>
                </select>
              </label>
            </div>
          </div>

          <div className="controls-group collection-channel-bar">
            <button
              type="button"
              className={`ctrl-btn ${channelFilter === 'ALL' ? 'is-active' : ''}`}
              onClick={() => {
                setChannelFilter('ALL');
                setDetailLimit(DETAIL_PAGE_SIZE);
              }}
            >
              전체 ({allEntries.length})
            </button>
            {CHANNELS.map((ch) => {
              const cnt = scheduleIndex.channels?.[ch.code]?.length ?? 0;
              return (
                <button
                  key={ch.code}
                  type="button"
                  className={`ctrl-btn ${channelFilter === ch.code ? 'is-active' : ''}`}
                  onClick={() => {
                    setChannelFilter(ch.code);
                    setDetailLimit(DETAIL_PAGE_SIZE);
                  }}
                >
                  {ch.name} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="collection-table-wrap">
            <table className="data-table sticky-table">
              <thead>
                <tr>
                  <th>이름</th>
                  <th style={{ width: '110px' }}>쇼핑몰</th>
                  <th
                    style={{ width: '108px' }}
                    aria-sort={
                      detailSort === 'date_asc'
                        ? 'ascending'
                        : detailSort === 'date_desc'
                          ? 'descending'
                          : 'none'
                    }
                  >
                    방송일
                  </th>
                  <th style={{ width: '140px' }}>수집일</th>
                  <th
                    style={{ width: '92px', textAlign: 'right' }}
                    aria-sort={detailSort === 'count_desc' ? 'descending' : 'none'}
                  >
                    상품 수
                  </th>
                  <th
                    style={{ width: '96px', textAlign: 'right' }}
                    aria-sort={detailSort === 'size_desc' ? 'descending' : 'none'}
                  >
                    크기
                  </th>
                  <th style={{ width: '150px', textAlign: 'right' }}>다운로드</th>
                </tr>
              </thead>
              <tbody>
                {visibleDetails.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)', padding: '24px' }}>
                      조건에 맞는 수집 파일이 없습니다.
                    </td>
                  </tr>
                ) : (
                  visibleDetails.map((entry) => (
                    <tr key={`${entry.channelCode}_${entry.date}`}>
                      <td>
                        <span className="collection-file-name">
                          <FileJson size={14} aria-hidden="true" />
                          <code>{entry.fileName}</code>
                        </span>
                      </td>
                      <td>
                        <strong>{entry.channelName}</strong>
                      </td>
                      <td className="col-time">{entry.date}</td>
                      <td className="col-sub">{formatScannedAt(entry.scannedAt)}</td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {entry.count.toLocaleString()}건
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {formatBytes(entry.sizeBytes)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span className="collection-row-actions">
                          <button
                            type="button"
                            className="ctrl-btn collection-action-btn"
                            title={`${entry.fileName} 다운로드`}
                            disabled={downloadingKey === `${entry.channelCode}_${entry.date}`}
                            onClick={() => void handleDownloadEntry(entry)}
                          >
                            {downloadingKey === `${entry.channelCode}_${entry.date}` ? (
                              <Loader2 size={12} className="hs-spin-icon" />
                            ) : (
                              <Download size={12} />
                            )}
                            <span>JSON</span>
                          </button>
                          <button
                            type="button"
                            className="ctrl-btn collection-action-btn"
                            title="편성표 DB에서 열기"
                            onClick={() => onOpenScheduleInDb(entry.channelCode, entry.date)}
                          >
                            <ExternalLink size={12} />
                            <span>보기</span>
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {remaining > 0 && (
            <div className="collection-more-bar">
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setDetailLimit((prev) => prev + DETAIL_PAGE_SIZE)}
              >
                더 보기 (+{Math.min(DETAIL_PAGE_SIZE, remaining)}건 / 남은 {remaining.toLocaleString()}건)
              </button>
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setDetailLimit(filteredDetails.length)}
              >
                전체 {filteredDetails.length.toLocaleString()}건 모두 표시
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  // 대시보드 모드 (기본)
  const selectedDayInfo = selectedDay ? dayStatsMap.get(selectedDay) || null : null;
  const activeChannelName =
    channelFilter === 'ALL'
      ? '전체 7개사'
      : CHANNELS.find((c) => c.code === channelFilter)?.name || channelFilter;

  return (
    <div className="main-inner">
      {/* 최상단: 수집 데이터 추이 그래프 (쇼핑몰·검색어 필터 / 일·주·월 / 7일·한달·1년·전체) */}
      <CollectionTrendChart
        scheduleIndex={scheduleIndex}
        analysisRecords={analysisRecords}
        analysisLoading={analysisLoading}
      />

      {/* 두 번째: 쇼핑몰별 수집 완성도 잔디 (final 100% · partial 66% · preview 33% · 연속 동일 구간 ... 생략) */}
      <CollectionCompletenessMatrix
        scheduleIndex={scheduleIndex}
        onOpenScheduleInDb={onOpenScheduleInDb}
        onManualRefresh={onManualRefresh}
        refreshing={refreshingIndex}
      />

      {/* 상단 핵심 요약 지표 */}
      <div className="collection-kpi-grid">
        <div className="card-box collection-kpi-card">
          <span className="collection-kpi-label">총 수집 파일</span>
          <strong className="collection-kpi-value">{grandTotals.totalFiles.toLocaleString()}개</strong>
          <span className="collection-kpi-sub">고유 방송일 {grandTotals.uniqueDateCount.toLocaleString()}일</span>
        </div>
        <div className="card-box collection-kpi-card">
          <span className="collection-kpi-label">누적 수집 상품</span>
          <strong className="collection-kpi-value">{grandTotals.totalItems.toLocaleString()}건</strong>
          <span className="collection-kpi-sub">7개 TV홈쇼핑 통합</span>
        </div>
        <div className="card-box collection-kpi-card">
          <span className="collection-kpi-label">총 데이터 크기</span>
          <strong className="collection-kpi-value">{formatBytes(grandTotals.totalSize)}</strong>
          <span className="collection-kpi-sub">원본 JSON 누적 보관</span>
        </div>
        <div className="card-box collection-kpi-card">
          <span className="collection-kpi-label">최근 인덱스 갱신</span>
          <strong className="collection-kpi-value collection-kpi-time">
            {formatScannedAt(scheduleIndex.updated_at)}
          </strong>
          <span className="collection-kpi-sub">
            {dataSourceMode === 'remote' ? '원격 data 브랜치' : '로컬 public/data'}
          </span>
        </div>
      </div>

      {/* 1. 쇼핑몰별 수집 현황 표 */}
      <section className="card-box collection-section">
        <div className="section-head-inline">
          <h2>쇼핑몰별 수집 데이터 현황</h2>
          <span className="collection-sub-desc">행을 클릭하면 아래 잔디그래프가 해당 쇼핑몰로 필터링됩니다</span>
        </div>

        <div className="collection-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>쇼핑몰</th>
                <th style={{ width: '90px' }}>구분</th>
                <th style={{ width: '96px', textAlign: 'right' }}>수집일 수</th>
                <th style={{ width: '112px', textAlign: 'right' }}>누적 상품 수</th>
                <th style={{ width: '100px', textAlign: 'right' }}>일평균 상품</th>
                <th style={{ width: '210px' }}>수집 기간</th>
                <th style={{ width: '110px', textAlign: 'right' }}>데이터 크기</th>
              </tr>
            </thead>
            <tbody>
              {channelSummaries.map((row) => {
                const isSelected = channelFilter === row.channel.code;
                return (
                  <tr
                    key={row.channel.code}
                    className={`collection-summary-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() =>
                      setChannelFilter((prev) =>
                        prev === row.channel.code ? 'ALL' : row.channel.code
                      )
                    }
                  >
                    <td>
                      <strong>{row.channel.name}</strong>{' '}
                      <span className="col-sub">({row.channel.code})</span>
                    </td>
                    <td>
                      <span className="badge">
                        {row.channel.group === 'big4' ? '빅4' : '특화 3사'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {row.dayCount.toLocaleString()}일
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      <strong>{row.totalItems.toLocaleString()}건</strong>
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {row.avgPerDay.toLocaleString()}건
                    </td>
                    <td className="col-time">
                      {row.oldest && row.newest ? `${row.oldest} ~ ${row.newest}` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {formatBytes(row.totalSize)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="collection-total-row">
                <td colSpan={2}>
                  <strong>전체 합계 (7개사)</strong>
                </td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  <strong>{grandTotals.totalFiles.toLocaleString()}일</strong>
                </td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  <strong>{grandTotals.totalItems.toLocaleString()}건</strong>
                </td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  <strong>
                    {grandTotals.totalFiles > 0
                      ? `${Math.round(grandTotals.totalItems / grandTotals.totalFiles).toLocaleString()}건`
                      : '—'}
                  </strong>
                </td>
                <td className="col-sub">고유 {grandTotals.uniqueDateCount.toLocaleString()}일</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  <strong>{formatBytes(grandTotals.totalSize)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* 2. 하단: 일자별 수집 데이터 잔디그래프 */}
      <section className="card-box collection-section">
        <div className="section-head-inline grass-graph-head">
          <div className="grass-graph-title-wrap">
            <h2>
              {activeYear}년 일자별 수집 데이터 ({activeChannelName})
            </h2>
            <span className="badge">{yearActiveDays}일</span>
            <span className="badge">{yearTotalItems.toLocaleString()}건</span>
          </div>

          <div className="grass-graph-tools">
            <div className="grass-legend" aria-label="수집량 범례 (로그 스케일)">
              <span>적음</span>
              {[0, 1, 2, 3, 4].map((lv) => (
                <span key={lv} className={`grass-cell heat-${lv}`} />
              ))}
              <span>많음</span>
            </div>
          </div>
        </div>

        <div className="controls-group collection-channel-bar">
          <YearNavigator
            year={activeYear}
            availableYears={availableYears}
            onChangeYear={setSelectedYear}
          />
          <button
            type="button"
            className={`ctrl-btn ${channelFilter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setChannelFilter('ALL')}
          >
            전체 7개사
          </button>
          {CHANNELS.map((ch) => (
            <button
              key={ch.code}
              type="button"
              className={`ctrl-btn ${channelFilter === ch.code ? 'is-active' : ''}`}
              onClick={() => setChannelFilter(ch.code)}
            >
              {ch.name}
            </button>
          ))}
        </div>

        <div className="grass-scroll">
          <div
            className="grass-months"
            style={{ gridTemplateColumns: `28px repeat(${weeks.length}, 13px)` }}
          >
            <span />
            {weeks.map((_, wIdx) => {
              const found = monthStarts.find((m) => m.weekIdx === wIdx);
              return (
                <span key={wIdx} className="grass-month-label">
                  {found ? found.label : ''}
                </span>
              );
            })}
          </div>

          <div className="grass-grid-wrap">
            <div className="grass-dows">
              {DOW_LABELS.map((d) => (
                <span key={d} className="grass-dow-label">
                  {d}
                </span>
              ))}
            </div>

            <div
              className="grass-weeks"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, 13px)` }}
            >
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grass-week-col">
                  {week.map((cell, dIdx) => {
                    if (!cell.date) {
                      return <span key={dIdx} className="grass-cell is-empty" />;
                    }
                    const stat = dayStatsMap.get(cell.date);
                    const cnt = stat?.totalItems || 0;
                    const chCnt = stat?.entries.length || 0;
                    const sizeText = stat ? formatBytes(stat.totalSize) : '0 B';
                    const lv = getLogHeatLevel(cnt, maxDayCount);
                    const isPicked = selectedDay === cell.date;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        className={`grass-cell heat-${lv} ${isPicked ? 'is-picked' : ''}`}
                        title={`${cell.date} · ${cnt.toLocaleString()}건 (${chCnt}개 채널 · ${sizeText})`}
                        aria-label={`${cell.date} ${cnt}건`}
                        onClick={() =>
                          setSelectedDay((prev) => (prev === cell.date ? null : cell.date))
                        }
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {selectedDay && (
          <div className="grass-day-detail">
            <div className="section-head-inline" style={{ marginBottom: '8px' }}>
              <strong>
                {selectedDay} 수집 상세 ·{' '}
                {selectedDayInfo
                  ? `${selectedDayInfo.entries.length}개 채널 · ${selectedDayInfo.totalItems.toLocaleString()}건 · ${formatBytes(selectedDayInfo.totalSize)}`
                  : '수집 데이터 없음'}
              </strong>
              <button type="button" className="ctrl-btn" onClick={() => setSelectedDay(null)}>
                닫기
              </button>
            </div>
            {!selectedDayInfo || selectedDayInfo.entries.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.84rem' }}>
                해당 날짜에는 수집된 데이터가 없습니다.
              </p>
            ) : (
              <table className="data-table sticky-table">
                <thead>
                  <tr>
                    <th>이름</th>
                    <th style={{ width: '110px' }}>쇼핑몰</th>
                    <th style={{ width: '140px' }}>수집일</th>
                    <th style={{ width: '92px', textAlign: 'right' }}>상품 수</th>
                    <th style={{ width: '96px', textAlign: 'right' }}>크기</th>
                    <th style={{ width: '150px', textAlign: 'right' }}>다운로드</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedDayInfo.entries.map((entry) => (
                    <tr key={`${entry.channelCode}_${entry.date}`}>
                      <td>
                        <span className="collection-file-name">
                          <FileJson size={14} aria-hidden="true" />
                          <code>{entry.fileName}</code>
                        </span>
                      </td>
                      <td>
                        <strong>{entry.channelName}</strong>
                      </td>
                      <td className="col-sub">{formatScannedAt(entry.scannedAt)}</td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {entry.count.toLocaleString()}건
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {formatBytes(entry.sizeBytes)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span className="collection-row-actions">
                          <button
                            type="button"
                            className="ctrl-btn collection-action-btn"
                            disabled={downloadingKey === `${entry.channelCode}_${entry.date}`}
                            onClick={() => void handleDownloadEntry(entry)}
                          >
                            {downloadingKey === `${entry.channelCode}_${entry.date}` ? (
                              <Loader2 size={12} className="hs-spin-icon" />
                            ) : (
                              <Download size={12} />
                            )}
                            <span>JSON</span>
                          </button>
                          <button
                            type="button"
                            className="ctrl-btn collection-action-btn"
                            onClick={() => onOpenScheduleInDb(entry.channelCode, entry.date)}
                          >
                            <ExternalLink size={12} />
                            <span>보기</span>
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

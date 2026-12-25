/**
 * @file AnalysisView.tsx
 * @description 키워드 잔디 그래프 메인 뷰: 채널 필터, 다중 1년 잔디 히트맵, 선택 일자 매칭 방송 목록과 튜토리얼 모달을 렌더링한다.
 */
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, HelpCircle, Plus, X } from 'lucide-react';
import { CHANNELS } from '../data/channels';
import type { FlatAnalysisRecord } from '../hooks/useAnalysisData';
import type { Axis } from '../hooks/useAxis';
import {
  type GrassGraphState,
  VISIBLE_KEYWORD_CATEGORIES,
  type VisibleKeywordCategory,
} from '../types/keyword';
import type { GrassDisplaySettings } from '../types/settings';
import type { AnalysisSummaryPayload } from '../utils/dataSource';
import { getKoreanHoliday, getKstTodayIso, isSundayIso } from '../utils/koreanHolidays';
import { GRASS_TUTORIAL_SEEN_KEY, GrassTutorialModal } from './GrassTutorialModal';
import { LoadingStage } from './LoadingStage';
import { YearNavigator, getLogHeatLevel } from './YearNavigator';

interface AnalysisViewProps {
  axis: Axis;
  totalRecordCount: number;
  scopedRecords: FlatAnalysisRecord[];
  summary: AnalysisSummaryPayload | null;
  loading: boolean;
  detailLoading: boolean;
  channelFilter: string;
  onChangeChannelFilter: (code: string) => void;
  graphs: GrassGraphState[];
  activeGraphId: string;
  grassDisplay: GrassDisplaySettings;
  selectedCategories: VisibleKeywordCategory[];
  keywordQuery: string;
  onToggleCategory: (cat: VisibleKeywordCategory) => void;
  onClearKeywordQuery: () => void;
  onResetAnalysisFilter: () => void;
  onSelectGraph: (graphId: string) => void;
  onAddGraph: () => void;
  onRemoveGraph: (graphId: string) => void;
  onRemoveGraphKeyword: (graphId: string, word: string) => void;
  onClearGraphKeywords: (graphId: string) => void;
  onSelectDay: (graphId: string, day: string | null) => void;
}

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

interface GrassGridCell {
  date: string | null;
  month: number;
}

function buildRangeGrid(year: number, startMonth0: number, endMonth0: number) {
  const startDt = new Date(Date.UTC(year, startMonth0, 1));
  const endDt = new Date(Date.UTC(year, endMonth0 + 1, 0));
  const startDow = startDt.getUTCDay();
  const cells: GrassGridCell[] = [];

  for (let i = 0; i < startDow; i++) {
    cells.push({ date: null, month: -1 });
  }
  for (let d = new Date(startDt); d <= endDt; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    cells.push({ date: iso, month: d.getUTCMonth() });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: null, month: -1 });
  }

  const weeks: GrassGridCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const monthStarts: Array<{ weekIdx: number; monthNum: number }> = [];
  let prevMonth = -1;
  weeks.forEach((week, wIdx) => {
    const firstValid = week.find((c) => c.date !== null);
    if (firstValid && firstValid.month !== prevMonth) {
      monthStarts.push({ weekIdx: wIdx, monthNum: firstValid.month + 1 });
      prevMonth = firstValid.month;
    }
  });

  return { weeks, monthStarts };
}

function recordMatchesKeywords(rec: FlatAnalysisRecord, keywords: string[]): boolean {
  if (keywords.length === 0) return true;
  for (const kw of keywords) {
    if (rec.tokens.includes(kw)) return true;
    if (rec.searchText.includes(kw.toLowerCase())) return true;
  }
  return false;
}

interface GrassSectionGridProps {
  weeks: GrassGridCell[][];
  monthStarts: Array<{ weekIdx: number; monthNum: number }>;
  getDayCount: (date: string) => number;
  maxDayCount: number;
  selectedDay: string | null;
  todayIso: string;
  kwSummary: string;
  grassDisplay: GrassDisplaySettings;
  onPickDay: (date: string) => void;
}

function GrassSectionGrid({
  weeks,
  monthStarts,
  getDayCount,
  maxDayCount,
  selectedDay,
  todayIso,
  kwSummary,
  grassDisplay,
  onPickDay,
}: GrassSectionGridProps) {
  const dowWidth = grassDisplay.showDow ? '24px ' : '';
  const gridCols = `${dowWidth}repeat(${weeks.length}, minmax(0, 1fr))`;

  return (
    <div className="grass-responsive-block">
      <div className="grass-months grass-months-fit" style={{ gridTemplateColumns: gridCols }}>
        {grassDisplay.showDow && <span />}
        {weeks.map((_, wIdx) => {
          const found = monthStarts.find((m) => m.weekIdx === wIdx);
          return (
            <span key={wIdx} className="grass-month-label">
              {found ? (grassDisplay.showMonthUnit ? `${found.monthNum}월` : String(found.monthNum)) : ''}
            </span>
          );
        })}
      </div>

      <div className="grass-grid-fit" style={{ gridTemplateColumns: gridCols }}>
        {grassDisplay.showDow && (
          <div className="grass-dows-fit">
            {DOW_LABELS.map((d, i) => (
              <span
                key={d}
                className={`grass-dow-label ${i === 0 ? 'is-sun' : i === 6 ? 'is-sat' : ''}`}
              >
                {d}
              </span>
            ))}
          </div>
        )}

        {weeks.map((week, wIdx) => (
          <div key={wIdx} className="grass-week-col-fit">
            {week.map((cell, dIdx) => {
              if (!cell.date) {
                return <span key={dIdx} className="grass-cell-fit is-empty" />;
              }
              const cnt = getDayCount(cell.date);
              const lv = getLogHeatLevel(cnt, maxDayCount);
              const isPicked = selectedDay === cell.date;
              const isToday = grassDisplay.showToday && cell.date === todayIso;
              const holiday = grassDisplay.showHolidays ? getKoreanHoliday(cell.date) : null;
              const isSun = grassDisplay.showHolidays && isSundayIso(cell.date);
              const holTag = holiday ? ` · ${holiday.name}` : '';
              const todayTag = cell.date === todayIso ? ' · 오늘' : '';
              const holStyleClass = holiday ? `is-holiday is-hol-${grassDisplay.holidayStyle}` : '';
              return (
                <button
                  key={cell.date}
                  type="button"
                  className={`grass-cell-fit heat-${lv} ${isPicked ? 'is-picked' : ''} ${
                    isToday ? 'is-today' : ''
                  } ${holStyleClass} ${isSun ? 'is-sunday' : ''}`}
                  title={`${cell.date}${todayTag}${holTag} · ${kwSummary} · ${cnt}건`}
                  aria-label={`${cell.date}${todayTag}${holTag} ${cnt}건`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPickDay(cell.date!);
                  }}
                >
                  {holiday && grassDisplay.showHolidayChar && (
                    <span className="grass-hol-char" aria-hidden="true">
                      {holiday.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

interface SingleGrassGraphProps {
  graph: GrassGraphState;
  isSelected: boolean;
  canRemove: boolean;
  isMobile: boolean;
  targetYear: number;
  fullGrid: { weeks: GrassGridCell[][]; monthStarts: Array<{ weekIdx: number; monthNum: number }> };
  firstHalfGrid: {
    weeks: GrassGridCell[][];
    monthStarts: Array<{ weekIdx: number; monthNum: number }>;
  };
  secondHalfGrid: {
    weeks: GrassGridCell[][];
    monthStarts: Array<{ weekIdx: number; monthNum: number }>;
  };
  grassDisplay: GrassDisplaySettings;
  scopedRecords: FlatAnalysisRecord[];
  summary: AnalysisSummaryPayload | null;
  channelFilter: string;
  detailLoading: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onRemoveKeyword: (word: string) => void;
  onClearKeywords: () => void;
  onSelectDay: (day: string | null) => void;
}

function SingleGrassGraph({
  graph,
  isSelected,
  canRemove,
  isMobile,
  targetYear,
  fullGrid,
  firstHalfGrid,
  secondHalfGrid,
  grassDisplay,
  scopedRecords,
  summary,
  channelFilter,
  detailLoading,
  onSelect,
  onRemove,
  onRemoveKeyword,
  onClearKeywords,
  onSelectDay,
}: SingleGrassGraphProps) {
  const useSummaryFallback = scopedRecords.length === 0 && summary !== null;

  const dayCountMap = useMemo(() => {
    const map = new Map<string, FlatAnalysisRecord[]>();
    if (useSummaryFallback) return map;
    for (const rec of scopedRecords) {
      if (!recordMatchesKeywords(rec, graph.keywords)) continue;
      const arr = map.get(rec.date);
      if (arr) arr.push(rec);
      else map.set(rec.date, [rec]);
    }
    return map;
  }, [scopedRecords, graph.keywords, useSummaryFallback]);

  const summaryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!useSummaryFallback || !summary) return map;

    if (graph.keywords.length === 0) {
      const arr = summary.daily_totals[channelFilter] || summary.daily_totals.ALL || [];
      for (let i = 0; i < summary.dates.length; i++) {
        const cnt = arr[i] || 0;
        if (cnt > 0) map.set(summary.dates[i], cnt);
      }
      return map;
    }

    const chIdx =
      channelFilter === 'ALL'
        ? -1
        : summary.channels.findIndex((c) => c.code === channelFilter);

    for (const kw of graph.keywords) {
      const tuples = summary.keyword_daily[kw];
      if (!tuples) continue;
      for (const [dIdx, cIdx, cnt] of tuples) {
        if (chIdx >= 0 && cIdx !== chIdx) continue;
        const date = summary.dates[dIdx];
        if (!date) continue;
        map.set(date, (map.get(date) || 0) + cnt);
      }
    }
    return map;
  }, [useSummaryFallback, summary, channelFilter, graph.keywords]);

  const getDayCount = (date: string) =>
    useSummaryFallback ? (summaryCountMap.get(date) ?? 0) : (dayCountMap.get(date)?.length ?? 0);

  const { maxDayCount, totalMatched } = useMemo(() => {
    const yearPrefix = `${targetYear}-`;
    let max = 0;
    let total = 0;
    if (useSummaryFallback) {
      for (const [date, cnt] of summaryCountMap.entries()) {
        if (!date.startsWith(yearPrefix)) continue;
        if (cnt > max) max = cnt;
        total += cnt;
      }
    } else {
      for (const [date, list] of dayCountMap.entries()) {
        if (!date.startsWith(yearPrefix)) continue;
        if (list.length > max) max = list.length;
        total += list.length;
      }
    }
    return { maxDayCount: max, totalMatched: total };
  }, [useSummaryFallback, summaryCountMap, dayCountMap, targetYear]);

  const todayIso = useMemo(() => getKstTodayIso(), []);
  const dayItems = graph.selectedDay ? dayCountMap.get(graph.selectedDay) || [] : [];
  const selectedHoliday = graph.selectedDay ? getKoreanHoliday(graph.selectedDay) : null;
  const kwSummary =
    graph.keywords.length > 0 ? graph.keywords.map((k) => `#${k}`).join(', ') : '전체 상품';

  const handlePickDay = (date: string) => {
    onSelect();
    onSelectDay(date);
  };

  return (
    <section
      className={`card-box grass-graph-card ${isSelected ? 'is-selected' : ''}`}
      onClick={onSelect}
      aria-label={`${graph.label}${isSelected ? ' (선택됨)' : ''}`}
    >
      {/* 1행 통합 바: [총 적용 건수] [키워드 칩...] ... [범례] [삭제] */}
      <div className="grass-compact-bar">
        <div className="grass-applied-keywords">
          <span className="badge grass-count-badge">{totalMatched.toLocaleString()}건</span>
          {graph.keywords.length === 0 ? (
            <span className="grass-kw-empty">전체 상품</span>
          ) : (
            <>
              {graph.keywords.map((kw) => (
                <span key={kw} className="grass-kw-tag">
                  <span>#{kw}</span>
                  <button
                    type="button"
                    className="grass-kw-tag-remove"
                    aria-label={`${kw} 해제`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveKeyword(kw);
                    }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              <button
                type="button"
                className="ctrl-btn grass-kw-clear-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearKeywords();
                }}
              >
                모두 해제
              </button>
            </>
          )}
        </div>

        <div className="grass-graph-tools">
          <div className="grass-legend" aria-label="밀도 범례 (로그 스케일)">
            <span>적음</span>
            {[0, 1, 2, 3, 4].map((lv) => (
              <span key={lv} className={`grass-cell heat-${lv}`} />
            ))}
            <span>많음</span>
          </div>
          {canRemove && (
            <button
              type="button"
              className="icon-btn"
              aria-label={`${graph.label} 삭제`}
              title="그래프 삭제"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {/* ≥601px: 1~12월 스크롤 없이 한 줄 / ≤600px: 1~6월 · 7~12월 반년 2줄 분할 */}
      {isMobile ? (
        <div className="grass-half-stack">
          <GrassSectionGrid
            weeks={firstHalfGrid.weeks}
            monthStarts={firstHalfGrid.monthStarts}
            getDayCount={getDayCount}
            maxDayCount={maxDayCount}
            selectedDay={graph.selectedDay}
            todayIso={todayIso}
            kwSummary={kwSummary}
            grassDisplay={grassDisplay}
            onPickDay={handlePickDay}
          />
          <GrassSectionGrid
            weeks={secondHalfGrid.weeks}
            monthStarts={secondHalfGrid.monthStarts}
            getDayCount={getDayCount}
            maxDayCount={maxDayCount}
            selectedDay={graph.selectedDay}
            todayIso={todayIso}
            kwSummary={kwSummary}
            grassDisplay={grassDisplay}
            onPickDay={handlePickDay}
          />
        </div>
      ) : (
        <GrassSectionGrid
          weeks={fullGrid.weeks}
          monthStarts={fullGrid.monthStarts}
          getDayCount={getDayCount}
          maxDayCount={maxDayCount}
          selectedDay={graph.selectedDay}
          todayIso={todayIso}
          kwSummary={kwSummary}
          grassDisplay={grassDisplay}
          onPickDay={handlePickDay}
        />
      )}

      {graph.selectedDay && (
        <div className="grass-day-detail" onClick={(e) => e.stopPropagation()}>
          <div className="section-head-inline" style={{ marginBottom: '8px' }}>
            <strong>
              {graph.selectedDay}
              {selectedHoliday ? ` (${selectedHoliday.name})` : ''} · {kwSummary} ·{' '}
              {useSummaryFallback && detailLoading
                ? `${getDayCount(graph.selectedDay)}건 (상세 불러오는 중…)`
                : `${dayItems.length}건`}
            </strong>
            <button type="button" className="ctrl-btn" onClick={() => onSelectDay(null)}>
              닫기
            </button>
          </div>
          {useSummaryFallback && detailLoading ? (
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.84rem' }}>
              선택한 날짜의 상세 방송 목록을 백그라운드에서 불러오는 중입니다…
            </p>
          ) : dayItems.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.84rem' }}>
              해당 날짜에는 조건에 맞는 방송 기록이 없습니다.
            </p>
          ) : (
            <table className="data-table sticky-table">
              <thead>
                <tr>
                  <th style={{ width: '96px' }}>채널</th>
                  <th style={{ width: '100px' }}>시간</th>
                  <th>상품명</th>
                  <th style={{ width: '110px', textAlign: 'right' }}>가격</th>
                </tr>
              </thead>
              <tbody>
                {dayItems.slice(0, 30).map((rec) => {
                  const price =
                    rec.item.benefit_price ?? rec.item.sale_price ?? rec.item.normal_price;
                  return (
                    <tr key={`${rec.channelCode}_${rec.item.broadcast_id}`}>
                      <td>
                        <strong>{rec.channelName}</strong>
                      </td>
                      <td className="col-time">{rec.item.start_time}</td>
                      <td>
                        {rec.item.product_url ? (
                          <a
                            href={rec.item.product_url}
                            target="_blank"
                            rel="noreferrer"
                            className="product-link"
                          >
                            {rec.item.product_name}
                            <ExternalLink size={12} className="ext-icon" />
                          </a>
                        ) : (
                          rec.item.product_name
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {typeof price === 'number' && price > 0
                          ? `${price.toLocaleString()}원`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * SPEC 3.4 — 레일 '분석' > 잔디 그래프 (Common GUI v0.8.0 1년 보기 표준 적용)
 */
export function AnalysisView({
  axis,
  totalRecordCount,
  scopedRecords,
  summary,
  loading,
  detailLoading,
  channelFilter,
  onChangeChannelFilter,
  graphs,
  activeGraphId,
  grassDisplay,
  selectedCategories,
  keywordQuery,
  onToggleCategory,
  onClearKeywordQuery,
  onResetAnalysisFilter,
  onSelectGraph,
  onAddGraph,
  onRemoveGraph,
  onRemoveGraphKeyword,
  onClearGraphKeywords,
  onSelectDay,
}: AnalysisViewProps) {
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      const seen = localStorage.getItem(GRASS_TUTORIAL_SEEN_KEY);
      if (!seen) {
        setTutorialOpen(true);
      }
    } catch {
      // storage 접근 불가 환경 무시
    }
  }, []);

  const handleCloseTutorial = () => {
    setTutorialOpen(false);
    try {
      localStorage.setItem(GRASS_TUTORIAL_SEEN_KEY, '1');
    } catch {
      // ignore
    }
  };

  const currentYear = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    if (scopedRecords.length > 0) {
      for (const r of scopedRecords) {
        const y = Number(r.date.slice(0, 4));
        if (Number.isFinite(y) && y > 2000) years.add(y);
      }
    } else if (summary) {
      for (const d of summary.dates) {
        const y = Number(d.slice(0, 4));
        if (Number.isFinite(y) && y > 2000) years.add(y);
      }
    }
    return [...years].sort((a, b) => b - a);
  }, [scopedRecords, summary, currentYear]);

  const targetYear = pickedYear ?? currentYear;

  const fullGrid = useMemo(() => buildRangeGrid(targetYear, 0, 11), [targetYear]);
  const firstHalfGrid = useMemo(() => buildRangeGrid(targetYear, 0, 5), [targetYear]);
  const secondHalfGrid = useMemo(() => buildRangeGrid(targetYear, 6, 11), [targetYear]);

  const hasFilterChips =
    Boolean(keywordQuery.trim()) || selectedCategories.length < VISIBLE_KEYWORD_CATEGORIES.length;

  return (
    <div className="main-inner">
      {hasFilterChips && (
        <div className="active-filter-chips" role="region" aria-label="적용된 키워드 필터">
          {selectedCategories.length < VISIBLE_KEYWORD_CATEGORIES.length &&
            VISIBLE_KEYWORD_CATEGORIES.filter((c) => !selectedCategories.includes(c.id)).map(
              (c) => (
                <button
                  key={c.id}
                  type="button"
                  className="filter-chip"
                  onClick={() => onToggleCategory(c.id)}
                >
                  <span>#{c.label} 제외됨</span>
                  <X size={11} aria-hidden="true" />
                </button>
              )
            )}
          {keywordQuery.trim() && (
            <button type="button" className="filter-chip" onClick={onClearKeywordQuery}>
              <span>#검색: {keywordQuery.trim()}</span>
              <X size={11} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="ctrl-btn" onClick={onResetAnalysisFilter}>
            필터 초기화
          </button>
        </div>
      )}

      <div className="analysis-scope-bar analysis-toolbar">
        <div className="controls-group">
          <YearNavigator
            year={targetYear}
            availableYears={availableYears}
            onChangeYear={setPickedYear}
          />
          <button
            type="button"
            className={`ctrl-btn ${channelFilter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => onChangeChannelFilter('ALL')}
          >
            전체 7개사 ({totalRecordCount.toLocaleString()})
          </button>
          {CHANNELS.map((ch) => (
            <button
              key={ch.code}
              type="button"
              className={`ctrl-btn ${channelFilter === ch.code ? 'is-active' : ''}`}
              onClick={() => onChangeChannelFilter(ch.code)}
            >
              {ch.name}
            </button>
          ))}
        </div>

        <div className="analysis-toolbar-right">
          <button
            type="button"
            className="icon-btn analysis-help-btn"
            aria-label="잔디 그래프 사용법 보기"
            title="사용법 동영상 보기 (?)"
            onClick={() => setTutorialOpen(true)}
          >
            <HelpCircle size={17} />
          </button>
          <button
            type="button"
            className="ctrl-btn is-active analysis-add-graph-btn"
            onClick={onAddGraph}
          >
            <Plus size={14} />
            <span>그래프 추가</span>
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingStage
          messages={[
            '7개 홈쇼핑 누적 편성표를 불러오는 중입니다...',
            '방송 상품 키워드와 잔디 데이터를 분석하고 있습니다...',
            '잠시만 기다려 주세요, 곧 화면이 열립니다...',
          ]}
          subtitle="홈쇼핑 DB · 키워드 분석"
        />
      ) : (
        <div className="grass-graph-stack">
          {graphs.map((graph) => (
            <SingleGrassGraph
              key={graph.id}
              graph={graph}
              isSelected={graph.id === activeGraphId}
              canRemove={graphs.length > 1}
              isMobile={axis === 'mobile'}
              targetYear={targetYear}
              fullGrid={fullGrid}
              firstHalfGrid={firstHalfGrid}
              secondHalfGrid={secondHalfGrid}
              grassDisplay={grassDisplay}
              scopedRecords={scopedRecords}
              summary={summary}
              channelFilter={channelFilter}
              detailLoading={detailLoading}
              onSelect={() => onSelectGraph(graph.id)}
              onRemove={() => onRemoveGraph(graph.id)}
              onRemoveKeyword={(word) => onRemoveGraphKeyword(graph.id, word)}
              onClearKeywords={() => onClearGraphKeywords(graph.id)}
              onSelectDay={(day) => onSelectDay(graph.id, day)}
            />
          ))}
        </div>
      )}

      <GrassTutorialModal open={tutorialOpen} onClose={handleCloseTutorial} />
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, HelpCircle, Plus, X } from 'lucide-react';
import { CHANNELS } from '../data/channels';
import type { FlatAnalysisRecord } from '../hooks/useAnalysisData';
import type { GrassGraphState } from '../types/keyword';
import { GRASS_TUTORIAL_SEEN_KEY, GrassTutorialModal } from './GrassTutorialModal';
import { YearNavigator, getLogHeatLevel } from './YearNavigator';

interface AnalysisViewProps {
  totalRecordCount: number;
  scopedRecords: FlatAnalysisRecord[];
  loading: boolean;
  channelFilter: string;
  onChangeChannelFilter: (code: string) => void;
  graphs: GrassGraphState[];
  activeGraphId: string;
  onSelectGraph: (graphId: string) => void;
  onAddGraph: () => void;
  onRemoveGraph: (graphId: string) => void;
  onRemoveGraphKeyword: (graphId: string, word: string) => void;
  onClearGraphKeywords: (graphId: string) => void;
  onSelectDay: (graphId: string, day: string | null) => void;
}

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

function buildYearGrid(year: number) {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const dec31 = new Date(Date.UTC(year, 11, 31));
  const startDow = jan1.getUTCDay(); // 0=Sun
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

function recordMatchesKeywords(rec: FlatAnalysisRecord, keywords: string[]): boolean {
  if (keywords.length === 0) return true;
  for (const kw of keywords) {
    if (rec.tokens.includes(kw)) return true;
    if (rec.searchText.includes(kw.toLowerCase())) return true;
  }
  return false;
}

interface SingleGrassGraphProps {
  graph: GrassGraphState;
  isSelected: boolean;
  canRemove: boolean;
  targetYear: number;
  weeks: Array<Array<{ date: string | null; month: number }>>;
  monthStarts: Array<{ weekIdx: number; label: string }>;
  scopedRecords: FlatAnalysisRecord[];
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
  targetYear,
  weeks,
  monthStarts,
  scopedRecords,
  onSelect,
  onRemove,
  onRemoveKeyword,
  onClearKeywords,
  onSelectDay,
}: SingleGrassGraphProps) {
  const dayCountMap = useMemo(() => {
    const map = new Map<string, FlatAnalysisRecord[]>();
    for (const rec of scopedRecords) {
      if (!recordMatchesKeywords(rec, graph.keywords)) continue;
      const arr = map.get(rec.date);
      if (arr) arr.push(rec);
      else map.set(rec.date, [rec]);
    }
    return map;
  }, [scopedRecords, graph.keywords]);

  const { maxDayCount, totalMatched } = useMemo(() => {
    const yearPrefix = `${targetYear}-`;
    let max = 0;
    let total = 0;
    for (const [date, list] of dayCountMap.entries()) {
      if (!date.startsWith(yearPrefix)) continue;
      if (list.length > max) max = list.length;
      total += list.length;
    }
    return { maxDayCount: max, totalMatched: total };
  }, [dayCountMap, targetYear]);

  const dayItems = graph.selectedDay ? dayCountMap.get(graph.selectedDay) || [] : [];
  const kwSummary =
    graph.keywords.length > 0 ? graph.keywords.map((k) => `#${k}`).join(', ') : '전체 상품';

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
                  const cnt = dayCountMap.get(cell.date)?.length || 0;
                  const lv = getLogHeatLevel(cnt, maxDayCount);
                  const isPicked = graph.selectedDay === cell.date;
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      className={`grass-cell heat-${lv} ${isPicked ? 'is-picked' : ''}`}
                      title={`${cell.date} · ${kwSummary} · ${cnt}건`}
                      aria-label={`${cell.date} ${cnt}건`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect();
                        onSelectDay(cell.date);
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {graph.selectedDay && (
        <div className="grass-day-detail" onClick={(e) => e.stopPropagation()}>
          <div className="section-head-inline" style={{ marginBottom: '8px' }}>
            <strong>
              {graph.selectedDay} · {kwSummary} · {dayItems.length}건
            </strong>
            <button type="button" className="ctrl-btn" onClick={() => onSelectDay(null)}>
              닫기
            </button>
          </div>
          {dayItems.length === 0 ? (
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
 * SPEC 3.4 — 레일 '분석' 페이지
 * - 좌측 사이드바에서 분류별 키워드 순위를 선택/복수 선택(Ctrl+클릭)하면
 *   현재 하이라이트된 잔디그래프에 즉시 반영된다.
 * - '그래프 추가' 버튼으로 여러 잔디그래프를 나란히 비교할 수 있다.
 */
export function AnalysisView({
  totalRecordCount,
  scopedRecords,
  loading,
  channelFilter,
  onChangeChannelFilter,
  graphs,
  activeGraphId,
  onSelectGraph,
  onAddGraph,
  onRemoveGraph,
  onRemoveGraphKeyword,
  onClearGraphKeywords,
  onSelectDay,
}: AnalysisViewProps) {
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(false);

  // 잔디 그래프 탭 최초 진입 시 1회 자동 재생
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

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const r of scopedRecords) {
      const y = Number(r.date.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) years.add(y);
    }
    const sorted = [...years].sort((a, b) => b - a);
    return sorted.length > 0 ? sorted : [new Date().getFullYear()];
  }, [scopedRecords]);

  const targetYear = pickedYear ?? availableYears[0];

  const { weeks, monthStarts } = useMemo(() => buildYearGrid(targetYear), [targetYear]);

  return (
    <div className="main-inner">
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
        <div className="card-box">
          <p style={{ margin: 0, color: 'var(--muted)' }}>누적 데이터를 분석하는 중입니다…</p>
        </div>
      ) : (
        <div className="grass-graph-stack">
          {graphs.map((graph) => (
            <SingleGrassGraph
              key={graph.id}
              graph={graph}
              isSelected={graph.id === activeGraphId}
              canRemove={graphs.length > 1}
              targetYear={targetYear}
              weeks={weeks}
              monthStarts={monthStarts}
              scopedRecords={scopedRecords}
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

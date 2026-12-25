/**
 * @file CollectionCompletenessMatrix.tsx
 * @description 쇼핑몰별 수집 완성도(Final 100% · Partial 66% · Preview 33%) 잔디 매트릭스 그래프와 수동 최신화 버튼을 렌더링한다.
 */
import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CHANNELS } from '../data/channels';
import type { CrawlCompleteness, ScheduleIndex } from '../types/schedule';
import { nextIsoDay, resolveCompleteness } from '../utils/collectionFormat';

interface CollectionCompletenessMatrixProps {
  scheduleIndex: ScheduleIndex;
  onOpenScheduleInDb: (channelCode: string, dateStr: string) => void;
  onManualRefresh?: () => void;
  refreshing?: boolean;
}

type CellState = CrawlCompleteness | 'none';

interface AbsorbedEllipsis {
  key: string;
  startDate: string;
  endDate: string;
  omittedCount: number;
  states: Record<string, CellState>;
}

interface DayColumn {
  kind: 'day';
  date: string;
  states: Record<string, CellState>;
  /** 앞선 연속 생략 구간이 별도 열 없이 이 전환일 열의 미변화 행(rowSpan)에 통합된 경우 */
  absorbedPrev?: AbsorbedEllipsis;
}

interface EllipsisColumn {
  kind: 'ellipsis';
  key: string;
  startDate: string;
  endDate: string;
  omittedCount: number;
  states: Record<string, CellState>;
}

type MatrixColumn = DayColumn | EllipsisColumn;

const STATE_LABEL: Record<CellState, string> = {
  final: 'final (100%)',
  partial: 'partial (66%)',
  preview: 'preview (33%)',
  none: '미수집 (0%)',
};

function resolveCellState(
  index: ScheduleIndex,
  channelCode: string,
  dateStr: string,
  channelDateSets: Map<string, Set<string>>
): CellState {
  if (!channelDateSets.get(channelCode)?.has(dateStr)) {
    return 'none';
  }
  return resolveCompleteness(index, channelCode, dateStr);
}

/**
 * 수집데이터 > 일자별 실제 수집량 아래에 배치하는 쇼핑몰별 수집 완성도 잔디 그래프
 * - 세로축: 7개 쇼핑몰 / 가로축: 날짜 (1칸 = 1일)
 * - 각 칸: final 100% · partial 66% · preview 33% · 미수집 0%
 * - 연속된 날짜의 7개사 패턴이 모두 동일하면(4일 이상) 중간 기간을 `...`으로 생략 (클릭 시 펼침/접기)
 */
export function CollectionCompletenessMatrix({
  scheduleIndex,
  onOpenScheduleInDb,
  onManualRefresh,
  refreshing = false,
}: CollectionCompletenessMatrixProps) {
  const [expandAll, setExpandAll] = useState<boolean>(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  const { allDayCols, minDate, maxDate } = useMemo(() => {
    const channelDateSets = new Map<string, Set<string>>();
    let minD = '';
    let maxD = '';

    for (const ch of CHANNELS) {
      const dates = scheduleIndex.channels?.[ch.code] || [];
      channelDateSets.set(ch.code, new Set(dates));
      for (const d of dates) {
        if (!minD || d < minD) minD = d;
        if (!maxD || d > maxD) maxD = d;
      }
    }

    if (!minD || !maxD) {
      return { allDayCols: [] as DayColumn[], minDate: '', maxDate: '' };
    }

    const cols: DayColumn[] = [];
    let cur = minD;
    for (let guard = 0; guard < 1830 && cur <= maxD; guard++) {
      const states: Record<string, CellState> = {};
      for (const ch of CHANNELS) {
        states[ch.code] = resolveCellState(scheduleIndex, ch.code, cur, channelDateSets);
      }
      cols.push({ kind: 'day', date: cur, states });
      cur = nextIsoDay(cur);
    }

    return { allDayCols: cols, minDate: minD, maxDate: maxD };
  }, [scheduleIndex]);

  // 연속 동일 패턴(4일 이상) 구간을 압축
  // 인접한 두 압축 구간이 바로 이어지는 경우(예: 08-21..12-13 뒤 바로 12-14..12-23),
  // 앞 구간의 끝날(12-13)은 생략해 [21] [··· 114일] [14] [··· 8일] [23] 형태로 최소화한다.
  const { visibleCols, hasOmittedRuns } = useMemo(() => {
    if (allDayCols.length === 0) {
      return { visibleCols: [] as MatrixColumn[], hasOmittedRuns: false };
    }

    const sigOf = (col: DayColumn) => CHANNELS.map((ch) => col.states[ch.code]).join('|');

    interface Run {
      start: number;
      end: number;
    }
    const runs: Run[] = [];
    let i = 0;
    while (i < allDayCols.length) {
      const baseSig = sigOf(allDayCols[i]);
      let j = i;
      while (j + 1 < allDayCols.length && sigOf(allDayCols[j + 1]) === baseSig) {
        j++;
      }
      runs.push({ start: i, end: j });
      i = j + 1;
    }

    const out: MatrixColumn[] = [];
    let anyOmitted = false;
    let pendingAbsorbed: AbsorbedEllipsis | undefined;

    for (let rIdx = 0; rIdx < runs.length; rIdx++) {
      const run = runs[rIdx];
      const runLen = run.end - run.start + 1;
      const nextRun = runs[rIdx + 1];
      const nextIsCompressed = Boolean(nextRun && nextRun.end - nextRun.start + 1 >= 4);

      if (runLen >= 4) {
        anyOmitted = true;
        const mergeIntoNext = nextIsCompressed;
        const omitEndIdx = mergeIntoNext ? run.end : run.end - 1;
        const runKey = `${allDayCols[run.start + 1].date}_${allDayCols[omitEndIdx].date}`;
        const isExpanded = expandAll || expandedKeys.has(runKey);
        if (isExpanded) {
          for (let k = run.start; k <= run.end; k++) {
            const col = allDayCols[k];
            if (k === run.start && pendingAbsorbed) {
              out.push({ ...col, absorbedPrev: pendingAbsorbed });
              pendingAbsorbed = undefined;
            } else {
              out.push(col);
            }
          }
        } else {
          const firstCol = pendingAbsorbed
            ? { ...allDayCols[run.start], absorbedPrev: pendingAbsorbed }
            : allDayCols[run.start];
          pendingAbsorbed = undefined;
          out.push(firstCol);

          const ellipsisInfo: AbsorbedEllipsis = {
            key: runKey,
            startDate: allDayCols[run.start + 1].date,
            endDate: allDayCols[omitEndIdx].date,
            omittedCount: omitEndIdx - run.start,
            states: allDayCols[run.start].states,
          };

          if (mergeIntoNext) {
            // 별도 ... 열을 만들지 않고 바로 다음 전환일 열의 미변화 행(rowSpan)에 세로 '+N일'로 통합
            pendingAbsorbed = ellipsisInfo;
          } else {
            out.push({ kind: 'ellipsis', ...ellipsisInfo });
            out.push(allDayCols[run.end]);
          }
        }
      } else {
        for (let k = run.start; k <= run.end; k++) {
          const col = allDayCols[k];
          if (k === run.start && pendingAbsorbed) {
            out.push({ ...col, absorbedPrev: pendingAbsorbed });
            pendingAbsorbed = undefined;
          } else {
            out.push(col);
          }
        }
      }
    }

    return { visibleCols: out, hasOmittedRuns: anyOmitted };
  }, [allDayCols, expandAll, expandedKeys]);

  // 각 열별로 absorbedPrev 통합 시 세로 병합(rowSpan)할 연속 미변화 채널 구간 계산
  const absorbedSpanMap = useMemo(() => {
    const map = new Map<number, Map<number, { span: number; skip: boolean }>>();
    visibleCols.forEach((col, colIdx) => {
      if (col.kind !== 'day' || !col.absorbedPrev) return;
      const prevStates = col.absorbedPrev.states;
      const rowMap = new Map<number, { span: number; skip: boolean }>();
      let r = 0;
      while (r < CHANNELS.length) {
        const chCode = CHANNELS[r].code;
        if (prevStates[chCode] === col.states[chCode]) {
          let endR = r;
          while (
            endR + 1 < CHANNELS.length &&
            prevStates[CHANNELS[endR + 1].code] === col.states[CHANNELS[endR + 1].code]
          ) {
            endR++;
          }
          const span = endR - r + 1;
          rowMap.set(r, { span, skip: false });
          for (let k = r + 1; k <= endR; k++) {
            rowMap.set(k, { span: 0, skip: true });
          }
          r = endR + 1;
        } else {
          r++;
        }
      }
      map.set(colIdx, rowMap);
    });
    return map;
  }, [visibleCols]);

  // 2행 헤더 구성: 같은 월의 연속 열(같은 월 내부의 ellipsis 포함)을 colSpan으로 묶어 1회만 왼쪽 정렬 표기
  const { monthHeaderGroups, inMonthEllipsisKeys } = useMemo(() => {
    type HeaderItem =
      | { kind: 'month'; key: string; label: string; colSpan: number }
      | { kind: 'ellipsis'; col: EllipsisColumn };

    const getSingleMonth = (col: MatrixColumn): string | null => {
      if (col.kind === 'day') return col.date.slice(0, 7);
      const sm = col.startDate.slice(0, 7);
      const em = col.endDate.slice(0, 7);
      return sm === em ? sm : null;
    };

    const items: HeaderItem[] = [];
    const inMonthKeys = new Set<string>();
    let lastYear = '';
    let idx = 0;

    while (idx < visibleCols.length) {
      const col = visibleCols[idx];
      const ym = getSingleMonth(col);

      if (!ym) {
        const elCol = col as EllipsisColumn;
        items.push({ kind: 'ellipsis', col: elCol });
        lastYear = elCol.endDate.slice(0, 4);
        idx++;
        continue;
      }

      const year = ym.slice(0, 4);
      const monthNum = Number(ym.slice(5, 7));
      let span = 0;
      while (idx + span < visibleCols.length && getSingleMonth(visibleCols[idx + span]) === ym) {
        const c = visibleCols[idx + span];
        if (c.kind === 'ellipsis') inMonthKeys.add(c.key);
        span++;
      }

      const showYear = !lastYear || lastYear !== year;
      const label = showYear ? `'${year.slice(2)}.${monthNum}` : `${monthNum}월`;
      items.push({ kind: 'month', key: `${ym}-${idx}`, label, colSpan: span });
      lastYear = year;
      idx += span;
    }

    return { monthHeaderGroups: items, inMonthEllipsisKeys: inMonthKeys };
  }, [visibleCols]);

  const toggleEllipsisKey = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (allDayCols.length === 0) return null;

  return (
    <section
      className="card-box collection-section completeness-matrix-section"
      aria-label="쇼핑몰별 수집 완성도 잔디 그래프"
    >
      <div className="section-head-inline completeness-matrix-head">
        <div className="trend-chart-title-wrap">
          <h2>쇼핑몰별 수집 완성도</h2>
          <span className="badge">
            {minDate} ~ {maxDate} ({allDayCols.length}일)
          </span>
        </div>

        <div className="completeness-head-tools">
          <div className="completeness-legend" aria-label="수집 완성도 범례">
            <span className="completeness-legend-item">
              <span className="cm-swatch is-none" />
              <span>0%</span>
            </span>
            <span className="completeness-legend-item">
              <span className="cm-swatch is-preview" />
              <span>preview 33%</span>
            </span>
            <span className="completeness-legend-item">
              <span className="cm-swatch is-partial" />
              <span>partial 66%</span>
            </span>
            <span className="completeness-legend-item">
              <span className="cm-swatch is-final" />
              <span>final 100%</span>
            </span>
          </div>

          {hasOmittedRuns && (
            <button
              type="button"
              className="ctrl-btn"
              onClick={() => {
                setExpandAll((prev) => !prev);
                setExpandedKeys(new Set());
              }}
            >
              {expandAll ? '동일 구간 생략(...)' : '전체 날짜 펼치기'}
            </button>
          )}

          {onManualRefresh && (
            <button
              type="button"
              className="ctrl-btn cm-refresh-btn"
              disabled={refreshing}
              title="최신 수집 인덱스(index.json)를 즉시 다시 불러옵니다"
              onClick={onManualRefresh}
            >
              <RefreshCw
                size={13}
                className={refreshing ? 'hs-spin-icon' : undefined}
                aria-hidden="true"
              />
              <span>{refreshing ? '최신화 중…' : '수동 최신화'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="cm-scroll">
        <table className="cm-table">
          <thead>
            <tr className="cm-month-row">
              <th className="cm-ch-th" scope="col" rowSpan={2}>
                쇼핑몰
              </th>
              {monthHeaderGroups.map((item) => {
                if (item.kind === 'ellipsis') {
                  const col = item.col;
                  return (
                    <th
                      key={`el-${col.key}`}
                      className="cm-date-th cm-ellipsis-th"
                      scope="col"
                      rowSpan={2}
                    >
                      <button
                        type="button"
                        className="cm-ellipsis-head-btn"
                        title={`${col.startDate} ~ ${col.endDate} (${col.omittedCount}일 동일 패턴 생략 · 클릭하여 펼치기)`}
                        onClick={() => toggleEllipsisKey(col.key)}
                      >
                        <span className="cm-ellipsis-dots">···</span>
                        <span className="cm-ellipsis-days">{col.omittedCount}일</span>
                      </button>
                    </th>
                  );
                }

                return (
                  <th
                    key={item.key}
                    className="cm-month-th"
                    scope="colgroup"
                    colSpan={item.colSpan}
                  >
                    {item.label}
                  </th>
                );
              })}
            </tr>
            <tr className="cm-day-row">
              {visibleCols.map((col) => {
                if (col.kind === 'ellipsis') {
                  if (!inMonthEllipsisKeys.has(col.key)) return null;
                  return (
                    <th key={`el-day-${col.key}`} className="cm-day-th cm-ellipsis-day-th" scope="col">
                      <button
                        type="button"
                        className="cm-ellipsis-head-btn"
                        title={`${col.startDate} ~ ${col.endDate} (${col.omittedCount}일 동일 패턴 생략 · 클릭하여 펼치기)`}
                        onClick={() => toggleEllipsisKey(col.key)}
                      >
                        <span className="cm-ellipsis-days">+{col.omittedCount}일</span>
                      </button>
                    </th>
                  );
                }
                return (
                  <th key={col.date} className="cm-day-th" scope="col" title={col.date}>
                    {col.date.slice(8, 10)}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {CHANNELS.map((ch, rowIdx) => (
              <tr key={ch.code}>
                <th className="cm-ch-label" scope="row">
                  {ch.name}
                </th>
                {visibleCols.map((col, colIdx) => {
                  const st = col.states[ch.code];
                  if (col.kind === 'ellipsis') {
                    return (
                      <td key={`${ch.code}-el-${col.key}`} className="cm-td cm-ellipsis-td">
                        <button
                          type="button"
                          className={`cm-ellipsis-cell is-${st}`}
                          title={`${ch.name} · ${col.startDate} ~ ${col.endDate} (${col.omittedCount}일 모두 ${STATE_LABEL[st]} · 클릭하여 펼치기)`}
                          aria-label={`${ch.name} ${col.startDate}부터 ${col.endDate}까지 ${col.omittedCount}일 ${STATE_LABEL[st]}`}
                          onClick={() => toggleEllipsisKey(col.key)}
                        >
                          ···
                        </button>
                      </td>
                    );
                  }

                  // 앞선 생략 구간이 통합된 전환일 열: 미변화 연속 행을 rowSpan으로 합쳐 '+N일' 세로 표기
                  const spanInfo = absorbedSpanMap.get(colIdx)?.get(rowIdx);
                  if (spanInfo?.skip) {
                    return null;
                  }
                  if (spanInfo && col.absorbedPrev) {
                    const ab = col.absorbedPrev;
                    return (
                      <td
                        key={`${ch.code}-${col.date}-merged`}
                        className="cm-td cm-merged-ellipsis-td"
                        rowSpan={spanInfo.span}
                      >
                        <button
                          type="button"
                          className="cm-merged-ellipsis-btn"
                          title={`${ab.startDate} ~ ${ab.endDate} (+${ab.omittedCount}일) 및 ${col.date} 모두 동일(${STATE_LABEL[st]}) · 클릭하여 펼치기`}
                          aria-label={`${ab.startDate}부터 ${ab.endDate}까지 +${ab.omittedCount}일 동일 구간 생략`}
                          onClick={() => toggleEllipsisKey(ab.key)}
                        >
                          {spanInfo.span >= 2 ? `+${ab.omittedCount}일` : '···'}
                        </button>
                      </td>
                    );
                  }

                  const cnt = scheduleIndex.counts?.[ch.code]?.[col.date] ?? 0;
                  const scannedAt = scheduleIndex.scanned_at?.[ch.code]?.[col.date] || '';
                  const scanNote = scannedAt ? ` · 수집 ${scannedAt.slice(0, 16).replace('T', ' ')}` : '';
                  const absorbedNote = col.absorbedPrev
                    ? ` (이전 ${col.absorbedPrev.startDate}~${col.absorbedPrev.endDate} ${col.absorbedPrev.omittedCount}일 ${STATE_LABEL[col.absorbedPrev.states[ch.code]]})`
                    : '';
                  const disabled = st === 'none';

                  return (
                    <td key={`${ch.code}-${col.date}`} className="cm-td">
                      <button
                        type="button"
                        className={`cm-cell is-${st}`}
                        disabled={disabled}
                        title={`${ch.name} · ${col.date} · ${STATE_LABEL[st]}${cnt > 0 ? ` · ${cnt.toLocaleString()}건` : ''}${scanNote}${absorbedNote}`}
                        aria-label={`${ch.name} ${col.date} ${STATE_LABEL[st]}`}
                        onClick={() => onOpenScheduleInDb(ch.code, col.date)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

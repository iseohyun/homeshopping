import { useMemo, useState } from 'react';
import { CHANNELS } from '../data/channels';
import type { CrawlCompleteness, ScheduleIndex } from '../types/schedule';

interface CollectionCompletenessMatrixProps {
  scheduleIndex: ScheduleIndex;
  onOpenScheduleInDb: (channelCode: string, dateStr: string) => void;
}

type CellState = CrawlCompleteness | 'none';

interface DayColumn {
  kind: 'day';
  date: string;
  states: Record<string, CellState>;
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

function extractKstDate(iso: string | undefined): string | null {
  if (!iso) return null;
  if (iso.endsWith('+09:00') && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    return iso.slice(0, 10);
  }
  const ms = Date.parse(iso);
  if (Number.isFinite(ms)) {
    return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function nextIsoDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

function resolveCellState(
  index: ScheduleIndex,
  channelCode: string,
  dateStr: string,
  channelDateSets: Map<string, Set<string>>
): CellState {
  if (!channelDateSets.get(channelCode)?.has(dateStr)) {
    return 'none';
  }
  const explicit = index.completeness?.[channelCode]?.[dateStr];
  if (explicit === 'final' || explicit === 'partial' || explicit === 'preview') {
    return explicit;
  }
  const scannedDate = extractKstDate(index.scanned_at?.[channelCode]?.[dateStr]);
  if (!scannedDate) return 'partial';
  if (scannedDate < dateStr) return 'preview';
  if (scannedDate === dateStr) return 'partial';
  return 'final';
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

  // 연속 동일 패턴(4일 이상) 구간을 첫날 · ... · 끝날 로 압축
  const { visibleCols, hasOmittedRuns } = useMemo(() => {
    if (allDayCols.length === 0) {
      return { visibleCols: [] as MatrixColumn[], hasOmittedRuns: false };
    }

    const sigOf = (col: DayColumn) => CHANNELS.map((ch) => col.states[ch.code]).join('|');
    const out: MatrixColumn[] = [];
    let anyOmitted = false;

    let i = 0;
    while (i < allDayCols.length) {
      const baseSig = sigOf(allDayCols[i]);
      let j = i;
      while (j + 1 < allDayCols.length && sigOf(allDayCols[j + 1]) === baseSig) {
        j++;
      }

      const runLen = j - i + 1;
      if (runLen >= 4) {
        anyOmitted = true;
        const runKey = `${allDayCols[i + 1].date}_${allDayCols[j - 1].date}`;
        const isExpanded = expandAll || expandedKeys.has(runKey);
        if (isExpanded) {
          for (let k = i; k <= j; k++) out.push(allDayCols[k]);
        } else {
          out.push(allDayCols[i]);
          out.push({
            kind: 'ellipsis',
            key: runKey,
            startDate: allDayCols[i + 1].date,
            endDate: allDayCols[j - 1].date,
            omittedCount: runLen - 2,
            states: allDayCols[i].states,
          });
          out.push(allDayCols[j]);
        }
      } else {
        for (let k = i; k <= j; k++) out.push(allDayCols[k]);
      }

      i = j + 1;
    }

    return { visibleCols: out, hasOmittedRuns: anyOmitted };
  }, [allDayCols, expandAll, expandedKeys]);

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
        </div>
      </div>

      <div className="cm-scroll">
        <table className="cm-table">
          <thead>
            <tr>
              <th className="cm-ch-th" scope="col">
                쇼핑몰
              </th>
              {visibleCols.map((col, idx) => {
                if (col.kind === 'ellipsis') {
                  return (
                    <th key={`el-${col.key}`} className="cm-date-th cm-ellipsis-th" scope="col">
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

                const prevCol = idx > 0 ? visibleCols[idx - 1] : null;
                const prevYear =
                  prevCol && prevCol.kind === 'day'
                    ? prevCol.date.slice(0, 4)
                    : prevCol && prevCol.kind === 'ellipsis'
                      ? prevCol.endDate.slice(0, 4)
                      : '';
                const curYear = col.date.slice(0, 4);
                const showYear = idx === 0 || (prevYear && prevYear !== curYear);

                return (
                  <th key={col.date} className="cm-date-th" scope="col" title={col.date}>
                    <span className="cm-date-top">
                      {showYear ? `'${curYear.slice(2)}.${Number(col.date.slice(5, 7))}` : `${Number(col.date.slice(5, 7))}월`}
                    </span>
                    <span className="cm-date-day">{col.date.slice(8, 10)}</span>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {CHANNELS.map((ch) => (
              <tr key={ch.code}>
                <th className="cm-ch-label" scope="row">
                  {ch.name}
                </th>
                {visibleCols.map((col) => {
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

                  const cnt = scheduleIndex.counts?.[ch.code]?.[col.date] ?? 0;
                  const scannedAt = scheduleIndex.scanned_at?.[ch.code]?.[col.date] || '';
                  const scanNote = scannedAt ? ` · 수집 ${scannedAt.slice(0, 16).replace('T', ' ')}` : '';
                  const disabled = st === 'none';

                  return (
                    <td key={`${ch.code}-${col.date}`} className="cm-td">
                      <button
                        type="button"
                        className={`cm-cell is-${st}`}
                        disabled={disabled}
                        title={`${ch.name} · ${col.date} · ${STATE_LABEL[st]}${cnt > 0 ? ` · ${cnt.toLocaleString()}건` : ''}${scanNote}`}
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

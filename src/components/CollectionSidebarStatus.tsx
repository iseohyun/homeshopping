/**
 * @file CollectionSidebarStatus.tsx
 * @description 수집데이터 사이드바의 7개 쇼핑몰별 접기/펼치기 수집기록(Final 날짜 범위, Partial·Preview 일자 목록)을 렌더링한다.
 */
import { useMemo } from 'react';
import { CHANNELS } from '../data/channels';
import type { ScheduleIndex } from '../types/schedule';
import { nextIsoDay, resolveCompleteness } from '../utils/collectionFormat';

interface CollectionSidebarStatusProps {
  scheduleIndex: ScheduleIndex | null;
  onOpenSchedule: (channelCode: string, dateStr: string) => void;
}

interface DateRangeSegment {
  start: string;
  end: string;
  days: number;
}

interface ChannelCollectionStatus {
  code: string;
  name: string;
  totalDays: number;
  finalRanges: DateRangeSegment[];
  finalCount: number;
  partialDates: string[];
  previewDates: string[];
}

/**
 * 오름차순 날짜 배열을 연속된 구간(start ~ end) 배열로 압축한다.
 */
function compressDateRanges(sortedAscDates: string[]): DateRangeSegment[] {
  if (sortedAscDates.length === 0) return [];
  const ranges: DateRangeSegment[] = [];
  let start = sortedAscDates[0];
  let prev = sortedAscDates[0];
  let days = 1;

  for (let i = 1; i < sortedAscDates.length; i++) {
    const cur = sortedAscDates[i];
    if (cur === nextIsoDay(prev)) {
      prev = cur;
      days++;
    } else {
      ranges.push({ start, end: prev, days });
      start = cur;
      prev = cur;
      days = 1;
    }
  }
  ranges.push({ start, end: prev, days });
  return ranges;
}

/**
 * 수집데이터 사이드바: 7개 쇼핑몰별 수집기록 (펼치기/접기)
 * - final: 연속 날짜 범위로 압축 표시
 * - partial: 당일 미확정 수집 날짜 리스트
 * - preview: 사전 수집된 미래 편성표 날짜 리스트
 */
export function CollectionSidebarStatus({
  scheduleIndex,
  onOpenSchedule,
}: CollectionSidebarStatusProps) {
  const channelStatuses = useMemo<ChannelCollectionStatus[]>(() => {
    if (!scheduleIndex) return [];
    return CHANNELS.map((ch) => {
      const dates = [...(scheduleIndex.channels?.[ch.code] || [])].sort((a, b) =>
        a.localeCompare(b)
      );
      const finals: string[] = [];
      const partials: string[] = [];
      const previews: string[] = [];

      for (const d of dates) {
        const st = resolveCompleteness(scheduleIndex, ch.code, d);
        if (st === 'final') finals.push(d);
        else if (st === 'partial') partials.push(d);
        else previews.push(d);
      }

      return {
        code: ch.code,
        name: ch.name,
        totalDays: dates.length,
        finalRanges: compressDateRanges(finals),
        finalCount: finals.length,
        partialDates: partials.sort((a, b) => b.localeCompare(a)),
        previewDates: previews.sort((a, b) => a.localeCompare(b)),
      };
    });
  }, [scheduleIndex]);

  if (!scheduleIndex) return null;

  return (
    <div className="collection-status-section">
      <p className="panel-section-title">쇼핑몰별 수집기록 (7개사)</p>
      <div className="collection-ch-list">
        {channelStatuses.map((ch) => {
          const pendingCnt = ch.partialDates.length + ch.previewDates.length;
          return (
            <details key={ch.code} className="collection-ch-accordion">
              <summary className="collection-ch-summary">
                <span className="collection-ch-name">{ch.name}</span>
                <span className="collection-ch-badges">
                  <span className="badge">{ch.totalDays}일</span>
                  {pendingCnt > 0 && (
                    <span className="badge collection-pending-badge" title="partial + preview">
                      +{pendingCnt}
                    </span>
                  )}
                </span>
              </summary>

              <div className="collection-ch-body">
                {/* final: 날짜 범위 */}
                <div className="collection-state-block">
                  <div className="collection-state-head">
                    <span className="collection-state-tag is-final">final</span>
                    <span className="collection-state-count">{ch.finalCount}일</span>
                  </div>
                  {ch.finalRanges.length === 0 ? (
                    <div className="collection-state-empty">없음</div>
                  ) : (
                    <ul className="collection-range-list">
                      {ch.finalRanges.map((seg) => (
                        <li key={`${seg.start}_${seg.end}`}>
                          <span className="collection-range-text">
                            {seg.start === seg.end ? seg.start : `${seg.start} ~ ${seg.end}`}
                          </span>
                          <span className="collection-range-days">({seg.days}일)</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* partial: 날짜 리스트 */}
                <div className="collection-state-block">
                  <div className="collection-state-head">
                    <span className="collection-state-tag is-partial">partial</span>
                    <span className="collection-state-count">{ch.partialDates.length}일</span>
                  </div>
                  {ch.partialDates.length === 0 ? (
                    <div className="collection-state-empty">없음</div>
                  ) : (
                    <div className="collection-date-chips">
                      {ch.partialDates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          className="collection-date-chip"
                          title={`${ch.name} ${d} 편성표 열기`}
                          onClick={() => onOpenSchedule(ch.code, d)}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* preview: 날짜 리스트 */}
                <div className="collection-state-block">
                  <div className="collection-state-head">
                    <span className="collection-state-tag is-preview">preview</span>
                    <span className="collection-state-count">{ch.previewDates.length}일</span>
                  </div>
                  {ch.previewDates.length === 0 ? (
                    <div className="collection-state-empty">없음</div>
                  ) : (
                    <div className="collection-date-chips">
                      {ch.previewDates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          className="collection-date-chip"
                          title={`${ch.name} ${d} 편성표 열기`}
                          onClick={() => onOpenSchedule(ch.code, d)}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

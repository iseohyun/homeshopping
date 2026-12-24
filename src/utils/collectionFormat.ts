/**
 * 수집 데이터 공용 포맷 · KST 날짜 · 완성도 판정 유틸리티
 * - CollectionDataView ↔ CollectionTrendChart 간 순환 참조를 제거하고
 *   여러 뷰에 중복되어 있던 KST 날짜/완성도/용량 포맷 함수를 단일 원본으로 통합한다.
 */

import type { CrawlCompleteness, ScheduleIndex } from '../types/schedule';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatMbNumber(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0';
  return (bytes / (1024 * 1024)).toLocaleString('ko-KR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/**
 * ISO 타임스탬프 문자열에서 KST(+09:00) 기준 날짜(YYYY-MM-DD)를 추출한다.
 */
export function extractKstDate(iso?: string | null): string | null {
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

/**
 * YYYY-MM-DD 문자열을 지정 일수(daysDelta)만큼 이동한 YYYY-MM-DD를 반환한다.
 */
export function shiftIsoDate(isoDate: string, daysDelta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysDelta));
  return dt.toISOString().slice(0, 10);
}

export function nextIsoDay(isoDate: string): string {
  return shiftIsoDate(isoDate, 1);
}

/**
 * scheduleIndex에서 특정 채널×날짜의 수집 완성도(final / partial / preview)를 판정한다.
 * index.completeness가 없는 구판 인덱스에서는 scanned_at과 방송일을 비교해 폴백 계산한다.
 */
export function resolveCompleteness(
  index: ScheduleIndex,
  channelCode: string,
  dateStr: string
): CrawlCompleteness {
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

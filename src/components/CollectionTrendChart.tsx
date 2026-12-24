import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, Layers, Loader2, Search, X } from 'lucide-react';
import { CHANNELS } from '../data/channels';
import type { FlatAnalysisRecord } from '../hooks/useAnalysisData';
import type { ScheduleIndex } from '../types/schedule';
import { formatBytes } from './CollectionDataView';

export type ChartGranularity = 'day' | 'week' | 'month';
export type ChartRange = '7d' | '1m' | '1y' | 'all';
export type ChartMetric = 'count' | 'files' | 'bytes';
export type ChartStackMode = 'total' | 'stacked';
export type ChartDateBasis = 'collected' | 'broadcast';

interface CollectionTrendChartProps {
  scheduleIndex: ScheduleIndex;
  analysisRecords: FlatAnalysisRecord[];
  analysisLoading: boolean;
}

interface ChartBucket {
  key: string;
  startDate: string;
  endDate: string;
  label: string;
  tooltipTitle: string;
  total: number;
  fileCount: number;
  byChannel: Record<string, number>;
  filesByChannel: Record<string, number>;
}

const CHANNEL_COLORS: Record<string, string> = {
  CJ: '#2563eb',
  HMALL: '#059669',
  GS: '#ea580c',
  LOTTE: '#dc2626',
  NS: '#7c3aed',
  HNS: '#0891b2',
  GONGYOUNG: '#ca8a04',
};

const RANGE_OPTIONS: Array<{
  id: ChartRange;
  label: string;
  allowedUnits: ChartGranularity[];
}> = [
  { id: '7d', label: '7일', allowedUnits: ['day'] },
  { id: '1m', label: '한달', allowedUnits: ['day'] },
  { id: '1y', label: '1년', allowedUnits: ['day', 'week', 'month'] },
  { id: 'all', label: '전체', allowedUnits: ['day', 'week', 'month'] },
];

const UNIT_OPTIONS: Array<{ id: ChartGranularity; label: string }> = [
  { id: 'day', label: '일' },
  { id: 'week', label: '주' },
  { id: 'month', label: '월' },
];

function getTodayKstIso(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * scanned_at ISO 문자열에서 KST 기준 날짜(YYYY-MM-DD)를 추출한다.
 * - +09:00 오프셋이 이미 포함된 KST 문자열은 앞 10자리를 그대로 사용
 * - UTC(Z) 또는 다른 오프셋 문자열은 KST(+09:00)로 환산해 날짜 추출
 */
function extractKstDateFromTimestamp(iso: string | undefined | null): string | null {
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

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIsoUtc(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const dt = parseIsoUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return toIsoUtc(dt);
}

/** ISO 주 시작일(월요일) 반환 */
function getWeekStartIso(iso: string): string {
  const dt = parseIsoUtc(iso);
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return toIsoUtc(dt);
}

function getMonthKey(iso: string): string {
  return iso.slice(0, 7);
}

function addMonths(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getMonthLastDate(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m, 0));
  return toIsoUtc(dt);
}

function computeNiceAxis(maxValue: number, tickCount = 4): { niceMax: number; ticks: number[] } {
  if (maxValue <= 0) {
    return { niceMax: 4, ticks: [0, 1, 2, 3, 4] };
  }
  const rawStep = maxValue / tickCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let step: number;
  if (norm <= 1) step = 1 * mag;
  else if (norm <= 2) step = 2 * mag;
  else if (norm <= 2.5) step = 2.5 * mag;
  else if (norm <= 5) step = 5 * mag;
  else step = 10 * mag;

  const niceMax = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  const count = Math.round(niceMax / step);
  for (let i = 0; i <= count; i++) {
    ticks.push(Math.round(i * step * 1000) / 1000);
  }
  return { niceMax, ticks };
}

function formatAxisValue(val: number, metric: ChartMetric): string {
  if (metric === 'bytes') {
    if (val === 0) return '0';
    if (val >= 1024 * 1024 * 1024) return `${(val / (1024 * 1024 * 1024)).toFixed(1)}G`;
    if (val >= 1024 * 1024) return `${(val / (1024 * 1024)).toFixed(val >= 10 * 1024 * 1024 ? 0 : 1)}M`;
    if (val >= 1024) return `${Math.round(val / 1024)}K`;
    return `${val}B`;
  }
  if (val >= 10000) return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return val.toLocaleString('ko-KR');
}

function formatMetricValue(val: number, metric: ChartMetric): string {
  if (metric === 'bytes') return val > 0 ? formatBytes(val) : '0 B';
  if (metric === 'files') return `${val.toLocaleString('ko-KR')}개 파일`;
  return `${val.toLocaleString('ko-KR')}건`;
}

/**
 * 분석 > 수집데이터 최상단 수집량 추이 그래프
 * - 기본 가로축: 수집일(scanned_at) 기준 — "그 날 실제로 몇 개의 데이터를 수집했는지" 표시 (방송일 기준 전환 가능)
 * - 세로축: 수집 데이터양 (상품 건수 기본 / 파일 수 / 용량 전환 가능, 검색어 입력 시 상품 건수 고정)
 * - 필터: 쇼핑몰 복수 선택(기본 전체) + 검색어 필터(상품명·브랜드·카테고리)
 * - 길이: 7일(일) · 한달(일, 기본) · 1년(월/주/일) · 전체(월/주/일) + ◀ ▶ 기간 이동
 */
export function CollectionTrendChart({
  scheduleIndex,
  analysisRecords,
  analysisLoading,
}: CollectionTrendChartProps) {
  const allChannelCodes = useMemo(() => CHANNELS.map((c) => c.code), []);
  const todayIso = useMemo(() => getTodayKstIso(), []);

  // (channelCode:broadcastDate) -> KST 수집일(YYYY-MM-DD) 매핑 테이블 + 기준별 최소/최대 날짜
  const { scannedDateLookup, collectedBounds, broadcastBounds } = useMemo(() => {
    const lookup = new Map<string, string>();
    let minCol = '';
    let maxCol = '';
    let minBcast = '';
    let maxBcast = '';

    for (const ch of CHANNELS) {
      for (const bDate of scheduleIndex.channels?.[ch.code] || []) {
        if (!minBcast || bDate < minBcast) minBcast = bDate;
        if (!maxBcast || bDate > maxBcast) maxBcast = bDate;

        const scanDay = extractKstDateFromTimestamp(scheduleIndex.scanned_at?.[ch.code]?.[bDate]);
        if (scanDay) {
          lookup.set(`${ch.code}:${bDate}`, scanDay);
          if (!minCol || scanDay < minCol) minCol = scanDay;
          if (!maxCol || scanDay > maxCol) maxCol = scanDay;
        }
      }
    }

    return {
      scannedDateLookup: lookup,
      collectedBounds: {
        min: minCol || todayIso,
        max: maxCol && maxCol > todayIso ? maxCol : todayIso,
      },
      broadcastBounds: {
        min: minBcast || todayIso,
        max: maxBcast || todayIso,
      },
    };
  }, [scheduleIndex, todayIso]);

  const [dateBasis, setDateBasis] = useState<ChartDateBasis>('collected');
  const [selectedChannels, setSelectedChannels] = useState<string[]>(allChannelCodes);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [range, setRange] = useState<ChartRange>('1m');
  const [granularity, setGranularity] = useState<ChartGranularity>('day');
  const [anchorEndDate, setAnchorEndDate] = useState<string>(() => todayIso);
  const [metric, setMetric] = useState<ChartMetric>('count');
  const [stackMode, setStackMode] = useState<ChartStackMode>('total');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(820);

  const activeBounds = dateBasis === 'collected' ? collectedBounds : broadcastBounds;
  const minDate = activeBounds.min;
  const maxDate = activeBounds.max;

  const defaultAnchor = useMemo(() => {
    if (dateBasis === 'collected') {
      return todayIso > maxDate ? maxDate : todayIso;
    }
    if (todayIso >= minDate && todayIso <= maxDate) return todayIso;
    return maxDate;
  }, [dateBasis, todayIso, minDate, maxDate]);

  // 기준 날짜 축(수집일 <-> 방송일) 전환 시 기준일을 자연스럽게 맞춤
  const handleChangeDateBasis = (next: ChartDateBasis) => {
    setDateBasis(next);
    setHoveredIdx(null);
    if (next === 'collected') {
      setAnchorEndDate(todayIso > collectedBounds.max ? collectedBounds.max : todayIso);
    } else {
      setAnchorEndDate(
        todayIso >= broadcastBounds.min && todayIso <= broadcastBounds.max
          ? todayIso
          : broadcastBounds.max
      );
    }
  };

  // 검색어 디바운스 (120ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 120);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const hasSearchQuery = debouncedQuery.length > 0;

  // 컨테이너 리사이즈 관찰
  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setChartWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 현재 길이에 허용된 막대 단위
  const allowedUnits = useMemo(
    () => RANGE_OPTIONS.find((r) => r.id === range)?.allowedUnits || ['day'],
    [range]
  );

  // 길이 변경 시 허용되지 않는 단위는 자동으로 '일'로 보정
  const effectiveUnit: ChartGranularity = allowedUnits.includes(granularity) ? granularity : 'day';
  // 검색어 입력 시 세로축 지표는 '상품 건수' 고정
  const effectiveMetric: ChartMetric = hasSearchQuery ? 'count' : metric;

  const handleChangeRange = (nextRange: ChartRange) => {
    setRange(nextRange);
    const allowed = RANGE_OPTIONS.find((r) => r.id === nextRange)?.allowedUnits || ['day'];
    if (!allowed.includes(granularity)) {
      setGranularity('day');
    }
    setHoveredIdx(null);
  };

  // 현재 표시 구간 [windowStart, windowEnd] 계산
  const { windowStart, windowEnd } = useMemo(() => {
    if (range === 'all') {
      return { windowStart: minDate, windowEnd: maxDate };
    }
    const end = anchorEndDate || defaultAnchor;
    if (range === '7d') {
      return { windowStart: shiftIsoDate(end, -6), windowEnd: end };
    }
    if (range === '1m') {
      return { windowStart: shiftIsoDate(end, -29), windowEnd: end };
    }
    // 1y (365일)
    return { windowStart: shiftIsoDate(end, -364), windowEnd: end };
  }, [range, anchorEndDate, defaultAnchor, minDate, maxDate]);

  const shiftWindow = (direction: -1 | 1) => {
    if (range === 'all') return;
    const stepDays = range === '7d' ? 7 : range === '1m' ? 30 : 365;
    setAnchorEndDate((prev) => {
      const next = shiftIsoDate(prev || defaultAnchor, direction * stepDays);
      if (next < minDate) return minDate;
      if (next > maxDate) return maxDate;
      return next;
    });
    setHoveredIdx(null);
  };

  const canShiftPrev = range !== 'all' && windowStart > minDate;
  const canShiftNext = range !== 'all' && windowEnd < maxDate;

  const selectedChannelSet = useMemo(() => new Set(selectedChannels), [selectedChannels]);
  const isAllChannelsSelected = selectedChannels.length === CHANNELS.length;

  const toggleChannel = (code: string) => {
    setSelectedChannels((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const soloChannel = (code: string) => {
    setSelectedChannels([code]);
  };

  // 일자 × 채널별 값 & 파일 수 매트릭스 산출
  const dailyData = useMemo(() => {
    const valuesMap = new Map<string, Record<string, number>>();
    const filesMap = new Map<string, Record<string, number>>();
    if (selectedChannels.length === 0) return { valuesMap, filesMap };

    if (hasSearchQuery) {
      const terms = debouncedQuery
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      if (terms.length === 0) return { valuesMap, filesMap };

      const seenFilesByDay = new Map<string, Map<string, Set<string>>>();

      for (const rec of analysisRecords) {
        if (!selectedChannelSet.has(rec.channelCode)) continue;
        const axisDate =
          dateBasis === 'collected'
            ? scannedDateLookup.get(`${rec.channelCode}:${rec.date}`) || null
            : rec.date;
        if (!axisDate || axisDate < windowStart || axisDate > windowEnd) continue;

        let matched = true;
        for (const t of terms) {
          if (!rec.searchText.includes(t)) {
            matched = false;
            break;
          }
        }
        if (!matched) continue;

        let perCh = valuesMap.get(axisDate);
        if (!perCh) {
          perCh = {};
          valuesMap.set(axisDate, perCh);
        }
        perCh[rec.channelCode] = (perCh[rec.channelCode] || 0) + 1;

        let daySeen = seenFilesByDay.get(axisDate);
        if (!daySeen) {
          daySeen = new Map();
          seenFilesByDay.set(axisDate, daySeen);
        }
        let chSet = daySeen.get(rec.channelCode);
        if (!chSet) {
          chSet = new Set();
          daySeen.set(rec.channelCode, chSet);
        }
        chSet.add(rec.date);
      }

      for (const [day, chMap] of seenFilesByDay.entries()) {
        const rec: Record<string, number> = {};
        for (const [ch, set] of chMap.entries()) {
          rec[ch] = set.size;
        }
        filesMap.set(day, rec);
      }

      return { valuesMap, filesMap };
    }

    // 검색어 없음: scheduleIndex 기반 즉시 집계
    for (const ch of CHANNELS) {
      if (!selectedChannelSet.has(ch.code)) continue;
      const dates = scheduleIndex.channels?.[ch.code] || [];
      for (const bDate of dates) {
        const axisDate =
          dateBasis === 'collected'
            ? scannedDateLookup.get(`${ch.code}:${bDate}`) || null
            : bDate;
        if (!axisDate || axisDate < windowStart || axisDate > windowEnd) continue;

        const val =
          effectiveMetric === 'bytes'
            ? (scheduleIndex.sizes?.[ch.code]?.[bDate] ?? 0)
            : effectiveMetric === 'files'
              ? 1
              : (scheduleIndex.counts?.[ch.code]?.[bDate] ?? 0);

        if (val > 0) {
          let perCh = valuesMap.get(axisDate);
          if (!perCh) {
            perCh = {};
            valuesMap.set(axisDate, perCh);
          }
          perCh[ch.code] = (perCh[ch.code] || 0) + val;
        }

        let perChFiles = filesMap.get(axisDate);
        if (!perChFiles) {
          perChFiles = {};
          filesMap.set(axisDate, perChFiles);
        }
        perChFiles[ch.code] = (perChFiles[ch.code] || 0) + 1;
      }
    }

    return { valuesMap, filesMap };
  }, [
    scheduleIndex,
    analysisRecords,
    selectedChannels.length,
    selectedChannelSet,
    hasSearchQuery,
    debouncedQuery,
    dateBasis,
    scannedDateLookup,
    windowStart,
    windowEnd,
    effectiveMetric,
  ]);

  // 막대 단위(일/주/월)에 따른 버킷 생성
  const buckets = useMemo<ChartBucket[]>(() => {
    if (!windowStart || !windowEnd || windowStart > windowEnd) return [];
    const spansMultiYear = windowStart.slice(0, 4) !== windowEnd.slice(0, 4);
    const basisTag = dateBasis === 'collected' ? '수집일' : '방송일';

    if (effectiveUnit === 'day') {
      const list: ChartBucket[] = [];
      let cur = windowStart;
      for (let guard = 0; guard < 1830 && cur <= windowEnd; guard++) {
        const byChannel = dailyData.valuesMap.get(cur) || {};
        const filesByChannel = dailyData.filesMap.get(cur) || {};
        let total = 0;
        let fileCount = 0;
        for (const v of Object.values(byChannel)) total += v;
        for (const f of Object.values(filesByChannel)) fileCount += f;
        list.push({
          key: cur,
          startDate: cur,
          endDate: cur,
          label: spansMultiYear
            ? `${cur.slice(2, 4)}.${cur.slice(5, 7)}.${cur.slice(8, 10)}`
            : cur.slice(5),
          tooltipTitle: `${cur} (${basisTag})`,
          total,
          fileCount,
          byChannel,
          filesByChannel,
        });
        cur = shiftIsoDate(cur, 1);
      }
      return list;
    }

    if (effectiveUnit === 'week') {
      const firstMon = getWeekStartIso(windowStart);
      const lastMon = getWeekStartIso(windowEnd);
      const bucketMap = new Map<string, ChartBucket>();
      const list: ChartBucket[] = [];

      let curMon = firstMon;
      for (let guard = 0; guard < 400 && curMon <= lastMon; guard++) {
        const sun = shiftIsoDate(curMon, 6);
        const b: ChartBucket = {
          key: curMon,
          startDate: curMon,
          endDate: sun,
          label: spansMultiYear ? `${curMon.slice(2, 4)}.${curMon.slice(5)}` : curMon.slice(5),
          tooltipTitle: `${curMon} ~ ${sun} (주간 · ${basisTag})`,
          total: 0,
          fileCount: 0,
          byChannel: {},
          filesByChannel: {},
        };
        bucketMap.set(curMon, b);
        list.push(b);
        curMon = shiftIsoDate(curMon, 7);
      }

      for (const [date, perCh] of dailyData.valuesMap.entries()) {
        const wk = getWeekStartIso(date);
        const b = bucketMap.get(wk);
        if (!b) continue;
        for (const [ch, val] of Object.entries(perCh)) {
          b.byChannel[ch] = (b.byChannel[ch] || 0) + val;
          b.total += val;
        }
      }
      for (const [date, perChFiles] of dailyData.filesMap.entries()) {
        const wk = getWeekStartIso(date);
        const b = bucketMap.get(wk);
        if (!b) continue;
        for (const [ch, cnt] of Object.entries(perChFiles)) {
          b.filesByChannel[ch] = (b.filesByChannel[ch] || 0) + cnt;
          b.fileCount += cnt;
        }
      }
      return list;
    }

    // month
    const startYm = getMonthKey(windowStart);
    const endYm = getMonthKey(windowEnd);
    const bucketMap = new Map<string, ChartBucket>();
    const list: ChartBucket[] = [];

    let curYm = startYm;
    for (let guard = 0; guard < 120 && curYm <= endYm; guard++) {
      const b: ChartBucket = {
        key: curYm,
        startDate: `${curYm}-01`,
        endDate: getMonthLastDate(curYm),
        label: curYm,
        tooltipTitle: `${curYm.slice(0, 4)}년 ${Number(curYm.slice(5, 7))}월 (${basisTag})`,
        total: 0,
        fileCount: 0,
        byChannel: {},
        filesByChannel: {},
      };
      bucketMap.set(curYm, b);
      list.push(b);
      curYm = addMonths(curYm, 1);
    }

    for (const [date, perCh] of dailyData.valuesMap.entries()) {
      const ym = getMonthKey(date);
      const b = bucketMap.get(ym);
      if (!b) continue;
      for (const [ch, val] of Object.entries(perCh)) {
        b.byChannel[ch] = (b.byChannel[ch] || 0) + val;
        b.total += val;
      }
    }
    for (const [date, perChFiles] of dailyData.filesMap.entries()) {
      const ym = getMonthKey(date);
      const b = bucketMap.get(ym);
      if (!b) continue;
      for (const [ch, cnt] of Object.entries(perChFiles)) {
        b.filesByChannel[ch] = (b.filesByChannel[ch] || 0) + cnt;
        b.fileCount += cnt;
      }
    }
    return list;
  }, [windowStart, windowEnd, effectiveUnit, dailyData, dateBasis]);

  const { periodTotal, periodFiles, maxBucketVal, activeBuckets } = useMemo(() => {
    let sum = 0;
    let files = 0;
    let max = 0;
    let active = 0;
    for (const b of buckets) {
      sum += b.total;
      files += b.fileCount;
      if (b.total > max) max = b.total;
      if (b.total > 0) active++;
    }
    return { periodTotal: sum, periodFiles: files, maxBucketVal: max, activeBuckets: active };
  }, [buckets]);

  const { niceMax, ticks } = useMemo(() => computeNiceAxis(maxBucketVal, 4), [maxBucketVal]);

  // SVG 레이아웃 치수 계산
  const svgHeight = 250;
  const padTop = 18;
  const padRight = 14;
  const padBottom = 34;
  const padLeft = 56;
  const plotW = Math.max(220, chartWidth - padLeft - padRight);
  const plotH = svgHeight - padTop - padBottom;

  const slotW = buckets.length > 0 ? plotW / buckets.length : plotW;
  const gapPx = slotW > 18 ? Math.min(6, slotW * 0.22) : slotW > 5 ? 1.5 : 0.4;
  const barW = Math.max(1.2, Math.min(44, slotW - gapPx));

  const minLabelSpacing = effectiveUnit === 'month' ? 68 : 60;
  const xLabelStep =
    buckets.length <= 1 ? 1 : Math.max(1, Math.ceil(minLabelSpacing / Math.max(slotW, 1)));

  const hoveredBucket = hoveredIdx !== null ? buckets[hoveredIdx] || null : null;
  const hoveredCenterX =
    hoveredIdx !== null ? padLeft + hoveredIdx * slotW + slotW / 2 : 0;

  return (
    <section
      className="card-box collection-section trend-chart-section"
      aria-label="일자별 수집량 추이 그래프"
    >
      {/* 상단 제목 + 기준/기간/합계 배지 + 기준축·지표·막대스타일 토글 */}
      <div className="section-head-inline trend-chart-head">
        <div className="trend-chart-title-wrap">
          <h2>{dateBasis === 'collected' ? '일자별 실제 수집량' : '방송일별 수집 데이터양'}</h2>
          <span className="badge">
            {windowStart} ~ {windowEnd}
          </span>
          <span className="badge trend-total-badge">
            {hasSearchQuery ? `검색 "${debouncedQuery}" · ` : ''}
            {formatMetricValue(periodTotal, effectiveMetric)}
            {effectiveMetric !== 'files' && periodFiles > 0
              ? ` (${periodFiles.toLocaleString()}개 파일)`
              : ''}
          </span>
          {hasSearchQuery && analysisLoading && (
            <span className="trend-loading-badge">
              <Loader2 size={12} className="hs-spin-icon" aria-hidden="true" />
              검색 데이터 불러오는 중…
            </span>
          )}
        </div>

        <div className="trend-chart-head-tools">
          <div className="trend-seg-group" role="group" aria-label="날짜 기준 선택">
            <button
              type="button"
              className={`trend-seg-btn ${dateBasis === 'collected' ? 'is-active' : ''}`}
              aria-pressed={dateBasis === 'collected'}
              title="크롤러가 실제로 수집(스캔)한 날짜 기준"
              onClick={() => handleChangeDateBasis('collected')}
            >
              수집일
            </button>
            <button
              type="button"
              className={`trend-seg-btn ${dateBasis === 'broadcast' ? 'is-active' : ''}`}
              aria-pressed={dateBasis === 'broadcast'}
              title="편성표 방송 날짜 기준"
              onClick={() => handleChangeDateBasis('broadcast')}
            >
              방송일
            </button>
          </div>

          <div className="trend-seg-group" role="group" aria-label="세로축 지표 선택">
            <button
              type="button"
              className={`trend-seg-btn ${effectiveMetric === 'count' ? 'is-active' : ''}`}
              aria-pressed={effectiveMetric === 'count'}
              onClick={() => setMetric('count')}
            >
              상품건수
            </button>
            <button
              type="button"
              className={`trend-seg-btn ${effectiveMetric === 'files' ? 'is-active' : ''}`}
              aria-pressed={effectiveMetric === 'files'}
              disabled={hasSearchQuery}
              title={
                hasSearchQuery
                  ? '검색어 필터 사용 시 상품건수만 표시됩니다'
                  : '세로축을 수집된 파일(편성표) 개수로 전환'
              }
              onClick={() => setMetric('files')}
            >
              파일수
            </button>
            <button
              type="button"
              className={`trend-seg-btn ${effectiveMetric === 'bytes' ? 'is-active' : ''}`}
              aria-pressed={effectiveMetric === 'bytes'}
              disabled={hasSearchQuery}
              title={
                hasSearchQuery
                  ? '검색어 필터 사용 시 상품건수만 표시됩니다'
                  : '세로축을 파일 용량(MB/KB)으로 전환'
              }
              onClick={() => setMetric('bytes')}
            >
              용량
            </button>
          </div>

          <div className="trend-seg-group" role="group" aria-label="막대 표시 방식">
            <button
              type="button"
              className={`trend-seg-btn ${stackMode === 'total' ? 'is-active' : ''}`}
              aria-pressed={stackMode === 'total'}
              title="선택 쇼핑몰 합산 막대"
              onClick={() => setStackMode('total')}
            >
              <BarChart3 size={13} aria-hidden="true" />
              <span>합산</span>
            </button>
            <button
              type="button"
              className={`trend-seg-btn ${stackMode === 'stacked' ? 'is-active' : ''}`}
              aria-pressed={stackMode === 'stacked'}
              title="쇼핑몰별 색상 누적 막대"
              onClick={() => setStackMode('stacked')}
            >
              <Layers size={13} aria-hidden="true" />
              <span>쇼핑몰 누적</span>
            </button>
          </div>
        </div>
      </div>

      {/* 필터 1행: 쇼핑몰 복수 선택 + 검색어 필터 */}
      <div className="trend-filter-row">
        <div className="controls-group trend-channel-group" role="group" aria-label="쇼핑몰 필터">
          <button
            type="button"
            className={`ctrl-btn ${isAllChannelsSelected ? 'is-active' : ''}`}
            aria-pressed={isAllChannelsSelected}
            onClick={() => setSelectedChannels(allChannelCodes)}
          >
            전체
          </button>
          {CHANNELS.map((ch) => {
            const active = selectedChannelSet.has(ch.code);
            return (
              <button
                key={ch.code}
                type="button"
                className={`ctrl-btn trend-ch-btn ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                title={`${ch.name} 토글 (더블클릭 시 단독 선택)`}
                onClick={() => toggleChannel(ch.code)}
                onDoubleClick={() => soloChannel(ch.code)}
              >
                <span
                  className="trend-ch-dot"
                  style={{ backgroundColor: CHANNEL_COLORS[ch.code] }}
                  aria-hidden="true"
                />
                <span>{ch.name}</span>
              </button>
            );
          })}
          {selectedChannels.length > 0 && !isAllChannelsSelected && (
            <button
              type="button"
              className="ctrl-btn"
              onClick={() => setSelectedChannels([])}
            >
              해제
            </button>
          )}
        </div>

        <div className="filter-search trend-search-box">
          <Search size={14} className="filter-search-icon" aria-hidden="true" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="검색어 필터 (상품명 · 브랜드 · 카테고리)"
            aria-label="그래프 검색어 필터"
          />
          {searchInput && (
            <button
              type="button"
              className="filter-search-clear"
              aria-label="검색어 지우기"
              onClick={() => {
                setSearchInput('');
                setDebouncedQuery('');
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 필터 2행: 그래프 길이 + ◀ ▶ 기간 이동 + 막대 단위(일/주/월) */}
      <div className="trend-axis-row">
        <div className="trend-control-cluster">
          <span className="trend-control-label">기간</span>
          <div className="controls-group" role="group" aria-label="그래프 길이">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ctrl-btn ${range === opt.id ? 'is-active' : ''}`}
                aria-pressed={range === opt.id}
                onClick={() => handleChangeRange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {range !== 'all' && (
            <div className="trend-nav-group" role="group" aria-label="기간 이동">
              <button
                type="button"
                className="ctrl-btn trend-nav-btn"
                disabled={!canShiftPrev}
                aria-label="이전 기간"
                title="이전 기간으로 이동"
                onClick={() => shiftWindow(-1)}
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="ctrl-btn trend-nav-btn"
                disabled={!canShiftNext}
                aria-label="다음 기간"
                title="다음 기간으로 이동"
                onClick={() => shiftWindow(1)}
              >
                <ChevronRight size={14} />
              </button>
              {anchorEndDate !== defaultAnchor && (
                <button
                  type="button"
                  className="ctrl-btn"
                  title="기준일로 돌아가기"
                  onClick={() => setAnchorEndDate(defaultAnchor)}
                >
                  오늘
                </button>
              )}
            </div>
          )}
        </div>

        <div className="trend-control-cluster">
          <span className="trend-control-label">막대 단위</span>
          <div className="controls-group" role="group" aria-label="막대 단위">
            {UNIT_OPTIONS.map((opt) => {
              const allowed = allowedUnits.includes(opt.id);
              const active = effectiveUnit === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`ctrl-btn ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  disabled={!allowed}
                  title={
                    allowed
                      ? `${opt.label} 단위 막대`
                      : `7일·한달 길이에서는 '일' 단위만 지원합니다`
                  }
                  onClick={() => setGranularity(opt.id)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className="trend-bucket-stat">
            {activeBuckets}/{buckets.length}
            {effectiveUnit === 'day' ? '일' : effectiveUnit === 'week' ? '주' : '개월'}
          </span>
        </div>
      </div>

      {/* SVG 차트 영역 */}
      <div
        className="trend-chart-canvas-wrap"
        ref={chartBoxRef}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {selectedChannels.length === 0 ? (
          <div className="trend-empty-state">표시할 쇼핑몰을 하나 이상 선택해 주세요.</div>
        ) : (
          <>
            <svg
              className="trend-svg"
              width={chartWidth}
              height={svgHeight}
              viewBox={`0 0 ${chartWidth} ${svgHeight}`}
              role="img"
              aria-label={`${windowStart}부터 ${windowEnd}까지 ${dateBasis === 'collected' ? '수집일' : '방송일'} 기준 ${effectiveUnit} 단위 수집 데이터양 막대 그래프`}
            >
              {/* Y축 가로 그리드 + 라벨 */}
              {ticks.map((tick) => {
                const y = padTop + plotH - (tick / niceMax) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={padLeft + plotW}
                      y1={y}
                      y2={y}
                      className={tick === 0 ? 'trend-axis-line' : 'trend-grid-line'}
                    />
                    <text x={padLeft - 8} y={y + 4} textAnchor="end" className="trend-axis-text">
                      {formatAxisValue(tick, effectiveMetric)}
                    </text>
                  </g>
                );
              })}

              {/* Y축 기준선 */}
              <line
                x1={padLeft}
                x2={padLeft}
                y1={padTop}
                y2={padTop + plotH}
                className="trend-axis-line"
              />

              {/* 호버 배경 하이라이트 */}
              {hoveredIdx !== null && (
                <rect
                  x={padLeft + hoveredIdx * slotW}
                  y={padTop}
                  width={Math.max(2, slotW)}
                  height={plotH}
                  className="trend-hover-band"
                />
              )}

              {/* 막대 렌더링 */}
              {buckets.map((bucket, idx) => {
                const xCenter = padLeft + idx * slotW + slotW / 2;
                const xBar = xCenter - barW / 2;
                const isHovered = hoveredIdx === idx;

                if (bucket.total <= 0) {
                  return (
                    <rect
                      key={bucket.key}
                      x={padLeft + idx * slotW}
                      y={padTop}
                      width={Math.max(1, slotW)}
                      height={plotH}
                      fill="transparent"
                      onMouseEnter={() => setHoveredIdx(idx)}
                    />
                  );
                }

                if (stackMode === 'total') {
                  const h = Math.max(1.5, (bucket.total / niceMax) * plotH);
                  const y = padTop + plotH - h;
                  const rx = barW >= 6 ? 2 : 0;
                  return (
                    <g key={bucket.key} onMouseEnter={() => setHoveredIdx(idx)}>
                      <rect
                        x={padLeft + idx * slotW}
                        y={padTop}
                        width={Math.max(1, slotW)}
                        height={plotH}
                        fill="transparent"
                      />
                      <rect
                        x={xBar}
                        y={y}
                        width={barW}
                        height={h}
                        rx={rx}
                        className={`trend-bar-total ${isHovered ? 'is-hovered' : ''}`}
                      />
                    </g>
                  );
                }

                // 쇼핑몰별 누적(Stacked) 막대
                let accY = padTop + plotH;
                const segments: Array<{ code: string; y: number; h: number }> = [];
                for (const ch of CHANNELS) {
                  const v = bucket.byChannel[ch.code] || 0;
                  if (v <= 0) continue;
                  const segH = (v / niceMax) * plotH;
                  accY -= segH;
                  segments.push({ code: ch.code, y: accY, h: Math.max(0.8, segH) });
                }

                return (
                  <g key={bucket.key} onMouseEnter={() => setHoveredIdx(idx)}>
                    <rect
                      x={padLeft + idx * slotW}
                      y={padTop}
                      width={Math.max(1, slotW)}
                      height={plotH}
                      fill="transparent"
                    />
                    {segments.map((seg) => (
                      <rect
                        key={seg.code}
                        x={xBar}
                        y={seg.y}
                        width={barW}
                        height={seg.h}
                        fill={CHANNEL_COLORS[seg.code]}
                        opacity={isHovered ? 1 : 0.88}
                      />
                    ))}
                  </g>
                );
              })}

              {/* X축 날짜 라벨 */}
              {buckets.map((bucket, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === buckets.length - 1;
                const show =
                  idx % xLabelStep === 0 ||
                  (isLast && (buckets.length - 1) % xLabelStep >= Math.ceil(xLabelStep * 0.6));
                if (!show) return null;

                const x = padLeft + idx * slotW + slotW / 2;
                const anchor =
                  isFirst && x < padLeft + 26
                    ? 'start'
                    : isLast && x > padLeft + plotW - 26
                      ? 'end'
                      : 'middle';
                return (
                  <g key={`lbl-${bucket.key}`}>
                    <line
                      x1={x}
                      x2={x}
                      y1={padTop + plotH}
                      y2={padTop + plotH + 4}
                      className="trend-axis-line"
                    />
                    <text
                      x={x}
                      y={padTop + plotH + 18}
                      textAnchor={anchor}
                      className="trend-axis-text"
                    >
                      {bucket.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* 플로팅 툴팁 */}
            {hoveredBucket && (
              <div
                className="trend-tooltip"
                style={{
                  left: `${Math.min(Math.max(hoveredCenterX, 115), chartWidth - 115)}px`,
                }}
              >
                <div className="trend-tooltip-title">{hoveredBucket.tooltipTitle}</div>
                <div className="trend-tooltip-total">
                  <span>합계</span>
                  <strong>
                    {formatMetricValue(hoveredBucket.total, effectiveMetric)}
                    {effectiveMetric !== 'files' && hoveredBucket.fileCount > 0
                      ? ` · ${hoveredBucket.fileCount.toLocaleString()}파일`
                      : ''}
                  </strong>
                </div>
                {hoveredBucket.total > 0 && (
                  <div className="trend-tooltip-breakdown">
                    {CHANNELS.filter((ch) => (hoveredBucket.byChannel[ch.code] || 0) > 0).map(
                      (ch) => (
                        <div key={ch.code} className="trend-tooltip-row">
                          <span className="trend-tooltip-ch">
                            <span
                              className="trend-ch-dot"
                              style={{ backgroundColor: CHANNEL_COLORS[ch.code] }}
                            />
                            {ch.name}
                          </span>
                          <span>
                            {formatMetricValue(hoveredBucket.byChannel[ch.code], effectiveMetric)}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* 쇼핑몰별 누적 모드 하단 범례 */}
      {stackMode === 'stacked' && selectedChannels.length > 0 && (
        <div className="trend-legend-bar" aria-label="쇼핑몰 색상 범례">
          {CHANNELS.filter((ch) => selectedChannelSet.has(ch.code)).map((ch) => (
            <span key={ch.code} className="trend-legend-item">
              <span
                className="trend-ch-dot"
                style={{ backgroundColor: CHANNEL_COLORS[ch.code] }}
                aria-hidden="true"
              />
              <span>{ch.name}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

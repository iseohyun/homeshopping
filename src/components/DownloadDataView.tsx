/**
 * @file DownloadDataView.tsx
 * @description 데이터 다운로드 탭: 쇼핑몰 선택 표(열 토글 지원), 기간 프리셋, 필드 범위, 5종 형식 내보내기 및 사전 통합캐시 다운로드를 제공한다.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  Check,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import { CHANNELS } from '../data/channels';
import type { ScheduleIndex } from '../types/schedule';
import { type DataSourceMode, getDataBaseUrl } from '../utils/dataSource';
import {
  type ExportFieldScope,
  type ExportFormat,
  type ExportProgress,
  type ExportResult,
  STANDARD_FIELD_COLUMNS,
  downloadAnalysisCacheFile,
  downloadUrlAsFile,
  exportCollectedData,
  resolveExportTargets,
} from '../utils/exportData';
import { formatBytes, formatMbNumber, shiftIsoDate } from '../utils/collectionFormat';

export interface DownloadSidebarSummary {
  channelCount: number;
  startDate: string;
  endDate: string;
  fileCount: number;
  itemCount: number;
  rawSizeBytes: number;
  formatLabel: string;
  fieldScopeLabel: string;
}

interface DownloadDataViewProps {
  scheduleIndex: ScheduleIndex | null;
  dataSourceMode: DataSourceMode;
  onToast: (message: string) => void;
  onSummaryChange?: (summary: DownloadSidebarSummary) => void;
}

interface FormatOption {
  id: ExportFormat;
  label: string;
  ext: string;
  desc: string;
  icon: typeof FileText;
}

const FORMAT_OPTIONS: FormatOption[] = [
  {
    id: 'csv',
    label: 'CSV',
    ext: '.csv',
    desc: 'UTF-8 BOM 포함 · 엑셀/파이썬 호환 표 형식',
    icon: FileText,
  },
  {
    id: 'json',
    label: 'JSON',
    ext: '.json',
    desc: '선택 조건 전체를 단일 JSON 파일로 통합',
    icon: FileJson,
  },
  {
    id: 'zip',
    label: 'ZIP (일별 JSON)',
    ext: '.zip',
    desc: '채널/날짜.json 폴더 구조로 개별 JSON 묶음',
    icon: Archive,
  },
  {
    id: 'xlsx_single',
    label: '엑셀 (통합 1시트)',
    ext: '.xlsx',
    desc: '선택한 전체 쇼핑몰을 1개 시트에 통합',
    icon: FileSpreadsheet,
  },
  {
    id: 'xlsx_by_channel',
    label: '엑셀 (쇼핑몰별 시트)',
    ext: '.xlsx',
    desc: '선택한 쇼핑몰마다 별도 시트로 분리',
    icon: Layers,
  },
];

type DatePresetId = '7d' | '30d' | '90d' | 'this_month' | 'this_year' | 'all';

const DATE_PRESETS: Array<{ id: DatePresetId; label: string }> = [
  { id: '7d', label: '최근 7일' },
  { id: '30d', label: '최근 30일' },
  { id: '90d', label: '최근 90일' },
  { id: 'this_month', label: '이번 달' },
  { id: 'this_year', label: '올해' },
  { id: 'all', label: '전체 기간' },
];

interface SiteTableColumns {
  code: boolean;
  group: boolean;
  days: boolean;
  period: boolean;
  items: boolean;
  sizeMb: boolean;
}

const SITE_COLUMN_OPTIONS: Array<{ key: keyof SiteTableColumns; label: string }> = [
  { key: 'code', label: '코드' },
  { key: 'group', label: '구분' },
  { key: 'days', label: '날수(일)' },
  { key: 'period', label: '수집기간' },
  { key: 'items', label: '건수(건)' },
  { key: 'sizeMb', label: '용량(MB)' },
];

const DEFAULT_SITE_COLUMNS: SiteTableColumns = {
  code: false,
  group: false,
  days: true,
  period: false,
  items: true,
  sizeMb: true,
};

function getMonthLastIso(year: number, month1Based: number): string {
  const dt = new Date(Date.UTC(year, month1Based, 0));
  return dt.toISOString().slice(0, 10);
}

function clampDate(iso: string, minDate: string, maxDate: string): string {
  if (iso < minDate) return minDate;
  if (iso > maxDate) return maxDate;
  return iso;
}

/**
 * 각 기간 프리셋에 대응하는 [시작일, 종료일]을 일관되게 계산한다.
 * 버튼 클릭과 수동 입력 시 자동 하이라이트 판정에 동일한 기준을 사용한다.
 */
function computeDatePresetRange(
  preset: DatePresetId,
  minAvailableDate: string,
  maxAvailableDate: string,
  todayIso: string
): { start: string; end: string; rawStart?: string; rawEnd?: string } | null {
  if (!minAvailableDate || !maxAvailableDate) return null;

  if (preset === 'all') {
    return { start: minAvailableDate, end: maxAvailableDate };
  }

  const anchor =
    todayIso <= maxAvailableDate && todayIso >= minAvailableDate ? todayIso : maxAvailableDate;

  if (preset === '7d') {
    return {
      start: clampDate(shiftIsoDate(anchor, -6), minAvailableDate, maxAvailableDate),
      end: anchor,
    };
  }
  if (preset === '30d') {
    return {
      start: clampDate(shiftIsoDate(anchor, -29), minAvailableDate, maxAvailableDate),
      end: anchor,
    };
  }
  if (preset === '90d') {
    return {
      start: clampDate(shiftIsoDate(anchor, -89), minAvailableDate, maxAvailableDate),
      end: anchor,
    };
  }
  if (preset === 'this_month') {
    const [y, m] = anchor.split('-').map(Number);
    const rawStart = `${anchor.slice(0, 7)}-01`;
    const rawEnd = getMonthLastIso(y, m);
    return {
      start: clampDate(rawStart, minAvailableDate, maxAvailableDate),
      end: clampDate(rawEnd, minAvailableDate, maxAvailableDate),
      rawStart,
      rawEnd,
    };
  }
  // this_year
  const year = anchor.slice(0, 4);
  const rawStart = `${year}-01-01`;
  const rawEnd = `${year}-12-31`;
  return {
    start: clampDate(rawStart, minAvailableDate, maxAvailableDate),
    end: clampDate(rawEnd, minAvailableDate, maxAvailableDate),
    rawStart,
    rawEnd,
  };
}

function formatUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]}` : iso.slice(0, 16).replace('T', ' ');
}

/**
 * 분석 > 다운로드 탭
 * - 1. 사이트(쇼핑몰 복수선택), 2. 일정(시작일-종료일), 3. 필드 범위(표준/전체), 4. 형식(CSV/JSON/ZIP/엑셀 2종)
 * - 별도 섹션: 분석 데이터 다운로드 (사전 통합캐시 analysis-cache.json)
 */
export function DownloadDataView({
  scheduleIndex,
  dataSourceMode,
  onToast,
  onSummaryChange,
}: DownloadDataViewProps) {
  const allChannelCodes = useMemo(() => CHANNELS.map((c) => c.code), []);
  const big4Codes = useMemo(() => CHANNELS.filter((c) => c.group === 'big4').map((c) => c.code), []);
  const specCodes = useMemo(
    () => CHANNELS.filter((c) => c.group === 'specialized').map((c) => c.code),
    []
  );

  // 보유 데이터 전체 날짜 범위 계산
  const { minAvailableDate, maxAvailableDate, channelStats } = useMemo(() => {
    const stats = new Map<
      string,
      { days: number; items: number; bytes: number; minDate: string; maxDate: string }
    >();
    let minD = '';
    let maxD = '';
    if (scheduleIndex) {
      for (const ch of CHANNELS) {
        const dates = [...(scheduleIndex.channels?.[ch.code] || [])].sort((a, b) =>
          a.localeCompare(b)
        );
        let items = 0;
        let bytes = 0;
        for (const d of dates) {
          if (!minD || d < minD) minD = d;
          if (!maxD || d > maxD) maxD = d;
          items += scheduleIndex.counts?.[ch.code]?.[d] ?? 0;
          bytes += scheduleIndex.sizes?.[ch.code]?.[d] ?? 0;
        }
        stats.set(ch.code, {
          days: dates.length,
          items,
          bytes,
          minDate: dates[0] || '',
          maxDate: dates[dates.length - 1] || '',
        });
      }
    }
    return { minAvailableDate: minD, maxAvailableDate: maxD, channelStats: stats };
  }, [scheduleIndex]);

  const [selectedChannels, setSelectedChannels] = useState<string[]>(allChannelCodes);
  const [siteCols, setSiteCols] = useState<SiteTableColumns>(DEFAULT_SITE_COLUMNS);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [fieldScope, setFieldScope] = useState<ExportFieldScope>('standard');
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [showFieldPreview, setShowFieldPreview] = useState<boolean>(false);

  // 맞춤 다운로드 실행 상태
  const [exporting, setExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [lastResult, setLastResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // 사전 통합캐시 다운로드 실행 상태
  const [cacheDownloading, setCacheDownloading] = useState<boolean>(false);
  const [cacheProgress, setCacheProgress] = useState<{ loaded: number; total: number | null } | null>(
    null
  );
  const [cacheError, setCacheError] = useState<string | null>(null);
  const [cacheLastSize, setCacheLastSize] = useState<number | null>(null);
  const [metaDownloading, setMetaDownloading] = useState<string | null>(null);
  const cacheAbortRef = useRef<AbortController | null>(null);

  const handleDownloadMeta = async (fileName: 'index.json' | 'crawl-history.json') => {
    if (metaDownloading === fileName) return;
    setMetaDownloading(fileName);
    try {
      const url = `${getDataBaseUrl(dataSourceMode)}/${fileName}`;
      await downloadUrlAsFile(url, fileName);
      onToast(`다운로드 완료: ${fileName}`);
    } catch (err) {
      console.error(`${fileName} 다운로드 오류:`, err);
      onToast(`${fileName} 다운로드에 실패했습니다`);
    } finally {
      setMetaDownloading((curr) => (curr === fileName ? null : curr));
    }
  };

  // 최초 인덱스 로드 시 보유 전체 기간으로 날짜 초기화
  const dateInitializedRef = useRef<boolean>(false);
  useEffect(() => {
    if (!dateInitializedRef.current && minAvailableDate && maxAvailableDate) {
      dateInitializedRef.current = true;
      setStartDate(minAvailableDate);
      setEndDate(maxAvailableDate);
    }
  }, [minAvailableDate, maxAvailableDate]);

  // 언마운트 시 진행 중 요청 정리
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      cacheAbortRef.current?.abort();
    };
  }, []);

  const isDateReversed = Boolean(startDate && endDate && startDate > endDate);
  const normalizedStartDate = isDateReversed ? endDate : startDate;
  const normalizedEndDate = isDateReversed ? startDate : endDate;

  // 각 기간 프리셋 범위 사전 계산 및 현재 선택 날짜와 자동 매칭 (수동 날짜 변경 시에도 자동 하이라이트)
  const todayKstIso = useMemo(
    () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10),
    []
  );

  const presetRanges = useMemo(() => {
    const map = new Map<
      DatePresetId,
      { start: string; end: string; rawStart?: string; rawEnd?: string }
    >();
    for (const p of DATE_PRESETS) {
      const r = computeDatePresetRange(p.id, minAvailableDate, maxAvailableDate, todayKstIso);
      if (r) map.set(p.id, r);
    }
    return map;
  }, [minAvailableDate, maxAvailableDate, todayKstIso]);

  const activeDatePreset = useMemo<DatePresetId | null>(() => {
    if (!normalizedStartDate || !normalizedEndDate) return null;

    // 전체 기간이 정확히 일치하면 우선 매칭, 그 외에는 구체적인 기간 순으로 매칭
    const checkOrder: DatePresetId[] = ['all', '7d', '30d', '90d', 'this_month', 'this_year'];
    for (const id of checkOrder) {
      const r = presetRanges.get(id);
      if (!r) continue;
      if (normalizedStartDate === r.start && normalizedEndDate === r.end) {
        return id;
      }
      // 이번 달·올해는 사용자가 달력/직접 입력으로 비클램핑(예: 01-01 ~ 12-31)을 넣은 경우도 일치 인정
      if (
        r.rawStart &&
        r.rawEnd &&
        normalizedStartDate === r.rawStart &&
        normalizedEndDate === r.rawEnd
      ) {
        return id;
      }
    }
    return null;
  }, [normalizedStartDate, normalizedEndDate, presetRanges]);

  const activeDatePresetLabel =
    DATE_PRESETS.find((p) => p.id === activeDatePreset)?.label || '직접 지정';

  // 선택 조건 매칭 파일 및 통계 계산
  const targets = useMemo(
    () => resolveExportTargets(scheduleIndex, selectedChannels, startDate, endDate),
    [scheduleIndex, selectedChannels, startDate, endDate]
  );

  const summary = useMemo(() => {
    let itemCount = 0;
    let rawSizeBytes = 0;
    for (const t of targets) {
      itemCount += t.count;
      rawSizeBytes += t.sizeBytes;
    }
    return {
      fileCount: targets.length,
      itemCount,
      rawSizeBytes,
    };
  }, [targets]);

  const activeFormatInfo = FORMAT_OPTIONS.find((f) => f.id === format) || FORMAT_OPTIONS[0];

  // 사이드바 요약 전달
  useEffect(() => {
    onSummaryChange?.({
      channelCount: selectedChannels.length,
      startDate,
      endDate,
      fileCount: summary.fileCount,
      itemCount: summary.itemCount,
      rawSizeBytes: summary.rawSizeBytes,
      formatLabel: activeFormatInfo.label,
      fieldScopeLabel: fieldScope === 'full' ? '전체 필드(raw 포함)' : '표준 필드(22개)',
    });
  }, [
    onSummaryChange,
    selectedChannels.length,
    startDate,
    endDate,
    summary.fileCount,
    summary.itemCount,
    summary.rawSizeBytes,
    activeFormatInfo.label,
    fieldScope,
  ]);

  const toggleChannel = (code: string) => {
    setSelectedChannels((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const applyDatePreset = (preset: DatePresetId) => {
    const r = presetRanges.get(preset);
    if (!r) return;
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const handleStartExport = async () => {
    if (!scheduleIndex || exporting || summary.fileCount === 0) return;
    setExportError(null);
    setLastResult(null);
    setExporting(true);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const normalizedStart = isDateReversed ? endDate : startDate;
      const normalizedEnd = isDateReversed ? startDate : endDate;

      const result = await exportCollectedData({
        channelCodes: selectedChannels,
        startDate: normalizedStart,
        endDate: normalizedEnd,
        format,
        fieldScope,
        scheduleIndex,
        dataSourceMode,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });

      setLastResult(result);
      onToast(`다운로드 완료: ${result.fileName}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setExportError('다운로드가 취소되었습니다.');
        onToast('다운로드를 취소했습니다');
      } else {
        const msg = err instanceof Error ? err.message : '다운로드 중 오류가 발생했습니다.';
        setExportError(msg);
        onToast('다운로드 실패');
      }
    } finally {
      setExporting(false);
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleDownloadCache = async () => {
    if (cacheDownloading) return;
    setCacheError(null);
    setCacheProgress({ loaded: 0, total: null });
    setCacheDownloading(true);

    const controller = new AbortController();
    cacheAbortRef.current = controller;

    try {
      const res = await downloadAnalysisCacheFile(dataSourceMode, {
        signal: controller.signal,
        onProgress: (loaded, total) => setCacheProgress({ loaded, total }),
      });
      setCacheLastSize(res.fileSizeBytes);
      onToast(`사전 통합캐시 저장 완료 (${formatBytes(res.fileSizeBytes)})`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setCacheError('다운로드가 취소되었습니다.');
        onToast('사전 통합캐시 다운로드를 취소했습니다');
      } else {
        const msg =
          err instanceof Error ? err.message : '사전 통합캐시를 불러오지 못했습니다.';
        setCacheError(msg);
        onToast('사전 통합캐시 다운로드 실패');
      }
    } finally {
      setCacheDownloading(false);
      cacheAbortRef.current = null;
    }
  };

  const handleCancelCache = () => {
    cacheAbortRef.current?.abort();
  };

  if (!scheduleIndex) {
    return (
      <div className="main-inner">
        <div className="card-box">
          <p style={{ margin: 0, color: 'var(--muted)' }}>수집 데이터 인덱스를 불러오는 중입니다…</p>
        </div>
      </div>
    );
  }

  const isHeavySelection =
    summary.fileCount >= 200 || (fieldScope === 'full' && summary.rawSizeBytes >= 100 * 1024 * 1024);

  const progressPct =
    progress && progress.totalFiles > 0
      ? Math.min(100, Math.round((progress.completedFiles / progress.totalFiles) * 100))
      : 0;

  const cachePct =
    cacheProgress && cacheProgress.total && cacheProgress.total > 0
      ? Math.min(100, Math.round((cacheProgress.loaded / cacheProgress.total) * 100))
      : null;

  return (
    <div className="main-inner">
      {/* 섹션 1: 맞춤 데이터 다운로드 */}
      <section className="card-box download-section" id="download-custom">
        <div className="section-head-inline">
          <div>
            <h2>맞춤 데이터 다운로드</h2>
            <p className="collection-sub-desc">
              원하는 쇼핑몰, 방송 기간, 필드 범위 및 파일 형식을 선택해 일괄 다운로드합니다.
            </p>
          </div>
          <span className="badge">
            {summary.fileCount.toLocaleString()}개 파일 · {summary.itemCount.toLocaleString()}건
          </span>
        </div>

        {/* 1. 사이트 (쇼핑몰 복수선택) */}
        <div className="download-step">
          <div className="download-step-head">
            <div className="download-step-title">
              <span className="download-step-num">1</span>
              <h3>사이트 (쇼핑몰 복수 선택)</h3>
              <span className="badge">
                {selectedChannels.length} / {CHANNELS.length}개사
              </span>
            </div>
            <div className="controls-group">
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setSelectedChannels(allChannelCodes)}
              >
                전체 선택
              </button>
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setSelectedChannels(big4Codes)}
              >
                빅4만
              </button>
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setSelectedChannels(specCodes)}
              >
                특화 3사만
              </button>
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setSelectedChannels([])}
              >
                선택 해제
              </button>
            </div>
          </div>

          <div className="download-col-toggle-row" role="group" aria-label="사이트 표 표시 열 선택">
            <span className="download-col-toggle-label">표시 열</span>
            <div className="controls-group">
              {SITE_COLUMN_OPTIONS.map((col) => {
                const active = siteCols[col.key];
                return (
                  <button
                    key={col.key}
                    type="button"
                    className={`ctrl-btn ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() =>
                      setSiteCols((prev) => ({ ...prev, [col.key]: !prev[col.key] }))
                    }
                  >
                    {col.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="download-channel-table-wrap">
            <table className="data-table download-channel-table" aria-label="쇼핑몰 복수 선택 표">
              <thead>
                <tr>
                  <th style={{ width: '42px', textAlign: 'center' }}>
                    <button
                      type="button"
                      className={`download-check-box download-check-btn ${
                        selectedChannels.length === CHANNELS.length ? 'is-checked' : ''
                      }`}
                      aria-label={
                        selectedChannels.length === CHANNELS.length ? '전체 선택 해제' : '전체 선택'
                      }
                      aria-pressed={selectedChannels.length === CHANNELS.length}
                      onClick={() =>
                        setSelectedChannels(
                          selectedChannels.length === CHANNELS.length ? [] : allChannelCodes
                        )
                      }
                    >
                      {selectedChannels.length === CHANNELS.length && (
                        <Check size={12} strokeWidth={3} />
                      )}
                    </button>
                  </th>
                  <th>홈쇼핑</th>
                  {siteCols.code && <th style={{ width: '108px' }}>코드</th>}
                  {siteCols.group && <th style={{ width: '88px' }}>구분</th>}
                  {siteCols.days && (
                    <th style={{ width: '86px', textAlign: 'right' }}>날수(일)</th>
                  )}
                  {siteCols.period && <th style={{ width: '200px' }}>수집기간</th>}
                  {siteCols.items && (
                    <th style={{ width: '108px', textAlign: 'right' }}>건수(건)</th>
                  )}
                  {siteCols.sizeMb && (
                    <th style={{ width: '104px', textAlign: 'right' }}>용량(MB)</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {CHANNELS.map((ch) => {
                  const checked = selectedChannels.includes(ch.code);
                  const st = channelStats.get(ch.code);
                  const dateRangeText =
                    st && st.minDate && st.maxDate
                      ? `${st.minDate} ~ ${st.maxDate}`
                      : '—';
                  return (
                    <tr
                      key={ch.code}
                      className={`download-channel-row ${checked ? 'is-selected' : ''}`}
                      onClick={() => toggleChannel(ch.code)}
                    >
                      <td style={{ textAlign: 'center' }}>
                        <span
                          className={`download-check-box ${checked ? 'is-checked' : ''}`}
                          aria-hidden="true"
                        >
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                      </td>
                      <td>
                        <strong>{ch.name}</strong>
                      </td>
                      {siteCols.code && (
                        <td className="col-sub">
                          <code>{ch.code}</code>
                        </td>
                      )}
                      {siteCols.group && (
                        <td>
                          <span
                            className={`badge ${ch.group === 'big4' ? 'badge-big4' : 'badge-spec'}`}
                          >
                            {ch.group === 'big4' ? '빅4' : '특화 3사'}
                          </span>
                        </td>
                      )}
                      {siteCols.days && (
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {(st?.days ?? 0).toLocaleString()}
                        </td>
                      )}
                      {siteCols.period && <td className="col-time">{dateRangeText}</td>}
                      {siteCols.items && (
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {(st?.items ?? 0).toLocaleString()}
                        </td>
                      )}
                      {siteCols.sizeMb && (
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {formatMbNumber(st?.bytes ?? 0)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="collection-total-row">
                  <td />
                  <td>
                    <strong>선택 합계 ({selectedChannels.length}개사)</strong>
                  </td>
                  {siteCols.code && <td />}
                  {siteCols.group && <td />}
                  {siteCols.days && (
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      <strong>
                        {selectedChannels
                          .reduce((acc, code) => acc + (channelStats.get(code)?.days ?? 0), 0)
                          .toLocaleString()}
                      </strong>
                    </td>
                  )}
                  {siteCols.period && (
                    <td className="col-time col-sub">
                      {minAvailableDate && maxAvailableDate
                        ? `${minAvailableDate} ~ ${maxAvailableDate}`
                        : '—'}
                    </td>
                  )}
                  {siteCols.items && (
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      <strong>
                        {selectedChannels
                          .reduce((acc, code) => acc + (channelStats.get(code)?.items ?? 0), 0)
                          .toLocaleString()}
                      </strong>
                    </td>
                  )}
                  {siteCols.sizeMb && (
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      <strong>
                        {formatMbNumber(
                          selectedChannels.reduce(
                            (acc, code) => acc + (channelStats.get(code)?.bytes ?? 0),
                            0
                          )
                        )}
                      </strong>
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* 2. 일정 (시작일 - 종료일) */}
        <div className="download-step">
          <div className="download-step-head">
            <div className="download-step-title">
              <span className="download-step-num">2</span>
              <h3>일정 (시작일 – 종료일)</h3>
              <span className="badge">{activeDatePresetLabel}</span>
              {minAvailableDate && maxAvailableDate && (
                <span className="download-muted-inline">
                  보유 기간: {minAvailableDate} ~ {maxAvailableDate}
                </span>
              )}
            </div>
          </div>

          <div className="download-date-row">
            <label className="download-date-field">
              <span>시작일</span>
              <div className="download-date-input-wrap">
                <Calendar size={14} aria-hidden="true" />
                <input
                  type="date"
                  value={startDate}
                  min={minAvailableDate || undefined}
                  max={maxAvailableDate || undefined}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="시작일"
                />
              </div>
            </label>
            <span className="download-date-sep" aria-hidden="true">
              ~
            </span>
            <label className="download-date-field">
              <span>종료일</span>
              <div className="download-date-input-wrap">
                <Calendar size={14} aria-hidden="true" />
                <input
                  type="date"
                  value={endDate}
                  min={minAvailableDate || undefined}
                  max={maxAvailableDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="종료일"
                />
              </div>
            </label>

            <div className="controls-group download-date-presets" role="group" aria-label="빠른 기간 선택">
              {DATE_PRESETS.map((preset) => {
                const isActive = activeDatePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`ctrl-btn ${isActive ? 'is-active' : ''}`}
                    aria-pressed={isActive}
                    onClick={() => applyDatePreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isDateReversed && (
            <p className="download-inline-note is-warn">
              시작일이 종료일보다 늦습니다. 다운로드 시 <strong>{endDate} ~ {startDate}</strong>로 자동 정렬해 처리합니다.
            </p>
          )}
        </div>

        {/* 3. 필드 범위 (표준 필드 vs 전체 필드) */}
        <div className="download-step">
          <div className="download-step-head">
            <div className="download-step-title">
              <span className="download-step-num">3</span>
              <h3>포함 필드 범위</h3>
            </div>
            <button
              type="button"
              className="ctrl-btn"
              onClick={() => setShowFieldPreview((prev) => !prev)}
            >
              {showFieldPreview ? '표준 22개 필드 접기' : '표준 22개 필드 목록 보기'}
            </button>
          </div>

          <div className="download-scope-grid" role="radiogroup" aria-label="포함 필드 범위 선택">
            <button
              type="button"
              role="radio"
              aria-checked={fieldScope === 'standard'}
              className={`download-option-card ${fieldScope === 'standard' ? 'is-selected' : ''}`}
              onClick={() => setFieldScope('standard')}
            >
              <div className="download-option-top">
                <strong>표준 필드 (공통 22개)</strong>
                <span className="badge">권장</span>
              </div>
              <p className="download-option-desc">
                7개사 공통 정규화 필드만 포함하고 채널 원본(<code>raw</code>)을 제외합니다. 파일 크기가 작고 엑셀·CSV 분석에 최적화됩니다.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={fieldScope === 'full'}
              className={`download-option-card ${fieldScope === 'full' ? 'is-selected' : ''}`}
              onClick={() => setFieldScope('full')}
            >
              <div className="download-option-top">
                <strong>전체 필드 (쇼핑몰별 세부 항목 확장)</strong>
                <span className="badge">전체 열 확장</span>
              </div>
              <p className="download-option-desc">
                공통 22개 필드 외에 각 쇼핑몰이 제공하는 모든 세부 항목을 JSON 원문 대신 <strong>독립된 열</strong>로 펼쳐 엑셀·CSV로 저장합니다. (쇼핑몰별 시트는 해당 쇼핑몰 항목만 열로 구성 · JSON/ZIP은 원본 구조 유지)
              </p>
            </button>
          </div>

          {showFieldPreview && (
            <div className="download-field-preview">
              {STANDARD_FIELD_COLUMNS.map((col) => (
                <span key={col.key} className="badge">
                  {col.header} (<code>{col.key}</code>)
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 4. 형식 선택 (CSV / JSON / ZIP / 엑셀 통합 1시트 / 엑셀 쇼핑몰별 시트) */}
        <div className="download-step">
          <div className="download-step-head">
            <div className="download-step-title">
              <span className="download-step-num">4</span>
              <h3>형식</h3>
            </div>
          </div>

          <div className="download-format-grid" role="radiogroup" aria-label="파일 형식 선택">
            {FORMAT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = format === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`download-option-card download-format-card ${selected ? 'is-selected' : ''}`}
                  onClick={() => setFormat(opt.id)}
                >
                  <div className="download-option-top">
                    <span className="download-format-label">
                      <Icon size={15} aria-hidden="true" />
                      <strong>{opt.label}</strong>
                    </span>
                    <code className="download-ext-tag">{opt.ext}</code>
                  </div>
                  <p className="download-option-desc">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {format === 'zip' && fieldScope === 'standard' && (
            <div className="download-inline-note">
              <span>
                현재 <strong>표준 필드</strong>로 설정되어 ZIP 내부 JSON에서 <code>raw</code>가 제외됩니다. 수집된 <strong>원본 JSON 파일 그대로</strong> 묶으려면 <strong>전체 필드</strong>를 선택하세요.
              </span>
              <button
                type="button"
                className="ctrl-btn"
                onClick={() => setFieldScope('full')}
              >
                전체 필드로 전환
              </button>
            </div>
          )}
        </div>

        {/* 실행 요약 + 다운로드 버튼 */}
        <div className="download-action-box">
          <div className="download-summary-strip">
            <div className="download-summary-item">
              <span>대상 파일</span>
              <strong>{summary.fileCount.toLocaleString()}개</strong>
            </div>
            <div className="download-summary-item">
              <span>예상 상품</span>
              <strong>{summary.itemCount.toLocaleString()}건</strong>
            </div>
            <div className="download-summary-item">
              <span>원본 합계 크기</span>
              <strong>{formatBytes(summary.rawSizeBytes)}</strong>
            </div>
            <div className="download-summary-item">
              <span>출력 구성</span>
              <strong>
                {activeFormatInfo.label} · {fieldScope === 'full' ? '전체 필드' : '표준 필드'}
              </strong>
            </div>
          </div>

          {isHeavySelection && !exporting && (
            <div className="download-warn-banner">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                선택 범위가 큽니다({summary.fileCount.toLocaleString()}개 파일 · 원본{' '}
                {formatBytes(summary.rawSizeBytes)}). 브라우저에서 순차 수집·변환하므로 수십 초 이상 걸릴 수 있으며, 빠른 분석용으로는 아래{' '}
                <strong>사전 통합캐시</strong> 다운로드를 권장합니다.
              </span>
            </div>
          )}

          <div className="download-btn-row">
            <button
              type="button"
              className="ctrl-btn is-active download-primary-btn"
              disabled={exporting || summary.fileCount === 0}
              onClick={() => void handleStartExport()}
            >
              {exporting ? (
                <Loader2 size={16} className="hs-spin-icon" aria-hidden="true" />
              ) : (
                <Download size={16} aria-hidden="true" />
              )}
              <span>
                {exporting
                  ? '다운로드 준비 중…'
                  : `${activeFormatInfo.label} 다운로드 (${summary.itemCount.toLocaleString()}건)`}
              </span>
            </button>

            {exporting && (
              <button type="button" className="ctrl-btn" onClick={handleCancelExport}>
                <X size={14} aria-hidden="true" />
                <span>취소</span>
              </button>
            )}
          </div>

          {exporting && progress && (
            <div className="download-progress-wrap" role="status" aria-live="polite">
              <div className="download-progress-meta">
                <span>{progress.message}</span>
                <strong>{progressPct}%</strong>
              </div>
              <div className="download-progress-track">
                <div
                  className="download-progress-bar"
                  style={{ width: `${progress.phase === 'building' ? 100 : progressPct}%` }}
                />
              </div>
            </div>
          )}

          {lastResult && !exporting && (
            <div className="download-result-banner is-success">
              <strong>다운로드 완료:</strong> <code>{lastResult.fileName}</code> (
              {formatBytes(lastResult.fileSizeBytes)} · {lastResult.fileCount.toLocaleString()}개 파일 ·{' '}
              {lastResult.itemCount.toLocaleString()}건
              {lastResult.failedCount > 0 ? ` · 실패 ${lastResult.failedCount}개` : ''})
            </div>
          )}

          {exportError && !exporting && (
            <div className="download-result-banner is-error">{exportError}</div>
          )}
        </div>
      </section>

      {/* 섹션 2: 분석 데이터 다운로드 (사전 통합캐시) */}
      <section className="card-box download-section" id="download-cache">
        <div className="section-head-inline">
          <div>
            <h2>분석 데이터 다운로드 (사전 통합캐시)</h2>
            <p className="collection-sub-desc">
              잔디 그래프·키워드 분석용으로 매일 사전 빌드되는 경량 통합 캐시 파일(
              <code>analysis-cache.json</code>)을 한 번에 내려받습니다.
            </p>
          </div>
          <span className="badge">
            <Database size={12} aria-hidden="true" /> 단일 파일 통합
          </span>
        </div>

        <div className="download-cache-card">
          <div className="download-cache-info">
            <div className="download-cache-meta-row">
              <span>
                파일명: <code>analysis-cache.json</code>
              </span>
              <span>·</span>
              <span>
                데이터 출처:{' '}
                <strong>{dataSourceMode === 'remote' ? '원격 data 브랜치' : '로컬 public/data'}</strong>
              </span>
              <span>·</span>
              <span>최근 갱신: {formatUpdatedAt(scheduleIndex.updated_at)}</span>
            </div>
            <p className="download-cache-desc">
              전체 7개사의 누적 방송 상품에서 핵심 9개 컬럼(
              <code>
                방송일 · 쇼핑몰 · 시작시간 · 방송ID · 상품명 · 브랜드 · 카테고리 · 가격 · 상품URL
              </code>
              )만 튜플 배열로 압축해 저장한 분석 전용 데이터셋입니다. 수백 개 원본 JSON을 개별 수집하지 않고도 즉시 파이썬·JS 분석에 활용할 수 있습니다.
            </p>
          </div>

          <div className="download-cache-actions">
            <button
              type="button"
              className="ctrl-btn is-active download-primary-btn"
              disabled={cacheDownloading}
              onClick={() => void handleDownloadCache()}
            >
              {cacheDownloading ? (
                <Loader2 size={16} className="hs-spin-icon" aria-hidden="true" />
              ) : (
                <Download size={16} aria-hidden="true" />
              )}
              <span>
                {cacheDownloading ? '다운로드 중…' : '분석 데이터 다운로드 (analysis-cache.json)'}
              </span>
            </button>

            {cacheDownloading && (
              <button type="button" className="ctrl-btn" onClick={handleCancelCache}>
                <X size={14} aria-hidden="true" />
                <span>취소</span>
              </button>
            )}
          </div>
        </div>

        {cacheDownloading && cacheProgress && (
          <div className="download-progress-wrap" role="status" aria-live="polite">
            <div className="download-progress-meta">
              <span>
                사전 통합캐시 내려받는 중… ({formatBytes(cacheProgress.loaded)}
                {cacheProgress.total ? ` / ${formatBytes(cacheProgress.total)}` : ''})
              </span>
              {cachePct !== null && <strong>{cachePct}%</strong>}
            </div>
            <div className="download-progress-track">
              <div
                className="download-progress-bar"
                style={{ width: `${cachePct ?? 100}%` }}
              />
            </div>
          </div>
        )}

        {cacheLastSize !== null && !cacheDownloading && !cacheError && (
          <div className="download-result-banner is-success">
            <strong>다운로드 완료:</strong> <code>analysis-cache.json</code> (
            {formatBytes(cacheLastSize)})
          </div>
        )}

        {cacheError && !cacheDownloading && (
          <div className="download-result-banner is-error">{cacheError}</div>
        )}

        <div className="download-meta-row">
          <span className="download-meta-label">메타데이터 다운로드</span>
          <div className="controls-group">
            <button
              type="button"
              className="ctrl-btn"
              disabled={metaDownloading === 'index.json'}
              onClick={() => void handleDownloadMeta('index.json')}
            >
              <Download size={13} aria-hidden="true" />
              <span>{metaDownloading === 'index.json' ? 'index.json 받는 중…' : 'index.json'}</span>
            </button>
            <button
              type="button"
              className="ctrl-btn"
              disabled={metaDownloading === 'crawl-history.json'}
              onClick={() => void handleDownloadMeta('crawl-history.json')}
            >
              <Download size={13} aria-hidden="true" />
              <span>
                {metaDownloading === 'crawl-history.json'
                  ? 'crawl-history.json 받는 중…'
                  : 'crawl-history.json'}
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

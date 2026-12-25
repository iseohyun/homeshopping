/**
 * 수집 데이터 다운로드 및 변환 유틸리티
 * - Cross-Origin(GitHub Raw) 환경에서도 실제 파일 저장이 동작하도록 Blob 다운로드 지원
 * - 선택 사이트 × 기간 × 필드 범위(표준/전체) × 형식(CSV / JSON / ZIP / 엑셀 통합 / 엑셀 쇼핑몰별) 일괄 내보내기
 * - 사전 통합캐시(analysis-cache.json) 스트리밍 진행률 다운로드 지원
 */

import { Zip, ZipDeflate, strToU8 } from 'fflate';
import { CHANNELS } from '../data/channels';
import type { ChannelDailySchedule, ScheduleIndex, ScheduleItem } from '../types/schedule';
import { BUILD_TAG } from '../version';
import {
  type DataSourceMode,
  fetchChannelSchedule,
  fetchChannelScheduleBytes,
  getAnalysisCacheUrl,
} from './dataSource';
import {
  type XlsxCellValue,
  type XlsxColumnDef,
  type XlsxSheetInput,
  buildXlsxBlobAsync,
} from './xlsxBuilder';

export type ExportFormat = 'csv' | 'json' | 'zip' | 'xlsx_single' | 'xlsx_by_channel';
export type ExportFieldScope = 'standard' | 'full';

export interface ExportTargetFile {
  channelCode: string;
  channelName: string;
  date: string;
  count: number;
  sizeBytes: number;
}

export interface ExportProgress {
  phase: 'fetching' | 'building' | 'done';
  completedFiles: number;
  totalFiles: number;
  processedItems: number;
  message: string;
}

export interface ExportRequest {
  channelCodes: string[];
  startDate: string;
  endDate: string;
  format: ExportFormat;
  fieldScope: ExportFieldScope;
  scheduleIndex: ScheduleIndex;
  dataSourceMode: DataSourceMode;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}

export interface ExportResult {
  fileName: string;
  fileSizeBytes: number;
  fileCount: number;
  itemCount: number;
  failedCount: number;
}

export interface StandardFlatItem {
  broadcast_date: string;
  channel_code: string;
  channel_name: string;
  broadcast_id: string;
  start_time: string;
  end_time: string;
  program_name: string;
  broadcaster: string | null;
  product_id: string;
  product_name: string;
  brand_name: string | null;
  category: string | null;
  is_representative: boolean;
  is_consultation: boolean;
  normal_price: number | null;
  sale_price: number | null;
  benefit_price: number | null;
  discount_rate: number | null;
  free_shipping: boolean;
  benefit_tags: string[];
  thumbnail_url: string;
  product_url: string;
}

export interface FullFlatItem extends StandardFlatItem {
  raw?: unknown;
}

export const STANDARD_FIELD_COLUMNS: Array<XlsxColumnDef & { key: keyof StandardFlatItem }> = [
  { key: 'broadcast_date', header: '방송일', width: 12, type: 'string' },
  { key: 'channel_code', header: '채널코드', width: 12, type: 'string' },
  { key: 'channel_name', header: '쇼핑몰', width: 14, type: 'string' },
  { key: 'broadcast_id', header: '방송ID', width: 22, type: 'string' },
  { key: 'start_time', header: '시작시간', width: 10, type: 'string' },
  { key: 'end_time', header: '종료시간', width: 10, type: 'string' },
  { key: 'program_name', header: '프로그램명', width: 24, type: 'string' },
  { key: 'broadcaster', header: '방송인', width: 14, type: 'string' },
  { key: 'product_id', header: '상품코드', width: 16, type: 'string' },
  { key: 'product_name', header: '상품명', width: 46, type: 'string' },
  { key: 'brand_name', header: '브랜드', width: 16, type: 'string' },
  { key: 'category', header: '카테고리', width: 16, type: 'string' },
  { key: 'is_representative', header: '대표상품', width: 10, type: 'string' },
  { key: 'is_consultation', header: '상담상품', width: 10, type: 'string' },
  { key: 'normal_price', header: '정상가', width: 13, type: 'number' },
  { key: 'sale_price', header: '판매가', width: 13, type: 'number' },
  { key: 'benefit_price', header: '혜택가', width: 13, type: 'number' },
  { key: 'discount_rate', header: '할인율(%)', width: 10, type: 'number' },
  { key: 'free_shipping', header: '무료배송', width: 10, type: 'string' },
  { key: 'benefit_tags', header: '혜택태그', width: 24, type: 'string' },
  { key: 'thumbnail_url', header: '썸네일URL', width: 34, type: 'string' },
  { key: 'product_url', header: '상품URL', width: 38, type: 'string' },
];

const FETCH_CONCURRENCY = 6;

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/**
 * Blob 객체를 브라우저 다운로드로 저장한다.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Cross-Origin URL에서도 강제로 파일 다운로드가 되도록 fetch -> Blob으로 저장한다.
 */
export async function downloadUrlAsFile(
  url: string,
  filename: string,
  opts?: {
    signal?: AbortSignal;
    onProgress?: (loadedBytes: number, totalBytes: number | null) => void;
  }
): Promise<number> {
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}t=${Date.now()}`, {
    cache: 'no-store',
    signal: opts?.signal,
  });
  if (!res.ok) {
    throw new Error(`파일 다운로드 실패 (HTTP ${res.status})`);
  }

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const totalHeader = res.headers.get('content-length');
  const totalBytes = totalHeader && Number.isFinite(Number(totalHeader)) ? Number(totalHeader) : null;

  if (res.body && opts?.onProgress) {
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    let loaded = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(new Uint8Array(value));
        loaded += value.byteLength;
        opts.onProgress(loaded, totalBytes);
      }
    }

    const blob = new Blob(chunks, { type: contentType });
    triggerBlobDownload(blob, filename);
    return blob.size;
  }

  const blob = await res.blob();
  opts?.onProgress?.(blob.size, blob.size);
  triggerBlobDownload(blob, filename);
  return blob.size;
}

/**
 * 사전 통합캐시(analysis-cache.json)를 다운로드한다.
 */
export async function downloadAnalysisCacheFile(
  dataSourceMode: DataSourceMode,
  opts?: {
    signal?: AbortSignal;
    onProgress?: (loadedBytes: number, totalBytes: number | null) => void;
  }
): Promise<{ fileName: string; fileSizeBytes: number }> {
  const url = getAnalysisCacheUrl(dataSourceMode);
  const fileName = 'analysis-cache.json';
  const fileSizeBytes = await downloadUrlAsFile(url, fileName, opts);
  return { fileName, fileSizeBytes };
}

/**
 * scheduleIndex에서 선택된 쇼핑몰과 날짜 범위에 해당하는 파일 목록을 계산한다.
 */
export function resolveExportTargets(
  scheduleIndex: ScheduleIndex | null,
  channelCodes: string[],
  startDate: string,
  endDate: string
): ExportTargetFile[] {
  if (!scheduleIndex || channelCodes.length === 0) return [];

  const from = startDate && endDate && startDate > endDate ? endDate : startDate;
  const to = startDate && endDate && startDate > endDate ? startDate : endDate;
  const selectedSet = new Set(channelCodes);
  const targets: ExportTargetFile[] = [];

  for (const ch of CHANNELS) {
    if (!selectedSet.has(ch.code)) continue;
    const dates = [...(scheduleIndex.channels?.[ch.code] || [])].sort((a, b) => a.localeCompare(b));
    for (const date of dates) {
      if (from && date < from) continue;
      if (to && date > to) continue;
      targets.push({
        channelCode: ch.code,
        channelName: ch.name,
        date,
        count: scheduleIndex.counts?.[ch.code]?.[date] ?? 0,
        sizeBytes: scheduleIndex.sizes?.[ch.code]?.[date] ?? 0,
      });
    }
  }

  // 날짜 오름차순 -> CHANNELS 정의 순서
  const chOrder = new Map(CHANNELS.map((c, idx) => [c.code, idx]));
  targets.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (chOrder.get(a.channelCode) ?? 99) - (chOrder.get(b.channelCode) ?? 99)
  );
  return targets;
}

function buildExportFileName(req: ExportRequest): string {
  const allCodes = CHANNELS.map((c) => c.code);
  const channelTag =
    req.channelCodes.length === allCodes.length
      ? 'ALL'
      : req.channelCodes.length <= 3
        ? req.channelCodes.join('-')
        : `${req.channelCodes.length}ch`;

  const s = (req.startDate || '').replace(/-/g, '');
  const e = (req.endDate || '').replace(/-/g, '');
  const dateTag = s && e ? (s === e ? s : `${s}-${e}`) : s || e || 'all-dates';
  const scopeTag = req.fieldScope === 'full' ? 'full' : 'std';

  const extMap: Record<ExportFormat, string> = {
    csv: '.csv',
    json: '.json',
    zip: '.zip',
    xlsx_single: '_single.xlsx',
    xlsx_by_channel: '_by-channel.xlsx',
  };

  return `homeshopping_${channelTag}_${dateTag}_${scopeTag}${extMap[req.format]}`;
}

function toFlatItem(
  channelCode: string,
  channelName: string,
  broadcastDate: string,
  item: ScheduleItem,
  includeRaw: boolean
): FullFlatItem {
  const base: StandardFlatItem = {
    broadcast_date: broadcastDate,
    channel_code: channelCode,
    channel_name: channelName,
    broadcast_id: item.broadcast_id || '',
    start_time: item.start_time || '',
    end_time: item.end_time || '',
    program_name: item.program_name || '',
    broadcaster: item.broadcaster ?? null,
    product_id: item.product_id || '',
    product_name: item.product_name || '',
    brand_name: item.brand_name ?? null,
    category: item.category ?? null,
    is_representative: Boolean(item.is_representative),
    is_consultation: Boolean(item.is_consultation),
    normal_price: item.normal_price ?? null,
    sale_price: item.sale_price ?? null,
    benefit_price: item.benefit_price ?? null,
    discount_rate: item.discount_rate ?? null,
    free_shipping: Boolean(item.free_shipping),
    benefit_tags: Array.isArray(item.benefit_tags) ? item.benefit_tags : [],
    thumbnail_url: item.thumbnail_url || '',
    product_url: item.product_url || '',
  };

  if (includeRaw) {
    return { ...base, raw: item.raw ?? null };
  }
  return base;
}

function flatItemToStandardRow(item: StandardFlatItem): XlsxCellValue[] {
  return [
    item.broadcast_date,
    item.channel_code,
    item.channel_name,
    item.broadcast_id,
    item.start_time,
    item.end_time,
    item.program_name,
    item.broadcaster ?? '',
    item.product_id,
    item.product_name,
    item.brand_name ?? '',
    item.category ?? '',
    item.is_representative ? 'Y' : 'N',
    item.is_consultation ? 'Y' : 'N',
    item.normal_price,
    item.sale_price,
    item.benefit_price,
    item.discount_rate,
    item.free_shipping ? 'Y' : 'N',
    item.benefit_tags.length > 0 ? item.benefit_tags.join(' | ') : '',
    item.thumbnail_url,
    item.product_url,
  ];
}

/**
 * 채널 API 원본(raw) 객체를 엑셀/CSV 열로 펼칠 수 있도록 평탄화한다.
 * - 중첩 객체는 점(.) 표기법으로 전개 (예: program.pgmNm, goods.busChnId)
 * - 원시 값 배열은 ' | '로 연결, null/빈 문자열은 생략
 */
function flattenRawObject(
  value: unknown,
  prefix = '',
  out: Record<string, XlsxCellValue> = {},
  depth = 0
): Record<string, XlsxCellValue> {
  if (value === null || value === undefined || typeof value !== 'object' || depth > 5) {
    return out;
  }

  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    const key = prefix ? `${prefix}.${k}` : k;

    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      const allPrimitive = v.every(
        (el) => el === null || el === undefined || typeof el !== 'object'
      );
      if (allPrimitive) {
        const joined = v
          .filter((el) => el !== null && el !== undefined && String(el).trim() !== '')
          .map((el) => String(el).trim())
          .join(' | ');
        if (joined) out[key] = joined;
      } else {
        out[key] = JSON.stringify(v);
      }
    } else if (typeof v === 'object') {
      flattenRawObject(v, key, out, depth + 1);
    } else if (typeof v === 'number') {
      if (Number.isFinite(v)) out[key] = v;
    } else if (typeof v === 'boolean') {
      out[key] = v;
    } else {
      const trimmed = String(v).trim();
      if (trimmed) out[key] = trimmed;
    }
  }

  return out;
}

/**
 * 표준 22개 열 + (전체 필드일 때) raw 평탄화 독립 열을 조합해 표 데이터셋을 생성한다.
 * 쇼핑몰별 시트에서는 해당 쇼핑몰에 존재하는 raw 키만 독립 열로 추가된다.
 */
function buildTabularDataset(
  items: FullFlatItem[],
  includeRaw: boolean
): { columns: XlsxColumnDef[]; rows: XlsxCellValue[][] } {
  if (!includeRaw) {
    return {
      columns: STANDARD_FIELD_COLUMNS,
      rows: items.map((it) => flatItemToStandardRow(it)),
    };
  }

  const flatRawList: Array<Record<string, XlsxCellValue>> = new Array(items.length);
  const rawKeyOrder: string[] = [];
  const rawKeyType = new Map<string, 'number' | 'string'>();

  for (let i = 0; i < items.length; i++) {
    const flattened = items[i].raw ? flattenRawObject(items[i].raw) : {};
    flatRawList[i] = flattened;
    for (const [k, v] of Object.entries(flattened)) {
      if (!rawKeyType.has(k)) {
        rawKeyOrder.push(k);
        rawKeyType.set(k, typeof v === 'number' ? 'number' : 'string');
      } else if (rawKeyType.get(k) === 'number' && typeof v !== 'number') {
        rawKeyType.set(k, 'string');
      }
    }
  }

  const rawColumns: XlsxColumnDef[] = rawKeyOrder.map((key) => ({
    header: key,
    width: Math.min(36, Math.max(12, key.length + 2)),
    type: rawKeyType.get(key) ?? 'string',
  }));

  const columns: XlsxColumnDef[] = [...STANDARD_FIELD_COLUMNS, ...rawColumns];
  const rows: XlsxCellValue[][] = items.map((it, idx) => {
    const base = flatItemToStandardRow(it);
    const flatRaw = flatRawList[idx];
    for (let k = 0; k < rawKeyOrder.length; k++) {
      const val = flatRaw[rawKeyOrder[k]];
      base.push(val !== undefined ? val : '');
    }
    return base;
  });

  return { columns, rows };
}

function escapeCsvCell(val: XlsxCellValue): string {
  if (val === null || val === undefined) return '';
  const s = typeof val === 'boolean' ? (val ? 'Y' : 'N') : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function stripRawFromSchedule(data: ChannelDailySchedule): ChannelDailySchedule {
  return {
    ...data,
    items: (data.items || []).map(({ raw: _raw, ...rest }) => rest),
  };
}

/**
 * 동시성 제한(concurrency)을 유지하며 비동기 작업을 실행하고 완료 시 콜백을 호출한다.
 */
async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  signal: AbortSignal | undefined,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const limit = Math.min(concurrency, items.length);

  const runners = Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      if (signal?.aborted) {
        throw new DOMException('사용자가 다운로드를 취소했습니다.', 'AbortError');
      }
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
}

/**
 * 선택한 조건의 데이터를 일괄 수집·변환해 브라우저 다운로드로 저장한다.
 */
export async function exportCollectedData(req: ExportRequest): Promise<ExportResult> {
  const targets = resolveExportTargets(
    req.scheduleIndex,
    req.channelCodes,
    req.startDate,
    req.endDate
  );
  if (targets.length === 0) {
    throw new Error('선택한 조건에 해당하는 수집 데이터가 없습니다.');
  }

  const fileName = buildExportFileName(req);
  const includeRaw = req.fieldScope === 'full';
  let completedFiles = 0;
  let processedItems = 0;
  let failedCount = 0;

  const notify = (phase: ExportProgress['phase'], message: string) => {
    req.onProgress?.({
      phase,
      completedFiles,
      totalFiles: targets.length,
      processedItems,
      message,
    });
  };

  notify('fetching', `대상 파일 ${targets.length.toLocaleString()}개 수집 준비 중…`);

  // 1) ZIP 형식: 스트리밍 ZIP으로 채널/날짜별 JSON 묶음 (메모리 사용량 최소화)
  if (req.format === 'zip') {
    const outChunks: BlobPart[] = [];
    let zipError: Error | null = null;
    const zip = new Zip((err, data) => {
      if (err) {
        zipError = err;
        return;
      }
      if (data && data.length > 0) {
        outChunks.push(new Uint8Array(data));
      }
    });

    await runWithConcurrency(targets, FETCH_CONCURRENCY, req.signal, async (target) => {
      const cacheKey = `${BUILD_TAG}-${target.count}`;
      try {
        let bytes: Uint8Array;
        if (includeRaw) {
          // 전체 필드: 수집된 원본 JSON 파일 원문 바이트 그대로 압축
          bytes = await fetchChannelScheduleBytes(
            target.channelCode,
            target.date,
            req.dataSourceMode,
            cacheKey,
            req.signal
          );
          processedItems += target.count;
        } else {
          // 표준 필드: raw 필드만 제거한 채널/날짜별 JSON 압축
          const data = await fetchChannelSchedule(
            target.channelCode,
            target.date,
            req.dataSourceMode,
            cacheKey,
            req.signal
          );
          const cleaned = stripRawFromSchedule(data);
          processedItems += cleaned.items.length;
          bytes = strToU8(JSON.stringify(cleaned, null, 2));
        }

        const entry = new ZipDeflate(`${target.channelCode}/${target.date}.json`, { level: 6 });
        zip.add(entry);
        entry.push(bytes, true);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        failedCount++;
      } finally {
        completedFiles++;
        notify(
          'fetching',
          `ZIP 압축 중 (${completedFiles.toLocaleString()} / ${targets.length.toLocaleString()} 파일)`
        );
      }
    });

    if (req.signal?.aborted) {
      throw new DOMException('사용자가 다운로드를 취소했습니다.', 'AbortError');
    }

    notify('building', 'ZIP 아카이브 마무리 중…');
    await yieldToMain();
    zip.end();
    if (zipError) throw zipError;

    const blob = new Blob(outChunks, { type: 'application/zip' });
    triggerBlobDownload(blob, fileName);
    notify('done', '다운로드 완료');

    return {
      fileName,
      fileSizeBytes: blob.size,
      fileCount: targets.length - failedCount,
      itemCount: processedItems,
      failedCount,
    };
  }

  // 2) CSV / JSON / 엑셀: 대상 파일별 데이터를 fetch해 정렬 순서를 유지해 수집
  const perFileItems: Array<FullFlatItem[]> = new Array(targets.length);

  await runWithConcurrency(targets, FETCH_CONCURRENCY, req.signal, async (target, idx) => {
    const cacheKey = `${BUILD_TAG}-${target.count}`;
    try {
      const data = await fetchChannelSchedule(
        target.channelCode,
        target.date,
        req.dataSourceMode,
        cacheKey,
        req.signal
      );
      const list = (data.items || []).map((it) =>
        toFlatItem(target.channelCode, target.channelName, target.date, it, includeRaw)
      );
      perFileItems[idx] = list;
      processedItems += list.length;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      perFileItems[idx] = [];
      failedCount++;
    } finally {
      completedFiles++;
      notify(
        'fetching',
        `데이터 수집 중 (${completedFiles.toLocaleString()} / ${targets.length.toLocaleString()} 파일 · ${processedItems.toLocaleString()}건)`
      );
    }
  });

  if (req.signal?.aborted) {
    throw new DOMException('사용자가 다운로드를 취소했습니다.', 'AbortError');
  }

  const allItems: FullFlatItem[] = [];
  for (const list of perFileItems) {
    if (list && list.length > 0) {
      for (const item of list) allItems.push(item);
    }
  }

  if (allItems.length === 0) {
    throw new Error('선택한 조건에서 추출된 방송 상품 데이터가 0건입니다.');
  }

  let blob: Blob;

  if (req.format === 'csv') {
    notify('building', `CSV 파일 생성 중 (${allItems.length.toLocaleString()}건)…`);
    await yieldToMain();
    const { columns, rows } = buildTabularDataset(allItems, includeRaw);

    const parts: BlobPart[] = ['\uFEFF', columns.map((c) => escapeCsvCell(c.header)).join(',') + '\r\n'];
    const CHUNK = 500;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const end = Math.min(i + CHUNK, rows.length);
      const lines: string[] = [];
      for (let j = i; j < end; j++) {
        lines.push(rows[j].map(escapeCsvCell).join(','));
      }
      parts.push(lines.join('\r\n') + '\r\n');
    }
    blob = new Blob(parts, { type: 'text/csv;charset=utf-8' });
  } else if (req.format === 'json') {
    notify('building', `통합 JSON 생성 중 (${allItems.length.toLocaleString()}건)…`);
    await yieldToMain();
    const meta = {
      exported_at: new Date().toISOString(),
      field_scope: req.fieldScope,
      filters: {
        channels: req.channelCodes,
        start_date: req.startDate,
        end_date: req.endDate,
      },
      summary: {
        file_count: targets.length - failedCount,
        item_count: allItems.length,
        failed_files: failedCount,
      },
    };
    const metaJson = JSON.stringify(meta, null, 2);
    // 마지막 닫는 중괄호 앞에 items 배열을 청크 단위로 스트리밍 결합 (대용량 문자열 OOM 방지)
    const parts: BlobPart[] = [metaJson.slice(0, -2) + ',\n  "items": [\n'];
    const CHUNK = 400;
    for (let i = 0; i < allItems.length; i += CHUNK) {
      const end = Math.min(i + CHUNK, allItems.length);
      const segs: string[] = [];
      for (let j = i; j < end; j++) {
        const suffix = j === allItems.length - 1 ? '' : ',';
        segs.push('    ' + JSON.stringify(allItems[j]) + suffix);
      }
      parts.push(segs.join('\n') + '\n');
    }
    parts.push('  ]\n}\n');
    blob = new Blob(parts, { type: 'application/json;charset=utf-8' });
  } else if (req.format === 'xlsx_single') {
    notify('building', `엑셀(통합 1시트) 생성 중 (${allItems.length.toLocaleString()}건)…`);
    await yieldToMain();
    const { columns, rows } = buildTabularDataset(allItems, includeRaw);
    blob = await buildXlsxBlobAsync([{ name: '전체편성표', columns, rows }], {
      signal: req.signal,
      onProgress: (written, total) =>
        notify(
          'building',
          `엑셀(통합 1시트) 생성 중 (${written.toLocaleString()} / ${total.toLocaleString()}행)…`
        ),
    });
  } else {
    notify('building', `엑셀(쇼핑몰별 시트) 생성 중 (${allItems.length.toLocaleString()}건)…`);
    await yieldToMain();

    const grouped = new Map<string, FullFlatItem[]>();
    for (const item of allItems) {
      const list = grouped.get(item.channel_code);
      if (list) list.push(item);
      else grouped.set(item.channel_code, [item]);
    }

    const sheets: XlsxSheetInput[] = [];
    for (const ch of CHANNELS) {
      const chItems = grouped.get(ch.code);
      if (chItems && chItems.length > 0) {
        const { columns, rows } = buildTabularDataset(chItems, includeRaw);
        sheets.push({
          name: ch.name,
          columns,
          rows,
        });
      }
    }

    blob = await buildXlsxBlobAsync(sheets, {
      signal: req.signal,
      onProgress: (written, total) =>
        notify(
          'building',
          `엑셀(쇼핑몰별 시트) 생성 중 (${written.toLocaleString()} / ${total.toLocaleString()}행)…`
        ),
    });
  }

  triggerBlobDownload(blob, fileName);
  notify('done', '다운로드 완료');

  return {
    fileName,
    fileSizeBytes: blob.size,
    fileCount: targets.length - failedCount,
    itemCount: allItems.length,
    failedCount,
  };
}

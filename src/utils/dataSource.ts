/**
 * 데이터 소스 추상화 계층
 * - 로컬 개발(localhost / DEV): ./data (public/data)에서 실시간 폴링
 * - 배포 환경(GitHub Pages): 원격 data 브랜치(GitHub Raw) 우선 조회 -> 미존재/오류 시 ./data 정적 번들 폴백
 */

import type { ChannelDailySchedule, ScheduleIndex } from '../types/schedule';
import { BUILD_TAG } from '../version';

export type DataSourceMode = 'local' | 'remote';

const DEFAULT_REMOTE_DATA_BASE =
  'https://raw.githubusercontent.com/iseohyun/homeshopping/data';

const LOCAL_DATA_BASE = './data';

function getConfiguredRemoteBase(): string {
  const envBase = import.meta.env.VITE_DATA_BASE_URL as string | undefined;
  return (envBase && envBase.trim() ? envBase.trim() : DEFAULT_REMOTE_DATA_BASE).replace(/\/+$/, '');
}

export function isLocalRuntime(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function getDataBaseUrl(mode: DataSourceMode): string {
  return mode === 'remote' ? getConfiguredRemoteBase() : LOCAL_DATA_BASE;
}

export function getChannelScheduleUrl(
  channelCode: string,
  dateStr: string,
  mode: DataSourceMode
): string {
  const base = getDataBaseUrl(mode);
  return `${base}/${channelCode}/${dateStr}.json`;
}

export function getAnalysisCacheUrl(mode: DataSourceMode): string {
  return `${getDataBaseUrl(mode)}/analysis-cache.json`;
}

export function getPollIntervalMs(mode: DataSourceMode): number {
  return mode === 'local' ? 5000 : 30000;
}

export interface FetchIndexResult {
  index: ScheduleIndex;
  mode: DataSourceMode;
}

/**
 * 최신 index.json을 캐시 우회로 조회한다.
 * 배포 환경에서는 원격 data 브랜치를 먼저 시도하고, 실패하면 정적 ./data로 폴백한다.
 */
export async function fetchDataIndex(preferredMode?: DataSourceMode): Promise<FetchIndexResult> {
  const candidates: DataSourceMode[] = preferredMode
    ? preferredMode === 'remote'
      ? ['remote', 'local']
      : ['local', 'remote']
    : isLocalRuntime()
      ? ['local']
      : ['remote', 'local'];

  let lastError: unknown = null;
  const bust = Date.now();

  for (const mode of candidates) {
    const base = getDataBaseUrl(mode);
    try {
      const res = await fetch(`${base}/index.json?t=${bust}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const index = (await res.json()) as ScheduleIndex;
      if (!index || typeof index !== 'object' || !index.channels) {
        throw new Error('Invalid index.json payload');
      }
      return { index, mode };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('수집 데이터 인덱스를 불러오지 못했습니다.');
}

/**
 * 특정 채널 + 날짜의 편성표 JSON을 조회한다.
 */
export async function fetchChannelSchedule(
  channelCode: string,
  dateStr: string,
  mode: DataSourceMode,
  cacheKey?: string,
  signal?: AbortSignal
): Promise<ChannelDailySchedule> {
  const base = getDataBaseUrl(mode);
  const v = encodeURIComponent(cacheKey || BUILD_TAG);
  const res = await fetch(`${base}/${channelCode}/${dateStr}.json?v=${v}`, {
    cache: mode === 'local' ? 'no-store' : 'default',
    signal,
  });
  if (!res.ok) {
    throw new Error(`데이터 로드 실패 (HTTP ${res.status})`);
  }
  return (await res.json()) as ChannelDailySchedule;
}

/**
 * 특정 채널 + 날짜의 원본 JSON 바이트(Uint8Array)를 그대로 조회한다. (ZIP 원본 묶음용)
 */
export async function fetchChannelScheduleBytes(
  channelCode: string,
  dateStr: string,
  mode: DataSourceMode,
  cacheKey?: string,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const base = getDataBaseUrl(mode);
  const v = encodeURIComponent(cacheKey || BUILD_TAG);
  const res = await fetch(`${base}/${channelCode}/${dateStr}.json?v=${v}`, {
    cache: mode === 'local' ? 'no-store' : 'default',
    signal,
  });
  if (!res.ok) {
    throw new Error(`원본 파일 로드 실패 (HTTP ${res.status})`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * crawl-history.json을 최신 상태로 조회한다.
 */
export async function fetchCrawlHistory<T>(mode: DataSourceMode): Promise<T | null> {
  const base = getDataBaseUrl(mode);
  const res = await fetch(`${base}/crawl-history.json?t=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

/**
 * 00:30 사전 빌드된 경량 분석 캐시(analysis-cache.json) 페이로드 타입
 */
export type AnalysisCacheRow = [
  dateIdx: number,
  chIdx: number,
  startTime: string,
  broadcastId: string,
  productName: string,
  brandName: string | null,
  category: string | null,
  price: number | null,
  productUrl: string,
];

export interface AnalysisCachePayload {
  version: number;
  generated_at: string;
  source_index_updated_at: string | null;
  included_keys: string[];
  channels: Array<{ code: string; name: string }>;
  dates: string[];
  rows: AnalysisCacheRow[];
}

/**
 * 00:30 사전 집계된 경량 키워드·잔디 요약 캐시(analysis-summary.json) 페이로드 타입
 * - keywords: [word, aiCatCode(0=product,1=brand,2=general), totalCount, perChannelCounts[]]
 * - keyword_daily: { [word]: [dateIdx, chIdx, count][] }
 */
export interface AnalysisSummaryPayload {
  version: number;
  generated_at: string;
  source_index_updated_at: string | null;
  total_records: number;
  channels: Array<{ code: string; name: string }>;
  dates: string[];
  daily_totals: Record<string, number[]>;
  keywords: Array<[word: string, aiCatCode: number, total: number, byChannel: number[]]>;
  keyword_daily: Record<string, Array<[dateIdx: number, chIdx: number, count: number]>>;
}

/**
 * 사전 집계된 경량 analysis-summary.json (~360KB)을 단일 요청으로 조회한다.
 */
export async function fetchAnalysisSummary(
  mode: DataSourceMode,
  cacheKey?: string
): Promise<AnalysisSummaryPayload | null> {
  const base = getDataBaseUrl(mode);
  const v = encodeURIComponent(cacheKey || BUILD_TAG);
  try {
    const res = await fetch(`${base}/analysis-summary.json?v=${v}`, {
      cache: mode === 'local' ? 'no-store' : 'default',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AnalysisSummaryPayload;
    if (!data || data.version !== 1 || !Array.isArray(data.keywords)) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * 사전 빌드된 analysis-cache.json을 단일 요청으로 조회한다.
 * 캐시가 아직 생성되지 않았거나 오류 시 null을 반환해 개별 파일 폴백을 허용한다.
 */
export async function fetchAnalysisCache(
  mode: DataSourceMode,
  cacheKey?: string
): Promise<AnalysisCachePayload | null> {
  const base = getDataBaseUrl(mode);
  const v = encodeURIComponent(cacheKey || BUILD_TAG);
  try {
    const res = await fetch(`${base}/analysis-cache.json?v=${v}`, {
      cache: mode === 'local' ? 'no-store' : 'default',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AnalysisCachePayload;
    if (!data || data.version !== 1 || !Array.isArray(data.rows)) return null;
    return data;
  } catch {
    return null;
  }
}

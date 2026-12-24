/**
 * 크롤러 공통 데이터 저장소 유틸리티
 * - 원자적 파일 쓰기(writeJsonAtomic)로 프론트엔드 실시간 폴링 중 부분 쓰기(깨진 JSON) 방지
 * - crawl-history.json / index.json 갱신 공통화
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '..', '..', 'public', 'data');
export const HISTORY_PATH = path.join(DATA_DIR, 'crawl-history.json');
export const INDEX_PATH = path.join(DATA_DIR, 'index.json');

export function getKstDateString(arg) {
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) return arg;
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

export function getKstIsoNow() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().replace('Z', '+09:00');
}

export function extractKstDate(iso) {
  if (!iso) return null;
  if (typeof iso === 'string' && iso.endsWith('+09:00') && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    return iso.slice(0, 10);
  }
  const ms = Date.parse(String(iso));
  if (Number.isFinite(ms)) {
    return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  const m = String(iso).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/**
 * 방송일과 실제 수집 시각(KST)을 비교해 수집 완성도를 판정한다.
 * - preview: 방송일 이전에 미리 수집한 미래 편성표
 * - partial: 방송일 당일 중(진행 중)에 수집한 편성표
 * - final:   방송일이 지난 다음 날 이후 확정 수집한 편성표
 */
export function computeCompleteness(broadcastDate, scannedAtIso) {
  const scannedDate = extractKstDate(scannedAtIso);
  if (!scannedDate || !broadcastDate) return 'partial';
  if (scannedDate < broadcastDate) return 'preview';
  if (scannedDate === broadcastDate) return 'partial';
  return 'final';
}

/**
 * 임시 파일에 기록 후 rename으로 교체하는 원자적 JSON 쓰기.
 * Windows에서 rename 대상이 일시적으로 잠긴 경우 짧은 재시도를 수행한다.
 */
export async function writeJsonAtomic(targetPath, data) {
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const text = JSON.stringify(data, null, 2);
  await fs.writeFile(tmpPath, text, 'utf-8');

  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await fs.rename(tmpPath, targetPath);
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
    }
  }

  // rename이 반복 실패하면 임시 파일 정리 후 직접 쓰기 폴백
  try {
    await fs.unlink(tmpPath);
  } catch (unlinkErr) {
    if (unlinkErr?.code !== 'ENOENT') {
      console.warn(`[data-store] 임시 파일 삭제 실패 (${tmpPath}):`, unlinkErr.message);
    }
  }
  if (lastErr) {
    await fs.writeFile(targetPath, text, 'utf-8');
  }
}

export async function loadHistory() {
  try {
    const raw = await fs.readFile(HISTORY_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      updated_at: parsed.updated_at || null,
      records: parsed.records || {},
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { updated_at: null, records: {}, runs: [] };
  }
}

export async function saveHistory(history) {
  history.updated_at = getKstIsoNow();
  if (history.runs.length > 100) history.runs = history.runs.slice(0, 100);
  await writeJsonAtomic(HISTORY_PATH, history);
}

export async function rebuildIndex(adapters) {
  const index = {
    updated_at: getKstIsoNow(),
    channels: {},
    counts: {},
    sizes: {},
    scanned_at: {},
    completeness: {},
  };

  for (const adapter of adapters) {
    const code = adapter.code;
    const chDir = path.join(DATA_DIR, code);
    let files = [];
    try {
      files = (await fs.readdir(chDir)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
    } catch {
      files = [];
    }
    const dates = files.map((f) => f.replace(/\.json$/, '')).sort((a, b) => b.localeCompare(a));
    index.channels[code] = dates;
    index.counts[code] = {};
    index.sizes[code] = {};
    index.scanned_at[code] = {};
    index.completeness[code] = {};

    for (const d of dates) {
      const filePath = path.join(chDir, `${d}.json`);
      try {
        const [stat, content] = await Promise.all([
          fs.stat(filePath),
          fs.readFile(filePath, 'utf-8'),
        ]);
        const raw = JSON.parse(content);
        const scannedAt = raw.crawled_at || stat.mtime.toISOString();
        index.counts[code][d] = Array.isArray(raw.items) ? raw.items.length : 0;
        index.sizes[code][d] = stat.size;
        index.scanned_at[code][d] = scannedAt;
        index.completeness[code][d] = computeCompleteness(d, scannedAt);
      } catch {
        index.counts[code][d] = 0;
        index.sizes[code][d] = 0;
      }
    }
  }

  await writeJsonAtomic(INDEX_PATH, index);
  return index;
}

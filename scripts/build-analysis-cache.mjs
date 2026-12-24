/**
 * 잔디 그래프·키워드 분석용 사전 빌드 경량 캐시 생성기
 *
 * - public/data/index.json에 등록된 모든 채널×일자 JSON에서 raw 필드를 제거하고
 *   분석/잔디그래프에 필요한 최소 필드만 튜플 배열로 압축하여 public/data/analysis-cache.json 생성.
 * - 브라우저가 수백 개의 원본 JSON(수백 MB)을 일일이 fetch하는 대신
 *   단 1개의 경량 캐시 파일만 로드해 즉시 분석 화면을 열 수 있게 한다.
 *
 * 사용법:
 *   node scripts/build-analysis-cache.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ADAPTERS } from './adapters/index.mjs';
import { DATA_DIR, INDEX_PATH, getKstIsoNow } from './lib/data-store.mjs';

const CACHE_PATH = path.join(DATA_DIR, 'analysis-cache.json');

async function writeMinifiedAtomic(targetPath, data) {
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const text = JSON.stringify(data);
  await fs.writeFile(tmpPath, text, 'utf-8');
  try {
    await fs.rename(tmpPath, targetPath);
  } catch {
    try {
      await fs.unlink(tmpPath);
    } catch (unlinkErr) {
      if (unlinkErr?.code !== 'ENOENT') {
        console.warn(`[build-analysis-cache] 임시 파일 삭제 실패 (${tmpPath}):`, unlinkErr.message);
      }
    }
    await fs.writeFile(targetPath, text, 'utf-8');
  }
  return Buffer.byteLength(text, 'utf-8');
}

async function main() {
  const started = Date.now();
  const indexRaw = await fs.readFile(INDEX_PATH, 'utf-8');
  const index = JSON.parse(indexRaw);

  const channels = ADAPTERS.map((a) => ({ code: a.code, name: a.name }));
  const chIndexMap = new Map(channels.map((c, i) => [c.code, i]));

  const dateSet = new Set();
  for (const ch of channels) {
    for (const d of index.channels?.[ch.code] || []) {
      dateSet.add(d);
    }
  }
  const dates = [...dateSet].sort((a, b) => a.localeCompare(b));
  const dateIndexMap = new Map(dates.map((d, i) => [d, i]));

  const includedKeys = [];
  const rows = [];

  for (const ch of channels) {
    const chIdx = chIndexMap.get(ch.code);
    const chDates = index.channels?.[ch.code] || [];
    for (const dateStr of chDates) {
      const filePath = path.join(DATA_DIR, ch.code, `${dateStr}.json`);
      try {
        const raw = JSON.parse(await fs.readFile(filePath, 'utf-8'));
        const items = Array.isArray(raw.items) ? raw.items : [];
        const dIdx = dateIndexMap.get(dateStr);
        includedKeys.push(`${ch.code}:${dateStr}:${items.length}`);

        for (const it of items) {
          const price = it.benefit_price ?? it.sale_price ?? it.normal_price ?? null;
          rows.push([
            dIdx,
            chIdx,
            it.start_time || '',
            it.broadcast_id || '',
            it.product_name || '',
            it.brand_name || null,
            it.category || null,
            typeof price === 'number' && price > 0 ? price : null,
            it.product_url || '',
          ]);
        }
      } catch (err) {
        console.warn(`  ⚠ 건너뜀 (${ch.code}/${dateStr}.json): ${err.message}`);
      }
    }
  }

  const payload = {
    version: 1,
    generated_at: getKstIsoNow(),
    source_index_updated_at: index.updated_at || null,
    included_keys: includedKeys,
    channels,
    dates,
    rows,
  };

  const bytes = await writeMinifiedAtomic(CACHE_PATH, payload);
  const elapsedMs = Date.now() - started;
  console.log(
    `[Analysis Cache] 생성 완료: ${includedKeys.length}개 파일 · ${rows.length.toLocaleString()}건 · ${(bytes / 1048576).toFixed(2)} MB (${elapsedMs}ms)`
  );
  console.log(`  → ${CACHE_PATH}`);
}

main().catch((err) => {
  console.error('[Analysis Cache] 실패:', err);
  process.exit(1);
});

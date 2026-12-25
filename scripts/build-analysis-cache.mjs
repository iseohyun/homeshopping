/**
 * @file build-analysis-cache.mjs
 * @description 잔디 그래프·키워드 분석용 사전 빌드 캐시 생성기.
 *              1) public/data/analysis-cache.json: 전체 상세 튜플 배열 (상세 일자 조회 · 커스텀 검색용)
 *              2) public/data/analysis-summary.json: 사전 토큰화·AI 분류·정렬·상위 키워드 일별 집계 경량 요약 캐시 (~200KB, 즉시 초기 렌더링용)
 *
 * 사용법:
 *   node scripts/build-analysis-cache.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ADAPTERS } from './adapters/index.mjs';
import { DATA_DIR, INDEX_PATH, getKstIsoNow } from './lib/data-store.mjs';
import {
  buildDetectedBrandSetFromRows,
  classifyKeywordByAI,
  extractCandidateTokensFromRow,
} from './lib/keyword-classifier.mjs';

const CACHE_PATH = path.join(DATA_DIR, 'analysis-cache.json');
const SUMMARY_PATH = path.join(DATA_DIR, 'analysis-summary.json');

const MAX_SUMMARY_KEYWORDS = 1200;
const MAX_DAILY_MATRIX_KEYWORDS = 180;
const AI_CAT_CODE = { product: 0, brand: 1, general: 2, excluded: 3 };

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

function buildAnalysisSummary({ channels, dates, rows, sourceIndexUpdatedAt }) {
  const chCount = channels.length;
  const dateCount = dates.length;
  const detectedBrands = buildDetectedBrandSetFromRows(rows);

  // 채널별 일자별 전체 건수 (ALL + 각 채널)
  const dailyTotalsAll = new Array(dateCount).fill(0);
  const dailyTotalsByCh = Array.from({ length: chCount }, () => new Array(dateCount).fill(0));

  // 키워드별 총 빈도 & 채널별 빈도
  const kwTotalMap = new Map();
  const kwByChMap = new Map();
  const rowTokensList = new Array(rows.length);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const dIdx = row[0];
    const chIdx = row[1];
    dailyTotalsAll[dIdx]++;
    dailyTotalsByCh[chIdx][dIdx]++;

    const tokens = extractCandidateTokensFromRow(row);
    rowTokensList[i] = tokens;
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      kwTotalMap.set(tok, (kwTotalMap.get(tok) || 0) + 1);
      let chArr = kwByChMap.get(tok);
      if (!chArr) {
        chArr = new Array(chCount).fill(0);
        kwByChMap.set(tok, chArr);
      }
      chArr[chIdx]++;
    }
  }

  // 정렬 후 상위 MAX_SUMMARY_KEYWORDS 추출 (각 카테고리 균형 보장을 위해 전체 빈도순 정렬)
  const sortedWords = [...kwTotalMap.entries()]
    .map(([word, total]) => ({
      word,
      total,
      aiCat: classifyKeywordByAI(word, detectedBrands),
      byCh: kwByChMap.get(word),
    }))
    .filter((entry) => entry.aiCat !== 'excluded')
    .sort((a, b) => b.total - a.total || a.word.localeCompare(b.word, 'ko'));

  const topKeywords = sortedWords.slice(0, MAX_SUMMARY_KEYWORDS);
  const dailyTargetSet = new Set();

  // 카테고리별 상위 키워드가 반드시 일별 잔디 매트릭스에 포함되도록 선별 (각 분류 상위 60개씩)
  for (const cat of ['product', 'brand', 'general']) {
    let picked = 0;
    for (const kw of topKeywords) {
      if (kw.aiCat !== cat) continue;
      dailyTargetSet.add(kw.word);
      picked++;
      if (picked >= 60) break;
    }
  }
  for (const kw of topKeywords) {
    if (dailyTargetSet.size >= MAX_DAILY_MATRIX_KEYWORDS) break;
    dailyTargetSet.add(kw.word);
  }

  // 선별된 상위 키워드의 (dIdx, chIdx)별 일일 등장 건수 집계
  const kwDailyMaps = new Map();
  for (const w of dailyTargetSet) kwDailyMaps.set(w, new Map());

  for (let i = 0; i < rows.length; i++) {
    const tokens = rowTokensList[i];
    if (!tokens || tokens.length === 0) continue;
    const dIdx = rows[i][0];
    const chIdx = rows[i][1];
    const pairKey = dIdx * 16 + chIdx;
    for (let t = 0; t < tokens.length; t++) {
      const m = kwDailyMaps.get(tokens[t]);
      if (m) m.set(pairKey, (m.get(pairKey) || 0) + 1);
    }
  }

  const keywordDaily = {};
  for (const [word, m] of kwDailyMaps.entries()) {
    const tuples = [];
    for (const [pairKey, cnt] of m.entries()) {
      const chIdx = pairKey & 15;
      const dIdx = (pairKey - chIdx) / 16;
      tuples.push([dIdx, chIdx, cnt]);
    }
    tuples.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    keywordDaily[word] = tuples;
  }

  const dailyTotals = { ALL: dailyTotalsAll };
  channels.forEach((ch, idx) => {
    dailyTotals[ch.code] = dailyTotalsByCh[idx];
  });

  return {
    version: 1,
    generated_at: getKstIsoNow(),
    source_index_updated_at: sourceIndexUpdatedAt,
    total_records: rows.length,
    channels,
    dates,
    daily_totals: dailyTotals,
    keywords: topKeywords.map((kw) => [kw.word, AI_CAT_CODE[kw.aiCat] ?? 2, kw.total, kw.byCh]),
    keyword_daily: keywordDaily,
  };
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

  const cacheBytes = await writeMinifiedAtomic(CACHE_PATH, payload);

  const summaryStarted = Date.now();
  const summaryPayload = buildAnalysisSummary({
    channels,
    dates,
    rows,
    sourceIndexUpdatedAt: index.updated_at || null,
  });
  const summaryBytes = await writeMinifiedAtomic(SUMMARY_PATH, summaryPayload);

  const elapsedMs = Date.now() - started;
  console.log(
    `[Analysis Cache] 생성 완료: ${includedKeys.length}개 파일 · ${rows.length.toLocaleString()}건 · ${(cacheBytes / 1048576).toFixed(2)} MB (총 ${elapsedMs}ms)`
  );
  console.log(
    `[Analysis Summary] 사전 집계 완료: 키워드 ${summaryPayload.keywords.length.toLocaleString()}개 · 잔디 매트릭스 ${Object.keys(summaryPayload.keyword_daily).length}개 · ${(summaryBytes / 1024).toFixed(1)} KB (${Date.now() - summaryStarted}ms)`
  );
  console.log(`  → ${CACHE_PATH}`);
  console.log(`  → ${SUMMARY_PATH}`);
}

main().catch((err) => {
  console.error('[Analysis Cache] 실패:', err);
  process.exit(1);
});

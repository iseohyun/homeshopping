/**
 * SPEC 2.5 — 탈부착형 어댑터 기반 홈쇼핑 일일 편성표 크롤러 오케스트레이터
 *
 * 사용법:
 *   node scripts/crawl-schedules.mjs                         # 오늘(KST) 기준 미스캔 채널만 수집
 *   node scripts/crawl-schedules.mjs 2026-12-19              # 지정 일자 미스캔 채널만 수집
 *   node scripts/crawl-schedules.mjs 2026-12-19 --force      # 이미 스캔한 기록이 있어도 강제 재수집
 *   node scripts/crawl-schedules.mjs --only=CJ,GS            # 특정 채널만 선택 수집
 *
 * 저장 위치:
 *   public/data/<CHANNEL_CODE>/<YYYY-MM-DD>.json  (누적 보관, 원본 raw 필드 포함)
 *   public/data/index.json                        (채널별 누적 날짜 역순 인덱스)
 *   public/data/crawl-history.json                (채널×일자별 스캔 시각·건수·어댑터 버전 기록)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ADAPTERS } from './adapters/index.mjs';
import {
  DATA_DIR,
  getKstDateString,
  getKstIsoNow,
  loadHistory,
  rebuildIndex,
  saveHistory,
  writeJsonAtomic,
} from './lib/data-store.mjs';

function parseCliArgs(argv) {
  let dateArg = null;
  let force = false;
  let only = null;

  for (const a of argv) {
    if (a === '--force' || a === '-f') force = true;
    else if (a.startsWith('--only=')) {
      only = new Set(a.slice(7).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(a)) {
      dateArg = a;
    }
  }
  return { dateStr: getKstDateString(dateArg), force, only };
}

function extractKstDate(iso) {
  if (!iso) return null;
  if (iso.endsWith('+09:00') && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    return iso.slice(0, 10);
  }
  const ms = Date.parse(iso);
  if (Number.isFinite(ms)) {
    return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  const m = String(iso).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

async function main() {
  const { dateStr, force, only } = parseCliArgs(process.argv.slice(2));
  const todayKst = getKstDateString();
  const history = await loadHistory();
  const runSummary = {
    run_at: getKstIsoNow(),
    target_date: dateStr,
    force,
    scanned: [],
    skipped: [],
    failed: [],
  };

  console.log(`[HomeShopping Crawler] 기준일: ${dateStr} (KST)${force ? ' [강제 재스캔]' : ''}`);

  for (const adapter of ADAPTERS) {
    if (!adapter.enabled) {
      console.log(`  - ${adapter.code.padEnd(10)} | 비활성화됨 (enabled: false)`);
      continue;
    }
    if (only && !only.has(adapter.code)) continue;

    const recordKey = `${adapter.code}:${dateStr}`;
    const prev = history.records[recordKey];
    const outPath = path.join(DATA_DIR, adapter.code, `${dateStr}.json`);

    if (!force && prev && prev.status === 'ok') {
      let fileExists = false;
      try {
        await fs.access(outPath);
        fileExists = true;
      } catch {}
      if (fileExists) {
        const scannedDate = extractKstDate(prev.scanned_at);
        const isStalePreCollection = Boolean(scannedDate && scannedDate < dateStr && todayKst >= dateStr);
        if (isStalePreCollection) {
          console.log(
            `  ↻ ${adapter.code.padEnd(10)} | 사전 수집본(${scannedDate}) → 확정 편성표 자동 갱신`
          );
        } else {
          console.log(
            `  ↷ ${adapter.code.padEnd(10)} | 이미 스캔 완료 (${prev.scanned_at}, 방송 ${prev.total_broadcasts}건 / 상품 ${prev.total_items}건) — 건너뜀`
          );
          runSummary.skipped.push(adapter.code);
          continue;
        }
      }
    }

    const started = Date.now();
    try {
      const result = await adapter.crawl(dateStr);
      const durationMs = Date.now() - started;
      const crawledAt = getKstIsoNow();
      const payload = {
        ...result,
        adapter_version: adapter.version,
        crawled_at: crawledAt,
        total_items: result.items.length,
      };

      await writeJsonAtomic(outPath, payload);

      history.records[recordKey] = {
        channel_code: adapter.code,
        channel_name: adapter.name,
        broadcast_date: dateStr,
        status: 'ok',
        scanned_at: crawledAt,
        adapter_version: adapter.version,
        total_broadcasts: payload.total_broadcasts,
        total_items: payload.total_items,
        duration_ms: durationMs,
      };
      runSummary.scanned.push({ code: adapter.code, items: payload.total_items, duration_ms: durationMs });

      // 채널 1건 완료 즉시 인덱스·이력 원자적 갱신 (프론트엔드 실시간 반영)
      await saveHistory(history);
      await rebuildIndex(ADAPTERS);

      console.log(
        `  ✓ ${adapter.code.padEnd(10)} | v${adapter.version} | 방송 ${String(payload.total_broadcasts).padStart(2)}건 | 상품 ${String(payload.total_items).padStart(3)}건 (${durationMs}ms)`
      );
    } catch (err) {
      const durationMs = Date.now() - started;
      history.records[recordKey] = {
        channel_code: adapter.code,
        channel_name: adapter.name,
        broadcast_date: dateStr,
        status: 'error',
        scanned_at: getKstIsoNow(),
        adapter_version: adapter.version,
        error: err.message,
        duration_ms: durationMs,
      };
      runSummary.failed.push({ code: adapter.code, error: err.message });
      console.error(`  ✗ ${adapter.code.padEnd(10)} | 실패: ${err.message}`);
    }
  }

  if (runSummary.scanned.length > 0 || runSummary.failed.length > 0) {
    history.runs.unshift(runSummary);
    await saveHistory(history);
    await rebuildIndex(ADAPTERS);
  }
  console.log(
    `[Done] 스캔 ${runSummary.scanned.length}건 · 스킵 ${runSummary.skipped.length}건 · 실패 ${runSummary.failed.length}건 (기록: public/data/crawl-history.json)`
  );
}

main();

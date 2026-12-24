/**
 * SPEC 2.5 — 탈부착형 어댑터 기반 홈쇼핑 일일 편성표 크롤러 오케스트레이터
 *
 * 특징:
 * - 수집 완성도 3단계(preview / partial / final) 자동 판정 및 기록
 * - 미확정(preview / partial) 날짜는 방송일 당일·익일 실행 시 자동 재수집
 * - 기존 파일이 있을 때 (start_time + product_id/product_name) 키 기반 Upsert 병합으로
 *   중복은 제거하고 사라진 이전 시간대 방송은 보존
 *
 * 사용법:
 *   node scripts/crawl-schedules.mjs                         # 오늘(KST) 기준 미확정 채널 수집
 *   node scripts/crawl-schedules.mjs 2026-12-24              # 지정 일자 미확정 채널 수집
 *   node scripts/crawl-schedules.mjs 2026-12-24 --force      # final이어도 강제 재수집·병합
 *   node scripts/crawl-schedules.mjs --only=CJ,GS            # 특정 채널만 선택 수집
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ADAPTERS } from './adapters/index.mjs';
import {
  DATA_DIR,
  computeCompleteness,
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

function itemMergeKey(item) {
  const time = String(item.start_time || '').trim();
  const pid = String(item.product_id || '').trim();
  if (pid) return `${time}|id:${pid}`;
  const pname = String(item.product_name || '').trim().toLowerCase();
  return `${time}|nm:${pname}`;
}

/**
 * 기존 수집 항목과 새로 수집한 항목을 키 기준으로 Upsert 병합(중복 제거 + 이전 시간대 보존)한다.
 */
function mergeScheduleItems(existingItems, incomingItems) {
  if (!Array.isArray(existingItems) || existingItems.length === 0) {
    return incomingItems;
  }
  const merged = new Map();
  for (const it of existingItems) {
    merged.set(itemMergeKey(it), it);
  }
  let added = 0;
  let updated = 0;
  for (const it of incomingItems) {
    const k = itemMergeKey(it);
    if (merged.has(k)) updated++;
    else added++;
    merged.set(k, it);
  }
  const list = [...merged.values()];
  list.sort((a, b) => {
    const t = String(a.start_time || '').localeCompare(String(b.start_time || ''));
    if (t !== 0) return t;
    const rep = Number(Boolean(b.is_representative)) - Number(Boolean(a.is_representative));
    if (rep !== 0) return rep;
    return String(a.broadcast_id || '').localeCompare(String(b.broadcast_id || ''));
  });
  return { items: list, added, updated, preserved: existingItems.length - updated };
}

async function readExistingItems(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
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
      } catch (err) {
        if (err?.code !== 'ENOENT') {
          console.warn(`[Crawler] 출력 파일 접근 확인 실패 (${outPath}):`, err.message);
        }
      }
      if (fileExists) {
        const prevComp = prev.completeness || computeCompleteness(dateStr, prev.scanned_at);
        const shouldRefresh =
          prevComp !== 'final' &&
          (todayKst > dateStr || (todayKst === dateStr && prevComp === 'preview'));
        if (shouldRefresh) {
          console.log(
            `  ↻ ${adapter.code.padEnd(10)} | 미확정(${prevComp}) → 재수집 및 중복 제거 병합`
          );
        } else {
          console.log(
            `  ↷ ${adapter.code.padEnd(10)} | 이미 스캔 완료 [${prevComp}] (${prev.scanned_at}, 방송 ${prev.total_broadcasts}건 / 상품 ${prev.total_items}건) — 건너뜀`
          );
          runSummary.skipped.push(adapter.code);
          continue;
        }
      }
    }

    const started = Date.now();
    try {
      const existingItems = await readExistingItems(outPath);
      const result = await adapter.crawl(dateStr);
      const durationMs = Date.now() - started;
      const crawledAt = getKstIsoNow();
      const completeness = computeCompleteness(dateStr, crawledAt);

      let finalItems = result.items;
      let mergeNote = '';
      if (existingItems.length > 0) {
        const merged = mergeScheduleItems(existingItems, result.items);
        finalItems = merged.items;
        mergeNote = ` [병합: +${merged.added} / 갱신 ${merged.updated} / 보존 ${merged.preserved}]`;
      }

      const totalBroadcasts = Math.max(
        result.total_broadcasts || 0,
        new Set(finalItems.filter((i) => i.is_representative).map((i) => i.start_time)).size
      );

      const payload = {
        ...result,
        adapter_version: adapter.version,
        crawled_at: crawledAt,
        completeness,
        total_broadcasts: totalBroadcasts,
        total_items: finalItems.length,
        items: finalItems,
      };

      await writeJsonAtomic(outPath, payload);

      history.records[recordKey] = {
        channel_code: adapter.code,
        channel_name: adapter.name,
        broadcast_date: dateStr,
        status: 'ok',
        completeness,
        scanned_at: crawledAt,
        adapter_version: adapter.version,
        total_broadcasts: payload.total_broadcasts,
        total_items: payload.total_items,
        duration_ms: durationMs,
      };
      runSummary.scanned.push({
        code: adapter.code,
        items: payload.total_items,
        completeness,
        duration_ms: durationMs,
      });

      // 채널 1건 완료 즉시 인덱스·이력 원자적 갱신 (프론트엔드 실시간 반영)
      await saveHistory(history);
      await rebuildIndex(ADAPTERS);

      console.log(
        `  ✓ ${adapter.code.padEnd(10)} | v${adapter.version} | [${completeness}] 방송 ${String(payload.total_broadcasts).padStart(2)}건 | 상품 ${String(payload.total_items).padStart(3)}건 (${durationMs}ms)${mergeNote}`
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

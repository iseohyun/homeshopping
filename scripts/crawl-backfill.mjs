/**
 * 홈쇼핑 편성표 전수 날짜 탐색(백필) 크롤러
 *
 * 기준일(기본: 오늘 KST 또는 지정일)로부터
 *   1일전: CJ -> HMALL -> GS -> LOTTE -> NS -> HNS -> GONGYOUNG
 *   2일전: CJ -> HMALL -> GS -> LOTTE -> NS -> HNS -> GONGYOUNG
 *   ...
 * 순서로 각 채널이 더 이상 유효한 데이터를 반환하지 않을 때까지(연속 3일 미수신/중복폴백/날짜불일치) 탐색한다.
 *
 * 사용법:
 *   node scripts/crawl-backfill.mjs                         # 과거(past) 방향 탐색 (최대 120일)
 *   node scripts/crawl-backfill.mjs --direction=future      # 미래(future) 방향 탐색 (최대 60일)
 *   node scripts/crawl-backfill.mjs --direction=both        # 과거 후 미래 탐색
 *   node scripts/crawl-backfill.mjs --base=2026-12-19       # 기준일 지정
 *   node scripts/crawl-backfill.mjs --max-days=180          # 최대 탐색 일수 지정
 *   node scripts/crawl-backfill.mjs --only=CJ,GS            # 특정 채널만 탐색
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

const DELAY_MS = 250;
const MAX_CONSECUTIVE_MISSES = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shiftDate(baseDateStr, offsetDays) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return utc.toISOString().slice(0, 10);
}

function parseCliArgs(argv) {
  let baseDate = null;
  let direction = 'past';
  let maxDays = null;
  let only = null;
  let force = false;

  for (const a of argv) {
    if (a.startsWith('--base=')) baseDate = a.slice(7);
    else if (a.startsWith('--direction=')) direction = a.slice(12).toLowerCase();
    else if (a.startsWith('--max-days=')) maxDays = Number(a.slice(11)) || null;
    else if (a.startsWith('--only=')) {
      only = new Set(a.slice(7).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    } else if (a === '--force' || a === '-f') force = true;
  }
  return {
    baseDate: getKstDateString(baseDate),
    direction,
    maxDays,
    only,
    force,
  };
}

function computeFingerprint(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .map((it) => `${it.start_time || ''}|${it.product_id || ''}|${it.product_name || ''}`)
    .join('\n');
}

function formatEpochToKstYmd(epoch) {
  const num = Number(epoch);
  if (!Number.isFinite(num) || num <= 0) return '';
  const kst = new Date(num + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10).replace(/-/g, '');
}

/**
 * 어댑터가 요청한 날짜가 아닌 다른 날짜(예: 오늘 폴백) 데이터를 돌려주었는지 raw 필드 기준으로 검증
 */
function verifyRawDateMatch(channelCode, dateStr, items) {
  if (!Array.isArray(items) || items.length === 0) return false;
  const ymd = dateStr.replace(/-/g, '');

  let checked = 0;
  let matched = 0;

  for (const it of items) {
    const raw = it.raw;
    if (!raw) continue;
    let rawYmd = '';

    if (channelCode === 'CJ') {
      rawYmd = formatEpochToKstYmd(raw.program?.bdStrDtm);
    } else if (channelCode === 'HMALL') {
      const s = String(raw.brodStrtDtmParam || '');
      if (/^\d{8}/.test(s)) rawYmd = s.slice(0, 8);
    } else if (channelCode === 'NS') {
      const s = String(raw.startDtm || '');
      if (/^\d{8}/.test(s)) rawYmd = s.slice(0, 8);
    } else if (channelCode === 'GONGYOUNG') {
      const s = String(raw.brcBgnDtm || '');
      if (/^\d{8}/.test(s)) rawYmd = s.slice(0, 8);
    } else if (channelCode === 'GS') {
      const s = String(raw.startAttr || '');
      if (/^\d{8}/.test(s)) rawYmd = s.slice(0, 8);
    } else if (channelCode === 'LOTTE') {
      const s = String(raw.sdate || '').replace(/-/g, '');
      if (/^\d{8}/.test(s)) rawYmd = s.slice(0, 8);
    }

    if (rawYmd) {
      checked++;
      if (rawYmd === ymd) matched++;
    }
  }

  // raw 날짜 필드가 있는 채널인데 단 1건도 요청 날짜와 일치하지 않으면 날짜 불일치(폴백)로 판정
  if (checked > 0 && matched === 0) {
    return false;
  }
  return true;
}

async function loadFingerprintIfExists(channelCode, dateStr) {
  const filePath = path.join(DATA_DIR, channelCode, `${dateStr}.json`);
  try {
    const raw = JSON.parse(await fs.readFile(filePath, 'utf-8'));
    if (Array.isArray(raw.items) && raw.items.length > 0) {
      return computeFingerprint(raw.items);
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.warn(`[Backfill] 기존 파일 fingerprint 읽기 실패 (${filePath}):`, err.message);
    }
  }
  return '';
}

async function exploreDirection({ baseDate, sign, maxDays, adapters, history, force }) {
  const dirLabel = sign < 0 ? '과거' : '미래';
  console.log(`\n============================================================`);
  console.log(`[Backfill] ${dirLabel} 방향 탐색 시작 | 기준일: ${baseDate} | 최대 ${maxDays}일`);
  console.log(`============================================================`);

  // 채널별 상태 초기화
  const state = new Map();
  for (const adapter of adapters) {
    const baseFp = await loadFingerprintIfExists(adapter.code, baseDate);
    const knownFps = new Set();
    if (baseFp) knownFps.add(baseFp);
    state.set(adapter.code, {
      active: true,
      consecutiveMisses: 0,
      collectedDates: [],
      skippedDates: [],
      knownFps,
      stopReason: null,
      furthestDate: null,
    });
  }

  for (let dayOffset = 1; dayOffset <= maxDays; dayOffset++) {
    const activeAdapters = adapters.filter((a) => state.get(a.code).active);
    if (activeAdapters.length === 0) {
      console.log(`\n[Backfill] 모든 채널이 ${dirLabel} 탐색 한계에 도달하여 종료합니다.`);
      break;
    }

    const targetDate = shiftDate(baseDate, sign * dayOffset);
    const offsetText = sign < 0 ? `${dayOffset}일전` : `${dayOffset}일후`;
    console.log(`\n--- [${offsetText}] ${targetDate} (활성 채널: ${activeAdapters.map((a) => a.code).join(', ')}) ---`);

    let daySavedCount = 0;

    for (const adapter of activeAdapters) {
      const st = state.get(adapter.code);
      const recordKey = `${adapter.code}:${targetDate}`;
      const outPath = path.join(DATA_DIR, adapter.code, `${targetDate}.json`);

      // 이미 수집된 유효 파일이 있으면 스킵 (force 아닐 때)
      if (!force) {
        const existingFp = await loadFingerprintIfExists(adapter.code, targetDate);
        if (existingFp) {
          st.consecutiveMisses = 0;
          st.skippedDates.push(targetDate);
          st.furthestDate = targetDate;
          st.knownFps.add(existingFp);
          console.log(`  ↷ ${adapter.code.padEnd(10)} | 기존 파일 존재 — 건너뜀`);
          continue;
        }
      }

      const started = Date.now();
      try {
        const result = await adapter.crawl(targetDate);
        const durationMs = Date.now() - started;
        const items = Array.isArray(result.items) ? result.items : [];

        if (items.length === 0) {
          st.consecutiveMisses++;
          console.log(`  ○ ${adapter.code.padEnd(10)} | 데이터 0건 (${durationMs}ms) [연속 ${st.consecutiveMisses}/${MAX_CONSECUTIVE_MISSES}]`);
          if (st.consecutiveMisses >= MAX_CONSECUTIVE_MISSES) {
            st.active = false;
            st.stopReason = `연속 ${MAX_CONSECUTIVE_MISSES}일 데이터 없음 (${targetDate}까지 확인)`;
            console.log(`    ↳ ${adapter.code} ${dirLabel} 탐색 중단: ${st.stopReason}`);
          }
          await sleep(DELAY_MS);
          continue;
        }

        if (!verifyRawDateMatch(adapter.code, targetDate, items)) {
          st.consecutiveMisses++;
          console.log(`  ⊘ ${adapter.code.padEnd(10)} | 날짜 불일치(폴백 응답) 차단 (${items.length}건, ${durationMs}ms) [연속 ${st.consecutiveMisses}/${MAX_CONSECUTIVE_MISSES}]`);
          if (st.consecutiveMisses >= MAX_CONSECUTIVE_MISSES) {
            st.active = false;
            st.stopReason = `연속 ${MAX_CONSECUTIVE_MISSES}일 날짜 불일치 폴백`;
            console.log(`    ↳ ${adapter.code} ${dirLabel} 탐색 중단: ${st.stopReason}`);
          }
          await sleep(DELAY_MS);
          continue;
        }

        const fp = computeFingerprint(items);
        if (fp && st.knownFps.has(fp)) {
          st.consecutiveMisses++;
          console.log(`  ⊘ ${adapter.code.padEnd(10)} | 기존 날짜와 100% 동일 데이터(폴백) 차단 (${items.length}건, ${durationMs}ms) [연속 ${st.consecutiveMisses}/${MAX_CONSECUTIVE_MISSES}]`);
          if (st.consecutiveMisses >= MAX_CONSECUTIVE_MISSES) {
            st.active = false;
            st.stopReason = `연속 ${MAX_CONSECUTIVE_MISSES}일 중복 폴백 응답`;
            console.log(`    ↳ ${adapter.code} ${dirLabel} 탐색 중단: ${st.stopReason}`);
          }
          await sleep(DELAY_MS);
          continue;
        }

        // 유효 데이터 저장
        const crawledAt = getKstIsoNow();
        const payload = {
          ...result,
          adapter_version: adapter.version,
          crawled_at: crawledAt,
          total_items: items.length,
        };

        await writeJsonAtomic(outPath, payload);

        history.records[recordKey] = {
          channel_code: adapter.code,
          channel_name: adapter.name,
          broadcast_date: targetDate,
          status: 'ok',
          scanned_at: crawledAt,
          adapter_version: adapter.version,
          total_broadcasts: payload.total_broadcasts,
          total_items: payload.total_items,
          duration_ms: durationMs,
        };

        st.consecutiveMisses = 0;
        st.collectedDates.push(targetDate);
        st.furthestDate = targetDate;
        if (fp) st.knownFps.add(fp);
        daySavedCount++;

        // 채널 1건 완료 즉시 인덱스·이력 원자적 갱신 (프론트엔드 실시간 반영)
        await saveHistory(history);
        await rebuildIndex(ADAPTERS);

        console.log(
          `  ✓ ${adapter.code.padEnd(10)} | 방송 ${String(payload.total_broadcasts).padStart(2)}건 | 상품 ${String(payload.total_items).padStart(3)}건 (${durationMs}ms)`
        );
      } catch (err) {
        const durationMs = Date.now() - started;
        st.consecutiveMisses++;
        console.log(`  ✗ ${adapter.code.padEnd(10)} | 오류: ${err.message} (${durationMs}ms) [연속 ${st.consecutiveMisses}/${MAX_CONSECUTIVE_MISSES}]`);
        if (st.consecutiveMisses >= MAX_CONSECUTIVE_MISSES) {
          st.active = false;
          st.stopReason = `연속 ${MAX_CONSECUTIVE_MISSES}일 오류 (${err.message})`;
          console.log(`    ↳ ${adapter.code} ${dirLabel} 탐색 중단: ${st.stopReason}`);
        }
      }

      await sleep(DELAY_MS);
    }

    // 하루 단위 체크포인트(신규 저장이 있었던 경우 인덱스 정합성 재보장)
    if (daySavedCount > 0) {
      await saveHistory(history);
      await rebuildIndex(ADAPTERS);
    }
  }

  // 방향별 요약 출력
  console.log(`\n[Backfill ${dirLabel} 요약]`);
  for (const adapter of adapters) {
    const st = state.get(adapter.code);
    const statusText = st.active ? `최대 ${maxDays}일 상한 도달 (추가 탐색 가능)` : st.stopReason;
    console.log(
      `  - ${adapter.code.padEnd(10)} | 신규 ${String(st.collectedDates.length).padStart(3)}일 · 기존 ${String(st.skippedDates.length).padStart(2)}일 | 최외곽: ${st.furthestDate || '-'} | 상태: ${statusText}`
    );
  }

  return state;
}

async function main() {
  const { baseDate, direction, maxDays, only, force } = parseCliArgs(process.argv.slice(2));
  const adapters = ADAPTERS.filter((a) => a.enabled && (!only || only.has(a.code)));
  const history = await loadHistory();

  if (direction === 'past' || direction === 'both') {
    await exploreDirection({
      baseDate,
      sign: -1,
      maxDays: maxDays ?? 120,
      adapters,
      history,
      force,
    });
  }

  if (direction === 'future' || direction === 'both') {
    await exploreDirection({
      baseDate,
      sign: 1,
      maxDays: maxDays ?? 60,
      adapters,
      history,
      force,
    });
  }

  await saveHistory(history);
  const finalIndex = await rebuildIndex(ADAPTERS);

  console.log(`\n==================== 최종 누적 현황 ====================`);
  for (const adapter of ADAPTERS) {
    const dates = finalIndex.channels[adapter.code] || [];
    const newest = dates[0] || '-';
    const oldest = dates[dates.length - 1] || '-';
    const totalItems = Object.values(finalIndex.counts[adapter.code] || {}).reduce((s, n) => s + n, 0);
    console.log(
      `  ${adapter.code.padEnd(10)} | 총 ${String(dates.length).padStart(3)}일 (${oldest} ~ ${newest}) | 누적 상품 ${totalItems.toLocaleString()}건`
    );
  }
}

main();

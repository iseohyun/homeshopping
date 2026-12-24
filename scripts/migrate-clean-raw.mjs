/**
 * 기존 수집 JSON 오프라인 마이그레이션 스크립트
 * - HMALL: raw.withItemList 연관 상품을 items(is_representative: false)로 정식 추출 + withItemList 제거 + null/"" 키 정리
 * - NS: raw.relTotalOrgan 연관 상품을 items(is_representative: false)로 정식 추출 + relTotalOrgan 제거 + null/"" 키 정리
 * - LOTTE: 이미 items로 풀려 있는 raw.related / raw.relatedAdd 이중 중복 제거 + null/"" 키 정리
 * - GONGYOUNG: 빈 product_name 폴백(brcPgmNm/goodsNm) 보완 + null/"" 검색 VO 키 정리
 * - 원본 crawled_at 타임스탬프를 그대로 보존해 수집일(scanned_at) 통계를 유지한다.
 *
 * 사용법:
 *   node scripts/migrate-clean-raw.mjs --dry-run   # 전/후 비교만 확인 (파일 수정 없음)
 *   node scripts/migrate-clean-raw.mjs             # 실제 적용 + index.json 재빌드
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanRawObject, decodeHtml } from './adapters/base.mjs';
import { extractHmallItemsFromRow } from './adapters/hmall.mjs';
import { ADAPTERS } from './adapters/index.mjs';
import { extractNsItemsFromRow } from './adapters/ns.mjs';
import { DATA_DIR, rebuildIndex, writeJsonAtomic } from './lib/data-store.mjs';

const TARGET_CHANNELS = ['HMALL', 'NS', 'LOTTE', 'GONGYOUNG'];
const DRY_RUN = process.argv.includes('--dry-run');

function migrateChannelPayload(ch, payload) {
  const ymd = String(payload.broadcast_date || '').replace(/-/g, '');
  const oldItems = Array.isArray(payload.items) ? payload.items : [];
  let newItems;

  if (ch === 'HMALL') {
    const expanded = [];
    oldItems.forEach((it, idx) => {
      if (it.is_representative && it.raw && Array.isArray(it.raw.withItemList)) {
        expanded.push(...extractHmallItemsFromRow(it.raw, ymd, idx));
      } else {
        expanded.push({
          ...it,
          raw: cleanRawObject(it.raw, ['withItemList']),
        });
      }
    });
    expanded.sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
    newItems = expanded;
  } else if (ch === 'NS') {
    const expanded = [];
    oldItems.forEach((it, idx) => {
      if (it.is_representative && it.raw && Array.isArray(it.raw.relTotalOrgan)) {
        expanded.push(...extractNsItemsFromRow(it.raw, ymd, idx));
      } else {
        expanded.push({
          ...it,
          raw: cleanRawObject(it.raw, ['relTotalOrgan']),
        });
      }
    });
    newItems = expanded;
  } else if (ch === 'LOTTE') {
    newItems = oldItems.map((it) => ({
      ...it,
      raw: cleanRawObject(it.raw, ['related', 'relatedAdd']),
    }));
  } else {
    // GONGYOUNG
    newItems = oldItems.map((it) => {
      const r = it.raw || {};
      const fallbackProgram = decodeHtml(it.program_name || r.brcPgmNm || r.brcTit || '');
      const fixedName = it.product_name || decodeHtml(r.prdNm || r.goodsNm || fallbackProgram);
      return {
        ...it,
        program_name: fallbackProgram,
        product_name: fixedName,
        raw: cleanRawObject(r),
      };
    });
  }

  return {
    ...payload,
    total_items: newItems.length,
    items: newItems,
  };
}

async function main() {
  console.log(
    `[Migrate Clean Raw] 모드: ${DRY_RUN ? 'DRY-RUN (미리보기)' : 'APPLY (실제 파일 갱신)'}`
  );

  let grandBeforeBytes = 0;
  let grandAfterBytes = 0;
  let grandBeforeItems = 0;
  let grandAfterItems = 0;
  let grandOver32kAfter = 0;
  let grandEmptyNameAfter = 0;

  for (const ch of TARGET_CHANNELS) {
    const chDir = path.join(DATA_DIR, ch);
    let files = [];
    try {
      files = (await fs.readdir(chDir)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    } catch {
      continue;
    }

    let beforeBytes = 0;
    let afterBytes = 0;
    let beforeItems = 0;
    let afterItems = 0;
    let over32kAfter = 0;
    let emptyNameAfter = 0;

    for (const file of files) {
      const fp = path.join(chDir, file);
      const rawText = await fs.readFile(fp, 'utf-8');
      beforeBytes += Buffer.byteLength(rawText, 'utf-8');
      const payload = JSON.parse(rawText);
      beforeItems += Array.isArray(payload.items) ? payload.items.length : 0;

      const nextPayload = migrateChannelPayload(ch, payload);
      afterItems += nextPayload.items.length;

      for (const it of nextPayload.items) {
        if (!it.product_name) emptyNameAfter++;
        const rLen = it.raw ? JSON.stringify(it.raw).length : 0;
        if (rLen > 32767) over32kAfter++;
      }

      const nextText = JSON.stringify(nextPayload, null, 2);
      afterBytes += Buffer.byteLength(nextText, 'utf-8');

      if (!DRY_RUN) {
        await writeJsonAtomic(fp, nextPayload);
      }
    }

    grandBeforeBytes += beforeBytes;
    grandAfterBytes += afterBytes;
    grandBeforeItems += beforeItems;
    grandAfterItems += afterItems;
    grandOver32kAfter += over32kAfter;
    grandEmptyNameAfter += emptyNameAfter;

    console.log(
      `  ${ch.padEnd(10)} | ${String(files.length).padStart(3)}일 | 상품 ${beforeItems.toLocaleString()} -> ${afterItems.toLocaleString()}건 | 용량 ${(beforeBytes / 1048576).toFixed(1)} MB -> ${(afterBytes / 1048576).toFixed(1)} MB | >32k:${over32kAfter} | emptyName:${emptyNameAfter}`
    );
  }

  console.log('---');
  console.log(
    `  4개사 합계 | 상품 ${grandBeforeItems.toLocaleString()} -> ${grandAfterItems.toLocaleString()}건 (+${(grandAfterItems - grandBeforeItems).toLocaleString()}건 연관상품 추출)`
  );
  console.log(
    `  용량 변화  | ${(grandBeforeBytes / 1048576).toFixed(1)} MB -> ${(grandAfterBytes / 1048576).toFixed(1)} MB (-${((1 - grandAfterBytes / grandBeforeBytes) * 100).toFixed(1)}%)`
  );
  console.log(
    `  품질 확인  | 엑셀 32,767자 초과 셀: ${grandOver32kAfter}건 · 빈 상품명: ${grandEmptyNameAfter}건`
  );

  if (!DRY_RUN) {
    console.log('[Migrate Clean Raw] index.json 재빌드 중…');
    await rebuildIndex(ADAPTERS);
    console.log('[Migrate Clean Raw] 완료!');
  }
}

main().catch((err) => {
  console.error('[Migrate Clean Raw] 실패:', err);
  process.exit(1);
});

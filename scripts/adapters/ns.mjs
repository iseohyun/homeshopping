/**
 * @file ns.mjs
 * @description NS홈쇼핑(NS) TV편성표 API 크롤러 어댑터 (연관 상품 정식 추출 + raw 정리 포함).
 */
import {
  JSON_HEADERS,
  cleanRawObject,
  decodeHtml,
  extractBroadcaster,
  formatCompactTime,
  parsePrice,
} from './base.mjs';

function buildNsItem(rawRow, { startTime, endTime, programName, broadcastId, isRepresentative }) {
  const g = rawRow.goods || {};
  const goodsCd = String(rawRow.goodsCd || g.goodsCd || '');
  const itemName = decodeHtml(g.productNm || (isRepresentative ? programName : ''));
  const salePrice = parsePrice(g.salePrice);
  const benefitPrice = parsePrice(g.dcPrice || g.applyPrice) || salePrice;
  const discountRate = Number(g.dcRate) || null;
  const benefits = [];
  if (g.headCopy) benefits.push(decodeHtml(g.headCopy));
  if (Number(g.iefrInstmMnmnt) > 0) benefits.push(`무이자 ${g.iefrInstmMnmnt}개월`);
  if (g.dlvrWayCd1 === '10' || /무료/.test(g.freeDlvrPossAmt || '')) benefits.push('무료배송');

  const fallbackThumb = goodsCd
    ? `https://product-image.prod-nsmall.com/itemimg/${goodsCd.slice(-1)}/${goodsCd.slice(-3)}/${goodsCd}_Q.jpg`
    : '';
  const rawImg = rawRow.imageUrl ? String(rawRow.imageUrl).replace(/^http:\/\//i, 'https://') : '';

  return {
    broadcast_id: broadcastId,
    start_time: startTime,
    end_time: endTime,
    program_name: programName,
    broadcaster: extractBroadcaster(programName) || extractBroadcaster(itemName),
    product_id: goodsCd,
    product_name: itemName,
    brand_name: decodeHtml(g.brandNm || '') || null,
    category: decodeHtml(g.catGb || '') || null,
    is_representative: isRepresentative,
    is_consultation: !salePrice && !benefitPrice,
    normal_price: salePrice,
    sale_price: salePrice,
    benefit_price: benefitPrice,
    discount_rate: discountRate,
    free_shipping: benefits.includes('무료배송'),
    benefit_tags: benefits,
    thumbnail_url: rawImg || fallbackThumb,
    product_url: goodsCd ? `https://m.nsmall.com/product/${goodsCd}` : '',
    raw: cleanRawObject(rawRow, ['relTotalOrgan']),
  };
}

/**
 * NS홈쇼핑 대표 편성 1건 + relTotalOrgan 연관 상품을 표준 items 배열로 전개한다.
 * (크롤러 및 오프라인 마이그레이션 공용)
 */
export function extractNsItemsFromRow(row, ymd, idx) {
  const startTime = formatCompactTime(row.startDtm);
  const endTime = formatCompactTime(row.endDtm);
  const programName = decodeHtml(row.pgmNm || '');
  const baseId = `NS_${ymd}_${row.pgmCd || idx}`;

  const mainItem = buildNsItem(row, {
    startTime,
    endTime,
    programName,
    broadcastId: `${baseId}_0`,
    isRepresentative: true,
  });

  const out = [mainItem];
  const relList = Array.isArray(row.relTotalOrgan) ? row.relTotalOrgan : [];
  const seenSub = new Set([mainItem.product_id]);

  relList.forEach((sub, rIdx) => {
    if (!sub || typeof sub !== 'object') return;
    const subCode = String(sub.goodsCd || sub.goods?.goodsCd || '');
    const subName = decodeHtml(sub.goods?.productNm || '');
    if (!subName) return;
    if (subCode && seenSub.has(subCode)) return;
    if (subCode) seenSub.add(subCode);

    out.push(
      buildNsItem(sub, {
        startTime,
        endTime,
        programName,
        broadcastId: `${baseId}_R${rIdx + 1}`,
        isRepresentative: false,
      })
    );
  });

  return out;
}

export const nsAdapter = {
  code: 'NS',
  name: 'NS홈쇼핑',
  version: '1.1.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = `https://mapi.nsmall.com/md/api/v1/display/media/schedule/tv/${ymd}?formDate=${ymd}&cnnlCd=TV`;
    const res = await fetch(sourceUrl, { headers: JSON_HEADERS });
    if (!res.ok) throw new Error(`NS HTTP ${res.status}`);
    const data = await res.json();
    const list = data?.data?.resultData?.totalOrgan || [];

    const items = [];
    list.forEach((row, idx) => {
      items.push(...extractNsItemsFromRow(row, ymd, idx));
    });

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: sourceUrl,
      total_broadcasts: list.length,
      items,
    };
  },
};

/**
 * @file gongyoung.mjs
 * @description 공영홈쇼핑(GONGYOUNG) TV편성표 API 크롤러 어댑터 (연관 상품 정식 추출 + raw 정리 포함).
 */
import { JSON_HEADERS, cleanRawObject, decodeHtml, extractBroadcaster, formatCompactTime, parsePrice } from './base.mjs';

export const gongyoungAdapter = {
  code: 'GONGYOUNG',
  name: '공영홈쇼핑',
  version: '1.1.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = 'https://www.gongyoungshop.kr/tvshopping/selectScheduleSub.do';
    const res = await fetch(sourceUrl, {
      method: 'POST',
      headers: {
        ...JSON_HEADERS,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://www.gongyoungshop.kr/tvshopping/tvSchedule.do',
      },
      body: `brcStdDate=${ymd}`,
    });
    if (!res.ok) throw new Error(`GONGYOUNG HTTP ${res.status}`);
    const data = await res.json();
    const list = data?.prdList || [];

    const items = list.map((row, idx) => {
      const startTime = formatCompactTime(row.brcBgnDtm);
      const endTime = formatCompactTime(row.brcEndDtm);
      const programName = decodeHtml(row.brcPgmNm || row.brcTit || '');
      const itemName = decodeHtml(row.prdNm || row.goodsNm || programName);
      const normalPrice = parsePrice(row.cnmerUprc || row.prdPrc);
      const salePrice = parsePrice(row.prdPrc);
      const benefitPrice = parsePrice(row.salePrc) || salePrice;
      const discountRate =
        Number(row.discountRate) ||
        (normalPrice && benefitPrice && normalPrice > benefitPrice
          ? Math.round(((normalPrice - benefitPrice) / normalPrice) * 100)
          : null);
      const benefits = [];
      if (row.dlvcdFreeYn === 'Y') benefits.push('무료배송');
      if (Number(row.intfInttMms) > 0) benefits.push(`무이자 ${row.intfInttMms}개월`);
      if (row.dcCardNm) benefits.push(`${row.dcCardNm} ${row.dcCardRt || ''}%`);

      return {
        broadcast_id: `GY_${ymd}_${row.brcPgmSchdgId || idx}_${row.prdBrcSeq || 1}`,
        start_time: startTime,
        end_time: endTime,
        program_name: programName,
        broadcaster: extractBroadcaster(programName) || extractBroadcaster(itemName),
        product_id: String(row.prdId || row.goodsNo || ''),
        product_name: itemName,
        brand_name: decodeHtml(row.brndNm || '') || null,
        category: decodeHtml(row.prdLclsNm || row.tgtPrdInfo?.dispCatNm || '') || null,
        is_representative: Number(row.prdBrcSeq) === 1,
        is_consultation: !salePrice && !benefitPrice,
        normal_price: normalPrice,
        sale_price: salePrice,
        benefit_price: benefitPrice,
        discount_rate: discountRate,
        free_shipping: row.dlvcdFreeYn === 'Y',
        benefit_tags: benefits,
        thumbnail_url: row.imgUrl ? `https://img.publichs.com${row.imgUrl}` : '',
        product_url: row.prdId ? `https://www.gongyoungshop.kr/goods/selectGoodsDetail.do?prdId=${row.prdId}` : '',
        raw: cleanRawObject(row),
      };
    });

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: `${sourceUrl}?brcStdDate=${ymd}`,
      total_broadcasts: new Set(items.map((i) => i.start_time)).size,
      items,
    };
  },
};

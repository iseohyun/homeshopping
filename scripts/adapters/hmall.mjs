import { JSON_HEADERS, decodeHtml, extractBroadcaster, formatCompactTime, parsePrice } from './base.mjs';

export const hmallAdapter = {
  code: 'HMALL',
  name: '현대홈쇼핑',
  version: '1.1.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const allRaw = [];
    let sourceUrl = '';
    const seen = new Set();

    for (let page = 1; page <= 12; page++) {
      const url = `https://www.hmall.com/md/api/cache?url=/api/hf/dp/v1/main-tv-new/tv-list&brodDt=${ymd}&brodPrrgPage=${page}&deviceInfo=pc`;
      if (page === 1) sourceUrl = url;
      const res = await fetch(url, { headers: JSON_HEADERS });
      if (!res.ok) break;
      const data = await res.json();
      const list = data?.respData?.broadItemList || [];
      if (!Array.isArray(list) || list.length === 0) break;
      let added = 0;
      for (const row of list) {
        const key = `${row.brodStrtDtmParam || row.brodStrtDtm}_${row.slitmCd}`;
        if (!seen.has(key)) {
          seen.add(key);
          allRaw.push(row);
          added++;
        }
      }
      if (added === 0) break;
    }

    const items = allRaw.map((row, idx) => {
      const startTime = row.brodStrtDtm || formatCompactTime(row.brodStrtDtmParam);
      const endTime = row.brodEndDtm || formatCompactTime(row.brodEndDtmParam);
      // 현대홈쇼핑 API는 별도 프로그램명/방송인이 없을 때 상품명을 억지로 넣지 않고 빈칸 유지
      const programName = decodeHtml(row.pgmNm || row.brodPgmNm || '');
      const itemName = decodeHtml(row.slitmNm || row.convertedSlitmNm || '');
      const normalPrice = parsePrice(row.sellPrc);
      const salePrice = parsePrice(row.bbprc || row.hmallBbprc || row.sellPrc);
      const benefitPrice = parsePrice(row.excsBbprc || row.bbprc || row.sellPrc);
      const discountRate =
        Number(row.dcRate) ||
        (normalPrice && benefitPrice && normalPrice > benefitPrice
          ? Math.round(((normalPrice - benefitPrice) / normalPrice) * 100)
          : null);
      const benefits = [];
      if (row.dlvcFreeYn === 'Y' || row.freeDlvYn === 'Y') benefits.push('무료배송');
      if (Number(row.wintInsmMths) > 0) benefits.push(`무이자 ${row.wintInsmMths}개월`);
      if (Number(row.copnDcAmt) > 0) benefits.push(`쿠폰 ${Number(row.copnDcAmt).toLocaleString()}원`);
      if (Number(row.svmt) > 0) benefits.push(`적립금 ${Number(row.svmt).toLocaleString()}원`);

      const img = row.itemBaseImgNm
        ? `https://image.hmall.com/static/${String(row.slitmCd || '').slice(-2)}/${String(row.slitmCd || '').slice(-4, -2)}/${String(row.slitmCd || '').slice(-6, -4)}/${row.itemBaseImgNm}`
        : '';

      return {
        broadcast_id: `HMALL_${ymd}_${startTime.replace(':', '')}_${idx}`,
        start_time: startTime,
        end_time: endTime,
        program_name: programName,
        broadcaster: extractBroadcaster(programName) || extractBroadcaster(itemName),
        product_id: String(row.slitmCd || ''),
        product_name: itemName,
        brand_name: decodeHtml(row.brndNm || row.brandNm || '') || null,
        category: decodeHtml(row.sectNm || row.dispSectNm || '') || null,
        is_representative: true,
        is_consultation: !salePrice && !benefitPrice,
        normal_price: normalPrice,
        sale_price: salePrice,
        benefit_price: benefitPrice,
        discount_rate: discountRate,
        free_shipping: benefits.includes('무료배송'),
        benefit_tags: benefits,
        thumbnail_url: img,
        product_url: row.slitmCd ? `https://www.hmall.com/md/pda/itemPtc?slitmCd=${row.slitmCd}` : '',
        raw: row,
      };
    });

    items.sort((a, b) => a.start_time.localeCompare(b.start_time));

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: sourceUrl,
      total_broadcasts: new Set(items.map((i) => i.start_time)).size,
      items,
    };
  },
};

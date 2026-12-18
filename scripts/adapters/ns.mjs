import { JSON_HEADERS, decodeHtml, extractBroadcaster, formatCompactTime, parsePrice } from './base.mjs';

export const nsAdapter = {
  code: 'NS',
  name: 'NS홈쇼핑',
  version: '1.0.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = `https://mapi.nsmall.com/md/api/v1/display/media/schedule/tv/${ymd}?formDate=${ymd}&cnnlCd=TV`;
    const res = await fetch(sourceUrl, { headers: JSON_HEADERS });
    if (!res.ok) throw new Error(`NS HTTP ${res.status}`);
    const data = await res.json();
    const list = data?.data?.resultData?.totalOrgan || [];

    const items = list.map((row, idx) => {
      const startTime = formatCompactTime(row.startDtm);
      const endTime = formatCompactTime(row.endDtm);
      const programName = decodeHtml(row.pgmNm || '');
      const g = row.goods || {};
      const itemName = decodeHtml(g.productNm || programName);
      const salePrice = parsePrice(g.salePrice);
      const benefitPrice = parsePrice(g.dcPrice || g.applyPrice) || salePrice;
      const discountRate = Number(g.dcRate) || null;
      const benefits = [];
      if (g.headCopy) benefits.push(decodeHtml(g.headCopy));
      if (Number(g.iefrInstmMnmnt) > 0) benefits.push(`무이자 ${g.iefrInstmMnmnt}개월`);
      if (g.dlvrWayCd1 === '10' || /무료/.test(g.freeDlvrPossAmt || '')) benefits.push('무료배송');

      return {
        broadcast_id: `NS_${ymd}_${row.pgmCd || idx}_0`,
        start_time: startTime,
        end_time: endTime,
        program_name: programName,
        broadcaster: extractBroadcaster(programName) || extractBroadcaster(itemName),
        product_id: String(row.goodsCd || g.goodsCd || ''),
        product_name: itemName,
        brand_name: decodeHtml(g.brandNm || '') || null,
        category: decodeHtml(g.catGb || '') || null,
        is_representative: true,
        is_consultation: !salePrice && !benefitPrice,
        normal_price: salePrice,
        sale_price: salePrice,
        benefit_price: benefitPrice,
        discount_rate: discountRate,
        free_shipping: benefits.includes('무료배송'),
        benefit_tags: benefits,
        thumbnail_url: row.goodsCd
          ? `https://product-image.prod-nsmall.com/itemimg/${String(row.goodsCd).slice(-1)}/${String(row.goodsCd).slice(-3)}/${row.goodsCd}_Q.jpg`
          : '',
        product_url: row.goodsCd ? `https://m.nsmall.com/product/${row.goodsCd}` : '',
        raw: row,
      };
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

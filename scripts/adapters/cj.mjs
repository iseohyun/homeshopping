/**
 * @file cj.mjs
 * @description CJ온스타일(CJ) TV편성표 API 크롤러 어댑터.
 */
import { JSON_HEADERS, absUrl, decodeHtml, extractBroadcaster, formatEpochToKstHHMM, parsePrice } from './base.mjs';

export const cjAdapter = {
  code: 'CJ',
  name: 'CJ온스타일',
  version: '1.0.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = `https://display.cjonstyle.com/c/rest/tv/tvSchedule?bdDt=${ymd}&isMobile=false&broadType=live&isEmployee=false`;
    const res = await fetch(sourceUrl, { headers: JSON_HEADERS });
    if (!res.ok) throw new Error(`CJ HTTP ${res.status}`);
    const data = await res.json();
    const programs = data?.result?.programList || [];

    const items = [];
    for (const pgm of programs) {
      const startTime = formatEpochToKstHHMM(pgm.bdStrDtm);
      const endTime = formatEpochToKstHHMM(pgm.bdEndDtm);
      const programName = decodeHtml(pgm.pgmNm || '');
      const list = Array.isArray(pgm.itemList) ? pgm.itemList : [];

      list.forEach((it, idx) => {
        const normalPrice = parsePrice(it.customerPrice || it.marketPrice);
        const salePrice = parsePrice(it.salePrice);
        const benefitPrice = parsePrice(it.hpSalePrice) || salePrice;
        const discountRate =
          Number(it.discountRate) ||
          (normalPrice && benefitPrice && normalPrice > benefitPrice
            ? Math.round(((normalPrice - benefitPrice) / normalPrice) * 100)
            : null);
        const benefits = Array.isArray(it.benefitList)
          ? it.benefitList.map((b) => decodeHtml(b.benefitNm || b.name || b)).filter(Boolean)
          : [];
        const itemName = decodeHtml(it.itemNm || '');

        items.push({
          broadcast_id: `CJ_${ymd}_${pgm.pgmCd || startTime}_${idx}`,
          start_time: startTime,
          end_time: endTime,
          program_name: programName,
          broadcaster: extractBroadcaster(programName) || extractBroadcaster(itemName),
          product_id: String(it.itemCd || ''),
          product_name: itemName,
          brand_name: decodeHtml(it.brandName || '') || null,
          category: decodeHtml(it.categoryNm || it.largeCategoryNm || '') || null,
          is_representative: idx === 0,
          is_consultation: !salePrice && !benefitPrice,
          normal_price: normalPrice,
          sale_price: salePrice,
          benefit_price: benefitPrice,
          discount_rate: discountRate,
          free_shipping: benefits.some((b) => /무료배송/.test(b)) || it.freeDelivYn === 'Y',
          benefit_tags: benefits,
          thumbnail_url: absUrl(it.itemImgUrl || it.imgUrl || pgm.pcBnrImgUrl || '', 'https://thumb.cjonstyle.net'),
          product_url: it.itemCd ? `https://display.cjonstyle.com/p/item/${it.itemCd}` : '',
          raw: {
            program: { pgmCd: pgm.pgmCd, pgmNm: pgm.pgmNm, bdStrDtm: pgm.bdStrDtm, bdEndDtm: pgm.bdEndDtm, moreYn: pgm.moreYn },
            item: it,
          },
        });
      });
    }

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: sourceUrl,
      total_broadcasts: programs.length,
      items,
    };
  },
};

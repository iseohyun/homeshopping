/**
 * @file gs.mjs
 * @description GS샵(GS) TV편성표 HTML/JSON 파싱 크롤러 어댑터.
 */
import { HTML_HEADERS, absUrl, decodeHtml, extractBroadcaster, formatCompactTime, parsePrice } from './base.mjs';

export const gsAdapter = {
  code: 'GS',
  name: 'GS샵',
  version: '1.1.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = `https://www.gsshop.com/main/broadSchedule?mseq=W00323&mainYn=Y&naviId=323&broadDate=${ymd}`;
    const res = await fetch(sourceUrl, { headers: HTML_HEADERS });
    if (!res.ok) throw new Error(`GS HTTP ${res.status}`);
    const html = await res.text();

    const groupParts = html.split(/<div[^>]*class=['"]prd-group-wrap['"]/i).slice(1);
    const items = [];
    let broadcastCount = 0;

    for (let gIdx = 0; gIdx < groupParts.length; gIdx++) {
      const chunk = groupParts[gIdx];
      const pgmInfo = chunk.match(/data-pgminfo=['"]([^'"]+)['"]/i)?.[1] || '';
      const broadType = chunk.match(/data-broadcast=['"]([^'"]+)['"]/i)?.[1] || 'LIVE';
      const startAttr = chunk.match(/data-broadStartDate=['"](\d{12,14})['"]/i)?.[1] || '';
      const endAttr = chunk.match(/data-broadEndDate=['"](\d{12,14})['"]/i)?.[1] || '';

      if (startAttr && !startAttr.startsWith(ymd)) continue;

      const startTime =
        formatCompactTime(startAttr) ||
        chunk.match(/<h3[^>]*class="ttl-md"[^>]*>[\s\S]*?(\d{2}:\d{2})/i)?.[1] ||
        '';
      const endTime = formatCompactTime(endAttr);
      if (!startTime) continue;
      broadcastCount++;

      const articles = chunk.split(/<article[^>]*class="prd-item/i).slice(1);
      articles.forEach((art, aIdx) => {
        const prdCd = art.match(/data-prdcd=['"]([^'"]+)['"]/i)?.[1] || '';
        const name = decodeHtml(art.match(/<span[^>]*class="prd-name"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
        if (!name) return;

        const priceMatch = art.match(/<span[^>]*class="set-price"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/i);
        const origMatch = art.match(/<del[^>]*>([\s\S]*?)<\/del>/i);
        const salePrice = parsePrice(priceMatch?.[1]);
        const normalPrice = parsePrice(origMatch?.[1]) || salePrice;
        const href = art.match(/<a[^>]*class="prd-link"[^>]*href="([^"]+)"/i)?.[1] || '';
        const imgSrc = art.match(/<img[^>]*src="([^"]+)"/i)?.[1] || '';
        const rating = art.match(/<span[^>]*class="user-eval"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/i)?.[1] || null;
        const reviewCnt = art.match(/<span[^>]*class="user-comment"[^>]*>[\s\S]*?\(([^)]+)\)/i)?.[1] || null;
        const freeShip = /무료배송/.test(art);
        const benefits = [];
        if (freeShip) benefits.push('무료배송');
        if (/무이자/.test(art)) benefits.push('무이자');
        if (/할인/.test(art)) benefits.push('카드/앱 할인');

        const brandMatch = name.match(/^\[([^\]]+)\]/);
        items.push({
          broadcast_id: `GS_${ymd}_${pgmInfo || startTime.replace(':', '')}_${aIdx}`,
          start_time: startTime,
          end_time: endTime,
          // GS샵 HTML의 DATA/LIVE 구분자는 프로그램명이 아니므로 빈칸 유지
          program_name: '',
          broadcaster: extractBroadcaster(name),
          product_id: prdCd,
          product_name: name,
          brand_name: brandMatch ? brandMatch[1].trim() : null,
          category: null,
          is_representative: aIdx === 0,
          is_consultation: !salePrice,
          normal_price: normalPrice,
          sale_price: salePrice,
          benefit_price: salePrice,
          discount_rate:
            normalPrice && salePrice && normalPrice > salePrice
              ? Math.round(((normalPrice - salePrice) / normalPrice) * 100)
              : null,
          free_shipping: freeShip,
          benefit_tags: benefits,
          thumbnail_url: absUrl(imgSrc, 'https://www.gsshop.com'),
          product_url: href
            ? absUrl(decodeHtml(href), 'https://www.gsshop.com')
            : prdCd
              ? `https://www.gsshop.com/prd/prd.gs?prdid=${prdCd}`
              : '',
          raw: { pgmInfo, broadType, startAttr, endAttr, prdCd, rating, reviewCnt, benefits },
        });
      });
    }

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: sourceUrl,
      total_broadcasts: broadcastCount,
      items,
    };
  },
};

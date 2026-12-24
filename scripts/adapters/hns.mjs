/**
 * @file hns.mjs
 * @description 홈앤쇼핑(HNS) TV편성표 HTML 파싱 크롤러 어댑터.
 */
import { HTML_HEADERS, absUrl, decodeHtml, extractBroadcaster, parsePrice } from './base.mjs';

export const hnsAdapter = {
  code: 'HNS',
  name: '홈앤쇼핑',
  version: '1.1.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = `https://www.hnsmall.com/display/tvschedule-list?categoryCode=60000059&areaCode=8005369&broadDay=${ymd}`;
    const res = await fetch(sourceUrl, { headers: HTML_HEADERS });
    if (!res.ok) throw new Error(`HNS HTTP ${res.status}`);
    const html = await res.text();

    const blocks = html.split(/<li[^>]*class="item[^"]*"/i).slice(1);
    const items = [];

    blocks.forEach((block, bIdx) => {
      const timeMatch = block.match(/<b>(\d{2}:\d{2})<\/b>\s*~\s*(\d{2}:\d{2})/i);
      const startTime = timeMatch?.[1] || '';
      const endTime = timeMatch?.[2] || '';
      // 홈앤쇼핑 <p class="time"> 뒤 텍스트는 상품 약칭이므로 program_name에 넣지 않고 raw에만 보관
      const slotLabel = decodeHtml(block.match(/<p[^>]*class="time"[^>]*>[\s\S]*?<\/span>([\s\S]*?)<\/p>/i)?.[1] || '');

      const goodsBlocks = block.split(/class="goods-list/i).slice(1);
      goodsBlocks.forEach((gb, gIdx) => {
        const goodsCode = gb.match(/goGoods\('(\d+)'/)?.[1] || '';
        const title = decodeHtml(gb.match(/<div[^>]*class="tit"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '');
        if (!title) return;

        const priceStr = gb.match(/<div[^>]*class="price"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/i)?.[1];
        const salePrice = parsePrice(priceStr);
        const imgSrc = gb.match(/<img[^>]*src="([^"]+)"/i)?.[1] || '';
        const benefitMatches = [...gb.matchAll(/<i[^>]*class="flag[^"]*"[^>]*>([\s\S]*?)<\/i>/gi)]
          .map((m) => decodeHtml(m[1]))
          .filter(Boolean);

        items.push({
          broadcast_id: `HNS_${ymd}_${startTime.replace(':', '')}_${bIdx}_${gIdx}`,
          start_time: startTime,
          end_time: endTime,
          program_name: '',
          broadcaster: extractBroadcaster(slotLabel) || extractBroadcaster(title),
          product_id: goodsCode,
          product_name: title,
          brand_name: null,
          category: null,
          is_representative: gIdx === 0,
          is_consultation: !salePrice,
          normal_price: salePrice,
          sale_price: salePrice,
          benefit_price: salePrice,
          discount_rate: null,
          free_shipping: benefitMatches.some((b) => /무료/.test(b)),
          benefit_tags: benefitMatches,
          thumbnail_url: absUrl(imgSrc, 'https://www.hnsmall.com'),
          product_url: goodsCode ? `https://www.hnsmall.com/display/goods.do?goods_code=${goodsCode}` : '',
          raw: { startTime, endTime, slotLabel, goodsCode, title, salePrice, benefitMatches, imgSrc },
        });
      });
    });

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: sourceUrl,
      total_broadcasts: blocks.length,
      items,
    };
  },
};

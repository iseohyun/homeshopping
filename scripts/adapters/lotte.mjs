/**
 * @file lotte.mjs
 * @description 롯데홈쇼핑(LOTTE) TV편성표 API 크롤러 어댑터 (연관 상품 정식 추출 + raw 정리 포함).
 */
import { JSON_HEADERS, absUrl, cleanRawObject, decodeHtml, extractBroadcaster, parsePrice } from './base.mjs';

export const lotteAdapter = {
  code: 'LOTTE',
  name: '롯데홈쇼핑',
  version: '1.2.0',
  enabled: true,

  async crawl(dateStr) {
    const ymd = dateStr.replace(/-/g, '');
    const sourceUrl = `https://www.lotteimall.com/main/scheduleLive.lotte?bdDate=${ymd}&date=${dateStr}`;
    const res = await fetch(sourceUrl, { headers: JSON_HEADERS });
    if (!res.ok) throw new Error(`LOTTE HTTP ${res.status}`);
    const data = await res.json();
    const prods = data?.body?.prod || [];

    const items = [];
    for (let i = 0; i < prods.length; i++) {
      const p = prods[i];
      if (p.sdate && p.sdate !== dateStr && p.edate && p.edate !== dateStr) continue;

      const startTime = p.stime || '';
      const endTime = p.etime || '';
      const mainName = decodeHtml(p.name || '');
      const normalPrice = parsePrice(p.price_orig);
      const salePrice = parsePrice(p.price_disc);
      const benefits = [p.benefit5, p.benefit7, p.tempSwagStr].map(decodeHtml).filter(Boolean);
      const mainBroadcaster = extractBroadcaster(mainName);

      items.push({
        broadcast_id: `LOTTE_${ymd}_${p.bdPrgmId || i}_0`,
        start_time: startTime,
        end_time: endTime,
        // 롯데홈쇼핑의 p.brand는 상품 브랜드/분류이므로 방송인·프로그램에 넣지 않고 빈칸 유지
        program_name: '',
        broadcaster: mainBroadcaster,
        product_id: String(p.goodsNo || ''),
        product_name: mainName,
        brand_name: decodeHtml(p.brand || '') || null,
        category: null,
        is_representative: true,
        is_consultation: !salePrice,
        normal_price: normalPrice || salePrice,
        sale_price: salePrice,
        benefit_price: salePrice,
        discount_rate: Number(p.discount) || null,
        free_shipping: benefits.some((b) => /무료배송/.test(b)),
        benefit_tags: benefits,
        thumbnail_url: absUrl(p.img_url || '', 'https://image2.lotteimall.com'),
        product_url: p.linkInfo ? absUrl(p.linkInfo, 'https://www.lotteimall.com') : '',
        raw: cleanRawObject(p, ['related', 'relatedAdd']),
      });

      const related = [
        ...(Array.isArray(p.related) ? p.related : []),
        ...(Array.isArray(p.relatedAdd) ? p.relatedAdd : []),
      ];
      related.forEach((r, rIdx) => {
        const rName = decodeHtml(r.name || '');
        if (!rName) return;
        const rSale = parsePrice(r.price_disc);
        const rOrig = parsePrice(r.price_orig) || rSale;
        items.push({
          broadcast_id: `LOTTE_${ymd}_${p.bdPrgmId || i}_R${rIdx + 1}`,
          start_time: startTime,
          end_time: endTime,
          program_name: '',
          broadcaster: extractBroadcaster(rName) || mainBroadcaster,
          product_id: String(r.goodsNo || ''),
          product_name: rName,
          brand_name: decodeHtml(p.brand || '') || null,
          category: null,
          is_representative: false,
          is_consultation: !rSale,
          normal_price: rOrig,
          sale_price: rSale,
          benefit_price: rSale,
          discount_rate: rOrig && rSale && rOrig > rSale ? Math.round(((rOrig - rSale) / rOrig) * 100) : null,
          free_shipping: benefits.some((b) => /무료배송/.test(b)),
          benefit_tags: benefits,
          thumbnail_url: absUrl(r.img_url || '', 'https://image2.lotteimall.com'),
          product_url: r.linkInfo ? absUrl(r.linkInfo, 'https://www.lotteimall.com') : '',
          raw: cleanRawObject(r),
        });
      });
    }

    return {
      channel_code: this.code,
      channel_name: this.name,
      broadcast_date: dateStr,
      source_url: sourceUrl,
      total_broadcasts: prods.length,
      items,
    };
  },
};

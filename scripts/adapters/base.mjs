/**
 * SPEC 2.5 — 탈부착형 홈쇼핑 크롤러 어댑터 공통 유틸리티 및 규격
 */

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const JSON_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'ko-KR,ko;q=0.9',
};

export const HTML_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ko-KR,ko;q=0.9',
};

export function decodeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parsePrice(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(String(val).replace(/[^0-9]/g, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function formatEpochToKstHHMM(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms) + 9 * 60 * 60 * 1000);
  return d.toISOString().slice(11, 16);
}

export function formatCompactTime(dtm) {
  if (!dtm) return '';
  const s = String(dtm).replace(/[^0-9]/g, '');
  if (s.length >= 12) return `${s.slice(8, 10)}:${s.slice(10, 12)}`;
  if (s.length === 4) return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
  return String(dtm).trim();
}

export function extractBroadcaster(text) {
  if (!text) return null;
  const m = String(text).match(
    /(최화정|왕영은|강주은|이유리|유난희|김성은|동지현|이민웅|임세영|서아랑|한창서|정윤정|이수정|김나영|김민향|박솔미|오윤아|현영|박수홍|이연복|김수미|빅마마|이혜정|최현석|정호영|임성근|에드워드\s?권|여경래|오세득|박미선|이경실|김지선|조혜련)/
  );
  return m ? m[1] : null;
}

export function absUrl(url, base) {
  if (!url) return '';
  if (url.startsWith('//')) return 'https:' + url;
  if (/^https?:\/\//i.test(url)) return url;
  return base.replace(/\/$/, '') + (url.startsWith('/') ? url : '/' + url);
}

/**
 * raw 객체에서 지정한 중복 중첩 키(omitKeys)와 null/빈 문자열 키를 재귀 정리한다.
 * - 숫자 0, boolean false 등 의미 있는 원시값은 보존한다.
 */
export function cleanRawObject(obj, omitKeys = []) {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map((v) => cleanRawObject(v, []));
  }
  const omitSet = omitKeys.length > 0 ? new Set(omitKeys) : null;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (omitSet && omitSet.has(k)) continue;
    if (v === null || v === undefined || v === '') continue;
    if (typeof v === 'object') {
      if (Array.isArray(v)) {
        if (v.length === 0) continue;
        out[k] = v.map((el) => cleanRawObject(el, []));
      } else {
        const cleaned = cleanRawObject(v, []);
        if (cleaned && Object.keys(cleaned).length > 0) {
          out[k] = cleaned;
        }
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

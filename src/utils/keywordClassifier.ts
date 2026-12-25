/**
 * @file keywordClassifier.ts
 * @description AI 기반 홈쇼핑 키워드 정제 및 3분류(상품 · 브랜드 · 일반 단어) + 노이즈 제외 엔진.
 *              단어 사전은 src/data/keywordDictionaries.json 단일 원본을 사용한다.
 */

import keywordDict from '../data/keywordDictionaries.json';
import type { KeywordCategory } from '../types/keyword';
import type { ScheduleItem } from '../types/schedule';

/** 의미 없는 홈쇼핑 홍보·성별·가격·구성 상투어 (기본 제외) */
const EXCLUDED_WORDS = new Set<string>(keywordDict.excludedWords);

/** AI 기본 브랜드 사전 (주요 홈쇼핑 패션·뷰티·식품·가전 브랜드) */
const AI_BRAND_WORDS = new Set<string>(keywordDict.aiBrandWords);

/** AI 기본 상품 사전 (패션·뷰티·식품·생활·가전·여행 핵심 품목) */
const AI_PRODUCT_WORDS = new Set<string>(keywordDict.aiProductWords);

/** 상품으로 추정되는 대표 접미어 */
const PRODUCT_SUFFIX_RE =
  /(?:니트|팬츠|패딩|코트|자켓|재킷|가디건|원피스|스커트|블라우스|셔츠|티셔츠|점퍼|머플러|스카프|부츠|운동화|스니커즈|가방|백팩|지갑|목걸이|팔찌|귀걸이|반지|크림|앰플|세럼|에센스|토너|로션|마스크|팩|샴푸|치약|칫솔|유산균|콜라겐|비타민|효소|김치|갈비|만두|곰탕|갈비탕|커피|이불|베개|토퍼|매트리스|프라이팬|냄비|밥솥|청소기|정수기|마사지기|드라이기)$/;

/** brand_name 필드에 브랜드 대신 홍보 문구가 들어간 경우 필터링 */
const INVALID_BRAND_NAME_RE =
  /(?:세일|할인|단독|특가|무료|증정|기획전|런칭|방송|만원|원$|^\d+$|홈쇼핑)/i;

/**
 * 브랜드명 필드에서 유효한 브랜드 토큰 집합을 추출한다.
 */
export function buildDetectedBrandSet(items: ScheduleItem[]): Set<string> {
  const set = new Set<string>();
  for (const item of items) {
    const raw = (item.brand_name || '').trim();
    if (!raw || raw.length < 2 || raw.length > 24) continue;
    if (INVALID_BRAND_NAME_RE.test(raw)) continue;

    // 괄호 분리 (예: "메종비오비(BOB)" -> "메종비오비", "BOB")
    const parts = raw
      .replace(/[()[\]]/g, ' ')
      .split(/\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && !INVALID_BRAND_NAME_RE.test(s));

    for (const p of parts) {
      set.add(p.toLowerCase());
    }
    const compact = raw.replace(/\s+/g, '').toLowerCase();
    if (compact.length >= 2 && compact.length <= 16) {
      set.add(compact);
    }
  }
  return set;
}

/**
 * 토큰 자체가 가격·숫자·용량·시즌코드·조사 조각인지 판별한다.
 */
export function isNoiseToken(token: string): boolean {
  if (!token || token.length < 2 || token.length > 16) return true;
  const lower = token.toLowerCase();

  // 순수 숫자, 가격(900원, 000원, 2만원, 10% 등)
  if (/^\d+$/.test(token)) return true;
  if (/^\d+(?:,\d+)*(?:원|만원|천원|백원|%)$/.test(token)) return true;
  if (/^(?:000|900|800|500)원?$/.test(token)) return true;

  // 용량·수량·횟수·단위 (100ml, 3종, 2박스, 1통, 26FW, 2026년 등)
  if (
    /^\d+(?:\.\d+)?(?:ml|l|g|kg|mg|mcg|iu|cm|mm|m|인치|호|종|팩|개|통|병|포|매|장|구|ea|p|입|박스|세트|개월|주|일|년|회|차|단|칸|구|부|켤레|족|벌|봉|캔|구슬|정|캡슐|fw|ss|aw|s\/s|f\/w)$/i.test(
      token
    )
  ) {
    return true;
  }
  // 시즌 코드 (26FW, 25SS, 2026FW 등)
  if (/^(?:20)?\d{2}(?:fw|ss|aw|년|신상)?$/i.test(token)) return true;

  // 소유격/조사 조각 (예: 이혜정의, ~에서, ~으로)
  if (/(?:의|에서|에서만|으로|에게|까지|부터)$/.test(token) && token.length <= 5) return true;

  if (EXCLUDED_WORDS.has(lower) || EXCLUDED_WORDS.has(token)) return true;
  return false;
}

/**
 * AI 기본 규칙만으로 키워드를 4분류(product / brand / general / excluded)한다.
 */
export function classifyKeywordByAI(
  word: string,
  detectedBrands?: Set<string>
): KeywordCategory {
  if (isNoiseToken(word)) return 'excluded';
  const lower = word.toLowerCase();

  if (AI_BRAND_WORDS.has(lower) || AI_BRAND_WORDS.has(word)) return 'brand';
  if (detectedBrands && detectedBrands.has(lower)) return 'brand';

  if (AI_PRODUCT_WORDS.has(lower) || AI_PRODUCT_WORDS.has(word)) return 'product';
  if (PRODUCT_SUFFIX_RE.test(word)) return 'product';

  return 'general';
}

/**
 * 사용자 설정(overrides)을 최우선으로 반영하여 최종 키워드 분류를 반환한다.
 */
export function classifyKeyword(
  word: string,
  overrides: Record<string, KeywordCategory>,
  detectedBrands?: Set<string>
): KeywordCategory {
  const overridden = overrides[word];
  if (overridden) return overridden;
  return classifyKeywordByAI(word, detectedBrands);
}

/**
 * 방송 상품 1건에서 후보 키워드 토큰을 추출한다.
 * - 가격 표기(예: 79,900원 / 2만원)를 먼저 통째로 제거해 "900원", "000원" 같은 파편 생성을 방지한다.
 * - 사용자 오버라이드에 명시된 단어는 노이즈 필터와 무관하게 살려둔다.
 */
export function extractCandidateTokens(
  item: ScheduleItem,
  overrides: Record<string, KeywordCategory> = {}
): string[] {
  const rawText = [item.product_name, item.brand_name || '', item.category || ''].join(' ');
  const withoutPrices = rawText
    .replace(/\d{1,3}(?:,\d{3})+\s*원?/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:만|천|백)?원/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*%/g, ' ');

  const cleaned = withoutPrices
    .replace(/\[[^\]]*\]/g, (m) => ` ${m.slice(1, -1)} `)
    .replace(/[()★☆♥♡+×*/·•,~!@#$%^&=_|\\:;"'<>?]/g, ' ');

  const parts = cleaned.split(/\s+/);
  const found = new Set<string>();

  for (const raw of parts) {
    const token = raw.trim();
    if (!token || token.length < 2 || token.length > 16) continue;
    // 사용자 오버라이드로 살려둔 단어는 통과
    if (overrides[token] && overrides[token] !== 'excluded') {
      found.add(token);
      continue;
    }
    if (isNoiseToken(token)) continue;
    found.add(token);
  }

  return Array.from(found);
}

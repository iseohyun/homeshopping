/**
 * @file keyword-classifier.mjs
 * @description Node 배치(build-analysis-cache.mjs)용 제로 의존성 키워드 토큰화·AI 분류 엔진.
 *              프론트엔드(src/utils/keywordClassifier.ts)와 동일한 src/data/keywordDictionaries.json을 공유한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DICT_PATH = path.resolve(__dirname, '../../src/data/keywordDictionaries.json');

const keywordDict = JSON.parse(fs.readFileSync(DICT_PATH, 'utf-8'));

const EXCLUDED_WORDS = new Set(keywordDict.excludedWords);
const AI_BRAND_WORDS = new Set(keywordDict.aiBrandWords);
const AI_PRODUCT_WORDS = new Set(keywordDict.aiProductWords);

const PRODUCT_SUFFIX_RE =
  /(?:니트|팬츠|패딩|코트|자켓|재킷|가디건|원피스|스커트|블라우스|셔츠|티셔츠|점퍼|머플러|스카프|부츠|운동화|스니커즈|가방|백팩|지갑|목걸이|팔찌|귀걸이|반지|크림|앰플|세럼|에센스|토너|로션|마스크|팩|샴푸|치약|칫솔|유산균|콜라겐|비타민|효소|김치|갈비|만두|곰탕|갈비탕|커피|이불|베개|토퍼|매트리스|프라이팬|냄비|밥솥|청소기|정수기|마사지기|드라이기)$/;

const INVALID_BRAND_NAME_RE =
  /(?:세일|할인|단독|특가|무료|증정|기획전|런칭|방송|만원|원$|^\d+$|홈쇼핑)/i;

export function buildDetectedBrandSetFromRows(rows) {
  const set = new Set();
  for (const row of rows) {
    const raw = (row[5] || '').trim();
    if (!raw || raw.length < 2 || raw.length > 24) continue;
    if (INVALID_BRAND_NAME_RE.test(raw)) continue;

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

export function isNoiseToken(token) {
  if (!token || token.length < 2 || token.length > 16) return true;
  const lower = token.toLowerCase();

  if (/^\d+$/.test(token)) return true;
  if (/^\d+(?:,\d+)*(?:원|만원|천원|백원|%)$/.test(token)) return true;
  if (/^(?:000|900|800|500)원?$/.test(token)) return true;

  if (
    /^\d+(?:\.\d+)?(?:ml|l|g|kg|mg|mcg|iu|cm|mm|m|인치|호|종|팩|개|통|병|포|매|장|구|ea|p|입|박스|세트|개월|주|일|년|회|차|단|칸|구|부|켤레|족|벌|봉|캔|구슬|정|캡슐|fw|ss|aw|s\/s|f\/w)$/i.test(
      token
    )
  ) {
    return true;
  }
  if (/^(?:20)?\d{2}(?:fw|ss|aw|년|신상)?$/i.test(token)) return true;
  if (/(?:의|에서|에서만|으로|에게|까지|부터)$/.test(token) && token.length <= 5) return true;

  if (EXCLUDED_WORDS.has(lower) || EXCLUDED_WORDS.has(token)) return true;
  return false;
}

export function classifyKeywordByAI(word, detectedBrands) {
  if (isNoiseToken(word)) return 'excluded';
  const lower = word.toLowerCase();

  if (AI_BRAND_WORDS.has(lower) || AI_BRAND_WORDS.has(word)) return 'brand';
  if (detectedBrands && detectedBrands.has(lower)) return 'brand';

  if (AI_PRODUCT_WORDS.has(lower) || AI_PRODUCT_WORDS.has(word)) return 'product';
  if (PRODUCT_SUFFIX_RE.test(word)) return 'product';

  return 'general';
}

export function extractCandidateTokensFromRow(row) {
  const rawText = `${row[4] || ''} ${row[5] || ''} ${row[6] || ''}`;
  const withoutPrices = rawText
    .replace(/\d{1,3}(?:,\d{3})+\s*원?/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:만|천|백)?원/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*%/g, ' ');

  const cleaned = withoutPrices
    .replace(/\[[^\]]*\]/g, (m) => ` ${m.slice(1, -1)} `)
    .replace(/[()★☆♥♡+×*/·•,~!@#$%^&=_|\\:;"'<>?]/g, ' ');

  const parts = cleaned.split(/\s+/);
  const found = new Set();

  for (const raw of parts) {
    const token = raw.trim();
    if (!token || token.length < 2 || token.length > 16) continue;
    if (isNoiseToken(token)) continue;
    found.add(token);
  }

  return Array.from(found);
}

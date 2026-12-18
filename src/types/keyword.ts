/**
 * 키워드 분석 분류 및 다중 잔디그래프 상태 타입
 */

export type KeywordCategory = 'product' | 'brand' | 'general' | 'excluded';
export type VisibleKeywordCategory = Exclude<KeywordCategory, 'excluded'>;

export interface KeywordCategoryMeta {
  id: KeywordCategory;
  label: string;
  sectionTitle: string;
}

export const VISIBLE_KEYWORD_CATEGORIES: Array<{
  id: VisibleKeywordCategory;
  label: string;
  sectionTitle: string;
}> = [
  { id: 'product', label: '상품', sectionTitle: '상품 키워드 순' },
  { id: 'brand', label: '브랜드', sectionTitle: '브랜드 키워드 순' },
  { id: 'general', label: '일반 단어', sectionTitle: '일반 단어 키워드 순' },
];

export const ALL_KEYWORD_CATEGORIES: KeywordCategoryMeta[] = [
  ...VISIBLE_KEYWORD_CATEGORIES,
  { id: 'excluded', label: '제외', sectionTitle: '제외 키워드' },
];

export interface KeywordRankItem {
  word: string;
  count: number;
  category: KeywordCategory;
  aiCategory: KeywordCategory;
  isOverridden: boolean;
}

export interface GrassGraphState {
  id: string;
  label: string;
  keywords: string[];
  selectedDay: string | null;
}

/**
 * SPEC 3.2 — WebApp Common GUI v0.6.6 설정 및 필터 상태 타입
 * tokens.css / theme-icon.css 의 [data-skin] 값과 1:1 일치시킨다.
 */

import type { KeywordCategory } from './keyword';

export type ThemeId =
  | 'light'
  | 'dark'
  | 'gray'
  | 'navy'
  | 'contrast'
  | 'brown'
  | 'gold'
  | 'purple'
  | 'ivory'
  | 'pink'
  | 'system';

export type FontSizeId = 'small' | 'normal' | 'large';
export type SortOrder = 'asc' | 'desc';

export interface VisibleColumns {
  time: boolean;
  host: boolean;
  price: boolean;
  // 기본 생략 열 (설정의 표시 열에서 눌러 추가 표시 가능)
  brand: boolean;
  category: boolean;
  discount: boolean;
  benefits: boolean;
  productId: boolean;
}

export interface AppSettings {
  theme: ThemeId;
  fontSize: FontSizeId;
  sortOrder: SortOrder;
  visibleColumns: VisibleColumns;
  keywordOverrides: Record<string, KeywordCategory>;
}

export interface FilterState {
  query: string;
  onlyRepresentative: boolean;
  priceMin: number | null;
  priceMax: number | null;
}

export const THEME_OPTIONS: Array<{ id: ThemeId; label: string }> = [
  { id: 'light', label: '밝게' },
  { id: 'dark', label: '어둡게' },
  { id: 'gray', label: '스톤' },
  { id: 'navy', label: '네이비' },
  { id: 'contrast', label: '고대비' },
  { id: 'brown', label: '브라운' },
  { id: 'gold', label: '골드' },
  { id: 'purple', label: '퍼플' },
  { id: 'ivory', label: '아이보리' },
  { id: 'pink', label: '핑크' },
  { id: 'system', label: '시스템' },
];

export const COLUMN_OPTIONS: Array<{ key: keyof VisibleColumns; label: string }> = [
  { key: 'time', label: '방송시간' },
  { key: 'host', label: '방송인 · 프로그램' },
  { key: 'price', label: '가격' },
  { key: 'brand', label: '브랜드' },
  { key: 'category', label: '카테고리' },
  { key: 'discount', label: '할인율' },
  { key: 'benefits', label: '배송 · 혜택' },
  { key: 'productId', label: '상품코드' },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  fontSize: 'normal',
  sortOrder: 'asc',
  visibleColumns: {
    time: true,
    host: true,
    price: true,
    brand: false,
    category: false,
    discount: false,
    benefits: false,
    productId: false,
  },
  keywordOverrides: {},
};

export const DEFAULT_FILTER: FilterState = {
  query: '',
  onlyRepresentative: false,
  priceMin: null,
  priceMax: null,
};

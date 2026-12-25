/**
 * SPEC 3.2 — WebApp Common GUI v0.8.0 설정 및 필터 상태 타입
 * tokens.css / theme-icon.css 의 [data-skin] 값(12종)과 1:1 일치시킨다.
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
  | 'custom'
  | 'system';

export type FontFamilyId = 'default' | 'gothic' | 'serif';
export type RailSide = 'left' | 'right';
export type AccentId = 'base' | 'blue' | 'orange' | 'purple' | 'red';
export type SortOrder = 'asc' | 'desc';
export type HolidayStyle = 'bottom' | 'square';

export interface CustomThemeColors {
  bg: string;
  fg: string;
  accent: string;
}

export interface GrassDisplaySettings {
  showDow: boolean;
  showMonthUnit: boolean;
  showToday: boolean;
  showHolidays: boolean;
  showHolidayChar: boolean;
  holidayStyle: HolidayStyle;
}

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
  customTheme: CustomThemeColors;
  fontScale: number; // 0.7 ~ 1.6 (기본 1)
  fontFamily: FontFamilyId;
  railSide: RailSide;
  accent: AccentId;
  sortOrder: SortOrder;
  visibleColumns: VisibleColumns;
  grassDisplay: GrassDisplaySettings;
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
  { id: 'custom', label: '사용자' },
  { id: 'system', label: '시스템' },
];

export const FONT_FAMILY_OPTIONS: Array<{ id: FontFamilyId; label: string }> = [
  { id: 'default', label: '기본' },
  { id: 'gothic', label: '고딕' },
  { id: 'serif', label: '명조' },
];

export const ACCENT_OPTIONS: Array<{ id: AccentId; label: string; hex: string }> = [
  { id: 'base', label: '자동', hex: '' },
  { id: 'blue', label: '파랑', hex: '#2456a6' },
  { id: 'orange', label: '주황', hex: '#c4621a' },
  { id: 'purple', label: '보라', hex: '#6b3fa0' },
  { id: 'red', label: '빨강', hex: '#b3261e' },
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

export const DEFAULT_CUSTOM_THEME: CustomThemeColors = {
  bg: '#edf5f2',
  fg: '#14302a',
  accent: '#0d7a6b',
};

export const DEFAULT_GRASS_DISPLAY: GrassDisplaySettings = {
  showDow: true,
  showMonthUnit: true,
  showToday: true,
  showHolidays: true,
  showHolidayChar: true,
  holidayStyle: 'bottom',
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  customTheme: { ...DEFAULT_CUSTOM_THEME },
  fontScale: 1,
  fontFamily: 'default',
  railSide: 'left',
  accent: 'base',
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
  grassDisplay: { ...DEFAULT_GRASS_DISPLAY },
  keywordOverrides: {},
};

export const DEFAULT_FILTER: FilterState = {
  query: '',
  onlyRepresentative: false,
  priceMin: null,
  priceMax: null,
};

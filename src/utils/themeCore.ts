/**
 * Common GUI v0.8.0 테마 · 대비 계산 · 글꼴 · 강조색 · theme-color 동기화 유틸
 * cg-shell.js v0.8.0 표준 색 계산 알고리즘(WCAG 4.5:1 3면 대비 · isDarkHex 교차점) 준수
 */

import {
  ACCENT_OPTIONS,
  type AppSettings,
  type CustomThemeColors,
  DEFAULT_CUSTOM_THEME,
} from '../types/settings';

const FONTS: Record<string, string> = {
  default: '',
  gothic:
    "system-ui, -apple-system, 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
  serif: "'Noto Serif KR', 'Nanum Myeongjo', 'Batang', '바탕', 'Yu Mincho', serif",
};

const CUSTOM_VARS = [
  '--bg',
  '--surface',
  '--sunken',
  '--line',
  '--fg',
  '--muted',
  '--active',
  '--paper',
  '--scrim',
  '--day-sun',
  '--day-sat',
  '--heat',
  '--hol-2',
  '--alert',
  '--accent-theme',
  '--map-sea-theme',
  '--map-edge',
  '--map-alert',
  '--link',
];

function parseHex(h: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hexLum(h: string): number {
  const rgb = parseHex(h);
  if (!rgb) return 1;
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = hexLum(a);
  const lb = hexLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function isDarkHex(h: string): boolean {
  return contrastRatio(h, '#ffffff') > contrastRatio(h, '#000000');
}

function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a) || [255, 255, 255];
  const cb = parseHex(b) || [0, 0, 0];
  const c = ca.map((v, i) => Math.round(v * (1 - t) + cb[i] * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

function rgbToHex(s: string): string {
  const m = /^rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)/i.exec(String(s || '').trim());
  if (!m) return parseHex(s) ? s.trim() : '';
  return (
    '#' +
    [m[1], m[2], m[3]]
      .map((v) => Math.max(0, Math.min(255, Number(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function ensureContrast(
  color: string,
  bgs: string | string[],
  minRatio = 4.5,
  toward?: string
): string {
  const list = Array.isArray(bgs) ? bgs : [bgs];
  const target = toward || (isDarkHex(list[0]) ? '#ffffff' : '#000000');
  let cur = color;
  for (let step = 0; step <= 20; step++) {
    if (list.every((bg) => contrastRatio(cur, bg) >= minRatio)) return cur;
    cur = mixHex(color, target, step * 0.05);
  }
  return target;
}

export function fixCustomThemeContrast(ct: CustomThemeColors): CustomThemeColors {
  const base = { ...DEFAULT_CUSTOM_THEME, ...ct };
  return {
    bg: base.bg,
    fg: ensureContrast(base.fg, base.bg, 4.5),
    accent: ensureContrast(base.accent, base.bg, 3.2),
  };
}

function applyCustomThemeVars(root: HTMLElement, ct: CustomThemeColors): void {
  const c = { ...DEFAULT_CUSTOM_THEME, ...ct };
  const dark = isDarkHex(c.bg);
  const surface = dark ? mixHex(c.bg, c.fg, 0.05) : mixHex(c.bg, '#ffffff', 0.6);
  const sunken = dark ? mixHex(c.bg, '#000000', 0.3) : mixHex(c.bg, c.fg, 0.05);
  const line = mixHex(c.bg, c.fg, dark ? 0.16 : 0.15);
  const active = mixHex(c.bg, c.fg, dark ? 0.12 : 0.1);
  const faces = [c.bg, surface, sunken];

  let muted = mixHex(c.fg, c.bg, 0.36);
  for (let t = 0.36; t > 0 && !faces.every((f) => contrastRatio(muted, f) >= 4.5); t -= 0.05) {
    muted = mixHex(c.fg, c.bg, Math.max(0, t - 0.05));
  }
  muted = ensureContrast(muted, faces, 4.5, c.fg);

  const alert = ensureContrast(dark ? '#ff7a70' : '#c62828', faces, 4.5);
  const daySun = ensureContrast(dark ? '#f0958d' : '#b3261e', faces, 4.5);
  const daySat = ensureContrast(dark ? '#8fb4ef' : '#2456a6', faces, 4.5);
  const heat = ensureContrast(dark ? '#ff8a4c' : '#d9480f', faces, 3);
  const hol2 = ensureContrast(dark ? '#7fb0f5' : '#2f66c4', faces, 4.5);

  root.setAttribute('data-tone', dark ? 'dark' : 'light');
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.setProperty('--bg', c.bg);
  root.style.setProperty('--surface', surface);
  root.style.setProperty('--paper', surface);
  root.style.setProperty('--sunken', sunken);
  root.style.setProperty('--line', line);
  root.style.setProperty('--fg', c.fg);
  root.style.setProperty('--muted', muted);
  root.style.setProperty('--active', active);
  root.style.setProperty('--scrim', dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(20, 24, 22, 0.42)');
  root.style.setProperty('--day-sun', daySun);
  root.style.setProperty('--day-sat', daySat);
  root.style.setProperty('--heat', heat);
  root.style.setProperty('--hol-2', hol2);
  root.style.setProperty('--alert', alert);
  root.style.setProperty('--accent-theme', c.accent);
  root.style.setProperty('--map-sea-theme', dark ? '#2d536e' : '#add2ec');
  root.style.setProperty('--map-edge', surface);
  root.style.setProperty('--map-alert', dark ? '#d32f2f' : alert);
  root.style.setProperty('--link', c.accent);
}

export function syncThemeColorMeta(): void {
  const hdr = document.querySelector('.cg-header');
  const hdrBg = hdr ? rgbToHex(getComputedStyle(hdr).backgroundColor) : '';
  const rs = getComputedStyle(document.documentElement);
  const color =
    hdrBg || rs.getPropertyValue('--surface').trim() || rs.getPropertyValue('--sunken').trim();
  if (!color) return;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (!metas.length) return;
  metas.forEach((m, i) => {
    if (i > 0) m.remove();
  });
  metas[0].removeAttribute('media');
  metas[0].setAttribute('content', color);
}

export function applyAppThemeSettings(settings: AppSettings): void {
  const root = document.documentElement;
  root.removeAttribute('data-theme');

  if (settings.theme === 'system') {
    root.removeAttribute('data-skin');
  } else {
    root.dataset.skin = settings.theme;
  }

  if (settings.theme === 'custom') {
    applyCustomThemeVars(root, settings.customTheme);
  } else {
    CUSTOM_VARS.forEach((v) => root.style.removeProperty(v));
    root.style.removeProperty('color-scheme');
    root.removeAttribute('data-tone');
  }

  const scale = Math.max(0.7, Math.min(1.6, Number(settings.fontScale) || 1));
  root.style.setProperty('--font-scale', String(scale));
  root.style.fontSize = `${Math.round(scale * 15 * 10) / 10}px`;

  const fontStack = FONTS[settings.fontFamily] || '';
  if (fontStack) root.style.setProperty('--font-body', fontStack);
  else root.style.removeProperty('--font-body');

  const accentHex = ACCENT_OPTIONS.find((a) => a.id === settings.accent)?.hex || '';
  if (accentHex) {
    root.style.setProperty('--accent', accentHex);
    root.style.setProperty('--on-accent', isDarkHex(accentHex) ? '#ffffff' : '#141615');
  } else {
    root.style.removeProperty('--accent');
    if (settings.theme === 'custom') {
      const ca = settings.customTheme.accent || DEFAULT_CUSTOM_THEME.accent;
      root.style.setProperty('--on-accent', isDarkHex(ca) ? '#ffffff' : '#141615');
    } else {
      root.style.removeProperty('--on-accent');
    }
  }

  syncThemeColorMeta();
}

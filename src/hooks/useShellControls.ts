/**
 * @file useShellControls.ts
 * @description Common GUI 셸의 사이드바 패널 열림/고정/너비 기억, 드래그 리사이저,
 *              모바일 가장자리 스와이프, 전역 키보드 단축키(M, F, /, ,, Esc LIFO)를 관리하는 커스텀 훅.
 */
import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { Axis } from './useAxis';
import type { RailSide } from '../types/settings';

export type ActivePage = 'db' | 'analysis' | 'info' | 'settings';
export type AnalysisTab = 'collection' | 'grass' | 'download';
export type HeaderDrawer = 'none' | 'filter' | 'settings';
export type RailPanelMode = 'default' | 'account';

export const PANEL_WIDTHS_KEY = 'homeshopping_panel_widths_v1';
export const PANEL_PINS_KEY = 'homeshopping_panel_pins_v1';

function readJsonRecord<T>(key: string): Record<string, T> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, T>) : {};
  } catch (err) {
    console.warn(`[storage] ${key} 읽기 실패:`, err);
    return {};
  }
}

function writeJsonRecord<T>(key: string, value: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[storage] ${key} 저장 실패:`, err);
  }
}

interface UseShellControlsParams {
  axis: Axis;
  railSide: RailSide;
  activePage: ActivePage;
  analysisTab: AnalysisTab;
  railPanelMode: RailPanelMode;
  headerDrawer: HeaderDrawer;
  setHeaderDrawer: (v: HeaderDrawer | ((prev: HeaderDrawer) => HeaderDrawer)) => void;
  dbSearchInputRef: RefObject<HTMLInputElement>;
  grassSearchInputRef: RefObject<HTMLInputElement>;
  onToast: (msg: string) => void;
}

export function useShellControls({
  axis,
  railSide,
  activePage,
  analysisTab,
  railPanelMode,
  headerDrawer,
  setHeaderDrawer,
  dbSearchInputRef,
  grassSearchInputRef,
  onToast,
}: UseShellControlsParams) {
  const [panelOpenWide, setPanelOpenWide] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [panelWidths, setPanelWidths] = useState<Record<string, number>>(() =>
    readJsonRecord<number>(PANEL_WIDTHS_KEY)
  );
  const [panelPins, setPanelPins] = useState<Record<string, boolean>>(() =>
    readJsonRecord<boolean>(PANEL_PINS_KEY)
  );
  const [resizingPanel, setResizingPanel] = useState<boolean>(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ x0: number; w0: number; right: boolean } | null>(null);

  const panelOpen = axis === 'mobile' ? drawerOpen : panelOpenWide;
  const setPanelOpen = useCallback(
    (v: boolean | ((prev: boolean) => boolean)) => {
      if (axis === 'mobile') {
        setDrawerOpen((prev) => (typeof v === 'function' ? v(prev) : v));
      } else {
        setPanelOpenWide((prev) => (typeof v === 'function' ? v(prev) : v));
      }
    },
    [axis]
  );

  // 레일 아이콘별 패널 키 (폭 · 고정 여부를 레일 아이콘마다 별도 기억)
  const panelKey =
    railPanelMode === 'account'
      ? 'account'
      : activePage === 'analysis'
        ? `analysis_${analysisTab}`
        : activePage;
  const isPanelPinned = Boolean(panelPins[panelKey]);
  const currentPanelWidth = panelWidths[panelKey];

  // 고정된 패널이 있는 레일로 진입 시 자동으로 펼침
  useEffect(() => {
    if (axis !== 'mobile' && isPanelPinned) {
      setPanelOpenWide(true);
    }
  }, [axis, panelKey, isPanelPinned]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [axis]);

  // 전역 키보드 단축키 (M, F, /, ,, Esc LIFO 닫기)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      if (e.key === 'Escape') {
        // LIFO 순서: 헤더 서랍 -> 고정해제 패널 / 모바일 서랍
        if (headerDrawer !== 'none') {
          e.preventDefault();
          setHeaderDrawer('none');
          return;
        }
        if (axis === 'mobile' && drawerOpen) {
          e.preventDefault();
          setDrawerOpen(false);
          return;
        }
        if (axis !== 'mobile' && panelOpenWide && !isPanelPinned) {
          e.preventDefault();
          setPanelOpenWide(false);
        }
        return;
      }

      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'm') {
        e.preventDefault();
        setPanelOpen((prev) => !prev);
      } else if (k === 'f') {
        if (activePage === 'db' || (activePage === 'analysis' && analysisTab === 'grass')) {
          e.preventDefault();
          setHeaderDrawer((prev) => (prev === 'filter' ? 'none' : 'filter'));
        }
      } else if (e.key === '/') {
        if (activePage === 'db' || (activePage === 'analysis' && analysisTab === 'grass')) {
          e.preventDefault();
          setHeaderDrawer('filter');
          window.setTimeout(() => {
            if (activePage === 'db') dbSearchInputRef.current?.focus();
            else grassSearchInputRef.current?.focus();
          }, 20);
        }
      } else if (e.key === ',') {
        if (activePage !== 'settings') {
          e.preventDefault();
          setHeaderDrawer((prev) => (prev === 'settings' ? 'none' : 'settings'));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    headerDrawer,
    axis,
    drawerOpen,
    panelOpenWide,
    isPanelPinned,
    activePage,
    analysisTab,
    setPanelOpen,
    setHeaderDrawer,
    dbSearchInputRef,
    grassSearchInputRef,
  ]);

  // 모바일 좌·우 가장자리 스와이프로 서랍 여닫기 (cg-shell.js bindEdgeSwipe 표준)
  useEffect(() => {
    let sw: { x0: number; y0: number; open: boolean; right: boolean } | null = null;
    const onStart = (e: TouchEvent) => {
      if (document.documentElement.clientWidth > 600 || e.touches.length !== 1) return;
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest("input,textarea,select,[contenteditable='true']")) return;
      const t = e.touches[0];
      const right = railSide === 'right';
      const open = drawerOpen;
      const vw = document.documentElement.clientWidth;
      const atEdge = right ? vw - t.clientX <= 24 : t.clientX <= 24;
      if (!open && !atEdge) return;
      sw = { x0: t.clientX, y0: t.clientY, open, right };
    };
    const onEnd = (e: TouchEvent) => {
      if (!sw) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - sw.x0;
      const dy = Math.abs(t.clientY - sw.y0);
      const { open, right } = sw;
      sw = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) < dy * 1.4) return;
      const inward = right ? dx < 0 : dx > 0;
      if (!open && inward) setDrawerOpen(true);
      else if (open && !inward) setDrawerOpen(false);
    };
    const onCancel = () => {
      sw = null;
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
    };
  }, [railSide, drawerOpen]);

  // 패널 고정 토글 (레일별 기억)
  const togglePanelPin = useCallback(() => {
    setPanelPins((prev) => {
      const nextPin = !prev[panelKey];
      const next = { ...prev, [panelKey]: nextPin };
      writeJsonRecord(PANEL_PINS_KEY, next);
      onToast(
        nextPin ? '서랍을 고정했습니다 (본문 밀어내기)' : '서랍 고정을 해제했습니다 (본문 덮기)'
      );
      return next;
    });
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  }, [panelKey, onToast]);

  // 패널 드래그 리사이저 (.cg-resizer)
  const handleResizerPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const panel = panelRef.current;
      if (!panel) return;
      dragRef.current = {
        x0: e.clientX,
        w0: panel.getBoundingClientRect().width,
        right: railSide === 'right',
      };
      setResizingPanel(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    [railSide]
  );

  const handleResizerPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !shellRef.current) return;
    const dx = e.clientX - drag.x0;
    const nextW = Math.max(180, Math.min(560, Math.round(drag.w0 + (drag.right ? -dx : dx))));
    shellRef.current.style.setProperty('--panel-w', `${nextW}px`);
  }, []);

  const handleResizerPointerEnd = useCallback(() => {
    if (!dragRef.current || !shellRef.current) return;
    dragRef.current = null;
    setResizingPanel(false);
    const w = parseInt(getComputedStyle(shellRef.current).getPropertyValue('--panel-w'), 10);
    if (w >= 180 && w <= 560) {
      setPanelWidths((prev) => {
        const next = { ...prev, [panelKey]: w };
        writeJsonRecord(PANEL_WIDTHS_KEY, next);
        return next;
      });
    }
    window.dispatchEvent(new Event('resize'));
  }, [panelKey]);

  const handleResizerDoubleClick = useCallback(() => {
    setPanelWidths((prev) => {
      const next = { ...prev };
      delete next[panelKey];
      writeJsonRecord(PANEL_WIDTHS_KEY, next);
      return next;
    });
    shellRef.current?.style.removeProperty('--panel-w');
    onToast('패널 너비를 기본값으로 되돌렸습니다');
    window.dispatchEvent(new Event('resize'));
  }, [panelKey, onToast]);

  const handleMainClick = useCallback(() => {
    if (axis !== 'mobile' && panelOpenWide && !isPanelPinned) {
      setPanelOpenWide(false);
    }
  }, [axis, panelOpenWide, isPanelPinned]);

  return {
    shellRef,
    panelRef,
    panelOpen,
    drawerOpen,
    setPanelOpen,
    setDrawerOpen,
    isPanelPinned,
    currentPanelWidth,
    resizingPanel,
    togglePanelPin,
    handleResizerPointerDown,
    handleResizerPointerMove,
    handleResizerPointerEnd,
    handleResizerDoubleClick,
    handleMainClick,
  };
}

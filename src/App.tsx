/**
 * @file App.tsx
 * @description 홈쇼핑 편성표 DB · 키워드 분석 · 수집데이터 · 다운로드 · 설정을 통합하는 최상위 셸 컴포넌트.
 *              Common GUI v0.8.0 레이아웃(아이콘 레일, 펼침 패널, 헤더 서랍, 본문)을 조율한다.
 */
import {
  Component,
  type CSSProperties,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BarChart3,
  Database,
  Filter,
  Info,
  Menu,
  Pin,
  RefreshCw,
  Settings,
  Share2,
  Tv,
  Undo2,
  User,
  X,
} from 'lucide-react';
import { CHANNELS } from './data/channels';
import { AnalysisView } from './components/AnalysisView';
import { AppSidebarContent } from './components/AppSidebarContent';
import {
  CollectionDataView,
  type CollectionSubView,
} from './components/CollectionDataView';
import { DownloadDataView, type DownloadSidebarSummary } from './components/DownloadDataView';
import { HeaderDrawers } from './components/HeaderDrawers';
import { type InfoSubView, InfoView } from './components/InfoView';
import { ScheduleDbView } from './components/ScheduleDbView';
import { SettingsView } from './components/SettingsView';
import { useAnalysisData } from './hooks/useAnalysisData';
import { useAxis } from './hooks/useAxis';
import {
  type ActivePage,
  type AnalysisTab,
  type HeaderDrawer,
  PANEL_PINS_KEY,
  PANEL_WIDTHS_KEY,
  type RailPanelMode,
  useShellControls,
} from './hooks/useShellControls';
import {
  type KeywordCategory,
  VISIBLE_KEYWORD_CATEGORIES,
  type VisibleKeywordCategory,
} from './types/keyword';
import type { ChannelDailySchedule, ScheduleIndex } from './types/schedule';
import {
  ACCENT_OPTIONS,
  type AccentId,
  type AppSettings,
  type CustomThemeColors,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_FILTER,
  DEFAULT_GRASS_DISPLAY,
  DEFAULT_SETTINGS,
  type FilterState,
  FONT_FAMILY_OPTIONS,
  type FontFamilyId,
  type GrassDisplaySettings,
  type RailSide,
  type SortOrder,
  THEME_OPTIONS,
  type ThemeId,
  type VisibleColumns,
} from './types/settings';
import { APP_VERSION_DISPLAY, BUILD_TAG } from './version';
import {
  type DataSourceMode,
  fetchChannelSchedule,
  fetchDataIndex,
  getDataBaseUrl,
  getPollIntervalMs,
} from './utils/dataSource';
import { downloadUrlAsFile } from './utils/exportData';
import { applyAppThemeSettings } from './utils/themeCore';
import { createVersionChecker } from './utils/versionSync';

const SETTINGS_STORAGE_KEY = 'homeshopping_settings_v1';

function countTotalDates(idx: ScheduleIndex | null): number {
  if (!idx?.channels) return 0;
  return Object.values(idx.channels).reduce(
    (sum, dates) => sum + (Array.isArray(dates) ? dates.length : 0),
    0
  );
}

/**
 * Common GUI v0.8.0 자가치유 오류 경계
 */
class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; resetKey: number }
> {
  state: { error: Error | null; resetKey: number } = { error: null, resetKey: 0 };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[HomeShopping ErrorBoundary]', error, info);
  }

  handleRetry = () => {
    this.setState((prev) => ({ error: null, resetKey: prev.resetKey + 1 }));
  };

  handleSelfHeal = () => {
    try {
      localStorage.removeItem(SETTINGS_STORAGE_KEY);
      localStorage.removeItem(PANEL_WIDTHS_KEY);
      localStorage.removeItem(PANEL_PINS_KEY);
    } catch (err) {
      console.warn('[ErrorBoundary] 설정 초기화 실패:', err);
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="prose-container" style={{ padding: '32px 20px' }}>
          <h2 className="page-heading" style={{ marginTop: 0 }}>
            문제가 생겼습니다
          </h2>
          <p className="page-lead">{this.state.error.message}</p>
          <div className="controls-group">
            <button type="button" className="ctrl-btn is-active" onClick={this.handleRetry}>
              다시 시도
            </button>
            <button type="button" className="ctrl-btn" onClick={this.handleSelfHeal}>
              설정 초기화 후 복구
            </button>
            <button type="button" className="ctrl-btn" onClick={() => window.location.reload()}>
              새로 고침
            </button>
          </div>
        </div>
      );
    }
    return (
      <div key={this.state.resetKey} style={{ display: 'contents' }}>
        {this.props.children}
      </div>
    );
  }
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings> & { fontSize?: string };

    const rawTheme = (parsed.theme as string) === 'stone' ? 'gray' : parsed.theme;
    const validTheme = THEME_OPTIONS.some((t) => t.id === rawTheme)
      ? (rawTheme as ThemeId)
      : DEFAULT_SETTINGS.theme;

    const rawCt = parsed.customTheme;
    const customTheme: CustomThemeColors = {
      bg: typeof rawCt?.bg === 'string' ? rawCt.bg : DEFAULT_CUSTOM_THEME.bg,
      fg: typeof rawCt?.fg === 'string' ? rawCt.fg : DEFAULT_CUSTOM_THEME.fg,
      accent: typeof rawCt?.accent === 'string' ? rawCt.accent : DEFAULT_CUSTOM_THEME.accent,
    };

    // 구버전 fontSize('small'|'normal'|'large') -> fontScale(0.7~1.6) 마이그레이션
    let fontScale = DEFAULT_SETTINGS.fontScale;
    if (typeof parsed.fontScale === 'number' && Number.isFinite(parsed.fontScale)) {
      fontScale = Math.max(0.7, Math.min(1.6, Math.round(parsed.fontScale * 10) / 10));
    } else if (parsed.fontSize === 'small') {
      fontScale = 0.9;
    } else if (parsed.fontSize === 'large') {
      fontScale = 1.1;
    }

    const fontFamily: FontFamilyId = FONT_FAMILY_OPTIONS.some((f) => f.id === parsed.fontFamily)
      ? (parsed.fontFamily as FontFamilyId)
      : DEFAULT_SETTINGS.fontFamily;

    const railSide: RailSide = parsed.railSide === 'right' ? 'right' : 'left';

    const accent: AccentId = ACCENT_OPTIONS.some((a) => a.id === parsed.accent)
      ? (parsed.accent as AccentId)
      : DEFAULT_SETTINGS.accent;

    const validSort: SortOrder =
      parsed.sortOrder === 'asc' || parsed.sortOrder === 'desc'
        ? parsed.sortOrder
        : DEFAULT_SETTINGS.sortOrder;

    const vc = parsed.visibleColumns;
    const visibleColumns: VisibleColumns = {
      time: typeof vc?.time === 'boolean' ? vc.time : true,
      host: typeof vc?.host === 'boolean' ? vc.host : true,
      price: typeof vc?.price === 'boolean' ? vc.price : true,
      brand: typeof vc?.brand === 'boolean' ? vc.brand : false,
      category: typeof vc?.category === 'boolean' ? vc.category : false,
      discount: typeof vc?.discount === 'boolean' ? vc.discount : false,
      benefits: typeof vc?.benefits === 'boolean' ? vc.benefits : false,
      productId: typeof vc?.productId === 'boolean' ? vc.productId : false,
    };

    const gd = parsed.grassDisplay;
    const grassDisplay: GrassDisplaySettings = {
      showDow: typeof gd?.showDow === 'boolean' ? gd.showDow : DEFAULT_GRASS_DISPLAY.showDow,
      showMonthUnit:
        typeof gd?.showMonthUnit === 'boolean'
          ? gd.showMonthUnit
          : DEFAULT_GRASS_DISPLAY.showMonthUnit,
      showToday:
        typeof gd?.showToday === 'boolean' ? gd.showToday : DEFAULT_GRASS_DISPLAY.showToday,
      showHolidays:
        typeof gd?.showHolidays === 'boolean'
          ? gd.showHolidays
          : DEFAULT_GRASS_DISPLAY.showHolidays,
      showHolidayChar:
        typeof gd?.showHolidayChar === 'boolean'
          ? gd.showHolidayChar
          : DEFAULT_GRASS_DISPLAY.showHolidayChar,
      holidayStyle:
        gd?.holidayStyle === 'square' || gd?.holidayStyle === 'bottom'
          ? gd.holidayStyle
          : DEFAULT_GRASS_DISPLAY.holidayStyle,
    };

    const rawOverrides = parsed.keywordOverrides;
    const keywordOverrides: Record<string, KeywordCategory> = {};
    if (rawOverrides && typeof rawOverrides === 'object') {
      for (const [k, v] of Object.entries(rawOverrides)) {
        if (v === 'product' || v === 'brand' || v === 'general' || v === 'excluded') {
          keywordOverrides[k] = v;
        }
      }
    }

    return {
      theme: validTheme,
      customTheme,
      fontScale,
      fontFamily,
      railSide,
      accent,
      sortOrder: validSort,
      visibleColumns,
      grassDisplay,
      keywordOverrides,
    };
  } catch (err) {
    console.warn('설정 읽기 실패, 기본값 사용:', err);
    return DEFAULT_SETTINGS;
  }
}

function loadFilterFromUrl(): FilterState {
  try {
    const params = new URLSearchParams(window.location.search);
    const minStr = params.get('min');
    const maxStr = params.get('max');
    const priceMin = minStr && Number.isFinite(Number(minStr)) ? Number(minStr) : null;
    const priceMax = maxStr && Number.isFinite(Number(maxStr)) ? Number(maxStr) : null;
    return {
      query: params.get('q') || '',
      onlyRepresentative: params.get('rep') === '1',
      priceMin,
      priceMax,
    };
  } catch (err) {
    console.warn('URL 필터 파싱 실패, 기본값 사용:', err);
    return DEFAULT_FILTER;
  }
}

export function App() {
  const [activePage, setActivePage] = useState<ActivePage>('analysis');
  const [prevPageBeforeSettings, setPrevPageBeforeSettings] = useState<ActivePage>('analysis');
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>('grass');
  const [collectionSubView, setCollectionSubView] = useState<CollectionSubView>('dashboard');
  const [infoSubView, setInfoSubView] = useState<InfoSubView>('qna');
  const [railPanelMode, setRailPanelMode] = useState<RailPanelMode>('default');
  const [activeChannelCode, setActiveChannelCode] = useState<string>(CHANNELS[0].code);

  const axis = useAxis();
  const [headerDrawer, setHeaderDrawer] = useState<HeaderDrawer>('none');
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [filter, setFilter] = useState<FilterState>(loadFilterFromUrl);
  const [analysisCategories, setAnalysisCategories] = useState<VisibleKeywordCategory[]>([
    'product',
    'brand',
    'general',
  ]);
  const [analysisKeywordQuery, setAnalysisKeywordQuery] = useState<string>('');
  const [downloadSummary, setDownloadSummary] = useState<DownloadSidebarSummary | null>(null);
  const [downloadingMeta, setDownloadingMeta] = useState<string | null>(null);
  const [toast, setToast] = useState<string>('');
  const [updateBanner, setUpdateBanner] = useState<{
    remote: string;
    reloadNow: () => void;
  } | null>(null);

  // 누적 JSON 인덱스 및 선택 일자 데이터
  const [scheduleIndex, setScheduleIndex] = useState<ScheduleIndex | null>(null);
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>('local');
  const [refreshingIndex, setRefreshingIndex] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [scheduleData, setScheduleData] = useState<ChannelDailySchedule | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const prevIndexRef = useRef<ScheduleIndex | null>(null);
  const dbSearchInputRef = useRef<HTMLInputElement | null>(null);
  const grassSearchInputRef = useRef<HTMLInputElement | null>(null);
  const versionCheckerRef = useRef<ReturnType<typeof createVersionChecker> | null>(null);

  const showToast = useCallback((msg: string) => setToast(msg), []);

  const shell = useShellControls({
    axis,
    railSide: settings.railSide,
    activePage,
    analysisTab,
    railPanelMode,
    headerDrawer,
    setHeaderDrawer,
    dbSearchInputRef,
    grassSearchInputRef,
    onToast: showToast,
  });

  const activeChannel = CHANNELS.find((c) => c.code === activeChannelCode) || CHANNELS[0];
  const hasActiveFilter =
    activePage === 'db'
      ? Boolean(
          filter.query.trim() ||
            filter.onlyRepresentative ||
            filter.priceMin !== null ||
            filter.priceMax !== null
        )
      : activePage === 'analysis' && analysisTab === 'grass'
        ? Boolean(
            analysisKeywordQuery.trim() ||
              analysisCategories.length < VISIBLE_KEYWORD_CATEGORIES.length
          )
        : false;

  // 키워드 분석 / 수집데이터 검색 그래프 / 설정 페이지 공용 누적 데이터 및 다중 잔디그래프 상태
  const analysis = useAnalysisData({
    enabled:
      (activePage === 'analysis' && (analysisTab === 'grass' || analysisTab === 'collection')) ||
      activePage === 'settings',
    computeKeywords:
      (activePage === 'analysis' && analysisTab === 'grass') || activePage === 'settings',
    scheduleIndex,
    dataSourceMode,
    keywordOverrides: settings.keywordOverrides,
  });

  // 수집데이터 사이드바 요약 지표
  const collectionOverview = useMemo(() => {
    if (!scheduleIndex) return { totalFiles: 0, totalItems: 0, totalBytes: 0 };
    let totalFiles = 0;
    let totalItems = 0;
    let totalBytes = 0;
    for (const ch of CHANNELS) {
      const dates = scheduleIndex.channels?.[ch.code] || [];
      totalFiles += dates.length;
      for (const d of dates) {
        totalItems += scheduleIndex.counts?.[ch.code]?.[d] ?? 0;
        totalBytes += scheduleIndex.sizes?.[ch.code]?.[d] ?? 0;
      }
    }
    return { totalFiles, totalItems, totalBytes };
  }, [scheduleIndex]);

  const channelDates = scheduleIndex?.channels?.[activeChannel.code]
    ? [...scheduleIndex.channels[activeChannel.code]].sort((a, b) => b.localeCompare(a))
    : [];

  const { dataMinPrice, dataMaxPrice } = useMemo(() => {
    const prices = (scheduleData?.items || [])
      .map((it) => it.benefit_price ?? it.sale_price ?? it.normal_price)
      .filter((p): p is number => typeof p === 'number' && p > 0);
    if (prices.length === 0) return { dataMinPrice: 0, dataMaxPrice: 1000000 };
    return {
      dataMinPrice: Math.min(...prices),
      dataMaxPrice: Math.max(...prices),
    };
  }, [scheduleData]);

  // 테마 12종 · 사용자 테마 대비 · 글자 크기 · 글꼴 · 강조색 · theme-color 적용 및 저장
  useEffect(() => {
    applyAppThemeSettings(settings);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (err) {
      console.warn('설정 저장 실패:', err);
    }
  }, [settings]);

  // system 테마일 때 OS 다크모드 변경 즉시 반영
  useEffect(() => {
    if (settings.theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyAppThemeSettings(settings);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [settings]);

  // 최신 버전 유휴 자동 동기화 + 수동 확인 초기화
  useEffect(() => {
    const checker = createVersionChecker({
      appId: 'homeshopping',
      localVersion: BUILD_TAG,
      isIdle: () => {
        const activeTag = document.activeElement?.tagName;
        return activeTag !== 'INPUT' && activeTag !== 'TEXTAREA' && activeTag !== 'SELECT';
      },
      onToast: showToast,
      onFallbackBanner: (remote, reloadNow) => setUpdateBanner({ remote, reloadNow }),
    });
    versionCheckerRef.current = checker;
    checker.start();
    return () => {
      checker.stop();
      versionCheckerRef.current = null;
    };
  }, [showToast]);

  // 필터 상태를 URL 쿼리에 동기화
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (filter.query.trim()) url.searchParams.set('q', filter.query.trim());
      else url.searchParams.delete('q');
      if (filter.onlyRepresentative) url.searchParams.set('rep', '1');
      else url.searchParams.delete('rep');
      if (filter.priceMin !== null) url.searchParams.set('min', String(filter.priceMin));
      else url.searchParams.delete('min');
      if (filter.priceMax !== null) url.searchParams.set('max', String(filter.priceMax));
      else url.searchParams.delete('max');
      window.history.replaceState(null, '', url.toString());
    } catch (err) {
      console.warn('필터 주소 반영 실패:', err);
    }
  }, [filter]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 1600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // 1. 인덱스 로드 + 실시간 자동 폴링
  const syncIndex = useCallback(
    async (opts?: { manual?: boolean }) => {
      if (opts?.manual) setRefreshingIndex(true);
      try {
        const { index: nextIndex, mode } = await fetchDataIndex();
        setDataSourceMode(mode);
        setLoadError(null);

        const prev = prevIndexRef.current;
        const prevTotal = countTotalDates(prev);
        const nextTotal = countTotalDates(nextIndex);
        const changed =
          !prev || prev.updated_at !== nextIndex.updated_at || prevTotal !== nextTotal;

        if (changed) {
          prevIndexRef.current = nextIndex;
          setScheduleIndex(nextIndex);
          if (prev && nextTotal > prevTotal) {
            showToast(`새 수집 데이터 반영 (+${nextTotal - prevTotal}일)`);
          } else if (opts?.manual) {
            showToast('최신 데이터로 갱신했습니다');
          }
        } else if (opts?.manual) {
          showToast('이미 최신 데이터입니다');
        }
      } catch (err) {
        console.error('인덱스 로드 오류:', err);
        if (!prevIndexRef.current) {
          setLoadError('수집 데이터 인덱스를 불러오지 못했습니다.');
        } else if (opts?.manual) {
          showToast('데이터 새로고침에 실패했습니다');
        }
      } finally {
        if (opts?.manual) setRefreshingIndex(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void syncIndex();
  }, [syncIndex]);

  useEffect(() => {
    const intervalMs = getPollIntervalMs(dataSourceMode);
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void syncIndex();
    }, intervalMs);

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void syncIndex();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [dataSourceMode, syncIndex]);

  // 2. 채널 탭 변경 시 최신 날짜 자동 선택
  useEffect(() => {
    if (!scheduleIndex) return;
    const dates = [...(scheduleIndex.channels[activeChannel.code] || [])].sort((a, b) =>
      b.localeCompare(a)
    );
    if (dates.length === 0) {
      setSelectedDate(null);
      setScheduleData(null);
    } else if (!selectedDate || !dates.includes(selectedDate)) {
      setSelectedDate(dates[0]);
    }
  }, [scheduleIndex, activeChannel.code, selectedDate]);

  const selectedDateCount = selectedDate
    ? (scheduleIndex?.counts?.[activeChannel.code]?.[selectedDate] ?? 0)
    : 0;

  // 3. 선택된 채널 + 날짜의 누적 JSON 로드
  useEffect(() => {
    if (activePage !== 'db' || !selectedDate) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    const cacheKey = `${BUILD_TAG}-${selectedDateCount}`;
    fetchChannelSchedule(activeChannel.code, selectedDate, dataSourceMode, cacheKey)
      .then((data) => {
        if (!cancelled) {
          setScheduleData(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('편성표 JSON 로드 오류:', err);
        if (!cancelled) {
          setScheduleData(null);
          setLoadError('해당 날짜의 편성표 데이터를 불러오지 못했습니다.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activePage, activeChannel.code, selectedDate, dataSourceMode, selectedDateCount]);

  const handleChangeTheme = (themeId: ThemeId) => {
    setSettings((prev) => ({ ...prev, theme: themeId }));
    const label = THEME_OPTIONS.find((t) => t.id === themeId)?.label || themeId;
    if (themeId === 'custom' && activePage !== 'settings') {
      showToast('테마: 사용자 · 세 색은 전체 설정에서 고칩니다');
    } else {
      showToast(`테마: ${label}`);
    }
  };

  const handleChangeCustomTheme = (customTheme: CustomThemeColors) => {
    setSettings((prev) => ({ ...prev, customTheme }));
  };

  const handleChangeFontScale = (fontScale: number) => {
    setSettings((prev) => ({ ...prev, fontScale }));
  };

  const handleChangeFontFamily = (fontFamily: FontFamilyId) => {
    setSettings((prev) => ({ ...prev, fontFamily }));
  };

  const handleChangeRailSide = (railSide: RailSide) => {
    setSettings((prev) => ({ ...prev, railSide }));
    showToast(railSide === 'right' ? '레일 위치: 오른쪽' : '레일 위치: 왼쪽');
  };

  const handleChangeAccent = (accent: AccentId) => {
    setSettings((prev) => ({ ...prev, accent }));
  };

  const handleChangeGrassDisplay = (patch: Partial<GrassDisplaySettings>) => {
    setSettings((prev) => ({
      ...prev,
      grassDisplay: { ...prev.grassDisplay, ...patch },
    }));
  };

  const handleChangeKeywordCategory = (word: string, category: KeywordCategory) => {
    const trimmed = word.trim();
    if (!trimmed) return;
    setSettings((prev) => ({
      ...prev,
      keywordOverrides: {
        ...prev.keywordOverrides,
        [trimmed]: category,
      },
    }));
    const label =
      category === 'product'
        ? '상품'
        : category === 'brand'
          ? '브랜드'
          : category === 'general'
            ? '일반 단어'
            : '제외';
    showToast(`'${trimmed}' → ${label}`);
  };

  const handleResetKeywordOverrides = () => {
    setSettings((prev) => ({ ...prev, keywordOverrides: {} }));
    showToast('키워드 분류를 AI 기본값으로 되돌렸습니다');
  };

  const toggleAnalysisCategory = (cat: VisibleKeywordCategory) => {
    setAnalysisCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleResetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
    showToast('설정을 기본값으로 되돌렸습니다');
  };

  const toggleColumn = (key: keyof VisibleColumns) => {
    setSettings((prev) => ({
      ...prev,
      visibleColumns: {
        ...prev.visibleColumns,
        [key]: !prev.visibleColumns[key],
      },
    }));
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('주소를 복사했습니다');
    } catch (err) {
      console.warn('주소 복사 실패:', err);
      showToast('주소 복사에 실패했습니다');
    }
  };

  const handleDownloadMetaFile = async (fileName: 'index.json' | 'crawl-history.json') => {
    if (downloadingMeta === fileName) return;
    setDownloadingMeta(fileName);
    try {
      const url = `${getDataBaseUrl(dataSourceMode)}/${fileName}`;
      await downloadUrlAsFile(url, fileName);
      showToast(`다운로드 완료: ${fileName}`);
    } catch (err) {
      console.error(`${fileName} 다운로드 오류:`, err);
      showToast(`${fileName} 다운로드에 실패했습니다`);
    } finally {
      setDownloadingMeta((curr) => (curr === fileName ? null : curr));
    }
  };

  const handleSelectChannelTab = (code: string) => {
    setRailPanelMode('default');
    setActivePage('db');
    setActiveChannelCode(code);
  };

  const handleOpenScheduleFromCollection = (channelCode: string, dateStr: string) => {
    setRailPanelMode('default');
    setActiveChannelCode(channelCode);
    setSelectedDate(dateStr);
    setActivePage('db');
  };

  const toggleDrawer = (target: HeaderDrawer) => {
    setHeaderDrawer((prev) => (prev === target ? 'none' : target));
  };

  const openFullSettings = () => {
    setHeaderDrawer('none');
    setRailPanelMode('default');
    if (activePage !== 'settings') {
      setPrevPageBeforeSettings(activePage);
    }
    setActivePage('settings');
  };

  const handleReturnFromSettings = () => {
    setHeaderDrawer('none');
    setRailPanelMode('default');
    setActivePage(prevPageBeforeSettings === 'settings' ? 'analysis' : prevPageBeforeSettings);
  };

  const handleRailHomeClick = () => {
    setHeaderDrawer('none');
    setRailPanelMode('default');
    setActivePage('analysis');
    setAnalysisTab('grass');
  };

  const handleRailMenuClick = (target: 'db' | 'analysis') => {
    setHeaderDrawer('none');
    if (railPanelMode === 'default' && activePage === target) {
      shell.setPanelOpen((prev) => !prev);
      return;
    }
    setRailPanelMode('default');
    setActivePage(target);
    shell.setPanelOpen(true);
  };

  const handleRailInfoClick = () => {
    setHeaderDrawer('none');
    if (railPanelMode === 'default' && activePage === 'info') {
      shell.setPanelOpen((prev) => !prev);
      return;
    }
    setRailPanelMode('default');
    setInfoSubView('qna');
    setActivePage('info');
    shell.setPanelOpen(true);
  };

  const handleRailAccountClick = () => {
    setHeaderDrawer('none');
    if (railPanelMode === 'account' && shell.panelOpen) {
      shell.setPanelOpen(false);
      setRailPanelMode('default');
      return;
    }
    setRailPanelMode('account');
    shell.setPanelOpen(true);
  };

  const panelTitle =
    railPanelMode === 'account'
      ? '계정 · 문의'
      : activePage === 'info'
        ? '서비스 정보'
        : activePage === 'settings'
          ? '전체 설정'
          : activePage === 'analysis'
            ? analysisTab === 'collection'
              ? '수집 데이터'
              : analysisTab === 'download'
                ? '데이터 다운로드'
                : '키워드 분석'
            : `${activeChannel.name} 날짜 목록`;

  const headerTitle =
    activePage === 'settings'
      ? '전체 설정'
      : activePage === 'info'
        ? infoSubView === 'qna'
          ? 'QnA'
          : infoSubView === 'opensource'
            ? '사용된 오픈소스'
            : infoSubView === 'help'
              ? '도움말'
              : '사이트 소개'
        : '홈쇼핑 DB';

  const shellStyle = shell.currentPanelWidth
    ? ({ '--panel-w': `${shell.currentPanelWidth}px` } as CSSProperties)
    : undefined;

  return (
    <ErrorBoundary>
      <div
        ref={shell.shellRef}
        className="app-shell cg-shell"
        style={shellStyle}
        data-side={settings.railSide}
        data-panel={axis === 'mobile' || shell.panelOpen ? 'open' : undefined}
        data-panel-pin={shell.isPanelPinned ? 'true' : undefined}
        data-drawer={axis === 'mobile' && shell.drawerOpen ? 'open' : undefined}
      >
        <aside className="cg-sidebar">
          {/* 아이콘 레일: 위쪽(홈 · DB · 분석) / 아래쪽(설정 · 계정/문의 · 정보) */}
          <nav className="app-rail cg-rail" aria-label="주 메뉴 레일">
            <div className="rail-group cg-rail-group">
              <button
                type="button"
                className="rail-btn cg-rail-btn rail-home-btn"
                aria-label="홈쇼핑 DB 홈"
                title="홈쇼핑 DB 홈"
                onClick={handleRailHomeClick}
              >
                <Tv size={20} />
              </button>
              <button
                type="button"
                className={`rail-btn cg-rail-btn ${railPanelMode === 'default' && activePage === 'db' ? 'is-active' : ''}`}
                aria-label="홈쇼핑 편성표 DB"
                title="홈쇼핑 편성표 DB"
                aria-pressed={railPanelMode === 'default' && activePage === 'db'}
                onClick={() => handleRailMenuClick('db')}
              >
                <Database size={20} />
              </button>
              <button
                type="button"
                className={`rail-btn cg-rail-btn ${railPanelMode === 'default' && activePage === 'analysis' ? 'is-active' : ''}`}
                aria-label="키워드 분석"
                title="키워드 분석 · 수집데이터 · 다운로드"
                aria-pressed={railPanelMode === 'default' && activePage === 'analysis'}
                onClick={() => handleRailMenuClick('analysis')}
              >
                <BarChart3 size={20} />
              </button>
            </div>
            <div className="rail-group cg-rail-group">
              <button
                type="button"
                className={`rail-btn cg-rail-btn ${activePage === 'settings' ? 'is-active' : ''}`}
                aria-label="전체 설정"
                title="전체 설정"
                aria-pressed={activePage === 'settings'}
                aria-current={activePage === 'settings' ? 'page' : undefined}
                onClick={openFullSettings}
              >
                <Settings size={20} />
              </button>
              <button
                type="button"
                className={`rail-btn cg-rail-btn ${railPanelMode === 'account' ? 'is-active' : ''}`}
                aria-label="계정 · 문의"
                title="계정 · 문의"
                aria-pressed={railPanelMode === 'account'}
                onClick={handleRailAccountClick}
              >
                <User size={20} />
              </button>
              <button
                type="button"
                data-act="info"
                className={`rail-btn cg-rail-btn ${railPanelMode === 'default' && activePage === 'info' ? 'is-active' : ''}`}
                aria-label="서비스 정보 · 도움말"
                title="서비스 정보 · QnA · 오픈소스"
                aria-pressed={railPanelMode === 'default' && activePage === 'info'}
                onClick={handleRailInfoClick}
              >
                <Info size={20} />
              </button>
            </div>
          </nav>

          {/* 펼침 패널 (기본 폭 240px · 레일별 드래그 조절 & 고정 기억) */}
          <section ref={shell.panelRef} className="app-panel cg-panel" aria-label="사이드바 패널">
            <div className="panel-head cg-panel-head">
              <h2 className="panel-title">{panelTitle}</h2>
              <div className="cg-panel-actions">
                <button
                  type="button"
                  className="cg-icon-btn cg-panel-pin"
                  aria-pressed={shell.isPanelPinned}
                  title={
                    shell.isPanelPinned
                      ? '서랍 고정 해제 (본문 덮기)'
                      : '서랍 고정 (본문 밀어내기)'
                  }
                  aria-label={
                    shell.isPanelPinned
                      ? '서랍 고정 해제 (본문 덮기)'
                      : '서랍 고정 (본문 밀어내기)'
                  }
                  onClick={shell.togglePanelPin}
                >
                  <Pin size={15} />
                </button>
                <button
                  type="button"
                  className="cg-icon-btn"
                  aria-label="패널 닫기"
                  title="패널 닫기"
                  onClick={() => shell.setPanelOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="panel-body cg-panel-body">
              <AppSidebarContent
                railPanelMode={railPanelMode}
                activePage={activePage}
                analysisTab={analysisTab}
                axis={axis}
                onCloseMobileDrawer={() => shell.setDrawerOpen(false)}
                activeChannelCode={activeChannel.code}
                channelDates={channelDates}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                scheduleIndex={scheduleIndex}
                dataSourceMode={dataSourceMode}
                refreshingIndex={refreshingIndex}
                onManualRefresh={() => void syncIndex({ manual: true })}
                collectionSubView={collectionSubView}
                onSelectCollectionSubView={setCollectionSubView}
                collectionOverview={collectionOverview}
                onOpenScheduleFromCollection={handleOpenScheduleFromCollection}
                downloadSummary={downloadSummary}
                downloadingMeta={downloadingMeta}
                onDownloadMetaFile={(fileName) => void handleDownloadMetaFile(fileName)}
                analysisLoading={analysis.loading}
                analysisCategories={analysisCategories}
                analysisKeywordQuery={analysisKeywordQuery}
                rankingsByCategory={analysis.rankingsByCategory}
                activeGraph={analysis.activeGraph}
                onKeywordClick={analysis.handleKeywordClick}
                onAddCustomKeyword={analysis.handleAddCustomKeyword}
                infoSubView={infoSubView}
                onSelectInfoSubView={setInfoSubView}
              />
            </div>

            {/* 패널 하단 버전 표시: 클릭 시 수동 최신 버전 확인 + 캐시 정리 */}
            <div className="panel-foot cg-panel-foot">
              <button
                type="button"
                className="panel-version-btn"
                title="클릭하여 최신 버전 확인 및 캐시 갱신"
                onClick={() => void versionCheckerRef.current?.checkManual()}
              >
                <span>{APP_VERSION_DISPLAY}</span>
                <RefreshCw size={11} aria-hidden="true" />
              </button>
            </div>

            {/* 드래그 패널 리사이저 (.cg-resizer) */}
            <div
              className={`cg-resizer ${shell.resizingPanel ? 'is-dragging' : ''}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="패널 너비 조절 (더블클릭 시 기본값 복원)"
              title="드래그해 너비 조절 · 더블클릭 기본값"
              onPointerDown={shell.handleResizerPointerDown}
              onPointerMove={shell.handleResizerPointerMove}
              onPointerUp={shell.handleResizerPointerEnd}
              onPointerCancel={shell.handleResizerPointerEnd}
              onDoubleClick={shell.handleResizerDoubleClick}
            />
          </section>
        </aside>

        {/* 모바일 서랍 덮개 */}
        <div
          className="cg-backdrop"
          onClick={() => shell.setDrawerOpen(false)}
          aria-hidden="true"
        />

        {/* 우측 헤더 + 헤더 서랍(필터/설정) + 본문 */}
        <div className="app-body cg-column">
          <header className="app-header cg-header">
            <button
              type="button"
              className="cg-icon-btn cg-menu-btn"
              aria-label="메뉴 서랍 열기"
              title="메뉴 서랍 열기"
              onClick={() => shell.setPanelOpen((prev) => !prev)}
            >
              <Menu size={18} />
            </button>
            <span className="header-title cg-title">{headerTitle}</span>

            {/* 헤더 가운데 탭 (.cg-header-mid) */}
            <div className="cg-header-mid">
              {activePage === 'analysis' ? (
                <div className="header-tabs" role="tablist" aria-label="분석 하위 탭">
                  <button
                    type="button"
                    role="tab"
                    className="app-tab"
                    aria-selected={analysisTab === 'collection'}
                    onClick={() => {
                      setHeaderDrawer('none');
                      setRailPanelMode('default');
                      setAnalysisTab('collection');
                    }}
                  >
                    수집데이터
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="app-tab"
                    aria-selected={analysisTab === 'grass'}
                    onClick={() => {
                      setHeaderDrawer('none');
                      setRailPanelMode('default');
                      setAnalysisTab('grass');
                    }}
                  >
                    잔디 그래프
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="app-tab"
                    aria-selected={analysisTab === 'download'}
                    onClick={() => {
                      setHeaderDrawer('none');
                      setRailPanelMode('default');
                      setAnalysisTab('download');
                    }}
                  >
                    다운로드
                  </button>
                </div>
              ) : activePage === 'db' ? (
                <div className="header-tabs" role="tablist" aria-label="홈쇼핑 채널 탭">
                  {CHANNELS.map((ch) => {
                    const isSelected = activeChannel.code === ch.code;
                    return (
                      <button
                        key={ch.code}
                        type="button"
                        role="tab"
                        className={`app-tab ${ch.group === 'specialized' ? 'app-tab-color2' : ''}`}
                        aria-selected={isSelected}
                        onClick={() => handleSelectChannelTab(ch.code)}
                      >
                        {ch.name}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {/* 헤더 오른쪽 시스템 아이콘 (.cg-header-end) */}
            <div className="header-right cg-header-end">
              {activePage === 'settings' ? (
                <button
                  type="button"
                  data-act="settings-back"
                  className="cg-icon-btn settings-back-btn"
                  aria-label="이전 화면으로 돌아가기"
                  title="이전 화면으로 돌아가기"
                  onClick={handleReturnFromSettings}
                >
                  <Undo2 size={18} />
                </button>
              ) : (
                <>
                  {(activePage === 'db' ||
                    (activePage === 'analysis' && analysisTab === 'grass')) && (
                    <button
                      type="button"
                      className={`cg-icon-btn ${headerDrawer === 'filter' ? 'is-open' : ''}`}
                      aria-label="검색 및 필터"
                      title="검색 및 필터 (F)"
                      aria-pressed={headerDrawer === 'filter'}
                      aria-expanded={headerDrawer === 'filter'}
                      onClick={() => toggleDrawer('filter')}
                    >
                      <Filter size={17} />
                      {hasActiveFilter && (
                        <span className="filter-dot" aria-label="필터 적용 중" />
                      )}
                    </button>
                  )}
                  {/* share-opt-in: 필터 URL 쿼리를 공유할 수 있는 DB 화면에서만 노출 */}
                  {activePage === 'db' && (
                    <button
                      type="button"
                      className="cg-icon-btn"
                      aria-label="페이지 주소 복사"
                      title="현재 필터 주소 공유"
                      onClick={handleShare}
                    >
                      <Share2 size={17} />
                    </button>
                  )}
                  <button
                    type="button"
                    data-act="settings"
                    className={`cg-icon-btn ${headerDrawer === 'settings' ? 'is-open' : ''}`}
                    aria-label="화면별 설정"
                    title="화면별 설정 (,)"
                    aria-pressed={headerDrawer === 'settings'}
                    aria-expanded={headerDrawer === 'settings'}
                    onClick={() => toggleDrawer('settings')}
                  >
                    <Settings size={17} />
                  </button>
                </>
              )}
            </div>
          </header>

          {/* 헤더 서랍 (DB 필터 · 잔디 필터 · 화면별 설정) */}
          <HeaderDrawers
            headerDrawer={headerDrawer}
            activePage={activePage}
            analysisTab={analysisTab}
            filter={filter}
            setFilter={setFilter}
            dataMinPrice={dataMinPrice}
            dataMaxPrice={dataMaxPrice}
            dbSearchInputRef={dbSearchInputRef}
            analysisCategories={analysisCategories}
            setAnalysisCategories={setAnalysisCategories}
            toggleAnalysisCategory={toggleAnalysisCategory}
            analysisKeywordQuery={analysisKeywordQuery}
            setAnalysisKeywordQuery={setAnalysisKeywordQuery}
            grassSearchInputRef={grassSearchInputRef}
            settings={settings}
            onChangeSortOrder={(sortOrder) => setSettings((prev) => ({ ...prev, sortOrder }))}
            onToggleColumn={toggleColumn}
            onChangeGrassDisplay={handleChangeGrassDisplay}
            onChangeTheme={handleChangeTheme}
            onOpenFullSettings={openFullSettings}
          />

          {/* 표준 토스트 (.cg-toast) */}
          <div
            className="cg-toast"
            role="status"
            aria-live="polite"
            data-show={toast ? '' : undefined}
          >
            {toast}
          </div>

          <main className="app-main cg-main" onClick={shell.handleMainClick}>
            <ErrorBoundary>
              {activePage === 'db' && (
                <ScheduleDbView
                  channel={activeChannel}
                  schedule={scheduleData}
                  loading={loading}
                  error={loadError}
                  filter={filter}
                  sortOrder={settings.sortOrder}
                  visibleColumns={settings.visibleColumns}
                  onChangeFilter={(patch) => setFilter((prev) => ({ ...prev, ...patch }))}
                  onToggleSortOrder={() =>
                    setSettings((prev) => ({
                      ...prev,
                      sortOrder: prev.sortOrder === 'asc' ? 'desc' : 'asc',
                    }))
                  }
                  onResetFilter={() => setFilter(DEFAULT_FILTER)}
                />
              )}
              {activePage === 'analysis' && analysisTab === 'collection' && (
                <CollectionDataView
                  subView={collectionSubView}
                  scheduleIndex={scheduleIndex}
                  dataSourceMode={dataSourceMode}
                  analysisRecords={analysis.records}
                  analysisLoading={analysis.loading}
                  refreshingIndex={refreshingIndex}
                  onManualRefresh={() => void syncIndex({ manual: true })}
                  onOpenScheduleInDb={handleOpenScheduleFromCollection}
                  onToast={showToast}
                />
              )}
              {activePage === 'analysis' && analysisTab === 'download' && (
                <DownloadDataView
                  scheduleIndex={scheduleIndex}
                  dataSourceMode={dataSourceMode}
                  onToast={showToast}
                  onSummaryChange={setDownloadSummary}
                />
              )}
              {activePage === 'analysis' && analysisTab === 'grass' && (
                <AnalysisView
                  axis={axis}
                  totalRecordCount={analysis.totalRecordCount}
                  scopedRecords={analysis.scopedRecords}
                  summary={analysis.summary}
                  loading={analysis.loading}
                  detailLoading={analysis.detailLoading}
                  channelFilter={analysis.channelFilter}
                  onChangeChannelFilter={analysis.setChannelFilter}
                  graphs={analysis.graphs}
                  activeGraphId={analysis.activeGraphId}
                  grassDisplay={settings.grassDisplay}
                  selectedCategories={analysisCategories}
                  keywordQuery={analysisKeywordQuery}
                  onToggleCategory={toggleAnalysisCategory}
                  onClearKeywordQuery={() => setAnalysisKeywordQuery('')}
                  onResetAnalysisFilter={() => {
                    setAnalysisCategories(['product', 'brand', 'general']);
                    setAnalysisKeywordQuery('');
                  }}
                  onSelectGraph={analysis.setActiveGraphId}
                  onAddGraph={analysis.handleAddGraph}
                  onRemoveGraph={analysis.handleRemoveGraph}
                  onRemoveGraphKeyword={analysis.handleRemoveGraphKeyword}
                  onClearGraphKeywords={analysis.handleClearGraphKeywords}
                  onSelectDay={analysis.handleSelectDay}
                />
              )}
              {activePage === 'info' && (
                <InfoView
                  subView={infoSubView}
                  dataSourceMode={dataSourceMode}
                  indexUpdatedAt={scheduleIndex?.updated_at ?? null}
                  onCheckVersionManual={() => void versionCheckerRef.current?.checkManual()}
                />
              )}
              {activePage === 'settings' && (
                <SettingsView
                  settings={settings}
                  rankedKeywords={analysis.allRankedKeywords}
                  keywordsLoading={analysis.loading}
                  onChangeTheme={handleChangeTheme}
                  onChangeCustomTheme={handleChangeCustomTheme}
                  onChangeFontScale={handleChangeFontScale}
                  onChangeFontFamily={handleChangeFontFamily}
                  onChangeRailSide={handleChangeRailSide}
                  onChangeAccent={handleChangeAccent}
                  onChangeGrassDisplay={handleChangeGrassDisplay}
                  onChangeSortOrder={(sortOrder) =>
                    setSettings((prev) => ({ ...prev, sortOrder }))
                  }
                  onToggleColumn={toggleColumn}
                  onChangeKeywordCategory={handleChangeKeywordCategory}
                  onResetKeywordOverrides={handleResetKeywordOverrides}
                  onResetSettings={handleResetSettings}
                />
              )}
            </ErrorBoundary>
          </main>

          {/* 최신 버전 폴백 배너 */}
          {updateBanner && (
            <div className="update-fallback-banner" role="status">
              <span>새 버전({updateBanner.remote})이 있습니다</span>
              <button type="button" className="ctrl-btn is-active" onClick={updateBanner.reloadNow}>
                새로 고침
              </button>
              <button
                type="button"
                className="cg-icon-btn"
                aria-label="배너 닫기"
                onClick={() => setUpdateBanner(null)}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}

export default App;

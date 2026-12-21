import { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Database,
  Download,
  FileSpreadsheet,
  Filter,
  Info,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Search,
  Settings,
  Share2,
  X,
} from 'lucide-react';
import { CHANNELS } from './data/channels';
import { AnalysisSidebar } from './components/AnalysisSidebar';
import { AnalysisView } from './components/AnalysisView';
import {
  CollectionDataView,
  type CollectionSubView,
  formatBytes,
} from './components/CollectionDataView';
import { InfoView } from './components/InfoView';
import { PriceRangeSlider } from './components/PriceRangeSlider';
import { ScheduleDbView } from './components/ScheduleDbView';
import { SettingsView } from './components/SettingsView';
import { useAnalysisData } from './hooks/useAnalysisData';
import { useAxis } from './hooks/useAxis';
import {
  type KeywordCategory,
  VISIBLE_KEYWORD_CATEGORIES,
  type VisibleKeywordCategory,
} from './types/keyword';
import type { ChannelDailySchedule, ScheduleIndex } from './types/schedule';
import {
  type AppSettings,
  COLUMN_OPTIONS,
  DEFAULT_FILTER,
  DEFAULT_SETTINGS,
  type FilterState,
  type FontSizeId,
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

function countTotalDates(idx: ScheduleIndex | null): number {
  if (!idx?.channels) return 0;
  return Object.values(idx.channels).reduce((sum, dates) => sum + (Array.isArray(dates) ? dates.length : 0), 0);
}

type ActivePage = 'db' | 'analysis' | 'info' | 'settings';
type AnalysisTab = 'collection' | 'grass';
type HeaderDrawer = 'none' | 'filter' | 'settings';

const SETTINGS_STORAGE_KEY = 'homeshopping_settings_v1';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[HomeShopping ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="prose-container" style={{ padding: '32px 20px' }}>
          <h1 className="page-heading">문제가 생겼습니다</h1>
          <p className="page-lead">{this.state.error.message}</p>
          <button
            type="button"
            className="ctrl-btn is-active"
            onClick={() => window.location.reload()}
          >
            새로 고침
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    // 구버전 'stone' -> tokens.css 표준 'gray' 마이그레이션
    const rawTheme = (parsed.theme as string) === 'stone' ? 'gray' : parsed.theme;
    const validTheme = THEME_OPTIONS.some((t) => t.id === rawTheme)
      ? (rawTheme as ThemeId)
      : DEFAULT_SETTINGS.theme;
    const validFont: FontSizeId =
      parsed.fontSize === 'small' || parsed.fontSize === 'normal' || parsed.fontSize === 'large'
        ? parsed.fontSize
        : DEFAULT_SETTINGS.fontSize;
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
      fontSize: validFont,
      sortOrder: validSort,
      visibleColumns,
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
  } catch {
    return DEFAULT_FILTER;
  }
}

export function App() {
  const [activePage, setActivePage] = useState<ActivePage>('analysis');
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>('grass');
  const [collectionSubView, setCollectionSubView] = useState<CollectionSubView>('dashboard');
  const [activeChannelCode, setActiveChannelCode] = useState<string>(CHANNELS[0].code);
  // 패널 상태는 세 칸마다 따로: 전체는 처음 열림, 반쪽은 처음 닫힘(덮는 패널), 모바일은 서랍(처음 닫힘)
  const axis = useAxis();
  const [fullPanel, setFullPanel] = useState<boolean>(true);
  const [halfPanel, setHalfPanel] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const panelOpen = axis === 'full' ? fullPanel : axis === 'half' ? halfPanel : drawerOpen;
  const setPanelOpen = useCallback(
    (v: boolean | ((prev: boolean) => boolean)) => {
      const set = axis === 'full' ? setFullPanel : axis === 'half' ? setHalfPanel : setDrawerOpen;
      set((prev) => (typeof v === 'function' ? v(prev) : v));
    },
    [axis]
  );
  useEffect(() => {
    // 칸이 바뀌면 덮는 패널 · 서랍은 닫는다
    setHalfPanel(false);
    setDrawerOpen(false);
  }, [axis]);
  const [headerDrawer, setHeaderDrawer] = useState<HeaderDrawer>('none');
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [filter, setFilter] = useState<FilterState>(loadFilterFromUrl);
  const [analysisCategories, setAnalysisCategories] = useState<VisibleKeywordCategory[]>([
    'product',
    'brand',
    'general',
  ]);
  const [analysisKeywordQuery, setAnalysisKeywordQuery] = useState<string>('');
  const [toast, setToast] = useState<string>('');

  // 누적 JSON 인덱스 및 선택 일자 데이터
  const [scheduleIndex, setScheduleIndex] = useState<ScheduleIndex | null>(null);
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>('local');
  const [refreshingIndex, setRefreshingIndex] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [scheduleData, setScheduleData] = useState<ChannelDailySchedule | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const prevIndexRef = useRef<ScheduleIndex | null>(null);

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

  // 키워드 분석 / 설정 페이지 공용 누적 데이터 및 다중 잔디그래프 상태
  const analysis = useAnalysisData({
    enabled: (activePage === 'analysis' && analysisTab === 'grass') || activePage === 'settings',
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

  // 현재 선택된 탭(채널)의 날짜 목록 (최신순 = 역순 소팅)
  const channelDates = scheduleIndex?.channels?.[activeChannel.code]
    ? [...scheduleIndex.channels[activeChannel.code]].sort((a, b) => b.localeCompare(a))
    : [];

  // 현재 편성표 데이터의 실제 최소~최대 가격 범위 (로그 스케일 자석 슬라이더 기준)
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

  // 테마([data-skin]) & 글자 크기 적용 및 저장
  useEffect(() => {
    const root = document.documentElement;
    root.removeAttribute('data-theme');
    if (settings.theme === 'system') {
      root.removeAttribute('data-skin');
    } else {
      root.dataset.skin = settings.theme;
    }
    root.dataset.fontSize = settings.fontSize;

    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (err) {
      console.warn('설정 저장 실패:', err);
    }
  }, [settings]);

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

  // Esc 키로 열린 헤더 패널(필터/설정) 닫기
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && headerDrawer !== 'none') {
        setHeaderDrawer('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [headerDrawer]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 1600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // 1. 인덱스 로드 + 실시간 자동 폴링 (로컬 5초 / 원격 data 브랜치 30초)
  const syncIndex = useCallback(async (opts?: { manual?: boolean }) => {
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
          setToast(`새 수집 데이터 반영 (+${nextTotal - prevTotal}일)`);
        } else if (opts?.manual) {
          setToast('최신 데이터로 갱신했습니다');
        }
      } else if (opts?.manual) {
        setToast('이미 최신 데이터입니다');
      }
    } catch (err) {
      console.error('인덱스 로드 오류:', err);
      if (!prevIndexRef.current) {
        setLoadError('수집 데이터 인덱스를 불러오지 못했습니다.');
      } else if (opts?.manual) {
        setToast('데이터 새로고침에 실패했습니다');
      }
    } finally {
      if (opts?.manual) setRefreshingIndex(false);
    }
  }, []);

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

  // 2. 채널 탭 변경 시 해당 채널의 최신 날짜(역순 첫 번째) 자동 선택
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

  const showToast = (msg: string) => setToast(msg);

  const handleChangeTheme = (themeId: ThemeId) => {
    setSettings((prev) => ({ ...prev, theme: themeId }));
    const label = THEME_OPTIONS.find((t) => t.id === themeId)?.label || themeId;
    showToast(`테마: ${label}`);
  };

  const handleChangeFontSize = (fontSize: FontSizeId) => {
    setSettings((prev) => ({ ...prev, fontSize }));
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

  const handleSelectChannelTab = (code: string) => {
    setActivePage('db');
    setActiveChannelCode(code);
  };

  const handleOpenScheduleFromCollection = (channelCode: string, dateStr: string) => {
    setActiveChannelCode(channelCode);
    setSelectedDate(dateStr);
    setActivePage('db');
  };

  const toggleDrawer = (target: HeaderDrawer) => {
    setHeaderDrawer((prev) => (prev === target ? 'none' : target));
  };

  const openFullSettings = () => {
    setHeaderDrawer('none');
    setActivePage('settings');
  };

  const panelTitle =
    activePage === 'info'
      ? '서비스 안내'
      : activePage === 'settings'
        ? '전체 설정'
        : activePage === 'analysis'
          ? analysisTab === 'collection'
            ? '수집 데이터'
            : '키워드 분석'
          : `${activeChannel.name} 날짜 목록`;

  return (
    <ErrorBoundary>
      <div
        className="app-shell cg-shell"
        data-side="left"
        data-panel={axis === 'mobile' || panelOpen ? 'open' : undefined}
        data-drawer={axis === 'mobile' && drawerOpen ? 'open' : undefined}
      >
        <aside className="cg-sidebar">
        {/* 왼쪽 아이콘 레일: 위쪽(DB · 분석) / 아래쪽(Info) */}
        <nav className="app-rail cg-rail" aria-label="주 메뉴 레일">
          <div className="rail-group cg-rail-group">
            <button
              type="button"
              className={`rail-btn cg-rail-btn ${activePage === 'db' ? 'is-active' : ''}`}
              aria-label="홈쇼핑 편성표 DB"
              title="홈쇼핑 편성표 DB"
              aria-pressed={activePage === 'db'}
              onClick={() => setActivePage('db')}
            >
              <Database size={20} />
            </button>
            <button
              type="button"
              className={`rail-btn cg-rail-btn ${activePage === 'analysis' ? 'is-active' : ''}`}
              aria-label="키워드 분석"
              title="키워드 분석 · 1년 잔디그래프"
              aria-pressed={activePage === 'analysis'}
              onClick={() => {
                setHeaderDrawer('none');
                setActivePage('analysis');
              }}
            >
              <BarChart3 size={20} />
            </button>
          </div>
          <div className="rail-group cg-rail-group">
            <button
              type="button"
              className={`rail-btn cg-rail-btn ${activePage === 'info' ? 'is-active' : ''}`}
              aria-label="크롤링 서비스 정보 (Info)"
              title="크롤링 서비스 정보 (빅4 + 특화 3사)"
              aria-pressed={activePage === 'info'}
              onClick={() => {
                setHeaderDrawer('none');
                setActivePage('info');
              }}
            >
              <Info size={20} />
            </button>
          </div>
        </nav>

        {/* 펼침 패널 (폭 240px) */}
        <section className="app-panel cg-panel" aria-label="사이드바 패널">
          <div className="panel-head cg-panel-head">
            <h2 className="panel-title">{panelTitle}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="패널 닫기"
              onClick={() => setPanelOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="panel-body cg-panel-body">
            {activePage === 'db' && (
              <>
                <div className="panel-section-row">
                  <p className="panel-section-title">수집 일자 (최신순 · {channelDates.length}일)</p>
                  <button
                    type="button"
                    className={`panel-refresh-btn ${refreshingIndex ? 'is-spinning' : ''}`}
                    aria-label="수집 데이터 새로고침"
                    title={
                      dataSourceMode === 'remote'
                        ? '원격 data 브랜치 실시간 동기화 (30초 간격 · 클릭 시 즉시 갱신)'
                        : '로컬 수집 폴더 실시간 동기화 (5초 간격 · 클릭 시 즉시 갱신)'
                    }
                    onClick={() => void syncIndex({ manual: true })}
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
                {channelDates.length === 0 ? (
                  <p className="panel-empty">수집된 날짜가 없습니다.</p>
                ) : (
                  <ul className="panel-list">
                    {channelDates.map((dateStr) => {
                      const cnt = scheduleIndex?.counts?.[activeChannel.code]?.[dateStr] ?? 0;
                      return (
                        <li key={dateStr}>
                          <button
                            type="button"
                            className={`panel-item-btn ${selectedDate === dateStr ? 'is-active' : ''}`}
                            onClick={() => setSelectedDate(dateStr)}
                          >
                            <span className="date-label">
                              <Calendar size={14} aria-hidden="true" />
                              {dateStr}
                            </span>
                            <span className="badge">{cnt}건</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}

            {activePage === 'analysis' && analysisTab === 'collection' && (
              <>
                <div className="panel-section-row">
                  <p className="panel-section-title">수집 데이터 메뉴</p>
                  <button
                    type="button"
                    className={`panel-refresh-btn ${refreshingIndex ? 'is-spinning' : ''}`}
                    aria-label="수집 데이터 새로고침"
                    title="인덱스 즉시 새로고침"
                    onClick={() => void syncIndex({ manual: true })}
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
                <ul className="panel-list">
                  <li>
                    <button
                      type="button"
                      className={`panel-item-btn ${collectionSubView === 'dashboard' ? 'is-active' : ''}`}
                      onClick={() => setCollectionSubView('dashboard')}
                    >
                      <span className="date-label">
                        <LayoutDashboard size={14} aria-hidden="true" />
                        대시보드
                      </span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={`panel-item-btn ${collectionSubView === 'details' ? 'is-active' : ''}`}
                      onClick={() => setCollectionSubView('details')}
                    >
                      <span className="date-label">
                        <FileSpreadsheet size={14} aria-hidden="true" />
                        수집상세
                      </span>
                      <span className="badge">{collectionOverview.totalFiles}</span>
                    </button>
                  </li>
                </ul>

                <div className="panel-notice collection-sidebar-summary">
                  <div className="collection-sidebar-stat">
                    <span>총 파일</span>
                    <strong>{collectionOverview.totalFiles.toLocaleString()}개</strong>
                  </div>
                  <div className="collection-sidebar-stat">
                    <span>누적 상품</span>
                    <strong>{collectionOverview.totalItems.toLocaleString()}건</strong>
                  </div>
                  <div className="collection-sidebar-stat">
                    <span>총 크기</span>
                    <strong>{formatBytes(collectionOverview.totalBytes)}</strong>
                  </div>
                </div>

                <p className="panel-section-title">메타데이터 다운로드</p>
                <ul className="panel-list">
                  <li>
                    <a
                      className="panel-item-btn"
                      href={`${getDataBaseUrl(dataSourceMode)}/index.json`}
                      download="index.json"
                    >
                      <span className="date-label">
                        <Download size={14} aria-hidden="true" />
                        index.json
                      </span>
                    </a>
                  </li>
                  <li>
                    <a
                      className="panel-item-btn"
                      href={`${getDataBaseUrl(dataSourceMode)}/crawl-history.json`}
                      download="crawl-history.json"
                    >
                      <span className="date-label">
                        <Download size={14} aria-hidden="true" />
                        crawl-history.json
                      </span>
                    </a>
                  </li>
                </ul>
              </>
            )}

            {activePage === 'analysis' && analysisTab === 'grass' && (
              <AnalysisSidebar
                loading={analysis.loading}
                selectedCategories={analysisCategories}
                keywordQuery={analysisKeywordQuery}
                rankingsByCategory={analysis.rankingsByCategory}
                activeGraph={analysis.activeGraph}
                onKeywordClick={analysis.handleKeywordClick}
                onAddCustomKeyword={analysis.handleAddCustomKeyword}
              />
            )}

            {activePage === 'info' && (
              <>
                <div className="panel-notice">
                  국내 <strong>빅4</strong>(CJ·현대·GS·롯데) + <strong>특화 3사</strong>(NS·홈앤·공영) TV홈쇼핑 매일 편성표 크롤링 사이트
                </div>
                <p className="panel-section-title">문서 정보 목차</p>
                <ul className="panel-list">
                  <li>
                    <a className="panel-item-btn" href="#info-overview">
                      크롤링 수집 대상 안내
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-channels">
                      수집 대상 채널 (7개사)
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-history">
                      최근 크롤링 스캔 기록
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-fields">
                      공통 수집 데이터 항목
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-meta">
                      문서 정보 · 버전
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-changelog">
                      변경 이력
                    </a>
                  </li>
                </ul>
              </>
            )}

            {activePage === 'settings' && (
              <>
                <p className="panel-section-title">전체 설정 목차</p>
                <ul className="panel-list">
                  <li>
                    <a className="panel-item-btn" href="#settings-theme">
                      테마
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#settings-font">
                      글자 크기
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#settings-keywords">
                      키워드 분류 설정
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#settings-reset">
                      되돌리기
                    </a>
                  </li>
                </ul>
              </>
            )}
          </div>

          <div className="panel-foot cg-panel-foot">
            <span>{APP_VERSION_DISPLAY}</span>
            <span title="빌드 태그">{BUILD_TAG}</span>
          </div>
        </section>
        </aside>

        {/* 모바일 서랍의 덮개 */}
        <div className="cg-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />

        {/* 우측 헤더 + 헤더 패널(필터/설정) + 본문 */}
        <div className="app-body cg-column">
          <header className="app-header cg-header">
            <div className="header-left">
              <button
                type="button"
                className="icon-btn"
                aria-label="사이드바 여닫기"
                onClick={() => setPanelOpen((prev) => !prev)}
              >
                <Menu size={18} />
              </button>
              <span className="header-title cg-title">홈쇼핑 DB</span>
            </div>

            {/* 헤더 중앙 탭: 분석 화면은 [수집데이터 | 잔디 그래프], 그 외에는 7개 홈쇼핑 채널 탭 */}
            {activePage === 'analysis' ? (
              <div className="header-tabs" role="tablist" aria-label="분석 하위 탭">
                <button
                  type="button"
                  role="tab"
                  className="app-tab"
                  aria-selected={analysisTab === 'collection'}
                  onClick={() => {
                    setHeaderDrawer('none');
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
                    setAnalysisTab('grass');
                  }}
                >
                  잔디 그래프
                </button>
              </div>
            ) : (
              <div className="header-tabs" role="tablist" aria-label="홈쇼핑 채널 탭">
                {CHANNELS.map((ch) => {
                  const isSelected = activePage === 'db' && activeChannel.code === ch.code;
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
            )}

            {/* 헤더 오른쪽 시스템 아이콘: [ 필터 ][ 페이지 공유 ][ 설정 ] */}
            <div className="header-right">
              {(activePage === 'db' || (activePage === 'analysis' && analysisTab === 'grass')) && (
                <button
                  type="button"
                  className={`icon-btn ${headerDrawer === 'filter' ? 'is-open' : ''}`}
                  aria-label="검색 및 필터"
                  title="검색 및 필터"
                  aria-expanded={headerDrawer === 'filter'}
                  onClick={() => toggleDrawer('filter')}
                >
                  <Filter size={17} />
                  {hasActiveFilter && <span className="filter-dot" aria-label="필터 적용 중" />}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label="페이지 주소 복사"
                title="페이지 공유"
                onClick={handleShare}
              >
                <Share2 size={17} />
              </button>
              <button
                type="button"
                className={`icon-btn ${headerDrawer === 'settings' ? 'is-open' : ''}`}
                aria-label="화면별 설정"
                title="설정"
                aria-expanded={headerDrawer === 'settings'}
                onClick={() => toggleDrawer('settings')}
              >
                <Settings size={17} />
              </button>
            </div>
          </header>

          {/* 헤더 아래 필터 패널 (검색 · 가격 범위 로그 자석 슬라이더 · 상품 범위) */}
          {headerDrawer === 'filter' && activePage === 'db' && (
            <div className="header-drawer" role="region" aria-label="검색 및 필터 패널">
              <div className="header-drawer-inner">
                <div className="topic-row">
                  <div className="topic-label">검색</div>
                  <div className="controls-line">
                    <div className="filter-search">
                      <Search size={14} className="filter-search-icon" aria-hidden="true" />
                      <input
                        type="text"
                        value={filter.query}
                        onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
                        placeholder="상품명 · 방송인 · 브랜드 · 카테고리 검색"
                        aria-label="상품명 또는 방송인 검색"
                        autoFocus
                      />
                      {filter.query && (
                        <button
                          type="button"
                          className="filter-search-clear"
                          aria-label="검색어 지우기"
                          onClick={() => setFilter((prev) => ({ ...prev, query: '' }))}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="topic-row">
                  <div className="topic-label">가격 범위</div>
                  <div className="controls-line">
                    <PriceRangeSlider
                      dataMin={dataMinPrice}
                      dataMax={dataMaxPrice}
                      priceMin={filter.priceMin}
                      priceMax={filter.priceMax}
                      onChange={(nextMin, nextMax) =>
                        setFilter((prev) => ({ ...prev, priceMin: nextMin, priceMax: nextMax }))
                      }
                    />
                  </div>
                </div>

                <div className="topic-row">
                  <div className="topic-label">상품 범위</div>
                  <div className="controls-line controls-between">
                    <div className="controls-group">
                      <button
                        type="button"
                        className={`ctrl-btn ${!filter.onlyRepresentative ? 'is-active' : ''}`}
                        aria-pressed={!filter.onlyRepresentative}
                        onClick={() => setFilter((prev) => ({ ...prev, onlyRepresentative: false }))}
                      >
                        전체
                      </button>
                      <button
                        type="button"
                        className={`ctrl-btn ${filter.onlyRepresentative ? 'is-active' : ''}`}
                        aria-pressed={filter.onlyRepresentative}
                        onClick={() => setFilter((prev) => ({ ...prev, onlyRepresentative: true }))}
                      >
                        대표 상품만
                      </button>
                    </div>
                    <button
                      type="button"
                      className="ctrl-btn"
                      onClick={() => setFilter(DEFAULT_FILTER)}
                    >
                      초기화
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 분석 화면 헤더 아래 필터 패널 (키워드 분류 복수 선택 · 키워드 검색) */}
          {headerDrawer === 'filter' && activePage === 'analysis' && analysisTab === 'grass' && (
            <div className="header-drawer" role="region" aria-label="키워드 분류 및 검색 필터">
              <div className="header-drawer-inner">
                <div className="topic-row">
                  <div className="topic-label">키워드 분류</div>
                  <div className="controls-line controls-between">
                    <div className="controls-group">
                      {VISIBLE_KEYWORD_CATEGORIES.map((cat) => {
                        const active = analysisCategories.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            className={`ctrl-btn ${active ? 'is-active' : ''}`}
                            aria-pressed={active}
                            onClick={() => toggleAnalysisCategory(cat.id)}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="ctrl-btn"
                      onClick={() => {
                        setAnalysisCategories(['product', 'brand', 'general']);
                        setAnalysisKeywordQuery('');
                      }}
                    >
                      전체 선택
                    </button>
                  </div>
                </div>

                <div className="topic-row">
                  <div className="topic-label">키워드 검색</div>
                  <div className="controls-line">
                    <div className="filter-search">
                      <Search size={14} className="filter-search-icon" aria-hidden="true" />
                      <input
                        type="text"
                        value={analysisKeywordQuery}
                        onChange={(e) => setAnalysisKeywordQuery(e.target.value)}
                        placeholder="사이드바 키워드 목록 필터링"
                        aria-label="사이드바 키워드 검색"
                      />
                      {analysisKeywordQuery && (
                        <button
                          type="button"
                          className="filter-search-clear"
                          aria-label="검색어 지우기"
                          onClick={() => setAnalysisKeywordQuery('')}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 헤더 아래 화면별 설정 패널 */}
          {headerDrawer === 'settings' && (
            <div className="header-drawer" role="region" aria-label="화면별 설정 패널">
              <div className="header-drawer-inner">
                {activePage === 'db' ? (
                  <>
                    <div className="topic-row">
                      <div className="topic-label">정렬</div>
                      <div className="controls-line">
                        <button
                          type="button"
                          className={`ctrl-btn ${settings.sortOrder === 'asc' ? 'is-active' : ''}`}
                          aria-pressed={settings.sortOrder === 'asc'}
                          onClick={() => setSettings((prev) => ({ ...prev, sortOrder: 'asc' }))}
                        >
                          시간순 (오래된순)
                        </button>
                        <button
                          type="button"
                          className={`ctrl-btn ${settings.sortOrder === 'desc' ? 'is-active' : ''}`}
                          aria-pressed={settings.sortOrder === 'desc'}
                          onClick={() => setSettings((prev) => ({ ...prev, sortOrder: 'desc' }))}
                        >
                          역순 (최신순)
                        </button>
                      </div>
                    </div>

                    <div className="topic-row">
                      <div className="topic-label">표시 열</div>
                      <div className="controls-line">
                        {COLUMN_OPTIONS.map((col) => (
                          <button
                            key={col.key}
                            type="button"
                            className={`ctrl-btn ${settings.visibleColumns[col.key] ? 'is-active' : ''}`}
                            aria-pressed={settings.visibleColumns[col.key]}
                            onClick={() => toggleColumn(col.key)}
                          >
                            {col.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : activePage === 'analysis' ? (
                  <div className="topic-row">
                    <div className="topic-label">키워드 분류</div>
                    <div className="controls-line controls-between">
                      <span className="drawer-muted">
                        AI 기본 분류 · 사용자 변경 {Object.keys(settings.keywordOverrides).length}건
                      </span>
                      <button type="button" className="ctrl-btn" onClick={openFullSettings}>
                        분류 편집 열기
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="topic-row">
                    <div className="topic-label">화면 설정</div>
                    <div className="controls-line">
                      <span className="drawer-muted">이 화면에만 해당하는 설정은 없습니다</span>
                    </div>
                  </div>
                )}

                {/* 모든 화면의 맨 아래 줄: 테마 아이콘 + 「상세」(전체 설정 페이지 링크) */}
                <div className="topic-row">
                  <div className="topic-label">테마</div>
                  <div className="controls-line controls-between">
                    <div className="controls-group">
                      {THEME_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className="theme-choice"
                          aria-pressed={settings.theme === opt.id}
                          title={opt.label}
                          onClick={() => handleChangeTheme(opt.id)}
                        >
                          <span className="theme-icon" data-theme-icon={opt.id} aria-hidden="true" />
                          <span className="theme-name">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                    <button type="button" className="ctrl-btn" onClick={openFullSettings}>
                      상세
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {toast && (
            <div className="app-toast" role="status" aria-live="polite">
              {toast}
            </div>
          )}

          <main className="app-main cg-main">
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
                  onResetFilter={() => setFilter(DEFAULT_FILTER)}
                />
              )}
              {activePage === 'analysis' && analysisTab === 'collection' && (
                <CollectionDataView
                  subView={collectionSubView}
                  scheduleIndex={scheduleIndex}
                  dataSourceMode={dataSourceMode}
                  onOpenScheduleInDb={handleOpenScheduleFromCollection}
                />
              )}
              {activePage === 'analysis' && analysisTab === 'grass' && (
                <AnalysisView
                  totalRecordCount={analysis.records.length}
                  scopedRecords={analysis.scopedRecords}
                  loading={analysis.loading}
                  channelFilter={analysis.channelFilter}
                  onChangeChannelFilter={analysis.setChannelFilter}
                  graphs={analysis.graphs}
                  activeGraphId={analysis.activeGraphId}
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
                  dataSourceMode={dataSourceMode}
                  indexUpdatedAt={scheduleIndex?.updated_at ?? null}
                />
              )}
              {activePage === 'settings' && (
                <SettingsView
                  settings={settings}
                  rankedKeywords={analysis.allRankedKeywords}
                  keywordsLoading={analysis.loading}
                  onChangeTheme={handleChangeTheme}
                  onChangeFontSize={handleChangeFontSize}
                  onChangeKeywordCategory={handleChangeKeywordCategory}
                  onResetKeywordOverrides={handleResetKeywordOverrides}
                  onResetSettings={handleResetSettings}
                />
              )}
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}

export default App;

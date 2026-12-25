/**
 * @file HeaderDrawers.tsx
 * @description 헤더 하단에 펼쳐지는 DB 필터 서랍, 잔디 그래프 필터 서랍,
 *              화면별 설정 서랍(#settings-pop · .cg-settings-panel)을 렌더링하는 컴포넌트.
 */
import type { CSSProperties, Dispatch, RefObject, SetStateAction } from 'react';
import { Search, X } from 'lucide-react';
import type { ActivePage, AnalysisTab, HeaderDrawer } from '../hooks/useShellControls';
import { VISIBLE_KEYWORD_CATEGORIES, type VisibleKeywordCategory } from '../types/keyword';
import {
  type AppSettings,
  COLUMN_OPTIONS,
  DEFAULT_FILTER,
  type FilterState,
  type GrassDisplaySettings,
  type SortOrder,
  THEME_OPTIONS,
  type ThemeId,
  type VisibleColumns,
} from '../types/settings';
import { isDarkHex } from '../utils/themeCore';
import { PriceRangeSlider } from './PriceRangeSlider';

interface HeaderDrawersProps {
  headerDrawer: HeaderDrawer;
  activePage: ActivePage;
  analysisTab: AnalysisTab;
  filter: FilterState;
  setFilter: Dispatch<SetStateAction<FilterState>>;
  dataMinPrice: number;
  dataMaxPrice: number;
  dbSearchInputRef: RefObject<HTMLInputElement>;
  analysisCategories: VisibleKeywordCategory[];
  setAnalysisCategories: Dispatch<SetStateAction<VisibleKeywordCategory[]>>;
  toggleAnalysisCategory: (cat: VisibleKeywordCategory) => void;
  analysisKeywordQuery: string;
  setAnalysisKeywordQuery: Dispatch<SetStateAction<string>>;
  grassSearchInputRef: RefObject<HTMLInputElement>;
  settings: AppSettings;
  onChangeSortOrder: (sortOrder: SortOrder) => void;
  onToggleColumn: (key: keyof VisibleColumns) => void;
  onChangeGrassDisplay: (patch: Partial<GrassDisplaySettings>) => void;
  onChangeTheme: (themeId: ThemeId) => void;
  onOpenFullSettings: () => void;
}

export function HeaderDrawers({
  headerDrawer,
  activePage,
  analysisTab,
  filter,
  setFilter,
  dataMinPrice,
  dataMaxPrice,
  dbSearchInputRef,
  analysisCategories,
  setAnalysisCategories,
  toggleAnalysisCategory,
  analysisKeywordQuery,
  setAnalysisKeywordQuery,
  grassSearchInputRef,
  settings,
  onChangeSortOrder,
  onToggleColumn,
  onChangeGrassDisplay,
  onChangeTheme,
  onOpenFullSettings,
}: HeaderDrawersProps) {
  const customRing = isDarkHex(settings.customTheme.bg) ? '#141615' : '#ffffff';

  return (
    <>
      {/* 헤더 아래 필터 패널 — DB 화면 (2단계 Esc 지원) */}
      {headerDrawer === 'filter' && activePage === 'db' && (
        <div className="header-drawer" role="region" aria-label="검색 및 필터 패널">
          <div className="header-drawer-inner">
            <div className="topic-row">
              <div className="topic-label">검색</div>
              <div className="controls-line">
                <div className="filter-search">
                  <Search size={14} className="filter-search-icon" aria-hidden="true" />
                  <input
                    ref={dbSearchInputRef}
                    type="text"
                    value={filter.query}
                    onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && filter.query) {
                        e.stopPropagation();
                        setFilter((prev) => ({ ...prev, query: '' }));
                      }
                    }}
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
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, onlyRepresentative: false }))
                    }
                  >
                    전체
                  </button>
                  <button
                    type="button"
                    className={`ctrl-btn ${filter.onlyRepresentative ? 'is-active' : ''}`}
                    aria-pressed={filter.onlyRepresentative}
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, onlyRepresentative: true }))
                    }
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

      {/* 헤더 아래 필터 패널 — 잔디 그래프 (2단계 Esc 지원) */}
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
                    ref={grassSearchInputRef}
                    type="text"
                    value={analysisKeywordQuery}
                    onChange={(e) => setAnalysisKeywordQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && analysisKeywordQuery) {
                        e.stopPropagation();
                        setAnalysisKeywordQuery('');
                      }
                    }}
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

      {/* 헤더 아래 화면별 설정 서랍 (#settings-pop · .cg-settings-panel, 한 화면 제약 + 12종 테마 + 하단 단독 상세 설정 링크) */}
      {headerDrawer === 'settings' && activePage !== 'settings' && (
        <div
          id="settings-pop"
          className="header-drawer cg-settings-panel"
          role="region"
          aria-label="화면별 설정 서랍"
        >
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
                      onClick={() => onChangeSortOrder('asc')}
                    >
                      시간순 (오래된순)
                    </button>
                    <button
                      type="button"
                      className={`ctrl-btn ${settings.sortOrder === 'desc' ? 'is-active' : ''}`}
                      aria-pressed={settings.sortOrder === 'desc'}
                      onClick={() => onChangeSortOrder('desc')}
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
                        onClick={() => onToggleColumn(col.key)}
                      >
                        {col.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : activePage === 'analysis' && analysisTab === 'grass' ? (
              <>
                <div className="topic-row">
                  <div className="topic-label">잔디 표시</div>
                  <div className="controls-line">
                    <button
                      type="button"
                      className={`ctrl-btn ${settings.grassDisplay.showDow ? 'is-active' : ''}`}
                      aria-pressed={settings.grassDisplay.showDow}
                      onClick={() =>
                        onChangeGrassDisplay({ showDow: !settings.grassDisplay.showDow })
                      }
                    >
                      요일표시
                    </button>
                    <button
                      type="button"
                      className={`ctrl-btn ${settings.grassDisplay.showMonthUnit ? 'is-active' : ''}`}
                      aria-pressed={settings.grassDisplay.showMonthUnit}
                      title="체크 해제 시 월 라벨을 숫자만(6월 → 6) 표시"
                      onClick={() =>
                        onChangeGrassDisplay({
                          showMonthUnit: !settings.grassDisplay.showMonthUnit,
                        })
                      }
                    >
                      월 표시
                    </button>
                    <button
                      type="button"
                      className={`ctrl-btn ${settings.grassDisplay.showToday ? 'is-active' : ''}`}
                      aria-pressed={settings.grassDisplay.showToday}
                      title="오늘 날짜 칸 바깥에 2px 알림 색 테두리 표시"
                      onClick={() =>
                        onChangeGrassDisplay({ showToday: !settings.grassDisplay.showToday })
                      }
                    >
                      오늘표시
                    </button>
                    <button
                      type="button"
                      className={`ctrl-btn ${settings.grassDisplay.showHolidays ? 'is-active' : ''}`}
                      aria-pressed={settings.grassDisplay.showHolidays}
                      onClick={() =>
                        onChangeGrassDisplay({
                          showHolidays: !settings.grassDisplay.showHolidays,
                        })
                      }
                    >
                      휴일표시
                    </button>
                  </div>
                </div>

                <div className="topic-row">
                  <div className="topic-label">휴일 옵션</div>
                  <div className="controls-line">
                    <button
                      type="button"
                      className={`ctrl-btn ${
                        settings.grassDisplay.showHolidays && settings.grassDisplay.showHolidayChar
                          ? 'is-active'
                          : ''
                      }`}
                      disabled={!settings.grassDisplay.showHolidays}
                      aria-pressed={settings.grassDisplay.showHolidayChar}
                      title="공휴일 칸에 첫 글자 표기 (3·1절=31, 대체공휴일은 본래 공휴일 첫 글자)"
                      onClick={() =>
                        onChangeGrassDisplay({
                          showHolidayChar: !settings.grassDisplay.showHolidayChar,
                        })
                      }
                    >
                      휴일 글자
                    </button>
                    <div className="trend-seg-group" role="group" aria-label="휴일 표시 모양">
                      <button
                        type="button"
                        className={`trend-seg-btn ${
                          settings.grassDisplay.holidayStyle === 'bottom' ? 'is-active' : ''
                        }`}
                        disabled={!settings.grassDisplay.showHolidays}
                        aria-pressed={settings.grassDisplay.holidayStyle === 'bottom'}
                        onClick={() => onChangeGrassDisplay({ holidayStyle: 'bottom' })}
                      >
                        아래변
                      </button>
                      <button
                        type="button"
                        className={`trend-seg-btn ${
                          settings.grassDisplay.holidayStyle === 'square' ? 'is-active' : ''
                        }`}
                        disabled={!settings.grassDisplay.showHolidays}
                        aria-pressed={settings.grassDisplay.holidayStyle === 'square'}
                        onClick={() => onChangeGrassDisplay({ holidayStyle: 'square' })}
                      >
                        정사각형
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="topic-row">
                <div className="topic-label">화면 설정</div>
                <div className="controls-line">
                  <span className="drawer-muted">이 화면에만 해당하는 설정은 없습니다</span>
                </div>
              </div>
            )}

            {/* 공통 「테마」 줄 — 12종 아이콘 전용 (상세설정 이동 버튼 금지) */}
            <div className="topic-row">
              <div className="topic-label">테마</div>
              <div className="controls-line theme-grid">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-theme={opt.id}
                    className="theme-choice"
                    aria-pressed={settings.theme === opt.id}
                    title={opt.label}
                    onClick={() => onChangeTheme(opt.id)}
                  >
                    <span
                      className="theme-icon"
                      data-theme-icon={opt.id}
                      style={
                        opt.id === 'custom'
                          ? ({
                              '--theme-ring': customRing,
                              '--theme-core': settings.customTheme.accent,
                            } as CSSProperties)
                          : undefined
                      }
                      aria-hidden="true"
                    />
                    <span className="theme-name">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 가장 아래 단독 행 (필수): 「상세 설정으로 →」 */}
          <div className="settings-drawer-footer">
            <a
              href="#settings"
              className="settings-footer-link"
              onClick={(e) => {
                e.preventDefault();
                onOpenFullSettings();
              }}
            >
              상세 설정으로 →
            </a>
          </div>
        </div>
      )}
    </>
  );
}

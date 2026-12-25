/**
 * @file SettingsView.tsx
 * @description 전체 설정 페이지: 테마 12종 + 사용자 3색, 글자크기/글꼴/레일 위치/강조색, 잔디·편성표 설정, 키워드 분류 오버라이드를 관리한다.
 */
import { useMemo, useState } from 'react';
import {
  ALL_KEYWORD_CATEGORIES,
  type KeywordCategory,
  type KeywordRankItem,
} from '../types/keyword';
import {
  ACCENT_OPTIONS,
  type AccentId,
  type AppSettings,
  COLUMN_OPTIONS,
  type CustomThemeColors,
  FONT_FAMILY_OPTIONS,
  type FontFamilyId,
  type GrassDisplaySettings,
  type RailSide,
  type SortOrder,
  THEME_OPTIONS,
  type ThemeId,
  type VisibleColumns,
} from '../types/settings';
import { contrastRatio, fixCustomThemeContrast, isDarkHex } from '../utils/themeCore';

interface SettingsViewProps {
  settings: AppSettings;
  rankedKeywords: KeywordRankItem[];
  keywordsLoading: boolean;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeCustomTheme: (next: CustomThemeColors) => void;
  onChangeFontScale: (nextScale: number) => void;
  onChangeFontFamily: (fontFamily: FontFamilyId) => void;
  onChangeRailSide: (railSide: RailSide) => void;
  onChangeAccent: (accent: AccentId) => void;
  onChangeGrassDisplay: (patch: Partial<GrassDisplaySettings>) => void;
  onChangeSortOrder: (sortOrder: SortOrder) => void;
  onToggleColumn: (key: keyof VisibleColumns) => void;
  onChangeKeywordCategory: (word: string, category: KeywordCategory) => void;
  onResetKeywordOverrides: () => void;
  onResetSettings: () => void;
}

type FilterTab = 'all' | KeywordCategory | 'overridden';

/**
 * SPEC 3.2 — WebApp Common GUI v0.8.0 전체 설정 페이지
 * - 보조 페이지 중복 <h1> 금지 (헤더 제목으로 표시)
 * - 번호·border 없는 접기/펼치기 섹션(<details class="set-group" open>)
 * - 기본세팅(테마 12종·글자 크기 중첩·글꼴·레일 위치·강조색) -> 잔디·편성표 세팅 -> 키워드 분류 -> 기타
 */
export function SettingsView({
  settings,
  rankedKeywords,
  keywordsLoading,
  onChangeTheme,
  onChangeCustomTheme,
  onChangeFontScale,
  onChangeFontFamily,
  onChangeRailSide,
  onChangeAccent,
  onChangeGrassDisplay,
  onChangeSortOrder,
  onToggleColumn,
  onChangeKeywordCategory,
  onResetKeywordOverrides,
  onResetSettings,
}: SettingsViewProps) {
  const [kwSearch, setKwSearch] = useState('');
  const [kwTab, setKwTab] = useState<FilterTab>('all');
  const [kwLimit, setKwLimit] = useState(40);
  const [newWord, setNewWord] = useState('');
  const [newCategory, setNewCategory] = useState<KeywordCategory>('product');

  const overrideCount = Object.keys(settings.keywordOverrides || {}).length;

  const filteredKeywords = useMemo(() => {
    const q = kwSearch.trim().toLowerCase();
    return rankedKeywords.filter((item) => {
      if (kwTab === 'overridden' && !item.isOverridden) return false;
      if (kwTab !== 'all' && kwTab !== 'overridden' && item.category !== kwTab) return false;
      if (q && !item.word.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rankedKeywords, kwSearch, kwTab]);

  const visibleKeywords = filteredKeywords.slice(0, kwLimit);

  const handleAddCustomRule = () => {
    const w = newWord.trim();
    if (!w) return;
    onChangeKeywordCategory(w, newCategory);
    setNewWord('');
  };

  const ct = settings.customTheme;
  const crText = contrastRatio(ct.bg, ct.fg);
  const crAccent = contrastRatio(ct.bg, ct.accent);
  const lowContrast = crText < 4.5 || crAccent < 3;
  const customRing = isDarkHex(ct.bg) ? '#141615' : '#ffffff';
  const fontPct = Math.round((settings.fontScale || 1) * 100);

  return (
    <div className="prose-container settings-page">
      {/* 1. 기본세팅 */}
      <details className="set-group" id="settings-basic" open>
        <summary className="set-group-title">기본세팅</summary>
        <div className="set-group-body">
          <div className="topic-row">
            <div className="topic-label">테마세팅</div>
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
                            '--theme-core': ct.accent,
                          } as React.CSSProperties)
                        : undefined
                    }
                    aria-hidden="true"
                  />
                  <span className="theme-name">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {settings.theme === 'custom' && (
            <div className="custom-theme-box">
              <div className="ct-pickers">
                <label>
                  <span>바탕</span>
                  <input
                    type="color"
                    value={ct.bg}
                    onChange={(e) => onChangeCustomTheme({ ...ct, bg: e.target.value })}
                  />
                </label>
                <label>
                  <span>글자</span>
                  <input
                    type="color"
                    value={ct.fg}
                    onChange={(e) => onChangeCustomTheme({ ...ct, fg: e.target.value })}
                  />
                </label>
                <label>
                  <span>강조</span>
                  <input
                    type="color"
                    value={ct.accent}
                    onChange={(e) => onChangeCustomTheme({ ...ct, accent: e.target.value })}
                  />
                </label>
              </div>
              {lowContrast ? (
                <div className="ct-warn">
                  <span>
                    대비가 낮습니다 (글자 {crText.toFixed(1)}:1 · 강조 {crAccent.toFixed(1)}:1)
                  </span>
                  <button
                    type="button"
                    className="ctrl-btn"
                    onClick={() => onChangeCustomTheme(fixCustomThemeContrast(ct))}
                  >
                    대비 맞추기
                  </button>
                </div>
              ) : (
                <div className="ct-ok">
                  대비 양호 (글자 {crText.toFixed(1)}:1 · 강조 {crAccent.toFixed(1)}:1)
                </div>
              )}
            </div>
          )}

          <div className="topic-row">
            <div className="topic-label">글자 크기</div>
            <div className="controls-line">
              <button
                type="button"
                className="ctrl-btn"
                disabled={settings.fontScale <= 0.71}
                onClick={() =>
                  onChangeFontScale(Math.max(0.7, Math.round((settings.fontScale - 0.1) * 10) / 10))
                }
              >
                더 작게
              </button>
              <button
                type="button"
                className={`ctrl-btn ${fontPct === 100 ? 'is-active' : ''}`}
                aria-pressed={fontPct === 100}
                onClick={() => onChangeFontScale(1)}
              >
                기본크기
              </button>
              <button
                type="button"
                className="ctrl-btn"
                disabled={settings.fontScale >= 1.59}
                onClick={() =>
                  onChangeFontScale(Math.min(1.6, Math.round((settings.fontScale + 0.1) * 10) / 10))
                }
              >
                더 크게
              </button>
              <span className="badge font-scale-badge">{fontPct}%</span>
            </div>
          </div>

          <div className="topic-row">
            <div className="topic-label">글꼴 세팅</div>
            <div className="controls-line">
              {FONT_FAMILY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`ctrl-btn ${settings.fontFamily === opt.id ? 'is-active' : ''}`}
                  aria-pressed={settings.fontFamily === opt.id}
                  onClick={() => onChangeFontFamily(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="topic-row">
            <div className="topic-label">레일 위치</div>
            <div className="controls-line">
              {(
                [
                  ['left', '왼쪽'],
                  ['right', '오른쪽'],
                ] as Array<[RailSide, string]>
              ).map(([side, label]) => (
                <button
                  key={side}
                  type="button"
                  data-railside={side}
                  className={`ctrl-btn ${settings.railSide === side ? 'is-active' : ''}`}
                  aria-pressed={settings.railSide === side}
                  onClick={() => onChangeRailSide(side)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="topic-row">
            <div className="topic-label">강조색</div>
            <div className="controls-line">
              {ACCENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`ctrl-btn accent-choice-btn ${settings.accent === opt.id ? 'is-active' : ''}`}
                  aria-pressed={settings.accent === opt.id}
                  onClick={() => onChangeAccent(opt.id)}
                >
                  {opt.hex && (
                    <span
                      className="accent-dot"
                      style={{ backgroundColor: opt.hex }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </details>

      {/* 2. 잔디 · 편성표 세팅 (상단 화면별 설정과 양방향 동기화) */}
      <details className="set-group" id="settings-view" open>
        <summary className="set-group-title">잔디 · 편성표 세팅</summary>
        <div className="set-group-body">
          <div className="topic-row">
            <div className="topic-label">잔디 표시</div>
            <div className="controls-line">
              <button
                type="button"
                className={`ctrl-btn ${settings.grassDisplay.showDow ? 'is-active' : ''}`}
                aria-pressed={settings.grassDisplay.showDow}
                onClick={() => onChangeGrassDisplay({ showDow: !settings.grassDisplay.showDow })}
              >
                요일표시
              </button>
              <button
                type="button"
                className={`ctrl-btn ${settings.grassDisplay.showMonthUnit ? 'is-active' : ''}`}
                aria-pressed={settings.grassDisplay.showMonthUnit}
                title="체크 해제 시 월 라벨을 숫자만(6월 → 6) 표시합니다"
                onClick={() =>
                  onChangeGrassDisplay({ showMonthUnit: !settings.grassDisplay.showMonthUnit })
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
                  onChangeGrassDisplay({ showHolidays: !settings.grassDisplay.showHolidays })
                }
              >
                휴일표시
              </button>
            </div>
          </div>

          <div className="topic-row">
            <div className="topic-label">잔디 휴일 옵션</div>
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

          <div className="topic-row">
            <div className="topic-label">편성표 정렬</div>
            <div className="controls-line">
              {(
                [
                  ['asc', '시간순 (오래된순)'],
                  ['desc', '역순 (최신순)'],
                ] as Array<[SortOrder, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`ctrl-btn ${settings.sortOrder === id ? 'is-active' : ''}`}
                  aria-pressed={settings.sortOrder === id}
                  onClick={() => onChangeSortOrder(id)}
                >
                  {label}
                </button>
              ))}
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
        </div>
      </details>

      {/* 3. 키워드 분류 설정 */}
      <details className="set-group" id="settings-keywords" open>
        <summary className="set-group-title">키워드 분류 설정</summary>
        <div className="set-group-body">
          <div className="section-head-inline" style={{ marginBottom: '8px' }}>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
              기본적으로 AI 규칙이 키워드를 <strong>상품 · 브랜드 · 일반 단어 · 제외</strong>로 분류합니다.
            </p>
            {overrideCount > 0 && (
              <button type="button" className="ctrl-btn" onClick={onResetKeywordOverrides}>
                AI 기본값으로 복원 ({overrideCount}건)
              </button>
            )}
          </div>

          <div className="kw-settings-add">
            <input
              type="text"
              className="kw-custom-input"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomRule();
                }
              }}
              placeholder="단어 직접 입력 (예: 캐시미어, 900원, 달바)"
            />
            <select
              className="kw-settings-select"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as KeywordCategory)}
              aria-label="분류 선택"
            >
              {ALL_KEYWORD_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <button type="button" className="ctrl-btn is-active" onClick={handleAddCustomRule}>
              분류 지정
            </button>
          </div>

          <div className="kw-settings-controls">
            <input
              type="text"
              className="kw-custom-input"
              value={kwSearch}
              onChange={(e) => {
                setKwSearch(e.target.value);
                setKwLimit(40);
              }}
              placeholder="추출된 키워드 검색…"
            />
            <div className="controls-group">
              {(
                [
                  ['all', '전체'],
                  ['product', '상품'],
                  ['brand', '브랜드'],
                  ['general', '일반 단어'],
                  ['excluded', '제외'],
                  ['overridden', `변경됨 (${overrideCount})`],
                ] as Array<[FilterTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`ctrl-btn ${kwTab === id ? 'is-active' : ''}`}
                  onClick={() => {
                    setKwTab(id);
                    setKwLimit(40);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {keywordsLoading ? (
            <p style={{ margin: '12px 0 0', color: 'var(--muted)', fontSize: '0.84rem' }}>
              키워드 목록을 불러오는 중입니다…
            </p>
          ) : visibleKeywords.length === 0 ? (
            <p style={{ margin: '12px 0 0', color: 'var(--muted)', fontSize: '0.84rem' }}>
              조건에 맞는 키워드가 없습니다.
            </p>
          ) : (
            <>
              <div className="kw-settings-table-wrap">
                <table className="data-table sticky-table">
                  <thead>
                    <tr>
                      <th>키워드</th>
                      <th style={{ width: '68px', textAlign: 'right' }}>빈도</th>
                      <th style={{ width: '260px' }}>분류 선택</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleKeywords.map((item) => (
                      <tr key={item.word}>
                        <td>
                          <strong>{item.word}</strong>
                          {item.isOverridden && (
                            <span className="badge" style={{ marginLeft: '6px' }}>
                              사용자 지정
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', color: 'var(--muted)' }}>{item.count}</td>
                        <td>
                          <div className="kw-cat-btn-group">
                            {ALL_KEYWORD_CATEGORIES.map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                className={`ctrl-btn kw-cat-mini-btn ${item.category === cat.id ? 'is-active' : ''}`}
                                aria-pressed={item.category === cat.id}
                                onClick={() => onChangeKeywordCategory(item.word, cat.id)}
                              >
                                {cat.label}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredKeywords.length > visibleKeywords.length && (
                <div style={{ marginTop: '10px', textAlign: 'center' }}>
                  <button
                    type="button"
                    className="ctrl-btn"
                    onClick={() => setKwLimit((prev) => prev + 40)}
                  >
                    + 40개 더 보기 (남은 {filteredKeywords.length - visibleKeywords.length}개)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </details>

      {/* 4. 기타 */}
      <details className="set-group" id="settings-reset" open>
        <summary className="set-group-title">기타</summary>
        <div className="set-group-body">
          <div className="topic-row">
            <div className="topic-label">되돌리기</div>
            <div className="controls-line">
              <button type="button" className="ctrl-btn" onClick={onResetSettings}>
                설정 기본값으로
              </button>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

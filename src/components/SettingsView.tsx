import { useMemo, useState } from 'react';
import {
  ALL_KEYWORD_CATEGORIES,
  type KeywordCategory,
  type KeywordRankItem,
} from '../types/keyword';
import { type AppSettings, type FontSizeId, THEME_OPTIONS, type ThemeId } from '../types/settings';

interface SettingsViewProps {
  settings: AppSettings;
  rankedKeywords: KeywordRankItem[];
  keywordsLoading: boolean;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeFontSize: (fontSize: FontSizeId) => void;
  onChangeKeywordCategory: (word: string, category: KeywordCategory) => void;
  onResetKeywordOverrides: () => void;
  onResetSettings: () => void;
}

type FilterTab = 'all' | KeywordCategory | 'overridden';

/**
 * SPEC 3.2 — WebApp Common GUI 전체 설정 페이지
 * 헤더 탭에는 올리지 않고, 화면별 설정 맨 아래 줄의 「상세」 링크로만 진입한다.
 */
export function SettingsView({
  settings,
  rankedKeywords,
  keywordsLoading,
  onChangeTheme,
  onChangeFontSize,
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

  return (
    <div className="prose-container">
      <h1 className="page-heading">전체 설정</h1>
      <p className="page-lead">
        어느 화면에서나 똑같이 적용되는 앱 전역 설정입니다. 변경한 값은 이 브라우저에 자동 저장됩니다.
      </p>

      <section className="card-box" id="settings-theme">
        <h2>테마</h2>
        <div className="topic-row">
          <div className="topic-label">테마</div>
          <div className="controls-line">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="theme-choice"
                aria-pressed={settings.theme === opt.id}
                title={opt.label}
                onClick={() => onChangeTheme(opt.id)}
              >
                <span className="theme-icon" data-theme-icon={opt.id} aria-hidden="true" />
                <span className="theme-name">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card-box" id="settings-font">
        <h2>글자 크기</h2>
        <div className="topic-row">
          <div className="topic-label">크기</div>
          <div className="controls-line">
            {(
              [
                ['small', '작게'],
                ['normal', '보통'],
                ['large', '크게'],
              ] as Array<[FontSizeId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`ctrl-btn ${settings.fontSize === id ? 'is-active' : ''}`}
                aria-pressed={settings.fontSize === id}
                onClick={() => onChangeFontSize(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card-box" id="settings-keywords">
        <div className="section-head-inline" style={{ marginBottom: '8px' }}>
          <h2>키워드 분류 설정 (AI 초기 분류 · 사용자 변경)</h2>
          {overrideCount > 0 && (
            <button type="button" className="ctrl-btn" onClick={onResetKeywordOverrides}>
              AI 기본값으로 복원 ({overrideCount}건)
            </button>
          )}
        </div>
        <p style={{ marginTop: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
          기본적으로 AI 규칙이 키워드를 <strong>상품 · 브랜드 · 일반 단어 · 제외</strong>로 분류합니다.
          아래에서 원하는 단어의 분류를 직접 바꿀 수 있습니다.
        </p>

        {/* 직접 단어 추가·분류 지정 */}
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

        {/* 검색 및 분류 탭 */}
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
      </section>

      <section className="card-box" id="settings-reset">
        <h2>되돌리기</h2>
        <div className="topic-row">
          <div className="topic-label">초기화</div>
          <div className="controls-line">
            <button type="button" className="ctrl-btn" onClick={onResetSettings}>
              모든 설정 기본값으로 되돌리기
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

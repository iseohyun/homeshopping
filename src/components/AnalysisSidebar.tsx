/**
 * @file AnalysisSidebar.tsx
 * @description 키워드 분석 좌측 사이드바: 분류별 키워드 순위 접기/펼치기 목록, 복수 선택 및 사용자 키워드 직접 입력을 제공한다.
 */
import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import {
  type GrassGraphState,
  type KeywordRankItem,
  VISIBLE_KEYWORD_CATEGORIES,
  type VisibleKeywordCategory,
} from '../types/keyword';

interface AnalysisSidebarProps {
  loading: boolean;
  selectedCategories: VisibleKeywordCategory[];
  keywordQuery: string;
  rankingsByCategory: Record<VisibleKeywordCategory, KeywordRankItem[]>;
  activeGraph: GrassGraphState;
  onKeywordClick: (word: string, isMultiSelect: boolean) => void;
  onAddCustomKeyword: (word: string, append: boolean) => void;
}

const INITIAL_LIMIT = 20;
const STEP_LIMIT = 10;

/**
 * 분석 페이지 좌측 사이드바
 * - 필터에서 복수 선택된 분류마다 접기/펼치기 가능한 `OO 키워드 순` div 노출
 * - 최초 20개 노출, `+` 버튼 클릭마다 10개씩 추가 노출
 * - Ctrl+클릭으로 현재 선택된 잔디그래프에 키워드 복수 선택/해제
 * - 맨 마지막에 사용자 키워드 직접 입력창 제공
 */
export function AnalysisSidebar({
  loading,
  selectedCategories,
  keywordQuery,
  rankingsByCategory,
  activeGraph,
  onKeywordClick,
  onAddCustomKeyword,
}: AnalysisSidebarProps) {
  const [collapsed, setCollapsed] = useState<Record<VisibleKeywordCategory, boolean>>({
    product: false,
    brand: false,
    general: false,
  });
  const [limits, setLimits] = useState<Record<VisibleKeywordCategory, number>>({
    product: INITIAL_LIMIT,
    brand: INITIAL_LIMIT,
    general: INITIAL_LIMIT,
  });
  const [customInput, setCustomInput] = useState('');

  const normalizedQuery = keywordQuery.trim().toLowerCase();
  const activeSet = new Set(activeGraph.keywords);

  const toggleCollapse = (cat: VisibleKeywordCategory) => {
    setCollapsed((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleLoadMore = (cat: VisibleKeywordCategory) => {
    setLimits((prev) => ({ ...prev, [cat]: prev[cat] + STEP_LIMIT }));
  };

  const handleSubmitCustom = (append: boolean) => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    onAddCustomKeyword(trimmed, append);
    setCustomInput('');
  };

  const activeCategories = VISIBLE_KEYWORD_CATEGORIES.filter((c) =>
    selectedCategories.includes(c.id)
  );

  return (
    <div className="analysis-sidebar">
      {loading ? (
        <p className="panel-empty">키워드를 분석하는 중…</p>
      ) : activeCategories.length === 0 ? (
        <p className="panel-empty">상단 필터에서 표시할 키워드 분류를 1개 이상 선택해 주세요.</p>
      ) : (
        <div className="kw-rank-sections">
          {activeCategories.map((cat) => {
            const rawList = rankingsByCategory[cat.id] || [];
            const filtered = normalizedQuery
              ? rawList.filter((item) => item.word.toLowerCase().includes(normalizedQuery))
              : rawList;
            const limit = limits[cat.id];
            const visibleItems = filtered.slice(0, limit);
            const remaining = Math.max(0, filtered.length - visibleItems.length);
            const isCollapsed = collapsed[cat.id];

            return (
              <div key={cat.id} className="kw-rank-section">
                <button
                  type="button"
                  className="kw-rank-section-head"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleCollapse(cat.id)}
                >
                  <span className="kw-rank-section-title">
                    {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    <span>{cat.sectionTitle}</span>
                  </span>
                  <span className="badge">{filtered.length}</span>
                </button>

                {!isCollapsed && (
                  <div className="kw-rank-section-body">
                    {visibleItems.length === 0 ? (
                      <p className="panel-empty" style={{ padding: '6px 4px' }}>
                        해당하는 키워드가 없습니다.
                      </p>
                    ) : (
                      <ul className="kw-sidebar-list">
                        {visibleItems.map((item, idx) => {
                          const isSelected = activeSet.has(item.word);
                          return (
                            <li key={item.word}>
                              <button
                                type="button"
                                className={`kw-sidebar-item ${isSelected ? 'is-active' : ''}`}
                                aria-pressed={isSelected}
                                title={`${item.word} (${item.count}건) — Ctrl+클릭으로 복수 선택/해제`}
                                onClick={(e) => onKeywordClick(item.word, e.ctrlKey || e.metaKey)}
                              >
                                <span className="kw-sidebar-left">
                                  <span className="kw-sidebar-rank">{idx + 1}</span>
                                  <span className="kw-sidebar-word">{item.word}</span>
                                </span>
                                <span className="kw-sidebar-cnt">{item.count}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {remaining > 0 && (
                      <button
                        type="button"
                        className="kw-more-btn"
                        onClick={() => handleLoadMore(cat.id)}
                        title={`${Math.min(STEP_LIMIT, remaining)}개 더 보기`}
                      >
                        <Plus size={13} />
                        <span>더 보기 (+{Math.min(STEP_LIMIT, remaining)} / 남은 {remaining}개)</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 맨 마지막: 사용자 키워드 직접 입력 */}
      <div className="kw-custom-box">
        <label className="panel-section-title" htmlFor="custom-keyword-input">
          사용자 키워드 입력
        </label>
        <form
          className="kw-custom-form"
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitCustom(false);
          }}
        >
          <input
            id="custom-keyword-input"
            type="text"
            className="kw-custom-input"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSubmitCustom(true);
              }
            }}
            placeholder="직접 키워드 입력…"
          />
          <div className="kw-custom-actions">
            <button type="submit" className="ctrl-btn">
              적용
            </button>
            <button
              type="button"
              className="ctrl-btn"
              title="현재 그래프의 기존 키워드에 추가로 복수 선택"
              onClick={() => handleSubmitCustom(true)}
            >
              + 추가
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * 키워드 분석 공용 상태 및 증분 JSON 로더 훅
 * - App 사이드바(AnalysisSidebar), AnalysisView(다중 잔디그래프), SettingsView(키워드 분류 설정)가
 *   동일한 누적 데이터와 AI/사용자 분류 결과를 실시간 공유한다.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHANNELS } from '../data/channels';
import type {
  GrassGraphState,
  KeywordCategory,
  KeywordRankItem,
  VisibleKeywordCategory,
} from '../types/keyword';
import type { ScheduleIndex, ScheduleItem } from '../types/schedule';
import {
  type DataSourceMode,
  fetchAnalysisCache,
  fetchChannelSchedule,
} from '../utils/dataSource';
import {
  buildDetectedBrandSet,
  classifyKeyword,
  classifyKeywordByAI,
  extractCandidateTokens,
} from '../utils/keywordClassifier';
import { BUILD_TAG } from '../version';

export interface FlatAnalysisRecord {
  date: string;
  channelCode: string;
  channelName: string;
  item: ScheduleItem;
  tokens: string[];
  searchText: string;
}

interface RawFlatRecord {
  date: string;
  channelCode: string;
  channelName: string;
  item: ScheduleItem;
}

interface UseAnalysisDataParams {
  enabled: boolean;
  computeKeywords?: boolean;
  scheduleIndex: ScheduleIndex | null;
  dataSourceMode: DataSourceMode;
  keywordOverrides: Record<string, KeywordCategory>;
}

export function useAnalysisData({
  enabled,
  computeKeywords = true,
  scheduleIndex,
  dataSourceMode,
  keywordOverrides,
}: UseAnalysisDataParams) {
  const [rawRecords, setRawRecords] = useState<RawFlatRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [graphs, setGraphs] = useState<GrassGraphState[]>([
    { id: 'graph-1', label: '잔디그래프 1', keywords: [], selectedDay: null },
    { id: 'graph-2', label: '잔디그래프 2', keywords: [], selectedDay: null },
  ]);
  const [activeGraphId, setActiveGraphId] = useState<string>('graph-1');

  const cacheRef = useRef<Map<string, RawFlatRecord[]>>(new Map());
  const prebuiltLoadedRef = useRef<string | null>(null);
  const nextGraphNumRef = useRef<number>(3);
  const defaultKeywordsSeededRef = useRef<boolean>(false);

  // 누적된 모든 채널×날짜 JSON 로드 (00:30 사전 빌드 캐시 우선 -> 미포함 신규 날짜만 증분 보충)
  useEffect(() => {
    if (!enabled || !scheduleIndex) return;
    let cancelled = false;

    const jobs: Array<{ code: string; name: string; date: string; cacheKey: string }> = [];
    for (const ch of CHANNELS) {
      const dates = scheduleIndex.channels[ch.code] || [];
      for (const date of dates) {
        const cnt = scheduleIndex.counts?.[ch.code]?.[date] ?? 0;
        const cacheKey = `${dataSourceMode}:${ch.code}:${date}:${cnt}`;
        jobs.push({ code: ch.code, name: ch.name, date, cacheKey });
      }
    }

    const loadAll = async () => {
      if (cacheRef.current.size === 0) {
        setLoading(true);
      }

      // 1) 아직 사전 캐시를 읽지 않았다면 analysis-cache.json 단 1회 로드로 대량 시딩
      const prebuiltMarker = `${dataSourceMode}:${scheduleIndex.updated_at || ''}`;
      if (prebuiltLoadedRef.current !== prebuiltMarker) {
        const prebuilt = await fetchAnalysisCache(dataSourceMode, prebuiltMarker);
        if (cancelled) return;
        prebuiltLoadedRef.current = prebuiltMarker;

        if (prebuilt) {
          const grouped = new Map<string, RawFlatRecord[]>();
          const cntByFile = new Map<string, number>();
          for (const key of prebuilt.included_keys || []) {
            const parts = key.split(':');
            if (parts.length === 3) {
              cntByFile.set(`${parts[0]}:${parts[1]}`, Number(parts[2]) || 0);
            }
          }

          for (const row of prebuilt.rows) {
            const [dIdx, chIdx, startTime, broadcastId, productName, brandName, category, price, productUrl] = row;
            const date = prebuilt.dates[dIdx];
            const chInfo = prebuilt.channels[chIdx];
            if (!date || !chInfo) continue;

            const fileId = `${chInfo.code}:${date}`;
            const cnt = cntByFile.get(fileId) ?? 0;
            const fullKey = `${dataSourceMode}:${chInfo.code}:${date}:${cnt}`;

            const item: ScheduleItem = {
              broadcast_id: broadcastId,
              start_time: startTime,
              end_time: '',
              program_name: '',
              broadcaster: null,
              product_id: '',
              product_name: productName,
              brand_name: brandName,
              category,
              is_representative: true,
              is_consultation: !price,
              normal_price: price,
              sale_price: price,
              benefit_price: price,
              discount_rate: null,
              free_shipping: false,
              benefit_tags: [],
              thumbnail_url: '',
              product_url: productUrl,
            };

            const rec: RawFlatRecord = {
              date,
              channelCode: chInfo.code,
              channelName: chInfo.name,
              item,
            };
            const arr = grouped.get(fullKey);
            if (arr) arr.push(rec);
            else grouped.set(fullKey, [rec]);
          }

          for (const [k, list] of grouped.entries()) {
            if (!cacheRef.current.has(k)) {
              cacheRef.current.set(k, list);
            }
          }
          // 0건 포함 파일도 캐시 완료로 마킹
          for (const key of prebuilt.included_keys || []) {
            const fullKey = `${dataSourceMode}:${key}`;
            if (!cacheRef.current.has(fullKey)) {
              cacheRef.current.set(fullKey, []);
            }
          }
        }
      }

      // 2) 사전 캐시에 아직 반영되지 않은 최신 수집 날짜만 증분 fetch
      const missing = jobs.filter((job) => !cacheRef.current.has(job.cacheKey));
      if (missing.length > 0) {
        await Promise.all(
          missing.map(async (job) => {
            try {
              const data = await fetchChannelSchedule(
                job.code,
                job.date,
                dataSourceMode,
                `${BUILD_TAG}-${job.cacheKey}`
              );
              const flat: RawFlatRecord[] = (data.items || []).map((item) => ({
                date: job.date,
                channelCode: job.code,
                channelName: job.name,
                item,
              }));
              cacheRef.current.set(job.cacheKey, flat);
            } catch {
              cacheRef.current.set(job.cacheKey, []);
            }
          })
        );
      }

      if (!cancelled) {
        setRawRecords(jobs.flatMap((j) => cacheRef.current.get(j.cacheKey) || []));
        setLoading(false);
      }
    };

    void loadAll();

    return () => {
      cancelled = true;
    };
  }, [enabled, scheduleIndex, dataSourceMode]);

  // 데이터 내 실제 brand_name 신호 추출 (키워드 순위가 필요한 화면에서만 계산)
  const detectedBrands = useMemo(() => {
    if (!computeKeywords) return new Set<string>();
    return buildDetectedBrandSet(rawRecords.map((r) => r.item));
  }, [rawRecords, computeKeywords]);

  // 토큰화 및 검색 문자열 결합 (collection 탭 등에서는 searchText만 생성해 15만 건 토큰화 스킵)
  const records = useMemo<FlatAnalysisRecord[]>(() => {
    return rawRecords.map((rec) => ({
      ...rec,
      tokens: computeKeywords ? extractCandidateTokens(rec.item, keywordOverrides) : [],
      searchText: `${rec.item.product_name} ${rec.item.brand_name || ''} ${rec.item.category || ''}`.toLowerCase(),
    }));
  }, [rawRecords, keywordOverrides, computeKeywords]);

  const scopedRecords = useMemo(() => {
    if (channelFilter === 'ALL') return records;
    return records.filter((r) => r.channelCode === channelFilter);
  }, [records, channelFilter]);

  // 전체 키워드 빈도 집계 + AI/사용자 분류 적용 (키워드 순위가 필요한 화면에서만 실행)
  const allRankedKeywords = useMemo<KeywordRankItem[]>(() => {
    if (!computeKeywords) return [];
    const freqMap = new Map<string, number>();
    for (const rec of scopedRecords) {
      for (const tok of rec.tokens) {
        freqMap.set(tok, (freqMap.get(tok) || 0) + 1);
      }
    }

    // 사용자 오버라이드에 있으나 현재 토큰에 안 잡힌 단어도 설정 편집을 위해 포함
    for (const word of Object.keys(keywordOverrides)) {
      if (!freqMap.has(word)) {
        freqMap.set(word, 0);
      }
    }

    const list: KeywordRankItem[] = [];
    for (const [word, count] of freqMap.entries()) {
      const aiCategory = classifyKeywordByAI(word, detectedBrands);
      const category = classifyKeyword(word, keywordOverrides, detectedBrands);
      list.push({
        word,
        count,
        category,
        aiCategory,
        isOverridden: Boolean(keywordOverrides[word]),
      });
    }

    return list.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'ko'));
  }, [scopedRecords, detectedBrands, keywordOverrides]);

  const rankingsByCategory = useMemo<Record<VisibleKeywordCategory, KeywordRankItem[]>>(() => {
    const grouped: Record<VisibleKeywordCategory, KeywordRankItem[]> = {
      product: [],
      brand: [],
      general: [],
    };
    for (const item of allRankedKeywords) {
      if (item.category === 'excluded') continue;
      if (item.count <= 0) continue;
      grouped[item.category].push(item);
    }
    return grouped;
  }, [allRankedKeywords]);

  const activeGraph = useMemo(
    () => graphs.find((g) => g.id === activeGraphId) || graphs[0],
    [graphs, activeGraphId]
  );

  // 최초 데이터 로드 시 기본 2개 그래프에 상품 1위 / 브랜드 1위 자동 적용
  useEffect(() => {
    if (defaultKeywordsSeededRef.current) return;
    const topProduct = rankingsByCategory.product[0]?.word;
    const topBrand = rankingsByCategory.brand[0]?.word;
    if (!topProduct && !topBrand) return;

    defaultKeywordsSeededRef.current = true;
    setGraphs((prev) =>
      prev.map((g) => {
        if (g.id === 'graph-1' && g.keywords.length === 0 && topProduct) {
          return { ...g, keywords: [topProduct] };
        }
        if (g.id === 'graph-2' && g.keywords.length === 0 && topBrand) {
          return { ...g, keywords: [topBrand] };
        }
        return g;
      })
    );
  }, [rankingsByCategory]);

  const handleKeywordClick = useCallback(
    (word: string, isMultiSelect: boolean) => {
      const trimmed = word.trim();
      if (!trimmed) return;
      defaultKeywordsSeededRef.current = true;
      setGraphs((prev) =>
        prev.map((g) => {
          if (g.id !== activeGraphId) return g;
          if (isMultiSelect) {
            const exists = g.keywords.includes(trimmed);
            const nextKeywords = exists
              ? g.keywords.filter((k) => k !== trimmed)
              : [...g.keywords, trimmed];
            return { ...g, keywords: nextKeywords };
          }
          // 일반 클릭: 단일 선택(이미 단독 선택 중이면 해제)
          const isSameSingle = g.keywords.length === 1 && g.keywords[0] === trimmed;
          return { ...g, keywords: isSameSingle ? [] : [trimmed] };
        })
      );
    },
    [activeGraphId]
  );

  const handleAddCustomKeyword = useCallback(
    (rawWord: string, append: boolean) => {
      const word = rawWord.trim();
      if (!word) return;
      setGraphs((prev) =>
        prev.map((g) => {
          if (g.id !== activeGraphId) return g;
          if (append) {
            if (g.keywords.includes(word)) return g;
            return { ...g, keywords: [...g.keywords, word] };
          }
          return { ...g, keywords: [word] };
        })
      );
    },
    [activeGraphId]
  );

  const handleRemoveGraphKeyword = useCallback((graphId: string, word: string) => {
    setGraphs((prev) =>
      prev.map((g) =>
        g.id === graphId ? { ...g, keywords: g.keywords.filter((k) => k !== word) } : g
      )
    );
  }, []);

  const handleClearGraphKeywords = useCallback((graphId: string) => {
    setGraphs((prev) => prev.map((g) => (g.id === graphId ? { ...g, keywords: [] } : g)));
  }, []);

  const handleAddGraph = useCallback(() => {
    const num = nextGraphNumRef.current++;
    const id = `graph-${num}`;
    setGraphs((prev) => [
      ...prev,
      { id, label: `잔디그래프 ${num}`, keywords: [], selectedDay: null },
    ]);
    setActiveGraphId(id);
  }, []);

  const handleRemoveGraph = useCallback((graphId: string) => {
    setGraphs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((g) => g.id !== graphId);
      setActiveGraphId((curr) => (curr === graphId ? next[0].id : curr));
      return next;
    });
  }, []);

  const handleSelectDay = useCallback((graphId: string, day: string | null) => {
    setGraphs((prev) => prev.map((g) => (g.id === graphId ? { ...g, selectedDay: day } : g)));
  }, []);

  return {
    records,
    scopedRecords,
    loading,
    channelFilter,
    setChannelFilter,
    allRankedKeywords,
    rankingsByCategory,
    graphs,
    activeGraph,
    activeGraphId,
    setActiveGraphId,
    handleKeywordClick,
    handleAddCustomKeyword,
    handleRemoveGraphKeyword,
    handleClearGraphKeywords,
    handleAddGraph,
    handleRemoveGraph,
    handleSelectDay,
  };
}

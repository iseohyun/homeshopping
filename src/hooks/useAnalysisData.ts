/**
 * @file useAnalysisData.ts
 * @description 키워드 분석 공용 상태 및 2단계 고속 로더 훅.
 *              1단계: 사전 집계된 analysis-summary.json (~360KB)을 즉시 로드해 0.2초 내로 순위·잔디를 렌더링한다.
 *              2단계: analysis-cache.json(상세 튜플)을 백그라운드에서 비동기 청크로 수화(hydrate)해 UI 프리즈 없이 상세 조회를 지원한다.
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
  type AnalysisSummaryPayload,
  type DataSourceMode,
  fetchAnalysisCache,
  fetchAnalysisSummary,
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

const CODE_TO_AI_CATEGORY: KeywordCategory[] = ['product', 'brand', 'general', 'excluded'];

function yieldTick(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

export function useAnalysisData({
  enabled,
  computeKeywords = true,
  scheduleIndex,
  dataSourceMode,
  keywordOverrides,
}: UseAnalysisDataParams) {
  const [summary, setSummary] = useState<AnalysisSummaryPayload | null>(null);
  const [rawRecords, setRawRecords] = useState<RawFlatRecord[]>([]);
  const [records, setRecords] = useState<FlatAnalysisRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [graphs, setGraphs] = useState<GrassGraphState[]>([
    { id: 'graph-1', label: '잔디그래프 1', keywords: [], selectedDay: null },
    { id: 'graph-2', label: '잔디그래프 2', keywords: [], selectedDay: null },
  ]);
  const [activeGraphId, setActiveGraphId] = useState<string>('graph-1');

  const cacheRef = useRef<Map<string, RawFlatRecord[]>>(new Map());
  const summaryLoadedRef = useRef<string | null>(null);
  const prebuiltLoadedRef = useRef<string | null>(null);
  const nextGraphNumRef = useRef<number>(3);
  const defaultKeywordsSeededRef = useRef<boolean>(false);

  // 1단계(즉시): analysis-summary.json 로드 -> 2단계(백그라운드): analysis-cache.json + 증분 파일 로드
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
      const marker = `${dataSourceMode}:${scheduleIndex.updated_at || ''}`;
      const hasAnyData = cacheRef.current.size > 0 || summaryLoadedRef.current === marker;
      if (!hasAnyData) {
        setLoading(true);
      }

      // 1) 경량 사전 집계 요약 캐시(analysis-summary.json ~360KB) 우선 로드
      let gotSummary = summaryLoadedRef.current === marker;
      if (!gotSummary) {
        const nextSummary = await fetchAnalysisSummary(dataSourceMode, marker);
        if (cancelled) return;
        if (nextSummary) {
          summaryLoadedRef.current = marker;
          setSummary(nextSummary);
          gotSummary = true;
          // 요약 캐시만으로 순위 + 잔디 즉시 표시 가능하므로 로딩 화면 즉시 해제
          setLoading(false);
        }
      }

      // 요약 캐시로 이미 화면이 그려졌다면 첫 페인트 이후 백그라운드에서 상세 캐시 수화
      if (gotSummary && prebuiltLoadedRef.current !== marker) {
        await new Promise((resolve) => window.setTimeout(resolve, 120));
        if (cancelled) return;
      }

      setDetailLoading(true);

      // 2) analysis-cache.json 단 1회 로드로 전체 상세 레코드 시딩
      if (prebuiltLoadedRef.current !== marker) {
        const prebuilt = await fetchAnalysisCache(dataSourceMode, marker);
        if (cancelled) return;
        prebuiltLoadedRef.current = marker;

        if (prebuilt) {
          const grouped = new Map<string, RawFlatRecord[]>();
          const cntByFile = new Map<string, number>();
          for (const key of prebuilt.included_keys || []) {
            const parts = key.split(':');
            if (parts.length === 3) {
              cntByFile.set(`${parts[0]}:${parts[1]}`, Number(parts[2]) || 0);
            }
          }

          const CHUNK = 12000;
          for (let start = 0; start < prebuilt.rows.length; start += CHUNK) {
            if (cancelled) return;
            const end = Math.min(start + CHUNK, prebuilt.rows.length);
            for (let i = start; i < end; i++) {
              const [
                dIdx,
                chIdx,
                startTime,
                broadcastId,
                productName,
                brandName,
                category,
                price,
                productUrl,
              ] = prebuilt.rows[i];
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
            if (gotSummary) await yieldTick();
          }

          for (const [k, list] of grouped.entries()) {
            if (!cacheRef.current.has(k)) {
              cacheRef.current.set(k, list);
            }
          }
          for (const key of prebuilt.included_keys || []) {
            const fullKey = `${dataSourceMode}:${key}`;
            if (!cacheRef.current.has(fullKey)) {
              cacheRef.current.set(fullKey, []);
            }
          }
        }
      }

      // 3) 사전 캐시에 아직 반영되지 않은 최신 수집 날짜만 증분 fetch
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
        setDetailLoading(false);
      }
    };

    void loadAll();

    return () => {
      cancelled = true;
    };
  }, [enabled, scheduleIndex, dataSourceMode]);

  // 15만 건 토큰화 및 검색 문자열 결합을 비동기 청크로 실행해 메인 스레드 블로킹 차단
  useEffect(() => {
    if (rawRecords.length === 0) {
      setRecords([]);
      return;
    }

    let cancelled = false;
    const CHUNK = 6000;

    const buildRecordsAsync = async () => {
      const out = new Array<FlatAnalysisRecord>(rawRecords.length);
      for (let start = 0; start < rawRecords.length; start += CHUNK) {
        if (cancelled) return;
        const end = Math.min(start + CHUNK, rawRecords.length);
        for (let i = start; i < end; i++) {
          const rec = rawRecords[i];
          out[i] = {
            ...rec,
            tokens: computeKeywords ? extractCandidateTokens(rec.item, keywordOverrides) : [],
            searchText: `${rec.item.product_name} ${rec.item.brand_name || ''} ${rec.item.category || ''}`.toLowerCase(),
          };
        }
        if (end < rawRecords.length) {
          await yieldTick();
        }
      }
      if (!cancelled) {
        setRecords(out);
      }
    };

    void buildRecordsAsync();

    return () => {
      cancelled = true;
    };
  }, [rawRecords, keywordOverrides, computeKeywords]);

  // 데이터 내 실제 brand_name 신호 추출 (상세 레코드가 준비된 뒤 키워드 순위가 필요한 화면에서만 계산)
  const detectedBrands = useMemo(() => {
    if (!computeKeywords || records.length === 0) return new Set<string>();
    return buildDetectedBrandSet(rawRecords.map((r) => r.item));
  }, [rawRecords, records.length, computeKeywords]);

  const scopedRecords = useMemo(() => {
    if (channelFilter === 'ALL') return records;
    return records.filter((r) => r.channelCode === channelFilter);
  }, [records, channelFilter]);

  // 전체 키워드 빈도 집계 + AI/사용자 분류 적용
  // 상세 레코드 수화 전에는 사전 집계된 summary.keywords로 즉시 렌더링 (< 1ms)
  const allRankedKeywords = useMemo<KeywordRankItem[]>(() => {
    if (!computeKeywords) return [];

    if (records.length === 0 && summary) {
      const chIdx =
        channelFilter === 'ALL'
          ? -1
          : summary.channels.findIndex((c) => c.code === channelFilter);
      const seen = new Set<string>();
      const list: KeywordRankItem[] = [];

      for (const [word, aiCatCode, total, byCh] of summary.keywords) {
        const count = chIdx >= 0 ? (byCh[chIdx] ?? 0) : total;
        const aiCategory = CODE_TO_AI_CATEGORY[aiCatCode] ?? 'general';
        const category = keywordOverrides[word] ?? aiCategory;
        seen.add(word);
        list.push({
          word,
          count,
          category,
          aiCategory,
          isOverridden: Boolean(keywordOverrides[word]),
        });
      }

      for (const [word, overrideCat] of Object.entries(keywordOverrides)) {
        if (seen.has(word)) continue;
        const aiCategory = classifyKeywordByAI(word);
        list.push({
          word,
          count: 0,
          category: overrideCat,
          aiCategory,
          isOverridden: true,
        });
      }

      return list.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'ko'));
    }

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
  }, [records.length, summary, channelFilter, scopedRecords, detectedBrands, keywordOverrides, computeKeywords]);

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

  const totalRecordCount =
    records.length > 0 ? records.length : (summary?.total_records ?? 0);

  return {
    summary,
    records,
    scopedRecords,
    totalRecordCount,
    loading,
    detailLoading,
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

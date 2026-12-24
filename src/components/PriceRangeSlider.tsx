/**
 * @file PriceRangeSlider.tsx
 * @description DB 필터 서랍용 로그 스케일·5단위 자석 듀얼 핸들 가격 범위 슬라이더 컴포넌트.
 */
import { useMemo } from 'react';
import {
  buildLogMagnetSteps,
  findNearestStepIndex,
  formatShortPrice,
} from '../utils/priceScale';

interface PriceRangeSliderProps {
  dataMin: number;
  dataMax: number;
  priceMin: number | null;
  priceMax: number | null;
  onChange: (nextMin: number | null, nextMax: number | null) => void;
}

/**
 * SPEC 3.2 — 로그 스케일 + 5단위 자석 스냅 듀얼 가격 범위 바
 */
export function PriceRangeSlider({
  dataMin,
  dataMax,
  priceMin,
  priceMax,
  onChange,
}: PriceRangeSliderProps) {
  const steps = useMemo(() => buildLogMagnetSteps(dataMin, dataMax), [dataMin, dataMax]);
  const lastIdx = Math.max(1, steps.length - 1);

  const minIdx = findNearestStepIndex(steps, priceMin, 0);
  const maxIdx = findNearestStepIndex(steps, priceMax, lastIdx);

  const safeMinIdx = Math.min(minIdx, maxIdx);
  const safeMaxIdx = Math.max(minIdx, maxIdx);

  const leftPct = (safeMinIdx / lastIdx) * 100;
  const rightPct = (safeMaxIdx / lastIdx) * 100;

  const handleMinChange = (rawIdx: number) => {
    const nextMinIdx = Math.min(rawIdx, safeMaxIdx);
    const nextMinVal = nextMinIdx === 0 ? null : steps[nextMinIdx];
    const nextMaxVal = safeMaxIdx === lastIdx ? null : steps[safeMaxIdx];
    onChange(nextMinVal, nextMaxVal);
  };

  const handleMaxChange = (rawIdx: number) => {
    const nextMaxIdx = Math.max(rawIdx, safeMinIdx);
    const nextMinVal = safeMinIdx === 0 ? null : steps[safeMinIdx];
    const nextMaxVal = nextMaxIdx === lastIdx ? null : steps[nextMaxIdx];
    onChange(nextMinVal, nextMaxVal);
  };

  const displayMin = steps[safeMinIdx];
  const displayMax = steps[safeMaxIdx];
  const isDefault = safeMinIdx === 0 && safeMaxIdx === lastIdx;

  // 대표 눈금 4개 표시 (최소, 1/3, 2/3, 최대)
  const tickIndices = [0, Math.round(lastIdx / 3), Math.round((lastIdx * 2) / 3), lastIdx];

  return (
    <div className="price-slider-wrap">
      <div className="price-slider-readout">
        <strong>
          {formatShortPrice(displayMin)} ~ {formatShortPrice(displayMax)}
        </strong>
        <span className="price-slider-hint">
          {isDefault ? '전체 (로그 · 5단위 자석)' : '로그 · 5단위 자석 적용'}
        </span>
      </div>

      <div className="price-slider-track-box">
        <div className="price-slider-rail" />
        <div
          className="price-slider-fill"
          style={{ left: `${leftPct}%`, width: `${Math.max(0, rightPct - leftPct)}%` }}
        />
        <input
          type="range"
          className="price-range-input"
          min={0}
          max={lastIdx}
          step={1}
          value={safeMinIdx}
          aria-label="최소 가격"
          onChange={(e) => handleMinChange(Number(e.target.value))}
        />
        <input
          type="range"
          className="price-range-input"
          min={0}
          max={lastIdx}
          step={1}
          value={safeMaxIdx}
          aria-label="최대 가격"
          onChange={(e) => handleMaxChange(Number(e.target.value))}
        />
      </div>

      <div className="price-slider-ticks">
        {tickIndices.map((idx, i) => (
          <span key={`${idx}-${i}`}>{formatShortPrice(steps[idx])}</span>
        ))}
      </div>
    </div>
  );
}

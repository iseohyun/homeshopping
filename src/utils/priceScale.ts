/**
 * SPEC 3.2 — 가격 범위 필터용 로그 스케일 + 5단위 자석(스냅) 계산 유틸
 *
 * 주어진 최소값 ~ 최대값 구간을 로그 스케일(0..N 인덱스)로 변환하고,
 * 각 자릿수(천원대 · 만원대 · 십만원대 · 백만원대)에서 5단위 눈금
 * (예: 0, 5천, 1만, 1.5만, 2만 ... 5만, 10만, 15만 ... 50만, 100만, 150만 ...)에
 * 자석처럼 스냅되는 단계 배열을 생성한다.
 */

export function buildLogMagnetSteps(minPrice: number, maxPrice: number): number[] {
  const safeMin = Math.max(0, Math.floor(minPrice));
  const safeMax = Math.max(safeMin + 5000, Math.ceil(maxPrice));
  const set = new Set<number>();

  // 최소값은 아래 5천원 단위(또는 0)로, 최대값은 위 5천/5만 단위로 여유 포함
  set.add(0);

  // 각 10배수 자릿수마다 5단위 눈금 생성 (1,000 ~ 100,000,000)
  // 예: decade=10000 -> step=5000 -> 10000, 15000, 20000, ..., 95000
  //     decade=100000 -> step=50000 -> 100000, 150000, 200000, ..., 950000
  //     decade=1000000 -> step=500000 -> 1000000, 1500000, ...
  for (let decade = 1000; decade <= safeMax * 2; decade *= 10) {
    const step = decade / 2; // 5단위 (500, 5000, 50000, 500000...)
    for (let v = decade; v < decade * 10; v += step) {
      if (v >= safeMin * 0.5 && v <= safeMax * 1.1) {
        set.add(Math.round(v));
      }
    }
  }

  // 실제 데이터 범위의 하한/상한 5단위 경계 보장
  const snapDown = (v: number) => {
    if (v <= 0) return 0;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    const unit = Math.max(500, mag / 2);
    return Math.floor(v / unit) * unit;
  };
  const snapUp = (v: number) => {
    if (v <= 0) return 5000;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    const unit = Math.max(500, mag / 2);
    return Math.ceil(v / unit) * unit;
  };

  const floorMin = snapDown(safeMin);
  const ceilMax = snapUp(safeMax);
  set.add(floorMin);
  set.add(ceilMax);

  const steps = Array.from(set)
    .filter((v) => v >= floorMin && v <= ceilMax)
    .sort((a, b) => a - b);

  return steps.length >= 2 ? steps : [0, 10000, 50000, 100000, 500000, 1000000];
}

export function findNearestStepIndex(steps: number[], price: number | null, fallbackIndex: number): number {
  if (price === null || steps.length === 0) return fallbackIndex;
  let bestIdx = 0;
  let bestDiff = Math.abs(steps[0] - price);
  for (let i = 1; i < steps.length; i++) {
    const diff = Math.abs(steps[i] - price);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function formatShortPrice(price: number): string {
  if (price === 0) return '0원';
  if (price >= 10000) {
    const man = price / 10000;
    return Number.isInteger(man) ? `${man.toLocaleString('ko-KR')}만원` : `${man.toLocaleString('ko-KR')}만원`;
  }
  return `${price.toLocaleString('ko-KR')}원`;
}

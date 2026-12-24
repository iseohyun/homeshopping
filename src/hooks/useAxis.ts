/**
 * @file useAxis.ts
 * @description Common GUI 세 칸 반응형 축(mobile ≤600px / half 601~1279px / full ≥1280px)을 matchMedia로 구독하는 훅.
 */
import { useEffect, useState } from 'react';

/**
 * 세 칸 축 (Common GUI 「화면」 › 세 칸 축, 틀은 공유 파일 styles/shell.css).
 * 모바일 600px 이하(레일 · 패널이 한 서랍) · 반쪽 601 ~ 1279px(패널이 본문 위에 덮어 열림) · 전체 1280px 이상(패널이 본문을 밂).
 * 숫자는 shell.css의 미디어 쿼리와 같아야 한다.
 */
export const AXIS_BP = { phone: 600, full: 1280 } as const;
export type Axis = 'mobile' | 'half' | 'full';

const phoneQ = `(max-width: ${AXIS_BP.phone}px)`;
const fullQ = `(min-width: ${AXIS_BP.full}px)`;

function readAxis(): Axis {
  if (typeof window === 'undefined') return 'full';
  if (window.matchMedia(phoneQ).matches) return 'mobile';
  return window.matchMedia(fullQ).matches ? 'full' : 'half';
}

export function useAxis(): Axis {
  const [axis, setAxis] = useState<Axis>(readAxis);
  useEffect(() => {
    const qs = [window.matchMedia(phoneQ), window.matchMedia(fullQ)];
    const on = () => setAxis(readAxis());
    qs.forEach((q) => q.addEventListener('change', on));
    return () => qs.forEach((q) => q.removeEventListener('change', on));
  }, []);
  return axis;
}

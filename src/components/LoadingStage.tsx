/**
 * @file LoadingStage.tsx
 * @description 데이터 로딩 중 화면 정중앙에 애니메이션 로고와 타이핑 애니메이션 멘트를 표시하는 공용 로딩 스테이지 컴포넌트.
 *              완성 문장 길이를 미리 확보한 상태에서 좌→우로 타이핑하고, 지우기 없이 일정 시간 대기 후 다음 문구로 전환한다.
 */
import { useEffect, useState } from 'react';

interface LoadingStageProps {
  /** 순환 타이핑할 안내 멘트 목록 */
  messages: string[];
  /** 하단 보조 라벨 (예: 홈쇼핑 DB) */
  subtitle?: string;
}

const TYPE_SPEED_MS = 46;
const HOLD_AFTER_TYPED_MS = 1600;

export function LoadingStage({ messages, subtitle = '홈쇼핑 DB' }: LoadingStageProps) {
  const safeMessages = messages.length > 0 ? messages : ['데이터를 불러오는 중입니다...'];
  const [msgIdx, setMsgIdx] = useState<number>(0);
  const [charCount, setCharCount] = useState<number>(0);

  const currentText = safeMessages[msgIdx % safeMessages.length];

  useEffect(() => {
    // 모션 감소 환경에서는 첫 문장을 즉시 고정 출력
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setCharCount(currentText.length);
      return;
    }

    if (charCount < currentText.length) {
      const timer = window.setTimeout(() => {
        setCharCount((c) => c + 1);
      }, TYPE_SPEED_MS);
      return () => window.clearTimeout(timer);
    }

    // 단일 문장이면 끝까지 타이핑 후 유지
    if (safeMessages.length <= 1) return;

    // 지우는 애니메이션 없이 일정 시간 대기 후 다음 문구를 처음부터 좌→우로 타이핑
    const holdTimer = window.setTimeout(() => {
      setCharCount(0);
      setMsgIdx((idx) => (idx + 1) % safeMessages.length);
    }, HOLD_AFTER_TYPED_MS);
    return () => window.clearTimeout(holdTimer);
  }, [charCount, currentText, safeMessages.length]);

  const displayed = currentText.slice(0, charCount);

  return (
    <div className="loading-stage" role="status" aria-live="polite" aria-busy="true">
      <div className="loading-logo-wrap" aria-hidden="true">
        <span className="loading-logo-ring" />
        <span className="loading-logo-ring is-delayed" />
        <div className="loading-logo-badge">
          <svg
            className="loading-logo-svg"
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* TV 안테나 */}
            <path
              d="M17 8L24 14L31 8"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* TV 본체 */}
            <rect
              x="7"
              y="14"
              width="34"
              height="24"
              rx="5"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            {/* 실시간 방송 이퀄라이저 막대 3개 */}
            <rect className="loading-eq-bar bar-1" x="15" y="22" width="3.5" height="10" rx="1.75" />
            <rect className="loading-eq-bar bar-2" x="22.25" y="19" width="3.5" height="13" rx="1.75" />
            <rect className="loading-eq-bar bar-3" x="29.5" y="24" width="3.5" height="8" rx="1.75" />
            {/* 스탠드 */}
            <path
              d="M18 42H30"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* 완성 문장 길이를 미리 확보(ghost)하고, 좌→우로 펼쳐지도록 오버레이 */}
      <p className="loading-typing-line">
        <span className="loading-typing-ghost" aria-hidden="true">
          {currentText}
        </span>
        <span className="loading-typing-live">
          <span>{displayed}</span>
          <span className="loading-typing-cursor" aria-hidden="true" />
        </span>
      </p>
      <span className="loading-subtitle">{subtitle}</span>
    </div>
  );
}

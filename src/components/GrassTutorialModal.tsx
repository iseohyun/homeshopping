/**
 * @file GrassTutorialModal.tsx
 * @description 첫 방문 사용자를 위한 키워드 잔디 그래프 사용법 안내 모달 컴포넌트.
 */
import { useEffect } from 'react';
import { X } from 'lucide-react';
import { BUILD_TAG } from '../version';

interface GrassTutorialModalProps {
  open: boolean;
  onClose: () => void;
}

export const GRASS_TUTORIAL_SEEN_KEY = 'homeshopping_grass_tutorial_seen_v1';

/**
 * 잔디 그래프 사용법 튜토리얼 동영상 모달
 * - 잔디 그래프 탭 최초 진입 시 자동 재생
 * - 상단 '?' 버튼 클릭 시 언제든 다시 재생 가능
 */
export function GrassTutorialModal({ open, onClose }: GrassTutorialModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="tutorial-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="잔디 그래프 사용법 안내"
      onClick={onClose}
    >
      <div className="tutorial-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="tutorial-modal-head">
          <h2>잔디 그래프 사용법</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="튜토리얼 닫기"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="tutorial-video-wrap">
          <video
            className="tutorial-video"
            src={`./media/grass-tutorial.mp4?v=${BUILD_TAG}`}
            autoPlay
            loop
            muted
            playsInline
            controls
          />
        </div>

        <ol className="tutorial-steps">
          <li>
            <strong>복수 선택</strong>: 키워드를 클릭한 뒤 <kbd>Ctrl</kbd>+클릭으로 여러 키워드를 함께 추가합니다.
          </li>
          <li>
            <strong>그래프 비교</strong>: <strong>그래프 추가</strong> 후 다른 분류(브랜드 등)의 키워드를 선택해 나란히 비교합니다.
          </li>
          <li>
            <strong>선택 해제</strong>: 원하는 그래프를 클릭한 뒤 <kbd>Ctrl</kbd>+클릭으로 개별 키워드를 제거할 수 있습니다.
          </li>
        </ol>

        <div className="tutorial-modal-foot">
          <button type="button" className="ctrl-btn is-active" onClick={onClose}>
            확인
          </button>
        </div>
      </div>
    </div>
  );
}

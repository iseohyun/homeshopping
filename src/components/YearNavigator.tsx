/**
 * @file YearNavigator.tsx
 * @description 잔디 그래프의 연도 이동(이전/다음 연도 및 직접 선택 드롭다운) 네비게이터 컴포넌트.
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface YearNavigatorProps {
  year: number;
  availableYears: number[];
  onChangeYear: (year: number) => void;
}

/**
 * 로그 스케일 기반 잔디 히트맵 단계 (0 ~ 4)
 * - 선택된 연도·조건의 최고 일일 빈도(maxCount)를 기준으로 로그 정규화한다.
 * - 최고치가 1건인 경우 1건이 곧 최고 밀도(4단계)로 칠해진다.
 */
export function getLogHeatLevel(count: number, maxCount: number): number {
  if (count <= 0 || maxCount <= 0) return 0;
  if (maxCount === 1 || count >= maxCount) return 4;
  const ratio = Math.log(count + 1) / Math.log(maxCount + 1);
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

/**
 * 연도 이동 및 직접 선택 컨트롤: ◀ 2027 ▶
 * - 좌우 화살표로 연도 증감
 * - 중앙 연도 클릭 시 보유 연도 목록 선택 및 직접 연도 입력 팝오버 표시
 */
export function YearNavigator({ year, availableYears, onChangeYear }: YearNavigatorProps) {
  const [open, setOpen] = useState(false);
  const [inputVal, setInputVal] = useState(String(year));
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInputVal(String(year));
  }, [year]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleApplyInput = () => {
    const parsed = Number(inputVal.trim());
    if (Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100) {
      onChangeYear(parsed);
      setOpen(false);
    }
  };

  return (
    <div className="year-nav" ref={wrapRef}>
      <button
        type="button"
        className="ctrl-btn year-nav-arrow"
        aria-label={`${year - 1}년으로 이동`}
        title={`${year - 1}년`}
        onClick={() => onChangeYear(year - 1)}
      >
        <ChevronLeft size={14} />
      </button>

      <button
        type="button"
        className={`ctrl-btn year-nav-label ${open ? 'is-active' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="클릭하여 연도 직접 선택"
        onClick={() => setOpen((prev) => !prev)}
      >
        {year}
      </button>

      <button
        type="button"
        className="ctrl-btn year-nav-arrow"
        aria-label={`${year + 1}년으로 이동`}
        title={`${year + 1}년`}
        onClick={() => onChangeYear(year + 1)}
      >
        <ChevronRight size={14} />
      </button>

      {open && (
        <div className="year-nav-popover" role="dialog" aria-label="연도 선택">
          {availableYears.length > 0 && (
            <div className="year-nav-list">
              {availableYears.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  className={`ctrl-btn year-nav-option ${yr === year ? 'is-active' : ''}`}
                  onClick={() => {
                    onChangeYear(yr);
                    setOpen(false);
                  }}
                >
                  {yr}년
                </button>
              ))}
            </div>
          )}
          <form
            className="year-nav-direct"
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyInput();
            }}
          >
            <input
              type="number"
              min={2000}
              max={2100}
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              aria-label="연도 직접 입력"
              className="year-nav-input"
            />
            <button type="submit" className="ctrl-btn">
              이동
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

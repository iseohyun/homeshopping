/**
 * 대한민국 주요 공휴일 조회 유틸 (잔디 1년 보기 `휴일표시` 표준용)
 * - 고정 양력 공휴일 + 2024~2028 주요 음력·대체 공휴일 매핑
 */

const FIXED_SOLAR_HOLIDAYS: Record<string, { name: string; badge: string }> = {
  '01-01': { name: '신정', badge: '신' },
  '03-01': { name: '삼일절', badge: '31' },
  '05-05': { name: '어린이날', badge: '어' },
  '06-06': { name: '현충일', badge: '현' },
  '08-15': { name: '광복절', badge: '광' },
  '10-03': { name: '개천절', badge: '개' },
  '10-09': { name: '한글날', badge: '한' },
  '12-25': { name: '성탄절', badge: '성' },
};

const YEAR_SPECIFIC_HOLIDAYS: Record<string, { name: string; badge: string }> = {
  // 2025
  '2025-01-28': { name: '설날 연휴', badge: '설' },
  '2025-01-29': { name: '설날', badge: '설' },
  '2025-01-30': { name: '설날 연휴', badge: '설' },
  '2025-03-03': { name: '삼일절 대체공휴일', badge: '31' },
  '2025-05-05': { name: '어린이날 · 부처님오신날', badge: '어' },
  '2025-05-06': { name: '어린이날 대체공휴일', badge: '어' },
  '2025-10-05': { name: '추석 연휴', badge: '추' },
  '2025-10-06': { name: '추석', badge: '추' },
  '2025-10-07': { name: '추석 연휴', badge: '추' },
  '2025-10-08': { name: '추석 대체공휴일', badge: '추' },
  // 2026
  '2026-02-16': { name: '설날 연휴', badge: '설' },
  '2026-02-17': { name: '설날', badge: '설' },
  '2026-02-18': { name: '설날 연휴', badge: '설' },
  '2026-03-02': { name: '삼일절 대체공휴일', badge: '31' },
  '2026-05-24': { name: '부처님오신날', badge: '부' },
  '2026-05-25': { name: '부처님오신날 대체공휴일', badge: '부' },
  '2026-06-03': { name: '지방선거일', badge: '선' },
  '2026-08-17': { name: '광복절 대체공휴일', badge: '광' },
  '2026-09-24': { name: '추석 연휴', badge: '추' },
  '2026-09-25': { name: '추석', badge: '추' },
  '2026-09-26': { name: '추석 연휴', badge: '추' },
  '2026-10-05': { name: '개천절 대체공휴일', badge: '개' },
  // 2027
  '2027-02-06': { name: '설날 연휴', badge: '설' },
  '2027-02-07': { name: '설날', badge: '설' },
  '2027-02-08': { name: '설날 연휴', badge: '설' },
  '2027-02-09': { name: '설날 대체공휴일', badge: '설' },
  '2027-05-13': { name: '부처님오신날', badge: '부' },
  '2027-08-16': { name: '광복절 대체공휴일', badge: '광' },
  '2027-09-14': { name: '추석 연휴', badge: '추' },
  '2027-09-15': { name: '추석', badge: '추' },
  '2027-09-16': { name: '추석 연휴', badge: '추' },
  '2027-10-04': { name: '개천절 대체공휴일', badge: '개' },
  '2027-10-11': { name: '한글날 대체공휴일', badge: '한' },
  '2027-12-27': { name: '성탄절 대체공휴일', badge: '성' },
};

export interface HolidayInfo {
  name: string;
  badge: string;
}

export function getKoreanHoliday(isoDate: string): HolidayInfo | null {
  if (!isoDate || isoDate.length < 10) return null;
  const specific = YEAR_SPECIFIC_HOLIDAYS[isoDate];
  if (specific) return specific;
  const mmdd = isoDate.slice(5, 10);
  return FIXED_SOLAR_HOLIDAYS[mmdd] || null;
}

export function isSundayIso(isoDate: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return false;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

/** KST(UTC+9) 기준 오늘 날짜(YYYY-MM-DD)를 반환한다. */
export function getKstTodayIso(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

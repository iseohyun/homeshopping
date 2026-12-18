/**
 * SPEC 2.2 — 크롤링 대상 국내 TV홈쇼핑 7개사 정의
 * 빅4 (CJ온스타일 · 현대홈쇼핑 · GS샵 · 롯데홈쇼핑) + 특화 3사 (NS홈쇼핑 · 홈앤쇼핑 · 공영홈쇼핑)
 */

export type ChannelGroup = 'big4' | 'specialized';

export interface HomeShoppingChannel {
  code: string;
  name: string;
  group: ChannelGroup;
  groupLabel: string;
  scheduleUrl: string;
  focus: string;
}

export const CHANNELS: HomeShoppingChannel[] = [
  {
    code: 'CJ',
    name: 'CJ온스타일',
    group: 'big4',
    groupLabel: '빅4 TV홈쇼핑',
    scheduleUrl: 'https://www.cjonstyle.net/index.jsp',
    focus: '패션·뷰티·리빙·모바일 라이브커머스 강세',
  },
  {
    code: 'HMALL',
    name: '현대홈쇼핑',
    group: 'big4',
    groupLabel: '빅4 TV홈쇼핑',
    scheduleUrl: 'https://www.hmall.com',
    focus: '프리미엄 패션·식품·주얼리·생활가전',
  },
  {
    code: 'GS',
    name: 'GS샵',
    group: 'big4',
    groupLabel: '빅4 TV홈쇼핑',
    scheduleUrl: 'https://www.gsshop.com/shop/tv/tvScheduleMain.gs',
    focus: '단독 브랜드(PB)·패션·뷰티·건강기능식품',
  },
  {
    code: 'LOTTE',
    name: '롯데홈쇼핑',
    group: 'big4',
    groupLabel: '빅4 TV홈쇼핑',
    scheduleUrl: 'https://www.lotteimall.com',
    focus: '패션·뷰티·건강기능식품·리빙',
  },
  {
    code: 'NS',
    name: 'NS홈쇼핑',
    group: 'specialized',
    groupLabel: '특화 TV홈쇼핑 3사',
    scheduleUrl: 'https://www.nsmall.com',
    focus: '식품·농축수산물·건강기능식품 특화',
  },
  {
    code: 'HNS',
    name: '홈앤쇼핑',
    group: 'specialized',
    groupLabel: '특화 TV홈쇼핑 3사',
    scheduleUrl: 'https://www.hnsmall.com',
    focus: '중소기업 우수 상품·생활·패션 특화',
  },
  {
    code: 'GONGYOUNG',
    name: '공영홈쇼핑',
    group: 'specialized',
    groupLabel: '특화 TV홈쇼핑 3사',
    scheduleUrl: 'https://www.gongyoung.kr',
    focus: '100% 국내 중소기업 제품·농축수산물 공익 채널',
  },
];

export const COMMON_CRAWL_FIELDS = [
  {
    category: '채널 메타',
    fields: '채널 코드(channel_code), 채널명(channel_name), 조회 기준일(broadcast_date)',
    coverage: '7개사 전체 공통',
  },
  {
    category: '방송 스케줄',
    fields: '방송 고유 ID, 프로그램/방송명, 시작 시각(HH:MM), 종료 시각(HH:MM), 방송 길이(분), 방송 상태(예정/생방송/종료), 생방송·재방송 구분',
    coverage: '7개사 전체 공통',
  },
  {
    category: '상품 기본 정보',
    fields: '상품 코드, 상품명(구성·용량 포함), 대표 상품 여부(1방송 N상품), 대표 이미지 URL, 상세 페이지 URL, 카테고리',
    coverage: '7개사 전체 공통',
  },
  {
    category: '가격 정보',
    fields: '정상가(정가), 판매가(방송가), 할인율(%), 최종 혜택가(앱 할인/일시불 할인 적용가)',
    coverage: '7개사 전체 공통 (표기 방식 정규화 필요)',
  },
  {
    category: '혜택 · 배송 조건',
    fields: '무료배송 여부, 무이자 할부 개월 수, 제휴 카드 청구/즉시 할인, 적립금/사은품 안내',
    coverage: '대부분 공통 (세부 항목은 일부 선택 제공)',
  },
];

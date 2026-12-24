/**
 * SPEC 2.4 — 누적 JSON 편성표 데이터 타입 정의
 */

export type CrawlCompleteness = 'final' | 'partial' | 'preview';

export interface ScheduleIndex {
  updated_at: string;
  channels: Record<string, string[]>;
  counts: Record<string, Record<string, number>>;
  sizes?: Record<string, Record<string, number>>;
  scanned_at?: Record<string, Record<string, string>>;
  completeness?: Record<string, Record<string, CrawlCompleteness>>;
}

export interface ScheduleItem {
  broadcast_id: string;
  start_time: string;
  end_time: string;
  program_name: string;
  broadcaster: string | null;
  product_id: string;
  product_name: string;
  brand_name: string | null;
  category: string | null;
  is_representative: boolean;
  is_consultation: boolean;
  normal_price: number | null;
  sale_price: number | null;
  benefit_price: number | null;
  discount_rate: number | null;
  free_shipping: boolean;
  benefit_tags: string[];
  thumbnail_url: string;
  product_url: string;
  raw?: unknown;
}

export interface ChannelDailySchedule {
  channel_code: string;
  channel_name: string;
  broadcast_date: string;
  crawled_at: string;
  source_url: string;
  total_broadcasts: number;
  total_items: number;
  items: ScheduleItem[];
}

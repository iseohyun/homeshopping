/**
 * SPEC 2.5 — 탈부착형 채널 어댑터 레지스트리
 * 홈페이지 개편 등으로 특정 채널 크롤러를 교체/중단해야 할 때
 * 해당 파일만 수정하거나 enabled: false로 비활성화하면 나머지 채널에 영향 없이 분리된다.
 */
import { cjAdapter } from './cj.mjs';
import { hmallAdapter } from './hmall.mjs';
import { gsAdapter } from './gs.mjs';
import { lotteAdapter } from './lotte.mjs';
import { nsAdapter } from './ns.mjs';
import { hnsAdapter } from './hns.mjs';
import { gongyoungAdapter } from './gongyoung.mjs';

export const ADAPTERS = [
  cjAdapter,
  hmallAdapter,
  gsAdapter,
  lotteAdapter,
  nsAdapter,
  hnsAdapter,
  gongyoungAdapter,
];

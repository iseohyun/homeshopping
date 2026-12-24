/**
 * Common GUI v0.8.0 최신 버전 자동·수동 동기화 유틸 (cg-update.js 표준 준수)
 * - YYYYMMDDvN 단조 증가 비교(isNewerBuildTag)로 구판 캐시 무한 리로드 방지
 * - 유휴 시점 자동 적용 + sessionStorage 1회 무한 리로드 가드 + 폴백 배너
 * - 패널/정보 버전 클릭 시 즉시 수동 확인 + 앱 셸 캐시 정리 + 새로고침
 */

function parseBuildTag(v: string | null | undefined): [number, number] | null {
  const m = /^(\d{8})v(\d+)$/i.exec(String(v || '').trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function isNewerBuildTag(remote: string | null | undefined, local: string): boolean {
  if (!remote || !local || remote === local) return false;
  const r = parseBuildTag(remote);
  const l = parseBuildTag(local);
  if (r && l) return r[0] !== l[0] ? r[0] > l[0] : r[1] > l[1];
  return remote !== local;
}

export async function purgeShellCaches(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch (err) {
    console.warn('[versionSync] SW update 실패:', err);
  }
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => !/^(geo|transit|trail|tiles?)-v\d+/i.test(k))
          .map((k) => caches.delete(k).catch(() => {}))
      );
    }
  } catch (err) {
    console.warn('[versionSync] cache delete 실패:', err);
  }
}

export interface VersionCheckerOptions {
  appId: string;
  localVersion: string;
  isIdle: () => boolean;
  onToast: (msg: string) => void;
  onFallbackBanner?: (remoteVersion: string, reloadNow: () => void) => void;
}

export function createVersionChecker(opts: VersionCheckerOptions) {
  const guardKey = `cg_upd_reloaded_${opts.appId}`;
  const cooldownMs = 60_000;
  const intervalMs = 30 * 60 * 1000;

  let lastCheck = 0;
  let applying = false;
  let timer: number | null = null;
  let initTimer: number | null = null;

  async function applyReload(remoteVer: string) {
    if (applying) return;
    applying = true;
    try {
      sessionStorage.setItem(guardKey, remoteVer);
    } catch {
      // ignore storage failure
    }
    await purgeShellCaches();
    try {
      await fetch(window.location.pathname || './', { cache: 'reload' });
    } catch {
      // ignore
    }
    window.location.reload();
  }

  async function fetchRemoteBuildTag(): Promise<string | null> {
    const res = await fetch(`./index.html?_upd=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const html = await res.text();
    const metaMatch = html.match(/<meta\s+name=["']build["']\s+content=["']([^"']+)["']/i);
    if (metaMatch?.[1]) return metaMatch[1].trim();
    const assetMatch = html.match(/index-(\d{8}v\d+)-/);
    return assetMatch?.[1] || null;
  }

  async function check(manual: boolean) {
    if (!opts.localVersion) return;
    const now = Date.now();
    if (!manual && now - lastCheck < cooldownMs) return;
    lastCheck = now;

    if (manual) opts.onToast('최신 버전을 확인하는 중…');

    try {
      const remote = await fetchRemoteBuildTag();
      if (!remote || !isNewerBuildTag(remote, opts.localVersion)) {
        if (manual) opts.onToast('이미 최신 버전입니다');
        return;
      }

      if (manual) {
        opts.onToast(`새 판(${remote})을 적용합니다…`);
        await applyReload(remote);
        return;
      }

      let alreadyTried: string | null = null;
      try {
        alreadyTried = sessionStorage.getItem(guardKey);
      } catch {
        // ignore
      }

      if (alreadyTried === remote) {
        opts.onFallbackBanner?.(remote, () => void applyReload(remote));
        return;
      }

      if (opts.isIdle()) {
        await applyReload(remote);
      } else {
        opts.onFallbackBanner?.(remote, () => void applyReload(remote));
      }
    } catch (err) {
      console.warn('[versionSync] 버전 확인 실패:', err);
      if (manual) opts.onToast('버전을 확인하지 못했습니다 — 연결을 확인하세요');
    }
  }

  const onOnline = () => void check(false);
  const onVis = () => {
    if (document.visibilityState === 'visible') void check(false);
  };

  function start() {
    stop();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVis);
    timer = window.setInterval(() => void check(false), intervalMs);
    initTimer = window.setTimeout(() => void check(false), 4000);
  }

  function stop() {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVis);
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    if (initTimer !== null) {
      window.clearTimeout(initTimer);
      initTimer = null;
    }
  }

  return {
    start,
    stop,
    check: () => check(false),
    checkManual: () => check(true),
  };
}

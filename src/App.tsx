import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { Info, Menu, Moon, Share2, Sun, Tv, X } from 'lucide-react';
import { CHANNELS } from './data/channels';
import { InfoView } from './components/InfoView';
import { SchedulePlaceholderView } from './components/SchedulePlaceholderView';
import { APP_VERSION_DISPLAY, BUILD_TAG } from './version';

type ActivePage = 'schedule' | 'info';
type ThemeMode = 'light' | 'dark';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[HomeShopping ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="prose-container" style={{ padding: '32px 20px' }}>
          <h1 className="page-heading">문제가 생겼습니다</h1>
          <p className="page-lead">{this.state.error.message}</p>
          <button
            type="button"
            className="chip-btn is-active"
            onClick={() => window.location.reload()}
          >
            새로 고침
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [activePage, setActivePage] = useState<ActivePage>('schedule');
  const [panelOpen, setPanelOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 960 : true
  );
  const [selectedChannel, setSelectedChannel] = useState<string>('ALL');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('homeshopping_theme_v1');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (err) {
      console.warn('테마 설정 읽기 실패:', err);
    }
    return 'light';
  });
  const [toast, setToast] = useState<string>('');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('homeshopping_theme_v1', theme);
    } catch (err) {
      console.warn('테마 설정 저장 실패:', err);
    }
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 1600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    showToast(next === 'dark' ? '테마: 어둡게' : '테마: 밝게');
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('주소를 복사했습니다');
    } catch (err) {
      console.warn('주소 복사 실패:', err);
      showToast('주소 복사에 실패했습니다');
    }
  };

  return (
    <ErrorBoundary>
      <div className="app-shell">
        {/* 왼쪽 아이콘 레일 (WebApp Common GUI: 위쪽 주 메뉴 / 아래쪽 문서 정보 Info) */}
        <nav className="app-rail" aria-label="주 메뉴 레일">
          <div className="rail-group">
            <button
              type="button"
              className={`rail-btn ${activePage === 'schedule' ? 'is-active' : ''}`}
              aria-label="홈쇼핑 편성표"
              title="홈쇼핑 편성표"
              aria-pressed={activePage === 'schedule'}
              onClick={() => setActivePage('schedule')}
            >
              <Tv size={20} />
            </button>
          </div>
          <div className="rail-group">
            <button
              type="button"
              className={`rail-btn ${activePage === 'info' ? 'is-active' : ''}`}
              aria-label="크롤링 서비스 정보 (Info)"
              title="크롤링 서비스 정보 (빅4 + 특화 3사)"
              aria-pressed={activePage === 'info'}
              onClick={() => setActivePage('info')}
            >
              <Info size={20} />
            </button>
          </div>
        </nav>

        {/* 모바일 백드롭 */}
        <div
          className={`app-backdrop ${panelOpen ? 'is-open' : ''}`}
          onClick={() => setPanelOpen(false)}
          aria-hidden="true"
        />

        {/* 펼침 패널 (폭 240px) */}
        <aside className={`app-panel ${panelOpen ? '' : 'is-closed'}`} aria-label="사이드바 패널">
          <div className="panel-head">
            <h2 className="panel-title">{activePage === 'info' ? '서비스 안내' : '채널 목록'}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="패널 닫기"
              onClick={() => setPanelOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="panel-body">
            <div className="panel-notice">
              국내 <strong>빅4</strong>(CJ·현대·GS·롯데) + <strong>특화 3사</strong>(NS·홈앤·공영) TV홈쇼핑 매일 편성표 크롤링 사이트
            </div>

            {activePage === 'schedule' ? (
              <>
                <p className="panel-section-title">전체</p>
                <ul className="panel-list">
                  <li>
                    <button
                      type="button"
                      className={`panel-item-btn ${selectedChannel === 'ALL' ? 'is-active' : ''}`}
                      onClick={() => setSelectedChannel('ALL')}
                    >
                      <span>전체 7개 채널</span>
                      <span className="badge">7</span>
                    </button>
                  </li>
                </ul>

                <p className="panel-section-title">빅4 TV홈쇼핑</p>
                <ul className="panel-list">
                  {CHANNELS.filter((c) => c.group === 'big4').map((ch) => (
                    <li key={ch.code}>
                      <button
                        type="button"
                        className={`panel-item-btn ${selectedChannel === ch.code ? 'is-active' : ''}`}
                        onClick={() => setSelectedChannel(ch.code)}
                      >
                        <span>{ch.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>

                <p className="panel-section-title">특화 홈쇼핑 3사</p>
                <ul className="panel-list">
                  {CHANNELS.filter((c) => c.group === 'specialized').map((ch) => (
                    <li key={ch.code}>
                      <button
                        type="button"
                        className={`panel-item-btn ${selectedChannel === ch.code ? 'is-active' : ''}`}
                        onClick={() => setSelectedChannel(ch.code)}
                      >
                        <span>{ch.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="panel-section-title">문서 정보 목차</p>
                <ul className="panel-list">
                  <li>
                    <a className="panel-item-btn" href="#info-overview">
                      크롤링 수집 대상 안내
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-channels">
                      수집 대상 채널 (7개사)
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-fields">
                      공통 수집 데이터 항목
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-meta">
                      문서 정보 · 버전
                    </a>
                  </li>
                  <li>
                    <a className="panel-item-btn" href="#info-changelog">
                      변경 이력
                    </a>
                  </li>
                </ul>
              </>
            )}
          </div>

          <div className="panel-foot">
            <span>{APP_VERSION_DISPLAY}</span>
            <span title="빌드 태그">{BUILD_TAG}</span>
          </div>
        </aside>

        {/* 우측 헤더 + 본문 */}
        <div className="app-body">
          <header className="app-header">
            <div className="header-left">
              <button
                type="button"
                className="icon-btn"
                aria-label="사이드바 여닫기"
                onClick={() => setPanelOpen((prev) => !prev)}
              >
                <Menu size={18} />
              </button>
              <span className="header-title">홈쇼핑 편성표</span>
            </div>

            <div className="header-tabs" role="tablist" aria-label="화면 전환 탭">
              <button
                type="button"
                role="tab"
                className="app-tab"
                aria-selected={activePage === 'schedule'}
                onClick={() => setActivePage('schedule')}
              >
                편성표
              </button>
              <button
                type="button"
                role="tab"
                className="app-tab"
                aria-selected={activePage === 'info'}
                onClick={() => setActivePage('info')}
              >
                서비스 안내 (Info)
              </button>
            </div>

            <div className="header-right">
              <button
                type="button"
                className="icon-btn"
                aria-label="페이지 주소 복사"
                title="페이지 공유"
                onClick={handleShare}
              >
                <Share2 size={17} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="테마 전환"
                title="밝게 / 어둡게 전환"
                onClick={toggleTheme}
              >
                {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
              </button>
            </div>
          </header>

          {toast && (
            <div className="app-toast" role="status" aria-live="polite">
              {toast}
            </div>
          )}

          <main className="app-main">
            <ErrorBoundary>
              {activePage === 'schedule' ? (
                <SchedulePlaceholderView
                  selectedChannel={selectedChannel}
                  onSelectChannel={setSelectedChannel}
                  onOpenInfo={() => setActivePage('info')}
                />
              ) : (
                <InfoView />
              )}
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}

export default App;

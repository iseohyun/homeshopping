/**
 * @file AppSidebarContent.tsx
 * @description 좌측(또는 우측) 펼침 사이드바 패널(.cg-panel-body)의 화면별 분기 콘텐츠를 렌더링한다.
 *              계정/문의, DB 일자 목록, 수집데이터 현황, 다운로드 요약/메타데이터, 키워드 분석, 정보, 설정 목차를 담당.
 */
import {
  BookOpen,
  Calendar,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HelpCircle,
  LayoutDashboard,
  Mail,
  MessageCircleQuestion,
  RefreshCw,
  Scale,
} from 'lucide-react';
import { APP_LINKS } from '../config/appConfig';
import { CHANNELS } from '../data/channels';
import type { Axis } from '../hooks/useAxis';
import type { ActivePage, AnalysisTab, RailPanelMode } from '../hooks/useShellControls';
import type {
  GrassGraphState,
  KeywordRankItem,
  VisibleKeywordCategory,
} from '../types/keyword';
import type { ScheduleIndex } from '../types/schedule';
import { formatBytes } from '../utils/collectionFormat';
import type { DataSourceMode } from '../utils/dataSource';
import { AnalysisSidebar } from './AnalysisSidebar';
import type { CollectionSubView } from './CollectionDataView';
import { CollectionSidebarStatus } from './CollectionSidebarStatus';
import type { DownloadSidebarSummary } from './DownloadDataView';
import type { InfoSubView } from './InfoView';

interface CollectionOverviewStats {
  totalFiles: number;
  totalItems: number;
  totalBytes: number;
}

interface AppSidebarContentProps {
  railPanelMode: RailPanelMode;
  activePage: ActivePage;
  analysisTab: AnalysisTab;
  axis: Axis;
  onCloseMobileDrawer: () => void;
  // DB 일자 목록
  activeChannelCode: string;
  channelDates: string[];
  selectedDate: string | null;
  onSelectDate: (dateStr: string) => void;
  scheduleIndex: ScheduleIndex | null;
  dataSourceMode: DataSourceMode;
  refreshingIndex: boolean;
  onManualRefresh: () => void;
  // 수집데이터
  collectionSubView: CollectionSubView;
  onSelectCollectionSubView: (subView: CollectionSubView) => void;
  collectionOverview: CollectionOverviewStats;
  onOpenScheduleFromCollection: (channelCode: string, dateStr: string) => void;
  // 다운로드
  downloadSummary: DownloadSidebarSummary | null;
  downloadingMeta: string | null;
  onDownloadMetaFile: (fileName: 'index.json' | 'crawl-history.json') => void;
  // 키워드 분석
  analysisLoading: boolean;
  analysisCategories: VisibleKeywordCategory[];
  analysisKeywordQuery: string;
  rankingsByCategory: Record<VisibleKeywordCategory, KeywordRankItem[]>;
  activeGraph: GrassGraphState;
  onKeywordClick: (word: string, isMultiSelect: boolean) => void;
  onAddCustomKeyword: (word: string, append: boolean) => void;
  // 정보
  infoSubView: InfoSubView;
  onSelectInfoSubView: (subView: InfoSubView) => void;
}

export function AppSidebarContent({
  railPanelMode,
  activePage,
  analysisTab,
  axis,
  onCloseMobileDrawer,
  activeChannelCode,
  channelDates,
  selectedDate,
  onSelectDate,
  scheduleIndex,
  dataSourceMode,
  refreshingIndex,
  onManualRefresh,
  collectionSubView,
  onSelectCollectionSubView,
  collectionOverview,
  onOpenScheduleFromCollection,
  downloadSummary,
  downloadingMeta,
  onDownloadMetaFile,
  analysisLoading,
  analysisCategories,
  analysisKeywordQuery,
  rankingsByCategory,
  activeGraph,
  onKeywordClick,
  onAddCustomKeyword,
  infoSubView,
  onSelectInfoSubView,
}: AppSidebarContentProps) {
  if (railPanelMode === 'account') {
    return (
      <>
        <div className="panel-notice">
          <strong>공개 조회 서비스</strong>
          <br />
          홈쇼핑 DB는 별도 로그인 없이 모든 편성표·분석·다운로드 기능을 바로 이용할 수 있습니다. 개인 설정은 현재 브라우저에 저장됩니다.
        </div>
        <hr className="panel-divider" />
        <p className="panel-section-title">추가 서비스 · 문의</p>
        <ul className="panel-list">
          <li>
            <a
              className="panel-item-btn"
              href={APP_LINKS.GITHUB_ISSUES_URL}
              target="_blank"
              rel="noreferrer"
            >
              <span className="date-label">
                <ExternalLink size={14} aria-hidden="true" />
                GitHub 이슈 제보
              </span>
            </a>
          </li>
          <li>
            <a className="panel-item-btn" href={APP_LINKS.CONTACT_MAILTO}>
              <span className="date-label">
                <Mail size={14} aria-hidden="true" />
                메일 문의
              </span>
            </a>
          </li>
        </ul>
      </>
    );
  }

  if (activePage === 'db') {
    return (
      <>
        <div className="panel-section-row">
          <p className="panel-section-title">
            수집 일자 (최신순 · {channelDates.length}일)
          </p>
          <button
            type="button"
            className={`panel-refresh-btn ${refreshingIndex ? 'is-spinning' : ''}`}
            aria-label="수집 데이터 새로고침"
            title={
              dataSourceMode === 'remote'
                ? '원격 data 브랜치 실시간 동기화 (30초 간격 · 클릭 시 즉시 갱신)'
                : '로컬 수집 폴더 실시간 동기화 (5초 간격 · 클릭 시 즉시 갱신)'
            }
            onClick={onManualRefresh}
          >
            <RefreshCw size={13} />
          </button>
        </div>
        {channelDates.length === 0 ? (
          <p className="panel-empty">수집된 날짜가 없습니다.</p>
        ) : (
          <ul className="panel-list">
            {channelDates.map((dateStr) => {
              const cnt = scheduleIndex?.counts?.[activeChannelCode]?.[dateStr] ?? 0;
              return (
                <li key={dateStr}>
                  <button
                    type="button"
                    className={`panel-item-btn ${selectedDate === dateStr ? 'is-active' : ''}`}
                    onClick={() => {
                      onSelectDate(dateStr);
                      if (axis === 'mobile') onCloseMobileDrawer();
                    }}
                  >
                    <span className="date-label">
                      <Calendar size={14} aria-hidden="true" />
                      {dateStr}
                    </span>
                    <span className="badge">{cnt}건</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }

  if (activePage === 'analysis' && analysisTab === 'collection') {
    return (
      <>
        <div className="panel-section-row">
          <p className="panel-section-title">수집 데이터 메뉴</p>
          <button
            type="button"
            className={`panel-refresh-btn ${refreshingIndex ? 'is-spinning' : ''}`}
            aria-label="수집 데이터 새로고침"
            title="인덱스 즉시 새로고침"
            onClick={onManualRefresh}
          >
            <RefreshCw size={13} />
          </button>
        </div>
        <ul className="panel-list">
          <li>
            <button
              type="button"
              className={`panel-item-btn ${collectionSubView === 'dashboard' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectCollectionSubView('dashboard');
                if (axis === 'mobile') onCloseMobileDrawer();
              }}
            >
              <span className="date-label">
                <LayoutDashboard size={14} aria-hidden="true" />
                대시보드
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`panel-item-btn ${collectionSubView === 'details' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectCollectionSubView('details');
                if (axis === 'mobile') onCloseMobileDrawer();
              }}
            >
              <span className="date-label">
                <FileSpreadsheet size={14} aria-hidden="true" />
                수집상세
              </span>
              <span className="badge">{collectionOverview.totalFiles}</span>
            </button>
          </li>
        </ul>

        <div className="panel-notice collection-sidebar-summary">
          <div className="collection-sidebar-stat">
            <span>총 파일</span>
            <strong>{collectionOverview.totalFiles.toLocaleString()}개</strong>
          </div>
          <div className="collection-sidebar-stat">
            <span>누적 상품</span>
            <strong>{collectionOverview.totalItems.toLocaleString()}건</strong>
          </div>
          <div className="collection-sidebar-stat">
            <span>총 크기</span>
            <strong>{formatBytes(collectionOverview.totalBytes)}</strong>
          </div>
        </div>

        <CollectionSidebarStatus
          scheduleIndex={scheduleIndex}
          onOpenSchedule={(chCode, dStr) => {
            onOpenScheduleFromCollection(chCode, dStr);
            if (axis === 'mobile') onCloseMobileDrawer();
          }}
        />
      </>
    );
  }

  if (activePage === 'analysis' && analysisTab === 'download') {
    return (
      <>
        <div className="panel-section-row">
          <p className="panel-section-title">다운로드 바로가기</p>
          <button
            type="button"
            className={`panel-refresh-btn ${refreshingIndex ? 'is-spinning' : ''}`}
            aria-label="수집 데이터 새로고침"
            title="인덱스 즉시 새로고침"
            onClick={onManualRefresh}
          >
            <RefreshCw size={13} />
          </button>
        </div>
        <ul className="panel-list">
          <li>
            <a className="panel-item-btn" href="#download-custom">
              맞춤 데이터 다운로드
            </a>
          </li>
          <li>
            <a className="panel-item-btn" href="#download-cache">
              사전 통합캐시 다운로드
            </a>
          </li>
        </ul>

        {downloadSummary && (
          <div className="panel-notice collection-sidebar-summary">
            <div className="collection-sidebar-stat">
              <span>선택 사이트</span>
              <strong>
                {downloadSummary.channelCount} / {CHANNELS.length}개사
              </strong>
            </div>
            <div className="collection-sidebar-stat">
              <span>대상 파일</span>
              <strong>{downloadSummary.fileCount.toLocaleString()}개</strong>
            </div>
            <div className="collection-sidebar-stat">
              <span>예상 상품</span>
              <strong>{downloadSummary.itemCount.toLocaleString()}건</strong>
            </div>
            <div className="collection-sidebar-stat">
              <span>원본 크기</span>
              <strong>{formatBytes(downloadSummary.rawSizeBytes)}</strong>
            </div>
            <div className="collection-sidebar-stat">
              <span>형식</span>
              <strong>{downloadSummary.formatLabel}</strong>
            </div>
          </div>
        )}

        <p className="panel-section-title">메타데이터 다운로드</p>
        <ul className="panel-list">
          <li>
            <button
              type="button"
              className="panel-item-btn"
              disabled={downloadingMeta === 'index.json'}
              onClick={() => onDownloadMetaFile('index.json')}
            >
              <span className="date-label">
                <Download size={14} aria-hidden="true" />
                {downloadingMeta === 'index.json' ? 'index.json 받는 중…' : 'index.json'}
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="panel-item-btn"
              disabled={downloadingMeta === 'crawl-history.json'}
              onClick={() => onDownloadMetaFile('crawl-history.json')}
            >
              <span className="date-label">
                <Download size={14} aria-hidden="true" />
                {downloadingMeta === 'crawl-history.json'
                  ? 'crawl-history.json 받는 중…'
                  : 'crawl-history.json'}
              </span>
            </button>
          </li>
        </ul>
      </>
    );
  }

  if (activePage === 'analysis' && analysisTab === 'grass') {
    return (
      <AnalysisSidebar
        loading={analysisLoading}
        selectedCategories={analysisCategories}
        keywordQuery={analysisKeywordQuery}
        rankingsByCategory={rankingsByCategory}
        activeGraph={activeGraph}
        onKeywordClick={onKeywordClick}
        onAddCustomKeyword={onAddCustomKeyword}
      />
    );
  }

  if (activePage === 'info') {
    return (
      <>
        <p className="panel-section-title">정보 메뉴</p>
        <ul className="panel-list">
          <li>
            <button
              type="button"
              className={`panel-item-btn ${infoSubView === 'qna' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectInfoSubView('qna');
                if (axis === 'mobile') onCloseMobileDrawer();
              }}
            >
              <span className="date-label">
                <MessageCircleQuestion size={14} aria-hidden="true" />
                QnA
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`panel-item-btn ${infoSubView === 'about' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectInfoSubView('about');
                if (axis === 'mobile') onCloseMobileDrawer();
              }}
            >
              <span className="date-label">
                <BookOpen size={14} aria-hidden="true" />
                사이트 소개
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`panel-item-btn ${infoSubView === 'opensource' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectInfoSubView('opensource');
                if (axis === 'mobile') onCloseMobileDrawer();
              }}
            >
              <span className="date-label">
                <Scale size={14} aria-hidden="true" />
                사용된 오픈소스
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`panel-item-btn ${infoSubView === 'help' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectInfoSubView('help');
                if (axis === 'mobile') onCloseMobileDrawer();
              }}
            >
              <span className="date-label">
                <HelpCircle size={14} aria-hidden="true" />
                도움말 · 단축키
              </span>
            </button>
          </li>
        </ul>
      </>
    );
  }

  return (
    <>
      <p className="panel-section-title">전체 설정 목차</p>
      <ul className="panel-list">
        <li>
          <a className="panel-item-btn" href="#settings-basic">
            기본세팅
          </a>
        </li>
        <li>
          <a className="panel-item-btn" href="#settings-view">
            잔디 · 편성표 세팅
          </a>
        </li>
        <li>
          <a className="panel-item-btn" href="#settings-keywords">
            키워드 분류 설정
          </a>
        </li>
        <li>
          <a className="panel-item-btn" href="#settings-reset">
            기타
          </a>
        </li>
      </ul>
    </>
  );
}

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarRange,
  Compass,
  Database,
  FileArchive,
  Lightbulb,
  Loader2,
  Sparkles,
  Target,
  Upload,
  Wallet,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AskMessage,
  ChallengeExchange,
  DbUserProfile,
  NextYearPlan,
  PatternBand,
  ReviewInsight,
  ReviewMode,
  YearReviewAnalysis,
} from './types/review';
import {
  authFetch,
  signInWithGoogleIdentity,
  signOutUser,
  subscribeToAuth,
} from './lib/firebase';
import {
  buildRedactedShareSnapshot,
  decodeShareHash,
  RedactedShareSnapshot,
} from './utils/storage';
import LandingPage from './components/LandingPage';
import { GoogleRegistrationGate } from './components/GoogleRegistrationGate';
import { WhiteDiaryShell, type AppNavTab } from './components/WhiteDiaryShell';
import { WhiteDiaryHome, type DashboardSummary } from './components/WhiteDiaryHome';
import { ConsentNoticeBanner } from './components/ConsentNoticeBanner';
import type { SocialExportPlatform } from './components/SocialImportHistoryPanel';
import type { UploadCategory } from './components/UniversalUploadModal';
import type { MultimodalType } from './components/MultimodalUploadStudio';
import {
  applyRouteSeo,
  isPublicRoutePath,
  normalizePathname,
  type PublicRoutePath,
} from './lib/seo';

const TimelineRail = lazy(() => import('./components/TimelineRail'));
const EvidenceDrawer = lazy(() => import('./components/EvidenceDrawer'));
const InsightsPanel = lazy(() => import('./components/InsightsPanel'));
const NextYearPlanView = lazy(() => import('./components/NextYearPlanView'));
const StoryPreviewPage = lazy(() => import('./components/StoryPreviewPage'));
const AskAnythingView = lazy(() =>
  import('./components/AskAnythingView').then((m) => ({ default: m.AskAnythingView }))
);
const DeepResearchView = lazy(() =>
  import('./components/DeepResearchView').then((m) => ({ default: m.DeepResearchView }))
);
const GoalsProfileView = lazy(() =>
  import('./components/GoalsProfileView').then((m) => ({ default: m.GoalsProfileView }))
);
const ConnectionCentre = lazy(() =>
  import('./components/ConnectionCentre').then((m) => ({ default: m.ConnectionCentre }))
);
const SocialImportHistoryPanel = lazy(() =>
  import('./components/SocialImportHistoryPanel').then((m) => ({ default: m.SocialImportHistoryPanel }))
);
const TransactionReviewPanel = lazy(() =>
  import('./components/TransactionReviewPanel').then((m) => ({ default: m.TransactionReviewPanel }))
);
const CoverageDashboard = lazy(() =>
  import('./components/CoverageDashboard').then((m) => ({ default: m.CoverageDashboard }))
);
const UniversalUploadModal = lazy(() =>
  import('./components/UniversalUploadModal').then((m) => ({ default: m.UniversalUploadModal }))
);
const MultimodalUploadStudio = lazy(() =>
  import('./components/MultimodalUploadStudio').then((m) => ({ default: m.MultimodalUploadStudio }))
);
const WeeklyCheckinModal = lazy(() =>
  import('./components/WeeklyCheckinModal').then((m) => ({ default: m.WeeklyCheckinModal }))
);
const MemorySearchPalette = lazy(() =>
  import('./components/MemorySearchPalette').then((m) => ({ default: m.MemorySearchPalette }))
);
const BuildingYearOverlay = lazy(() =>
  import('./components/BuildingYearOverlay').then((m) => ({ default: m.BuildingYearOverlay }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const PublicPages = lazy(() =>
  import('./components/PublicPages').then((m) => ({ default: m.PublicPages }))
);

function ViewFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[240px] items-center justify-center rounded-[24px] border border-[#E6E8E0] bg-white p-8 text-sm text-[#4E5248]"
    >
      <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-[#4D7C0F]" aria-hidden="true" />
      Loading view...
    </div>
  );
}

type HubSection = 'connections' | 'social' | 'transactions' | 'coverage';

interface ChallengeApiResponse {
  stance: 'conceded' | 'partially_revised' | 'defended';
  responseExplanation: string;
  updatedInsight: {
    title: string;
    claim: string;
    nuance: string;
    confidence: 'strong' | 'weak' | 'guess';
    evidenceSummary: string;
    evidenceNodeIds: string[];
  };
  revisionNote: string;
  bandAdjustment?: {
    action: 'none' | 'rename' | 'adjust_dates' | 'remove';
    bandId?: string;
    newLabel?: string;
    newStartDate?: string;
    newEndDate?: string;
    newDescription?: string;
  };
  error?: string;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbUser, setDbUser] = useState<DbUserProfile | null>(null);
  const [registrationChecked, setRegistrationChecked] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [inApp, setInApp] = useState(false);
  const [activeTab, setActiveTab] = useState<AppNavTab>('home');
  const [hubSection, setHubSection] = useState<HubSection>('connections');
  const [socialPlatform, setSocialPlatform] = useState<SocialExportPlatform>('linkedin');

  const mode: ReviewMode = 'individual';
  const [year, setYear] = useState<number>(2026);
  const [ownerLabel, setOwnerLabel] = useState<string>('My 2026 Review');

  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [analysis, setAnalysis] = useState<YearReviewAnalysis | null>(null);
  const [askMessages, setAskMessages] = useState<AskMessage[]>([]);
  const [pendingAskQuestion, setPendingAskQuestion] = useState<string | null>(null);

  const [analyzingYear, setAnalyzingYear] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [isRegeneratingPlan, setIsRegeneratingPlan] = useState(false);
  const [revisionCount, setRevisionCount] = useState(0);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [highlightedBandId, setHighlightedBandId] = useState<string | null>(null);
  const [focusedInsightId, setFocusedInsightId] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<UploadCategory>('financial');
  const [uploadPlatform, setUploadPlatform] = useState<string | undefined>(undefined);

  const [multimodalOpen, setMultimodalOpen] = useState(false);
  const [multimodalType, setMultimodalType] = useState<MultimodalType>('note');
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [pathname, setPathname] = useState<string>(() => normalizePathname(window.location.pathname));

  const [standaloneSnapshot, setStandaloneSnapshot] = useState<RedactedShareSnapshot | null>(() =>
    decodeShareHash(window.location.hash)
  );
  const [previewSnapshot, setPreviewSnapshot] = useState<RedactedShareSnapshot | null>(null);
  const [storyPreviewOpen, setStoryPreviewOpen] = useState(false);

  const isRegistered = Boolean(user && dbUser && dbUser.registrationStatus === 'active');

  const flashNotice = useCallback((msg: string) => {
    setNoticeMessage(msg);
    window.setTimeout(() => {
      setNoticeMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const navigatePublic = useCallback((nextPath: PublicRoutePath) => {
    const normalized = normalizePathname(nextPath);
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPathname(normalized);
    if (normalized === '/') {
      setInApp(false);
      setStoryPreviewOpen(false);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => setStandaloneSnapshot(decodeShareHash(window.location.hash));
    const onPop = () => setPathname(normalizePathname(window.location.pathname));
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // Global Cmd+K / Ctrl+K semantic memory search shortcut
  useEffect(() => {
    if (!inApp || !isRegistered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inApp, isRegistered]);

  useEffect(() => {
    const isPublicPolicy = isPublicRoutePath(pathname) && pathname !== '/';
    const isPrivateAppScreen = !isPublicPolicy && (inApp || storyPreviewOpen);
    applyRouteSeo(pathname, { privateScreen: isPrivateAppScreen });
  }, [pathname, inApp, storyPreviewOpen]);

  useEffect(() => {
    let prevUid: string | null = null;
    const unsub = subscribeToAuth((fbUser) => {
      const nextUid = fbUser?.uid ?? null;
      if (prevUid !== nextUid) {
        setDbUser(null);
        setRegistrationChecked(false);
        setDashboardSummary(null);
        setAnalysis(null);
        setAskMessages([]);
        setPreviewSnapshot(null);
        setStoryPreviewOpen(false);
        setSelectedNodeId(null);
        setHighlightedBandId(null);
        setFocusedInsightId(null);
        setAnalysisError(null);
        setRevisionCount(0);
        setRefreshSignal((s) => s + 1);
      }
      prevUid = nextUid;
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setRegistrationChecked(true);
      }
    });
    return () => unsub();
  }, []);

  const loadAccountAndRegistration = useCallback(async () => {
    if (!user) {
      setDbUser(null);
      setRegistrationChecked(true);
      return;
    }
    try {
      const meRes = await authFetch('/api/me');
      if (!meRes.ok) {
        setDbUser(null);
        return;
      }
      const meData = (await meRes.json()) as { user?: DbUserProfile };
      if (meData.user) {
        setDbUser(meData.user);
        setYear(meData.user.activeYear || 2026);
        setOwnerLabel(
          meData.user.ownerLabel ||
            (meData.user.displayName ? `${meData.user.displayName}'s Review` : 'My 2026 Review')
        );
      } else {
        setDbUser(null);
      }
    } catch {
      setDbUser(null);
    } finally {
      setRegistrationChecked(true);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      loadAccountAndRegistration();
    }
  }, [authReady, user, loadAccountAndRegistration]);

  const loadWorkspaceData = useCallback(async () => {
    if (!isRegistered) return;
    setLoadingSummary(true);
    try {
      const [sumRes, revRes] = await Promise.all([
        authFetch(`/api/dashboard/summary?year=${year}`),
        authFetch(`/api/reviews?mode=individual&year=${year}`),
      ]);

      if (sumRes.ok) {
        const sumData = (await sumRes.json()) as DashboardSummary;
        setDashboardSummary(sumData);
      }

      if (revRes.ok) {
        const revData = (await revRes.json()) as {
          review?: {
            analysisJson?: YearReviewAnalysis;
            askHistoryJson?: AskMessage[];
            revisionCount?: number;
          } | null;
        };
        if (revData.review?.analysisJson) {
          setAnalysis(revData.review.analysisJson);
          setRevisionCount(Number(revData.review.revisionCount) || 0);
        } else {
          setAnalysis(null);
          setRevisionCount(0);
        }
        if (Array.isArray(revData.review?.askHistoryJson)) {
          setAskMessages(revData.review.askHistoryJson);
        } else {
          setAskMessages([]);
        }
      }
    } catch {
      // keep existing UI state gracefully
    } finally {
      setLoadingSummary(false);
    }
  }, [isRegistered, year]);

  useEffect(() => {
    if (isRegistered) {
      loadWorkspaceData();
    }
  }, [isRegistered, year, refreshSignal, loadWorkspaceData]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleIdentity();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleIdentity();
      setActiveTab('connectors');
      setHubSection('connections');
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Could not switch Google account.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setDbUser(null);
    setDashboardSummary(null);
    setAnalysis(null);
    setAskMessages([]);
    setPreviewSnapshot(null);
    setStoryPreviewOpen(false);
    setAnalysisError(null);
    setInApp(false);
  };

  const handleYearChange = async (nextYear: number) => {
    setYear(nextYear);
    setSelectedNodeId(null);
    setHighlightedBandId(null);
    if (user && isRegistered) {
      try {
        await authFetch('/api/me', {
          method: 'PATCH',
          body: JSON.stringify({ activeYear: nextYear, activeMode: 'individual' }),
        });
      } catch {
        // non-blocking preference sync
      }
    }
  };

  const openUploadModal = (cat: UploadCategory = 'financial', platform?: string) => {
    setUploadCategory(cat);
    setUploadPlatform(platform);
    setUploadOpen(true);
  };

  const openMultimodalStudio = (type: MultimodalType = 'note') => {
    setMultimodalType(type);
    setMultimodalOpen(true);
  };

  const openSocialHistory = (platform: SocialExportPlatform = 'linkedin') => {
    setSocialPlatform(platform);
    setActiveTab('connectors');
    setHubSection('social');
  };

  const handleRunAnalysis = async (targetTab: AppNavTab = 'home') => {
    if (!isRegistered) return;
    setAnalyzingYear(true);
    setAnalysisError(null);
    try {
      const res = await authFetch('/api/analyze-year', {
        method: 'POST',
        body: JSON.stringify({ mode, year, ownerLabel }),
      });
      const json = (await res.json()) as YearReviewAnalysis & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Year synthesis failed.');
      setAnalysis(json);
      setRevisionCount(0);
      setActiveTab(targetTab);
      setRefreshSignal((s) => s + 1);
      flashNotice(`Your ${year} review and ${year + 1} plan are ready.`);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to generate review.');
    } finally {
      setAnalyzingYear(false);
    }
  };

  const handleToggleNodePrivacy = async (nodeId: string) => {
    if (!analysis) return;
    const target = analysis.nodes.find((n) => n.id === nodeId);
    if (!target) return;
    const nextPrivate = !target.private;

    setAnalysis({
      ...analysis,
      nodes: analysis.nodes.map((n) => (n.id === nodeId ? { ...n, private: nextPrivate } : n)),
    });

    // If nodeId maps to a numeric DB normalized_events row, persist server-side (and sync memory_chunks)
    if (/^\d+$/.test(nodeId)) {
      try {
        await authFetch(`/api/events/${nodeId}/privacy`, {
          method: 'PATCH',
          body: JSON.stringify({
            privacyClassification: nextPrivate ? 'private' : 'public',
          }),
        });
      } catch {
        // revert if server fails? keep optimistic indicator minimal
      }
    }
  };

  const handleChallengeInsight = async (insightId: string, challengeText: string) => {
    if (!analysis) return;
    const targetInsight = analysis.insights.find((i) => i.id === insightId);
    if (!targetInsight) return;

    const res = await authFetch('/api/challenge', {
      method: 'POST',
      body: JSON.stringify({
        mode: analysis.mode,
        year,
        insight: targetInsight,
        challengeText,
        allNodes: analysis.nodes,
        patternBands: analysis.patternBands,
      }),
    });
    const json = (await res.json()) as ChallengeApiResponse;
    if (!res.ok) {
      throw new Error(json.error || 'Challenge review failed.');
    }

    const exchange: ChallengeExchange = {
      id: `ch-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userChallenge: challengeText,
      stance: json.stance,
      analystResponse: json.responseExplanation,
      revisionNote: json.revisionNote,
    };

    const nextInsights: ReviewInsight[] = analysis.insights.map((item) => {
      if (item.id !== insightId) return item;
      return {
        ...item,
        ...json.updatedInsight,
        revisionNote: json.revisionNote,
        challengeHistory: [...(item.challengeHistory || []), exchange],
      };
    });

    let nextBands: PatternBand[] = analysis.patternBands;
    const adj = json.bandAdjustment;
    if (adj && adj.action !== 'none' && adj.bandId) {
      if (adj.action === 'remove') {
        nextBands = analysis.patternBands.filter((b) => b.id !== adj.bandId);
      } else if (adj.action === 'rename' && adj.newLabel) {
        nextBands = analysis.patternBands.map((b) =>
          b.id === adj.bandId
            ? { ...b, label: adj.newLabel!, description: adj.newDescription || b.description }
            : b
        );
      } else if (adj.action === 'adjust_dates') {
        nextBands = analysis.patternBands.map((b) =>
          b.id === adj.bandId
            ? {
                ...b,
                startDate: adj.newStartDate || b.startDate,
                endDate: adj.newEndDate || b.endDate,
                description: adj.newDescription || b.description,
              }
            : b
        );
      }
    }

    const nextRev = revisionCount + 1;
    setRevisionCount(nextRev);
    setAnalysis({
      ...analysis,
      insights: nextInsights,
      patternBands: nextBands,
    });
    flashNotice('Insight updated. Sync your Next-Year Plan whenever you are ready.');
  };

  const handleRegeneratePlan = async () => {
    if (!analysis) {
      await handleRunAnalysis('plan');
      return;
    }
    setIsRegeneratingPlan(true);
    setAnalysisError(null);
    try {
      const res = await authFetch('/api/regenerate-plan', {
        method: 'POST',
        body: JSON.stringify({
          mode: analysis.mode,
          year,
          insights: analysis.insights,
          patternBands: analysis.patternBands,
          nodes: analysis.nodes,
          revisionCount,
        }),
      });
      const json = (await res.json()) as { nextYearPlan?: NextYearPlan; error?: string };
      if (!res.ok || !json.nextYearPlan) {
        throw new Error(json.error || 'Could not rebuild your next-year plan.');
      }
      setAnalysis({
        ...analysis,
        nextYearPlan: json.nextYearPlan,
      });
      setRefreshSignal((s) => s + 1);
      flashNotice(`Your ${year + 1} plan has been refreshed from your history and goals.`);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Failed to regenerate plan.');
    } finally {
      setIsRegeneratingPlan(false);
    }
  };

  const handleOpenShareStory = () => {
    if (!analysis) {
      flashNotice('Synthesize your year first to generate a shareable Wrapped story.');
      setActiveTab('home');
      return;
    }
    setPreviewSnapshot(buildRedactedShareSnapshot(analysis));
    setStoryPreviewOpen(true);
  };

  const handleQuickAsk = (question: string) => {
    setPendingAskQuestion(question);
    setActiveTab('ask');
  };

  const selectedNode = useMemo(() => {
    if (!analysis || !selectedNodeId) return null;
    return analysis.nodes.find((n) => n.id === selectedNodeId) ?? null;
  }, [analysis, selectedNodeId]);

  const hasRevisionsSincePlan = Boolean(
    analysis && revisionCount > (analysis.nextYearPlan?.generatedFromRevisionCount || 0)
  );

  // 1) Standalone read-only shared story hash link (public)
  if (standaloneSnapshot) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <StoryPreviewPage
          snapshot={standaloneSnapshot}
          isStandaloneLink
          onExitPreview={() => {
            window.location.hash = '';
            setStandaloneSnapshot(null);
            setInApp(false);
          }}
        />
      </Suspense>
    );
  }

  // 2) Authenticated Wrapped Story Preview
  if (storyPreviewOpen && previewSnapshot) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <StoryPreviewPage
          snapshot={previewSnapshot}
          isStandaloneLink={false}
          onExitPreview={() => setStoryPreviewOpen(false)}
        />
      </Suspense>
    );
  }

  // 3) Indexable public SEO / DPDP / Legal / Sitemap pages
  if (isPublicRoutePath(pathname) && pathname !== '/') {
    return (
      <>
        <Suspense fallback={<ViewFallback />}>
          <PublicPages
            path={pathname}
            onNavigate={navigatePublic}
            onStartReview={() => {
              navigatePublic('/');
              setInApp(true);
            }}
            isAuthenticated={Boolean(user)}
            userEmail={user?.email}
            onAccountDeleted={async () => {
              await handleSignOut();
              navigatePublic('/');
            }}
          />
        </Suspense>
        <ConsentNoticeBanner onNavigate={navigatePublic} />
      </>
    );
  }

  // 4) Public Landing Page
  if (!inApp) {
    return (
      <>
        <LandingPage
          hasExistingReview={Boolean(isRegistered && analysis)}
          onResumeReview={() => {
            setInApp(true);
            setActiveTab('home');
          }}
          onNavigate={navigatePublic}
          onStartReview={() => {
            setInApp(true);
          }}
        />
        <ConsentNoticeBanner onNavigate={navigatePublic} />
      </>
    );
  }

  // 5) Auth & Registration Loading State
  if (!authReady || (user && !registrationChecked)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F8F4] px-6 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#4D7C0F]" />
        <p className="mt-3 text-sm font-medium text-[#4A5045]">Verifying your Google account...</p>
      </div>
    );
  }

  // 6) Mandatory Google Auth Registration Gate (no guest / unauthenticated bypass)
  if (!user || !dbUser || dbUser.registrationStatus !== 'active') {
    return (
      <GoogleRegistrationGate
        fbUser={user}
        dbUser={dbUser}
        signingIn={signingIn}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onRegistered={(registeredUser) => {
          setDbUser(registeredUser);
          setYear(registeredUser.activeYear || 2026);
          setOwnerLabel(
            registeredUser.ownerLabel ||
              (registeredUser.displayName ? `${registeredUser.displayName}'s Review` : 'My 2026 Review')
          );
          setActiveTab('home');
          setRefreshSignal((s) => s + 1);
        }}
        onSignOut={handleSignOut}
        onBack={() => setInApp(false)}
        onNavigateLegal={navigatePublic}
      />
    );
  }

  // 7) Full White Diary Authenticated Workspace
  const displayName = dbUser.displayName || user.displayName || user.email?.split('@')[0] || 'Member';
  const displayEmail = dbUser.email || user.email || '';

  return (
    <WhiteDiaryShell
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setActiveTab(tab);
        setAnalysisError(null);
      }}
      year={year}
      onYearChange={handleYearChange}
      userName={displayName}
      userEmail={displayEmail}
      userPhotoUrl={dbUser.photoUrl || user.photoURL}
      streakWeeks={dashboardSummary?.streakWeeks ?? 0}
      ragChunksCount={dashboardSummary?.ragTotalChunks ?? 0}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenAddEntry={() => openMultimodalStudio('note')}
      onOpenCheckin={() => setCheckinOpen(true)}
      onOpenShare={handleOpenShareStory}
      onReturnLanding={() => setInApp(false)}
    >
      <div className="space-y-5">
        {noticeMessage && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#C8F169] bg-[#ECFCCB] px-4 py-3 text-xs font-semibold text-[#1F2912]"
          >
            <span>{noticeMessage}</span>
            <button
              type="button"
              onClick={() => setNoticeMessage(null)}
              className="text-[#365314] hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {analysisError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {analysisError}
          </div>
        )}

        <Suspense fallback={<ViewFallback />}>

        {activeTab === 'home' && (
          <WhiteDiaryHome
            year={year}
            summary={dashboardSummary}
            analysis={analysis}
            loading={loadingSummary}
            analyzing={analyzingYear}
            onGenerateReview={() => handleRunAnalysis('home')}
            onOpenTimeline={() => setActiveTab('timeline')}
            onOpenInsights={() => setActiveTab('insights')}
            onOpenGoals={() => setActiveTab('goals')}
            onOpenConnectors={() => {
              setActiveTab('connectors');
              setHubSection('connections');
            }}
            onOpenAddEntry={() => openMultimodalStudio('note')}
            onOpenCheckin={() => setCheckinOpen(true)}
            onQuickAsk={handleQuickAsk}
          />
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-5">
            {!analysis ? (
              <EmptyWorkspaceState
                icon={CalendarRange}
                title={`No ${year} timeline synthesized yet`}
                description="Add notes, voice memos, receipts, or connect your exports and Google history — then build your year timeline with turning points and pattern bands."
                primaryLabel={analyzingYear ? 'Building your year...' : `Build my ${year} review`}
                primaryDisabled={analyzingYear}
                onPrimary={() => handleRunAnalysis('timeline')}
                secondaryLabel="Add notes or files"
                onSecondary={() => openMultimodalStudio('note')}
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E6E8E0] bg-white px-5 py-4">
                  <div>
                    <h2 className="text-lg font-extrabold tracking-tight text-[#0A0A0A]">
                      {year} Timeline — Five lanes
                    </h2>
                    <p className="text-xs text-[#5C6056]">
                      Click any dot to inspect exact evidence quotes, toggle private redaction, or jump across turning points.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openMultimodalStudio('note')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] px-3 py-2 text-xs font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" /> Add entry
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRunAnalysis('timeline')}
                      disabled={analyzingYear}
                      className="lime-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-[#0A0A0A] cursor-pointer disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Refresh review
                    </button>
                  </div>
                </div>

                <TimelineRail
                  analysis={analysis}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={(id) => setSelectedNodeId(id)}
                  highlightedBandId={highlightedBandId}
                  onSelectBand={(id) => setHighlightedBandId(id)}
                />
              </>
            )}
          </div>
        )}

        {activeTab === 'insights' && (
          <div className="space-y-5">
            {!analysis ? (
              <EmptyWorkspaceState
                icon={Lightbulb}
                title={`No ${year} insights generated yet`}
                description="Once your records are synthesized, this feed highlights repeating patterns, blind spots, and public-vs-private gaps you can challenge and refine."
                primaryLabel={analyzingYear ? 'Building your year...' : `Generate ${year} insights`}
                primaryDisabled={analyzingYear}
                onPrimary={() => handleRunAnalysis('insights')}
                secondaryLabel="Open connectors"
                onSecondary={() => {
                  setActiveTab('connectors');
                  setHubSection('connections');
                }}
              />
            ) : (
              <InsightsPanel
                insights={analysis.insights}
                chains={analysis.chains}
                nodes={analysis.nodes}
                focusedInsightId={focusedInsightId}
                onJumpToNode={(nodeId) => {
                  setSelectedNodeId(nodeId);
                  setActiveTab('timeline');
                }}
                onChallengeInsight={handleChallengeInsight}
                hasRevisionsSincePlan={hasRevisionsSincePlan}
                isRegeneratingPlan={isRegeneratingPlan}
                onRegeneratePlan={handleRegeneratePlan}
              />
            )}
          </div>
        )}

        {activeTab === 'ask' && (
          <AskAnythingView
            year={year}
            analysis={analysis}
            messages={askMessages}
            pendingQuestion={pendingAskQuestion}
            onConsumePendingQuestion={() => setPendingAskQuestion(null)}
            onAddMessages={(msgs) => setAskMessages((prev) => [...prev, ...msgs])}
            onClearMessages={() => setAskMessages([])}
          />
        )}

        {activeTab === 'research' && (
          <DeepResearchView
            year={year}
            onSavedToMemory={() => {
              setRefreshSignal((s) => s + 1);
              flashNotice('Deep research report indexed into your RAG memory.');
            }}
          />
        )}

        {activeTab === 'plan' && (
          <div className="space-y-5">
            {!analysis ? (
              <EmptyWorkspaceState
                icon={Target}
                title={`Build your ${year + 1} operating plan`}
                description="Define what you want, what assets you already have, and what you can acquire — then combine it with your real year history into Q1–Q4 milestones and habit systems."
                primaryLabel={analyzingYear ? 'Building plan...' : `Synthesize ${year} & plan ${year + 1}`}
                primaryDisabled={analyzingYear}
                onPrimary={() => handleRunAnalysis('plan')}
                secondaryLabel="Edit goals & assets"
                onSecondary={() => setActiveTab('goals')}
              />
            ) : (
              <NextYearPlanView
                year={year}
                mode={mode}
                plan={analysis.nextYearPlan}
                insights={analysis.insights}
                hasRevisionsSincePlan={hasRevisionsSincePlan}
                isRegenerating={isRegeneratingPlan}
                onRegenerate={handleRegeneratePlan}
                onJumpToInsight={(insightId) => {
                  setFocusedInsightId(insightId);
                  setActiveTab('insights');
                }}
                onOpenGoals={() => setActiveTab('goals')}
              />
            )}
          </div>
        )}

        {activeTab === 'goals' && (
          <GoalsProfileView
            year={year}
            onBuildPlan={() => {
              if (analysis) handleRegeneratePlan().then(() => setActiveTab('plan'));
              else handleRunAnalysis('plan');
            }}
            onSaved={() => {
              setRefreshSignal((s) => s + 1);
              flashNotice('Goals & assets profile saved.');
            }}
          />
        )}

        {activeTab === 'connectors' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E6E8E0] bg-white p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'connections', label: 'Connections & Google', icon: Database },
                  { id: 'social', label: 'Social History', icon: FileArchive },
                  { id: 'transactions', label: 'Transactions', icon: Wallet },
                  { id: 'coverage', label: 'Coverage', icon: Activity },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = hubSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setHubSection(item.id as HubSection)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#0A0A0A] text-[#C8F169]'
                          : 'bg-[#F7F8F4] text-[#4A5045] hover:text-[#0A0A0A]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openMultimodalStudio('note')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE1D3] bg-[#ECFCCB] px-3 py-2 text-xs font-semibold text-[#365314] hover:brightness-95 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Note / Voice / Receipt
                </button>
                <button
                  type="button"
                  onClick={() => openUploadModal('financial')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E8E0] bg-white px-3 py-2 text-xs font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" /> Structured Upload
                </button>
              </div>
            </div>

            {hubSection === 'connections' && (
              <ConnectionCentre
                mode={mode}
                year={year}
                userEmail={displayEmail}
                refreshSignal={refreshSignal}
                analyzing={analyzingYear}
                onRunAnalysis={() => handleRunAnalysis('home')}
                onOpenUpload={(cat, plat) => openUploadModal(cat, plat)}
                onOpenSocial={(plat) => openSocialHistory(plat)}
                onOpenTransactions={() => setHubSection('transactions')}
                onDataChanged={() => setRefreshSignal((s) => s + 1)}
              />
            )}

            {hubSection === 'social' && (
              <SocialImportHistoryPanel
                year={year}
                initialPlatform={socialPlatform}
                onDataChanged={() => setRefreshSignal((s) => s + 1)}
              />
            )}

            {hubSection === 'transactions' && (
              <TransactionReviewPanel
                refreshSignal={refreshSignal}
                onOpenUpload={() => openUploadModal('financial', 'bank_statement')}
              />
            )}

            {hubSection === 'coverage' && (
              <CoverageDashboard
                mode={mode}
                year={year}
                refreshSignal={refreshSignal}
                onOpenUpload={(cat) => openUploadModal(cat)}
                onOpenSocial={(plat) => openSocialHistory(plat)}
                onOpenConnections={() => setHubSection('connections')}
                onOpenTransactions={() => setHubSection('transactions')}
              />
            )}
          </div>
        )}

        {activeTab === 'settings' && (
          <SettingsView
            year={year}
            dbUser={dbUser}
            onOpenConnectors={() => {
              setActiveTab('connectors');
              setHubSection('connections');
            }}
            onSwitchAccount={handleSwitchAccount}
            onSignOut={handleSignOut}
            onAccountDeleted={async () => {
              await handleSignOut();
              navigatePublic('/');
            }}
            onNavigateLegal={navigatePublic}
            onRagChanged={() => setRefreshSignal((s) => s + 1)}
          />
        )}
        </Suspense>
      </div>

      {/* Drawers, Modals, Palettes & Overlays */}
      <Suspense fallback={null}>
        {selectedNode && (
          <EvidenceDrawer
            node={selectedNode}
            allNodes={analysis?.nodes ?? []}
            onClose={() => setSelectedNodeId(null)}
            onSelectNode={(id) => setSelectedNodeId(id)}
            onTogglePrivate={handleToggleNodePrivacy}
          />
        )}

        {multimodalOpen && (
          <MultimodalUploadStudio
            isOpen={multimodalOpen}
            onClose={() => setMultimodalOpen(false)}
            year={year}
            initialType={multimodalType}
            onOpenStructuredUpload={() => {
              setMultimodalOpen(false);
              openUploadModal('financial');
            }}
            onIngested={() => {
              setRefreshSignal((s) => s + 1);
              flashNotice('Extracted, indexed into memory, and raw media discarded.');
            }}
          />
        )}

        {uploadOpen && (
          <UniversalUploadModal
            isOpen={uploadOpen}
            onClose={() => setUploadOpen(false)}
            mode={mode}
            year={year}
            initialCategory={uploadCategory}
            initialPlatform={uploadPlatform}
            onUploaded={() => setRefreshSignal((s) => s + 1)}
          />
        )}

        {checkinOpen && (
          <WeeklyCheckinModal
            isOpen={checkinOpen}
            onClose={() => setCheckinOpen(false)}
            year={year}
            onSaved={(streakWeeks) => {
              setRefreshSignal((s) => s + 1);
              flashNotice(`Weekly check-in saved (${streakWeeks} week streak).`);
            }}
          />
        )}

        {searchOpen && (
          <MemorySearchPalette
            isOpen={searchOpen}
            onClose={() => setSearchOpen(false)}
            year={year}
            onAskQuestion={(query) => {
              setSearchOpen(false);
              handleQuickAsk(query);
            }}
          />
        )}

        {analyzingYear && <BuildingYearOverlay active={analyzingYear} year={year} />}
      </Suspense>
    </WhiteDiaryShell>
  );
}

interface EmptyWorkspaceStateProps {
  icon: typeof Compass;
  title: string;
  description: string;
  primaryLabel: string;
  primaryDisabled?: boolean;
  onPrimary: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
}

function EmptyWorkspaceState({
  icon: Icon,
  title,
  description,
  primaryLabel,
  primaryDisabled,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: EmptyWorkspaceStateProps) {
  return (
    <div className="mx-auto max-w-xl rounded-[28px] border border-[#E6E8E0] bg-white p-10 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFCCB] text-[#365314]">
        <Icon className="h-6 w-6" />
      </div>
      <h2 className="mt-5 text-2xl font-extrabold tracking-tight text-[#0A0A0A]">{title}</h2>
      <p className="mt-2.5 text-sm leading-relaxed text-[#5C6056]">{description}</p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          disabled={primaryDisabled}
          onClick={onPrimary}
          className="lime-gradient inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold text-[#0A0A0A] shadow-sm hover:brightness-95 cursor-pointer disabled:opacity-60"
        >
          {primaryDisabled ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {primaryLabel}
        </button>
        <button
          type="button"
          onClick={onSecondary}
          className="inline-flex items-center gap-2 rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] px-5 py-3 text-sm font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
        >
          {secondaryLabel}
        </button>
      </div>
    </div>
  );
}

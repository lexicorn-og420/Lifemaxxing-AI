import { useEffect, useState } from 'react';
import { computeLaneCoverage } from './data/sources';
import {
  AppScreen,
  AskMessage,
  ConnectedSourceState,
  ReviewMode,
  YearReviewAnalysis,
} from './types/review';
import {
  buildRedactedShareSnapshot,
  decodeShareHash,
  loadWorkspaceState,
  PersistedWorkspaceState,
  RedactedShareSnapshot,
  saveWorkspaceState,
} from './utils/storage';
import LandingPage from './components/LandingPage';
import OnboardingModeSplit from './components/OnboardingModeSplit';
import ConnectSourcesScreen from './components/ConnectSourcesScreen';
import ReviewWorkspace from './components/ReviewWorkspace';
import StoryPreviewPage from './components/StoryPreviewPage';

export default function App() {
  const [persisted, setPersisted] = useState<PersistedWorkspaceState>(() =>
    loadWorkspaceState()
  );
  const [screen, setScreen] = useState<AppScreen>('landing');
  const [sharedLinkSnapshot, setSharedLinkSnapshot] =
    useState<RedactedShareSnapshot | null>(null);
  const [isStandaloneLink, setIsStandaloneLink] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Detect shared story hash (#story=...) on initial load
  useEffect(() => {
    const checkHash = () => {
      const snap = decodeShareHash(window.location.hash);
      if (snap) {
        setSharedLinkSnapshot(snap);
        setIsStandaloneLink(true);
        setScreen('story_preview');
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Sync workspace state to localStorage
  useEffect(() => {
    saveWorkspaceState(persisted);
  }, [persisted]);

  const activeMode: ReviewMode = persisted.mode ?? 'individual';
  const activeSources = persisted.sourcesByMode[activeMode];
  const activeAnalysis = persisted.analysisByMode[activeMode];
  const activeAskHistory = persisted.askHistoryByMode[activeMode];

  const handleStartReview = (preselectMode?: ReviewMode) => {
    if (preselectMode) {
      setPersisted((prev) => ({ ...prev, mode: preselectMode }));
    }
    setScreen('onboarding');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResumeSaved = () => {
    const m = persisted.mode ?? (persisted.analysisByMode.team ? 'team' : 'individual');
    setPersisted((prev) => ({ ...prev, mode: m }));
    if (persisted.analysisByMode[m]) {
      setScreen('workspace');
    } else {
      setScreen('connect');
    }
  };

  const handleConfirmOnboarding = (mode: ReviewMode, year: number, ownerLabel: string) => {
    setPersisted((prev) => ({
      ...prev,
      mode,
      year,
      ownerLabel,
    }));
    setAnalysisError(null);
    setScreen('connect');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateSources = (sources: ConnectedSourceState[]) => {
    setPersisted((prev) => ({
      ...prev,
      sourcesByMode: {
        ...prev.sourcesByMode,
        [activeMode]: sources,
      },
    }));
  };

  const handleRunAnalysis = async () => {
    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const coverage = computeLaneCoverage(activeMode, activeSources);
      const missingLanes = coverage.lanes
        .filter((l) => l.status === 'missing')
        .map((l) => l.lane);
      const weakLanes = coverage.lanes
        .filter((l) => l.status === 'partial')
        .map((l) => l.lane);

      const res = await fetch('/api/analyze-year', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: activeMode,
          year: persisted.year,
          ownerLabel: persisted.ownerLabel,
          sources: activeSources.filter((s) => s.consented && s.rawContent.trim().length > 0),
          missingLanes,
          weakLanes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Analysis failed.');
      }

      setPersisted((prev) => ({
        ...prev,
        analysisByMode: {
          ...prev.analysisByMode,
          [activeMode]: data as YearReviewAnalysis,
        },
        askHistoryByMode: {
          ...prev.askHistoryByMode,
          [activeMode]: [],
        },
      }));
      setScreen('workspace');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to analyze year.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleUpdateAnalysis = (next: YearReviewAnalysis) => {
    setPersisted((prev) => ({
      ...prev,
      analysisByMode: {
        ...prev.analysisByMode,
        [activeMode]: next,
      },
    }));
  };

  const handleAddAskMessages = (msgs: AskMessage[]) => {
    setPersisted((prev) => ({
      ...prev,
      askHistoryByMode: {
        ...prev.askHistoryByMode,
        [activeMode]: [...prev.askHistoryByMode[activeMode], ...msgs],
      },
    }));
  };

  const handleOpenStoryPreview = () => {
    if (!activeAnalysis) return;
    setSharedLinkSnapshot(buildRedactedShareSnapshot(activeAnalysis));
    setIsStandaloneLink(false);
    setScreen('story_preview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitStoryPreview = () => {
    if (isStandaloneLink) {
      window.history.replaceState(null, '', window.location.pathname);
      setIsStandaloneLink(false);
      setSharedLinkSnapshot(null);
      setScreen('landing');
    } else {
      setScreen('workspace');
    }
  };

  if (screen === 'story_preview' && sharedLinkSnapshot) {
    return (
      <StoryPreviewPage
        snapshot={sharedLinkSnapshot}
        onExitPreview={handleExitStoryPreview}
        isStandaloneLink={isStandaloneLink}
      />
    );
  }

  if (screen === 'onboarding') {
    return (
      <OnboardingModeSplit
        initialMode={persisted.mode}
        initialYear={persisted.year}
        initialOwnerLabel={persisted.ownerLabel}
        onBack={() => setScreen('landing')}
        onConfirm={handleConfirmOnboarding}
      />
    );
  }

  if (screen === 'connect') {
    return (
      <ConnectSourcesScreen
        mode={activeMode}
        year={persisted.year}
        ownerLabel={persisted.ownerLabel}
        connectedSources={activeSources}
        isAnalyzing={isAnalyzing}
        analysisError={analysisError}
        hasExistingAnalysis={Boolean(activeAnalysis)}
        onBackToOnboarding={() => setScreen('onboarding')}
        onOpenExistingWorkspace={() => setScreen('workspace')}
        onUpdateSources={handleUpdateSources}
        onRunAnalysis={handleRunAnalysis}
      />
    );
  }

  if (screen === 'workspace' && activeAnalysis) {
    return (
      <ReviewWorkspace
        analysis={activeAnalysis}
        connectedSources={activeSources}
        askMessages={activeAskHistory}
        onUpdateAnalysis={handleUpdateAnalysis}
        onAddAskMessages={handleAddAskMessages}
        onEditSources={() => setScreen('connect')}
        onOpenStoryPreview={handleOpenStoryPreview}
        onReturnLanding={() => setScreen('landing')}
      />
    );
  }

  const hasSavedReview = Boolean(
    persisted.analysisByMode.individual ||
      persisted.analysisByMode.team ||
      persisted.sourcesByMode.individual.length > 0 ||
      persisted.sourcesByMode.team.length > 0
  );

  return (
    <LandingPage
      onStartReview={handleStartReview}
      hasSavedReview={hasSavedReview}
      onResumeSaved={handleResumeSaved}
    />
  );
}

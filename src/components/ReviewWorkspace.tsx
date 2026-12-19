import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Lock,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import {
  AskMessage,
  ConnectedSourceState,
  TimelineNode,
  WorkspaceTab,
  YearReviewAnalysis,
} from '../types/review';
import { computeLaneCoverage } from '../data/sources';
import TimelineRail from './TimelineRail';
import EvidenceDrawer from './EvidenceDrawer';
import InsightsPanel from './InsightsPanel';
import NextYearPlanView from './NextYearPlanView';
import ShareableExportView from './ShareableExportView';
import AskAnythingDrawer from './AskAnythingDrawer';

interface ReviewWorkspaceProps {
  analysis: YearReviewAnalysis;
  connectedSources: ConnectedSourceState[];
  askMessages: AskMessage[];
  onUpdateAnalysis: (next: YearReviewAnalysis) => void;
  onAddAskMessages: (msgs: AskMessage[]) => void;
  onEditSources: () => void;
  onOpenStoryPreview: () => void;
  onReturnLanding: () => void;
}

export default function ReviewWorkspace({
  analysis,
  connectedSources,
  askMessages,
  onUpdateAnalysis,
  onAddAskMessages,
  onEditSources,
  onOpenStoryPreview,
  onReturnLanding,
}: ReviewWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('timeline');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    () => analysis.nodes.find((n) => n.isTurningPoint)?.id ?? analysis.nodes[0]?.id ?? null
  );
  const [highlightedBandId, setHighlightedBandId] = useState<string | null>(null);
  const [focusedInsightId, setFocusedInsightId] = useState<string | null>(null);
  const [isAskOpen, setIsAskOpen] = useState(false);
  const [isAskLoading, setIsAskLoading] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const [revisionCount, setRevisionCount] = useState<number>(0);
  const [isRegeneratingPlan, setIsRegeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const coverage = useMemo(
    () => computeLaneCoverage(analysis.mode, connectedSources),
    [analysis.mode, connectedSources]
  );

  const selectedNode: TimelineNode | null = useMemo(
    () => analysis.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [analysis.nodes, selectedNodeId]
  );

  const turningPoints = useMemo(
    () =>
      analysis.nodes
        .filter((n) => n.isTurningPoint)
        .sort((a, b) => (a.turningPointRank ?? 99) - (b.turningPointRank ?? 99)),
    [analysis.nodes]
  );

  const privateCount = useMemo(
    () => analysis.nodes.filter((n) => n.private).length,
    [analysis.nodes]
  );

  const hasRevisionsSincePlan =
    revisionCount > (analysis.nextYearPlan.generatedFromRevisionCount ?? 0);

  const handleTogglePrivate = (nodeId: string) => {
    const nextNodes = analysis.nodes.map((n) =>
      n.id === nodeId ? { ...n, private: !n.private } : n
    );
    onUpdateAnalysis({ ...analysis, nodes: nextNodes });
  };

  const handleJumpToNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setActiveTab('timeline');
    setIsAskOpen(false);
  };

  const handleJumpToInsight = (insightId: string) => {
    setFocusedInsightId(insightId);
    setActiveTab('insights');
    setTimeout(() => {
      const el = document.getElementById(`insight-anchor-${insightId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleAsk = async (question: string) => {
    const userMsg: AskMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: question,
      timestamp: new Date().toISOString(),
    };
    onAddAskMessages([userMsg]);
    setIsAskLoading(true);
    setAskError(null);

    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: analysis.mode,
          question,
          history: [...askMessages, userMsg],
          timelineContext: {
            nodes: analysis.nodes,
            insights: analysis.insights,
            patternBands: analysis.patternBands,
            chains: analysis.chains,
            coverageHonestyNote: analysis.summary.coverageHonestyNote,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to answer question.');
      }

      const analystMsg: AskMessage = {
        id: `a-${Date.now()}`,
        role: 'analyst',
        text: data.answer,
        confidence: data.confidence,
        evidenceGapWarning: data.evidenceGapWarning || undefined,
        citations: Array.isArray(data.citations) ? data.citations : [],
        followUpQuestions: Array.isArray(data.followUpQuestions) ? data.followUpQuestions : [],
        timestamp: new Date().toISOString(),
      };
      onAddAskMessages([analystMsg]);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Unable to reach analyst.');
    } finally {
      setIsAskLoading(false);
    }
  };

  const handleChallengeInsight = async (insightId: string, challengeText: string) => {
    const target = analysis.insights.find((i) => i.id === insightId);
    if (!target) return;

    const res = await fetch('/api/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: analysis.mode,
        insight: target,
        challengeText,
        allNodes: analysis.nodes,
        patternBands: analysis.patternBands,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to evaluate challenge.');
    }

    const nextInsights = analysis.insights.map((ins) => {
      if (ins.id !== insightId) return ins;
      const exchange = {
        id: `ch-${Date.now()}`,
        timestamp: new Date().toISOString(),
        userChallenge: challengeText,
        stance: data.stance,
        analystResponse: data.responseExplanation,
        revisionNote: data.revisionNote,
      };
      return {
        ...ins,
        title: data.updatedInsight?.title ?? ins.title,
        claim: data.updatedInsight?.claim ?? ins.claim,
        nuance: data.updatedInsight?.nuance ?? ins.nuance,
        confidence: data.updatedInsight?.confidence ?? ins.confidence,
        evidenceSummary: data.updatedInsight?.evidenceSummary ?? ins.evidenceSummary,
        evidenceNodeIds: data.updatedInsight?.evidenceNodeIds ?? ins.evidenceNodeIds,
        revisionNote: data.revisionNote ?? ins.revisionNote,
        challengeHistory: [...(ins.challengeHistory ?? []), exchange],
      };
    });

    let nextBands = [...analysis.patternBands];
    const adj = data.bandAdjustment;
    if (adj && adj.action !== 'none' && adj.bandId) {
      if (adj.action === 'remove') {
        nextBands = nextBands.filter((b) => b.id !== adj.bandId);
      } else {
        nextBands = nextBands.map((b) => {
          if (b.id !== adj.bandId) return b;
          return {
            ...b,
            label: adj.newLabel || b.label,
            startDate: adj.newStartDate || b.startDate,
            endDate: adj.newEndDate || b.endDate,
            description: adj.newDescription || b.description,
          };
        });
      }
    }

    setRevisionCount((c) => c + 1);
    onUpdateAnalysis({
      ...analysis,
      insights: nextInsights,
      patternBands: nextBands,
    });
  };

  const handleRegeneratePlan = async () => {
    setIsRegeneratingPlan(true);
    setPlanError(null);
    try {
      const res = await fetch('/api/regenerate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: analysis.mode,
          insights: analysis.insights,
          patternBands: analysis.patternBands,
          nodes: analysis.nodes,
          revisionCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not regenerate plan.');
      }
      onUpdateAnalysis({
        ...analysis,
        nextYearPlan: data.nextYearPlan,
      });
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Plan update failed.');
    } finally {
      setIsRegeneratingPlan(false);
    }
  };

  const exportTabLabel = analysis.mode === 'team' ? 'Board Report' : 'Shareable Story';

  return (
    <div className="min-h-screen bg-[#0C0C0E] text-[#ECEAE4]">
      {/* Sticky Workspace Header */}
      <header className="no-print sticky top-0 z-30 border-b border-white/[0.08] bg-[#0C0C0E]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-6 px-6 py-3.5">
          <div className="flex items-center gap-6 shrink-0">
            <button
              type="button"
              onClick={onReturnLanding}
              className="font-serif text-xl font-medium text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Annals
            </button>

            <nav className="hidden md:flex items-center gap-1 rounded-md bg-[#141418] p-1 border border-white/[0.08]">
              {(
                [
                  { id: 'timeline', label: 'Timeline' },
                  { id: 'insights', label: 'Insights' },
                  { id: 'plan', label: 'Next-Year Plan' },
                  { id: 'export', label: exportTabLabel },
                ] as { id: WorkspaceTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#E59A46] text-[#0C0C0E]'
                      : 'text-[#A5A29B] hover:text-[#F5F3EE]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onEditSources}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] px-3 py-2 text-xs text-[#C7C3BA] hover:border-white/[0.28] hover:text-[#F5F3EE] whitespace-nowrap cursor-pointer"
            >
              <Database className="h-3.5 w-3.5 text-[#A5A29B]" />
              Sources ({connectedSources.filter((s) => s.consented).length})
            </button>

            <button
              type="button"
              onClick={() => setIsAskOpen(true)}
              className="inline-flex items-center gap-2 rounded-md bg-[#E59A46] px-4 py-2 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Ask anything
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="md:hidden border-t border-white/[0.06] px-4 py-2 flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'timeline', label: 'Timeline' },
              { id: 'insights', label: 'Insights' },
              { id: 'plan', label: 'Plan' },
              { id: 'export', label: exportTabLabel },
            ] as { id: WorkspaceTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#E59A46] text-[#0C0C0E]'
                  : 'text-[#A5A29B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
        {/* Top Editorial Summary & Coverage Strip */}
        <section className="no-print rounded-lg border border-white/[0.09] bg-[#131317] p-6 lg:p-7">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#A5A29B] mb-2">
                <span className="font-mono text-[#E59A46]">
                  {analysis.year} · {analysis.mode === 'individual' ? 'INDIVIDUAL REVIEW' : 'TEAM SEASON REVIEW'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{analysis.ownerLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3 text-[#4ADE80]" />
                  {privateCount} private node{privateCount === 1 ? '' : 's'} protected
                </span>
              </div>

              <h1 className="font-serif text-2xl lg:text-4xl font-medium text-[#F5F3EE] leading-tight">
                {analysis.summary.headline}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#C7C3BA] max-w-3xl">
                {analysis.summary.narrative}
              </p>
              {analysis.summary.directorNote && (
                <p className="mt-3 font-serif italic text-sm text-[#E59A46]">
                  Director&apos;s note: “{analysis.summary.directorNote}”
                </p>
              )}
            </div>

            {/* Honest Coverage Note */}
            <div className="lg:col-span-4 rounded-md border border-white/[0.08] bg-[#0E0E11] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono uppercase tracking-wider text-[#8E8B84]">
                  Coverage &amp; Gaps
                </span>
                <span className="font-mono tabular-nums text-[#E59A46]">
                  {coverage.overallScore}% mapped
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#A5A29B]">
                {analysis.summary.coverageHonestyNote}
              </p>
              {coverage.honestGapWarnings.length > 0 && (
                <div className="pt-2 border-t border-white/[0.07] flex items-start gap-2 text-[11px] text-[#E59A46]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{coverage.honestGapWarnings[0]}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {planError && (
          <div className="rounded-md border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
            {planError}
          </div>
        )}

        {/* TAB 1: TIMELINE */}
        {activeTab === 'timeline' && (
          <div className="space-y-6">
            <TimelineRail
              analysis={analysis}
              selectedNodeId={selectedNodeId}
              onSelectNode={(id) => setSelectedNodeId(id)}
              highlightedBandId={highlightedBandId}
              onSelectBand={setHighlightedBandId}
            />

            {/* Evidence Card for Selected Node */}
            {selectedNode ? (
              <EvidenceDrawer
                node={selectedNode}
                allNodes={analysis.nodes}
                onClose={() => setSelectedNodeId(null)}
                onSelectNode={(id) => setSelectedNodeId(id)}
                onTogglePrivate={handleTogglePrivate}
              />
            ) : (
              <div className="rounded-lg border border-white/[0.08] bg-[#131317] p-5 text-sm text-[#A5A29B]">
                Select any node on the Jan–Dec rail above to inspect its exact quote, confidence label, cross-source links, and privacy toggle.
              </div>
            )}

            {/* Turning Points Quick Index */}
            {turningPoints.length > 0 && (
              <section className="rounded-lg border border-white/[0.08] bg-[#131317] p-5">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#E59A46]" />
                    <h2 className="font-serif text-lg text-[#F5F3EE]">
                      Flagged Turning Points ({turningPoints.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('insights')}
                    className="text-xs text-[#E59A46] hover:underline cursor-pointer"
                  >
                    Inspect all insights &amp; challenge →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {turningPoints.map((tp, idx) => (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => setSelectedNodeId(tp.id)}
                      className={`text-left rounded-md border p-3.5 transition-colors cursor-pointer ${
                        selectedNodeId === tp.id
                          ? 'border-[#E59A46] bg-[#1B1915]'
                          : 'border-white/[0.08] bg-[#0E0E11] hover:border-white/[0.22]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#8E8B84] mb-1">
                        <span>TP 0{idx + 1} · {tp.date}</span>
                        <span>{tp.lane}</span>
                      </div>
                      <p className="text-xs font-semibold text-[#F5F3EE]">{tp.title}</p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: INSIGHTS & CHALLENGE MODE */}
        {activeTab === 'insights' && (
          <InsightsPanel
            insights={analysis.insights}
            chains={analysis.chains ?? []}
            nodes={analysis.nodes}
            focusedInsightId={focusedInsightId}
            onJumpToNode={handleJumpToNode}
            onChallengeInsight={handleChallengeInsight}
            hasRevisionsSincePlan={hasRevisionsSincePlan}
            isRegeneratingPlan={isRegeneratingPlan}
            onRegeneratePlan={handleRegeneratePlan}
          />
        )}

        {/* TAB 3: NEXT-YEAR PLAN */}
        {activeTab === 'plan' && (
          <NextYearPlanView
            year={analysis.year}
            mode={analysis.mode}
            plan={analysis.nextYearPlan}
            insights={analysis.insights}
            hasRevisionsSincePlan={hasRevisionsSincePlan}
            isRegenerating={isRegeneratingPlan}
            onRegenerate={handleRegeneratePlan}
            onJumpToInsight={handleJumpToInsight}
          />
        )}

        {/* TAB 4: SHAREABLE STORY / BOARD REPORT */}
        {activeTab === 'export' && (
          <ShareableExportView
            analysis={analysis}
            onOpenStoryPreview={onOpenStoryPreview}
            onJumpToNode={handleJumpToNode}
          />
        )}
      </main>

      <AskAnythingDrawer
        isOpen={isAskOpen}
        mode={analysis.mode}
        messages={askMessages}
        isLoading={isAskLoading}
        error={askError}
        onClose={() => setIsAskOpen(false)}
        onAsk={handleAsk}
        onJumpToCitation={handleJumpToNode}
      />
    </div>
  );
}

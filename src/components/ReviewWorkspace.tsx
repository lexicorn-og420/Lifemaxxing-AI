import { useMemo, useState } from 'react';
import {
  Database,
  Lock,
  MessageSquare,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  AskMessage,
  TimelineNode,
  WorkspaceTab,
  YearReviewAnalysis,
} from '../types/review';
import { authFetch } from '../lib/firebase';
import { BrandMark } from './BrandMark';
import TimelineRail from './TimelineRail';
import EvidenceDrawer from './EvidenceDrawer';
import InsightsPanel from './InsightsPanel';
import NextYearPlanView from './NextYearPlanView';
import ShareableExportView from './ShareableExportView';
import AskAnythingDrawer from './AskAnythingDrawer';

interface ReviewWorkspaceProps {
  analysis: YearReviewAnalysis;
  askMessages: AskMessage[];
  isSamplePreview?: boolean;
  onUpdateAnalysis: (next: YearReviewAnalysis) => void;
  onAddAskMessages: (msgs: AskMessage[]) => void;
  onOpenConnections: () => void;
  onOpenUpload: () => void;
  onOpenStoryPreview: () => void;
  onReturnLanding: () => void;
}

export default function ReviewWorkspace({
  analysis,
  askMessages,
  isSamplePreview = false,
  onUpdateAnalysis,
  onAddAskMessages,
  onOpenConnections,
  onOpenUpload,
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
    if (isSamplePreview) {
      setAskError('Sign in and build your own review to use live AI Q&A over your records.');
      return;
    }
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
      const res = await authFetch('/api/ask', {
        method: 'POST',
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
      if (!res.ok) throw new Error(data.error || 'Failed to answer question.');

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
    if (isSamplePreview) {
      throw new Error('Sign in and generate your real review to challenge conclusions.');
    }
    const target = analysis.insights.find((i) => i.id === insightId);
    if (!target) return;

    const res = await authFetch('/api/challenge', {
      method: 'POST',
      body: JSON.stringify({
        mode: analysis.mode,
        insight: target,
        challengeText,
        allNodes: analysis.nodes,
        patternBands: analysis.patternBands,
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to evaluate challenge.');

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
        nextBands = nextBands.map((b) =>
          b.id !== adj.bandId
            ? b
            : {
                ...b,
                label: adj.newLabel || b.label,
                startDate: adj.newStartDate || b.startDate,
                endDate: adj.newEndDate || b.endDate,
                description: adj.newDescription || b.description,
              }
        );
      }
    }

    setRevisionCount((c) => c + 1);
    onUpdateAnalysis({ ...analysis, insights: nextInsights, patternBands: nextBands });
  };

  const handleRegeneratePlan = async () => {
    if (isSamplePreview) {
      setPlanError('Sign in to regenerate a plan from your own data.');
      return;
    }
    setIsRegeneratingPlan(true);
    setPlanError(null);
    try {
      const res = await authFetch('/api/regenerate-plan', {
        method: 'POST',
        body: JSON.stringify({
          mode: analysis.mode,
          insights: analysis.insights,
          patternBands: analysis.patternBands,
          nodes: analysis.nodes,
          revisionCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not regenerate plan.');
      onUpdateAnalysis({ ...analysis, nextYearPlan: data.nextYearPlan });
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Plan update failed.');
    } finally {
      setIsRegeneratingPlan(false);
    }
  };

  const exportTabLabel = analysis.mode === 'team' ? 'Board Report' : 'Shareable Story';

  return (
    <div className="min-h-screen paper-grid text-[#111113]">
      {/* Sticky Workspace Header */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E5E3DC] bg-[#FAF9F6]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 px-6 h-[68px]">
          <div className="flex items-center gap-6 shrink-0">
            <button type="button" onClick={onReturnLanding} className="cursor-pointer focus:outline-none">
              <BrandMark size="sm" />
            </button>

            <nav className="hidden md:flex items-center gap-1 rounded-xl bg-[#F3F1EB] p-1 border border-[#E5E3DC]">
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
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#111113] text-white'
                      : 'text-[#57554E] hover:text-[#111113]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E3DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#111113] hover:border-[#111113] whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload
            </button>

            <button
              type="button"
              onClick={onOpenConnections}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E3DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#111113] hover:border-[#111113] whitespace-nowrap cursor-pointer"
            >
              <Database className="h-3.5 w-3.5 text-[#57554E]" />
              Connections
            </button>

            <button
              type="button"
              onClick={() => setIsAskOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A] transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Ask anything
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="md:hidden border-t border-[#E5E3DC] px-4 py-2 flex items-center gap-1 overflow-x-auto bg-white">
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
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                activeTab === tab.id ? 'bg-[#111113] text-white' : 'text-[#57554E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
        {isSamplePreview && (
          <div className="no-print rounded-xl border border-[#7BA453]/40 bg-[#EAE7BE]/50 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#1F2418]">
            <span>
              <strong>Sample preview mode:</strong> Illustrative data so you can explore the Lifemaxxing AI timeline and report layout before signing in.
            </span>
            <button
              type="button"
              onClick={onOpenConnections}
              className="px-3.5 py-1.5 rounded-full bg-[#111113] text-white font-semibold hover:bg-[#27272A] cursor-pointer"
            >
              Start my real review
            </button>
          </div>
        )}

        {/* Top Editorial Summary & Coverage Note */}
        <section className="no-print rounded-2xl border border-[#E5E3DC] bg-white p-6 lg:p-7 shadow-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#57554E] mb-2">
                <span className="font-mono font-semibold text-[#5B6BE1]">
                  {analysis.year} · {analysis.mode === 'individual' ? 'INDIVIDUAL REVIEW' : 'TEAM SEASON REVIEW'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{analysis.ownerLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#217045]">
                  <Lock className="h-3 w-3" />
                  {privateCount} private node{privateCount === 1 ? '' : 's'} protected
                </span>
              </div>

              <h1 className="text-2xl lg:text-4xl font-bold tracking-tight text-[#111113] leading-tight">
                {analysis.summary.headline}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#57554E] max-w-3xl">
                {analysis.summary.narrative}
              </p>
              {analysis.summary.directorNote && (
                <p className="mt-3 font-serif italic text-base text-[#111113]">
                  Director&apos;s note: “{analysis.summary.directorNote}”
                </p>
              )}
            </div>

            <div className="lg:col-span-4 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono uppercase tracking-wider text-[#57554E]">
                  Coverage &amp; Gaps
                </span>
                <span className="font-mono text-[#217045] font-semibold">
                  Honest assessment
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#57554E]">
                {analysis.summary.coverageHonestyNote}
              </p>
            </div>
          </div>
        </section>

        {planError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {planError}
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-6">
            <TimelineRail
              analysis={analysis}
              selectedNodeId={selectedNodeId}
              onSelectNode={(id) => setSelectedNodeId(id)}
              highlightedBandId={highlightedBandId}
              onSelectBand={setHighlightedBandId}
            />

            {selectedNode ? (
              <EvidenceDrawer
                node={selectedNode}
                allNodes={analysis.nodes}
                onClose={() => setSelectedNodeId(null)}
                onSelectNode={(id) => setSelectedNodeId(id)}
                onTogglePrivate={handleTogglePrivate}
              />
            ) : (
              <div className="rounded-2xl border border-[#E5E3DC] bg-white p-5 text-sm text-[#57554E]">
                Select any node on the Jan–Dec rail above to inspect its exact quote, confidence label, cross-source links, and privacy toggle.
              </div>
            )}

            {turningPoints.length > 0 && (
              <section className="rounded-2xl border border-[#E5E3DC] bg-white p-5">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#7BA453]" />
                    <h2 className="text-lg font-bold text-[#111113]">
                      Flagged Turning Points ({turningPoints.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('insights')}
                    className="text-xs font-semibold text-[#5B6BE1] hover:underline cursor-pointer"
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
                      className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        selectedNodeId === tp.id
                          ? 'border-[#111113] bg-[#FAF9F6]'
                          : 'border-[#E5E3DC] bg-white hover:border-[#CBC7BC]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#57554E] mb-1">
                        <span>TP 0{idx + 1} · {tp.date}</span>
                        <span>{tp.lane}</span>
                      </div>
                      <p className="text-xs font-semibold text-[#111113]">{tp.title}</p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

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

        {activeTab === 'export' && (
          <ShareableExportView
            analysis={analysis}
            onOpenStoryPreview={onOpenStoryPreview}
            onJumpToNode={handleJumpToNode}
          />
        )}

        {/* Guided Workflow Outcome -> Next Step Strip */}
        <section className="no-print rounded-2xl border border-[#E5E3DC] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#5B6BE1]">
              {activeTab === 'timeline'
                ? `Outcome: ${analysis.nodes.length} event(s) & ${turningPoints.length} turning point(s) mapped`
                : activeTab === 'insights'
                ? `Outcome: ${analysis.insights.length} evidence-backed insight(s) ready`
                : activeTab === 'plan'
                ? `Outcome: ${analysis.nextYearPlan.quarterlyMilestones.length} quarterly track(s) built`
                : `Outcome: ${privateCount} private record(s) redacted from shareable view`}
            </p>
            <p className="text-[14px] font-bold text-[#111113]">
              {activeTab === 'timeline'
                ? 'Next step: Review insights and challenge any conclusion.'
                : activeTab === 'insights'
                ? 'Next step: Turn verified insights into your Next-Year Plan.'
                : activeTab === 'plan'
                ? 'Next step: Preview your redacted shareable story.'
                : 'Done! Add more sources anytime to refine your Next-Year Plan.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab !== 'plan' && (
              <button
                type="button"
                onClick={() => setActiveTab('plan')}
                className="px-4 py-2 rounded-full border border-[#E5E3DC] bg-[#FAF9F6] text-[12px] font-semibold text-[#111113] hover:border-[#111113] cursor-pointer"
              >
                Jump to Next-Year Plan
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'timeline') setActiveTab('insights');
                else if (activeTab === 'insights') setActiveTab('plan');
                else if (activeTab === 'plan') setActiveTab('export');
                else onOpenConnections();
              }}
              className="px-5 py-2 rounded-full bg-[#111113] text-white text-[12px] font-semibold hover:bg-[#27272A] cursor-pointer"
            >
              {activeTab === 'timeline'
                ? 'Go to Insights →'
                : activeTab === 'insights'
                ? 'Build Next-Year Plan →'
                : activeTab === 'plan'
                ? `Open ${exportTabLabel} →`
                : 'Add More Sources →'}
            </button>
          </div>
        </section>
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

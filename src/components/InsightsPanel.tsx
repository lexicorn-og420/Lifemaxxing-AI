import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
} from 'lucide-react';
import { LANE_META } from '../data/sources';
import {
  ConfidenceLevel,
  CrossSourceChain,
  ReviewInsight,
  TimelineNode,
} from '../types/review';

interface InsightsPanelProps {
  insights: ReviewInsight[];
  chains: CrossSourceChain[];
  nodes: TimelineNode[];
  focusedInsightId?: string | null;
  onJumpToNode: (nodeId: string) => void;
  onChallengeInsight: (insightId: string, challengeText: string) => Promise<void>;
  hasRevisionsSincePlan: boolean;
  isRegeneratingPlan: boolean;
  onRegeneratePlan: () => void;
}

type CategoryFilter = 'all' | 'pattern' | 'turning_point' | 'blind_spot' | 'public_private_gap';

const CATEGORY_LABELS: Record<ReviewInsight['category'], string> = {
  pattern: 'Pattern',
  turning_point: 'Turning point',
  blind_spot: 'Blind spot',
  public_private_gap: 'Public vs. private gap',
};

const CONFIDENCE_LABELS: Record<ConfidenceLevel, { text: string; colorClass: string }> = {
  strong: { text: 'Strong evidence', colorClass: 'text-[#217045]' },
  weak: { text: 'Weak evidence', colorClass: 'text-[#B45309]' },
  guess: { text: 'Working hypothesis', colorClass: 'text-[#57554E]' },
};

const STEP_LABELS: Record<string, string> = {
  decision: 'Decision',
  consequence: 'Consequence',
  cost: 'Cost',
  mood: 'Mood / Toll',
  next_decision: 'Next decision',
};

export default function InsightsPanel({
  insights,
  chains,
  nodes,
  focusedInsightId,
  onJumpToNode,
  onChallengeInsight,
  hasRevisionsSincePlan,
  isRegeneratingPlan,
  onRegeneratePlan,
}: InsightsPanelProps) {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [challengingId, setChallengingId] = useState<string | null>(null);
  const [challengeDraft, setChallengeDraft] = useState<string>('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [challengeError, setChallengeError] = useState<string | null>(null);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const filteredInsights = useMemo(() => {
    if (filter === 'all') return insights;
    return insights.filter((i) => i.category === filter);
  }, [insights, filter]);

  const handleOpenChallenge = (insightId: string) => {
    if (challengingId === insightId) {
      setChallengingId(null);
      return;
    }
    setChallengingId(insightId);
    setChallengeDraft('');
    setChallengeError(null);
  };

  const handleSubmit = async (insightId: string) => {
    if (!challengeDraft.trim()) return;
    setSubmittingId(insightId);
    setChallengeError(null);
    try {
      await onChallengeInsight(insightId, challengeDraft.trim());
      setChallengingId(null);
      setChallengeDraft('');
    } catch (err) {
      setChallengeError(err instanceof Error ? err.message : 'Challenge failed.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-10">
      {hasRevisionsSincePlan && (
        <div className="rounded-xl border border-[#5B6BE1]/40 bg-[#5B6BE1]/5 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-4 w-4 text-[#5B6BE1] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[#111113]">
                Insights have been revised via Challenge Mode.
              </p>
              <p className="text-xs text-[#57554E] mt-0.5">
                Regenerate your Next-Year Plan so quarterly milestones reflect your updated conclusions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isRegeneratingPlan}
            onClick={onRegeneratePlan}
            className="inline-flex items-center gap-2 rounded-full bg-[#111113] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {isRegeneratingPlan ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Updating plan...
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Next-Year Plan
              </>
            )}
          </button>
        </div>
      )}

      {chains.length > 0 && (
        <section aria-label="Cross-source causal chains">
          <div className="mb-4">
            <p className="text-xs font-mono tracking-[0.14em] uppercase text-[#5B6BE1] mb-1">
              The Year Map · Causal Chains
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-[#111113]">
              How decisions rippled across sources
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {chains.map((chain) => {
              const conf = CONFIDENCE_LABELS[chain.confidence] ?? CONFIDENCE_LABELS.weak;
              return (
                <div
                  key={chain.id}
                  className="rounded-2xl border border-[#E5E3DC] bg-white p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-3 mb-2">
                    <h3 className="text-lg font-bold text-[#111113]">{chain.title}</h3>
                    <span className={`text-xs font-mono font-medium ${conf.colorClass}`}>{conf.text}</span>
                  </div>
                  <p className="text-sm text-[#57554E] leading-relaxed mb-4">
                    {chain.narrative}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {chain.links.map((link, idx) => {
                      const laneColor = LANE_META[link.lane]?.color ?? '#2F9E62';
                      return (
                        <button
                          key={`${chain.id}-${idx}`}
                          type="button"
                          onClick={() => onJumpToNode(link.nodeId)}
                          className="text-left rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-3 hover:border-[#111113] transition-colors cursor-pointer flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[10px] font-mono text-[#57554E] mb-1">
                              <span className="font-semibold" style={{ color: laneColor }}>
                                {STEP_LABELS[link.stepType] ?? link.stepType}
                              </span>
                              <span className="tabular-nums">{link.date}</span>
                            </div>
                            <p className="text-xs font-medium text-[#111113] leading-snug">{link.summary}</p>
                          </div>
                          <p className="mt-2 text-[10px] font-mono text-[#57554E] truncate">
                            {link.sourceName} · {link.lane}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section aria-label="Analytical insights">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5E3DC]">
          <div>
            <p className="text-xs font-mono tracking-[0.14em] uppercase text-[#5B6BE1] mb-1">
              Director&apos;s Commentary &amp; Findings
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-[#111113]">
              Patterns, blind spots &amp; gaps
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F3F1EB] p-1 border border-[#E5E3DC]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pattern', label: 'Patterns' },
                { id: 'turning_point', label: 'Turning Points' },
                { id: 'blind_spot', label: 'Blind Spots' },
                { id: 'public_private_gap', label: 'Public vs Private' },
              ] as { id: CategoryFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#111113] text-white'
                    : 'text-[#57554E] hover:text-[#111113]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 space-y-5">
          {filteredInsights.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E3DC] bg-white p-8 text-center text-sm text-[#57554E]">
              No insights in this category. Try selecting All or connecting additional sources.
            </div>
          ) : (
            filteredInsights.map((insight) => {
              const conf = CONFIDENCE_LABELS[insight.confidence] ?? CONFIDENCE_LABELS.weak;
              const citedNodes = (insight.evidenceNodeIds ?? [])
                .map((id) => nodeMap.get(id))
                .filter((n): n is TimelineNode => Boolean(n));
              const isChallenging = challengingId === insight.id;
              const isFocused = focusedInsightId === insight.id;

              return (
                <article
                  key={insight.id}
                  id={`insight-anchor-${insight.id}`}
                  className={`rounded-2xl border p-6 transition-colors ${
                    isFocused
                      ? 'border-[#5B6BE1] bg-[#5B6BE1]/[0.03]'
                      : 'border-[#E5E3DC] bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#E5E3DC]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#5B6BE1]">
                        {CATEGORY_LABELS[insight.category]}
                      </span>
                      <span aria-hidden="true" className="text-[#CBC7BC]">·</span>
                      <span className={`font-medium ${conf.colorClass}`}>{conf.text}</span>
                      {insight.revisionNote && (
                        <>
                          <span aria-hidden="true" className="text-[#CBC7BC]">·</span>
                          <span className="text-[#1D4ED8] font-medium">Revised after challenge</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenChallenge(insight.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] px-3 py-1.5 text-xs font-medium text-[#111113] hover:border-[#111113] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      {isChallenging ? 'Close challenge' : 'Challenge this'}
                    </button>
                  </div>

                  <h3 className="text-xl lg:text-2xl font-bold tracking-tight text-[#111113] mt-4">
                    {insight.title}
                  </h3>
                  <p className="mt-2.5 text-sm lg:text-[15px] leading-relaxed text-[#111113]">
                    {insight.claim}
                  </p>
                  <p className="mt-2 font-serif italic text-base text-[#57554E] leading-relaxed">
                    {insight.nuance}
                  </p>

                  {insight.category === 'public_private_gap' &&
                    (insight.publicClaim || insight.privateReality) && (
                      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-[#8B5CF6]/25 bg-[#8B5CF6]/5 p-4">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-[#6D28D9] mb-1.5">
                            What was claimed publicly
                          </p>
                          <p className="text-xs leading-relaxed text-[#111113]">
                            {insight.publicClaim}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/5 p-4">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-[#B45309] mb-1.5">
                            What private data shows
                          </p>
                          <p className="text-xs leading-relaxed text-[#111113]">
                            {insight.privateReality}
                          </p>
                        </div>
                      </div>
                    )}

                  {insight.evidenceGapNote && (
                    <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>Evidence limitation: {insight.evidenceGapNote}</span>
                    </div>
                  )}

                  {insight.revisionNote && (
                    <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
                      <span className="font-mono uppercase tracking-wider font-semibold mr-2">
                        Revision log:
                      </span>
                      {insight.revisionNote}
                    </div>
                  )}

                  {insight.challengeHistory && insight.challengeHistory.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-[#E5E3DC] pt-3">
                      {insight.challengeHistory.map((ex) => (
                        <div key={ex.id} className="rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] p-3 text-xs space-y-1.5">
                          <div className="flex items-center justify-between text-[#57554E]">
                            <span className="font-mono">
                              Your pushback · Stance:{' '}
                              <span className="text-[#5B6BE1] font-semibold">
                                {ex.stance.replace('_', ' ')}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums">
                              {new Date(ex.timestamp).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-[#57554E]">“{ex.userChallenge}”</p>
                          <p className="text-[#111113] leading-relaxed">{ex.analystResponse}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {isChallenging && (
                    <div className="mt-5 rounded-xl border border-[#111113]/20 bg-[#FAF9F6] p-4">
                      <label className="block text-xs font-semibold text-[#111113] mb-1.5">
                        Push back on this conclusion
                      </label>
                      <p className="text-xs text-[#57554E] mb-3">
                        Explain what the data missed or why the interpretation is wrong. The analyst will re-examine the evidence and either concede or defend with citations.
                      </p>
                      <textarea
                        rows={3}
                        value={challengeDraft}
                        onChange={(e) => setChallengeDraft(e.target.value)}
                        placeholder="e.g. October wasn't burnout — I chose that sprint intentionally and the extra spend was reimbursed by the client."
                        className="w-full rounded-xl border border-[#E5E3DC] bg-white p-3 text-xs text-[#111113] placeholder:text-[#57554E]/70 focus:border-[#111113] focus:outline-none"
                      />
                      {challengeError && (
                        <p className="mt-2 text-xs text-red-700">{challengeError}</p>
                      )}
                      <div className="mt-3 flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setChallengingId(null)}
                          className="px-3 py-1.5 text-xs text-[#57554E] hover:text-[#111113] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === insight.id || !challengeDraft.trim()}
                          onClick={() => handleSubmit(insight.id)}
                          className="inline-flex items-center gap-2 rounded-full bg-[#111113] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#27272A] disabled:opacity-40 cursor-pointer"
                        >
                          {submittingId === insight.id ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Re-examining evidence...
                            </>
                          ) : (
                            'Submit challenge'
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-5 pt-4 border-t border-[#E5E3DC]">
                    <p className="text-xs text-[#57554E] mb-2.5">
                      Evidence underneath: {insight.evidenceSummary}
                    </p>
                    {citedNodes.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {citedNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => onJumpToNode(n.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#111113] hover:border-[#111113] transition-colors cursor-pointer"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: LANE_META[n.lane]?.color ?? '#2F9E62' }}
                            />
                            <span className="font-mono tabular-nums text-[11px] text-[#57554E]">
                              {n.date}
                            </span>
                            <span>{n.title}</span>
                            <ArrowRight className="h-3 w-3 text-[#57554E]" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

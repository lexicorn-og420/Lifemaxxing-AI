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
  strong: { text: 'Strong evidence', colorClass: 'text-[#4ADE80]' },
  weak: { text: 'Weak evidence', colorClass: 'text-[#E59A46]' },
  guess: { text: 'Working hypothesis', colorClass: 'text-[#A5A29B]' },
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
      {/* Plan Sync Banner if Challenge Mode revised insights */}
      {hasRevisionsSincePlan && (
        <div className="rounded-lg border border-[#E59A46]/50 bg-[#1A1611] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-4 w-4 text-[#E59A46] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-[#F5F3EE]">
                Insights have been revised via Challenge Mode.
              </p>
              <p className="text-xs text-[#A5A29B] mt-0.5">
                Regenerate your Next-Year Plan so quarterly milestones reflect your updated conclusions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isRegeneratingPlan}
            onClick={onRegeneratePlan}
            className="inline-flex items-center gap-2 rounded-md bg-[#E59A46] px-4 py-2 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] disabled:opacity-50 cursor-pointer whitespace-nowrap"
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

      {/* Cross-Source Chains Section */}
      {chains.length > 0 && (
        <section aria-label="Cross-source causal chains">
          <div className="mb-4">
            <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-1">
              The Year Map · Causal Chains
            </p>
            <h2 className="font-serif text-2xl text-[#F5F3EE]">
              How decisions rippled across sources
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {chains.map((chain) => {
              const conf = CONFIDENCE_LABELS[chain.confidence] ?? CONFIDENCE_LABELS.weak;
              return (
                <div
                  key={chain.id}
                  className="rounded-lg border border-white/[0.1] bg-[#131317] p-5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-3 mb-2">
                    <h3 className="font-serif text-lg text-[#F5F3EE]">{chain.title}</h3>
                    <span className={`text-xs font-mono ${conf.colorClass}`}>{conf.text}</span>
                  </div>
                  <p className="text-sm text-[#B6B2A9] leading-relaxed mb-4">
                    {chain.narrative}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {chain.links.map((link, idx) => {
                      const laneColor = LANE_META[link.lane]?.color ?? '#E59A46';
                      return (
                        <button
                          key={`${chain.id}-${idx}`}
                          type="button"
                          onClick={() => onJumpToNode(link.nodeId)}
                          className="text-left rounded-md border border-white/[0.08] bg-[#0E0E11] p-3 hover:border-[#E59A46]/60 transition-colors cursor-pointer flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[10px] font-mono text-[#8E8B84] mb-1">
                              <span style={{ color: laneColor }}>
                                {STEP_LABELS[link.stepType] ?? link.stepType}
                              </span>
                              <span className="tabular-nums">{link.date}</span>
                            </div>
                            <p className="text-xs text-[#ECEAE4] leading-snug">{link.summary}</p>
                          </div>
                          <p className="mt-2 text-[10px] text-[#7E7B74] truncate">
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

      {/* Insights Filter Bar & Grid */}
      <section aria-label="Analytical insights">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-1">
              Director&apos;s Commentary &amp; Findings
            </p>
            <h2 className="font-serif text-2xl text-[#F5F3EE]">
              Patterns, blind spots &amp; gaps
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#121216] p-1 border border-white/[0.08]">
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
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#E59A46] text-[#0C0C0E]'
                    : 'text-[#A5A29B] hover:text-[#F5F3EE]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 space-y-5">
          {filteredInsights.length === 0 ? (
            <div className="rounded-lg border border-white/[0.08] bg-[#131317] p-8 text-center text-sm text-[#8E8B84]">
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
                  className={`rounded-lg border p-6 transition-colors ${
                    isFocused
                      ? 'border-[#E59A46]/70 bg-[#171614]'
                      : 'border-white/[0.1] bg-[#141418]'
                  }`}
                >
                  {/* Header line: Zero-pill unboxed metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/[0.07]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-[#E59A46]">
                        {CATEGORY_LABELS[insight.category]}
                      </span>
                      <span aria-hidden="true" className="text-[#66635E]">·</span>
                      <span className={conf.colorClass}>{conf.text}</span>
                      {insight.revisionNote && (
                        <>
                          <span aria-hidden="true" className="text-[#66635E]">·</span>
                          <span className="text-[#93C5FD]">Revised after challenge</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenChallenge(insight.id)}
                      className="inline-flex items-center gap-1.5 rounded border border-white/[0.14] px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:border-[#E59A46]/70 hover:text-[#E59A46] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      {isChallenging ? 'Close challenge' : 'Challenge this'}
                    </button>
                  </div>

                  <h3 className="font-serif text-xl lg:text-2xl text-[#F5F3EE] mt-4">
                    {insight.title}
                  </h3>
                  <p className="mt-2.5 text-sm lg:text-[15px] leading-relaxed text-[#ECEAE4]">
                    {insight.claim}
                  </p>
                  <p className="mt-2 font-serif italic text-sm text-[#A5A29B] leading-relaxed">
                    {insight.nuance}
                  </p>

                  {/* Public vs Private Side-by-Side Comparison */}
                  {insight.category === 'public_private_gap' &&
                    (insight.publicClaim || insight.privateReality) && (
                      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded border border-white/[0.08] bg-[#101013] p-4">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA] mb-1.5">
                            What was claimed publicly
                          </p>
                          <p className="text-xs leading-relaxed text-[#D8D5CD]">
                            {insight.publicClaim}
                          </p>
                        </div>
                        <div className="rounded border border-white/[0.08] bg-[#101013] p-4">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-[#FB7185] mb-1.5">
                            What private data shows
                          </p>
                          <p className="text-xs leading-relaxed text-[#D8D5CD]">
                            {insight.privateReality}
                          </p>
                        </div>
                      </div>
                    )}

                  {/* Honest Evidence Gap Note */}
                  {insight.evidenceGapNote && (
                    <div className="mt-4 flex items-start gap-2.5 rounded border border-[#E59A46]/30 bg-[#E59A46]/[0.06] px-3.5 py-2.5 text-xs text-[#E59A46]">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>Evidence limitation: {insight.evidenceGapNote}</span>
                    </div>
                  )}

                  {/* Visible Revision Note */}
                  {insight.revisionNote && (
                    <div className="mt-4 rounded border border-sky-400/30 bg-sky-950/20 px-4 py-3 text-xs text-sky-200">
                      <span className="font-mono uppercase tracking-wider text-sky-400 mr-2">
                        Revision log:
                      </span>
                      {insight.revisionNote}
                    </div>
                  )}

                  {/* Challenge History Log */}
                  {insight.challengeHistory && insight.challengeHistory.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-3">
                      {insight.challengeHistory.map((ex) => (
                        <div key={ex.id} className="rounded bg-[#0E0E11] p-3 text-xs space-y-1.5">
                          <div className="flex items-center justify-between text-[#8E8B84]">
                            <span className="font-mono">
                              Your pushback · Stance:{' '}
                              <span className="text-[#E59A46]">
                                {ex.stance.replace('_', ' ')}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums">
                              {new Date(ex.timestamp).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-[#A5A29B]">“{ex.userChallenge}”</p>
                          <p className="text-[#ECEAE4] leading-relaxed">{ex.analystResponse}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline Challenge Mode Box */}
                  {isChallenging && (
                    <div className="mt-5 rounded-md border border-[#E59A46]/50 bg-[#101013] p-4">
                      <label className="block text-xs font-medium text-[#F5F3EE] mb-1.5">
                        Push back on this conclusion
                      </label>
                      <p className="text-xs text-[#8E8B84] mb-3">
                        Explain what the data missed or why the interpretation is wrong. The analyst will re-examine the timeline evidence and either concede or defend with citations.
                      </p>
                      <textarea
                        rows={3}
                        value={challengeDraft}
                        onChange={(e) => setChallengeDraft(e.target.value)}
                        placeholder="e.g. October wasn't burnout — I chose that sprint intentionally and the extra spend was reimbursed by the client."
                        className="w-full rounded border border-white/[0.14] bg-[#0C0C0E] p-3 text-xs text-[#F5F3EE] placeholder:text-[#5E5B55] focus:border-[#E59A46] focus:outline-none"
                      />
                      {challengeError && (
                        <p className="mt-2 text-xs text-rose-400">{challengeError}</p>
                      )}
                      <div className="mt-3 flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setChallengingId(null)}
                          className="px-3 py-1.5 text-xs text-[#A5A29B] hover:text-[#F5F3EE] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === insight.id || !challengeDraft.trim()}
                          onClick={() => handleSubmit(insight.id)}
                          className="inline-flex items-center gap-2 rounded bg-[#E59A46] px-4 py-1.5 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] disabled:opacity-40 cursor-pointer"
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

                  {/* Evidence Underneath */}
                  <div className="mt-5 pt-4 border-t border-white/[0.07]">
                    <p className="text-xs text-[#8E8B84] mb-2.5">
                      Evidence underneath: {insight.evidenceSummary}
                    </p>
                    {citedNodes.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {citedNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => onJumpToNode(n.id)}
                            className="inline-flex items-center gap-1.5 rounded border border-white/[0.1] bg-[#0E0E11] px-2.5 py-1.5 text-xs text-[#D8D5CD] hover:border-[#E59A46]/60 hover:text-[#E59A46] transition-colors cursor-pointer"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: LANE_META[n.lane]?.color ?? '#E59A46' }}
                              aria-hidden="true"
                            />
                            <span className="font-mono tabular-nums text-[11px] text-[#8E8B84]">
                              {n.date}
                            </span>
                            <span>{n.title}</span>
                            <ArrowRight className="h-3 w-3 text-[#8E8B84]" />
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

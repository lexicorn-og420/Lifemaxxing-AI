import { ArrowUpRight, Loader2, RefreshCw } from 'lucide-react';
import { LANE_META } from '../data/sources';
import { NextYearPlan, ReviewInsight, ReviewMode } from '../types/review';

interface NextYearPlanViewProps {
  year: number;
  mode: ReviewMode;
  plan: NextYearPlan;
  insights: ReviewInsight[];
  hasRevisionsSincePlan: boolean;
  isRegenerating: boolean;
  onRegenerate: () => void;
  onJumpToInsight: (insightId: string) => void;
}

export default function NextYearPlanView({
  year,
  mode,
  plan,
  insights,
  hasRevisionsSincePlan,
  isRegenerating,
  onRegenerate,
  onJumpToInsight,
}: NextYearPlanViewProps) {
  const nextYear = year + 1;
  const insightMap = new Map(insights.map((i) => [i.id, i]));

  return (
    <div className="space-y-8">
      {/* Header & Thesis */}
      <div className="rounded-lg border border-white/[0.1] bg-[#141418] p-6 lg:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
          <div>
            <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-2">
              {nextYear} {mode === 'individual' ? 'Personal Operating Plan' : 'Team Operating Plan'}
            </p>
            <h2 className="font-serif text-2xl lg:text-3xl text-[#F5F3EE]">
              Realistic adjustments grounded in {year} evidence
            </h2>
          </div>

          <button
            type="button"
            disabled={isRegenerating}
            onClick={onRegenerate}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              hasRevisionsSincePlan
                ? 'bg-[#E59A46] text-[#0C0C0E] hover:bg-[#EEAC5E]'
                : 'border border-white/[0.14] text-[#ECEAE4] hover:border-[#E59A46]/60'
            }`}
          >
            {isRegenerating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Rebuilding plan...
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                {hasRevisionsSincePlan ? 'Sync plan with revisions' : 'Regenerate plan'}
              </>
            )}
          </button>
        </div>

        <p className="mt-5 font-serif italic text-lg leading-relaxed text-[#ECEAE4] max-w-3xl">
          “{plan.thesis}”
        </p>
        <p className="mt-2 text-xs text-[#8E8B84]">
          Every action item below traces directly to a verified or user-challenged insight from your {year} timeline.
        </p>
      </div>

      {/* Quarterly Milestone Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {plan.quarterlyMilestones.map((q) => (
          <section
            key={q.quarter}
            className="rounded-lg border border-white/[0.1] bg-[#131317] p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-white/[0.08]">
                <span className="font-mono text-sm font-semibold text-[#E59A46]">
                  {q.quarter} {nextYear}
                </span>
                <span className="text-xs text-[#8E8B84]">{q.theme}</span>
              </div>

              <p className="mt-3 text-sm text-[#B6B2A9] leading-relaxed">{q.focus}</p>

              <div className="mt-5 space-y-3">
                {q.milestones.map((m) => {
                  const laneColor = LANE_META[m.lane]?.color ?? '#E59A46';
                  const linked = insightMap.get(m.linkedInsightId);

                  return (
                    <div
                      key={m.id}
                      className="rounded-md border border-white/[0.08] bg-[#0E0E11] p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium" style={{ color: laneColor }}>
                          {m.lane}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#8E8B84]">
                          {m.targetMetric}
                        </span>
                      </div>

                      <p className="text-sm text-[#F5F3EE] leading-snug">{m.action}</p>

                      <button
                        type="button"
                        onClick={() => onJumpToInsight(m.linkedInsightId)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#A5A29B] hover:text-[#E59A46] transition-colors cursor-pointer"
                      >
                        <span>
                          Traces to: {linked?.title ?? m.linkedInsightTitle}
                        </span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

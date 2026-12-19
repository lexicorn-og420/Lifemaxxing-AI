import { ArrowUpRight, CalendarDays, Compass, Loader2, RefreshCw, Repeat, Target } from 'lucide-react';
import { LANE_META } from '../data/sources';
import {
  MilestoneOriginTag,
  NextYearPlan,
  ReviewInsight,
  ReviewMode,
} from '../types/review';

interface NextYearPlanViewProps {
  year: number;
  mode: ReviewMode;
  plan: NextYearPlan;
  insights: ReviewInsight[];
  hasRevisionsSincePlan: boolean;
  isRegenerating: boolean;
  onRegenerate: () => void;
  onJumpToInsight: (insightId: string) => void;
  onOpenGoals?: () => void;
}

const ORIGIN_TAG_STYLES: Record<MilestoneOriginTag, string> = {
  'From History': 'bg-[#F1F3ED] text-[#3F4A36] border-[#DCE1D3]',
  Wants: 'bg-[#0A0A0A] text-[#C8F169] border-[#0A0A0A]',
  'Uses Asset': 'bg-[#ECFCCB] text-[#365314] border-[#C8F169]',
  Acquires: 'bg-[#FEF9C3] text-[#713F12] border-[#FDE047]',
};

const DAYS_ORDER: Array<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun'> = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

function getIntensityBarClass(intensity: number): string {
  if (intensity >= 5) return 'bg-[#0A0A0A]';
  if (intensity === 4) return 'bg-[#65A30D]';
  if (intensity === 3) return 'bg-[#A8E63A]';
  if (intensity === 2) return 'bg-[#D9F99D]';
  return 'bg-[#E6E8E0]';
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
  onOpenGoals,
}: NextYearPlanViewProps) {
  const nextYear = year + 1;
  const insightMap = new Map(insights.map((i) => [i.id, i]));
  const weeklyRhythm = Array.isArray(plan.weeklyRhythm) ? plan.weeklyRhythm : [];
  const habitSystems = Array.isArray(plan.habitSystems) ? plan.habitSystems : [];

  const rhythmByDay = new Map(weeklyRhythm.map((slot) => [slot.day, slot]));

  return (
    <div className="space-y-6">
      {/* Header card */}
      <section className="rounded-[24px] border border-[#E6E8E0] bg-white p-6 lg:p-8">
        <div className="flex flex-col gap-4 border-b border-[#E6E8E0] pb-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#F1F3ED] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4A5A3A]">
              <Target className="h-3.5 w-3.5 text-[#4D7C0F]" />
              {nextYear} {mode === 'individual' ? 'Personal Operating Plan' : 'Operating Plan'}
            </div>
            <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-[#0A0A0A] lg:text-[32px]">
              Your next year, planned.
            </h2>
            <p className="mt-1.5 text-sm text-[#5A6055]">
              Built around what happened in {year}, what you want, what you already have, and what you can acquire.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onOpenGoals && (
              <button
                type="button"
                onClick={onOpenGoals}
                className="inline-flex items-center gap-2 rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] px-4 py-2.5 text-xs font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] cursor-pointer whitespace-nowrap"
              >
                <Compass className="h-3.5 w-3.5" />
                Edit goals &amp; assets
              </button>
            )}
            <button
              type="button"
              disabled={isRegenerating}
              onClick={onRegenerate}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                hasRevisionsSincePlan
                  ? 'lime-gradient text-[#0A0A0A] shadow-sm hover:brightness-95'
                  : 'bg-[#0A0A0A] text-white hover:bg-[#1F231C]'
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
        </div>

        <p className="mt-6 max-w-3xl text-lg font-medium leading-relaxed text-[#0A0A0A] lg:text-xl">
          “{plan.thesis}”
        </p>

        {/* Legend for 4-pillar origin tags */}
        <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="mr-1 font-medium text-[#6B7066]">Milestone origins:</span>
          {(Object.keys(ORIGIN_TAG_STYLES) as MilestoneOriginTag[]).map((tag) => (
            <span
              key={tag}
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${ORIGIN_TAG_STYLES[tag]}`}
            >
              {tag}
            </span>
          ))}
        </div>
      </section>

      {/* Quarterly Milestones */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {plan.quarterlyMilestones.map((q) => (
          <section
            key={q.quarter}
            className="flex flex-col rounded-[24px] border border-[#E6E8E0] bg-white p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E6E8E0] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-xl bg-[#0A0A0A] px-2.5 py-1 font-mono text-xs font-bold text-[#C8F169]">
                    {q.quarter}
                  </span>
                  <span className="font-mono text-xs font-medium text-[#6B7066]">{nextYear}</span>
                </div>
                <h3 className="mt-2.5 text-lg font-bold tracking-tight text-[#0A0A0A]">
                  {q.theme}
                </h3>
              </div>
              {q.goalLabel && (
                <span className="shrink-0 rounded-full border border-[#DCE1D3] bg-[#F7F8F4] px-3 py-1 text-[11px] font-semibold text-[#365314]">
                  {q.goalLabel}
                </span>
              )}
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#5A6055]">{q.focus}</p>

            <div className="mt-5 space-y-3">
              {q.milestones.map((m) => {
                const laneColor = LANE_META[m.lane]?.color ?? '#4D7C0F';
                const linked = insightMap.get(m.linkedInsightId);
                const originStyle =
                  m.originTag && ORIGIN_TAG_STYLES[m.originTag]
                    ? ORIGIN_TAG_STYLES[m.originTag]
                    : ORIGIN_TAG_STYLES['From History'];

                return (
                  <div
                    key={m.id}
                    className="space-y-2.5 rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 font-semibold"
                          style={{ color: laneColor }}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: laneColor }}
                          />
                          {m.lane}
                        </span>
                        {m.originTag && (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${originStyle}`}
                          >
                            {m.originTag}
                          </span>
                        )}
                      </div>
                      <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#4A5045] border border-[#E6E8E0]">
                        {m.targetMetric}
                      </span>
                    </div>

                    <p className="text-sm font-semibold leading-snug text-[#0A0A0A]">
                      {m.action}
                    </p>

                    {m.pillarNote && (
                      <p className="text-xs leading-relaxed text-[#5A6055]">{m.pillarNote}</p>
                    )}

                    {(linked?.title || m.linkedInsightTitle) && (
                      <button
                        type="button"
                        onClick={() => onJumpToInsight(m.linkedInsightId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#365314] hover:underline cursor-pointer"
                      >
                        <span>Traces to: {linked?.title ?? m.linkedInsightTitle}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Weekly Rhythm (Mon-Sun) */}
      {weeklyRhythm.length > 0 && (
        <section className="rounded-[24px] border border-[#E6E8E0] bg-white p-6 lg:p-7">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F1F3ED] text-[#0A0A0A]">
                <CalendarDays className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">Your weekly rhythm</h3>
                <p className="text-xs text-[#6B7066]">
                  Recommended Mon–Sun cadence balanced across energy and focus.
                </p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#6B7066]">
              <span>Light</span>
              {[1, 2, 3, 4, 5].map((lvl) => (
                <span key={lvl} className={`h-2.5 w-4 rounded-full ${getIntensityBarClass(lvl)}`} />
              ))}
              <span>Deep</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {DAYS_ORDER.map((day) => {
              const slot = rhythmByDay.get(day);
              const intensity = slot ? Math.max(1, Math.min(5, Number(slot.intensity) || 1)) : 1;
              return (
                <div
                  key={day}
                  className="flex flex-col justify-between rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] p-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0A0A0A]">{day}</span>
                      {slot?.lane && (
                        <span className="text-[10px] font-semibold text-[#5A6055]">{slot.lane}</span>
                      )}
                    </div>
                    <p className="mt-2.5 text-xs font-medium leading-snug text-[#0A0A0A]">
                      {slot?.block || 'Recovery & open time'}
                    </p>
                  </div>

                  <div className="mt-4 flex gap-1" aria-label={`Intensity ${intensity} out of 5`}>
                    {[1, 2, 3, 4, 5].map((step) => (
                      <span
                        key={step}
                        className={`h-1.5 flex-1 rounded-full ${
                          step <= intensity ? getIntensityBarClass(intensity) : 'bg-[#E6E8E0]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Habit Systems */}
      {habitSystems.length > 0 && (
        <section className="rounded-[24px] border border-[#E6E8E0] bg-white p-6 lg:p-7">
          <div className="mb-5 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFCCB] text-[#365314]">
              <Repeat className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">Habit systems that hold the plan</h3>
              <p className="text-xs text-[#6B7066]">
                Low-friction routines derived from what actually worked for you.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {habitSystems.map((habit) => {
              const laneColor = LANE_META[habit.lane]?.color ?? '#4D7C0F';
              return (
                <article
                  key={habit.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
                        style={{ color: laneColor }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: laneColor }}
                        />
                        {habit.lane}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#4A5045] border border-[#E6E8E0]">
                        {habit.cadence}
                      </span>
                    </div>
                    <h4 className="mt-3 text-sm font-bold text-[#0A0A0A]">{habit.title}</h4>
                    <p className="mt-2 text-xs text-[#5A6055]">
                      <span className="font-semibold text-[#0A0A0A]">Trigger:</span> {habit.trigger}
                    </p>
                  </div>
                  <p className="mt-3 border-t border-[#E6E8E0] pt-3 text-xs leading-relaxed text-[#4A5045]">
                    {habit.why}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

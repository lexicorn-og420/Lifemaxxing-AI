import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Briefcase,
  Heart,
  Leaf,
  Plus,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import type { YearReviewAnalysis } from '../types/review';

export interface DashboardSummary {
  year: number;
  overallScore: number;
  rings: Array<{
    lane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
    score: number;
    count: number;
    status: string;
  }>;
  coveragePercent: number;
  coverageLabel: string;
  totalYearEvents: number;
  ragTotalChunks: number;
  streakWeeks: number;
  currentWeek: number;
  latestCheckin: {
    weekNumber: number;
    energyScore: number;
    checkinDate: string;
    winsNote: string | null;
    focusNote: string | null;
  } | null;
  hasGoals: boolean;
  recentEvents: Array<{
    id: number;
    title: string;
    lane: string;
    eventDate: string;
    sourcePlatform: string;
    privacyClassification: string;
  }>;
}

interface WhiteDiaryHomeProps {
  year: number;
  summary: DashboardSummary | null;
  analysis: YearReviewAnalysis | null;
  loading: boolean;
  analyzing: boolean;
  onGenerateReview: () => void;
  onOpenTimeline: () => void;
  onOpenInsights: () => void;
  onOpenGoals: () => void;
  onOpenConnectors: () => void;
  onOpenAddEntry: () => void;
  onOpenCheckin: () => void;
  onQuickAsk: (question: string) => void;
}

const LANE_META: Record<
  string,
  {
    icon: React.ComponentType<{ className?: string }>;
    subLabel: (score: number, count: number) => string;
  }
> = {
  Money: {
    icon: Wallet,
    subLabel: (s, c) => (c === 0 ? 'Add statement' : s >= 70 ? 'On track' : 'Building'),
  },
  Work: {
    icon: Briefcase,
    subLabel: (s, c) => (c === 0 ? 'Connect Drive' : s >= 70 ? 'Momentum' : 'Warming up'),
  },
  Public: {
    icon: Users,
    subLabel: (s, c) => (c === 0 ? 'Add LinkedIn/IG' : s >= 70 ? 'Consistent' : 'Warming up'),
  },
  Life: {
    icon: Heart,
    subLabel: (s, c) => (c === 0 ? 'Connect Calendar' : s >= 70 ? 'Balanced' : 'Sparse'),
  },
  Self: {
    icon: Leaf,
    subLabel: (s, c) => (c === 0 ? 'Log note/voice' : s >= 70 ? 'Consistent' : 'Building'),
  },
};

const ProgressRing: React.FC<{ value: number; size?: number; stroke?: number }> = ({
  value,
  size = 92,
  stroke = 9,
}) => {
  const clamped = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (clamped / 100) * circ;
  const gradId = React.useId();

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#9FE22E" />
          <stop offset="100%" stopColor="#D9F99D" />
        </linearGradient>
      </defs>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="#ECEEE8"
        strokeWidth={stroke}
      />
      {clamped > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className="fill-[#0A0A0A] font-bold tabular-nums"
        fontSize={size >= 90 ? 19 : 16}
      >
        {clamped}%
      </text>
    </svg>
  );
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const WhiteDiaryHome: React.FC<WhiteDiaryHomeProps> = ({
  year,
  summary,
  analysis,
  loading,
  analyzing,
  onGenerateReview,
  onOpenTimeline,
  onOpenInsights,
  onOpenGoals,
  onOpenConnectors,
  onOpenAddEntry,
  onOpenCheckin,
  onQuickAsk,
}) => {
  const [askInput, setAskInput] = useState('');
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const rings =
    summary?.rings ||
    (['Money', 'Work', 'Public', 'Life', 'Self'] as const).map((lane) => ({
      lane,
      score: 0,
      count: 0,
      status: 'MISSING',
    }));
  const overall = summary?.overallScore ?? 0;
  const coveragePct = summary?.coveragePercent ?? 0;
  const totalEvents = summary?.totalYearEvents ?? 0;
  const hasAnyData = totalEvents > 0 || Boolean(analysis);

  const turningPoints = (analysis?.nodes || [])
    .filter((n) => n.isTurningPoint)
    .slice(0, 6);
  const topInsights = (analysis?.insights || []).slice(0, 3);

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = askInput.trim();
    if (!trimmed) return;
    setAskInput('');
    onQuickAsk(trimmed);
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] text-[#5C6056]">{todayLabel}</p>
          <h1 className="text-[30px] sm:text-[34px] font-bold tracking-tight text-[#0A0A0A] leading-tight">
            Your year so far
          </h1>
          <p className="text-[14px] text-[#5C6056] mt-0.5">
            A clear view of how your {year} is moving — across money, work, and the person you&apos;re becoming.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!summary?.hasGoals && (
            <button
              type="button"
              onClick={onOpenGoals}
              className="px-4 py-2 rounded-full border border-[#E6E8E0] bg-white text-[12.5px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
            >
              Set Goals &amp; Assets
            </button>
          )}
          <button
            type="button"
            onClick={hasAnyData ? onGenerateReview : onOpenAddEntry}
            disabled={analyzing}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold hover:brightness-95 disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {analyzing
              ? 'Building year...'
              : hasAnyData
              ? analysis
                ? 'Refresh Review'
                : 'Build My Year'
              : 'Add First Memory'}
          </button>
        </div>
      </div>

      {/* 5 Life-Area Rings + Overall Progress */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {rings.map((ring) => {
          const meta = LANE_META[ring.lane];
          return (
            <button
              key={ring.lane}
              type="button"
              onClick={ring.count > 0 ? onOpenTimeline : onOpenConnectors}
              className="bg-white border border-[#E6E8E0] hover:border-[#0A0A0A]/30 rounded-2xl p-4 flex flex-col items-center text-center gap-2.5 transition-colors cursor-pointer"
            >
              <ProgressRing value={loading ? 0 : ring.score} />
              <div>
                <p className="text-[14px] font-bold text-[#0A0A0A]">{ring.lane}</p>
                <p className="text-[11.5px] text-[#5C6056]">
                  {meta.subLabel(ring.score, ring.count)}
                  {ring.count > 0 ? ` · ${ring.count}` : ''}
                </p>
              </div>
            </button>
          );
        })}

        <div className="bg-white border border-[#E6E8E0] rounded-2xl p-4 flex flex-col justify-between">
          <div>
            <p className="text-[12px] font-semibold text-[#5C6056]">Overall progress</p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-[32px] font-bold text-[#0A0A0A] tabular-nums leading-none">
                {loading ? '—' : `${overall}%`}
              </span>
              {summary?.streakWeeks ? (
                <span className="text-[11px] font-semibold text-[#55820D]">
                  ▲ {summary.streakWeeks}w streak
                </span>
              ) : null}
            </div>
            <p className="text-[12px] text-[#5C6056] mt-2 leading-snug">
              {hasAnyData
                ? `${totalEvents} events · ${summary?.ragTotalChunks ?? 0} vector chunks indexed.`
                : 'Connect a Google card or upload a note, scribble, or voice memo to start.'}
            </p>
          </div>
          <div className="flex justify-end mt-2">
            <button
              type="button"
              onClick={onOpenTimeline}
              aria-label="Open timeline"
              className="w-7 h-7 rounded-full border border-[#E6E8E0] flex items-center justify-center hover:bg-[#F1F3ED] cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5 text-[#0A0A0A]" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State Banner when no records exist yet */}
      {!loading && !hasAnyData && (
        <div className="bg-white border border-[#E6E8E0] rounded-3xl p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-[600px]">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
              Getting Started · 0 Sources Added
            </p>
            <h2 className="text-[22px] font-bold text-[#0A0A0A]">
              Give Lifemaxxing AI one real clue about your {year}.
            </h2>
            <p className="text-[13.5px] text-[#5C6056] leading-relaxed">
              Connect Drive, Tasks, Calendar, Photos, or Gmail — or drop a scribble, voice note, call recording, receipt, screenshot, or bank CSV. Everything merges into your private RAG memory.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenConnectors}
              className="px-4 py-2.5 rounded-full bg-[#0A0A0A] text-white text-[13px] font-semibold hover:bg-[#232521] cursor-pointer"
            >
              Connect Google &amp; Exports
            </button>
            <button
              type="button"
              onClick={onOpenAddEntry}
              className="px-4 py-2.5 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold hover:brightness-95 cursor-pointer"
            >
              + Upload Note / Voice / Receipt
            </button>
          </div>
        </div>
      )}

      {/* Compact Timeline Turning Points Strip */}
      <div className="bg-white border border-[#E6E8E0] rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[18px] font-bold text-[#0A0A0A]">Timeline</h2>
            <span className="text-[11.5px] font-semibold text-[#5C6056] bg-[#F1F3ED] px-2.5 py-0.5 rounded-full">
              Turning points
            </span>
          </div>
          <div className="flex items-center gap-4 text-[11.5px] text-[#5C6056]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#A8E63A]" /> Positive shift
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0A0A0A]" /> Turning point
            </span>
            <button
              type="button"
              onClick={onOpenTimeline}
              className="inline-flex items-center gap-1 font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
            >
              View full timeline <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto timeline-scroll">
          <div className="min-w-[680px] space-y-3">
            <div className="grid grid-cols-12 pl-20 text-[11px] font-mono text-[#5C6056]">
              {MONTHS.map((m) => (
                <div key={m} className="text-center">{m}</div>
              ))}
            </div>

            {(['Money', 'Work', 'Public', 'Life', 'Self'] as const).map((laneName) => {
              const Icon = LANE_META[laneName].icon;
              const lanePoints = turningPoints.filter((n) => n.lane === laneName);
              const fallbackEvents = (summary?.recentEvents || []).filter((e) => e.lane === laneName);
              return (
                <div key={laneName} className="flex items-center gap-3">
                  <span className="w-[68px] shrink-0 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0A0A0A]">
                    <Icon className="w-3.5 h-3.5 text-[#5C6056]" /> {laneName}
                  </span>
                  <div className="relative flex-1 h-7 flex items-center">
                    <div className="w-full h-[2px] bg-[#E6E8E0]" />
                    {lanePoints.map((pt) => {
                      const pct = Math.min(96, Math.max(4, ((pt.month - 0.5) / 12) * 100));
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={onOpenTimeline}
                          title={`${pt.date}: ${pt.title}`}
                          style={{ left: `${pct}%` }}
                          className="absolute -translate-x-1/2 -top-0.5 flex flex-col items-center group cursor-pointer"
                        >
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#E6E8E0] text-[10px] font-semibold text-[#0A0A0A] whitespace-nowrap shadow-xs mb-1 max-w-[130px] truncate hidden sm:block">
                            {pt.title}
                          </span>
                          <span className="w-2.5 h-2.5 rounded-full bg-[#0A0A0A] ring-2 ring-white" />
                        </button>
                      );
                    })}
                    {lanePoints.length === 0 &&
                      fallbackEvents.slice(0, 3).map((ev) => {
                        const monthNum = Math.max(1, Math.min(12, Number(ev.eventDate.slice(5, 7)) || 6));
                        const pct = ((monthNum - 0.5) / 12) * 100;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={onOpenTimeline}
                            title={`${ev.eventDate}: ${ev.title}`}
                            style={{ left: `${pct}%` }}
                            className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#A8E63A] border border-[#6E9C18] cursor-pointer"
                          />
                        );
                      })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Top 3 Insights + Coverage Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-9 bg-white border border-[#E6E8E0] rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[18px] font-bold text-[#0A0A0A]">Insights</h2>
              <span className="text-[11px] font-semibold text-[#5C6056] bg-[#F1F3ED] px-2.5 py-0.5 rounded-full">
                {topInsights.length > 0 ? `${analysis?.insights.length} detected` : 'Awaiting synthesis'}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenInsights}
              className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
            >
              See all insights <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topInsights.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {topInsights.map((ins) => (
                <div
                  key={ins.id}
                  className="rounded-2xl border border-[#E6E8E0] bg-[#FAFBF8] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-[#3F6212] bg-[#ECFCCB] px-2 py-0.5 rounded-full">
                        {ins.category.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10.5px] font-mono text-[#5C6056]">
                        {ins.confidence}
                      </span>
                    </div>
                    <p className="text-[14px] font-bold text-[#0A0A0A] leading-snug">
                      {ins.title}
                    </p>
                    <p className="text-[12px] text-[#5C6056] leading-relaxed line-clamp-3">
                      {ins.claim}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#E6E8E0] flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-mono text-[#5C6056] truncate">
                      {ins.evidenceSummary}
                    </span>
                    <button
                      type="button"
                      onClick={onOpenInsights}
                      className="text-[11px] font-semibold text-[#0A0A0A] hover:underline shrink-0 cursor-pointer"
                    >
                      Evidence →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F7F8F4] border border-dashed border-[#D3D8C8] p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[14px] font-bold text-[#0A0A0A]">
                  No synthesized insights yet
                </p>
                <p className="text-[12.5px] text-[#5C6056]">
                  Once you have events or multimodal notes in your year, click Build My Year to surface patterns, blind spots, and public-vs-private gaps.
                </p>
              </div>
              <button
                type="button"
                onClick={hasAnyData ? onGenerateReview : onOpenAddEntry}
                disabled={analyzing}
                className="px-4 py-2 rounded-full bg-[#0A0A0A] text-white text-[12px] font-semibold cursor-pointer"
              >
                {hasAnyData ? 'Build My Year' : 'Add Entry'}
              </button>
            </div>
          )}
        </div>

        {/* Coverage Ring Card */}
        <div className="lg:col-span-3 bg-white border border-[#E6E8E0] rounded-3xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-[#0A0A0A]">Coverage</h2>
              <span className="text-[11px] font-mono text-[#5C6056]">{summary?.coverageLabel || 'Thin'}</span>
            </div>
            <div className="flex items-center justify-center">
              <ProgressRing value={loading ? 0 : coveragePct} size={112} stroke={11} />
            </div>
            <div className="space-y-2">
              {rings.map((r) => (
                <div key={r.lane} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#5C6056]">
                    <span>{r.lane}</span>
                    <span className="font-mono tabular-nums text-[#0A0A0A]">{r.score}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#ECEEE8] overflow-hidden">
                    <div
                      className="h-full rounded-full lime-gradient"
                      style={{ width: `${Math.max(r.score > 0 ? 6 : 0, r.score)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6E8E0] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenCheckin}
              className="text-[11.5px] font-semibold text-[#5C6056] hover:text-[#0A0A0A] cursor-pointer"
            >
              Weekly check-in
            </button>
            <button
              type="button"
              onClick={onOpenConnectors}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
            >
              <Plus className="w-3 h-3" /> All connectors
            </button>
          </div>
        </div>
      </div>

      {/* Pinned Ask Anything Quick Bar */}
      <form
        onSubmit={handleAskSubmit}
        className="bg-white border border-[#E6E8E0] rounded-full px-4 py-2.5 flex items-center gap-3 shadow-xs"
      >
        <span className="w-7 h-7 rounded-full lime-gradient flex items-center justify-center shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-[#0A0A0A]" />
        </span>
        <input
          type="text"
          value={askInput}
          onChange={(e) => setAskInput(e.target.value)}
          placeholder='Ask anything about your life... Try "What drained my energy in Q3?"'
          className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[#0A0A0A] placeholder:text-[#7E8377] focus:outline-none"
        />
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          {['Summarize my year', 'Biggest turning point'].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onQuickAsk(chip)}
              className="px-3 py-1 rounded-full bg-[#F1F3ED] hover:bg-[#E5F4BF] text-[11.5px] font-semibold text-[#0A0A0A] cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
        <button
          type="submit"
          aria-label="Ask"
          className="w-8 h-8 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center hover:bg-[#232521] shrink-0 cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};

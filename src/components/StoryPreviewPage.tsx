import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Check,
  Copy,
  Download,
  Heart,
  Leaf,
  Lock,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { LANE_META } from '../data/sources';
import { LaneName } from '../types/review';
import { encodeShareUrl, RedactedShareSnapshot } from '../utils/storage';
import { BrandMark } from './BrandMark';

interface StoryPreviewPageProps {
  snapshot: RedactedShareSnapshot;
  onExitPreview: () => void;
  isStandaloneLink: boolean;
}

const SUMMARY_LANES = [
  { key: 'Money', label: 'Money', Icon: Wallet },
  { key: 'Work', label: 'Work', Icon: Briefcase },
  { key: 'Public', label: 'Public', Icon: Users },
  { key: 'Life', label: 'Life', Icon: Heart },
  { key: 'Self', label: 'Self', Icon: Leaf },
] as const;

export default function StoryPreviewPage({
  snapshot,
  onExitPreview,
  isStandaloneLink,
}: StoryPreviewPageProps) {
  const [copied, setCopied] = useState(false);

  const laneStats = useMemo(() => {
    const counts = new Map<string, number>();
    let turningPoints = 0;
    for (const node of snapshot.publicNodes) {
      counts.set(node.lane, (counts.get(node.lane) || 0) + 1);
      if (node.isTurningPoint) turningPoints += 1;
    }
    const maxCount = Math.max(1, ...Array.from(counts.values()));
    return {
      turningPoints,
      totalPublic: snapshot.publicNodes.length,
      lanes: SUMMARY_LANES.map((item) => {
        const count = counts.get(item.key) || 0;
        const pct = count === 0 ? 0 : Math.min(100, Math.round((count / maxCount) * 85 + 15));
        return { ...item, count, pct };
      }),
    };
  }, [snapshot.publicNodes]);

  const handleCopyLink = async () => {
    try {
      const shareUrl = encodeShareUrl(snapshot);
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard may be unavailable inside restricted contexts
      setCopied(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-[#F7F8F4] text-[#0A0A0A]">
      <header className="sticky top-0 z-30 border-b border-[#E6E8E0] bg-white/92 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3 px-6 py-4">
          <button
            type="button"
            onClick={onExitPreview}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#4A5045] hover:text-[#0A0A0A] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            {isStandaloneLink ? 'Build your own review' : 'Back to workspace'}
          </button>

          <BrandMark size="sm" />

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE1D3] bg-[#F1F3ED] px-3 py-1 text-[11px] font-semibold text-[#365314]">
            <Lock className="h-3 w-3 text-[#4D7C0F]" />
            {snapshot.redactedCount} private redacted
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-[820px] space-y-8 px-6 py-10 lg:py-12">
        {/* Obsidian Wrapped Share Card */}
        <section className="wrapped-card relative overflow-hidden rounded-[28px] border border-white/10 p-7 text-white shadow-[0_28px_70px_-28px_rgba(10,10,10,0.65)] lg:p-10">
          <div className="relative z-10 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C8F169]/35 bg-[#C8F169]/12 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#D9F99D]">
                <Sparkles className="h-3.5 w-3.5 text-[#C8F169]" />
                {snapshot.year} Wrapped · {snapshot.ownerLabel}
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-medium text-white/80">
                <Lock className="h-3 w-3 text-[#C8F169]" />
                Private excluded
              </span>
            </div>

            <div>
              <h1 className="text-3xl font-extrabold leading-[1.06] tracking-[-0.03em] text-white sm:text-5xl">
                My {snapshot.year}
                <span className="block text-[#C8F169]">in five areas.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-lg font-medium leading-snug text-white/95 sm:text-xl">
                {snapshot.headline}
              </p>
              <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-white/70">
                {snapshot.narrative}
              </p>
            </div>

            {/* 5-area ring summary */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {laneStats.lanes.map(({ key, label, Icon, count, pct }) => {
                const r = 24;
                const c = 2 * Math.PI * r;
                const dashOffset = c - (pct / 100) * c;
                return (
                  <div
                    key={key}
                    className="flex flex-col items-center rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-4 text-center"
                  >
                    <div className="relative flex h-14 w-14 items-center justify-center">
                      <svg className="h-14 w-14 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
                        <circle
                          cx="30"
                          cy="30"
                          r={r}
                          fill="none"
                          stroke="rgba(255,255,255,0.12)"
                          strokeWidth="5"
                        />
                        <circle
                          cx="30"
                          cy="30"
                          r={r}
                          fill="none"
                          stroke="#C8F169"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={c}
                          strokeDashoffset={dashOffset}
                        />
                      </svg>
                      <Icon className="absolute h-4 w-4 text-[#D9F99D]" />
                    </div>
                    <span className="mt-2.5 text-xs font-bold text-white">{label}</span>
                    <span className="mt-0.5 font-mono text-[11px] text-white/60">
                      {count} {count === 1 ? 'frame' : 'frames'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Highlight stats */}
            <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-6 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/55">
                  Public frames
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                  {laneStats.totalPublic}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/55">
                  Turning points
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[#C8F169]">
                  {laneStats.turningPoints}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/55">
                  Redacted private
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                  {snapshot.redactedCount}
                </p>
              </div>
            </div>

            {snapshot.directorNote && (
              <p className="border-t border-white/10 pt-5 text-base italic text-[#D9F99D]">
                “{snapshot.directorNote}”
              </p>
            )}

            {/* Share Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 print:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="lime-gradient inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold text-[#0A0A0A] shadow-sm hover:brightness-95 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Share link copied' : 'Copy share link'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
              </div>
              <p className="text-[11px] text-white/55">
                Private by default · You choose what to share
              </p>
            </div>
          </div>
        </section>

        {/* Pattern Bands */}
        {snapshot.patternBands.length > 0 && (
          <section className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5A6055]">
              Chapters &amp; Pattern Zones
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {snapshot.patternBands.map((band, idx) => (
                <div
                  key={idx}
                  className="rounded-[20px] border border-[#E6E8E0] bg-white p-5"
                >
                  <p className="text-xs font-bold text-[#365314]">{band.label}</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#5A6055]">
                    {band.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Vertical Public Sequence */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5A6055]">
              Public Timeline Sequence ({snapshot.publicNodes.length} frames)
            </p>
          </div>

          {snapshot.publicNodes.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-[#CFD5C5] bg-white p-8 text-center">
              <Lock className="mx-auto h-6 w-6 text-[#6B7066]" />
              <p className="mt-3 text-sm font-semibold text-[#0A0A0A]">
                All timeline entries are currently marked private.
              </p>
              <p className="mt-1 text-xs text-[#6B7066]">
                Toggle visibility on individual events inside Timeline to include them in this shareable story.
              </p>
            </div>
          ) : (
            snapshot.publicNodes.map((node, idx) => {
              const laneColor = LANE_META[node.lane as LaneName]?.color ?? '#4D7C0F';
              return (
                <article
                  key={node.id}
                  className="rounded-[22px] border border-[#E6E8E0] bg-white p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E8E0] pb-3 text-xs text-[#5A6055]">
                    <span className="inline-flex items-center gap-2 font-mono tabular-nums">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: laneColor }}
                      />
                      {String(idx + 1).padStart(2, '0')} · {node.date} · {node.lane}
                    </span>
                    {node.isTurningPoint && (
                      <span className="rounded-full bg-[#ECFCCB] border border-[#C8F169] px-2.5 py-0.5 text-[11px] font-semibold text-[#365314]">
                        Turning Point
                      </span>
                    )}
                  </div>

                  <h2 className="mt-4 text-lg font-bold text-[#0A0A0A]">{node.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#5A6055]">
                    {node.whatHappened}
                  </p>
                  <p className="mt-4 font-mono text-[11px] text-[#6B7066]">
                    Source: {node.sourceName}
                  </p>
                </article>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}

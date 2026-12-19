import { ArrowLeft, Lock } from 'lucide-react';
import { LANE_META } from '../data/sources';
import { LaneName } from '../types/review';
import { RedactedShareSnapshot } from '../utils/storage';

interface StoryPreviewPageProps {
  snapshot: RedactedShareSnapshot;
  onExitPreview: () => void;
  isStandaloneLink: boolean;
}

export default function StoryPreviewPage({
  snapshot,
  onExitPreview,
  isStandaloneLink,
}: StoryPreviewPageProps) {
  return (
    <div className="min-h-screen bg-[#0C0C0E] text-[#ECEAE4]">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0C0C0E]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[900px] items-center justify-between px-6 py-4">
          <button
            type="button"
            onClick={onExitPreview}
            className="inline-flex items-center gap-2 text-xs text-[#A5A29B] hover:text-[#F5F3EE] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isStandaloneLink ? 'Build your own review' : 'Back to workspace'}
          </button>

          <span className="font-serif text-lg text-[#F5F3EE]">Annals</span>

          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#8E8B84]">
            <Lock className="h-3 w-3 text-[#4ADE80]" />
            {snapshot.redactedCount} private redacted
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-[760px] px-6 py-12 space-y-10">
        {/* Title Frame */}
        <section className="rounded-lg border border-white/[0.1] bg-[#131317] overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-2 border-b border-white/[0.08] bg-[#0B0B0D] overflow-hidden">
            {Array.from({ length: 20 }).map((_, idx) => (
              <span key={idx} className="h-2 w-3.5 rounded-[2px] bg-white/[0.08] shrink-0" aria-hidden="true" />
            ))}
          </div>

          <div className="p-8 lg:p-10">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#E59A46] mb-3">
              {snapshot.ownerLabel} · {snapshot.year} Shared Story
            </p>
            <h1 className="font-serif text-3xl lg:text-5xl font-medium text-[#F5F3EE] leading-tight">
              {snapshot.headline}
            </h1>
            <p className="mt-6 text-base leading-relaxed text-[#C7C3BA] whitespace-pre-line">
              {snapshot.narrative}
            </p>
            {snapshot.directorNote && (
              <p className="mt-6 pt-5 border-t border-white/[0.08] font-serif italic text-base text-[#E59A46]">
                “{snapshot.directorNote}”
              </p>
            )}
          </div>
        </section>

        {/* Pattern Bands */}
        {snapshot.patternBands.length > 0 && (
          <section className="space-y-3">
            <p className="font-mono text-xs uppercase tracking-wider text-[#8E8B84]">
              Chapters &amp; Pattern Zones
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {snapshot.patternBands.map((band, idx) => (
                <div key={idx} className="rounded-md border border-white/[0.09] bg-[#141418] p-5">
                  <p className="font-mono text-xs text-[#E59A46]">{band.label}</p>
                  <p className="mt-1.5 text-sm text-[#C7C3BA] leading-relaxed">
                    {band.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Vertical Scroll-Snap Film Sequence */}
        <section className="space-y-5 snap-y snap-proximity">
          <p className="font-mono text-xs uppercase tracking-wider text-[#8E8B84]">
            Timeline Sequence ({snapshot.publicNodes.length} public frames)
          </p>

          {snapshot.publicNodes.map((node, idx) => {
            const laneColor = LANE_META[node.lane as LaneName]?.color ?? '#E59A46';
            return (
              <article
                key={node.id}
                className="snap-start rounded-lg border border-white/[0.1] bg-[#141418] p-6 lg:p-7"
              >
                <div className="flex items-center justify-between gap-4 text-xs text-[#8E8B84] pb-3 border-b border-white/[0.07]">
                  <span className="font-mono tabular-nums">
                    {String(idx + 1).padStart(2, '0')} · {node.date} ·{' '}
                    <span style={{ color: laneColor }}>{node.lane}</span>
                  </span>
                  {node.isTurningPoint && (
                    <span className="font-mono text-[#E59A46]">Turning Point</span>
                  )}
                </div>

                <h2 className="font-serif text-2xl text-[#F5F3EE] mt-4">{node.title}</h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#C7C3BA]">
                  {node.whatHappened}
                </p>
                <p className="mt-4 font-mono text-[11px] text-[#7E7B74]">
                  Source: {node.sourceName}
                </p>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}

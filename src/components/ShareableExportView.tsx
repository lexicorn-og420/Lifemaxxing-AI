import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Lock,
  Printer,
  Share2,
} from 'lucide-react';
import { LANE_META } from '../data/sources';
import { LaneName, YearReviewAnalysis } from '../types/review';
import { buildRedactedShareSnapshot, encodeShareUrl } from '../utils/storage';

interface ShareableExportViewProps {
  analysis: YearReviewAnalysis;
  onOpenStoryPreview: () => void;
  onJumpToNode: (nodeId: string) => void;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function ShareableExportView({
  analysis,
  onOpenStoryPreview,
  onJumpToNode,
}: ShareableExportViewProps) {
  const [copiedType, setCopiedType] = useState<'link' | 'markdown' | null>(null);

  const publicNodes = useMemo(
    () =>
      [...analysis.nodes]
        .filter((n) => !n.private)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [analysis.nodes]
  );

  const privateCount = analysis.nodes.length - publicNodes.length;

  const shareUrl = useMemo(() => {
    const snapshot = buildRedactedShareSnapshot(analysis);
    return encodeShareUrl(snapshot);
  }, [analysis]);

  const buildMarkdownExport = () => {
    if (analysis.mode === 'team' && analysis.boardReport) {
      const br = analysis.boardReport;
      return [
        `# ${analysis.ownerLabel} — ${analysis.year} Board-Ready Annual Review`,
        ``,
        `## Executive Summary`,
        br.executiveSummary,
        ``,
        `## Key Wins`,
        ...br.wins.map((w) => `- **${w.title}** (${w.metric}): ${w.detail}`),
        ``,
        `## Misses & Root Causes`,
        ...br.misses.map((m) => `- **${m.title}**: ${m.rootCause}`),
        ``,
        `## Structural Risks`,
        ...br.structuralRisks.map((r) => `- [${r.severity.toUpperCase()}] **${r.risk}** — Mitigation: ${r.mitigation}`),
        ``,
        `## Capital & Time Allocation`,
        br.capitalAndTimeAllocation,
        ``,
        `## Board Recommendations`,
        ...br.boardRecommendations.map((rec) => `- **${rec.action}** (Owner: ${rec.owner} · Horizon: ${rec.horizon})`),
        ``,
        `---`,
        `*Redacted export: ${privateCount} private node(s) excluded.*`,
      ].join('\n');
    }

    return [
      `# ${analysis.year}: ${analysis.summary.headline}`,
      ``,
      analysis.summary.narrative,
      ``,
      `> ${analysis.summary.directorNote}`,
      ``,
      `## Pattern Arcs`,
      ...analysis.patternBands.map((b) => `- **${b.label}**: ${b.description}`),
      ``,
      `## Shared Timeline (${publicNodes.length} milestones; ${privateCount} private items excluded)`,
      ...publicNodes.map(
        (n) => `- **${n.date} [${n.lane}] ${n.title}**${n.isTurningPoint ? ' (Turning Point)' : ''}: ${n.whatHappened}`
      ),
    ].join('\n');
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedType('link');
      setTimeout(() => setCopiedType(null), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownExport());
      setCopiedType('markdown');
      setTimeout(() => setCopiedType(null), 2200);
    } catch {
      // Fallback ignored
    }
  };

  // TEAM MODE: BOARD-READY REPORT
  if (analysis.mode === 'team' && analysis.boardReport) {
    const br = analysis.boardReport;
    return (
      <div className="space-y-8">
        {/* Action Bar */}
        <div className="no-print rounded-lg border border-white/[0.1] bg-[#141418] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-[#A5A29B]">
            <Lock className="h-4 w-4 text-[#4ADE80] shrink-0" />
            <span>
              Privacy verified: <strong className="text-[#F5F3EE]">{publicNodes.length}</strong> milestones included ·{' '}
              <strong className="text-[#E59A46]">{privateCount}</strong> private items stripped from report.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#ECEAE4] hover:border-[#E59A46]/60 cursor-pointer"
            >
              {copiedType === 'markdown' ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedType === 'markdown' ? 'Copied memo' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#ECEAE4] hover:border-[#E59A46]/60 cursor-pointer"
            >
              {copiedType === 'link' ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Share2 className="h-3.5 w-3.5" />}
              {copiedType === 'link' ? 'Link copied' : 'Copy share link'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#E59A46] px-4 py-2 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        {/* Board Report Document */}
        <article className="print-surface rounded-lg border border-white/[0.12] bg-[#131317] p-8 lg:p-10 space-y-8">
          <header className="pb-6 border-b border-white/[0.1]">
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#E59A46] mb-2">
              Board-Ready Season Review · {analysis.year}
            </p>
            <h2 className="font-serif text-3xl lg:text-4xl text-[#F5F3EE]">
              {analysis.ownerLabel}: {analysis.summary.headline}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#C7C3BA] max-w-3xl">
              {br.executiveSummary}
            </p>
          </header>

          {/* Wins & Misses */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <section>
              <h3 className="font-serif text-xl text-[#F5F3EE] mb-4">Verified Wins</h3>
              <div className="space-y-3">
                {br.wins.map((w, i) => (
                  <div key={i} className="rounded-md border border-white/[0.08] bg-[#0E0E11] p-4">
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <p className="font-medium text-sm text-[#F5F3EE]">{w.title}</p>
                      <span className="font-mono text-xs tabular-nums text-[#4ADE80] shrink-0">
                        {w.metric}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#A5A29B]">{w.detail}</p>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3 className="font-serif text-xl text-[#F5F3EE] mb-4">Misses &amp; Root Causes</h3>
              <div className="space-y-3">
                {br.misses.map((m, i) => (
                  <div key={i} className="rounded-md border border-white/[0.08] bg-[#0E0E11] p-4">
                    <p className="font-medium text-sm text-[#F5F3EE] mb-1">{m.title}</p>
                    <p className="text-xs leading-relaxed text-[#A5A29B]">{m.rootCause}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Structural Risks */}
          <section className="pt-6 border-t border-white/[0.08]">
            <h3 className="font-serif text-xl text-[#F5F3EE] mb-4">Structural Risks</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {br.structuralRisks.map((r, i) => (
                <div key={i} className="rounded-md border border-white/[0.08] bg-[#0E0E11] p-4">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#F5F3EE]">{r.risk}</span>
                    <span
                      className={`font-mono uppercase text-[11px] ${
                        r.severity === 'high'
                          ? 'text-rose-400'
                          : r.severity === 'medium'
                          ? 'text-[#E59A46]'
                          : 'text-[#A5A29B]'
                      }`}
                    >
                      {r.severity}
                    </span>
                  </div>
                  <p className="text-xs text-[#A5A29B] leading-relaxed">
                    Mitigation: {r.mitigation}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Capital & Time Allocation */}
          <section className="pt-6 border-t border-white/[0.08]">
            <h3 className="font-serif text-xl text-[#F5F3EE] mb-2">
              Capital &amp; Time Allocation Assessment
            </h3>
            <p className="text-sm leading-relaxed text-[#C7C3BA] max-w-3xl">
              {br.capitalAndTimeAllocation}
            </p>
          </section>

          {/* Board Recommendations */}
          <section className="pt-6 border-t border-white/[0.08]">
            <h3 className="font-serif text-xl text-[#F5F3EE] mb-4">
              Board Recommendations
            </h3>
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {br.boardRecommendations.map((rec, i) => (
                <div key={i} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <span className="text-[#F5F3EE]">{rec.action}</span>
                  <span className="font-mono text-xs text-[#8E8B84] shrink-0">
                    {rec.owner} · {rec.horizon}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Sanitized Milestone Appendix */}
          <section className="pt-6 border-t border-white/[0.08]">
            <h3 className="font-serif text-xl text-[#F5F3EE] mb-3">
              Public Milestone Ledger ({publicNodes.length} items)
            </h3>
            <div className="space-y-2">
              {publicNodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onJumpToNode(n.id)}
                  className="w-full text-left flex items-baseline justify-between gap-4 py-2 border-b border-white/[0.06] hover:text-[#E59A46] transition-colors text-xs cursor-pointer"
                >
                  <span>
                    <span className="font-mono tabular-nums text-[#8E8B84] mr-3">{n.date}</span>
                    <span className="font-medium text-[#ECEAE4]">{n.title}</span>
                  </span>
                  <span className="font-mono text-[#8E8B84] shrink-0">{n.lane}</span>
                </button>
              ))}
            </div>
          </section>
        </article>
      </div>
    );
  }

  // INDIVIDUAL MODE: SHAREABLE FILM-REEL STORY
  return (
    <div className="space-y-8">
      {/* Privacy Verification & Export Controls */}
      <div className="rounded-lg border border-white/[0.1] bg-[#141418] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs text-[#A5A29B]">
          <Lock className="h-4 w-4 text-[#4ADE80] shrink-0" />
          <span>
            Privacy verified: <strong className="text-[#F5F3EE]">{publicNodes.length}</strong> public milestones included ·{' '}
            <strong className="text-[#E59A46]">{privateCount}</strong> private entries permanently excluded.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#ECEAE4] hover:border-[#E59A46]/60 cursor-pointer"
          >
            {copiedType === 'markdown' ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedType === 'markdown' ? 'Copied text' : 'Copy Markdown'}
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#ECEAE4] hover:border-[#E59A46]/60 cursor-pointer"
          >
            {copiedType === 'link' ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Share2 className="h-3.5 w-3.5" />}
            {copiedType === 'link' ? 'Share link copied' : 'Copy share link'}
          </button>
          <button
            type="button"
            onClick={onOpenStoryPreview}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#E59A46] px-4 py-2 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open share-link preview
          </button>
        </div>
      </div>

      {/* Scrollable Film-Reel Timeline Story Preview */}
      <div className="mx-auto max-w-[780px] rounded-lg border border-white/[0.1] bg-[#111114] overflow-hidden">
        {/* Top Sprockets */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.08] bg-[#0B0B0D]">
          <div className="flex items-center gap-3 overflow-hidden">
            {Array.from({ length: 18 }).map((_, idx) => (
              <span key={idx} className="h-2 w-3.5 rounded-[2px] bg-white/[0.08] shrink-0" aria-hidden="true" />
            ))}
          </div>
          <span className="font-mono text-[11px] text-[#8E8B84] shrink-0">
            SHAREABLE REEL · {analysis.year}
          </span>
        </div>

        <div className="p-8 lg:p-10 space-y-8">
          <header className="pb-6 border-b border-white/[0.08]">
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#E59A46] mb-2">
              {analysis.ownerLabel} · {analysis.year}
            </p>
            <h2 className="font-serif text-3xl text-[#F5F3EE]">{analysis.summary.headline}</h2>
            <p className="mt-4 text-sm leading-relaxed text-[#C7C3BA]">
              {analysis.summary.narrative}
            </p>
          </header>

          {/* Pattern Bands Summary */}
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[#8E8B84]">
              Season Arcs
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {analysis.patternBands.map((band) => (
                <div key={band.id} className="rounded border border-white/[0.08] bg-[#16161B] p-3.5">
                  <p className="font-mono text-xs text-[#E59A46]">{band.label}</p>
                  <p className="text-xs text-[#A5A29B] mt-1 leading-relaxed">{band.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Redacted Public Sequence */}
          <div className="space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[#8E8B84]">
              Public Chronology ({publicNodes.length} frames)
            </p>
            {publicNodes.map((n, idx) => {
              const color = LANE_META[n.lane as LaneName]?.color ?? '#E59A46';
              return (
                <div
                  key={n.id}
                  className="rounded-md border border-white/[0.08] bg-[#151519] p-5"
                >
                  <div className="flex items-center justify-between text-xs text-[#8E8B84] mb-2">
                    <span className="font-mono tabular-nums">
                      FRAME {String(idx + 1).padStart(2, '0')} · {SHORT_MONTHS[Math.max(0, n.month - 1)]} ({n.date}) ·{' '}
                      <span style={{ color }}>{n.lane}</span>
                    </span>
                    {n.isTurningPoint && (
                      <span className="font-mono text-[#E59A46]">Turning Point</span>
                    )}
                  </div>
                  <h3 className="font-serif text-xl text-[#F5F3EE]">{n.title}</h3>
                  <p className="mt-2 text-sm text-[#C7C3BA] leading-relaxed">{n.whatHappened}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

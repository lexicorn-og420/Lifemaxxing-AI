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
      // ignore
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownExport());
      setCopiedType('markdown');
      setTimeout(() => setCopiedType(null), 2200);
    } catch {
      // ignore
    }
  };

  if (analysis.mode === 'team' && analysis.boardReport) {
    const br = analysis.boardReport;
    return (
      <div className="space-y-8">
        <div className="no-print rounded-2xl border border-[#E5E3DC] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-[#57554E]">
            <Lock className="h-4 w-4 text-[#2F9E62] shrink-0" />
            <span>
              Privacy verified: <strong className="text-[#111113]">{publicNodes.length}</strong> milestones included ·{' '}
              <strong className="text-[#B45309]">{privateCount}</strong> private items stripped from report.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E3DC] px-3.5 py-2 text-xs font-medium text-[#111113] hover:border-[#111113] cursor-pointer"
            >
              {copiedType === 'markdown' ? <Check className="h-3.5 w-3.5 text-[#2F9E62]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedType === 'markdown' ? 'Copied memo' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E3DC] px-3.5 py-2 text-xs font-medium text-[#111113] hover:border-[#111113] cursor-pointer"
            >
              {copiedType === 'link' ? <Check className="h-3.5 w-3.5 text-[#2F9E62]" /> : <Share2 className="h-3.5 w-3.5" />}
              {copiedType === 'link' ? 'Link copied' : 'Copy share link'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        <article className="print-surface rounded-2xl border border-[#E5E3DC] bg-white p-8 lg:p-10 space-y-8 shadow-xs">
          <header className="pb-6 border-b border-[#E5E3DC]">
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#5B6BE1] mb-2">
              Board-Ready Season Review · {analysis.year}
            </p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-[#111113]">
              {analysis.ownerLabel}: {analysis.summary.headline}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#57554E] max-w-3xl">
              {br.executiveSummary}
            </p>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <section>
              <h3 className="text-xl font-bold text-[#111113] mb-4">Verified Wins</h3>
              <div className="space-y-3">
                {br.wins.map((w, i) => (
                  <div key={i} className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4">
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <p className="font-semibold text-sm text-[#111113]">{w.title}</p>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#217045] shrink-0">
                        {w.metric}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#57554E]">{w.detail}</p>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3 className="text-xl font-bold text-[#111113] mb-4">Misses &amp; Root Causes</h3>
              <div className="space-y-3">
                {br.misses.map((m, i) => (
                  <div key={i} className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4">
                    <p className="font-semibold text-sm text-[#111113] mb-1">{m.title}</p>
                    <p className="text-xs leading-relaxed text-[#57554E]">{m.rootCause}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="pt-6 border-t border-[#E5E3DC]">
            <h3 className="text-xl font-bold text-[#111113] mb-4">Structural Risks</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {br.structuralRisks.map((r, i) => (
                <div key={i} className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#111113]">{r.risk}</span>
                    <span
                      className={`font-mono uppercase text-[11px] font-semibold ${
                        r.severity === 'high'
                          ? 'text-red-700'
                          : r.severity === 'medium'
                          ? 'text-[#B45309]'
                          : 'text-[#57554E]'
                      }`}
                    >
                      {r.severity}
                    </span>
                  </div>
                  <p className="text-xs text-[#57554E] leading-relaxed">Mitigation: {r.mitigation}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="pt-6 border-t border-[#E5E3DC]">
            <h3 className="text-xl font-bold text-[#111113] mb-2">
              Capital &amp; Time Allocation Assessment
            </h3>
            <p className="text-sm leading-relaxed text-[#57554E] max-w-3xl">
              {br.capitalAndTimeAllocation}
            </p>
          </section>

          <section className="pt-6 border-t border-[#E5E3DC]">
            <h3 className="text-xl font-bold text-[#111113] mb-4">Board Recommendations</h3>
            <div className="divide-y divide-[#E5E3DC] border-y border-[#E5E3DC]">
              {br.boardRecommendations.map((rec, i) => (
                <div key={i} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <span className="text-[#111113] font-medium">{rec.action}</span>
                  <span className="font-mono text-xs text-[#57554E] shrink-0">
                    {rec.owner} · {rec.horizon}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="pt-6 border-t border-[#E5E3DC]">
            <h3 className="text-xl font-bold text-[#111113] mb-3">
              Public Milestone Ledger ({publicNodes.length} items)
            </h3>
            <div className="space-y-1">
              {publicNodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onJumpToNode(n.id)}
                  className="w-full text-left flex items-baseline justify-between gap-4 py-2 border-b border-[#E5E3DC] hover:text-[#5B6BE1] transition-colors text-xs cursor-pointer"
                >
                  <span>
                    <span className="font-mono tabular-nums text-[#57554E] mr-3">{n.date}</span>
                    <span className="font-medium text-[#111113]">{n.title}</span>
                  </span>
                  <span className="font-mono text-[#57554E] shrink-0">{n.lane}</span>
                </button>
              ))}
            </div>
          </section>
        </article>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-[#E5E3DC] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs text-[#57554E]">
          <Lock className="h-4 w-4 text-[#2F9E62] shrink-0" />
          <span>
            Privacy verified: <strong className="text-[#111113]">{publicNodes.length}</strong> public milestones included ·{' '}
            <strong className="text-[#B45309]">{privateCount}</strong> private entries excluded.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E3DC] px-3.5 py-2 text-xs font-medium text-[#111113] hover:border-[#111113] cursor-pointer"
          >
            {copiedType === 'markdown' ? <Check className="h-3.5 w-3.5 text-[#2F9E62]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedType === 'markdown' ? 'Copied text' : 'Copy Markdown'}
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E3DC] px-3.5 py-2 text-xs font-medium text-[#111113] hover:border-[#111113] cursor-pointer"
          >
            {copiedType === 'link' ? <Check className="h-3.5 w-3.5 text-[#2F9E62]" /> : <Share2 className="h-3.5 w-3.5" />}
            {copiedType === 'link' ? 'Share link copied' : 'Copy share link'}
          </button>
          <button
            type="button"
            onClick={onOpenStoryPreview}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A] cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open share-link preview
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-[780px] rounded-2xl border border-[#E5E3DC] bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-6 py-3 border-b border-[#E5E3DC] bg-[#FAF9F6]">
          <span className="font-mono text-[11px] font-semibold text-[#57554E]">
            SHAREABLE STORY · {analysis.year}
          </span>
          <span className="font-mono text-[11px] text-[#217045]">
            {privateCount} PRIVATE REDACTED
          </span>
        </div>

        <div className="p-8 lg:p-10 space-y-8">
          <header className="pb-6 border-b border-[#E5E3DC]">
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#5B6BE1] mb-2">
              {analysis.ownerLabel} · {analysis.year}
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[#111113]">{analysis.summary.headline}</h2>
            <p className="mt-4 text-sm leading-relaxed text-[#57554E]">{analysis.summary.narrative}</p>
          </header>

          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[#57554E]">Season Arcs</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {analysis.patternBands.map((band) => (
                <div key={band.id} className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-3.5">
                  <p className="font-mono text-xs font-semibold text-[#5B6BE1]">{band.label}</p>
                  <p className="text-xs text-[#57554E] mt-1 leading-relaxed">{band.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[#57554E]">
              Public Chronology ({publicNodes.length} frames)
            </p>
            {publicNodes.map((n, idx) => {
              const color = LANE_META[n.lane as LaneName]?.color ?? '#2F9E62';
              return (
                <div key={n.id} className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-5">
                  <div className="flex items-center justify-between text-xs text-[#57554E] mb-2">
                    <span className="font-mono tabular-nums">
                      FRAME {String(idx + 1).padStart(2, '0')} · {SHORT_MONTHS[Math.max(0, n.month - 1)]} ({n.date}) ·{' '}
                      <span style={{ color }}>{n.lane}</span>
                    </span>
                    {n.isTurningPoint && (
                      <span className="font-mono font-semibold text-[#B45309]">Turning Point</span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-[#111113]">{n.title}</h3>
                  <p className="mt-1.5 text-sm text-[#57554E] leading-relaxed">{n.whatHappened}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

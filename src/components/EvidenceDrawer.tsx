import { ArrowLeft, ArrowRight, Eye, Lock, X } from 'lucide-react';
import { LANE_META } from '../data/sources';
import { ConfidenceLevel, TimelineNode } from '../types/review';

interface EvidenceDrawerProps {
  node: TimelineNode | null;
  allNodes: TimelineNode[];
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onTogglePrivate: (nodeId: string) => void;
}

const CONFIDENCE_TEXT: Record<ConfidenceLevel, { label: string; colorClass: string }> = {
  strong: { label: 'Strong evidence', colorClass: 'text-[#217045]' },
  weak: { label: 'Weak evidence', colorClass: 'text-[#B45309]' },
  guess: { label: 'Analyst inference', colorClass: 'text-[#57554E]' },
};

export default function EvidenceDrawer({
  node,
  allNodes,
  onClose,
  onSelectNode,
  onTogglePrivate,
}: EvidenceDrawerProps) {
  if (!node) return null;

  const laneMeta = LANE_META[node.lane];
  const conf = CONFIDENCE_TEXT[node.confidence];
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));
  const causedByNodes = (node.causedByIds ?? [])
    .map((id) => nodeMap.get(id))
    .filter((n): n is TimelineNode => Boolean(n));
  const ledToNodes = (node.ledToIds ?? [])
    .map((id) => nodeMap.get(id))
    .filter((n): n is TimelineNode => Boolean(n));

  return (
    <aside
      aria-label="Evidence card"
      className="rounded-2xl border border-[#E5E3DC] bg-white p-6 shadow-sm"
    >
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5E3DC]">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold" style={{ color: laneMeta?.color ?? '#2F9E62' }}>
              {node.lane}
            </span>
            <span aria-hidden="true" className="text-[#CBC7BC]">·</span>
            <span className="font-mono tabular-nums text-[#57554E]">{node.date}</span>
            <span aria-hidden="true" className="text-[#CBC7BC]">·</span>
            <span className={`font-medium ${conf.colorClass}`}>{conf.label}</span>
            {node.isTurningPoint && (
              <>
                <span aria-hidden="true" className="text-[#CBC7BC]">·</span>
                <span className="text-[#3C5E20] font-semibold">
                  Turning point #{node.turningPointRank ?? '★'}
                </span>
              </>
            )}
          </div>
          <h3 className="text-2xl font-bold text-[#111113] tracking-tight mt-2">{node.title}</h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close evidence card"
          className="p-1.5 rounded-lg border border-[#E5E3DC] text-[#57554E] hover:text-[#111113] hover:bg-[#F3F1EB] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
              What happened
            </p>
            <p className="text-sm leading-relaxed text-[#111113]">{node.whatHappened}</p>
          </div>

          {node.causalNote && (
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1">
                Cross-source link
              </p>
              <p className="font-serif italic text-base text-[#111113] leading-relaxed">
                {node.causalNote}
              </p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-xs text-[#57554E] mb-1.5">
              <span className="font-mono uppercase tracking-wider text-[11px]">Source receipt</span>
              <span className="font-mono text-[#111113]">{node.sourceName}</span>
            </div>
            <blockquote className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4 font-mono text-xs leading-relaxed text-[#111113]">
              {node.exactQuote}
            </blockquote>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5 lg:border-l lg:border-[#E5E3DC] lg:pl-6">
          <div className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {node.private ? (
                  <Lock className="h-4 w-4 text-[#B45309]" />
                ) : (
                  <Eye className="h-4 w-4 text-[#217045]" />
                )}
                <span className="text-xs font-semibold text-[#111113]">
                  {node.private ? 'Private item' : 'Included in shareable story'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onTogglePrivate(node.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  node.private
                    ? 'bg-[#111113] text-white border-[#111113] hover:bg-[#27272A]'
                    : 'bg-white text-[#111113] border-[#E5E3DC] hover:border-[#111113]'
                }`}
              >
                {node.private ? 'Make public' : 'Mark private'}
              </button>
            </div>
            <p className="mt-2 text-xs text-[#57554E] leading-relaxed">
              {node.private
                ? 'This node stays in your private timeline and is excluded from exported stories and board reports.'
                : 'Visible in exported story links. Mark private anytime to redact.'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-2">
              Upstream triggers
            </p>
            {causedByNodes.length === 0 ? (
              <p className="text-xs text-[#57554E]">No prior linked nodes recorded.</p>
            ) : (
              <div className="space-y-2">
                {causedByNodes.map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => onSelectNode(src.id)}
                    className="w-full text-left rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] px-3 py-2 hover:border-[#111113] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#57554E]">
                      <span className="inline-flex items-center gap-1">
                        <ArrowLeft className="h-3 w-3 text-[#5B6BE1]" />
                        {src.lane}
                      </span>
                      <span className="font-mono tabular-nums">{src.date}</span>
                    </div>
                    <p className="text-xs font-semibold text-[#111113] mt-0.5 truncate">{src.title}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-2">
              Led to → consequences
            </p>
            {ledToNodes.length === 0 ? (
              <p className="text-xs text-[#57554E]">Terminal node in this chain.</p>
            ) : (
              <div className="space-y-2">
                {ledToNodes.map((dst) => (
                  <button
                    key={dst.id}
                    type="button"
                    onClick={() => onSelectNode(dst.id)}
                    className="w-full text-left rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] px-3 py-2 hover:border-[#111113] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#57554E]">
                      <span className="inline-flex items-center gap-1 text-[#5B6BE1] font-medium">
                        Led to <ArrowRight className="h-3 w-3" /> {dst.lane}
                      </span>
                      <span className="font-mono tabular-nums">{dst.date}</span>
                    </div>
                    <p className="text-xs font-semibold text-[#111113] mt-0.5 truncate">{dst.title}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

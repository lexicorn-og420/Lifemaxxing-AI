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
  strong: { label: 'Strong evidence', colorClass: 'text-[#4ADE80]' },
  weak: { label: 'Weak evidence', colorClass: 'text-[#E59A46]' },
  guess: { label: 'Analyst inference', colorClass: 'text-[#A5A29B]' },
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
      className="rounded-lg border border-white/[0.14] bg-[#141418] p-6"
    >
      {/* Top metadata bar (zero pills — clean unboxed typography) */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium" style={{ color: laneMeta?.color ?? '#E59A46' }}>
              {node.lane}
            </span>
            <span aria-hidden="true" className="text-[#66635E]">·</span>
            <span className="font-mono tabular-nums text-[#C7C3BA]">{node.date}</span>
            <span aria-hidden="true" className="text-[#66635E]">·</span>
            <span className={conf.colorClass}>{conf.label}</span>
            {node.isTurningPoint && (
              <>
                <span aria-hidden="true" className="text-[#66635E]">·</span>
                <span className="text-[#E59A46] font-medium">
                  Turning point #{node.turningPointRank ?? '★'}
                </span>
              </>
            )}
          </div>
          <h3 className="font-serif text-2xl text-[#F5F3EE] mt-2">{node.title}</h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close evidence card"
          className="p-1.5 rounded border border-white/[0.1] text-[#A5A29B] hover:text-[#F5F3EE] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main explanation + Privacy toggle */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#8E8B84] mb-1.5">
              What happened
            </p>
            <p className="text-sm leading-relaxed text-[#ECEAE4]">{node.whatHappened}</p>
          </div>

          {node.causalNote && (
            <div>
              <p className="text-xs uppercase tracking-wider text-[#8E8B84] mb-1">
                Cross-source link
              </p>
              <p className="font-serif italic text-sm text-[#E59A46] leading-relaxed">
                {node.causalNote}
              </p>
            </div>
          )}

          {/* Evidence Receipt */}
          <div>
            <div className="flex items-center justify-between text-xs text-[#8E8B84] mb-1.5">
              <span className="uppercase tracking-wider">Source receipt</span>
              <span className="font-mono text-[#A5A29B]">{node.sourceName}</span>
            </div>
            <blockquote className="rounded-md border border-white/[0.08] bg-[#0C0C0E] p-4 font-mono text-xs leading-relaxed text-[#D8D5CD]">
              {node.exactQuote}
            </blockquote>
          </div>
        </div>

        {/* Right column: Causal links & Privacy control */}
        <div className="lg:col-span-5 space-y-5 lg:border-l lg:border-white/[0.08] lg:pl-6">
          {/* Private Toggle */}
          <div className="rounded-md border border-white/[0.1] bg-[#19191E] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {node.private ? (
                  <Lock className="h-4 w-4 text-[#E59A46]" />
                ) : (
                  <Eye className="h-4 w-4 text-[#4ADE80]" />
                )}
                <span className="text-xs font-semibold text-[#F5F3EE]">
                  {node.private ? 'Private item' : 'Included in shareable story'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onTogglePrivate(node.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  node.private
                    ? 'border-[#E59A46]/60 bg-[#E59A46]/15 text-[#E59A46] hover:bg-[#E59A46]/25'
                    : 'border-white/[0.16] text-[#ECEAE4] hover:border-white/[0.3]'
                }`}
              >
                {node.private ? 'Make public' : 'Mark private'}
              </button>
            </div>
            <p className="mt-2 text-xs text-[#8E8B84] leading-relaxed">
              {node.private
                ? 'This node stays in your private timeline and vanishes completely from exported stories and board reports.'
                : 'Visible in exported story links. Mark private anytime to redact.'}
            </p>
          </div>

          {/* Upstream: Caused by */}
          <div>
            <p className="text-xs uppercase tracking-wider text-[#8E8B84] mb-2">
              Upstream triggers
            </p>
            {causedByNodes.length === 0 ? (
              <p className="text-xs text-[#66635E]">No prior linked nodes recorded.</p>
            ) : (
              <div className="space-y-2">
                {causedByNodes.map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => onSelectNode(src.id)}
                    className="w-full text-left rounded border border-white/[0.08] bg-[#101013] px-3 py-2 hover:border-[#E59A46]/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#8E8B84]">
                      <span className="inline-flex items-center gap-1">
                        <ArrowLeft className="h-3 w-3 text-[#E59A46]" />
                        {src.lane}
                      </span>
                      <span className="font-mono tabular-nums">{src.date}</span>
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4] mt-0.5 truncate">
                      {src.title}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Downstream: Led to */}
          <div>
            <p className="text-xs uppercase tracking-wider text-[#8E8B84] mb-2">
              Led to → consequences
            </p>
            {ledToNodes.length === 0 ? (
              <p className="text-xs text-[#66635E]">Terminal node in this chain.</p>
            ) : (
              <div className="space-y-2">
                {ledToNodes.map((dst) => (
                  <button
                    key={dst.id}
                    type="button"
                    onClick={() => onSelectNode(dst.id)}
                    className="w-full text-left rounded border border-white/[0.08] bg-[#101013] px-3 py-2 hover:border-[#E59A46]/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#8E8B84]">
                      <span className="inline-flex items-center gap-1 text-[#E59A46]">
                        Led to <ArrowRight className="h-3 w-3" /> {dst.lane}
                      </span>
                      <span className="font-mono tabular-nums">{dst.date}</span>
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4] mt-0.5 truncate">
                      {dst.title}
                    </p>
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

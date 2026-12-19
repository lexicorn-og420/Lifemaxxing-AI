import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { getLanesForMode, LANE_META } from '../data/sources';
import {
  LaneName,
  PatternBand,
  ReviewMode,
  TimelineNode,
  YearReviewAnalysis,
} from '../types/review';

type ZoomLevel = 'year' | 'quarter' | 'month' | 'week';

interface TimelineRailProps {
  analysis: YearReviewAnalysis;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  highlightedBandId: string | null;
  onSelectBand: (bandId: string | null) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateToYearPercent(dateStr: string, monthFallback: number): number {
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1 && parts[2] <= 31) {
    const m = parts[1] - 1;
    const d = parts[2] - 1;
    const dayRatio = Math.min(0.95, d / 30);
    return ((m + dayRatio) / 12) * 100;
  }
  return (((Math.max(1, Math.min(12, monthFallback)) - 0.5) / 12) * 100);
}

export default function TimelineRail({
  analysis,
  selectedNodeId,
  onSelectNode,
  highlightedBandId,
  onSelectBand,
}: TimelineRailProps) {
  const [zoom, setZoom] = useState<ZoomLevel>('year');
  const [activeQuarter, setActiveQuarter] = useState<number>(1);
  const [activeMonth, setActiveMonth] = useState<number>(1);
  const [laneFilter, setLaneFilter] = useState<LaneName | 'All'>('All');
  const [showAllChains, setShowAllChains] = useState<boolean>(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lanes = useMemo(() => getLanesForMode(analysis.mode as ReviewMode), [analysis.mode]);

  const selectedNode = useMemo(
    () => analysis.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [analysis.nodes, selectedNodeId]
  );

  // Auto-scroll when a node is selected from an external citation (Ask Anything / Insights)
  useEffect(() => {
    if (!selectedNode || !scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const pct = dateToYearPercent(selectedNode.date, selectedNode.month) / 100;
    const targetX = pct * container.scrollWidth - container.clientWidth / 2;
    container.scrollTo({ left: Math.max(0, targetX), behavior: 'smooth' });
  }, [selectedNode]);

  const railWidthPx = useMemo(() => {
    if (zoom === 'year') return 1240;
    if (zoom === 'quarter') return 2200;
    if (zoom === 'month') return 3600;
    return 5200; // week zoom
  }, [zoom]);

  const laneRowHeight = 76;
  const headerBandHeight = 86;
  const totalCanvasHeight = headerBandHeight + lanes.length * laneRowHeight;

  const nodePositions = useMemo(() => {
    const map = new Map<string, { xPct: number; xPx: number; yPx: number; laneIdx: number }>();
    // Track slight vertical jitter if two nodes share same lane & close dates
    const occupancy = new Map<string, number>();

    for (const node of analysis.nodes) {
      const laneIdx = Math.max(0, lanes.indexOf(node.lane));
      const xPct = dateToYearPercent(node.date, node.month);
      const bucket = `${laneIdx}-${Math.round(xPct * 1.4)}`;
      const stackIdx = occupancy.get(bucket) ?? 0;
      occupancy.set(bucket, stackIdx + 1);

      const offsetY = stackIdx % 2 === 0 ? (stackIdx > 0 ? -12 : 0) : 12;
      const xPx = (xPct / 100) * railWidthPx;
      const yPx = headerBandHeight + laneIdx * laneRowHeight + laneRowHeight / 2 + offsetY;
      map.set(node.id, { xPct, xPx, yPx, laneIdx });
    }
    return map;
  }, [analysis.nodes, lanes, railWidthPx]);

  const visibleNodes = useMemo(() => {
    return analysis.nodes.filter((n) => (laneFilter === 'All' ? true : n.lane === laneFilter));
  }, [analysis.nodes, laneFilter]);

  const causalEdges = useMemo(() => {
    const edges: { from: string; to: string; highlighted: boolean }[] = [];
    const seen = new Set<string>();
    for (const node of analysis.nodes) {
      for (const targetId of node.ledToIds ?? []) {
        const key = `${node.id}->${targetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const isHighlighted =
          selectedNodeId === node.id ||
          selectedNodeId === targetId;
        if (showAllChains || isHighlighted) {
          edges.push({ from: node.id, to: targetId, highlighted: isHighlighted });
        }
      }
    }
    return edges;
  }, [analysis.nodes, selectedNodeId, showAllChains]);

  const jumpToMonth = (monthNum: number) => {
    setActiveMonth(monthNum);
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const pct = (monthNum - 1) / 12;
    container.scrollTo({
      left: Math.max(0, pct * container.scrollWidth - 40),
      behavior: 'smooth',
    });
  };

  const jumpToQuarter = (q: number) => {
    setActiveQuarter(q);
    jumpToMonth((q - 1) * 3 + 1);
  };

  const monthGradeMap = useMemo(() => {
    const map = new Map<number, { grade: 'warm' | 'neutral' | 'drain'; caption: string }>();
    for (const mg of analysis.monthGrades ?? []) {
      map.set(mg.month, { grade: mg.grade, caption: mg.caption });
    }
    return map;
  }, [analysis.monthGrades]);

  const activeBand: PatternBand | null = useMemo(
    () => analysis.patternBands.find((b) => b.id === highlightedBandId) ?? null,
    [analysis.patternBands, highlightedBandId]
  );

  return (
    <div className="space-y-4">
      {/* Toolbar: Zoom, Lane Filter, Causal Chains Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#131317] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Zoom Segmented Control */}
          <div className="flex items-center gap-1 rounded-md bg-[#0C0C0E] p-1 border border-white/[0.08]">
            {(
              [
                { id: 'year', label: 'Jan–Dec' },
                { id: 'quarter', label: 'Quarter' },
                { id: 'month', label: 'Month' },
                { id: 'week', label: 'Week' },
              ] as { id: ZoomLevel; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setZoom(item.id)}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  zoom === item.id
                    ? 'bg-[#E59A46] text-[#0C0C0E]'
                    : 'text-[#A5A29B] hover:text-[#F5F3EE]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {zoom === 'quarter' && (
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => jumpToQuarter(q)}
                  className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                    activeQuarter === q
                      ? 'bg-white/[0.12] text-[#F5F3EE]'
                      : 'text-[#8E8B84] hover:text-[#ECEAE4]'
                  }`}
                >
                  Q{q}
                </button>
              ))}
            </div>
          )}

          {(zoom === 'month' || zoom === 'week') && (
            <div className="flex items-center gap-1 overflow-x-auto max-w-[340px] sm:max-w-none">
              {SHORT_MONTHS.map((m, idx) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => jumpToMonth(idx + 1)}
                  className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer ${
                    activeMonth === idx + 1
                      ? 'bg-white/[0.14] text-[#E59A46]'
                      : 'text-[#8E8B84] hover:text-[#ECEAE4]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Lane filter */}
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setLaneFilter('All')}
              className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                laneFilter === 'All'
                  ? 'bg-white/[0.12] text-[#F5F3EE]'
                  : 'text-[#8E8B84] hover:text-[#ECEAE4]'
              }`}
            >
              All lanes
            </button>
            {lanes.map((lane) => (
              <button
                key={lane}
                type="button"
                onClick={() => setLaneFilter(laneFilter === lane ? 'All' : lane)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                  laneFilter === lane
                    ? 'bg-white/[0.12] text-[#F5F3EE]'
                    : 'text-[#8E8B84] hover:text-[#ECEAE4]'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: LANE_META[lane].color }}
                  aria-hidden="true"
                />
                {lane}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAllChains((v) => !v)}
            className={`px-3 py-1 rounded border text-xs transition-colors whitespace-nowrap cursor-pointer ${
              showAllChains
                ? 'border-[#E59A46]/60 bg-[#E59A46]/15 text-[#E59A46]'
                : 'border-white/[0.12] text-[#A5A29B] hover:text-[#F5F3EE]'
            }`}
          >
            {showAllChains ? 'Showing all causal links' : 'Show causal web'}
          </button>
        </div>
      </div>

      {/* Active Pattern Band Note */}
      {activeBand && (
        <div className="rounded-md border border-[#E59A46]/40 bg-[#181613] px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-mono text-[#E59A46]">{activeBand.label}</span>
            <span aria-hidden="true" className="mx-2 text-[#8E8B84]">·</span>
            <span className="text-[#ECEAE4]">{activeBand.description}</span>
          </div>
          <button
            type="button"
            onClick={() => onSelectBand(null)}
            className="text-[#A5A29B] hover:text-[#F5F3EE] cursor-pointer"
          >
            Clear highlight
          </button>
        </div>
      )}

      {/* THE FILM STRIP TIMELINE RAIL */}
      <div className="rounded-lg border border-white/[0.1] bg-[#111114] overflow-hidden">
        {/* Top Film Sprocket Edge */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-white/[0.08] bg-[#0B0B0D]">
          <div className="flex items-center gap-3 overflow-hidden">
            {Array.from({ length: 32 }).map((_, idx) => (
              <span
                key={idx}
                className="h-2 w-3.5 rounded-[2px] bg-white/[0.08] shrink-0"
                aria-hidden="true"
              />
            ))}
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#8E8B84] shrink-0 ml-4">
            {analysis.nodes.length} EVENTS · {analysis.nodes.filter((n) => n.isTurningPoint).length} TURNING POINTS
          </span>
        </div>

        {/* Sticky Lane Labels + Scrollable Horizontal Canvas */}
        <div className="flex relative">
          {/* Left Fixed Lane Column */}
          <div className="w-[104px] sm:w-[126px] shrink-0 border-r border-white/[0.08] bg-[#101013] z-10">
            <div
              className="px-3 flex flex-col justify-end pb-3 border-b border-white/[0.08]"
              style={{ height: `${headerBandHeight}px` }}
            >
              <span className="font-mono text-[10px] tracking-wider uppercase text-[#8E8B84]">
                Film Strip
              </span>
              <span className="text-xs font-medium text-[#ECEAE4]">Pattern Bands</span>
            </div>
            {lanes.map((lane) => {
              const meta = LANE_META[lane];
              return (
                <div
                  key={lane}
                  style={{ height: `${laneRowHeight}px` }}
                  className="px-3 flex items-center gap-2 border-b border-white/[0.06] last:border-b-0"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium text-[#ECEAE4] truncate">{lane}</span>
                </div>
              );
            })}
          </div>

          {/* Horizontal Scrollable Rail */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-x-auto timeline-scroll snap-x snap-proximity"
          >
            <div
              className="relative"
              style={{ width: `${railWidthPx}px`, height: `${totalCanvasHeight}px` }}
            >
              {/* 12 Monthly Film Frame Columns with Mood Grading */}
              <div className="absolute inset-0 grid grid-cols-12 pointer-events-none">
                {MONTH_NAMES.map((mName, idx) => {
                  const monthNum = idx + 1;
                  const mg = monthGradeMap.get(monthNum);
                  const gradeBg =
                    mg?.grade === 'warm'
                      ? 'bg-[#E59A46]/[0.035]'
                      : mg?.grade === 'drain'
                      ? 'bg-slate-400/[0.03] saturate-50'
                      : 'bg-transparent';

                  return (
                    <div
                      key={mName}
                      className={`border-r border-white/[0.06] last:border-r-0 snap-start ${gradeBg}`}
                    >
                      <div className="px-2.5 pt-2">
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums text-[#8E8B84]">
                          <span>{String(monthNum).padStart(2, '0')}/12</span>
                          <span className={mg?.grade === 'warm' ? 'text-[#E59A46]' : ''}>
                            {SHORT_MONTHS[idx].toUpperCase()}
                          </span>
                        </div>
                        {mg?.caption && (
                          <p className="mt-0.5 font-serif italic text-[11px] text-[#A5A29B] truncate">
                            {mg.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pattern Bands Row (y = 44px .. 82px) */}
              <div
                className="absolute left-0 right-0 border-b border-white/[0.08]"
                style={{ top: 0, height: `${headerBandHeight}px` }}
              >
                {analysis.patternBands.map((band, idx) => {
                  const startPct = ((Math.max(1, band.startMonth) - 1) / 12) * 100;
                  const spanMonths = Math.max(1, band.endMonth - band.startMonth + 1);
                  const widthPct = (spanMonths / 12) * 100;
                  const isHighlighted = highlightedBandId === band.id;
                  const isWarm = band.zoneType === 'building' || band.zoneType === 'surge';
                  const isDrain = band.zoneType === 'drain';

                  return (
                    <button
                      key={band.id}
                      type="button"
                      onClick={() => onSelectBand(isHighlighted ? null : band.id)}
                      style={{
                        left: `${startPct}%`,
                        width: `${widthPct}%`,
                        top: idx % 2 === 0 ? '44px' : '64px',
                      }}
                      title={band.description}
                      className={`absolute h-[18px] px-2 rounded-[3px] flex items-center text-[10px] font-mono truncate transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#E59A46] text-[#0C0C0E] font-semibold z-20'
                          : isWarm
                          ? 'bg-[#E59A46]/20 border border-[#E59A46]/40 text-[#E59A46] hover:bg-[#E59A46]/30'
                          : isDrain
                          ? 'bg-rose-500/15 border border-rose-400/35 text-rose-300 hover:bg-rose-500/25'
                          : 'bg-white/[0.08] border border-white/[0.15] text-[#C7C3BA] hover:bg-white/[0.14]'
                      }`}
                    >
                      {band.label}
                    </button>
                  );
                })}
              </div>

              {/* Lane Horizontal Divider Grid */}
              {lanes.map((lane, idx) => (
                <div
                  key={lane}
                  className="absolute left-0 right-0 border-b border-white/[0.06] pointer-events-none"
                  style={{
                    top: `${headerBandHeight + idx * laneRowHeight}px`,
                    height: `${laneRowHeight}px`,
                  }}
                />
              ))}

              {/* Week ticks when zoomed to Week */}
              {zoom === 'week' && (
                <div
                  className="absolute left-0 right-0 pointer-events-none flex"
                  style={{ top: `${headerBandHeight}px`, bottom: 0 }}
                >
                  {Array.from({ length: 52 }).map((_, wIdx) => (
                    <div
                      key={wIdx}
                      className="flex-1 border-r border-white/[0.03] relative"
                    >
                      <span className="absolute top-1 left-1 font-mono text-[9px] text-[#57544F]">
                        W{wIdx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* SVG Layer for Cross-Source Causal Connectors */}
              <svg
                className="absolute inset-0 pointer-events-none"
                width={railWidthPx}
                height={totalCanvasHeight}
              >
                <defs>
                  <marker
                    id="causal-arrow"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#E59A46" />
                  </marker>
                </defs>
                {causalEdges.map((edge) => {
                  const p1 = nodePositions.get(edge.from);
                  const p2 = nodePositions.get(edge.to);
                  if (!p1 || !p2) return null;
                  const midX = (p1.xPx + p2.xPx) / 2;
                  const d = `M ${p1.xPx} ${p1.yPx} C ${midX} ${p1.yPx}, ${midX} ${p2.yPx}, ${p2.xPx} ${p2.yPx}`;
                  return (
                    <path
                      key={`${edge.from}-${edge.to}`}
                      d={d}
                      fill="none"
                      stroke={edge.highlighted ? '#E59A46' : 'rgba(229, 154, 70, 0.25)'}
                      strokeWidth={edge.highlighted ? 1.8 : 1}
                      strokeDasharray={edge.highlighted ? undefined : '4 4'}
                      markerEnd={edge.highlighted ? 'url(#causal-arrow)' : undefined}
                    />
                  );
                })}
              </svg>

              {/* Event Nodes */}
              {visibleNodes.map((node) => {
                const pos = nodePositions.get(node.id);
                if (!pos) return null;
                const laneColor = LANE_META[node.lane]?.color ?? '#E59A46';
                const isSelected = selectedNodeId === node.id;
                const isLinkedToSelected =
                  selectedNode &&
                  (selectedNode.ledToIds.includes(node.id) ||
                    selectedNode.causedByIds.includes(node.id));
                const isBandNode = activeBand?.evidenceNodeIds.includes(node.id);
                const sizePx = 10 + Math.min(5, Math.max(1, node.impact)) * 3; // 13..25px

                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onSelectNode(node.id)}
                    style={{
                      left: `${pos.xPx}px`,
                      top: `${pos.yPx}px`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="group absolute z-10 focus:outline-none cursor-pointer"
                    aria-label={`${node.date} ${node.lane}: ${node.title}`}
                  >
                    {/* Turning Point outer ring */}
                    {node.isTurningPoint && (
                      <span
                        className="absolute inset-0 -m-1.5 rounded-full border border-[#E59A46]/70"
                        aria-hidden="true"
                      />
                    )}

                    {/* Node dot */}
                    <span
                      className={`relative flex items-center justify-center rounded-full transition-transform duration-150 group-hover:scale-125 ${
                        isSelected
                          ? 'ring-2 ring-white shadow-lg scale-125'
                          : isLinkedToSelected || isBandNode
                          ? 'ring-2 ring-[#E59A46]/80 scale-110'
                          : ''
                      }`}
                      style={{
                        width: `${sizePx}px`,
                        height: `${sizePx}px`,
                        backgroundColor: laneColor,
                        opacity: node.confidence === 'guess' ? 0.65 : 1,
                      }}
                    >
                      {node.private && (
                        <Lock className="h-2.5 w-2.5 text-[#0C0C0E]" strokeWidth={2.5} />
                      )}
                    </span>

                    {/* Turning point or selected label */}
                    {(node.isTurningPoint || isSelected || isLinkedToSelected) && (
                      <span
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium border ${
                          isSelected
                            ? 'bg-[#E59A46] text-[#0C0C0E] border-[#E59A46]'
                            : 'bg-[#18181D]/95 text-[#ECEAE4] border-white/[0.14]'
                        }`}
                      >
                        {node.isTurningPoint && (
                          <Sparkles className="inline h-2.5 w-2.5 mr-1 text-[#E59A46]" />
                        )}
                        {node.title.length > 26 ? `${node.title.slice(0, 24)}…` : node.title}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Film Sprocket Edge */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-white/[0.08] bg-[#0B0B0D]">
          <div className="flex items-center gap-3 overflow-hidden">
            {Array.from({ length: 32 }).map((_, idx) => (
              <span
                key={idx}
                className="h-2 w-3.5 rounded-[2px] bg-white/[0.08] shrink-0"
                aria-hidden="true"
              />
            ))}
          </div>
          <span className="text-[11px] text-[#8E8B84] shrink-0 ml-4">
            Click any node for receipts &amp; privacy toggle
          </span>
        </div>
      </div>
    </div>
  );
}

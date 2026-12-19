import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { getLanesForMode, LANE_META } from '../data/sources';
import {
  LaneName,
  PatternBand,
  ReviewMode,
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
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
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
    return 5200;
  }, [zoom]);

  const laneRowHeight = 76;
  const headerBandHeight = 86;
  const totalCanvasHeight = headerBandHeight + lanes.length * laneRowHeight;

  const nodePositions = useMemo(() => {
    const map = new Map<string, { xPct: number; xPx: number; yPx: number; laneIdx: number }>();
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

  const visibleNodes = useMemo(
    () => analysis.nodes.filter((n) => (laneFilter === 'All' ? true : n.lane === laneFilter)),
    [analysis.nodes, laneFilter]
  );

  const causalEdges = useMemo(() => {
    const edges: { from: string; to: string; highlighted: boolean }[] = [];
    const seen = new Set<string>();
    for (const node of analysis.nodes) {
      for (const targetId of node.ledToIds ?? []) {
        const key = `${node.id}->${targetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const isHighlighted = selectedNodeId === node.id || selectedNodeId === targetId;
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
    container.scrollTo({ left: Math.max(0, pct * container.scrollWidth - 40), behavior: 'smooth' });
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
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E3DC] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#F3F1EB] p-1 border border-[#E5E3DC]">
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
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  zoom === item.id
                    ? 'bg-[#111113] text-white'
                    : 'text-[#57554E] hover:text-[#111113]'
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
                      ? 'bg-[#111113] text-white'
                      : 'text-[#57554E] hover:bg-[#F3F1EB]'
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
                      ? 'bg-[#111113] text-white'
                      : 'text-[#57554E] hover:bg-[#F3F1EB]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setLaneFilter('All')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                laneFilter === 'All'
                  ? 'bg-[#111113] text-white'
                  : 'text-[#57554E] hover:bg-[#F3F1EB]'
              }`}
            >
              All lanes
            </button>
            {lanes.map((lane) => (
              <button
                key={lane}
                type="button"
                onClick={() => setLaneFilter(laneFilter === lane ? 'All' : lane)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  laneFilter === lane
                    ? 'bg-[#F3F1EB] text-[#111113] border border-[#CBC7BC]'
                    : 'text-[#57554E] hover:bg-[#F3F1EB]'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: LANE_META[lane].color }}
                />
                {lane}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAllChains((v) => !v)}
            className={`px-3 py-1 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer ${
              showAllChains
                ? 'border-[#5B6BE1] bg-[#5B6BE1]/10 text-[#3F4BB5]'
                : 'border-[#E5E3DC] text-[#57554E] hover:text-[#111113]'
            }`}
          >
            {showAllChains ? 'Showing causal web' : 'Show causal web'}
          </button>
        </div>
      </div>

      {/* Active Pattern Band Note */}
      {activeBand && (
        <div className="rounded-xl border border-[#7BA453]/40 bg-[#7BA453]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-mono font-semibold text-[#3C5E20]">{activeBand.label}</span>
            <span aria-hidden="true" className="mx-2 text-[#57554E]">·</span>
            <span className="text-[#111113]">{activeBand.description}</span>
          </div>
          <button
            type="button"
            onClick={() => onSelectBand(null)}
            className="text-[#57554E] hover:text-[#111113] font-medium cursor-pointer"
          >
            Clear highlight
          </button>
        </div>
      )}

      {/* Light Archival Timeline Card */}
      <div className="rounded-2xl border border-[#E5E3DC] bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E5E3DC] bg-[#FAF9F6]">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#57554E]">
            {analysis.year} Year Map · Scroll horizontally to inspect
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#57554E]">
            {analysis.nodes.length} EVENTS · {analysis.nodes.filter((n) => n.isTurningPoint).length} TURNING POINTS
          </span>
        </div>

        <div className="flex relative">
          {/* Left Fixed Lane Column */}
          <div className="w-[108px] sm:w-[132px] shrink-0 border-r border-[#E5E3DC] bg-[#FAF9F6] z-10">
            <div
              className="px-3 flex flex-col justify-end pb-3 border-b border-[#E5E3DC]"
              style={{ height: `${headerBandHeight}px` }}
            >
              <span className="font-mono text-[10px] tracking-wider uppercase text-[#57554E]">
                Lanes
              </span>
              <span className="text-xs font-semibold text-[#111113]">Pattern Bands</span>
            </div>
            {lanes.map((lane) => {
              const meta = LANE_META[lane];
              return (
                <div
                  key={lane}
                  style={{ height: `${laneRowHeight}px` }}
                  className="px-3 flex items-center gap-2 border-b border-[#E5E3DC] last:border-b-0"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="text-xs font-semibold text-[#111113] truncate">{lane}</span>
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
              <div className="absolute inset-0 grid grid-cols-12 pointer-events-none">
                {MONTH_NAMES.map((mName, idx) => {
                  const monthNum = idx + 1;
                  const mg = monthGradeMap.get(monthNum);
                  const gradeBg =
                    mg?.grade === 'warm'
                      ? 'bg-[#7BA453]/[0.06]'
                      : mg?.grade === 'drain'
                      ? 'bg-[#F59E0B]/[0.05]'
                      : 'bg-transparent';

                  return (
                    <div
                      key={mName}
                      className={`border-r border-[#E5E3DC]/80 last:border-r-0 snap-start ${gradeBg}`}
                    >
                      <div className="px-2.5 pt-2">
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums text-[#57554E]">
                          <span>{String(monthNum).padStart(2, '0')}/12</span>
                          <span className={mg?.grade === 'warm' ? 'text-[#3C5E20] font-semibold' : ''}>
                            {SHORT_MONTHS[idx].toUpperCase()}
                          </span>
                        </div>
                        {mg?.caption && (
                          <p className="mt-0.5 font-serif italic text-[11px] text-[#57554E] truncate">
                            {mg.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pattern Bands */}
              <div
                className="absolute left-0 right-0 border-b border-[#E5E3DC]"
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
                      className={`absolute h-[18px] px-2 rounded flex items-center text-[10px] font-mono truncate transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#111113] text-white font-semibold z-20'
                          : isWarm
                          ? 'bg-[#7BA453]/20 border border-[#7BA453]/40 text-[#2E4D14] hover:bg-[#7BA453]/30'
                          : isDrain
                          ? 'bg-amber-100 border border-amber-300 text-amber-900 hover:bg-amber-200'
                          : 'bg-[#F3F1EB] border border-[#E5E3DC] text-[#57554E] hover:bg-[#E5E3DC]'
                      }`}
                    >
                      {band.label}
                    </button>
                  );
                })}
              </div>

              {/* Lane Row Dividers */}
              {lanes.map((lane, idx) => (
                <div
                  key={lane}
                  className="absolute left-0 right-0 border-b border-[#E5E3DC]/80 pointer-events-none"
                  style={{
                    top: `${headerBandHeight + idx * laneRowHeight}px`,
                    height: `${laneRowHeight}px`,
                    backgroundColor: `${LANE_META[lane].color}08`,
                  }}
                />
              ))}

              {/* Week ticks */}
              {zoom === 'week' && (
                <div
                  className="absolute left-0 right-0 pointer-events-none flex"
                  style={{ top: `${headerBandHeight}px`, bottom: 0 }}
                >
                  {Array.from({ length: 52 }).map((_, wIdx) => (
                    <div key={wIdx} className="flex-1 border-r border-[#E5E3DC]/50 relative">
                      <span className="absolute top-1 left-1 font-mono text-[9px] text-[#57554E]">
                        W{wIdx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Causal SVG Edges */}
              <svg className="absolute inset-0 pointer-events-none" width={railWidthPx} height={totalCanvasHeight}>
                <defs>
                  <marker
                    id="causal-arrow-light"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#5B6BE1" />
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
                      stroke={edge.highlighted ? '#5B6BE1' : 'rgba(91, 107, 225, 0.25)'}
                      strokeWidth={edge.highlighted ? 2 : 1.2}
                      strokeDasharray={edge.highlighted ? undefined : '4 4'}
                      markerEnd={edge.highlighted ? 'url(#causal-arrow-light)' : undefined}
                    />
                  );
                })}
              </svg>

              {/* Event Nodes */}
              {visibleNodes.map((node) => {
                const pos = nodePositions.get(node.id);
                if (!pos) return null;
                const laneColor = LANE_META[node.lane]?.color ?? '#2F9E62';
                const isSelected = selectedNodeId === node.id;
                const isLinkedToSelected =
                  selectedNode &&
                  (selectedNode.ledToIds.includes(node.id) || selectedNode.causedByIds.includes(node.id));
                const isBandNode = activeBand?.evidenceNodeIds.includes(node.id);
                const sizePx = 11 + Math.min(5, Math.max(1, node.impact)) * 3;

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
                    {node.isTurningPoint && (
                      <span
                        className="absolute inset-0 -m-1.5 rounded-full border-2 border-[#111113]/25"
                        aria-hidden="true"
                      />
                    )}

                    <span
                      className={`relative flex items-center justify-center rounded-full transition-transform duration-150 group-hover:scale-125 ring-2 ring-white shadow-sm ${
                        isSelected
                          ? 'ring-4 ring-[#111113] scale-125'
                          : isLinkedToSelected || isBandNode
                          ? 'ring-2 ring-[#5B6BE1] scale-110'
                          : ''
                      }`}
                      style={{
                        width: `${sizePx}px`,
                        height: `${sizePx}px`,
                        backgroundColor: laneColor,
                        opacity: node.confidence === 'guess' ? 0.65 : 1,
                      }}
                    >
                      {node.private && <Lock className="h-2.5 w-2.5 text-white" strokeWidth={2.5} />}
                    </span>

                    {(node.isTurningPoint || isSelected || isLinkedToSelected) && (
                      <span
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium border shadow-xs ${
                          isSelected
                            ? 'bg-[#111113] text-white border-[#111113]'
                            : 'bg-white text-[#111113] border-[#E5E3DC]'
                        }`}
                      >
                        {node.isTurningPoint && (
                          <Sparkles className="inline h-2.5 w-2.5 mr-1 text-[#7BA453]" />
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

        <div className="flex items-center justify-between px-4 py-2 border-t border-[#E5E3DC] bg-[#FAF9F6] text-[11px] text-[#57554E]">
          <span>Click any node to inspect evidence quote, causal links &amp; privacy toggle</span>
          <span className="font-mono">{analysis.mode === 'team' ? 'TEAM SEASON CUT' : 'INDIVIDUAL REVIEW'}</span>
        </div>
      </div>
    </div>
  );
}

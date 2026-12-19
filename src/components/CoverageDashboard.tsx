import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { LANE_META } from '../data/sources';
import { LaneName, ReviewMode } from '../types/review';
import type { UploadCategory } from './UniversalUploadModal';
import type { SocialExportPlatform } from './SocialImportHistoryPanel';

interface LaneCoverageRecord {
  lane: string;
  collectionCategory: UploadCategory;
  status: 'STRONG' | 'PARTIAL' | 'MISSING';
  connectedSources: number;
  importedFilesCount: number;
  recordCount: number;
  dateStart: string | null;
  dateEnd: string | null;
  monthsCovered: number[];
  lastSyncAt: string | null;
  importErrors: number;
  missingSummary: string;
  dataQualityNote: string;
}

interface AssistantRecommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  lane: string;
  category: UploadCategory;
  message: string;
  actionLabel: string;
  actionType: 'upload' | 'connect';
}

interface CoverageDashboardProps {
  mode: ReviewMode;
  year: number;
  refreshSignal?: number;
  onOpenUpload: (category: UploadCategory) => void;
  onOpenSocial: (platform: SocialExportPlatform) => void;
  onOpenConnections: () => void;
  onOpenTransactions: () => void;
}

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export const CoverageDashboard: React.FC<CoverageDashboardProps> = ({
  mode,
  year,
  refreshSignal = 0,
  onOpenUpload,
  onOpenSocial,
  onOpenConnections,
  onOpenTransactions,
}) => {
  const [lanes, setLanes] = useState<LaneCoverageRecord[]>([]);
  const [recs, setRecs] = useState<AssistantRecommendation[]>([]);
  const [summary, setSummary] = useState({ strong: 0, partial: 0, missing: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCoverage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/coverage?mode=${mode}&year=${year}`);
      const data = (await res.json()) as {
        error?: string;
        lanes?: LaneCoverageRecord[];
        recommendations?: AssistantRecommendation[];
        overallStrengthSummary?: { strong: number; partial: number; missing: number };
      };
      if (!res.ok) throw new Error(data.error || 'Could not compute coverage.');
      setLanes(data.lanes || []);
      setRecs(data.recommendations || []);
      if (data.overallStrengthSummary) setSummary(data.overallStrengthSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load coverage.');
    } finally {
      setLoading(false);
    }
  }, [mode, year]);

  useEffect(() => {
    loadCoverage();
  }, [loadCoverage, refreshSignal]);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#57554E] text-[14px]">
        <Loader2 className="w-4 h-4 animate-spin" /> Evaluating verified {year} coverage...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
            Live Evidence Coverage · {year}
          </p>
          <h2 className="text-[22px] font-bold text-[#111113] tracking-tight">
            What the analyst can honestly verify
          </h2>
        </div>
        <div className="flex items-center gap-2 text-[12px] font-mono">
          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
            {summary.strong} STRONG
          </span>
          <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            {summary.partial} PARTIAL
          </span>
          <span className="px-2.5 py-1 rounded-md bg-[#F3F1EB] text-[#57554E] border border-[#E5E3DC]">
            {summary.missing} MISSING
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[13px] flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {/* Intelligent Collection Assistant */}
      {recs.length > 0 && (
        <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#5B6BE1]" />
            <h3 className="text-[14px] font-semibold text-[#111113]">
              Intelligent Collection Assistant
            </h3>
            <span className="text-[11px] font-mono text-[#57554E]">
              Gap-driven next steps
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recs.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col justify-between gap-3 p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
                      {rec.lane}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                        rec.priority === 'high'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-[#E5E3DC] text-[#57554E]'
                      }`}
                    >
                      {rec.priority}
                    </span>
                  </div>
                  <p className="text-[13px] text-[#111113] leading-relaxed">{rec.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (rec.id === 'rec-li-import') onOpenSocial('linkedin');
                    else if (rec.id === 'rec-ig-import') onOpenSocial('instagram');
                    else if (rec.id === 'rec-fin-review') onOpenTransactions();
                    else if (rec.actionType === 'connect') onOpenConnections();
                    else onOpenUpload(rec.category);
                  }}
                  className="self-start inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#111113] hover:text-[#5B6BE1] transition-colors"
                >
                  {rec.actionLabel} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-lane Coverage Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {lanes.map((lane) => {
          const meta = LANE_META[lane.lane as LaneName];
          const dotColor = meta?.color || '#57554E';
          return (
            <div
              key={lane.lane}
              className="bg-white border border-[#E5E3DC] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: dotColor }}
                    />
                    <h4 className="text-[15px] font-bold text-[#111113]">{lane.lane}</h4>
                  </div>
                  <span
                    className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                      lane.status === 'STRONG'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : lane.status === 'PARTIAL'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-[#F3F1EB] text-[#57554E] border-[#E5E3DC]'
                    }`}
                  >
                    {lane.status}
                  </span>
                </div>

                {/* 12-month bar */}
                <div>
                  <div className="grid grid-cols-12 gap-1">
                    {MONTHS.map((label, idx) => {
                      const covered = lane.monthsCovered.includes(idx + 1);
                      return (
                        <div key={idx} className="flex flex-col items-center gap-1">
                          <div
                            className="w-full h-2.5 rounded-sm transition-colors"
                            style={{ backgroundColor: covered ? dotColor : '#EAE7DF' }}
                          />
                          <span className="text-[9px] font-mono text-[#57554E]">{label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[12px] pt-1">
                  <div className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E5E3DC]">
                    <p className="text-[10px] font-mono uppercase text-[#57554E]">Records</p>
                    <p className="font-bold text-[#111113] tabular-nums">{lane.recordCount}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E5E3DC]">
                    <p className="text-[10px] font-mono uppercase text-[#57554E]">Files / API</p>
                    <p className="font-bold text-[#111113] tabular-nums">
                      {lane.importedFilesCount} / {lane.connectedSources}
                    </p>
                  </div>
                </div>

                <p className="text-[12px] text-[#57554E] leading-relaxed">{lane.missingSummary}</p>
                <p className="text-[11px] font-mono text-[#57554E]">{lane.dataQualityNote}</p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E5E3DC]">
                {lane.status === 'STRONG' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#217045]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready for synthesis
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-[#57554E]">
                    {lane.dateStart ? `${lane.dateStart} → ${lane.dateEnd}` : 'No dates yet'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (lane.collectionCategory === 'social') onOpenSocial('linkedin');
                    else onOpenUpload(lane.collectionCategory);
                  }}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#111113] hover:text-[#5B6BE1] transition-colors"
                >
                  <Upload className="w-3 h-3" /> Add data
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

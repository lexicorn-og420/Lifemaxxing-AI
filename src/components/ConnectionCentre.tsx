import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileArchive,
  Heart,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { ReviewMode } from '../types/review';
import { GoogleSuitePanel } from './GoogleSuitePanel';
import type { UploadCategory } from './UniversalUploadModal';
import type { SocialExportPlatform } from './SocialImportHistoryPanel';

interface SocialConn {
  id: number;
  platform: string;
  accountName: string;
  accountHandle: string | null;
  status: string;
  postsCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
  coverageStart: string | null;
  coverageEnd: string | null;
}

interface SyncLogRow {
  id: number;
  platform: string;
  syncType: string;
  status: string;
  recordsFetched: number;
  message: string | null;
  startedAt: string;
}

interface StagedPlatform {
  platform: string;
  name: string;
  category: string;
  status: string;
  note: string;
}

interface SocialOverviewChip {
  platform: SocialExportPlatform;
  name: string;
  required: boolean;
  totalRecords: number;
  isComplete: boolean;
  color: string;
}

interface ConnectionCentreProps {
  mode: ReviewMode;
  year: number;
  userEmail?: string | null;
  onOpenUpload: (category: UploadCategory, platform?: string) => void;
  onOpenSocial: (platform: SocialExportPlatform) => void;
  onOpenTransactions: () => void;
  onRunAnalysis: () => void;
  analyzing?: boolean;
  refreshSignal?: number;
  onDataChanged?: () => void;
}

export const ConnectionCentre: React.FC<ConnectionCentreProps> = ({
  mode,
  year,
  userEmail,
  onOpenUpload,
  onOpenSocial,
  onOpenTransactions,
  onRunAnalysis,
  analyzing = false,
  refreshSignal = 0,
  onDataChanged,
}) => {
  const [syncLogs, setSyncLogs] = useState<SyncLogRow[]>([]);
  const [socialChips, setSocialChips] = useState<SocialOverviewChip[]>([]);
  const [mandatoryReady, setMandatoryReady] = useState({ done: 0, total: 2 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [connRes, ovRes] = await Promise.all([
        authFetch('/api/connections'),
        authFetch('/api/social-imports/overview'),
      ]);
      if (connRes.ok) {
        const data = (await connRes.json()) as {
          connections: SocialConn[];
          syncLogs: SyncLogRow[];
          stagedPlatforms: StagedPlatform[];
        };
        setSyncLogs(data.syncLogs || []);
      }
      if (ovRes.ok) {
        const ov = (await ovRes.json()) as {
          platforms?: SocialOverviewChip[];
          mandatoryComplete?: number;
          mandatoryTotal?: number;
        };
        setSocialChips(ov.platforms || []);
        setMandatoryReady({
          done: ov.mandatoryComplete || 0,
          total: ov.mandatoryTotal || 2,
        });
      }
    } catch {
      // ignore initial unauth
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, refreshSignal]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
            Google Suite &amp; Exports · {year}
          </p>
          <h2 className="text-[24px] font-bold text-[#111113] tracking-tight">
            Connect Google services or drop exports. Build your honest year.
          </h2>
          <p className="text-[14px] text-[#57554E] mt-1">
            Authorize Google Drive, Tasks, Calendar, Photos, and Gmail per card, then add financial statements, LinkedIn/Instagram archives, and notes.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunAnalysis}
          disabled={analyzing}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {analyzing ? 'Synthesizing year...' : 'Generate Year Review'}
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[13px]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="ml-auto text-[11px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Guided 3-Step Outcome Flow */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            step: 'Step 1',
            title: 'Connect or Upload Data',
            desc: 'Authorize any Google card or drop exports below.',
            status: 'Active',
            active: true,
          },
          {
            step: 'Step 2',
            title: 'Generate AI Review',
            desc: 'Gemini synthesizes timeline, turning points & gaps.',
            status: analyzing ? 'Running...' : 'Next',
            active: false,
          },
          {
            step: 'Step 3',
            title: 'Build Next-Year Plan',
            desc: 'Challenge conclusions & lock quarterly milestones.',
            status: 'Outcome',
            active: false,
          },
        ].map((item) => (
          <div
            key={item.step}
            className={`rounded-xl border p-4 flex items-start justify-between gap-3 ${
              item.active
                ? 'bg-white border-[#111113] shadow-xs'
                : 'bg-[#FAF9F6] border-[#E5E3DC]'
            }`}
          >
            <div className="space-y-0.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#57554E]">
                {item.step}
              </p>
              <p className="text-[13.5px] font-bold text-[#111113]">{item.title}</p>
              <p className="text-[12px] text-[#57554E]">{item.desc}</p>
            </div>
            <span
              className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded shrink-0 border ${
                item.active
                  ? 'bg-[#111113] text-white border-[#111113]'
                  : 'bg-white text-[#57554E] border-[#E5E3DC]'
              }`}
            >
              {item.status}
            </span>
          </div>
        ))}
      </div>

      {/* Per-card Google Suite Authorization (Drive, Tasks, Calendar, Photos Picker + Takeout, Gmail) */}
      <GoogleSuitePanel
        key={`${userEmail || 'anon'}-${year}`}
        year={year}
        userEmail={userEmail}
        onDataChanged={() => {
          loadAll();
          onDataChanged?.();
        }}
      />

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-[#57554E] text-[14px]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your import hub...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* A. Financial — Imported Files Only */}
          <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#111113]">
                  <span className="w-8 h-8 rounded-lg bg-[#2F9E62]/10 flex items-center justify-center">
                    <Wallet className="w-4 h-4 text-[#2F9E62]" />
                  </span>
                  A. Financial
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#2F9E62]/10 text-[#217045] border border-[#2F9E62]/20">
                  Imported Files Only
                </span>
              </div>
              <p className="text-[13px] text-[#57554E] leading-relaxed">
                Upload bank statements, credit card ledgers, UPI history, investment/CAS exports, loans, invoices, or receipt photos (PDF, CSV, XLSX, ZIP, JPG, PNG).
              </p>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-[12px] text-[#57554E] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#2F9E62] shrink-0" />
                No Account Aggregators, no banking passwords, no OTP collection.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#E5E3DC]">
              <button
                type="button"
                onClick={() => onOpenUpload('financial', 'bank_statement')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-medium hover:bg-[#27272A]"
              >
                <Upload className="w-3.5 h-3.5" /> Upload statements
              </button>
              <button
                type="button"
                onClick={onOpenTransactions}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#E5E3DC] text-[#111113] text-[12px] font-medium hover:bg-[#F3F1EB]"
              >
                Review transactions <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* B. Social & Digital Identity — Dedicated Import History (LinkedIn + Instagram Mandatory) */}
          <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#111113]">
                  <span className="w-8 h-8 rounded-lg bg-[#8B5CF6]/10 flex items-center justify-center">
                    <FileArchive className="w-4 h-4 text-[#6D28D9]" />
                  </span>
                  B. Social &amp; Digital Identity
                </span>
                <span
                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                    mandatoryReady.done >= mandatoryReady.total
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-900 border-amber-200'
                  }`}
                >
                  Mandatory {mandatoryReady.done}/{mandatoryReady.total}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {socialChips.map((p) => (
                  <button
                    key={p.platform}
                    type="button"
                    onClick={() => onOpenSocial(p.platform)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      p.required && !p.isComplete
                        ? 'border-amber-300 bg-amber-50/40 hover:border-[#111113]'
                        : 'border-[#E5E3DC] bg-[#FAF9F6] hover:border-[#111113]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      {p.isComplete ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#2F9E62]" />
                      ) : p.required ? (
                        <span className="text-[9px] font-mono uppercase text-amber-900 font-semibold">
                          Req
                        </span>
                      ) : (
                        <span className="text-[9px] font-mono uppercase text-[#57554E]">Opt</span>
                      )}
                    </div>
                    <p className="text-[12px] font-semibold text-[#111113]">{p.name}</p>
                    <p className="text-[10px] font-mono text-[#57554E]">
                      {p.totalRecords > 0 ? `${p.totalRecords} records` : 'Import history'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E3DC]">
              <button
                type="button"
                onClick={() => onOpenSocial('linkedin')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-medium hover:bg-[#27272A] cursor-pointer"
              >
                Open Social Import History <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono text-[#57554E]">
                Official archives only
              </span>
            </div>
          </div>

          {/* C. Professional & Work — File Exports */}
          <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#111113]">
                  <span className="w-8 h-8 rounded-lg bg-[#3B82F6]/10 flex items-center justify-center">
                    <Briefcase className="w-4 h-4 text-[#1D4ED8]" />
                  </span>
                  C. Professional &amp; Work
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                  Exports Ready
                </span>
              </div>
              <p className="text-[13px] text-[#57554E] leading-relaxed">
                {mode === 'individual'
                  ? 'Upload calendar exports (.ics), project logs, task CSVs, or Google Takeout archives alongside your connected Google Drive, Tasks, Calendar, and Gmail above.'
                  : 'Upload sprint logs, ticket CSVs, team calendar exports (.ics), sales sheets, and delivery reports to trace outcomes and bottlenecks.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#E5E3DC]">
              <button
                type="button"
                onClick={() => onOpenUpload('professional', 'project_log')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-medium hover:bg-[#27272A] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Upload ICS / work logs
              </button>
              <span className="text-[11px] font-mono text-[#57554E]">
                Pairs with Google Suite above
              </span>
            </div>
          </div>

          {/* D. Personal Life & Experiences */}
          <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#111113]">
                  <span className="w-8 h-8 rounded-lg bg-[#F59E0B]/10 flex items-center justify-center">
                    <Heart className="w-4 h-4 text-[#B45309]" />
                  </span>
                  D. Personal Life &amp; Experiences
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#F59E0B]/10 text-[#B45309] border border-[#F59E0B]/25">
                  Private by default
                </span>
              </div>
              <p className="text-[13px] text-[#57554E] leading-relaxed">
                {mode === 'individual'
                  ? 'Add journals, voice note transcripts, activity/habit CSVs, travel itineraries, or photo metadata. Items marked private are excluded from shareable stories.'
                  : 'Add team retrospectives, 1:1 summaries, hiring logs, and culture surveys. Private records are redacted from board-ready exports.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#E5E3DC]">
              <button
                type="button"
                onClick={() => onOpenUpload('personal', mode === 'individual' ? 'journal' : 'retrospective')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-medium hover:bg-[#27272A]"
              >
                <Upload className="w-3.5 h-3.5" /> {mode === 'individual' ? 'Upload journal / activity' : 'Upload retros / notes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sync logs */}
      {syncLogs.length > 0 && (
        <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
          <h3 className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
            Recent sync activity
          </h3>
          <div className="divide-y divide-[#E5E3DC]">
            {syncLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="min-w-0">
                  <span className="font-semibold text-[#111113] capitalize">{log.platform.replace('_', ' ')}</span>
                  <span className="text-[#57554E]"> · {log.message || log.syncType}</span>
                </div>
                <span className="font-mono text-[11px] text-[#57554E] shrink-0">
                  {log.status} · {new Date(log.startedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Clear Outcome -> Next Step CTA */}
      <div className="rounded-2xl border border-[#111113]/15 bg-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#217045]">
            Outcome &amp; Next Step
          </p>
          <h3 className="text-[18px] font-bold text-[#111113]">
            Ready to turn your {year} records into a Next-Year Plan?
          </h3>
          <p className="text-[13px] text-[#57554E]">
            Mandatory social exports: {mandatoryReady.done}/{mandatoryReady.total} complete. Even partial data produces an honest review — gaps are labeled plainly, never invented.
          </p>
        </div>
        <button
          type="button"
          onClick={onRunAnalysis}
          disabled={analyzing}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-semibold hover:bg-[#27272A] disabled:opacity-60 cursor-pointer shrink-0"
        >
          {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {analyzing ? 'Generating Review...' : 'Generate AI Review & Plan'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

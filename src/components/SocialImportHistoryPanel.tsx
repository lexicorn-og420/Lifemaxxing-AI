import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileArchive,
  FileCheck2,
  Heart,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  filterArchiveInBrowser,
  formatArchiveBytes,
  readApiJson,
  type ArchiveFilterStats,
} from '../lib/smartArchiveFilter';
import { LinkedInImportPanel } from './LinkedInImportPanel';

export type SocialExportPlatform =
  | 'linkedin'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'threads'
  | 'x';

interface PlatformOverviewItem {
  platform: SocialExportPlatform;
  name: string;
  required: boolean;
  acceptedFormats: string[];
  exportGuideSteps: string[];
  keyFiles: string[];
  laneNote: string;
  color: string;
  totalRecords: number;
  filesCount: number;
  failedFiles: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  hasAnalysis: boolean;
  isComplete: boolean;
}

interface SocialHubOverview {
  platforms: PlatformOverviewItem[];
  mandatoryTotal: number;
  mandatoryComplete: number;
  missingMandatoryPlatforms: SocialExportPlatform[];
  totalSocialRecords: number;
  totalSocialFiles: number;
}

interface PlatformFileSummary {
  id: number;
  fileName: string;
  fileSizeBytes: number;
  status: string;
  recordCount: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  errorMessage: string | null;
  previewExcerpt: string | null;
  canRetry: boolean;
  extractedSummary?: {
    byCategory?: Record<string, number>;
    duplicatesSkipped?: number;
    processedFiles?: string[];
    unsupportedFiles?: string[];
    missingCategories?: string[];
  } | null;
  createdAt: string;
}

interface PlatformRecord {
  id: number;
  eventDate: string;
  eventTimestamp: string | null;
  category: string;
  title: string;
  description: string;
  evidenceRef: string;
  evidenceQuote: string | null;
  originType: string;
  sourceFilename: string;
  publicUrl: string | null;
  privacyClassification: string;
}

interface PlatformAnalysis {
  generatedAt: string;
  year: number;
  platform: SocialExportPlatform;
  totalRecordsAnalyzed: number;
  originLabel: string;
  summary: {
    headline: string;
    narrative: string;
    verifiedFacts: string[];
    interpretations: string[];
    coverageHonestyNote: string;
  };
  activityBreakdown: {
    totalPosts: number;
    totalComments: number;
    totalReactions: number;
    peakPeriod: string;
    cadenceNote: string;
  };
  recurringThemes: {
    theme: string;
    detail: string;
    confidence: 'strong' | 'weak' | 'guess';
    evidenceRefs: string[];
  }[];
  notablePatterns: {
    observation: string;
    confidence: 'strong' | 'weak' | 'guess';
    evidenceRefs: string[];
  }[];
  recommendations: {
    priority: 'high' | 'medium' | 'low';
    action: string;
    rationale: string;
    groundedIn: string;
  }[];
}

interface PlatformSummaryPayload {
  platform: Exclude<SocialExportPlatform, 'linkedin'>;
  meta: PlatformOverviewItem;
  files: PlatformFileSummary[];
  totalRecords: number;
  duplicatesSkippedTotal: number;
  countsByCategory: Record<string, number>;
  missingCategories: string[];
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  records: PlatformRecord[];
  analysis: PlatformAnalysis | null;
}

interface SocialImportHistoryPanelProps {
  year: number;
  initialPlatform?: SocialExportPlatform;
  onDataChanged?: () => void;
}

const CAT_LABELS: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  profile: { label: 'Profile', icon: UserCheck },
  posts: { label: 'Posts', icon: FileCheck2 },
  comments: { label: 'Comments & Replies', icon: MessageSquare },
  reactions: { label: 'Likes / Watch History', icon: Heart },
  connections: { label: 'Connections', icon: Users },
  activity: { label: 'Activity / Searches', icon: Activity },
  milestones: { label: 'Milestones', icon: Sparkles },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SocialImportHistoryPanel: React.FC<SocialImportHistoryPanelProps> = ({
  year,
  initialPlatform = 'linkedin',
  onDataChanged,
}) => {
  const [overview, setOverview] = useState<SocialHubOverview | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<SocialExportPlatform>(initialPlatform);
  const [summary, setSummary] = useState<PlatformSummaryPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingPlatform, setLoadingPlatform] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [filterSummary, setFilterSummary] = useState<ArchiveFilterStats | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'overview' | 'records' | 'report'>('overview');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [showGuide, setShowGuide] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busyFileId, setBusyFileId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedPlatform(initialPlatform);
  }, [initialPlatform]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await authFetch('/api/social-imports/overview');
      const data = await readApiJson<SocialHubOverview & { error?: string }>(
        res,
        'Could not load social import status.'
      );
      if (!res.ok) throw new Error(data.error || 'Could not load social import status.');
      setOverview(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load social import overview.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadPlatformSummary = useCallback(async (platform: SocialExportPlatform) => {
    if (platform === 'linkedin') return;
    setLoadingPlatform(true);
    setErrorMsg(null);
    setSummary(null);
    try {
      const res = await authFetch(`/api/social-imports/${platform}/summary`);
      const data = await readApiJson<PlatformSummaryPayload & { error?: string }>(
        res,
        `Could not load ${platform} summary.`
      );
      if (!res.ok) throw new Error(data.error || `Could not load ${platform} summary.`);
      setSummary(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load platform summary.');
    } finally {
      setLoadingPlatform(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setSubTab('overview');
    setCatFilter('all');
    setShowGuide(false);
    setConfirmClear(false);
    setStatusNote(null);
    setErrorMsg(null);
    setFilterSummary(null);
    if (selectedPlatform !== 'linkedin') {
      loadPlatformSummary(selectedPlatform);
    }
  }, [selectedPlatform, loadPlatformSummary]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    if (selectedPlatform === 'linkedin') return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setUploadStage('Preparing files...');
    setFilterSummary(null);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const preparedFiles: File[] = [];
      let combinedOriginalBytes = 0;
      let combinedFilteredBytes = 0;
      let combinedKept = 0;
      let combinedSkippedMedia = 0;
      let combinedSkippedOther = 0;
      let combinedScanned = 0;
      let anyFiltered = false;
      const samples: string[] = [];

      for (const f of files) {
        const result = await filterArchiveInBrowser(f, selectedPlatform, (msg) => {
          setUploadStage(msg);
        });
        preparedFiles.push(result.file);
        combinedOriginalBytes += result.stats.originalSizeBytes;
        combinedFilteredBytes += result.stats.filteredSizeBytes;
        combinedKept += result.stats.keptCount;
        combinedSkippedMedia += result.stats.skippedMediaCount;
        combinedSkippedOther += result.stats.skippedOtherCount;
        combinedScanned += result.stats.totalEntriesScanned;
        if (result.stats.wasFiltered) anyFiltered = true;
        for (const s of result.stats.keptSamples) {
          if (samples.length < 6 && !samples.includes(s)) samples.push(s);
        }
      }

      if (anyFiltered) {
        setFilterSummary({
          originalFileName: files.length === 1 ? files[0].name : `${files.length} archives`,
          originalSizeBytes: combinedOriginalBytes,
          filteredSizeBytes: combinedFilteredBytes,
          totalEntriesScanned: combinedScanned,
          keptCount: combinedKept,
          skippedMediaCount: combinedSkippedMedia,
          skippedOtherCount: combinedSkippedOther,
          keptSamples: samples,
          wasFiltered: true,
        });
      }

      setUploadStage(
        `Uploading ${formatArchiveBytes(combinedFilteredBytes)} of relevant data to server...`
      );

      const formData = new FormData();
      formData.append('mode', 'individual');
      formData.append('year', String(year));
      preparedFiles.forEach((f) => formData.append('files', f));

      const res = await authFetch(`/api/social-imports/${selectedPlatform}/import`, {
        method: 'POST',
        body: formData,
      });
      const json = await readApiJson<{
        error?: string;
        outcomes?: {
          fileName: string;
          status: string;
          recordsExtracted: number;
          duplicatesSkipped: number;
          errorMessage?: string;
        }[];
        summary?: PlatformSummaryPayload;
        overview?: SocialHubOverview;
      }>(res, 'Import failed.');
      if (!res.ok) throw new Error(json.error || 'Import failed.');
      if (json.summary) setSummary(json.summary);
      if (json.overview) setOverview(json.overview);

      const outcomes = json.outcomes || [];
      const extracted = outcomes.reduce((s, o) => s + o.recordsExtracted, 0);
      const dups = outcomes.reduce((s, o) => s + o.duplicatesSkipped, 0);
      const failed = outcomes.filter((o) => o.status === 'failed');

      if (extracted > 0 || dups > 0) {
        const filterDetail = anyFiltered
          ? ` (filtered ${formatArchiveBytes(combinedOriginalBytes)} → ${formatArchiveBytes(combinedFilteredBytes)}, skipped ${combinedSkippedMedia.toLocaleString()} media files)`
          : '';
        setStatusNote(
          `Processed ${outcomes.length} file(s): ${extracted} new record(s) imported, ${dups} duplicate(s) skipped${filterDetail}.`
        );
      }
      if (failed.length > 0) {
        setErrorMsg(failed.map((f) => `${f.fileName}: ${f.errorMessage || 'Failed'}`).join(' · '));
      }
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload archive.');
    } finally {
      setUploading(false);
      setUploadStage(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAnalyzePlatform = async () => {
    if (selectedPlatform === 'linkedin') return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/social-imports/${selectedPlatform}/analyze`, {
        method: 'POST',
        body: JSON.stringify({ year }),
      });
      const json = await readApiJson<{ error?: string; analysis?: PlatformAnalysis }>(
        res,
        'Analysis failed.'
      );
      if (!res.ok) throw new Error(json.error || 'Analysis failed.');
      await loadPlatformSummary(selectedPlatform);
      await loadOverview();
      setSubTab('report');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate report.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRetryFile = async (fileId: number) => {
    setBusyFileId(fileId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/uploads/${fileId}/retry`, { method: 'POST' });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Retry failed.');
      await Promise.all([loadPlatformSummary(selectedPlatform), loadOverview()]);
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteFile = async (fileId: number) => {
    setBusyFileId(fileId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/uploads/${fileId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      await Promise.all([loadPlatformSummary(selectedPlatform), loadOverview()]);
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete import.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleClearPlatform = async () => {
    if (selectedPlatform === 'linkedin') return;
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/social-imports/${selectedPlatform}/data`, { method: 'DELETE' });
      const json = (await res.json()) as { error?: string; overview?: SocialHubOverview };
      if (!res.ok) throw new Error(json.error || 'Could not clear records.');
      if (json.overview) setOverview(json.overview);
      setConfirmClear(false);
      await loadPlatformSummary(selectedPlatform);
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not clear platform data.');
    }
  };

  const activeMeta = overview?.platforms.find((p) => p.platform === selectedPlatform);
  const filteredRecords = (summary?.records || []).filter((r) =>
    catFilter === 'all' ? true : r.category === catFilter
  );

  return (
    <div className="space-y-6">
      {/* Header & Mandatory Progress Bar */}
      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Social Import History · Export Archives Only
            </p>
            <h2 className="text-[24px] font-bold text-[#111113] tracking-tight mt-0.5">
              Import your social history
            </h2>
            <p className="text-[13px] text-[#57554E] mt-1">
              Upload official data exports for LinkedIn, Instagram, Facebook, YouTube, Threads, and X. Zero passwords, zero OAuth logins, zero scraping.
            </p>
          </div>

          {overview && (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#57554E]">
                  Mandatory Exports
                </p>
                <p className="text-[15px] font-bold text-[#111113] tabular-nums">
                  {overview.mandatoryComplete} / {overview.mandatoryTotal} Ready
                </p>
              </div>
              {overview.mandatoryComplete === overview.mandatoryTotal ? (
                <CheckCircle2 className="w-5 h-5 text-[#2F9E62]" />
              ) : (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                  Required
                </span>
              )}
            </div>
          )}
        </div>

        {/* Mandatory Checklist Callout */}
        {overview && overview.missingMandatoryPlatforms.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[12px]">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Mandatory for MVP review:</strong> Import both{' '}
                <strong>LinkedIn</strong> and <strong>Instagram</strong> exports to unlock full public-vs-private insights. Missing:{' '}
                <span className="font-mono font-semibold">
                  {overview.missingMandatoryPlatforms.map((p) => (p === 'linkedin' ? 'LinkedIn' : 'Instagram')).join(', ')}
                </span>
                .
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPlatform(overview.missingMandatoryPlatforms[0])}
              className="px-3 py-1 rounded-full bg-amber-900 text-white text-[11px] font-semibold hover:bg-amber-950 cursor-pointer"
            >
              Import {overview.missingMandatoryPlatforms[0] === 'linkedin' ? 'LinkedIn' : 'Instagram'} now
            </button>
          </div>
        )}

        {/* Platform Selector Grid */}
        {loadingOverview ? (
          <div className="py-6 flex items-center justify-center gap-2 text-[13px] text-[#57554E]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading social platforms...
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {overview?.platforms.map((p) => {
              const active = selectedPlatform === p.platform;
              return (
                <button
                  key={p.platform}
                  type="button"
                  onClick={() => setSelectedPlatform(p.platform)}
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                    active
                      ? 'bg-[#111113] text-white border-[#111113] shadow-sm'
                      : 'bg-[#FAF9F6] text-[#111113] border-[#E5E3DC] hover:border-[#111113]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: active ? '#7BA453' : p.color }}
                    />
                    {p.isComplete ? (
                      <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-400' : 'text-[#2F9E62]'}`} />
                    ) : p.required ? (
                      <span
                        className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-semibold ${
                          active
                            ? 'bg-amber-400/20 text-amber-200'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        Mandatory
                      </span>
                    ) : (
                      <span
                        className={`text-[9px] font-mono uppercase ${
                          active ? 'text-white/60' : 'text-[#57554E]'
                        }`}
                      >
                        Optional
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold leading-tight">{p.name}</p>
                    <p className={`text-[11px] font-mono mt-0.5 ${active ? 'text-white/75' : 'text-[#57554E]'}`}>
                      {p.totalRecords > 0 ? `${p.totalRecords} records` : 'Not imported'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Platform Workspace */}
      {selectedPlatform === 'linkedin' ? (
        <LinkedInImportPanel
          mode="individual"
          year={year}
          onDataChanged={() => {
            loadOverview();
            onDataChanged?.();
          }}
        />
      ) : (
        <div className="space-y-6">
          {/* Header & Actions */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: activeMeta?.color || '#111113' }}
                />
                <h3 className="text-[21px] font-bold text-[#111113]">
                  Import {activeMeta?.name || selectedPlatform} History
                </h3>
                {activeMeta?.required && (
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                    Mandatory
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[#57554E] mt-1">
                {activeMeta?.laneNote} · Accepted: {(activeMeta?.acceptedFormats || []).join(', ')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {summary && summary.totalRecords > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleAnalyzePlatform}
                    disabled={analyzing}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-semibold hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
                  >
                    {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {analyzing ? 'Analyzing...' : summary.analysis ? 'Refresh AI Report' : 'Generate AI Report'}
                  </button>
                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-full border border-[#E5E3DC] bg-white text-[12px] text-[#57554E] hover:text-red-700 hover:border-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 border border-red-200 text-[11px]">
                      <span className="text-red-800 font-medium">Delete all {activeMeta?.name}?</span>
                      <button
                        type="button"
                        onClick={handleClearPlatform}
                        className="font-bold text-red-700 underline cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="text-[#57554E] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {statusNote && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> <span>{statusNote}</span>
            </div>
          )}
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[13px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{errorMsg}</span>
            </div>
          )}

          {/* Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) handleUploadFiles(e.dataTransfer.files);
            }}
            className={`bg-white border-2 border-dashed rounded-2xl p-8 text-center transition-colors ${
              dragActive ? 'border-[#111113] bg-[#F3F1EB]' : 'border-[#CBC7BC]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={
                selectedPlatform === 'x'
                  ? '.zip,.json,.js,.csv,.html,.htm,.pdf'
                  : '.zip,.json,.csv,.html,.htm,.pdf'
              }
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleUploadFiles(e.target.files);
              }}
            />
            <div className="max-w-lg mx-auto space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] mx-auto flex items-center justify-center">
                {uploading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#111113]" />
                ) : (
                  <FileArchive className="w-5 h-5 text-[#111113]" />
                )}
              </div>
              <div>
                <p className="text-[15px] font-bold text-[#111113]">
                  {uploading
                    ? uploadStage || `Parsing ${activeMeta?.name} export securely...`
                    : `Drop your ${activeMeta?.name} export archive here`}
                </p>
                <p className="text-[12px] text-[#57554E] mt-1">
                  Supports {(activeMeta?.acceptedFormats || []).join(', ')} — including large 1 GB+ ZIP exports. Photos, videos &amp; binaries are stripped locally in your browser before upload so only relevant activity data is sent.
                </p>
                {filterSummary && (
                  <p className="mt-2 inline-flex flex-wrap items-center justify-center gap-1.5 rounded-lg border border-[#C8F169] bg-[#ECFCCB] px-3 py-1.5 text-[11px] font-medium text-[#365314]">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    Local filter: {formatArchiveBytes(filterSummary.originalSizeBytes)} →{' '}
                    {formatArchiveBytes(filterSummary.filteredSizeBytes)} ({filterSummary.keptCount} data file{filterSummary.keptCount === 1 ? '' : 's'} kept,{' '}
                    {filterSummary.skippedMediaCount.toLocaleString()} media file{filterSummary.skippedMediaCount === 1 ? '' : 's'} skipped)
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-semibold hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-4 h-4" /> Select {activeMeta?.name} files
              </button>
              <div className="pt-1 flex items-center justify-center gap-4 text-[11px] font-mono text-[#57554E]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#2F9E62]" /> No sign-in required
                </span>
                <button
                  type="button"
                  onClick={() => setShowGuide((g) => !g)}
                  className="inline-flex items-center gap-1 text-[#111113] hover:underline cursor-pointer"
                >
                  How to download export {showGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {showGuide && activeMeta && (
              <div className="mt-5 pt-4 border-t border-[#E5E3DC] max-w-2xl mx-auto text-left space-y-2">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
                  Official {activeMeta.name} Export Steps
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[13px] text-[#111113]">
                  {activeMeta.exportGuideSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <p className="text-[11px] font-mono text-[#57554E] pt-1">
                  Key files detected automatically: {activeMeta.keyFiles.join(', ')}
                </p>
              </div>
            )}
          </div>

          {loadingPlatform ? (
            <div className="py-10 flex items-center justify-center gap-2 text-[#57554E] text-[13px]">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading {activeMeta?.name} history...
            </div>
          ) : summary ? (
            <>
              {/* Sub Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3F1EB] border border-[#E5E3DC] w-fit">
                {[
                  { id: 'overview', label: `Overview & Files (${summary.files.length})` },
                  { id: 'records', label: `Evidence Records (${summary.totalRecords})` },
                  { id: 'report', label: summary.analysis ? 'AI Archive Report' : 'AI Report' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id as 'overview' | 'records' | 'report')}
                    className={`px-3.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                      subTab === t.id ? 'bg-[#111113] text-white' : 'text-[#57554E] hover:text-[#111113]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {subTab === 'overview' && (
                <div className="space-y-5">
                  {/* KPI row */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                      <p className="text-[10px] font-mono uppercase text-[#57554E]">Records Extracted</p>
                      <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-0.5">{summary.totalRecords}</p>
                    </div>
                    <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                      <p className="text-[10px] font-mono uppercase text-[#57554E]">Date Coverage</p>
                      <p className="text-[13px] font-bold text-[#111113] mt-1.5 font-mono">
                        {summary.dateRangeStart ? `${summary.dateRangeStart} → ${summary.dateRangeEnd}` : 'No records yet'}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                      <p className="text-[10px] font-mono uppercase text-[#57554E]">Duplicates Skipped</p>
                      <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-0.5">{summary.duplicatesSkippedTotal}</p>
                    </div>
                    <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                      <p className="text-[10px] font-mono uppercase text-[#57554E]">Data Origin</p>
                      <p className="text-[13px] font-bold text-[#217045] mt-1.5">Imported Archive</p>
                    </div>
                  </div>

                  {/* Category Counts */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                    {Object.entries(CAT_LABELS).map(([cat, meta]) => {
                      const Icon = meta.icon;
                      const count = summary.countsByCategory[cat] || 0;
                      return (
                        <div
                          key={cat}
                          className={`rounded-xl border p-3 ${
                            count > 0 ? 'bg-white border-[#E5E3DC]' : 'bg-[#FAF9F6] border-[#E5E3DC]/70 opacity-70'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#57554E] mb-1.5" />
                          <p className="text-[18px] font-bold text-[#111113] tabular-nums leading-none">{count}</p>
                          <p className="text-[11px] text-[#57554E] mt-1 leading-tight">{meta.label}</p>
                        </div>
                      );
                    })}
                  </div>

                  {/* File Import History */}
                  <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                    <h4 className="text-[13px] font-mono uppercase tracking-wider text-[#57554E]">
                      Import History ({summary.files.length})
                    </h4>
                    {summary.files.length === 0 ? (
                      <p className="text-[13px] text-[#57554E] py-4">
                        No {activeMeta?.name} exports uploaded yet. Drop a ZIP, JSON, CSV, HTML, or PDF above to get started.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E5E3DC]">
                        {summary.files.map((f) => (
                          <div key={f.id} className="py-3.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-[13px] font-bold text-[#111113] truncate">{f.fileName}</p>
                                <p className="text-[11px] font-mono text-[#57554E]">
                                  {formatBytes(f.fileSizeBytes)} · {f.recordCount} record(s)
                                  {f.dateRangeStart ? ` · ${f.dateRangeStart} → ${f.dateRangeEnd}` : ''}
                                  {` · ${new Date(f.createdAt).toLocaleString()}`}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                                    f.status === 'completed'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : f.status === 'partial'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-red-50 text-red-800 border-red-200'
                                  }`}
                                >
                                  {f.status}
                                </span>
                                {f.canRetry && (f.status === 'failed' || f.status === 'partial') && (
                                  <button
                                    type="button"
                                    disabled={busyFileId === f.id}
                                    onClick={() => handleRetryFile(f.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#E5E3DC] text-[11px] font-medium hover:border-[#111113] cursor-pointer"
                                  >
                                    <RefreshCw className={`w-3 h-3 ${busyFileId === f.id ? 'animate-spin' : ''}`} />
                                    Retry
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyFileId === f.id}
                                  onClick={() => handleDeleteFile(f.id)}
                                  className="p-1.5 rounded-full text-[#57554E] hover:text-red-700 cursor-pointer"
                                  title="Delete import and its records"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {f.errorMessage && (
                              <p className="text-[12px] text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5">
                                {f.errorMessage}
                              </p>
                            )}
                            {f.extractedSummary?.unsupportedFiles && f.extractedSummary.unsupportedFiles.length > 0 && (
                              <p className="text-[11px] font-mono text-[#57554E]">
                                Skipped / unsupported inside archive ({f.extractedSummary.unsupportedFiles.length}):{' '}
                                {f.extractedSummary.unsupportedFiles.slice(0, 5).join(', ')}
                                {f.extractedSummary.unsupportedFiles.length > 5 ? '...' : ''}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {subTab === 'records' && (
                <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['all', ...Object.keys(CAT_LABELS)].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCatFilter(cat)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize cursor-pointer ${
                          catFilter === cat
                            ? 'bg-[#111113] text-white'
                            : 'bg-[#FAF9F6] border border-[#E5E3DC] text-[#57554E] hover:text-[#111113]'
                        }`}
                      >
                        {cat === 'all' ? 'All' : CAT_LABELS[cat]?.label || cat}
                      </button>
                    ))}
                  </div>
                  {filteredRecords.length === 0 ? (
                    <p className="text-[13px] text-[#57554E] py-6 text-center">No records in this category yet.</p>
                  ) : (
                    <div className="divide-y divide-[#E5E3DC]">
                      {filteredRecords.slice(0, 100).map((r) => (
                        <div key={r.id} className="py-3 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-[#111113]">{r.title}</span>
                            <div className="flex items-center gap-2 text-[10px] font-mono">
                              <span className="px-1.5 py-0.5 rounded bg-[#FAF9F6] border border-[#E5E3DC] text-[#57554E] uppercase">
                                {r.category}
                              </span>
                              <span className="text-[#57554E]">{r.eventDate}</span>
                            </div>
                          </div>
                          {r.description && r.description !== r.title && (
                            <p className="text-[12px] text-[#57554E] leading-relaxed">{r.description}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#57554E]">
                            <span>Evidence: {r.evidenceRef}</span>
                            <span className="text-[#217045]">Origin: imported</span>
                            {r.privacyClassification === 'private' && (
                              <span className="text-amber-800">Private</span>
                            )}
                            {r.publicUrl && (
                              <a
                                href={r.publicUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#111113] hover:underline"
                              >
                                Source <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {subTab === 'report' && (
                <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-6">
                  {!summary.analysis ? (
                    <div className="text-center py-8 space-y-3">
                      <Sparkles className="w-6 h-6 text-[#5B6BE1] mx-auto" />
                      <p className="text-[15px] font-bold text-[#111113]">
                        No {activeMeta?.name} AI report generated yet
                      </p>
                      <p className="text-[13px] text-[#57554E] max-w-md mx-auto">
                        Generate an evidence-grounded summary separating verified archive facts from AI interpretations.
                      </p>
                      <button
                        type="button"
                        disabled={analyzing || summary.totalRecords === 0}
                        onClick={handleAnalyzePlatform}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        Generate {activeMeta?.name} Report
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2 border-b border-[#E5E3DC] pb-4">
                        <p className="text-[11px] font-mono uppercase text-[#57554E]">
                          {summary.analysis.originLabel} · {summary.analysis.totalRecordsAnalyzed} records
                        </p>
                        <h4 className="text-[22px] font-bold text-[#111113]">{summary.analysis.summary.headline}</h4>
                        <p className="text-[14px] text-[#57554E] leading-relaxed">{summary.analysis.summary.narrative}</p>
                        <p className="text-[12px] font-mono text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Coverage note: {summary.analysis.summary.coverageHonestyNote}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                          <p className="text-[11px] font-mono uppercase font-semibold text-emerald-900">
                            Verified Facts (from uploaded files)
                          </p>
                          <ul className="space-y-1.5 text-[13px] text-emerald-950">
                            {summary.analysis.summary.verifiedFacts.map((fact, idx) => (
                              <li key={idx}>• {fact}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-2">
                          <p className="text-[11px] font-mono uppercase font-semibold text-[#5B6BE1]">
                            AI Interpretations (clearly separated)
                          </p>
                          <ul className="space-y-1.5 text-[13px] text-[#111113]">
                            {summary.analysis.summary.interpretations.map((note, idx) => (
                              <li key={idx}>• {note}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {summary.analysis.recurringThemes.length > 0 && (
                        <div className="space-y-2.5">
                          <h5 className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
                            Recurring Themes
                          </h5>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {summary.analysis.recurringThemes.map((t, i) => (
                              <div key={i} className="p-4 rounded-xl border border-[#E5E3DC] space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[14px] font-bold text-[#111113]">{t.theme}</span>
                                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#FAF9F6] border border-[#E5E3DC] text-[#57554E]">
                                    {t.confidence}
                                  </span>
                                </div>
                                <p className="text-[12px] text-[#57554E]">{t.detail}</p>
                                <p className="text-[10px] font-mono text-[#57554E]">
                                  Refs: {t.evidenceRefs.slice(0, 3).join(', ')}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {summary.analysis.recommendations.length > 0 && (
                        <div className="space-y-2.5">
                          <h5 className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
                            Recommendations
                          </h5>
                          <div className="space-y-2">
                            {summary.analysis.recommendations.map((rec, i) => (
                              <div key={i} className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[13px] font-bold text-[#111113]">{rec.action}</span>
                                  <span className="text-[10px] font-mono uppercase text-[#57554E]">{rec.priority}</span>
                                </div>
                                <p className="text-[12px] text-[#57554E]">{rec.rationale}</p>
                                <p className="text-[11px] font-mono text-[#57554E]">Grounded in: {rec.groundedIn}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
};

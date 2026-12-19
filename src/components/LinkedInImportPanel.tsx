import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileArchive,
  FileCheck2,
  GraduationCap,
  Heart,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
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
import { ReviewMode } from '../types/review';

type LinkedInCat =
  | 'profile'
  | 'employment'
  | 'education'
  | 'posts'
  | 'comments'
  | 'reactions'
  | 'connections'
  | 'milestones';

interface LinkedInFileSummary {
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
    byCategory?: Partial<Record<LinkedInCat, number>>;
    duplicatesSkipped?: number;
    processedFiles?: string[];
    unsupportedFiles?: string[];
    missingCategories?: LinkedInCat[];
  } | null;
  createdAt: string;
}

interface LinkedInRecord {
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

interface LinkedInAnalysis {
  generatedAt: string;
  year: number;
  totalRecordsAnalyzed: number;
  originLabel: string;
  professionalYearSummary: {
    headline: string;
    narrative: string;
    verifiedFacts: string[];
    interpretations: string[];
    coverageHonestyNote: string;
  };
  careerTimeline: {
    date: string;
    title: string;
    organization?: string;
    detail: string;
    evidenceRef: string;
    isVerified: boolean;
  }[];
  publishingActivityReport: {
    totalPosts: number;
    totalComments: number;
    totalReactions: number;
    peakPeriod: string;
    cadenceSummary: string;
    monthlyCounts: { month: string; posts: number; comments: number }[];
  };
  professionalMilestones: {
    date: string;
    title: string;
    category: string;
    evidenceQuote: string;
    evidenceRef: string;
  }[];
  recurringContentThemes: {
    theme: string;
    summary: string;
    evidenceRefs: string[];
    confidence: 'strong' | 'weak' | 'guess';
  }[];
  positioningChanges: {
    period: string;
    beforeSignal: string;
    afterSignal: string;
    interpretation: string;
    evidenceRefs: string[];
  }[];
  evidenceBasedGrowthObservations: {
    observation: string;
    confidence: 'strong' | 'weak' | 'guess';
    evidenceRefs: string[];
  }[];
  opportunitiesAndRecommendations: {
    priority: 'high' | 'medium' | 'low';
    action: string;
    rationale: string;
    groundedIn: string;
  }[];
}

interface LinkedInSummaryPayload {
  files: LinkedInFileSummary[];
  totalRecords: number;
  importedCount: number;
  apiCount: number;
  duplicatesSkippedTotal: number;
  countsByCategory: Record<LinkedInCat, number>;
  missingCategories: LinkedInCat[];
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  records: LinkedInRecord[];
  analysis: LinkedInAnalysis | null;
}

interface LinkedInImportPanelProps {
  mode: ReviewMode;
  year: number;
  onDataChanged?: () => void;
}

const CAT_META: Record<LinkedInCat, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  profile: { label: 'Profile', icon: UserCheck },
  employment: { label: 'Employment', icon: Briefcase },
  education: { label: 'Education', icon: GraduationCap },
  posts: { label: 'Posts', icon: FileCheck2 },
  comments: { label: 'Comments', icon: MessageSquare },
  reactions: { label: 'Reactions', icon: Heart },
  connections: { label: 'Connections', icon: Users },
  milestones: { label: 'Milestones', icon: Award },
};

export const LinkedInImportPanel: React.FC<LinkedInImportPanelProps> = ({
  mode,
  year,
  onDataChanged,
}) => {
  const [summary, setSummary] = useState<LinkedInSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [filterSummary, setFilterSummary] = useState<ArchiveFilterStats | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastImportNote, setLastImportNote] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'records' | 'report'>('overview');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [showGuide, setShowGuide] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [busyFileId, setBusyFileId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/linkedin/summary');
      const data = (await res.json()) as LinkedInSummaryPayload & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load LinkedIn import summary.');
      setSummary(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load LinkedIn records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    setUploadStage('Preparing files...');
    setFilterSummary(null);
    setErrorMsg(null);
    setLastImportNote(null);

    try {
      const preparedFiles: File[] = [];
      let combinedOriginalBytes = 0;
      let combinedFilteredBytes = 0;
      let combinedKept = 0;
      let combinedSkippedMedia = 0;
      let combinedSkippedOther = 0;
      let combinedScanned = 0;
      let anyFiltered = false;

      for (const f of files) {
        const result = await filterArchiveInBrowser(f, 'linkedin', (msg) => setUploadStage(msg));
        preparedFiles.push(result.file);
        combinedOriginalBytes += result.stats.originalSizeBytes;
        combinedFilteredBytes += result.stats.filteredSizeBytes;
        combinedKept += result.stats.keptCount;
        combinedSkippedMedia += result.stats.skippedMediaCount;
        combinedSkippedOther += result.stats.skippedOtherCount;
        combinedScanned += result.stats.totalEntriesScanned;
        if (result.stats.wasFiltered) anyFiltered = true;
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
          keptSamples: [],
          wasFiltered: true,
        });
      }

      setUploadStage(`Uploading ${formatArchiveBytes(combinedFilteredBytes)} of relevant data...`);

      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('year', String(year));
      preparedFiles.forEach((f) => formData.append('files', f));

      const res = await authFetch('/api/linkedin/import', {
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
        summary?: LinkedInSummaryPayload;
      }>(res, 'LinkedIn import failed.');
      if (!res.ok) throw new Error(json.error || 'LinkedIn import failed.');

      if (json.summary) setSummary(json.summary);
      const outcomes = json.outcomes || [];
      const extracted = outcomes.reduce((s, o) => s + o.recordsExtracted, 0);
      const dups = outcomes.reduce((s, o) => s + o.duplicatesSkipped, 0);
      const failed = outcomes.filter((o) => o.status === 'failed');
      if (failed.length > 0) {
        setErrorMsg(failed.map((f) => `${f.fileName}: ${f.errorMessage || 'failed'}`).join(' · '));
      }
      const filterNote = anyFiltered
        ? ` (filtered ${formatArchiveBytes(combinedOriginalBytes)} → ${formatArchiveBytes(combinedFilteredBytes)}, skipped ${combinedSkippedMedia.toLocaleString()} media files)`
        : '';
      setLastImportNote(
        `Processed ${outcomes.length} file(s): ${extracted} new record(s) imported${dups ? `, ${dups} duplicate(s) skipped` : ''}${filterNote}.`
      );
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadStage(null);
    }
  };

  const handleGenerateReport = async () => {
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/linkedin/analyze', {
        method: 'POST',
        body: JSON.stringify({ year }),
      });
      const json = (await res.json()) as { error?: string; analysis?: LinkedInAnalysis };
      if (!res.ok) throw new Error(json.error || 'Could not generate LinkedIn analysis.');
      setSummary((prev) => (prev ? { ...prev, analysis: json.analysis || null } : prev));
      setActiveSubTab('report');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRetryFile = async (fileId: number) => {
    setBusyFileId(fileId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/uploads/${fileId}/retry`, { method: 'POST' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Retry failed.');
      await loadSummary();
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
      await loadSummary();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete file.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleClearAll = async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/linkedin/data', { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not clear LinkedIn data.');
      setConfirmClearAll(false);
      await loadSummary();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Clear failed.');
    }
  };

  const records = summary?.records || [];
  const filteredRecords = catFilter === 'all' ? records : records.filter((r) => r.category === catFilter);
  const analysis = summary?.analysis || null;
  const maxMonthlyPosts = Math.max(
    1,
    ...(analysis?.publishingActivityReport?.monthlyCounts?.map((m) => m.posts + m.comments) || [1])
  );

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#6D28D9]">
            <ShieldCheck className="w-3.5 h-3.5" /> Import LinkedIn History · Zero Passwords · No Scraping
          </div>
          <h2 className="text-[24px] font-bold text-[#111113] tracking-tight">
            Import LinkedIn History
          </h2>
          <p className="text-[14px] text-[#57554E] leading-relaxed">
            Upload your official LinkedIn data export ZIP, CSV files (<span className="font-mono text-[12px]">Profile</span>, <span className="font-mono text-[12px]">Positions</span>, <span className="font-mono text-[12px]">Shares</span>, <span className="font-mono text-[12px]">Comments</span>, <span className="font-mono text-[12px]">Connections</span>), JSON, HTML, or PDF profile export. Archives are safely validated against path traversal and ZIP bombs on the server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {summary && summary.totalRecords > 0 && (
            <button
              type="button"
              onClick={handleGenerateReport}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#5B6BE1] text-white text-[13px] font-medium hover:bg-[#4A59D1] disabled:opacity-60 transition-colors"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {analysis ? 'Regenerate AI report' : 'Generate LinkedIn AI report'}
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-60 transition-colors"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Upload export
          </button>
        </div>
      </div>

      {/* Secure dropzone */}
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
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
          dragActive ? 'border-[#5B6BE1] bg-[#5B6BE1]/5' : 'border-[#CBC7BC] bg-white hover:border-[#111113]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".zip,.csv,.json,.html,.htm,.pdf"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) handleUploadFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#8B5CF6]/10 border border-[#8B5CF6]/20 flex items-center justify-center shrink-0">
            {uploading ? (
              <Loader2 className="w-5 h-5 text-[#6D28D9] animate-spin" />
            ) : (
              <FileArchive className="w-5 h-5 text-[#6D28D9]" />
            )}
          </div>
          <div className="text-left">
            <p className="text-[14px] font-semibold text-[#111113]">
              {uploading
                ? uploadStage || 'Scanning archive & extracting LinkedIn records...'
                : 'Drop your LinkedIn export ZIP, CSV, JSON, HTML, or PDF here'}
            </p>
            <p className="text-[12px] text-[#57554E]">
              Large ZIP exports are filtered locally in your browser (media skipped) · Auto-detects profile, employment, education, posts, comments, reactions, connections &amp; milestones
            </p>
            {filterSummary && (
              <p className="mt-1 text-[11px] font-medium text-[#365314]">
                Local filter: {formatArchiveBytes(filterSummary.originalSizeBytes)} →{' '}
                {formatArchiveBytes(filterSummary.filteredSizeBytes)} ({filterSummary.keptCount} data files kept,{' '}
                {filterSummary.skippedMediaCount.toLocaleString()} media files skipped)
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible How-to Guide */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-[13px] font-medium text-[#111113] hover:bg-[#FAF9F6]"
        >
          <span>How to download your official LinkedIn data archive (takes ~2 minutes)</span>
          {showGuide ? <ChevronUp className="w-4 h-4 text-[#57554E]" /> : <ChevronDown className="w-4 h-4 text-[#57554E]" />}
        </button>
        {showGuide && (
          <div className="px-5 pb-4 pt-1 border-t border-[#E5E3DC] text-[13px] text-[#57554E] space-y-1.5">
            <p><strong className="text-[#111113]">1.</strong> Open LinkedIn → <em>Settings &amp; Privacy → Data privacy → Get a copy of your data</em>.</p>
            <p><strong className="text-[#111113]">2.</strong> Select <em>Download larger data archive</em> (or specific items like Profile, Positions, Shares, Comments, Connections) and request the ZIP.</p>
            <p><strong className="text-[#111113]">3.</strong> Alternatively, open your profile → <em>Resources → Save to PDF</em> and upload that PDF right here. We never ask for your password or session cookie.</p>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[13px]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{errorMsg}</span>
        </div>
      )}
      {lastImportNote && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> <span>{lastImportNote}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-[#57554E] text-[14px]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading LinkedIn archive status...
        </div>
      ) : summary ? (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-[11px] font-mono uppercase text-[#57554E]">Extracted records</p>
              <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-1">{summary.totalRecords}</p>
              <p className="text-[11px] font-mono text-[#57554E] mt-0.5">
                {summary.importedCount} imported · {summary.apiCount} API
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-[11px] font-mono uppercase text-[#57554E]">Files processed</p>
              <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-1">{summary.files.length}</p>
              <p className="text-[11px] font-mono text-[#57554E] mt-0.5">
                {summary.duplicatesSkippedTotal} duplicate(s) skipped
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-[11px] font-mono uppercase text-[#57554E]">Date range</p>
              <p className="text-[15px] font-bold text-[#111113] font-mono mt-2">
                {summary.dateRangeStart ? `${summary.dateRangeStart} → ${summary.dateRangeEnd || summary.dateRangeStart}` : '—'}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-[11px] font-mono uppercase text-[#57554E]">Missing categories</p>
              <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-1">
                {summary.missingCategories.length} / 8
              </p>
              <p className="text-[11px] text-[#57554E] truncate mt-0.5">
                {summary.missingCategories.length > 0 ? summary.missingCategories.join(', ') : 'All 8 present'}
              </p>
            </div>
          </div>

          {/* Sub-navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E3DC]">
            <div className="flex gap-1">
              {[
                { id: 'overview', label: 'Import Summary & Files' },
                { id: 'records', label: `Evidence Records (${summary.totalRecords})` },
                { id: 'report', label: analysis ? 'AI Career & Publishing Report' : 'AI Report (not generated)' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveSubTab(t.id as 'overview' | 'records' | 'report')}
                  className={`px-4 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                    activeSubTab === t.id
                      ? 'border-[#111113] text-[#111113]'
                      : 'border-transparent text-[#57554E] hover:text-[#111113]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {summary.totalRecords > 0 && (
              <div className="pb-2">
                {confirmClearAll ? (
                  <div className="inline-flex items-center gap-2 text-[12px]">
                    <span className="text-red-700 font-medium">Delete all LinkedIn records?</span>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="px-2.5 py-1 rounded bg-red-600 text-white font-medium hover:bg-red-700"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2.5 py-1 rounded border border-[#E5E3DC] text-[#57554E] hover:bg-[#F3F1EB]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#57554E] hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear all LinkedIn data
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Subtab: Overview */}
          {activeSubTab === 'overview' && (
            <div className="space-y-6">
              {/* Counts by category */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(Object.keys(CAT_META) as LinkedInCat[]).map((cat) => {
                  const meta = CAT_META[cat];
                  const Icon = meta.icon;
                  const count = summary.countsByCategory[cat] || 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCatFilter(cat);
                        setActiveSubTab('records');
                      }}
                      className={`text-left p-4 rounded-xl border transition-colors ${
                        count > 0
                          ? 'bg-white border-[#E5E3DC] hover:border-[#111113]'
                          : 'bg-[#FAF9F6] border-[#E5E3DC] opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <Icon className="w-4 h-4 text-[#6D28D9]" />
                        <span className="text-[10px] font-mono uppercase text-[#57554E]">
                          {count > 0 ? 'found' : 'missing'}
                        </span>
                      </div>
                      <p className="text-[20px] font-bold text-[#111113] tabular-nums">{count}</p>
                      <p className="text-[12px] text-[#57554E]">{meta.label}</p>
                    </button>
                  );
                })}
              </div>

              {/* Files table */}
              <div className="space-y-2.5">
                <h3 className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
                  Imported LinkedIn files
                </h3>
                {summary.files.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-white border border-[#E5E3DC] text-[13px] text-[#57554E]">
                    No LinkedIn exports uploaded yet. Drop a ZIP, CSV, JSON, HTML, or PDF file above to start.
                  </div>
                ) : (
                  summary.files.map((f) => (
                    <div key={f.id} className="p-4 rounded-xl bg-white border border-[#E5E3DC] space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#111113] truncate">{f.fileName}</p>
                          <p className="text-[11px] font-mono text-[#57554E] mt-0.5">
                            {f.recordCount} extracted · {f.extractedSummary?.duplicatesSkipped || 0} duplicates skipped
                            {f.dateRangeStart ? ` · ${f.dateRangeStart} → ${f.dateRangeEnd || f.dateRangeStart}` : ''}
                            {' · '}Imported Archive
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                              f.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : f.status === 'failed'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {f.status}
                          </span>
                          {f.status === 'failed' && f.canRetry && (
                            <button
                              type="button"
                              onClick={() => handleRetryFile(f.id)}
                              disabled={busyFileId === f.id}
                              className="p-1.5 rounded-lg border border-[#E5E3DC] hover:bg-[#F3F1EB]"
                              title="Retry import"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${busyFileId === f.id ? 'animate-spin' : ''}`} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(f.id)}
                            disabled={busyFileId === f.id}
                            className="p-1.5 rounded-lg border border-[#E5E3DC] text-[#57554E] hover:text-red-700 hover:bg-red-50"
                            title="Delete file and its extracted LinkedIn records"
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
                          Skipped/unsupported inside archive: {f.extractedSummary.unsupportedFiles.slice(0, 6).join(', ')}
                          {f.extractedSummary.unsupportedFiles.length > 6 ? ` (+${f.extractedSummary.unsupportedFiles.length - 6} more)` : ''}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Subtab: Evidence Records */}
          {activeSubTab === 'records' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCatFilter('all')}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${
                    catFilter === 'all' ? 'bg-[#111113] text-white border-[#111113]' : 'bg-white text-[#57554E] border-[#E5E3DC]'
                  }`}
                >
                  All ({records.length})
                </button>
                {(Object.keys(CAT_META) as LinkedInCat[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCatFilter(cat)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${
                      catFilter === cat ? 'bg-[#111113] text-white border-[#111113]' : 'bg-white text-[#57554E] border-[#E5E3DC]'
                    }`}
                  >
                    {CAT_META[cat].label} ({summary.countsByCategory[cat] || 0})
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {filteredRecords.slice(0, 100).map((rec) => (
                  <div key={rec.id} className="p-4 rounded-xl bg-white border border-[#E5E3DC] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-[#8B5CF6]/10 text-[#6D28D9]">
                          {rec.category}
                        </span>
                        <span className="text-[11px] font-mono text-[#57554E]">{rec.eventDate}</span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#F3F1EB] text-[#57554E]">
                          {rec.originType === 'imported' ? 'Imported Record' : 'API Record'}
                        </span>
                      </div>
                      {rec.publicUrl && (
                        <a
                          href={rec.publicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#5B6BE1] hover:underline"
                        >
                          Source link <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <h4 className="text-[14px] font-semibold text-[#111113]">{rec.title}</h4>
                    <p className="text-[13px] text-[#57554E] leading-relaxed">{rec.description}</p>
                    <p className="text-[11px] font-mono text-[#57554E] pt-1 border-t border-[#E5E3DC]">
                      Evidence: {rec.evidenceRef}
                    </p>
                  </div>
                ))}
                {filteredRecords.length === 0 && (
                  <div className="p-8 text-center rounded-xl bg-white border border-[#E5E3DC] text-[13px] text-[#57554E]">
                    No records in this category.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Subtab: AI Report */}
          {activeSubTab === 'report' && (
            <div className="space-y-6">
              {!analysis ? (
                <div className="p-10 text-center rounded-2xl bg-white border border-[#E5E3DC] space-y-3">
                  <Sparkles className="w-6 h-6 text-[#5B6BE1] mx-auto" />
                  <h3 className="text-[17px] font-bold text-[#111113]">No AI LinkedIn report generated yet</h3>
                  <p className="text-[13px] text-[#57554E] max-w-md mx-auto">
                    Run the LinkedIn analyst over your imported records to produce a verified career timeline, publishing cadence report, content themes, positioning shifts, and next-step opportunities.
                  </p>
                  {summary.totalRecords > 0 && (
                    <button
                      type="button"
                      onClick={handleGenerateReport}
                      disabled={analyzing}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-medium hover:bg-[#27272A]"
                    >
                      {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      Generate report now
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Professional Year Summary */}
                  <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#6D28D9]">
                        Professional Year Summary · {analysis.originLabel}
                      </span>
                      <span className="text-[11px] font-mono text-[#57554E]">
                        {analysis.totalRecordsAnalyzed} records analyzed
                      </span>
                    </div>
                    <h3 className="font-serif italic text-[24px] text-[#111113] leading-snug">
                      {analysis.professionalYearSummary.headline}
                    </h3>
                    <p className="text-[14px] text-[#57554E] leading-relaxed">
                      {analysis.professionalYearSummary.narrative}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                      <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                        <p className="text-[11px] font-mono uppercase text-emerald-900 font-semibold">
                          Verified facts (directly in archive)
                        </p>
                        <ul className="space-y-1.5 text-[13px] text-emerald-950">
                          {analysis.professionalYearSummary.verifiedFacts.map((fact, i) => (
                            <li key={i}>• {fact}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-4 rounded-xl bg-[#5B6BE1]/5 border border-[#5B6BE1]/25 space-y-2">
                        <p className="text-[11px] font-mono uppercase text-[#3F4BB5] font-semibold">
                          AI interpretations (inferred patterns)
                        </p>
                        <ul className="space-y-1.5 text-[13px] text-[#111113]">
                          {analysis.professionalYearSummary.interpretations.map((interp, i) => (
                            <li key={i}>• {interp}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <p className="text-[12px] font-mono text-[#57554E] pt-2 border-t border-[#E5E3DC]">
                      Coverage honesty: {analysis.professionalYearSummary.coverageHonestyNote}
                    </p>
                  </div>

                  {/* Publishing Activity Report */}
                  <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-4">
                    <h4 className="text-[15px] font-bold text-[#111113] flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#6D28D9]" /> Publishing activity report
                    </h4>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                        <p className="text-[20px] font-bold text-[#111113] tabular-nums">{analysis.publishingActivityReport.totalPosts}</p>
                        <p className="text-[11px] font-mono text-[#57554E]">Posts</p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                        <p className="text-[20px] font-bold text-[#111113] tabular-nums">{analysis.publishingActivityReport.totalComments}</p>
                        <p className="text-[11px] font-mono text-[#57554E]">Comments</p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                        <p className="text-[20px] font-bold text-[#111113] tabular-nums">{analysis.publishingActivityReport.totalReactions}</p>
                        <p className="text-[11px] font-mono text-[#57554E]">Reactions</p>
                      </div>
                    </div>
                    <p className="text-[13px] text-[#57554E]">
                      <strong className="text-[#111113]">Peak:</strong> {analysis.publishingActivityReport.peakPeriod} — {analysis.publishingActivityReport.cadenceSummary}
                    </p>
                    {analysis.publishingActivityReport.monthlyCounts?.length > 0 && (
                      <div className="flex items-end gap-2 h-28 pt-2">
                        {analysis.publishingActivityReport.monthlyCounts.map((m, i) => (
                          <div key={i} className="flex-1 flex flex-col items-center gap-1">
                            <div
                              className="w-full max-w-[22px] bg-[#6D28D9] rounded-t"
                              style={{ height: `${Math.max(6, ((m.posts + m.comments) / maxMonthlyPosts) * 100)}%` }}
                              title={`${m.month}: ${m.posts} posts, ${m.comments} comments`}
                            />
                            <span className="text-[10px] font-mono text-[#57554E] truncate">{m.month.slice(0, 3)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Career Timeline & Milestones */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                      <h4 className="text-[15px] font-bold text-[#111113]">Career timeline</h4>
                      <div className="space-y-3">
                        {analysis.careerTimeline.map((item, i) => (
                          <div key={i} className="pl-3.5 border-l-2 border-[#6D28D9]/40 space-y-0.5">
                            <p className="text-[11px] font-mono text-[#57554E]">
                              {item.date} · {item.isVerified ? 'VERIFIED' : 'INFERRED'}
                            </p>
                            <p className="text-[13px] font-semibold text-[#111113]">{item.title}</p>
                            <p className="text-[12px] text-[#57554E]">{item.detail}</p>
                            <p className="text-[10px] font-mono text-[#57554E]">{item.evidenceRef}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                      <h4 className="text-[15px] font-bold text-[#111113]">Professional milestones</h4>
                      <div className="space-y-3">
                        {analysis.professionalMilestones.map((m, i) => (
                          <div key={i} className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                            <p className="text-[11px] font-mono text-[#57554E]">{m.date} · {m.category}</p>
                            <p className="text-[13px] font-semibold text-[#111113]">{m.title}</p>
                            <p className="text-[12px] italic text-[#57554E]">&ldquo;{m.evidenceQuote}&rdquo;</p>
                            <p className="text-[10px] font-mono text-[#57554E]">{m.evidenceRef}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Recurring Content Themes & Positioning Changes */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                      <h4 className="text-[15px] font-bold text-[#111113]">Recurring content themes</h4>
                      {analysis.recurringContentThemes.map((t, i) => (
                        <div key={i} className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[13px] font-semibold text-[#111113]">{t.theme}</p>
                            <span className="text-[10px] font-mono uppercase text-[#57554E]">{t.confidence}</span>
                          </div>
                          <p className="text-[12px] text-[#57554E]">{t.summary}</p>
                          <p className="text-[10px] font-mono text-[#57554E]">{t.evidenceRefs.join(' · ')}</p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                      <h4 className="text-[15px] font-bold text-[#111113]">Changes in professional positioning</h4>
                      {analysis.positioningChanges.map((p, i) => (
                        <div key={i} className="p-3 rounded-xl bg-[#5B6BE1]/5 border border-[#5B6BE1]/20 space-y-1">
                          <p className="text-[11px] font-mono uppercase text-[#3F4BB5]">
                            {p.period} · AI Interpretation
                          </p>
                          <p className="text-[12px] text-[#57554E]">
                            <strong className="text-[#111113]">Before:</strong> {p.beforeSignal} → <strong className="text-[#111113]">After:</strong> {p.afterSignal}
                          </p>
                          <p className="text-[12px] text-[#111113]">{p.interpretation}</p>
                          <p className="text-[10px] font-mono text-[#57554E]">{p.evidenceRefs.join(' · ')}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Growth Observations & Opportunities */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                      <h4 className="text-[15px] font-bold text-[#111113]">Evidence-based growth observations</h4>
                      {analysis.evidenceBasedGrowthObservations.map((o, i) => (
                        <div key={i} className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                          <p className="text-[13px] text-[#111113]">{o.observation}</p>
                          <p className="text-[10px] font-mono text-[#57554E]">
                            Confidence: {o.confidence} · {o.evidenceRefs.join(' · ')}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
                      <h4 className="text-[15px] font-bold text-[#111113]">Opportunities &amp; recommendations</h4>
                      {analysis.opportunitiesAndRecommendations.map((r, i) => (
                        <div key={i} className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                          <div className="flex items-center justify-between">
                            <p className="text-[13px] font-semibold text-[#111113]">{r.action}</p>
                            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#E5E3DC] text-[#111113]">
                              {r.priority}
                            </span>
                          </div>
                          <p className="text-[12px] text-[#57554E]">{r.rationale}</p>
                          <p className="text-[10px] font-mono text-[#57554E]">Grounded in: {r.groundedIn}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};

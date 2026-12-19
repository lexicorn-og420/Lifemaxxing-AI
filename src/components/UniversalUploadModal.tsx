import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  Loader2,
  RefreshCw,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { ReviewMode } from '../types/review';

export type UploadCategory = 'financial' | 'social' | 'professional' | 'personal';

export interface ImportedFileRow {
  id: number;
  category: string;
  lane: string;
  sourcePlatform: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  parentArchiveName?: string | null;
  status: string;
  recordCount: number;
  dateRangeStart?: string | null;
  dateRangeEnd?: string | null;
  privacyClassification: string;
  errorMessage?: string | null;
  previewExcerpt?: string | null;
  canRetry?: boolean;
  createdAt: string;
}

interface UniversalUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: ReviewMode;
  year: number;
  initialCategory?: UploadCategory;
  initialPlatform?: string;
  onUploaded?: () => void;
}

interface QueueItem {
  id: string;
  fileName: string;
  status: 'uploading' | 'completed' | 'partial' | 'duplicate' | 'failed';
  detail?: string;
  records?: number;
}

function getDefaultLane(category: UploadCategory, mode: ReviewMode): string {
  if (category === 'financial') return mode === 'team' ? 'Revenue' : 'Money';
  if (category === 'social') return mode === 'team' ? 'Decisions' : 'Public';
  if (category === 'professional') return mode === 'team' ? 'Delivery' : 'Work';
  return mode === 'team' ? 'People' : 'Self';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UniversalUploadModal: React.FC<UniversalUploadModalProps> = ({
  isOpen,
  onClose,
  mode,
  year,
  initialCategory = 'financial',
  initialPlatform,
  onUploaded,
}) => {
  const [tab, setTab] = useState<'upload' | 'paste' | 'history'>('upload');
  const [category, setCategory] = useState<UploadCategory>(initialCategory);
  const [platform, setPlatform] = useState<string>(initialPlatform || `upload_${initialCategory}`);
  const [privacy, setPrivacy] = useState<'private' | 'public'>(initialCategory === 'social' ? 'public' : 'private');
  const [dragActive, setDragActive] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [history, setHistory] = useState<ImportedFileRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCategory(initialCategory);
    setPlatform(initialPlatform || `upload_${initialCategory}`);
    setPrivacy(initialCategory === 'social' ? 'public' : 'private');
  }, [initialCategory, initialPlatform, isOpen]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await authFetch('/api/uploads');
      if (res.ok) {
        const data = (await res.json()) as { files: ImportedFileRow[] };
        setHistory(data.files || []);
      }
    } catch {
      // handled silently if unauthenticated
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadHistory();
      setErrorMsg(null);
    }
  }, [isOpen, loadHistory]);

  if (!isOpen) return null;

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setErrorMsg(null);
    setUploading(true);
    const pendingItems: QueueItem[] = files.map((f, idx) => ({
      id: `${Date.now()}-${idx}`,
      fileName: f.name,
      status: 'uploading',
    }));
    setQueue((prev) => [...pendingItems, ...prev]);

    try {
      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('year', String(year));
      formData.append('category', category);
      formData.append('lane', getDefaultLane(category, mode));
      formData.append('sourcePlatform', platform || `upload_${category}`);
      formData.append('privacyClassification', privacy);
      files.forEach((f) => formData.append('files', f));

      const res = await authFetch('/api/uploads', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as {
        error?: string;
        results?: {
          fileName: string;
          status: 'completed' | 'partial' | 'failed' | 'duplicate';
          recordCount: number;
          transactionsInserted: number;
          eventsInserted: number;
          duplicatesSkipped: number;
          errorMessage?: string;
        }[];
      };

      if (!res.ok) {
        throw new Error(json.error || 'Upload failed.');
      }

      const results = json.results || [];
      setQueue((prev) =>
        prev.map((q) => {
          const match = results.find((r) => r.fileName === q.fileName && q.status === 'uploading');
          if (!match) return q;
          return {
            ...q,
            status: match.status,
            records: match.recordCount,
            detail:
              match.errorMessage ||
              `${match.recordCount} records extracted${match.duplicatesSkipped ? ` · ${match.duplicatesSkipped} duplicate(s) skipped` : ''}`,
          };
        })
      );

      await loadHistory();
      onUploaded?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload files.';
      setErrorMsg(msg);
      setQueue((prev) =>
        prev.map((q) => (q.status === 'uploading' ? { ...q, status: 'failed', detail: msg } : q))
      );
    } finally {
      setUploading(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const res = await authFetch('/api/uploads/paste', {
        method: 'POST',
        body: JSON.stringify({
          title: pasteTitle.trim() || `${category}_notes_${year}`,
          text: pasteText.trim(),
          mode,
          year,
          category,
          lane: getDefaultLane(category, mode),
          sourcePlatform: platform || `paste_${category}`,
          privacyClassification: privacy,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        result?: { fileName: string; status: string; recordCount: number };
      };
      if (!res.ok) throw new Error(json.error || 'Paste import failed.');
      setPasteTitle('');
      setPasteText('');
      setQueue((prev) => [
        {
          id: `${Date.now()}`,
          fileName: json.result?.fileName || 'pasted_records.txt',
          status: (json.result?.status as QueueItem['status']) || 'completed',
          records: json.result?.recordCount || 0,
          detail: `${json.result?.recordCount || 0} records indexed`,
        },
        ...prev,
      ]);
      await loadHistory();
      setTab('history');
      onUploaded?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save pasted records.');
    } finally {
      setUploading(false);
    }
  };

  const handleRetry = async (fileId: number) => {
    setRetryingId(fileId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/uploads/${fileId}/retry`, { method: 'POST' });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Retry failed.');
      await loadHistory();
      onUploaded?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetryingId(null);
    }
  };

  const handleDelete = async (fileId: number) => {
    setDeletingId(fileId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/uploads/${fileId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete import record.');
      setHistory((prev) => prev.filter((f) => f.id !== fileId));
      onUploaded?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete import.');
    } finally {
      setDeletingId(null);
    }
  };

  const fileIcon = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.endsWith('.zip')) return <FileArchive className="w-4 h-4 text-[#8B5CF6]" />;
    if (lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls'))
      return <FileSpreadsheet className="w-4 h-4 text-[#2F9E62]" />;
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png'))
      return <ImageIcon className="w-4 h-4 text-[#3B82F6]" />;
    return <FileText className="w-4 h-4 text-[#57554E]" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-[#111113]/35 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl h-full bg-[#FAF9F6] border-l border-[#E5E3DC] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-[#E5E3DC] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Universal Upload Engine · {year}
            </p>
            <h2 className="text-[19px] font-bold text-[#111113] tracking-tight">
              Import files, archives &amp; notes
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-[#E5E3DC] text-[#57554E] hover:bg-[#F3F1EB] hover:text-[#111113] transition-colors"
            aria-label="Close upload drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 bg-white border-b border-[#E5E3DC] flex gap-1">
          {[
            { id: 'upload', label: 'Upload files / ZIP', icon: Upload },
            { id: 'paste', label: 'Paste text / CSV', icon: ClipboardPaste },
            { id: 'history', label: `Import history (${history.length})`, icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as 'upload' | 'paste' | 'history')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                  active
                    ? 'border-[#111113] text-[#111113]'
                    : 'border-transparent text-[#57554E] hover:text-[#111113]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[13px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab !== 'history' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-4 rounded-xl border border-[#E5E3DC]">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    const next = e.target.value as UploadCategory;
                    setCategory(next);
                    setPlatform(`upload_${next}`);
                  }}
                  className="w-full px-3 py-2 text-[13px] rounded-lg border border-[#E5E3DC] bg-[#FAF9F6] text-[#111113] focus:outline-none focus:border-[#111113]"
                >
                  <option value="financial">Financial (Imported Files)</option>
                  <option value="social">Social Archive Export</option>
                  <option value="professional">Professional / Work</option>
                  <option value="personal">Personal / Journal / Life</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                  Source tag
                </label>
                <input
                  type="text"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] rounded-lg border border-[#E5E3DC] bg-[#FAF9F6] text-[#111113] focus:outline-none focus:border-[#111113]"
                  placeholder="bank_statement"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                  Privacy
                </label>
                <button
                  type="button"
                  onClick={() => setPrivacy((p) => (p === 'private' ? 'public' : 'private'))}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-medium rounded-lg border transition-colors ${
                    privacy === 'private'
                      ? 'bg-[#111113] text-white border-[#111113]'
                      : 'bg-white text-[#111113] border-[#E5E3DC] hover:bg-[#F3F1EB]'
                  }`}
                >
                  {privacy === 'private' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {privacy === 'private' ? 'Private (never shared)' : 'Public-safe'}
                </button>
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
                  dragActive
                    ? 'border-[#5B6BE1] bg-[#5B6BE1]/5'
                    : 'border-[#CBC7BC] bg-white hover:border-[#111113]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.csv,.tsv,.xlsx,.xls,.zip,.json,.txt,.md,.docx,.ics,.html,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) handleFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-[#F3F1EB] border border-[#E5E3DC] flex items-center justify-center">
                  {uploading ? (
                    <Loader2 className="w-5 h-5 text-[#111113] animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5 text-[#111113]" />
                  )}
                </div>
                <p className="text-[15px] font-semibold text-[#111113]">
                  {uploading ? 'Processing files & extracting records...' : 'Drop files or click to browse'}
                </p>
                <p className="text-[13px] text-[#57554E] mt-1 max-w-md mx-auto">
                  Supports PDF, CSV, XLSX, XLS, ZIP archives, JSON, ICS, DOCX, TXT, MD, HTML, JPG, and PNG (up to 15 MB per file, 10 files per batch).
                </p>
                <p className="text-[11px] font-mono text-[#57554E] mt-3">
                  Financial data is strictly imported files only · No bank credentials or OTP ever asked
                </p>
              </div>

              {queue.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
                    Session upload queue
                  </h3>
                  {queue.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white border border-[#E5E3DC]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {fileIcon(item.fileName)}
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[#111113] truncate">{item.fileName}</p>
                          {item.detail && <p className="text-[12px] text-[#57554E] truncate">{item.detail}</p>}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-mono uppercase px-2 py-0.5 rounded border ${
                          item.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : item.status === 'uploading'
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : item.status === 'duplicate'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : item.status === 'partial'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-red-50 text-red-800 border-red-200'
                        }`}
                      >
                        {item.status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                        {item.status === 'uploading' && <Loader2 className="w-3 h-3 animate-spin" />}
                        {item.status === 'failed' && <AlertCircle className="w-3 h-3" />}
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'paste' && (
            <form onSubmit={handlePasteSubmit} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#111113] mb-1.5">
                  Source title
                </label>
                <input
                  type="text"
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="e.g., Q3 journal notes or expense summary"
                  className="w-full px-3.5 py-2.5 text-[13px] rounded-xl border border-[#E5E3DC] bg-white text-[#111113] focus:outline-none focus:border-[#111113]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#111113] mb-1.5">
                  Paste CSV rows, dated notes, transcripts, or logs
                </label>
                <textarea
                  rows={10}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`2026-03-14, Flight to Tokyo, -1420.00\n2026-04-02, Renewed studio retainer, +6800.00\n2026-05-19 | Decided to simplify roadmap and cancel 2 side bets.`}
                  className="w-full px-3.5 py-3 text-[13px] font-mono rounded-xl border border-[#E5E3DC] bg-white text-[#111113] focus:outline-none focus:border-[#111113]"
                />
              </div>
              <button
                type="submit"
                disabled={uploading || !pasteText.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-50 transition-colors"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Parse &amp; store records
              </button>
            </form>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              {loadingHistory ? (
                <div className="py-12 flex items-center justify-center text-[#57554E] text-[13px] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading import history...
                </div>
              ) : history.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-[#E5E3DC] bg-white">
                  <p className="text-[14px] font-medium text-[#111113]">No files imported yet</p>
                  <p className="text-[13px] text-[#57554E] mt-1">
                    Upload bank statements, LinkedIn exports, journals, or spreadsheets to start building your timeline.
                  </p>
                </div>
              ) : (
                history.map((f) => (
                  <div key={f.id} className="p-4 rounded-xl bg-white border border-[#E5E3DC] space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {fileIcon(f.fileName)}
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#111113] truncate">{f.fileName}</p>
                          <p className="text-[11px] font-mono text-[#57554E] mt-0.5">
                            {f.lane} · {f.sourcePlatform} · {formatBytes(f.fileSizeBytes)} · {f.recordCount} records
                            {f.dateRangeStart ? ` · ${f.dateRangeStart} to ${f.dateRangeEnd || f.dateRangeStart}` : ''}
                          </p>
                        </div>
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
                            onClick={() => handleRetry(f.id)}
                            disabled={retryingId === f.id}
                            className="p-1.5 rounded-lg border border-[#E5E3DC] text-[#111113] hover:bg-[#F3F1EB]"
                            title="Retry processing"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${retryingId === f.id ? 'animate-spin' : ''}`} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(f.id)}
                          disabled={deletingId === f.id}
                          className="p-1.5 rounded-lg border border-[#E5E3DC] text-[#57554E] hover:text-red-700 hover:border-red-200 hover:bg-red-50"
                          title="Delete file and linked events"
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
                    {f.previewExcerpt && !f.errorMessage && (
                      <pre className="text-[11px] font-mono text-[#57554E] bg-[#FAF9F6] border border-[#E5E3DC] rounded-lg px-3 py-2 overflow-x-auto max-h-20 whitespace-pre-wrap">
                        {f.previewExcerpt}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

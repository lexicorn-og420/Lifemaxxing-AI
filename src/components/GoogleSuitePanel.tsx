import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unplug,
  Upload,
} from 'lucide-react';
import {
  authFetch,
  authorizeGoogleService,
  clearCachedServiceToken,
  getCachedServiceToken,
  type GoogleServiceKey,
} from '../lib/firebase';

interface ServiceStatusRow {
  key: GoogleServiceKey;
  platform: string;
  name: string;
  lane: string;
  description: string;
  scopeLabel: string;
  supportsTakeout?: boolean;
  connectionId: number | null;
  status: string;
  accountName: string | null;
  yearRecords: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}

interface GoogleSuiteStatusPayload {
  year: number;
  services: ServiceStatusRow[];
  connectedCount: number;
  totalRecords: number;
}

interface GoogleSuitePanelProps {
  year: number;
  userEmail?: string | null;
  onDataChanged?: () => void;
  onRunAnalysis?: () => void;
  analyzing?: boolean;
}

const SERVICE_ICONS: Record<GoogleServiceKey, React.ComponentType<{ className?: string }>> = {
  drive: HardDrive,
  tasks: CheckSquare,
  calendar: Calendar,
  photos: ImageIcon,
  gmail: Mail,
};

const SERVICE_COLORS: Record<GoogleServiceKey, { bg: string; fg: string }> = {
  drive: { bg: 'bg-blue-50', fg: 'text-blue-700' },
  tasks: { bg: 'bg-indigo-50', fg: 'text-indigo-700' },
  calendar: { bg: 'bg-emerald-50', fg: 'text-emerald-700' },
  photos: { bg: 'bg-amber-50', fg: 'text-amber-700' },
  gmail: { bg: 'bg-rose-50', fg: 'text-rose-700' },
};

export const GoogleSuitePanel: React.FC<GoogleSuitePanelProps> = ({
  year,
  userEmail,
  onDataChanged,
  onRunAnalysis,
  analyzing = false,
}) => {
  const [suite, setSuite] = useState<GoogleSuiteStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<GoogleServiceKey | null>(null);
  const [serviceErrors, setServiceErrors] = useState<Partial<Record<GoogleServiceKey, string>>>({});
  const [serviceNotices, setServiceNotices] = useState<Partial<Record<GoogleServiceKey, string>>>({});
  const [disconnectTarget, setDisconnectTarget] = useState<ServiceStatusRow | null>(null);
  const [removeRecordsOnDisconnect, setRemoveRecordsOnDisconnect] = useState(false);

  // Google Photos Picker session state
  const [pickerSession, setPickerSession] = useState<{
    id: string;
    pickerUri: string;
    status: 'waiting' | 'ingesting';
  } | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const takeoutInputRef = useRef<HTMLInputElement>(null);
  const [uploadingTakeout, setUploadingTakeout] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/google/status?year=${year}`);
      if (res.ok) {
        const data = (await res.json()) as GoogleSuiteStatusPayload;
        setSuite(data);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    loadStatus();
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [loadStatus]);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const handleAuthorizeAndSync = async (key: GoogleServiceKey) => {
    setBusyKey(key);
    setServiceErrors((prev) => ({ ...prev, [key]: undefined }));
    setServiceNotices((prev) => ({ ...prev, [key]: undefined }));

    const runWithToken = async (token: string, usedCache: boolean): Promise<void> => {
      if (key === 'photos') {
        const res = await authFetch('/api/google/photos/picker/session', {
          method: 'POST',
          headers: { 'X-Workspace-Access-Token': token },
          body: JSON.stringify({ googleAccessToken: token }),
        });
        const data = (await res.json()) as {
          error?: string;
          code?: string;
          session?: { id: string; pickerUri: string };
        };
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            clearCachedServiceToken('photos');
            if (usedCache && res.status === 401) {
              const fresh = await authorizeGoogleService('photos');
              return runWithToken(fresh.accessToken, false);
            }
          }
          throw new Error(data.error || 'Could not start Google Photos Picker session.');
        }
        if (data.session) {
          setPickerSession({ id: data.session.id, pickerUri: data.session.pickerUri, status: 'waiting' });
          startPollingPickerSession(data.session.id, token);
        }
        return;
      }

      const res = await authFetch(`/api/google/${key}/sync`, {
        method: 'POST',
        headers: { 'X-Workspace-Access-Token': token },
        body: JSON.stringify({ year, googleAccessToken: token }),
      });
      const data = (await res.json()) as {
        error?: string;
        code?: string;
        result?: { fetched: number };
        suite?: GoogleSuiteStatusPayload;
      };
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearCachedServiceToken(key);
          if (usedCache && res.status === 401) {
            const fresh = await authorizeGoogleService(key);
            return runWithToken(fresh.accessToken, false);
          }
        }
        throw new Error(data.error || `Failed to sync Google ${key}.`);
      }
      if (data.suite) setSuite(data.suite);
      setServiceNotices((prev) => ({
        ...prev,
        [key]: `Synced ${data.result?.fetched ?? 0} ${year} record(s).`,
      }));
      onDataChanged?.();
    };

    try {
      const cached = getCachedServiceToken(key);
      if (cached) {
        await runWithToken(cached, true);
      } else {
        const authRes = await authorizeGoogleService(key);
        await runWithToken(authRes.accessToken, false);
      }
    } catch (err) {
      setServiceErrors((prev) => ({
        ...prev,
        [key]: err instanceof Error ? err.message : 'Authorization or sync failed.',
      }));
    } finally {
      setBusyKey(null);
    }
  };

  const startPollingPickerSession = (sessionId: string, token: string) => {
    stopPolling();
    pollTimerRef.current = window.setInterval(async () => {
      try {
        const res = await authFetch(`/api/google/photos/picker/session/${encodeURIComponent(sessionId)}/status`, {
          method: 'POST',
          headers: { 'X-Workspace-Access-Token': token },
          body: JSON.stringify({ googleAccessToken: token }),
        });
        if (res.status === 401 || res.status === 403) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          stopPolling();
          clearCachedServiceToken('photos');
          setPickerSession(null);
          setServiceErrors((prev) => ({
            ...prev,
            photos: errData.error || 'Google Photos authorization expired. Please try Select Photos again.',
          }));
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as { session?: { mediaItemsSet?: boolean } };
        if (data.session?.mediaItemsSet) {
          stopPolling();
          await ingestSelectedPhotos(sessionId, token);
        }
      } catch {
        // continue polling quietly on transient network hiccups
      }
    }, 3000);
  };

  const ingestSelectedPhotos = async (sessionId: string, token: string) => {
    setPickerSession((prev) => (prev ? { ...prev, status: 'ingesting' } : null));
    setServiceErrors((prev) => ({ ...prev, photos: undefined }));
    try {
      const res = await authFetch(`/api/google/photos/picker/session/${encodeURIComponent(sessionId)}/ingest`, {
        method: 'POST',
        headers: { 'X-Workspace-Access-Token': token },
        body: JSON.stringify({ year, googleAccessToken: token }),
      });
      const data = (await res.json()) as {
        error?: string;
        result?: { fetched: number };
        suite?: GoogleSuiteStatusPayload;
      };
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearCachedServiceToken('photos');
        }
        throw new Error(data.error || 'Could not import selected photos.');
      }
      if (data.suite) setSuite(data.suite);
      setServiceNotices((prev) => ({
        ...prev,
        photos: `Imported ${data.result?.fetched ?? 0} selected photo(s) into your Life lane.`,
      }));
      onDataChanged?.();
    } catch (err) {
      setServiceErrors((prev) => ({
        ...prev,
        photos: err instanceof Error ? err.message : 'Photos import failed.',
      }));
    } finally {
      stopPolling();
      setPickerSession(null);
    }
  };

  const handleTakeoutUpload = async (file: File) => {
    setUploadingTakeout(true);
    setServiceErrors((prev) => ({ ...prev, photos: undefined }));
    setServiceNotices((prev) => ({ ...prev, photos: undefined }));
    try {
      const formData = new FormData();
      formData.append('year', String(year));
      formData.append('file', file);
      const res = await authFetch('/api/google/photos/takeout', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as {
        error?: string;
        result?: { fetched: number };
        suite?: GoogleSuiteStatusPayload;
      };
      if (!res.ok) throw new Error(data.error || 'Takeout upload failed.');
      if (data.suite) setSuite(data.suite);
      setServiceNotices((prev) => ({
        ...prev,
        photos: `Imported ${data.result?.fetched ?? 0} photo metadata record(s) from Takeout.`,
      }));
      onDataChanged?.();
    } catch (err) {
      setServiceErrors((prev) => ({
        ...prev,
        photos: err instanceof Error ? err.message : 'Takeout import failed.',
      }));
    } finally {
      setUploadingTakeout(false);
      if (takeoutInputRef.current) takeoutInputRef.current.value = '';
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget) return;
    const key = disconnectTarget.key;
    setBusyKey(key);
    try {
      const res = await authFetch(`/api/google/${key}/disconnect`, {
        method: 'POST',
        body: JSON.stringify({ year, removeRecords: removeRecordsOnDisconnect }),
      });
      const data = (await res.json()) as { suite?: GoogleSuiteStatusPayload; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not disconnect service.');
      clearCachedServiceToken(key);
      if (data.suite) setSuite(data.suite);
      setServiceNotices((prev) => ({
        ...prev,
        [key]: removeRecordsOnDisconnect ? 'Disconnected and removed synced records.' : 'Disconnected.',
      }));
      onDataChanged?.();
    } catch (err) {
      setServiceErrors((prev) => ({
        ...prev,
        [key]: err instanceof Error ? err.message : 'Disconnect failed.',
      }));
    } finally {
      setBusyKey(null);
      setDisconnectTarget(null);
      setRemoveRecordsOnDisconnect(false);
    }
  };

  return (
    <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Google Suite Authorization · {year}
            </span>
            {suite && (
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                {suite.connectedCount}/5 connected · {suite.totalRecords} records
              </span>
            )}
          </div>
          <h3 className="text-[20px] font-bold text-[#111113] tracking-tight">
            Authorize Google services per card
          </h3>
          <p className="text-[13px] text-[#57554E]">
            {userEmail ? `Signed in as ${userEmail}. ` : ''}
            Grant read-only access only to the services you want included in your {year} review. Tokens stay strictly in browser memory and are never saved.
          </p>
        </div>

        {onRunAnalysis && (
          <button
            type="button"
            onClick={onRunAnalysis}
            disabled={analyzing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-semibold hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {analyzing ? 'Running Gemini review...' : 'Generate Year Review'}
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-[13px] text-[#57554E]">
          <Loader2 className="w-4 h-4 animate-spin" /> Checking Google service status...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(suite?.services || []).map((svc) => {
            const Icon = SERVICE_ICONS[svc.key];
            const palette = SERVICE_COLORS[svc.key];
            const isBusy = busyKey === svc.key;
            const isConnected = svc.status === 'connected' || svc.status === 'partially_available' || svc.yearRecords > 0;
            const errText = serviceErrors[svc.key] || (svc.status === 'failed' ? svc.lastError : null);
            const noteText = serviceNotices[svc.key];

            return (
              <div
                key={svc.key}
                className="rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#111113]">
                      <span className={`w-8 h-8 rounded-lg ${palette.bg} flex items-center justify-center`}>
                        <Icon className={`w-4 h-4 ${palette.fg}`} />
                      </span>
                      {svc.name}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                        isConnected
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : svc.status === 'failed'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-white text-[#57554E] border-[#E5E3DC]'
                      }`}
                    >
                      {svc.yearRecords > 0 ? 'Synced' : isConnected ? 'Connected' : svc.status === 'failed' ? 'Error' : 'Not connected'}
                    </span>
                  </div>

                  <p className="text-[12px] text-[#57554E] leading-relaxed">{svc.description}</p>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#57554E]">
                    <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5E3DC]">
                      Lane: {svc.lane}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-[#2F9E62]" /> {svc.scopeLabel}
                    </span>
                  </div>

                  {svc.yearRecords > 0 && (
                    <div className="text-[11px] font-mono text-[#111113] bg-white border border-[#E5E3DC] rounded-lg px-2.5 py-1.5">
                      {svc.yearRecords} record(s)
                      {svc.dateRangeStart ? ` · ${svc.dateRangeStart} → ${svc.dateRangeEnd}` : ''}
                    </div>
                  )}

                  {noteText && (
                    <div className="flex items-start gap-1.5 text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" /> <span>{noteText}</span>
                    </div>
                  )}
                  {errText && (
                    <div className="flex items-start gap-1.5 text-[11px] text-red-800 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> <span>{errText}</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E5E3DC] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAuthorizeAndSync(svc.key)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#111113] text-white text-[11px] font-semibold hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      {svc.key === 'photos'
                        ? 'Select Photos'
                        : svc.yearRecords > 0
                        ? 'Re-sync'
                        : 'Authorize & Sync'}
                    </button>

                    {svc.supportsTakeout && (
                      <>
                        <input
                          ref={takeoutInputRef}
                          type="file"
                          accept=".zip,.json"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleTakeoutUpload(f);
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingTakeout}
                          onClick={() => takeoutInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#E5E3DC] bg-white text-[#111113] text-[11px] font-medium hover:border-[#111113] disabled:opacity-60 cursor-pointer"
                        >
                          {uploadingTakeout ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                          Takeout ZIP
                        </button>
                      </>
                    )}
                  </div>

                  {isConnected && (
                    <button
                      type="button"
                      onClick={() => setDisconnectTarget(svc)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#57554E] hover:text-red-700 cursor-pointer"
                    >
                      <Unplug className="w-3 h-3" /> Disconnect
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Google Photos Picker Session Modal */}
      {pickerSession && (
        <div className="fixed inset-0 z-50 bg-[#111113]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center">
                <ImageIcon className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h4 className="text-[16px] font-bold text-[#111113]">Select Google Photos</h4>
                <p className="text-[12px] text-[#57554E]">
                  {pickerSession.status === 'ingesting'
                    ? 'Importing your chosen photo metadata...'
                    : 'Choose photos inside Google’s secure picker, then return here.'}
                </p>
              </div>
            </div>

            {pickerSession.status === 'waiting' ? (
              <div className="space-y-3">
                <a
                  href={`${pickerSession.pickerUri}/autoclose`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-semibold hover:bg-[#27272A]"
                >
                  Open Google Photos Picker <ExternalLink className="w-4 h-4" />
                </a>
                <p className="text-[11px] font-mono text-[#57554E] text-center flex items-center justify-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" /> Waiting for you to finish selecting photos...
                </p>
              </div>
            ) : (
              <div className="py-4 flex items-center justify-center gap-2 text-[13px] text-[#111113]">
                <Loader2 className="w-4 h-4 animate-spin" /> Saving selected photo metadata...
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E3DC]">
              <button
                type="button"
                onClick={() => {
                  stopPolling();
                  setPickerSession(null);
                }}
                className="px-4 py-1.5 rounded-full border border-[#E5E3DC] text-[12px] font-medium text-[#57554E] hover:text-[#111113] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Disconnecting a Service */}
      {disconnectTarget && (
        <div className="fixed inset-0 z-50 bg-[#111113]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h4 className="text-[17px] font-bold text-[#111113]">
              Disconnect {disconnectTarget.name}?
            </h4>
            <p className="text-[13px] text-[#57554E]">
              This clears the in-memory access token and marks {disconnectTarget.name} disconnected for your account.
            </p>
            <label className="flex items-center gap-2 text-[13px] text-[#111113] cursor-pointer">
              <input
                type="checkbox"
                checked={removeRecordsOnDisconnect}
                onChange={(e) => setRemoveRecordsOnDisconnect(e.target.checked)}
                className="rounded border-[#CBC7BC]"
              />
              Also delete {disconnectTarget.yearRecords} synced record(s) from my review archive
            </label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E3DC]">
              <button
                type="button"
                onClick={() => {
                  setDisconnectTarget(null);
                  setRemoveRecordsOnDisconnect(false);
                }}
                className="px-4 py-2 rounded-full border border-[#E5E3DC] text-[12px] font-medium text-[#57554E] hover:text-[#111113] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDisconnect}
                className="px-4 py-2 rounded-full bg-red-600 text-white text-[12px] font-semibold hover:bg-red-700 cursor-pointer"
              >
                Confirm Disconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

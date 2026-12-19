import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { DbUserProfile, RagStats } from '../types/review';
import type { PublicRoutePath } from '../lib/seo';

interface SettingsViewProps {
  year: number;
  dbUser: DbUserProfile | null;
  onOpenConnectors: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onAccountDeleted: () => Promise<void>;
  onNavigateLegal: (path: PublicRoutePath) => void;
  onRagChanged: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  year,
  dbUser,
  onOpenConnectors,
  onSwitchAccount,
  onSignOut,
  onAccountDeleted,
  onNavigateLegal,
  onRagChanged,
}) => {
  const [stats, setStats] = useState<RagStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/rag/stats');
      if (res.ok) setStats((await res.json()) as RagStats);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleBackfill = async () => {
    setBusyAction('backfill');
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/rag/backfill', {
        method: 'POST',
        body: JSON.stringify({ year }),
      });
      const data = (await res.json()) as { indexed?: number; skipped?: number; stats?: RagStats; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not index existing events.');
      if (data.stats) setStats(data.stats);
      setNotice(`Indexed ${data.indexed ?? 0} event(s) into pgvector RAG memory.`);
      onRagChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backfill failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearVectors = async () => {
    setBusyAction('wipe');
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/rag/clear', { method: 'DELETE' });
      const data = (await res.json()) as { deleted?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not clear RAG memory.');
      setNotice(`Cleared ${data.deleted ?? 0} vector chunk(s). Your timeline events remain intact.`);
      await loadStats();
      onRagChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clear failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportJson = async () => {
    setBusyAction('export');
    setError(null);
    try {
      const res = await authFetch('/api/export/json');
      if (!res.ok) throw new Error('Could not export your data.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lifemaxxing-export-${year}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('Downloaded full JSON archive of your account data.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAccount = async () => {
    setBusyAction('delete');
    setError(null);
    try {
      const res = await authFetch('/api/account', { method: 'DELETE' });
      if (!res.ok) throw new Error('Account deletion failed.');
      await onAccountDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.');
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5 max-w-[920px]">
      <div>
        <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
          Account, Privacy &amp; Memory
        </p>
        <h1 className="text-[28px] font-bold tracking-tight text-[#0A0A0A]">Settings</h1>
        <p className="text-[14px] text-[#5C6056]">
          Manage your Google account, connectors, vector memory index, data exports, and DPDP Act 2023 controls.
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl lime-nav-active border border-[#85C21F] px-4 py-3 text-[13px] font-semibold text-[#0A0A0A]">
          <CheckCircle2 className="w-4 h-4 text-[#4D7C0F]" /> {notice}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-red-800">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {/* Account Card */}
      <div className="bg-white border border-[#E6E8E0] rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
            Registered Google Account
          </p>
          <p className="text-[16px] font-bold text-[#0A0A0A]">
            {dbUser?.displayName || dbUser?.email}
          </p>
          <p className="text-[12.5px] text-[#5C6056]">
            {dbUser?.email}
            {dbUser?.privacyPolicyVersion
              ? ` · Consent v${dbUser.privacyPolicyVersion}`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onSwitchAccount}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#E6E8E0] text-[12.5px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Switch account
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0A0A0A] text-white text-[12.5px] font-semibold hover:bg-[#232521] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </div>

      {/* RAG Memory Index Card */}
      <div className="bg-white border border-[#E6E8E0] rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056] flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[#7FB81F]" /> Unified pgvector RAG Memory
            </p>
            <h2 className="text-[18px] font-bold text-[#0A0A0A] mt-0.5">
              {loading ? 'Loading...' : `${stats?.totalChunks ?? 0} indexed chunks across ${stats?.totalEvents ?? 0} events`}
            </h2>
            <p className="text-[12.5px] text-[#5C6056]">
              Only extracted text, structured metadata, and 768-dim vectors are stored. Raw audio and image files are discarded immediately after processing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleBackfill}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full lime-gradient text-[#0A0A0A] text-[12.5px] font-bold disabled:opacity-60 cursor-pointer"
            >
              {busyAction === 'backfill' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Index existing events
            </button>
            <button
              type="button"
              onClick={handleClearVectors}
              disabled={busyAction !== null || (stats?.totalChunks ?? 0) === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#E6E8E0] text-[12.5px] font-semibold text-red-700 hover:border-red-300 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'wipe' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              Clear vectors
            </button>
          </div>
        </div>

        {stats && Object.keys(stats.bySourceType).length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E6E8E0]">
            {Object.entries(stats.bySourceType).map(([src, cnt]) => (
              <span
                key={src}
                className="text-[11.5px] font-mono bg-[#F7F8F4] border border-[#E6E8E0] rounded-full px-3 py-1 text-[#0A0A0A]"
              >
                {src.replace('_', ' ')}: {cnt}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Connectors & Data Export */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E6E8E0] rounded-3xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-[16px] font-bold text-[#0A0A0A]">Connectors &amp; Archives</h3>
            <p className="text-[12.5px] text-[#5C6056]">
              Manage Google Drive, Tasks, Calendar, Photos, Gmail, LinkedIn, Instagram, and financial statement imports.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenConnectors}
            className="w-fit px-4 py-2 rounded-full bg-[#0A0A0A] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            Open Connectors
          </button>
        </div>

        <div className="bg-white border border-[#E6E8E0] rounded-3xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-[16px] font-bold text-[#0A0A0A]">Export My Data (DPDP Portability)</h3>
            <p className="text-[12.5px] text-[#5C6056]">
              Download all your events, goal profiles, weekly check-ins, and AI reviews as JSON.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={busyAction !== null}
            className="w-fit inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#E6E8E0] bg-[#F7F8F4] text-[12.5px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
          >
            {busyAction === 'export' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Download JSON Export
          </button>
        </div>
      </div>

      {/* Policies & Compliance */}
      <div className="bg-white border border-[#E6E8E0] rounded-3xl p-5 space-y-3">
        <p className="text-[12px] font-bold text-[#0A0A0A] flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#7FB81F]" /> Policies &amp; Compliance
        </p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['/privacy', 'Privacy Policy'],
              ['/terms', 'Terms of Service'],
              ['/dpdp-compliance', 'DPDP Act 2023'],
              ['/google-api-disclosure', 'Google API Disclosure'],
              ['/security', 'Security'],
              ['/data-deletion', 'Data Deletion'],
            ] as Array<[PublicRoutePath, string]>
          ).map(([path, label]) => (
            <button
              key={path}
              type="button"
              onClick={() => onNavigateLegal(path)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F7F8F4] border border-[#E6E8E0] text-[12px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
            >
              {label} <ExternalLink className="w-3 h-3 text-[#5C6056]" />
            </button>
          ))}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="bg-red-50/60 border border-red-200 rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-[16px] font-bold text-red-900">Permanently delete account &amp; all records</h3>
          <p className="text-[12.5px] text-red-800">
            Immediately erases your profile, events, financial rows, goal profile, check-ins, reviews, and pgvector embeddings from Cloud SQL PostgreSQL.
          </p>
        </div>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-4 py-2 rounded-full border border-red-300 bg-white text-red-800 text-[12.5px] font-semibold hover:bg-red-100 cursor-pointer"
          >
            Delete account
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-4 py-2 rounded-full border border-[#E6E8E0] bg-white text-[12.5px] font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteAccount}
              disabled={busyAction === 'delete'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-600 text-white text-[12.5px] font-semibold hover:bg-red-700 cursor-pointer"
            >
              {busyAction === 'delete' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Confirm Permanent Deletion
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

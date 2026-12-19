import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileArchive,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { ReviewMode } from '../types/review';

interface OnboardingModeSplitProps {
  onSelectMode: (mode: ReviewMode, ownerLabel: string, year: number, nextAction: 'connect' | 'upload' | 'social') => void;
  onBack: () => void;
  isAuthenticated: boolean;
  userEmail?: string | null;
  onGoogleSignIn: () => Promise<void>;
  signingIn?: boolean;
  authError?: string | null;
}

export default function OnboardingModeSplit({
  onSelectMode,
  onBack,
  isAuthenticated,
  userEmail,
  onGoogleSignIn,
  signingIn = false,
  authError,
}: OnboardingModeSplitProps) {
  const [ownerLabel, setOwnerLabel] = useState('');
  const [year, setYear] = useState(2026);

  const handleContinue = (nextAction: 'connect' | 'upload' | 'social') => {
    const label = ownerLabel.trim() || `My ${year} Review`;
    onSelectMode('individual', label, year, nextAction);
  };

  return (
    <div className="min-h-screen paper-grid text-[#111113] flex flex-col">
      <header className="px-6 h-[72px] border-b border-[#E5E3DC] bg-[#FAF9F6]/90 backdrop-blur-md flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-[13px] font-medium text-[#57554E] hover:text-[#111113] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <BrandMark size="sm" />
        <div className="w-16" />
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[740px] space-y-8">
          <div className="text-center space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Step 1 · Set up your workspace
            </p>
            <h1 className="text-[34px] sm:text-[42px] font-extrabold tracking-tight text-[#111113]">
              Start your honest {year} review
            </h1>
            <p className="text-[15px] text-[#57554E]">
              Sign in with Google first, then authorize Google Drive, Tasks, Calendar, Photos, and Gmail per card — plus LinkedIn &amp; Instagram exports, financials, and notes.
            </p>
          </div>

          {/* Auth Card if not signed in */}
          {!isAuthenticated && (
            <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="space-y-1">
                <p className="text-[15px] font-bold text-[#111113] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2F9E62]" />
                  Sign in with any Google account
                </p>
                <p className="text-[13px] text-[#57554E]">
                  Identity-only sign-in creates your private workspace in Cloud SQL PostgreSQL. You choose which Google services to authorize individually next.
                </p>
                {authError && <p className="text-[12px] text-red-700 font-medium pt-1">{authError}</p>}
              </div>
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={signingIn}
                className="shrink-0 inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-full bg-white border border-[#CBC7BC] hover:border-[#111113] text-[#111113] text-[13px] font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.74 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-8.97z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                  </svg>
                )}
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          )}

          {isAuthenticated && userEmail && (
            <div className="text-center text-[12px] font-mono text-[#217045]">
              Signed in as {userEmail} · Cloud SQL persistence active
            </div>
          )}

          {/* Label & Year */}
          <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                Review title (optional)
              </label>
              <input
                type="text"
                value={ownerLabel}
                onChange={(e) => setOwnerLabel(e.target.value)}
                placeholder={`e.g., Alex — ${year} Honest Review`}
                className="w-full px-3.5 py-2.5 text-[14px] rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] text-[#111113] focus:outline-none focus:border-[#111113]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                Year
              </label>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-[14px] rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] text-[#111113] focus:outline-none focus:border-[#111113]"
              >
                {[2026, 2025, 2024, 2023].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3 Clear Entry Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => handleContinue('social')}
              className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-full bg-[#111113] text-white text-[13px] font-semibold hover:bg-[#27272A] transition-colors cursor-pointer"
            >
              <FileArchive className="w-4 h-4 text-[#A5B4FC]" /> Import Social History
            </button>
            <button
              type="button"
              onClick={() => handleContinue('connect')}
              className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-full bg-white border border-[#111113]/25 text-[#111113] text-[13px] font-semibold hover:border-[#111113] transition-colors cursor-pointer"
            >
              All Export Pillars <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleContinue('upload')}
              className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-full bg-white border border-[#E5E3DC] text-[#111113] text-[13px] font-semibold hover:border-[#111113] transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" /> Upload statements / CSV
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

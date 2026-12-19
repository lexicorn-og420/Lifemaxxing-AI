import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { BrandMark } from './BrandMark';
import { authFetch } from '../lib/firebase';
import type { DbUserProfile } from '../types/review';
import type { PublicRoutePath } from '../lib/seo';

interface GoogleRegistrationGateProps {
  fbUser: User | null;
  dbUser: DbUserProfile | null;
  signingIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onRegistered: (user: DbUserProfile) => void;
  onSignOut: () => Promise<void>;
  onBack: () => void;
  onNavigateLegal: (path: PublicRoutePath) => void;
}

export const GoogleRegistrationGate: React.FC<GoogleRegistrationGateProps> = ({
  fbUser,
  dbUser,
  signingIn,
  authError,
  onGoogleSignIn,
  onRegistered,
  onSignOut,
  onBack,
  onNavigateLegal,
}) => {
  const [displayName, setDisplayName] = useState(
    dbUser?.displayName || fbUser?.displayName || ''
  );
  const [ownerLabel, setOwnerLabel] = useState(
    dbUser?.ownerLabel || 'My 2026 Review'
  );
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedPrivacy || !acceptedTerms) {
      setLocalError('Please check both consent boxes to finish registering your account.');
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await authFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: displayName.trim() || fbUser?.displayName || fbUser?.email?.split('@')[0],
          ownerLabel: ownerLabel.trim() || 'My 2026 Review',
          acceptedPrivacy: true,
          acceptedTerms: true,
        }),
      });
      const data = (await res.json()) as { user?: DbUserProfile; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Could not complete registration.');
      }
      onRegistered(data.user);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F4] text-[#0A0A0A] flex flex-col">
      <header className="h-[68px] border-b border-[#E6E8E0] bg-white px-6 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#5C6056] hover:text-[#0A0A0A] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Lifemaxxing AI
        </button>
        <BrandMark size="sm" />
        <div className="w-[140px] hidden sm:block" />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-[520px] bg-white border border-[#E6E8E0] rounded-3xl p-8 space-y-6">
          {!fbUser ? (
            <>
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
                  <Lock className="w-3.5 h-3.5 text-[#7FB81F]" />
                  Mandatory Google Registration
                </div>
                <h1 className="text-[28px] font-bold tracking-tight leading-tight text-[#0A0A0A]">
                  Sign in with Google to create your private diary.
                </h1>
                <p className="text-[14px] text-[#5C6056] leading-relaxed">
                  Every Lifemaxxing AI workspace is isolated to a verified Google account with row-level database protection. No guest mode or anonymous shortcuts.
                </p>
              </div>

              {(authError || localError) && (
                <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3.5 text-[13px] text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError || localError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3.5 rounded-full border border-[#D4D7CE] bg-white hover:bg-[#F7F8F4] text-[14px] font-semibold text-[#0A0A0A] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                )}
                {signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>

              <div className="rounded-2xl bg-[#F7F8F4] border border-[#E6E8E0] p-4 space-y-2 text-[12px] text-[#5C6056]">
                <p className="font-semibold text-[#0A0A0A] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#7FB81F]" /> Identity first — permissions later
                </p>
                <p>
                  This step only verifies your Google identity (name and email). Read-only access to Google Drive, Tasks, Calendar, Photos, and Gmail is strictly opt-in per card afterward.
                </p>
              </div>
            </>
          ) : (
            <form onSubmit={handleCompleteRegistration} className="space-y-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#7FB81F]" />
                  Step 2 of 2 · Complete Registration
                </div>
                <h1 className="text-[24px] font-bold tracking-tight text-[#0A0A0A]">
                  Confirm your profile &amp; DPDP consent
                </h1>
                <p className="text-[13px] text-[#5C6056]">
                  Verified via Google as <strong className="text-[#0A0A0A]">{fbUser.email}</strong>. Confirm your diary details to activate your private account.
                </p>
              </div>

              {(authError || localError) && (
                <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3.5 text-[13px] text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError || localError}</span>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[#0A0A0A] mb-1">
                    Display name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[14px] text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#0A0A0A] mb-1">
                    Year diary title
                  </label>
                  <input
                    type="text"
                    value={ownerLabel}
                    onChange={(e) => setOwnerLabel(e.target.value)}
                    placeholder="My 2026 Review"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[14px] text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <label className="flex items-start gap-2.5 text-[12.5px] text-[#5C6056] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedPrivacy}
                    onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                    className="mt-0.5 accent-[#0A0A0A]"
                  />
                  <span>
                    I consent to processing my imported notes, transcripts, metadata, and vector embeddings strictly for my private year review under the{' '}
                    <button
                      type="button"
                      onClick={() => onNavigateLegal('/privacy')}
                      className="underline font-semibold text-[#0A0A0A] cursor-pointer"
                    >
                      Privacy Policy
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => onNavigateLegal('/dpdp-compliance')}
                      className="underline font-semibold text-[#0A0A0A] cursor-pointer"
                    >
                      India DPDP Act 2023 Notice
                    </button>
                    . Raw uploaded images and audio are discarded after extraction.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-[12.5px] text-[#5C6056] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 accent-[#0A0A0A]"
                  />
                  <span>
                    I accept the{' '}
                    <button
                      type="button"
                      onClick={() => onNavigateLegal('/terms')}
                      className="underline font-semibold text-[#0A0A0A] cursor-pointer"
                    >
                      Terms of Service
                    </button>{' '}
                    and understand I can export or permanently delete my account at any time.
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-[12px] font-semibold text-[#5C6056] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Use another account
                </button>
                <button
                  type="submit"
                  disabled={submitting || !acceptedPrivacy || !acceptedTerms}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold hover:brightness-95 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {submitting ? 'Activating...' : 'Complete Registration'}
                  {!submitting && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};

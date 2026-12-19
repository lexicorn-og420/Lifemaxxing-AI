import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { PublicRoutePath } from '../lib/seo';

const STORAGE_KEY = 'lifemaxxing_dpdp_notice_v1';

interface ConsentNoticeBannerProps {
  onNavigate: (path: PublicRoutePath) => void;
}

export const ConsentNoticeBanner: React.FC<ConsentNoticeBannerProps> = ({ onNavigate }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) setVisible(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const dismiss = (choice: 'accepted' | 'dismissed') => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ choice, at: new Date().toISOString() }));
    } catch {
      // ignore
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Privacy and DPDP Notice"
      className="fixed bottom-4 inset-x-4 z-50 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto max-w-[820px] w-full bg-white/98 backdrop-blur-md border border-[#CBC7BC] rounded-2xl shadow-[0_20px_50px_-20px_rgba(17,17,19,0.22)] p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#2F9E62] shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-[#57554E] leading-relaxed">
            <strong className="text-[#111113]">Privacy &amp; DPDP Notice:</strong> Lifemaxxing AI uses only strictly necessary session storage to keep you signed in — no advertising trackers or third-party data brokers. Your Google OAuth tokens stay in memory only. Read our{' '}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacy');
              }}
              className="text-[#111113] font-semibold underline underline-offset-2"
            >
              Privacy Policy
            </a>{' '}
            and{' '}
            <a
              href="/dpdp-compliance"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/dpdp-compliance');
              }}
              className="text-[#111113] font-semibold underline underline-offset-2"
            >
              DPDP Act Notice
            </a>
            .
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => dismiss('accepted')}
            className="px-4 py-1.5 rounded-full bg-[#111113] text-white text-[12px] font-semibold hover:bg-[#27272A] cursor-pointer whitespace-nowrap"
          >
            Got it
          </button>
          <button
            type="button"
            onClick={() => dismiss('dismissed')}
            aria-label="Close privacy notice"
            className="p-1.5 rounded-full text-[#57554E] hover:text-[#111113] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

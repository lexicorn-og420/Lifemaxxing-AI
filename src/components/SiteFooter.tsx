import React from 'react';
import { BrandMark } from './BrandMark';
import type { PublicRoutePath } from '../lib/seo';

interface SiteFooterProps {
  onNavigate: (path: PublicRoutePath) => void;
  onStartReview?: () => void;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({ onNavigate, onStartReview }) => {
  const linkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: PublicRoutePath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <footer className="border-t border-[#E5E3DC] bg-white/85 pt-14 pb-10 px-6">
      <div className="max-w-[1160px] mx-auto space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <a href="/" onClick={(e) => linkClick(e, '/')} className="inline-block">
              <BrandMark size="sm" />
            </a>
            <p className="text-[13px] text-[#57554E] leading-relaxed max-w-sm">
              Evidence-first Year-in-Review Analyst. Built with consent-based Google integrations, export-first privacy, and DPDP Act 2023 compliance — zero bank logins, zero social scraping.
            </p>
            <p className="text-[12px] font-mono text-[#57554E]">
              LexiCorn Enterprises · Kolkata, West Bengal, India
            </p>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Product
            </h3>
            <ul className="space-y-2 text-[13px] text-[#111113]">
              <li>
                <a href="/" onClick={(e) => linkClick(e, '/')} className="hover:text-[#5B6BE1] transition-colors">
                  Home
                </a>
              </li>
              {onStartReview && (
                <li>
                  <button
                    type="button"
                    onClick={onStartReview}
                    className="hover:text-[#5B6BE1] transition-colors cursor-pointer"
                  >
                    Start My Review
                  </button>
                </li>
              )}
              <li>
                <a href="/security" onClick={(e) => linkClick(e, '/security')} className="hover:text-[#5B6BE1] transition-colors">
                  Security
                </a>
              </li>
              <li>
                <a href="/sitemap" onClick={(e) => linkClick(e, '/sitemap')} className="hover:text-[#5B6BE1] transition-colors">
                  Sitemap
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Legal &amp; Compliance
            </h3>
            <ul className="space-y-2 text-[13px] text-[#111113]">
              <li>
                <a href="/privacy" onClick={(e) => linkClick(e, '/privacy')} className="hover:text-[#5B6BE1] transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/terms" onClick={(e) => linkClick(e, '/terms')} className="hover:text-[#5B6BE1] transition-colors">
                  Terms of Service
                </a>
              </li>
              <li>
                <a href="/dpdp-compliance" onClick={(e) => linkClick(e, '/dpdp-compliance')} className="hover:text-[#5B6BE1] transition-colors">
                  DPDP Act &amp; IT Compliance
                </a>
              </li>
              <li>
                <a href="/google-api-disclosure" onClick={(e) => linkClick(e, '/google-api-disclosure')} className="hover:text-[#5B6BE1] transition-colors">
                  Google API &amp; Limited Use
                </a>
              </li>
              <li>
                <a href="/data-deletion" onClick={(e) => linkClick(e, '/data-deletion')} className="hover:text-[#5B6BE1] transition-colors">
                  Data Deletion &amp; Rights
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
              Grievance &amp; Contact
            </h3>
            <div className="space-y-1.5 text-[13px] text-[#57554E]">
              <a
                href="mailto:adityanarayanjhabp@gmail.com"
                className="text-[#111113] font-medium hover:text-[#5B6BE1] break-all block"
              >
                adityanarayanjhabp@gmail.com
              </a>
              <p className="text-[12px]">Grievance Officer · Ack 24h</p>
              <p className="text-[12px]">Erasure SLA · Within 30 days</p>
              <div className="pt-2 flex items-center gap-3 text-[11px] font-mono">
                <a href="/sitemap.xml" className="hover:text-[#111113] underline underline-offset-2">
                  sitemap.xml
                </a>
                <a href="/robots.txt" className="hover:text-[#111113] underline underline-offset-2">
                  robots.txt
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-[#E5E3DC] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#57554E]">
          <p>© 2026 LexiCorn Enterprises. Effective 19 December 2026. Governed by the laws of India.</p>
          <p className="font-mono text-[11px]">
            DPDP Act 2023 · IT Act 2000 · Google API Limited Use Compliant
          </p>
        </div>
      </div>
    </footer>
  );
};

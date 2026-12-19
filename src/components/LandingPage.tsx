import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  FileArchive,
  Lock,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { SiteFooter } from './SiteFooter';
import { ReviewMode } from '../types/review';
import type { PublicRoutePath } from '../lib/seo';

interface LandingPageProps {
  onStartReview: (preferredMode?: ReviewMode) => void;
  hasExistingReview: boolean;
  onResumeReview: () => void;
  onNavigate: (path: PublicRoutePath) => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const PREVIEW_LANES: {
  name: string;
  color: string;
  soft: string;
  dots: { m: number; peak?: boolean; label?: string }[];
}[] = [
  {
    name: 'Money',
    color: '#2F9E62',
    soft: 'rgba(47, 158, 98, 0.14)',
    dots: [{ m: 2 }, { m: 4 }, { m: 5, peak: true, label: 'Turning point' }, { m: 9 }],
  },
  {
    name: 'Work',
    color: '#3B82F6',
    soft: 'rgba(59, 130, 246, 0.14)',
    dots: [{ m: 1 }, { m: 3 }, { m: 6, peak: true }, { m: 8 }, { m: 10 }],
  },
  {
    name: 'Public Life',
    color: '#8B5CF6',
    soft: 'rgba(139, 92, 246, 0.14)',
    dots: [{ m: 0 }, { m: 4 }, { m: 7, peak: true }, { m: 10 }],
  },
  {
    name: 'Self',
    color: '#F59E0B',
    soft: 'rgba(245, 158, 11, 0.14)',
    dots: [{ m: 2 }, { m: 5 }, { m: 8, peak: true, label: 'Turning point' }, { m: 11 }],
  },
];

const FAQ_ITEMS = [
  {
    q: 'Do you ask for my bank login, OTP, or Account Aggregator?',
    a: 'No. Financial records are strictly user-initiated file imports (PDF, CSV, XLSX, ZIP, receipt photos). We never ask for internet banking credentials, OTPs, or third-party bank aggregators.',
  },
  {
    q: 'Which social exports are supported?',
    a: 'Dedicated Import History workflows support LinkedIn and Instagram (mandatory for full public-vs-private insights), plus optional imports for Facebook, YouTube, Threads, and X — zero passwords, zero scraping.',
  },
  {
    q: 'What makes Lifemaxxing AI different from a generic chatbot summary?',
    a: 'Every claim must cite an exact filename, row/page, or archive record with confidence labels (strong, weak, guess). If a lane has no data, the analyst tells you plainly instead of inventing patterns.',
  },
  {
    q: 'Do I need to connect any external accounts or APIs?',
    a: 'No. For the MVP, uploading your official data exports is all you need — drop statements, LinkedIn and Instagram archives, calendar .ics files, and notes directly with zero third-party account connections.',
  },
];

export default function LandingPage({
  onStartReview,
  hasExistingReview,
  onResumeReview,
  onNavigate,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const lanes = PREVIEW_LANES;

  return (
    <div className="min-h-screen bg-[#F7F8F4] text-[#0A0A0A]">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md border-b border-[#E6E8E0]">
        <div className="max-w-[1180px] mx-auto px-6 h-[74px] flex items-center justify-between gap-6">
          <a href="#top" className="focus:outline-none">
            <BrandMark size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-9 text-[15px] font-semibold text-[#111113]/85">
            <a href="#product" className="hover:text-[#111113] transition-colors">
              Product
            </a>
            <a href="#sources" className="hover:text-[#111113] transition-colors">
              Sources
            </a>
            <a href="#faq" className="hover:text-[#111113] transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {hasExistingReview && (
              <button
                type="button"
                onClick={onResumeReview}
                className="hidden sm:inline-flex items-center text-[14px] font-medium text-[#57554E] hover:text-[#111113] px-3 py-2"
              >
                Resume review
              </button>
            )}
            <button
              type="button"
              onClick={() => onStartReview('individual')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[14px] font-semibold hover:bg-[#27272A] shadow-sm transition-colors cursor-pointer"
            >
              Build my year <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section matching reference layout */}
        <section className="relative pt-14 pb-16 px-6 overflow-hidden">
          <div className="max-w-[960px] mx-auto text-center">
            {/* Soft lime pill badge */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#ECFCCB] border border-[#C8F169] text-[13px] font-semibold text-[#1F2912] mb-7">
              <Sparkles className="w-3.5 h-3.5 text-[#365314]" />
              White Diary · AI Year-in-Review Analyst
            </div>

            <h1 className="text-[48px] sm:text-[66px] lg:text-[78px] font-extrabold tracking-[-0.04em] leading-[0.98] text-[#0A0A0A]">
              Your year,
              <br />
              <span className="relative inline-block">
                honestly told.
                <svg
                  viewBox="0 0 360 22"
                  className="w-full h-4 sm:h-5 mt-1 -mb-1"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M4 15C75 6 200 4 356 12"
                    stroke="#A8E63A"
                    strokeWidth="7"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </span>
            </h1>

            <p className="mt-7 text-[17px] sm:text-[19px] text-[#5C6056] max-w-[620px] mx-auto leading-relaxed">
              Bring together your exports, scribbles, voice notes, receipts, and Google history. Lifemaxxing AI maps what actually happened — and builds a grounded plan for your next year around what you want, have, and can acquire.
            </p>

            {/* Primary CTAs */}
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
              <button
                type="button"
                onClick={() => onStartReview('individual')}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#0A0A0A] text-white text-[15px] font-semibold hover:bg-[#1F231C] shadow-md transition-all cursor-pointer"
              >
                Register with Google <ArrowRight className="w-4 h-4 text-[#C8F169]" />
              </button>
              <a
                href="#product"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-white border border-[#E6E8E0] text-[#0A0A0A] text-[15px] font-semibold hover:border-[#0A0A0A] transition-all"
              >
                <PlayCircle className="w-4 h-4 text-[#4D7C0F]" /> How it works
              </a>
            </div>
            <p className="mt-4 text-xs text-[#5C6056]">
              Mandatory Google Account sign-in · DPDP Act compliant · Raw audio &amp; images discarded after extraction
            </p>
          </div>

          {/* Interactive Preview Card ("Your year at a glance") */}
          <div className="max-w-[1060px] mx-auto mt-12">
            <div className="bg-white/95 rounded-[26px] border border-[#E5E3DC] shadow-[0_24px_60px_-28px_rgba(17,17,19,0.16)] overflow-hidden">
              {/* Card Header */}
              <div className="px-6 sm:px-8 py-5 border-b border-[#E5E3DC] flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <span className="font-mono text-[14px] font-semibold text-[#111113] px-3 py-1.5 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                    {'{ 2026 }'}
                  </span>
                  <div>
                    <h2 className="text-[18px] sm:text-[20px] font-bold text-[#111113] leading-tight">
                      Your year at a glance
                    </h2>
                    <p className="text-[12px] text-[#57554E]">
                      Five lanes. Twelve months. One honest pattern.{' '}
                      <span className="font-mono text-[11px] opacity-75">(Illustrative layout preview)</span>
                    </p>
                  </div>
                </div>
                <span className="px-3.5 py-1 rounded-full bg-[#7BA453]/18 border border-[#7BA453]/35 text-[12px] font-mono font-semibold text-[#3C5E20]">
                  2026
                </span>
              </div>

              {/* Lane Timeline Grid */}
              <div className="px-6 sm:px-8 py-6 overflow-x-auto">
                <div className="min-w-[720px] space-y-3">
                  {/* Month headers */}
                  <div className="grid grid-cols-[120px_repeat(12,1fr)] gap-2 text-[11px] font-mono text-[#57554E] pb-1">
                    <div />
                    {MONTHS.map((m) => (
                      <div key={m} className="text-center">
                        {m}
                      </div>
                    ))}
                  </div>

                  {/* Lanes */}
                  {lanes.map((lane) => (
                    <div
                      key={lane.name}
                      className="grid grid-cols-[120px_repeat(12,1fr)] gap-2 items-center h-11 rounded-lg px-2"
                      style={{ backgroundColor: lane.soft }}
                    >
                      <div className="flex items-center gap-2 text-[13px] font-semibold text-[#111113]">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: lane.color }}
                        />
                        {lane.name}
                      </div>
                      {MONTHS.map((m, idx) => {
                        const hit = lane.dots.find((d) => d.m === idx);
                        return (
                          <div key={m} className="relative flex items-center justify-center h-full">
                            {hit && (
                              <>
                                {hit.label && (
                                  <span className="absolute -top-2.5 whitespace-nowrap text-[9px] font-mono font-medium bg-white border border-[#E5E3DC] text-[#111113] px-1.5 py-0.5 rounded shadow-xs">
                                    {hit.label}
                                  </span>
                                )}
                                <span
                                  className={`rounded-full transition-transform ${
                                    hit.peak
                                      ? 'w-4 h-4 ring-4 ring-white shadow-sm'
                                      : 'w-2.5 h-2.5 opacity-80'
                                  }`}
                                  style={{ backgroundColor: lane.color }}
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Bottom summary strip */}
                <div className="mt-6 pt-5 border-t border-[#E5E3DC] grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
                  <div className="flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2F9E62] mt-1.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#111113]">Pattern</p>
                      <p className="text-[#57554E] mt-0.5">
                        Consistency rose after June — especially in Money and Self.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6] mt-1.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#111113]">Turning point</p>
                      <p className="text-[#57554E] mt-0.5">
                        July: Work shifted scope and everything else followed.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#8B5CF6] mt-1.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#111113]">Next focus</p>
                      <p className="text-[#57554E] mt-0.5">
                        Protect deep-work and public energy without burning out.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it Works */}
        <section id="product" className="max-w-[1120px] mx-auto px-6 py-20 border-t border-[#E5E3DC]">
          <div className="max-w-2xl mb-12">
            <p className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
              How Lifemaxxing AI works
            </p>
            <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[#111113] mt-2">
              Evidence first. Commentary second.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                title: 'Upload Your Exports',
                body: 'Drop financial CSV/PDF statements, LinkedIn archives, calendar .ics exports, social ZIPs, and personal notes.',
              },
              {
                step: '02',
                title: 'Normalize & Deduplicate',
                body: 'Transfers excluded, duplicates skipped, timestamps preserved, and every row tied to its exact source.',
              },
              {
                step: '03',
                title: 'Challenge & Verify',
                body: 'Inspect weak/strong confidence labels, dispute any conclusion, and watch plans revise from evidence.',
              },
              {
                step: '04',
                title: 'Plan & Share Safely',
                body: 'Export a realistic next-year plan or shareable story with every private record redacted server-side.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-3"
              >
                <span className="font-mono text-[12px] font-semibold text-[#5B6BE1]">
                  {item.step}
                </span>
                <h3 className="text-[17px] font-bold text-[#111113]">{item.title}</h3>
                <p className="text-[14px] text-[#57554E] leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Source Architecture & Privacy Promise */}
        <section id="sources" className="max-w-[1120px] mx-auto px-6 py-20 border-t border-[#E5E3DC]">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
            <div className="space-y-4">
              <p className="text-[12px] font-mono uppercase tracking-wider text-[#57554E]">
                Zero invasive logins
              </p>
              <h2 className="text-[32px] font-bold tracking-tight text-[#111113]">
                Four life pillars. Built around real privacy.
              </h2>
              <p className="text-[15px] text-[#57554E] leading-relaxed">
                No Account Aggregators, no banking credentials, no LinkedIn or Instagram password prompts, and zero scraping. You stay in complete control of what enters your archive.
              </p>
              <div className="flex flex-wrap gap-3 pt-2 text-[13px] font-medium text-[#111113]">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5E3DC]">
                  <ShieldCheck className="w-4 h-4 text-[#2F9E62]" /> No bank credentials
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5E3DC]">
                  <FileArchive className="w-4 h-4 text-[#6D28D9]" /> Secure ZIP parsing
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5E3DC]">
                  <Lock className="w-4 h-4 text-[#111113]" /> Private redaction
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  title: 'Financial (Imported Files)',
                  desc: 'Bank, card, UPI, CAS/investment PDFs, CSVs, XLSX, invoices & receipt OCR.',
                  dot: '#2F9E62',
                  icon: Upload,
                },
                {
                  title: 'LinkedIn & Instagram (Mandatory)',
                  desc: 'Dedicated Import History workflows for ZIP, CSV, JSON, HTML & PDF exports with zero sign-in.',
                  dot: '#8B5CF6',
                  icon: FileArchive,
                },
                {
                  title: 'Calendar & Work Exports',
                  desc: 'Import .ics calendars, project logs, task CSVs, spreadsheets, and Google Takeout files.',
                  dot: '#3B82F6',
                  icon: Sparkles,
                },
                {
                  title: 'Social & Personal Exports',
                  desc: 'Facebook, YouTube, Threads, and X archives alongside private journals and activity CSVs.',
                  dot: '#F59E0B',
                  icon: Lock,
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-2"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full block"
                    style={{ backgroundColor: card.dot }}
                  />
                  <h3 className="text-[15px] font-bold text-[#111113]">{card.title}</h3>
                  <p className="text-[13px] text-[#57554E] leading-relaxed">{card.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-[780px] mx-auto px-6 py-20 border-t border-[#E5E3DC]">
          <h2 className="text-[30px] font-bold tracking-tight text-[#111113] text-center mb-10">
            Frequently asked questions
          </h2>
          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => (
              <div key={item.q} className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between text-left text-[15px] font-semibold text-[#111113] cursor-pointer"
                >
                  {item.q}
                  <ChevronDown
                    className={`w-4 h-4 text-[#57554E] shrink-0 transition-transform ${
                      openFaq === idx ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openFaq === idx && (
                  <p className="px-5 pb-4 text-[14px] text-[#57554E] leading-relaxed border-t border-[#E5E3DC] pt-3">
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter
        onNavigate={onNavigate}
        onStartReview={() => onStartReview('individual')}
      />
    </div>
  );
}

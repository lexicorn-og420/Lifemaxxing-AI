import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Scale,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { SiteFooter } from './SiteFooter';
import { PUBLIC_ROUTES, type PublicRoutePath } from '../lib/seo';
import { authFetch } from '../lib/firebase';

interface PublicPageProps {
  path: Exclude<PublicRoutePath, '/'>;
  onNavigate: (path: PublicRoutePath) => void;
  onStartReview: () => void;
  isAuthenticated: boolean;
  userEmail?: string | null;
  onAccountDeleted?: () => void;
}

const PolicyNavItems: { path: PublicRoutePath; label: string }[] = [
  { path: '/privacy', label: 'Privacy Policy' },
  { path: '/terms', label: 'Terms of Service' },
  { path: '/dpdp-compliance', label: 'DPDP Act & IT' },
  { path: '/google-api-disclosure', label: 'Google API Policy' },
  { path: '/data-deletion', label: 'Data Deletion' },
  { path: '/security', label: 'Security' },
  { path: '/sitemap', label: 'Sitemap' },
];

export const PublicPages: React.FC<PublicPageProps> = ({
  path,
  onNavigate,
  onStartReview,
  isAuthenticated,
  userEmail,
  onAccountDeleted,
}) => {
  const linkClick = (e: React.MouseEvent<HTMLAnchorElement>, target: PublicRoutePath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(target);
  };

  return (
    <div className="min-h-screen paper-grid text-[#111113] flex flex-col">
      <header className="sticky top-0 z-40 bg-[#FAF9F6]/92 backdrop-blur-md border-b border-[#E5E3DC]">
        <div className="max-w-[1160px] mx-auto px-6 h-[72px] flex items-center justify-between gap-4">
          <a href="/" onClick={(e) => linkClick(e, '/')} className="focus:outline-none">
            <BrandMark size="sm" />
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-[13px] font-semibold text-[#57554E]">
            {PolicyNavItems.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => linkClick(e, item.path)}
                className={`transition-colors whitespace-nowrap ${
                  path === item.path ? 'text-[#111113] underline underline-offset-4 decoration-[#7BA453] decoration-2' : 'hover:text-[#111113]'
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <button
            type="button"
            onClick={onStartReview}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[13px] font-semibold hover:bg-[#27272A] transition-colors cursor-pointer shrink-0"
          >
            {isAuthenticated ? 'Open hub' : 'Start review'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scrollable secondary nav on mobile/tablet */}
        <div className="lg:hidden border-t border-[#E5E3DC] bg-white px-4 py-2 flex gap-2 overflow-x-auto">
          {PolicyNavItems.map((item) => (
            <a
              key={item.path}
              href={item.path}
              onClick={(e) => linkClick(e, item.path)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                path === item.path ? 'bg-[#111113] text-white' : 'bg-[#F3F1EB] text-[#57554E]'
              }`}
            >
              {item.label}
            </a>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[920px] w-full mx-auto px-6 py-12 space-y-8">
        <div className="flex items-center gap-2 text-[12px] font-mono text-[#57554E]">
          <a
            href="/"
            onClick={(e) => linkClick(e, '/')}
            className="inline-flex items-center gap-1 hover:text-[#111113]"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Home
          </a>
          <span>/</span>
          <span className="text-[#111113]">
            {PUBLIC_ROUTES.find((r) => r.path === path)?.label || path}
          </span>
        </div>

        {path === '/privacy' && <PrivacyPolicyContent onNavigate={onNavigate} />}
        {path === '/terms' && <TermsOfServiceContent onNavigate={onNavigate} />}
        {path === '/dpdp-compliance' && <DpdpComplianceContent onNavigate={onNavigate} />}
        {path === '/google-api-disclosure' && <GoogleApiDisclosureContent onNavigate={onNavigate} />}
        {path === '/data-deletion' && (
          <DataDeletionContent
            onNavigate={onNavigate}
            isAuthenticated={isAuthenticated}
            userEmail={userEmail}
            onAccountDeleted={onAccountDeleted}
          />
        )}
        {path === '/security' && <SecurityContent onNavigate={onNavigate} />}
        {path === '/sitemap' && <SitemapContent onNavigate={onNavigate} onStartReview={onStartReview} />}
      </main>

      <SiteFooter onNavigate={onNavigate} onStartReview={onStartReview} />
    </div>
  );
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 pt-6 border-t border-[#E5E3DC] first:pt-0 first:border-t-0">
      <h2 className="text-[20px] font-bold text-[#111113] tracking-tight">{title}</h2>
      <div className="text-[14.5px] text-[#3F3E39] leading-relaxed space-y-2.5">{children}</div>
    </section>
  );
}

function PageHero({
  badge,
  title,
  subtitle,
  meta,
  icon: Icon,
}: {
  badge: string;
  title: string;
  subtitle: string;
  meta: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="space-y-3">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EAE7BE]/80 border border-[#D4CF94] text-[11px] font-mono uppercase tracking-wider text-[#1F2418]">
        <Icon className="w-3.5 h-3.5" />
        {badge}
      </div>
      <h1 className="text-[34px] sm:text-[44px] font-extrabold tracking-tight leading-[1.08] text-[#111113]">
        {title}
      </h1>
      <p className="text-[16px] text-[#57554E] leading-relaxed max-w-2xl">{subtitle}</p>
      <p className="text-[12px] font-mono text-[#57554E] pt-1">{meta}</p>
    </div>
  );
}

function PrivacyPolicyContent({ onNavigate }: { onNavigate: (p: PublicRoutePath) => void }) {
  return (
    <article className="space-y-8">
      <PageHero
        badge="Legal Policy"
        title="Lifemaxxing AI — Privacy Policy"
        subtitle="Built around explicit per-source consent, evidence honesty, DPDP Act 2023 rights, and Google API Limited Use requirements."
        meta="Effective: 19 December 2026 · LexiCorn Enterprises, Kolkata, India · Contact: adityanarayanjhabp@gmail.com"
        icon={ShieldCheck}
      />

      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8 space-y-6">
        <Section title="What Lifemaxxing AI is">
          <p>
            An AI year-in-review analyst for individuals and teams. It connects sources you choose, builds a timeline of your year, surfaces patterns with evidence, answers questions, and produces a next-year plan and shareable story.
          </p>
        </Section>

        <Section title="Data we process, only with your consent">
          <p>
            Per-source consent toggles control everything. Sources may include: account statements, Gmail, Google Drive, Google Calendar, Google Tasks, LinkedIn, Instagram, Photos, journal notes, calendar exports, expense/activity CSVs, project logs and retrospectives. Nothing is accessed from a source you have not connected.
          </p>
        </Section>

        <Section title="How we use it">
          <p>
            Solely to generate your review: timeline events, insights with evidence citations, answers, plans and stories. We do not sell personal data. We do not use your private data to train public models.
          </p>
        </Section>

        <Section title="Google API Services User Data Policy (Limited Use)">
          <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-2">
            <p className="font-medium text-[#111113]">
              Lifemaxxing AI’s use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.
            </p>
            <p className="text-[13px] text-[#57554E]">
              Google OAuth access tokens are requested incrementally per card (read-only), kept strictly in browser memory during your active session, and are never stored in databases, cookies, or browser storage. Read full scope disclosures on our{' '}
              <a
                href="/google-api-disclosure"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/google-api-disclosure');
                }}
                className="text-[#111113] font-semibold underline"
              >
                Google API Disclosure page
              </a>
              .
            </p>
          </div>
        </Section>

        <Section title="Private items">
          <p>
            Anything you mark private is excluded from shareable stories and team reports. Private marking is under your control at item level. Google Drive, Tasks, Calendar, Photos, and Gmail metadata records default to private classification.
          </p>
        </Section>

        <Section title="Coverage honesty">
          <p>
            The product shows evidence coverage per lane and states gaps plainly. Insights carry confidence labels; thin evidence is admitted, never invented.
          </p>
        </Section>

        <Section title="Storage, retention, and security">
          <p>
            Data is processed for your review and stored only as needed to provide the service. Access is restricted by Firebase Authentication and strict per-user isolation in Cloud SQL PostgreSQL; connectors use OAuth where available; credentials are never stored in plain text. AI synthesis runs server-side with stateless interaction storage disabled.
          </p>
        </Section>

        <Section title="Your rights (including DPDP Act 2023, India)">
          <p>
            Disconnect any source at any time, export your review, mark items private, withdraw consent, request correction or erasure, and request deletion of your data by emailing{' '}
            <a href="mailto:adityanarayanjhabp@gmail.com" className="text-[#111113] font-semibold underline">
              adityanarayanjhabp@gmail.com
            </a>{' '}
            or using our{' '}
            <a
              href="/data-deletion"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/data-deletion');
              }}
              className="text-[#111113] font-semibold underline"
            >
              self-service Data Deletion page
            </a>
            . Deletion requests are honoured within 30 days. See full Indian statutory mappings on our{' '}
            <a
              href="/dpdp-compliance"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/dpdp-compliance');
              }}
              className="text-[#111113] font-semibold underline"
            >
              DPDP Act &amp; IT Compliance page
            </a>
            .
          </p>
        </Section>

        <Section title="Cross-border processing & law enforcement">
          <p>
            Your data may be processed on cloud infrastructure located in India (asia-southeast1 / approved cloud regions) and trusted Google Cloud AI processing endpoints strictly under contract for service delivery, subject to restrictions under Section 16 of the DPDP Act, 2023 and applicable Government of India notifications.
          </p>
        </Section>

        <Section title="Children">
          <p>
            Not directed at children under 18. We do not knowingly collect, track, or perform behavioral monitoring of personal data belonging to children.
          </p>
        </Section>

        <Section title="Changes">
          <p>
            Material changes will be notified in-product or by email before taking effect.
          </p>
        </Section>

        <Section title="Data Fiduciary & Grievance Officer">
          <p>
            <strong>LexiCorn Enterprises</strong>, Kolkata, West Bengal, India
            <br />
            Email:{' '}
            <a href="mailto:adityanarayanjhabp@gmail.com" className="text-[#111113] font-semibold underline">
              adityanarayanjhabp@gmail.com
            </a>
          </p>
        </Section>
      </div>
    </article>
  );
}

function TermsOfServiceContent({ onNavigate }: { onNavigate: (p: PublicRoutePath) => void }) {
  return (
    <article className="space-y-8">
      <PageHero
        badge="Legal Agreement"
        title="Lifemaxxing AI — Terms of Service"
        subtitle="Clear terms governing access to Lifemaxxing AI, responsible data uploads, AI output disclaimers, and Indian jurisdiction."
        meta="Effective: 19 December 2026 · LexiCorn Enterprises, Kolkata, India"
        icon={Scale}
      />

      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8 space-y-6">
        <Section title="Service">
          <p>
            Lifemaxxing AI provides AI-generated year reviews, insights, answers, plans and shareable stories for individuals and teams, in Free, Pro and Team tiers.
          </p>
          <p className="text-[13px] text-[#57554E]">
            Note: In the current MVP release, only the Free individual export-first and Google Suite review workflow is enabled in the frontend; Pro and Team billing plans are not currently active.
          </p>
        </Section>

        <Section title="Your responsibilities">
          <p>
            Connect only data you have the right to use. Team administrators are responsible for member consent and role-based access. Do not upload unlawful content or others&apos; private data without authority.
          </p>
          <p>
            You must be at least 18 years old and legally competent to enter into a binding contract under the Indian Contract Act, 1872.
          </p>
        </Section>

        <Section title="AI output">
          <p>
            Insights are generated from your data with evidence citations and confidence labels. They are reflective aids, not financial, legal, medical or professional advice. Verify before acting on consequential decisions.
          </p>
        </Section>

        <Section title="Acceptable use">
          <p>
            No misuse, scraping, reverse engineering, or attempts to access other users&apos; data. In compliance with Rule 3(1)(b) of India&apos;s IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, do not upload content that violates any Indian law, infringes third-party intellectual property, or contains malware/malicious archives. We may suspend accounts that violate these terms.
          </p>
        </Section>

        <Section title="Payments">
          <p>
            Paid tiers renew per the plan selected; prices shown at purchase. Refunds per applicable law and plan terms stated at checkout.
          </p>
        </Section>

        <Section title="Privacy & data protection">
          <p>
            Your use of Lifemaxxing AI is also governed by our{' '}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacy');
              }}
              className="text-[#111113] font-semibold underline"
            >
              Privacy Policy
            </a>
            ,{' '}
            <a
              href="/dpdp-compliance"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/dpdp-compliance');
              }}
              className="text-[#111113] font-semibold underline"
            >
              DPDP Act Compliance Notice
            </a>
            , and{' '}
            <a
              href="/google-api-disclosure"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/google-api-disclosure');
              }}
              className="text-[#111113] font-semibold underline"
            >
              Google API Limited Use Disclosure
            </a>
            .
          </p>
        </Section>

        <Section title="Liability">
          <p>
            Service provided &ldquo;as is&rdquo;. To the extent permitted by law, LexiCorn Enterprises is not liable for indirect or consequential losses arising from use of AI-generated insights.
          </p>
        </Section>

        <Section title="Governing law">
          <p>Laws of India; courts of Kolkata, West Bengal.</p>
        </Section>

        <Section title="Contact">
          <p>
            <a href="mailto:adityanarayanjhabp@gmail.com" className="text-[#111113] font-semibold underline">
              adityanarayanjhabp@gmail.com
            </a>
          </p>
        </Section>
      </div>
    </article>
  );
}

function DpdpComplianceContent({ onNavigate }: { onNavigate: (p: PublicRoutePath) => void }) {
  const dpdpMatrix = [
    {
      section: 'Sec. 4 & 5 — Notice & Lawful Purpose',
      requirement: 'Clear, itemized notice describing personal data collected and purpose before consent.',
      control: 'Identity-first Google sign-in followed by per-card consent descriptions listing exact read-only scopes and review purpose.',
    },
    {
      section: 'Sec. 6 — Free, Specific, Informed Consent',
      requirement: 'Unambiguous affirmative action; consent withdrawable as easily as given.',
      control: 'Separate authorization buttons for Drive, Tasks, Calendar, Photos, and Gmail; zero bundled scopes; 1-click Disconnect modal per card.',
    },
    {
      section: 'Sec. 8 — Data Fiduciary Safeguards',
      requirement: 'Reasonable security safeguards, breach notification, and retention limits.',
      control: 'Strict user_id database isolation, Firebase ID token verification, in-memory OAuth tokens, ZIP bomb defenses, and cascade deletion.',
    },
    {
      section: 'Sec. 9 — Processing of Children’s Data',
      requirement: 'No tracking or harmful processing of individuals under 18.',
      control: 'Service explicitly restricted to adults (18+); zero ad-tracking pixels or behavioral profiling.',
    },
    {
      section: 'Sec. 11 — Right to Access Information',
      requirement: 'Summary of personal data processed and identities of third-party processors.',
      control: 'Coverage dashboard, Social Import History record counts, transaction review table, and redacted JSON exports.',
    },
    {
      section: 'Sec. 12 — Right to Correction & Erasure',
      requirement: 'Correct, update, or erase personal data upon withdrawal of consent.',
      control: 'Per-record/archive delete controls, Disconnect-with-deletion checkbox, self-service account erasure, and 30-day email SLA.',
    },
    {
      section: 'Sec. 13 — Grievance Redressal',
      requirement: 'Published contact & timely resolution before escalation to Data Protection Board of India.',
      control: 'Dedicated Grievance Officer (adityanarayanjhabp@gmail.com) with 24-hour acknowledgment and 15-day standard resolution.',
    },
    {
      section: 'Sec. 16 — Cross-Border Transfer',
      requirement: 'Transfers only to permitted jurisdictions notified by Central Government of India.',
      control: 'Primary database hosted on Cloud SQL PostgreSQL with strict contractual controls for Google Cloud AI inference.',
    },
  ];

  return (
    <article className="space-y-8">
      <PageHero
        badge="Government of India Compliance"
        title="DPDP Act 2023 & India IT Act Compliance"
        subtitle="How Lifemaxxing AI aligns with India’s Digital Personal Data Protection Act, 2023, the Information Technology Act, 2000 (Sec. 43A & 72A), and the IT (Intermediary Guidelines) Rules, 2021."
        meta="Data Fiduciary: LexiCorn Enterprises, Kolkata, West Bengal, India · Effective: 19 December 2026"
        icon={MapPin}
      />

      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8 space-y-6">
        <Section title="Statutory Notice to Data Principals">
          <p>
            Pursuant to Section 5 of the <strong>Digital Personal Data Protection Act, 2023 (DPDP Act)</strong>, LexiCorn Enterprises acts as the <strong>Data Fiduciary</strong> for personal data you voluntarily connect or upload to Lifemaxxing AI. We process personal data exclusively for generating your evidence-backed year-in-review timeline, insights, Q&amp;A, next-year plan, and redacted shareable story.
          </p>
        </Section>

        <Section title="DPDP Act 2023 Control Mapping">
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E3DC] font-mono text-[11px] uppercase tracking-wider text-[#57554E]">
                  <th className="py-2.5 pr-4">Provision</th>
                  <th className="py-2.5 pr-4">Obligation</th>
                  <th className="py-2.5">Lifemaxxing AI Implementation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E3DC]">
                {dpdpMatrix.map((row) => (
                  <tr key={row.section}>
                    <td className="py-3 pr-4 font-semibold text-[#111113] align-top whitespace-nowrap">
                      {row.section}
                    </td>
                    <td className="py-3 pr-4 text-[#57554E] align-top">{row.requirement}</td>
                    <td className="py-3 text-[#111113] align-top">{row.control}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="IT Act 2000 & SPDI Rules 2011">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Section 43A (Reasonable Security Practices):</strong> Encrypted transit (TLS), Firebase JWT verification on every API route, strict SQL parameterization, and zero plaintext credential storage.
            </li>
            <li>
              <strong>Section 72A (Breach of Lawful Contract):</strong> Zero unauthorized disclosure, zero sale of personal data, and item-level private redaction enforced server-side.
            </li>
            <li>
              <strong>IT (Intermediary Guidelines) Rules, 2021:</strong> Published Terms of Service, Privacy Policy, Grievance Redressal Officer contact, and prohibited-content notice for user uploads.
            </li>
          </ul>
        </Section>

        <Section title="Grievance Redressal Officer (India)">
          <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div className="space-y-1">
              <p className="font-bold text-[#111113]">Designated Grievance Contact</p>
              <p className="text-[#57554E]">LexiCorn Enterprises</p>
              <p className="text-[#57554E]">Kolkata, West Bengal, India</p>
              <a
                href="mailto:adityanarayanjhabp@gmail.com"
                className="text-[#111113] font-semibold underline inline-flex items-center gap-1"
              >
                <Mail className="w-3.5 h-3.5" /> adityanarayanjhabp@gmail.com
              </a>
            </div>
            <div className="space-y-1">
              <p className="font-bold text-[#111113]">Statutory Resolution Timelines</p>
              <p className="text-[#57554E]">Complaint Acknowledgment: Within 24 hours</p>
              <p className="text-[#57554E]">Standard Grievance Resolution: Within 15 days</p>
              <p className="text-[#57554E]">Data Erasure / Deletion SLA: Within 30 days</p>
              <p className="text-[12px] text-[#57554E] pt-1">
                Unresolved grievances may be escalated to the Data Protection Board of India in accordance with Section 13 &amp; 27 of the DPDP Act, 2023.
              </p>
            </div>
          </div>
          <div className="pt-2">
            <a
              href="/data-deletion"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/data-deletion');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12px] font-semibold hover:bg-[#27272A]"
            >
              Submit a DPDP Rights or Erasure Request <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </Section>
      </div>
    </article>
  );
}

function GoogleApiDisclosureContent({ onNavigate }: { onNavigate: (p: PublicRoutePath) => void }) {
  const scopes = [
    {
      scope: 'openid, email, profile',
      service: 'Google Sign-In Identity',
      purpose: 'Authenticate your account and isolate your private workspace across multiple Google users.',
      storage: 'Firebase Auth UID, email, display name stored in users table.',
    },
    {
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      service: 'Google Drive (Read-Only)',
      purpose: 'Read file titles, modification dates, and basic metadata from the review year to map Work/Delivery activity.',
      storage: 'Metadata only; access token kept strictly in memory.',
    },
    {
      scope: 'https://www.googleapis.com/auth/tasks.readonly',
      service: 'Google Tasks (Read-Only)',
      purpose: 'Read task lists, due dates, and completion status for the review year to measure follow-through.',
      storage: 'Task title/status metadata only; token kept strictly in memory.',
    },
    {
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      service: 'Google Calendar (Read-Only)',
      purpose: 'Read primary calendar event summaries, start/end dates, and load distribution for the review year.',
      storage: 'Event metadata only; token kept strictly in memory.',
    },
    {
      scope: 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
      service: 'Google Photos Picker (Read-Only)',
      purpose: 'Import timestamps and captions solely for photos you explicitly select in Google’s secure picker (or upload via Takeout ZIP).',
      storage: 'Selected photo metadata only; session cleaned up immediately after import.',
    },
    {
      scope: 'https://www.googleapis.com/auth/gmail.readonly',
      service: 'Gmail Metadata (Read-Only)',
      purpose: 'Read message dates, sender/subject headers, and short snippets to surface key correspondence milestones.',
      storage: 'Metadata headers & snippets only; never modifies or sends email; token kept strictly in memory.',
    },
  ];

  return (
    <article className="space-y-8">
      <PageHero
        badge="Google OAuth Verification"
        title="Google API Services & Limited Use Disclosure"
        subtitle="Exact read-only scopes requested by Lifemaxxing AI, incremental per-card authorization rules, and verbatim compliance with Google’s Limited Use requirements."
        meta="Verified Policy Alignment · Updated 19 December 2026"
        icon={KeyRound}
      />

      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8 space-y-6">
        <Section title="Limited Use Affirmative Statement">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-[14px] font-medium leading-relaxed">
            Lifemaxxing AI&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noreferrer"
              className="underline font-bold inline-flex items-center gap-1"
            >
              Google API Services User Data Policy <ExternalLink className="w-3.5 h-3.5" />
            </a>
            , including the Limited Use requirements.
          </div>
          <ul className="list-disc pl-5 space-y-1.5 pt-2">
            <li>We <strong>never</strong> sell Google user data to third parties or data brokers.</li>
            <li>We <strong>never</strong> use Google user data for serving personalized or retargeted advertising.</li>
            <li>We <strong>never</strong> use Google workspace data to train, fine-tune, or improve generalized/public AI models.</li>
            <li>Human access occurs only with your explicit affirmative consent for support debugging, or as strictly required for security or Indian law.</li>
          </ul>
        </Section>

        <Section title="Incremental Scopes & Exact Purpose">
          <p>
            Lifemaxxing AI does <strong>not</strong> request all Google scopes at sign-in. You sign in with identity only (`openid`, `email`, `profile`), and then choose individually which service cards to authorize.
          </p>
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-[#E5E3DC] font-mono text-[11px] uppercase tracking-wider text-[#57554E]">
                  <th className="py-2.5 pr-4">Service</th>
                  <th className="py-2.5 pr-4">OAuth Scope</th>
                  <th className="py-2.5 pr-4">Purpose</th>
                  <th className="py-2.5">Token &amp; Data Handling</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E3DC]">
                {scopes.map((s) => (
                  <tr key={s.scope}>
                    <td className="py-3 pr-4 font-semibold text-[#111113] align-top whitespace-nowrap">
                      {s.service}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[#5B6BE1] break-all align-top">
                      {s.scope}
                    </td>
                    <td className="py-3 pr-4 text-[#3F3E39] align-top">{s.purpose}</td>
                    <td className="py-3 text-[#57554E] align-top">{s.storage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="How to revoke Google access at any time">
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>
              Inside Lifemaxxing AI, open any connected Google service card and click <strong>Disconnect</strong> (optionally checking the box to delete all synced records).
            </li>
            <li>
              To revoke OAuth permissions globally at Google, visit{' '}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noreferrer"
                className="text-[#111113] font-semibold underline inline-flex items-center gap-1"
              >
                myaccount.google.com/permissions <ExternalLink className="w-3.5 h-3.5" />
              </a>
              , locate <strong>Lifemaxxing AI</strong>, and click <strong>Remove Access</strong>.
            </li>
            <li>
              To permanently erase all stored data from Lifemaxxing AI, visit our{' '}
              <a
                href="/data-deletion"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/data-deletion');
                }}
                className="text-[#111113] font-semibold underline"
              >
                Data Deletion &amp; Rights page
              </a>
              .
            </li>
          </ol>
        </Section>
      </div>
    </article>
  );
}

function DataDeletionContent({
  onNavigate,
  isAuthenticated,
  userEmail,
  onAccountDeleted,
}: {
  onNavigate: (p: PublicRoutePath) => void;
  isAuthenticated: boolean;
  userEmail?: string | null;
  onAccountDeleted?: () => void;
}) {
  const [reqEmail, setReqEmail] = useState(userEmail || '');
  const [reqType, setReqType] = useState<'erasure' | 'access_export' | 'correction' | 'grievance'>('erasure');
  const [reqDetails, setReqDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketResult, setTicketResult] = useState<{ ticketId: string; message: string } | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Instant self-service account erasure state
  const [confirmWord, setConfirmWord] = useState('');
  const [deletingAcct, setDeletingAcct] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [deleteDone, setDeleteDone] = useState(false);

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormErr(null);
    setTicketResult(null);
    try {
      const payload = { email: reqEmail.trim(), requestType: reqType, details: reqDetails.trim() };
      const res = isAuthenticated
        ? await authFetch('/api/compliance/request', { method: 'POST', body: JSON.stringify(payload) })
        : await fetch('/api/compliance/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const json = (await res.json()) as { ticketId?: string; message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not submit request.');
      setTicketResult({
        ticketId: json.ticketId || 'REQ-REGISTERED',
        message: json.message || 'Your DPDP request has been registered.',
      });
      setReqDetails('');
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to register request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInstantErase = async () => {
    if (confirmWord !== 'DELETE') return;
    setDeletingAcct(true);
    setDeleteErr(null);
    try {
      const res = await authFetch('/api/account', { method: 'DELETE' });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not delete account.');
      setDeleteDone(true);
      onAccountDeleted?.();
    } catch (err) {
      setDeleteErr(err instanceof Error ? err.message : 'Deletion failed.');
    } finally {
      setDeletingAcct(false);
    }
  };

  return (
    <article className="space-y-8">
      <PageHero
        badge="DPDP Sec. 12 & Google Policy"
        title="Data Deletion & User Rights"
        subtitle="Exercise your right to disconnect services, export your data, erase your entire account immediately, or submit a formal DPDP Act request."
        meta="Guaranteed fulfillment within 30 days · adityanarayanjhabp@gmail.com"
        icon={Trash2}
      />

      {/* Instant self-service deletion for authenticated users */}
      {isAuthenticated && (
        <div className="bg-red-50/60 border border-red-200 rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-[18px] font-bold text-red-950 flex items-center gap-2">
              <Trash2 className="w-4 h-4" /> Instant Self-Service Account Erasure
            </h2>
            <p className="text-[13px] text-red-900/85">
              Signed in as <strong>{userEmail}</strong>. Confirming below permanently deletes your user profile, imported files, financial transactions, social import history, Google synced metadata, normalized events, and saved year reviews from Cloud SQL PostgreSQL immediately via cascading deletion.
            </p>
          </div>

          {deleteDone ? (
            <div className="p-3 rounded-xl bg-white border border-emerald-200 text-emerald-900 text-[13px] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> All records associated with your account have been permanently deleted.
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                placeholder="Type DELETE to confirm"
                className="px-3.5 py-2 rounded-xl border border-red-300 bg-white text-[13px] text-[#111113] focus:outline-none focus:border-red-600"
              />
              <button
                type="button"
                disabled={confirmWord !== 'DELETE' || deletingAcct}
                onClick={handleInstantErase}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-red-600 text-white text-[12.5px] font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {deletingAcct ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Permanently Delete My Data
              </button>
            </div>
          )}
          {deleteErr && (
            <p className="text-[12px] text-red-800 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" /> {deleteErr}
            </p>
          )}
        </div>
      )}

      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8 space-y-6">
        <Section title="Submit a DPDP Act Request or Grievance">
          <p>
            Use this form whether signed in or signed out to log an official request for erasure, data access/export, correction, or privacy grievance. You will receive a reference ticket ID immediately.
          </p>

          <form onSubmit={submitRequest} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                  Account Email
                </label>
                <input
                  type="email"
                  required
                  value={reqEmail}
                  onChange={(e) => setReqEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] text-[13.5px] text-[#111113] focus:outline-none focus:border-[#111113]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                  Request Type
                </label>
                <select
                  value={reqType}
                  onChange={(e) => setReqType(e.target.value as typeof reqType)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] text-[13.5px] text-[#111113] focus:outline-none focus:border-[#111113]"
                >
                  <option value="erasure">Right to Erasure / Delete All Data (DPDP Sec. 12)</option>
                  <option value="access_export">Right to Access &amp; Export Summary (DPDP Sec. 11)</option>
                  <option value="correction">Right to Correction / Update (DPDP Sec. 12)</option>
                  <option value="grievance">Privacy Grievance / Complaint (DPDP Sec. 13)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-1.5">
                Details (optional)
              </label>
              <textarea
                rows={3}
                value={reqDetails}
                onChange={(e) => setReqDetails(e.target.value)}
                placeholder="Specify the Google service, uploaded archive, or issue..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] text-[13.5px] text-[#111113] focus:outline-none focus:border-[#111113]"
              />
            </div>

            {formErr && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[12.5px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {formErr}
              </div>
            )}

            {ticketResult && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-[13px] space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#2F9E62]" /> Reference ID: {ticketResult.ticketId}
                </p>
                <p>{ticketResult.message}</p>
                <p className="text-[12px] pt-1">
                  Need faster confirmation? Email{' '}
                  <a
                    href={`mailto:adityanarayanjhabp@gmail.com?subject=${encodeURIComponent(`DPDP Request [${ticketResult.ticketId}]`)}&body=${encodeURIComponent(`Account: ${reqEmail}\nType: ${reqType}\nTicket: ${ticketResult.ticketId}`)}`}
                    className="font-semibold underline"
                  >
                    adityanarayanjhabp@gmail.com
                  </a>{' '}
                  with your ticket ID.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-semibold hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Submit Request
            </button>
          </form>
        </Section>

        <Section title="Manual deletion steps by email">
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>
              Email{' '}
              <a href="mailto:adityanarayanjhabp@gmail.com?subject=Lifemaxxing%20AI%20Data%20Deletion%20Request" className="text-[#111113] font-semibold underline">
                adityanarayanjhabp@gmail.com
              </a>{' '}
              from your registered Google email address with the subject <em>&ldquo;Data Deletion Request&rdquo;</em>.
            </li>
            <li>
              Revoke Google OAuth access anytime at{' '}
              <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer" className="text-[#111113] font-semibold underline">
                myaccount.google.com/permissions
              </a>
              .
            </li>
            <li>
              We confirm completion within 30 calendar days. Related policies:{' '}
              <a href="/privacy" onClick={(e) => { e.preventDefault(); onNavigate('/privacy'); }} className="underline text-[#111113]">
                Privacy Policy
              </a>{' '}
              ·{' '}
              <a href="/dpdp-compliance" onClick={(e) => { e.preventDefault(); onNavigate('/dpdp-compliance'); }} className="underline text-[#111113]">
                DPDP Compliance
              </a>
              .
            </li>
          </ol>
        </Section>
      </div>
    </article>
  );
}

function SecurityContent({ onNavigate }: { onNavigate: (p: PublicRoutePath) => void }) {
  const pillars = [
    {
      title: 'Strict Multi-User Isolation',
      body: 'Every API route verifies a Firebase ID token server-side before querying Cloud SQL PostgreSQL. All reads and writes are scoped by the authenticated user’s internal userId.',
    },
    {
      title: 'In-Memory Google OAuth Tokens',
      body: 'Google Drive, Tasks, Calendar, Photos Picker, and Gmail access tokens are held exclusively in browser runtime memory and wiped on sign-out or account switch — never written to localStorage, sessionStorage, or the database.',
    },
    {
      title: 'Zero Banking Logins & Zero Scraping',
      body: 'Financial data enters strictly through user-uploaded statements (PDF, CSV, XLSX, ZIP, receipt OCR). Social platforms use official archive exports only — never passwords, cookies, or scraping.',
    },
    {
      title: 'ZIP Bomb & Path-Traversal Defense',
      body: 'Backend ZIP extractors enforce maximum compressed/decompressed sizes, entry counts, file-type validation, and strict filename sanitization before parsing LinkedIn, Instagram, or Google Takeout archives.',
    },
    {
      title: 'Stateless Server-Side AI Synthesis',
      body: 'Gemini intelligence executes exclusively on the backend with interaction persistence disabled (store: false). API keys never appear in client bundles.',
    },
    {
      title: 'Server-Side Private Redaction',
      body: 'Every imported Google record and sensitive entry defaults to private. Shareable stories query strictly public-classified rows from PostgreSQL so private entries never leak into links.',
    },
  ];

  return (
    <article className="space-y-8">
      <PageHero
        badge="Security Architecture"
        title="How we protect your archive"
        subtitle="Practical, verifiable engineering controls designed for personal financial statements, Google Suite metadata, and social history archives."
        meta="Responsible disclosure: adityanarayanjhabp@gmail.com"
        icon={Lock}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {pillars.map((p) => (
          <div key={p.title} className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-2">
            <h2 className="text-[16px] font-bold text-[#111113] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2F9E62] shrink-0" />
              {p.title}
            </h2>
            <p className="text-[13.5px] text-[#57554E] leading-relaxed">{p.body}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-3 text-[14px] text-[#3F3E39]">
        <h2 className="text-[18px] font-bold text-[#111113]">Report a security vulnerability</h2>
        <p>
          If you discover a potential vulnerability affecting Lifemaxxing AI, please email{' '}
          <a href="mailto:adityanarayanjhabp@gmail.com?subject=Security%20Disclosure%20-%20Lifemaxxing%20AI" className="text-[#111113] font-semibold underline">
            adityanarayanjhabp@gmail.com
          </a>{' '}
          with reproduction steps. Please review our{' '}
          <a href="/dpdp-compliance" onClick={(e) => { e.preventDefault(); onNavigate('/dpdp-compliance'); }} className="underline text-[#111113] font-semibold">
            DPDP Act &amp; IT Compliance
          </a>{' '}
          page for statutory safeguard commitments.
        </p>
      </div>
    </article>
  );
}

function SitemapContent({
  onNavigate,
  onStartReview,
}: {
  onNavigate: (p: PublicRoutePath) => void;
  onStartReview: () => void;
}) {
  const groups: { key: 'core' | 'legal' | 'compliance'; label: string }[] = [
    { key: 'core', label: 'Core Pages' },
    { key: 'legal', label: 'Legal Policies' },
    { key: 'compliance', label: 'Privacy, Security & Regulatory Compliance' },
  ];

  return (
    <article className="space-y-8">
      <PageHero
        badge="Site Directory"
        title="HTML Sitemap"
        subtitle="Complete crawlable index of public pages on Lifemaxxing AI. Authenticated workspace pages are excluded from search indexing for privacy."
        meta="Machine-readable index: /sitemap.xml · Crawler directives: /robots.txt"
        icon={FileText}
      />

      <div className="space-y-5">
        {groups.map((g) => (
          <div key={g.key} className="bg-white border border-[#E5E3DC] rounded-2xl p-6 space-y-3">
            <h2 className="text-[13px] font-mono uppercase tracking-wider text-[#57554E]">
              {g.label}
            </h2>
            <ul className="divide-y divide-[#E5E3DC]">
              {PUBLIC_ROUTES.filter((r) => r.group === g.key).map((route) => (
                <li key={route.path} className="py-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 max-w-xl">
                    <a
                      href={route.path}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(route.path);
                      }}
                      className="text-[15px] font-bold text-[#111113] hover:text-[#5B6BE1] transition-colors"
                    >
                      {route.label}
                    </a>
                    <p className="text-[12.5px] text-[#57554E]">{route.description}</p>
                  </div>
                  <span className="text-[11px] font-mono text-[#57554E] bg-[#FAF9F6] border border-[#E5E3DC] px-2 py-0.5 rounded">
                    {route.path}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="bg-white border border-[#E5E3DC] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-[13px] text-[#57554E]">
            <p className="font-bold text-[#111113]">Search Engine Indexing Resources</p>
            <div className="flex items-center gap-4 font-mono text-[12px]">
              <a href="/sitemap.xml" className="text-[#5B6BE1] underline underline-offset-2">
                /sitemap.xml
              </a>
              <a href="/robots.txt" className="text-[#5B6BE1] underline underline-offset-2">
                /robots.txt
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={onStartReview}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111113] text-white text-[12.5px] font-semibold hover:bg-[#27272A] cursor-pointer"
          >
            Open App Workspace <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

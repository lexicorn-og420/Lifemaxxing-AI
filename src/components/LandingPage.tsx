import { useState } from 'react';
import { ArrowRight, ChevronDown, Lock, ShieldCheck } from 'lucide-react';
import { ReviewMode } from '../types/review';

interface LandingPageProps {
  onStartReview: (preselectMode?: ReviewMode) => void;
  hasSavedReview: boolean;
  onResumeSaved: () => void;
}

const PREVIEW_NODES = [
  {
    id: 'p1',
    month: 'Feb',
    date: '2026-02-14',
    lane: 'Money',
    color: '#E59A46',
    title: 'Signed 6-month studio lease',
    source: 'Account Statements · Journal',
    quote: '"Signed the 6-month studio lease today. Feels validating, maybe slightly ahead of signed cash."',
    chain: 'Led to → Q3 liquidity pressure when anchor client paused in June.',
  },
  {
    id: 'p2',
    month: 'Jul',
    date: '2026-07-08',
    lane: 'Public',
    color: '#A78BFA',
    title: 'Posted "intentional Q3 reset" on LinkedIn',
    source: 'LinkedIn · Gmail',
    quote: '"Taking July to intentionally step back..." — posted 10 days after Studio North paused retainer.',
    chain: 'Public vs. Private Gap → Framed externally as strategy; journal recorded cash panic.',
  },
  {
    id: 'p3',
    month: 'Oct',
    date: '2026-10-14',
    lane: 'Work',
    color: '#60A5FA',
    title: '27 meetings/week · missed family dinner',
    source: 'Google Calendar · Activity CSV',
    quote: 'Calendar density peaked at 27 meetings/wk; average sleep fell from 7.4h to 5.3h.',
    chain: 'Led to → Oct–Nov drain zone and Nov 22 boundary reset.',
  },
];

const FAQS = [
  {
    q: 'What happens if I do not connect my calendar or bank statements?',
    a: 'Annals never invents missing events. Our coverage meter flags missing lanes upfront and marks any downstream claims as weak or inferred. Thin evidence gets an explicit admission, never guesswork dressed up as fact.',
  },
  {
    q: 'How do private items stay out of my shareable story?',
    a: 'Sensitive sources like your personal journal or team retrospectives default to private. You can also toggle privacy on any individual timeline node. Anything marked private stays inside your local archive and is stripped before generating a share link or board export.',
  },
  {
    q: 'What is Challenge Mode?',
    a: 'Every insight includes a "Challenge this" control. If you think the analyst misread a busy season as burnout or missed outside context, push back in plain language. The analyst re-examines the cited rows, concedes or defends with evidence, logs a visible revision note, and reshapes the timeline bands.',
  },
  {
    q: 'How does Team mode differ from Individual mode?',
    a: 'Individual mode maps Money, Work, Public, Life, and Self into a Film-Strip reflection and a vertical Shareable Story. Team mode switches vocabulary and lanes to Revenue, Delivery, People, Customers, and Decisions, outputting a Board-Ready Executive Report.',
  },
];

export default function LandingPage({
  onStartReview,
  hasSavedReview,
  onResumeSaved,
}: LandingPageProps) {
  const [activePreviewId, setActivePreviewId] = useState<string>('p2');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [teamImgFailed, setTeamImgFailed] = useState(false);

  const activePreview = PREVIEW_NODES.find((n) => n.id === activePreviewId) ?? PREVIEW_NODES[0];

  return (
    <div className="min-h-screen bg-[#0C0C0E] text-[#ECEAE4]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0C0C0E]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="font-serif text-xl font-medium tracking-tight text-[#F5F3EE] whitespace-nowrap shrink-0"
          >
            Annals
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm text-[#A5A29B]">
            <a href="#how-it-works" className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#modes" className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0">
              Modes
            </a>
            <a href="#sources-privacy" className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0">
              Privacy
            </a>
            <a href="#pricing" className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onStartReview()}
              className="inline-flex items-center gap-2 rounded-md bg-[#E59A46] px-4 py-2 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Build my year review
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* HERO SECTION */}
        <section className="mx-auto max-w-[1200px] px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs tracking-[0.14em] uppercase text-[#A5A29B] mb-5">
                  AI Year-in-Review Analyst · Individual &amp; Team Editions
                </p>
                <h1
                  className="font-serif font-medium tracking-tight text-[#F5F3EE] leading-[1.06]"
                  style={{ fontSize: 'clamp(2.5rem, 4.4vw, 4rem)', textWrap: 'balance' }}
                >
                  Your year, honestly told.
                </h1>
                <p className="mt-6 max-w-xl text-base lg:text-lg leading-relaxed text-[#B6B2A9]">
                  Connect your data. AI builds the timeline, finds the patterns, and tells you what
                  actually happened.
                </p>
              </div>

              <div className="mt-10 pt-8 border-t border-white/[0.08]">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onStartReview()}
                    className="inline-flex items-center gap-2.5 rounded-md bg-[#E59A46] px-6 py-3 text-sm font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Build my year review
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {hasSavedReview && (
                    <button
                      type="button"
                      onClick={onResumeSaved}
                      className="inline-flex items-center gap-2 rounded-md border border-white/[0.14] bg-[#18181C] px-5 py-3 text-sm font-medium text-[#ECEAE4] hover:border-[#E59A46]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Resume saved review
                    </button>
                  )}
                </div>
                <p className="mt-4 text-xs text-[#8E8B84]">
                  Consent per source · Plain admissions when evidence is thin · Private items excluded from exports
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[420px] overflow-hidden rounded-lg border border-white/[0.1] bg-[#141418]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_editorial_archive_1797659222825.jpg"
                    alt="Archival ledger, brass ruler, and chronological timeline sheets under a warm desk lamp"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col justify-end p-8 bg-gradient-to-br from-[#1C1A17] to-[#0C0C0E]">
                    <p className="font-serif italic text-xl text-[#E59A46]">
                      Archival Chronology · Evidence Ledger
                    </p>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0C0C0E]/85 via-[#0C0C0E]/20 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <p className="font-serif italic text-sm text-[#ECEAE4]/90 max-w-sm">
                    “Every claim cites a date, a source, and the exact row or quote that earned it.”
                  </p>
                  <span className="font-mono text-[11px] tabular-nums text-[#A5A29B] shrink-0">
                    JAN — DEC
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="border-t border-white/[0.08] bg-[#101013]">
          <div className="mx-auto max-w-[1200px] px-6 py-20">
            <div className="max-w-2xl">
              <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">
                How it works
              </p>
              <h2 className="font-serif text-3xl lg:text-4xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
                An analyst that cross-examines your year instead of flattering it.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                {
                  num: '01. Connect',
                  title: 'Grant scope per source',
                  body: 'Link statements, calendar exports, journals, project logs, or public posts. A live coverage meter reveals blind spots before analysis runs.',
                },
                {
                  num: '02. Timeline',
                  title: 'Map cross-source chains',
                  body: 'Events land on a Jan–Dec film strip across five lanes, linking decision → consequence → cost → mood → next decision.',
                },
                {
                  num: '03. Insights',
                  title: 'Challenge every conclusion',
                  body: 'Inspect turning points, pattern zones, and public-vs-private gaps. Push back with Challenge Mode to make the analyst concede or defend with receipts.',
                },
                {
                  num: '04. Plan',
                  title: 'Ship the realistic next year',
                  body: 'Generate quarterly milestones anchored directly to verified findings, plus a redacted shareable story or board-ready report.',
                },
              ].map((step) => (
                <div key={step.num} className="border-t border-white/[0.12] pt-5">
                  <p className="font-mono text-xs tabular-nums text-[#E59A46] mb-2">{step.num}</p>
                  <h3 className="font-serif text-xl text-[#F5F3EE] mb-2">{step.title}</h3>
                  <p className="text-sm leading-relaxed text-[#A5A29B]">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* INTERACTIVE TIMELINE PREVIEW (THE FILM STRIP) */}
        <section className="border-t border-white/[0.08]">
          <div className="mx-auto max-w-[1200px] px-6 py-20">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl">
                <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">
                  The Year Map Preview
                </p>
                <h2 className="font-serif text-3xl lg:text-4xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
                  No single source shows the whole chain.
                </h2>
              </div>
              <p className="text-sm text-[#A5A29B] max-w-md">
                Peak months carry a warm editorial grade; drain stretches desaturate. Select a node below to inspect the cross-source evidence card.
              </p>
            </div>

            {/* Film Strip Preview Container */}
            <div className="rounded-lg border border-white/[0.1] bg-[#131316] overflow-hidden">
              {/* Top Film Sprockets */}
              <div className="flex items-center justify-between px-4 py-2 border-b border-white/[0.07] bg-[#0E0E11]">
                <div className="flex items-center gap-3 overflow-hidden">
                  {Array.from({ length: 18 }).map((_, idx) => (
                    <span
                      key={idx}
                      className="h-2 w-3.5 rounded-[2px] bg-white/[0.08] shrink-0"
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#8E8B84] shrink-0 ml-4">
                  35MM ARCHIVE · JAN–DEC
                </span>
              </div>

              {/* Pattern Bands Strip */}
              <div className="grid grid-cols-12 border-b border-white/[0.07] text-[11px] font-mono">
                <div className="col-span-2 px-3 py-2 border-r border-white/[0.06] text-[#8E8B84]">
                  JAN–FEB
                </div>
                <div className="col-span-3 px-3 py-2 border-r border-white/[0.06] bg-[#E59A46]/12 text-[#E59A46]">
                  MAR–MAY · Building zone
                </div>
                <div className="col-span-3 px-3 py-2 border-r border-white/[0.06] text-[#8E8B84]">
                  JUN–AUG · Liquidity pivot
                </div>
                <div className="col-span-3 px-3 py-2 border-r border-white/[0.06] bg-white/[0.04] text-[#A5A29B]">
                  SEP–NOV · Drain zone
                </div>
                <div className="col-span-1 px-2 py-2 text-[#E59A46] text-right">
                  DEC
                </div>
              </div>

              {/* Interactive Sample Nodes */}
              <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-6 space-y-3">
                  <p className="text-xs text-[#8E8B84] mb-3">
                    Select a turning-point node to inspect its cross-source receipt:
                  </p>
                  {PREVIEW_NODES.map((node) => {
                    const selected = node.id === activePreview.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setActivePreviewId(node.id)}
                        className={`w-full text-left rounded-md border p-4 transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#E59A46]/70 bg-[#1B1B20]'
                            : 'border-white/[0.08] bg-[#16161A] hover:border-white/[0.18]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 text-xs text-[#A5A29B] mb-1.5">
                          <span className="font-mono tabular-nums">
                            {node.date} · <span style={{ color: node.color }}>{node.lane}</span>
                          </span>
                          <span className="text-[#8E8B84]">{node.source}</span>
                        </div>
                        <p className="font-medium text-[#F5F3EE] text-sm">{node.title}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Preview Evidence Card */}
                <div className="lg:col-span-6 rounded-md border border-white/[0.1] bg-[#18181C] p-6">
                  <div className="flex items-center justify-between gap-4 text-xs text-[#A5A29B] pb-4 border-b border-white/[0.08]">
                    <span>
                      <span style={{ color: activePreview.color }}>{activePreview.lane}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{activePreview.date}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Strong evidence</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#8E8B84]">{activePreview.source}</span>
                  </div>

                  <h3 className="font-serif text-xl text-[#F5F3EE] mt-4">
                    {activePreview.title}
                  </h3>
                  <blockquote className="mt-4 rounded bg-[#101013] border border-white/[0.07] p-4 font-mono text-xs leading-relaxed text-[#D8D5CD]">
                    {activePreview.quote}
                  </blockquote>
                  <p className="mt-4 text-sm text-[#E59A46] leading-relaxed">
                    {activePreview.chain}
                  </p>
                </div>
              </div>

              {/* Bottom Film Sprockets */}
              <div className="flex items-center gap-3 px-4 py-2 border-t border-white/[0.07] bg-[#0E0E11] overflow-hidden">
                {Array.from({ length: 24 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="h-2 w-3.5 rounded-[2px] bg-white/[0.08] shrink-0"
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* INDIVIDUAL VS TEAM MODES */}
        <section id="modes" className="border-t border-white/[0.08] bg-[#101013]">
          <div className="mx-auto max-w-[1200px] px-6 py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-5">
                <div className="h-full min-h-[280px] overflow-hidden rounded-lg border border-white/[0.1] bg-[#16161A]">
                  {!teamImgFailed ? (
                    <img
                      src="/src/assets/images/editorial_team_review_1797659221050.jpg"
                      alt="Team reviewing annual operational charts and notebooks around a walnut table"
                      referrerPolicy="no-referrer"
                      onError={() => setTeamImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-8">
                      <p className="font-serif italic text-xl text-[#A5A29B]">
                        Individual &amp; Team Season Review
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-col justify-center">
                <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">
                  Dual-Mode Architecture
                </p>
                <h2 className="font-serif text-3xl lg:text-4xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
                  One engine, two entirely different lenses.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#A5A29B] max-w-2xl">
                  Choosing Individual or Team forks the timeline lanes, analytical vocabulary, evidence expectations, and final export format.
                </p>

                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="rounded-md border border-white/[0.1] bg-[#16161A] p-6 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-mono text-[#E59A46] mb-2">INDIVIDUAL MODE</p>
                      <h3 className="font-serif text-2xl text-[#F5F3EE] mb-3">My year</h3>
                      <p className="text-sm text-[#A5A29B] leading-relaxed mb-4">
                        Lanes: Money, Work, Public, Life, Self. Connects statements, calendar load, LinkedIn/Instagram, activity, and private journal entries.
                      </p>
                      <p className="text-xs text-[#8E8B84]">
                        Output: Film-reel shareable story (private nodes excluded) + next-year plan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartReview('individual')}
                      className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-[#E59A46] hover:text-[#EEAC5E] cursor-pointer"
                    >
                      Start individual review
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="rounded-md border border-white/[0.1] bg-[#16161A] p-6 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-mono text-[#60A5FA] mb-2">TEAM / ENTERPRISE MODE</p>
                      <h3 className="font-serif text-2xl text-[#F5F3EE] mb-3">My team&apos;s year</h3>
                      <p className="text-sm text-[#A5A29B] leading-relaxed mb-4">
                        Lanes: Revenue, Delivery, People, Customers, Decisions. Connects sales exports, project logs, retros, support tickets, and memos.
                      </p>
                      <p className="text-xs text-[#8E8B84]">
                        Output: Board-ready executive report + quarterly operating plan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartReview('team')}
                      className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                    >
                      Start team review
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SOURCES & PRIVACY PROMISE */}
        <section id="sources-privacy" className="border-t border-white/[0.08]">
          <div className="mx-auto max-w-[1200px] px-6 py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
              <div className="lg:col-span-5">
                <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">
                  Sources &amp; Privacy Promise
                </p>
                <h2 className="font-serif text-3xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
                  Granular consent before a single line is read.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#A5A29B]">
                  Every source sits behind an explicit consent toggle and plain-language scope declaration. Disconnect anytime, and mark any individual milestone private so it vanishes from external stories and board packs.
                </p>

                <div className="mt-8 space-y-4 border-t border-white/[0.08] pt-6 text-sm text-[#D8D5CD]">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="h-4 w-4 text-[#E59A46] mt-0.5 shrink-0" />
                    <span>Per-source consent toggles and metadata-only vs. full-text scope control.</span>
                  </div>
                  <div className="flex items-start gap-3">
                    <Lock className="h-4 w-4 text-[#E59A46] mt-0.5 shrink-0" />
                    <span>Private entries remain in your local browser archive and never appear in shared links.</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    layer: 'Money & Revenue',
                    sources: 'Account statements, expense CSVs, Stripe/CRM invoices',
                    scope: 'Dates, amounts, categories — never bank credentials',
                  },
                  {
                    layer: 'Work & Delivery',
                    sources: 'Google Calendar (.ics), Gmail threads, Google Drive docs, project logs',
                    scope: 'Timestamps, subjects, milestones — metadata-only option available',
                  },
                  {
                    layer: 'Public Story',
                    sources: 'LinkedIn posts, Instagram captions, company announcements',
                    scope: 'Dated public claims used strictly to check alignment with private reality',
                  },
                  {
                    layer: 'Life & Self',
                    sources: 'Photos timestamps, activity CSVs, journal entries, team retros',
                    scope: 'Journal & retro notes default to Private from the moment of import',
                  },
                ].map((item) => (
                  <div key={item.layer} className="rounded-md border border-white/[0.09] bg-[#141418] p-5">
                    <p className="font-mono text-xs text-[#E59A46] mb-1.5">{item.layer}</p>
                    <p className="text-sm font-medium text-[#F5F3EE] mb-2">{item.sources}</p>
                    <p className="text-xs leading-relaxed text-[#8E8B84]">{item.scope}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="border-t border-white/[0.08] bg-[#101013]">
          <div className="mx-auto max-w-[1200px] px-6 py-20">
            <div className="max-w-xl mb-12">
              <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">Pricing</p>
              <h2 className="font-serif text-3xl lg:text-4xl font-medium text-[#F5F3EE]">
                Clear limits, zero lock-in.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  tier: 'Free Review',
                  audience: 'For trying a first retrospective',
                  price: '$0',
                  cadence: '1 year archive · local storage',
                  items: [
                    'Up to 3 uploaded or pasted sources',
                    'Full Jan–Dec timeline & pattern bands',
                    'Evidence cards + private node toggles',
                    '5 Challenge Mode revisions',
                  ],
                  featured: false,
                },
                {
                  tier: 'Pro',
                  audience: 'For individuals reviewing the whole picture',
                  price: '$19',
                  cadence: 'per annual edition',
                  items: [
                    'All 9 personal sources across 5 lanes',
                    'Public-vs-private gap analysis',
                    'Unlimited Ask Anything & Challenge Mode',
                    'Redacted Film-Reel Story link export',
                  ],
                  featured: true,
                },
                {
                  tier: 'Team',
                  audience: 'For leadership & operating teams',
                  price: '$79',
                  cadence: 'per annual team season',
                  items: [
                    'Revenue, Delivery, People, Customers, Decisions lanes',
                    'Cross-source outage, churn & morale chains',
                    'Board-Ready Executive Report + PDF print layout',
                    'Quarterly operating plan traced to insights',
                  ],
                  featured: false,
                },
              ].map((plan) => (
                <div
                  key={plan.tier}
                  className={`rounded-md border p-6 flex flex-col justify-between ${
                    plan.featured
                      ? 'border-[#E59A46]/70 bg-[#18181D]'
                      : 'border-white/[0.09] bg-[#141418]'
                  }`}
                >
                  <div>
                    <p className="text-xs text-[#A5A29B]">{plan.audience}</p>
                    <h3 className="font-serif text-2xl text-[#F5F3EE] mt-1">{plan.tier}</h3>
                    <div className="mt-4 pb-4 border-b border-white/[0.08] flex items-baseline gap-2">
                      <span className="font-serif text-3xl font-medium tabular-nums text-[#F5F3EE]">
                        {plan.price}
                      </span>
                      <span className="text-xs text-[#8E8B84]">{plan.cadence}</span>
                    </div>
                    <ul className="mt-5 space-y-2.5 text-sm text-[#C7C3BA]">
                      {plan.items.map((line) => (
                        <li key={line} className="leading-snug">
                          · {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartReview(plan.tier === 'Team' ? 'team' : 'individual')}
                    className={`mt-8 w-full rounded-md py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      plan.featured
                        ? 'bg-[#E59A46] text-[#0C0C0E] hover:bg-[#EEAC5E]'
                        : 'border border-white/[0.14] bg-transparent text-[#ECEAE4] hover:border-[#E59A46]/60'
                    }`}
                  >
                    Build my year review
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-white/[0.08]">
          <div className="mx-auto max-w-[900px] px-6 py-20">
            <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">FAQ</p>
            <h2 className="font-serif text-3xl font-medium text-[#F5F3EE] mb-10">
              Questions before you connect your year.
            </h2>

            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {FAQS.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-5 text-left cursor-pointer"
                    >
                      <span className="font-medium text-base text-[#F5F3EE]">{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[#A5A29B] shrink-0 transition-transform ${
                          open ? 'rotate-180 text-[#E59A46]' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <p className="pb-5 text-sm leading-relaxed text-[#A5A29B] max-w-2xl">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="border-t border-white/[0.08] bg-[#101013]">
          <div className="mx-auto max-w-[900px] px-6 py-20 text-center">
            <h2 className="font-serif text-3xl lg:text-5xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
              See what actually happened this year.
            </h2>
            <p className="mt-4 text-base text-[#A5A29B] max-w-xl mx-auto">
              Start with your own exports or inspect a full cross-source dossier in seconds.
            </p>
            <div className="mt-8">
              <button
                type="button"
                onClick={() => onStartReview()}
                className="inline-flex items-center gap-2.5 rounded-md bg-[#E59A46] px-7 py-3.5 text-sm font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] transition-colors cursor-pointer"
              >
                Build my year review
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] py-8">
        <div className="mx-auto flex max-w-[1200px] flex-col sm:flex-row items-center justify-between gap-4 px-6 text-xs text-[#8E8B84]">
          <span>Annals · Honest Year-in-Review Archive</span>
          <span>Local-first storage · Explicit source consent</span>
        </div>
      </footer>
    </div>
  );
}

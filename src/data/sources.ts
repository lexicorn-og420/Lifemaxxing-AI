import {
  ConnectedSourceState,
  LaneName,
  ReviewMode,
  SourceDefinition,
} from '../types/review';

export const LANE_META: Record<
  LaneName,
  { color: string; dotClass: string; textClass: string; borderClass: string; bgSoftClass: string; description: string }
> = {
  // Individual Lanes (light paper-grid reference palette)
  Money: {
    color: '#2F9E62',
    dotClass: 'bg-[#2F9E62]',
    textClass: 'text-[#217045]',
    borderClass: 'border-[#2F9E62]/30',
    bgSoftClass: 'bg-[#2F9E62]/10',
    description: 'Cashflow, discretionary burn, recurring commitments, financial shocks',
  },
  Work: {
    color: '#3B82F6',
    dotClass: 'bg-[#3B82F6]',
    textClass: 'text-[#1D4ED8]',
    borderClass: 'border-[#3B82F6]/30',
    bgSoftClass: 'bg-[#3B82F6]/10',
    description: 'Projects, calendar load, email threads, deliverables',
  },
  Public: {
    color: '#8B5CF6',
    dotClass: 'bg-[#8B5CF6]',
    textClass: 'text-[#6D28D9]',
    borderClass: 'border-[#8B5CF6]/30',
    bgSoftClass: 'bg-[#8B5CF6]/10',
    description: 'What you posted, announced, and shared externally',
  },
  Life: {
    color: '#10B981',
    dotClass: 'bg-[#10B981]',
    textClass: 'text-[#047857]',
    borderClass: 'border-[#10B981]/30',
    bgSoftClass: 'bg-[#10B981]/10',
    description: 'Movement, sleep/activity, travel, captured moments',
  },
  Self: {
    color: '#F59E0B',
    dotClass: 'bg-[#F59E0B]',
    textClass: 'text-[#B45309]',
    borderClass: 'border-[#F59E0B]/30',
    bgSoftClass: 'bg-[#F59E0B]/10',
    description: 'Private journal entries, energy, doubts, unspoken inflection points',
  },

  // Team Lanes
  Revenue: {
    color: '#2F9E62',
    dotClass: 'bg-[#2F9E62]',
    textClass: 'text-[#217045]',
    borderClass: 'border-[#2F9E62]/30',
    bgSoftClass: 'bg-[#2F9E62]/10',
    description: 'Invoices, closed deals, renewals, expansion and contraction',
  },
  Delivery: {
    color: '#3B82F6',
    dotClass: 'bg-[#3B82F6]',
    textClass: 'text-[#1D4ED8]',
    borderClass: 'border-[#3B82F6]/30',
    bgSoftClass: 'bg-[#3B82F6]/10',
    description: 'Milestones, incidents, project logs, shipping cadence',
  },
  People: {
    color: '#10B981',
    dotClass: 'bg-[#10B981]',
    textClass: 'text-[#047857]',
    borderClass: 'border-[#10B981]/30',
    bgSoftClass: 'bg-[#10B981]/10',
    description: 'Team calendar load, hiring, attrition, retrospectives',
  },
  Customers: {
    color: '#8B5CF6',
    dotClass: 'bg-[#8B5CF6]',
    textClass: 'text-[#6D28D9]',
    borderClass: 'border-[#8B5CF6]/30',
    bgSoftClass: 'bg-[#8B5CF6]/10',
    description: 'Support tickets, escalations, customer feedback, public sentiment',
  },
  Decisions: {
    color: '#F59E0B',
    dotClass: 'bg-[#F59E0B]',
    textClass: 'text-[#B45309]',
    borderClass: 'border-[#F59E0B]/30',
    bgSoftClass: 'bg-[#F59E0B]/10',
    description: 'Leadership bets, pivots, strategy memos, resource trade-offs',
  },
};

export function getLanesForMode(mode: ReviewMode): LaneName[] {
  return mode === 'individual'
    ? ['Money', 'Work', 'Public', 'Life', 'Self']
    : ['Revenue', 'Delivery', 'People', 'Customers', 'Decisions'];
}

export const SOURCE_DEFINITIONS: SourceDefinition[] = [
  // INDIVIDUAL SOURCES
  {
    id: 'ind_statements',
    mode: 'individual',
    lane: 'Money',
    name: 'Account Statements & Expense CSV',
    subtitle: 'Bank exports, card ledgers, recurring spend',
    scopeDescription: 'We read transaction dates, merchant descriptions, and amounts — never account credentials.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.csv,.txt,.tsv',
    pastePlaceholder: '2026-03-14, Flight to Tokyo, -1420.00\n2026-04-02, Studio Sublease Deposit, -2400.00',
    privacyDefaultPrivate: true,
  },
  {
    id: 'ind_gmail',
    mode: 'individual',
    lane: 'Work',
    name: 'Gmail Threads & Correspondence',
    subtitle: 'Client threads, offers, turning-point emails',
    scopeDescription: 'We read dates, subjects, and senders — not full message bodies unless you paste them.',
    connectionKind: 'google_suite_staged',
    acceptedFormats: '.txt,.csv,.json,.mbox',
    pastePlaceholder: '2026-02-11 | Subject: Retainer Renewal Offer | From: Maya Lin — "Moving to Q2 scope..."',
    privacyDefaultPrivate: true,
  },
  {
    id: 'ind_drive',
    mode: 'individual',
    lane: 'Work',
    name: 'Google Drive & Project Notes',
    subtitle: 'Briefs, proposals, creative docs, drafts',
    scopeDescription: 'We read document titles, modified dates, and text excerpts you explicitly share.',
    connectionKind: 'google_suite_staged',
    acceptedFormats: '.txt,.md,.csv,.json',
    pastePlaceholder: '2026-05-19 | Doc: Q3 Product Spec — "Decided to pause consulting to ship v1..."',
    privacyDefaultPrivate: false,
  },
  {
    id: 'ind_calendar',
    mode: 'individual',
    lane: 'Work',
    name: 'Google Calendar (.ics)',
    subtitle: 'Meeting density, travel blocks, deep-work windows',
    scopeDescription: 'We read event start/end timestamps and event titles to measure time load.',
    connectionKind: 'google_suite_staged',
    acceptedFormats: '.ics,.csv,.txt',
    pastePlaceholder: 'BEGIN:VEVENT / 2026-10-08: 6 back-to-back client syncs (7.5 hrs)',
    privacyDefaultPrivate: false,
  },
  {
    id: 'ind_linkedin',
    mode: 'individual',
    lane: 'Public',
    name: 'LinkedIn Posts & Milestones',
    subtitle: 'Public announcements, job moves, essays',
    scopeDescription: 'We read post dates and public copy to compare your outward story against private reality.',
    connectionKind: 'connector_staged',
    acceptedFormats: '.csv,.txt,.json',
    pastePlaceholder: '2026-09-12 | LinkedIn Post: "Thrilled to share our busiest Q3 yet — momentum never stops!"',
    privacyDefaultPrivate: false,
    isPublicSource: true,
  },
  {
    id: 'ind_instagram',
    mode: 'individual',
    lane: 'Public',
    name: 'Instagram Captions & Highlights',
    subtitle: 'Curated life snapshots and public stories',
    scopeDescription: 'We read caption text and dates you export — never followers or DMs.',
    connectionKind: 'connector_staged',
    acceptedFormats: '.json,.txt,.csv',
    pastePlaceholder: '2026-07-04 | Lisbon sunset reel — "Best summer reset."',
    privacyDefaultPrivate: false,
    isPublicSource: true,
  },
  {
    id: 'ind_photos',
    mode: 'individual',
    lane: 'Life',
    name: 'Photos & Camera Roll Dates',
    subtitle: 'Photo timestamps, filenames, or caption logs',
    scopeDescription: 'We extract file dates and filenames locally in your browser; image files never leave your device.',
    connectionKind: 'connector_staged',
    acceptedFormats: 'image/*,.txt,.csv,.json',
    pastePlaceholder: '2026-06-18 | kyoto_morning_walk.jpg — First morning offline in 4 months',
    privacyDefaultPrivate: false,
  },
  {
    id: 'ind_activity',
    mode: 'individual',
    lane: 'Life',
    name: 'Activity & Habit CSV',
    subtitle: 'Workouts, sleep hours, step counts, energy logs',
    scopeDescription: 'We read daily/weekly metrics and dates to spot physical correlates of burnout or surge.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.csv,.txt,.json',
    pastePlaceholder: '2026-10-15, avg_sleep_hrs=5.4, workouts=0, resting_hr=68',
    privacyDefaultPrivate: true,
  },
  {
    id: 'ind_journal',
    mode: 'individual',
    lane: 'Self',
    name: 'Journal & Voice Note Transcripts',
    subtitle: 'Dated reflections, voice memos, raw honesty',
    scopeDescription: 'Marked private by default. Never appears in your shareable story unless you toggle it public.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.txt,.md,.csv',
    pastePlaceholder: '2026-10-22: Said yes to another rush contract out of fear. Sleep is wrecked.',
    privacyDefaultPrivate: true,
  },

  // TEAM SOURCES
  {
    id: 'team_invoices',
    mode: 'team',
    lane: 'Revenue',
    name: 'Invoices & Sales Exports',
    subtitle: 'Stripe/CRM CSV, closed-won/lost deals, burn',
    scopeDescription: 'We read invoice dates, account tiers, deal values, and churn events.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.csv,.txt,.json',
    pastePlaceholder: '2026-04-18, Enterprise Renewal - Northstar, +$48,000 ARR\n2026-08-09, Churn - Acme Labs, -$18,000 ARR',
    privacyDefaultPrivate: true,
  },
  {
    id: 'team_project_logs',
    mode: 'team',
    lane: 'Delivery',
    name: 'Project Logs & Release History',
    subtitle: 'Sprint logs, incident timelines, ship dates',
    scopeDescription: 'We read milestone dates, cycle delays, outage logs, and scope changes.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.csv,.txt,.md,.json',
    pastePlaceholder: '2026-05-12 | Release v2.4 slipped 3 weeks due to billing migration.',
    privacyDefaultPrivate: false,
  },
  {
    id: 'team_drive',
    mode: 'team',
    lane: 'Delivery',
    name: 'Google Drive Specs & Postmortems',
    subtitle: 'PRDs, architecture RFCs, launch postmortems',
    scopeDescription: 'We read document dates, authors, and key decision paragraphs you provide.',
    connectionKind: 'google_suite_staged',
    acceptedFormats: '.txt,.md,.csv',
    pastePlaceholder: '2026-06-03 | RFC-14: Rewrote onboarding pipeline after activation drop.',
    privacyDefaultPrivate: false,
  },
  {
    id: 'team_retros',
    mode: 'team',
    lane: 'People',
    name: 'Team Retrospectives & 1:1 Notes',
    subtitle: 'Quarterly retros, morale signals, attrition',
    scopeDescription: 'Marked private by default. Protected from board/external exports unless unredacted.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.txt,.md,.csv',
    pastePlaceholder: '2026-09-28 | Q3 Retro: "3 engineers flagged context switching across 4 parallel bets."',
    privacyDefaultPrivate: true,
  },
  {
    id: 'team_calendar',
    mode: 'team',
    lane: 'People',
    name: 'Team Calendar (.ics)',
    subtitle: 'All-hands cadence, meeting hours, PTO blocks',
    scopeDescription: 'We read meeting counts, durations, and recurring blocks to gauge operational load.',
    connectionKind: 'google_suite_staged',
    acceptedFormats: '.ics,.csv,.txt',
    pastePlaceholder: '2026-10-01..10-31: Recurring sync load hit 24 hrs/week per IC.',
    privacyDefaultPrivate: false,
  },
  {
    id: 'team_tickets',
    mode: 'team',
    lane: 'Customers',
    name: 'Support Tickets & Escalations',
    subtitle: 'Ticket CSV, NPS verbatims, SLA breaches',
    scopeDescription: 'We read ticket dates, categories, severity, and customer verbatims.',
    connectionKind: 'upload_paste',
    acceptedFormats: '.csv,.txt,.json',
    pastePlaceholder: '2026-07-19, P1 Bug, Enterprise Export Timeout, Status: Escalated 4 days',
    privacyDefaultPrivate: true,
  },
  {
    id: 'team_gmail',
    mode: 'team',
    lane: 'Customers',
    name: 'Shared Gmail / Account Escalations',
    subtitle: 'Key customer emails, partner notices',
    scopeDescription: 'We read thread dates, subjects, and excerpts you choose to include.',
    connectionKind: 'google_suite_staged',
    acceptedFormats: '.txt,.csv',
    pastePlaceholder: '2026-08-04 | Subject: Contract Pause Notice | Client: Meridian Co',
    privacyDefaultPrivate: true,
  },
  {
    id: 'team_decisions',
    mode: 'team',
    lane: 'Decisions',
    name: 'Leadership Memos & Public Updates',
    subtitle: 'Strategy pivots, hiring freezes, LinkedIn company posts',
    scopeDescription: 'Compares outward company announcements against internal delivery and ticket reality.',
    connectionKind: 'connector_staged',
    acceptedFormats: '.txt,.md,.csv',
    pastePlaceholder: '2026-09-10 | Company LinkedIn: "Scaling fast across 3 new verticals!"',
    privacyDefaultPrivate: false,
    isPublicSource: true,
  },
];

export interface LaneCoverageStatus {
  lane: LaneName;
  status: 'strong' | 'partial' | 'missing';
  sourceCount: number;
  totalRecords: number;
  gapWarning: string | null;
}

export function computeLaneCoverage(
  mode: ReviewMode,
  connectedSources: ConnectedSourceState[]
): {
  lanes: LaneCoverageStatus[];
  overallScore: number;
  honestGapWarnings: string[];
  hasPublicAndPrivate: boolean;
} {
  const modeLanes = getLanesForMode(mode);
  const active = connectedSources.filter((s) => s.consented && s.rawContent.trim().length > 0);

  const lanes: LaneCoverageStatus[] = modeLanes.map((lane) => {
    const laneSources = active.filter((s) => s.lane === lane);
    const totalRecords = laneSources.reduce((acc, s) => acc + Math.max(1, s.recordCount), 0);
    const totalChars = laneSources.reduce((acc, s) => acc + s.rawContent.trim().length, 0);

    let status: 'strong' | 'partial' | 'missing' = 'missing';
    if (laneSources.length >= 2 || totalChars >= 450 || totalRecords >= 5) {
      status = 'strong';
    } else if (laneSources.length === 1) {
      status = 'partial';
    }

    let gapWarning: string | null = null;
    if (status === 'missing') {
      if (lane === 'Work' || lane === 'People') {
        gapWarning =
          mode === 'individual'
            ? 'No work or calendar connected — time-load and burnout claims will be marked weak.'
            : 'No team calendar or retros connected — capacity and morale claims will be weak.';
      } else if (lane === 'Money' || lane === 'Revenue') {
        gapWarning =
          mode === 'individual'
            ? 'No statements connected — financial consequence chains will be incomplete.'
            : 'No invoices or sales CSV connected — revenue attribution cannot be verified.';
      } else if (lane === 'Public') {
        gapWarning = 'No LinkedIn or Instagram connected — cannot detect public-vs-private gap.';
      } else if (lane === 'Life') {
        gapWarning = 'No photos or activity log connected — physical and travel context is missing.';
      } else if (lane === 'Self') {
        gapWarning = 'No journal connected — internal mood and motive cannot be verified.';
      } else if (lane === 'Customers') {
        gapWarning = 'No customer tickets connected — churn and sentiment claims are weak.';
      } else if (lane === 'Delivery') {
        gapWarning = 'No project logs connected — shipping velocity claims will be weak.';
      } else if (lane === 'Decisions') {
        gapWarning = 'No leadership memos or public updates connected — strategy shifts are inferred.';
      }
    } else if (status === 'partial') {
      gapWarning = `${lane} evidence is thin (${totalRecords} records) — analyst will qualify claims in this lane.`;
    }

    return { lane, status, sourceCount: laneSources.length, totalRecords, gapWarning };
  });

  const points = lanes.reduce((sum, l) => sum + (l.status === 'strong' ? 2 : l.status === 'partial' ? 1 : 0), 0);
  const overallScore = Math.round((points / (lanes.length * 2)) * 100);

  const honestGapWarnings = lanes.map((l) => l.gapWarning).filter((w): w is string => Boolean(w));

  const defsById = new Map(SOURCE_DEFINITIONS.map((d) => [d.id, d]));
  const hasPublic = active.some((s) => defsById.get(s.sourceId)?.isPublicSource);
  const hasPrivate = active.some((s) => defsById.get(s.sourceId)?.privacyDefaultPrivate);

  return {
    lanes,
    overallScore,
    honestGapWarnings,
    hasPublicAndPrivate: hasPublic && hasPrivate,
  };
}

export function estimateRecordsFromText(raw: string): number {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 4);
  return Math.max(lines.length, raw.trim() ? 1 : 0);
}

export function parseIcsSummary(icsText: string): string {
  const events: string[] = [];
  const blocks = icsText.split('BEGIN:VEVENT');
  for (const block of blocks.slice(1)) {
    const dtMatch = block.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/);
    const summaryMatch = block.match(/SUMMARY:(.+)/);
    if (dtMatch && summaryMatch) {
      events.push(`${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]} | Calendar: ${summaryMatch[1].trim()}`);
    }
  }
  return events.length > 0 ? events.join('\n') : icsText;
}

export function getSampleDossier(mode: ReviewMode): ConnectedSourceState[] {
  const now = new Date().toISOString();
  if (mode === 'individual') {
    return [
      {
        sourceId: 'ind_statements',
        name: 'Account Statements & Expense CSV',
        lane: 'Money',
        consented: true,
        consentScope: 'full_content',
        recordCount: 10,
        updatedAt: now,
        rawContent: `date,merchant,category,amount_usd,note
2026-01-18,Freelance Retainer - Studio North,Income,+6800,Stable baseline
2026-02-24,Design Tooling & Cloud Infra,Work,-420,Routine
2026-03-19,Delta Air & Lisbon Lodging,Travel,-2350,Working offsite
2026-04-06,Sublease Studio Office,Fixed,-1950,Committed 6-month lease after optimistic Q1
2026-05-22,Emergency Dental & Medical,Health,-1480,Unbudgeted out-of-pocket
2026-06-29,Retainer Paused - Studio North,Income,0,Client froze Q3 budget
2026-08-14,Rush Contract Deposit - FinTech App,Income,+5200,Took below usual rate to cover lease
2026-09-25,Late-night Delivery & Rideshares,Living,-940,Double normal monthly convenience spend
2026-10-19,Wellness & Physical Therapy,Health,-680,Neck strain during sprint
2026-11-28,Annual Tooling Consolidation,Work,+890,Cancelled 6 unused subscriptions`,
      },
      {
        sourceId: 'ind_calendar',
        name: 'Google Calendar (.ics)',
        lane: 'Work',
        consented: true,
        consentScope: 'metadata_only',
        recordCount: 8,
        updatedAt: now,
        rawContent: `2026-01-12 | Weekly deep-work block: 18 hrs/wk protected
2026-03-15 | Lisbon design sprint: 5 days, 2 client workshops
2026-04-10 | Signed Studio Office key pickup + 2 new advisory calls/wk
2026-06-30 | Empty Q3 retainer blocks — 14 unbooked hours suddenly open
2026-08-18 | FinTech Rush Kickoff — calendar jumped to 27 meetings/week
2026-09-21 | 4 consecutive 10-hour days; zero workout blocks on calendar
2026-10-14 | Missed sister's birthday dinner due to 8pm client deployment call
2026-11-18 | Reset calendar: capped external calls to Tue/Thu afternoons`,
      },
      {
        sourceId: 'ind_gmail',
        name: 'Gmail Threads & Correspondence',
        lane: 'Work',
        consented: true,
        consentScope: 'full_content',
        recordCount: 6,
        updatedAt: now,
        rawContent: `2026-02-10 | Subject: "Studio North Q2 Expansion" — Verbal green light on bigger scope; felt safe signing office lease.
2026-06-27 | Subject: "Q3 Budget Freeze Notice" — Studio North paused retainer with 5 days notice.
2026-08-11 | Subject: "Re: Urgent 8-week overhaul" — Accepted FinTech fixed-bid rush project at 20% discount to close cash gap.
2026-10-09 | Subject: "Scope additions for v1.2" — Absorbed 3 unbilled revisions without pushing back.
2026-11-04 | Subject: "Post-launch handover" — Shipped cleanly, client praised speed, declined extension.
2026-12-03 | Subject: "2027 Advisory Retainer Signed" — Two higher-margin 10hr/wk retainers starting Jan.`,
      },
      {
        sourceId: 'ind_linkedin',
        name: 'LinkedIn Posts & Milestones',
        lane: 'Public',
        consented: true,
        consentScope: 'full_content',
        recordCount: 5,
        updatedAt: now,
        rawContent: `2026-02-18 | "Opening a dedicated studio space this spring — betting big on independent craft."
2026-05-03 | "Grateful for deep creative flow and steady partner momentum in Q2."
2026-07-08 | "Taking July to intentionally step back and rethink Q3 product strategy." (Posted 10 days after losing main retainer)
2026-09-29 | "Head down shipping with an incredible FinTech team — busiest, most energized quarter yet!"
2026-12-08 | "Closing 2026 proud of the resilience. Excited to share what we built."`,
      },
      {
        sourceId: 'ind_activity',
        name: 'Activity & Habit CSV',
        lane: 'Life',
        consented: true,
        consentScope: 'full_content',
        recordCount: 7,
        updatedAt: now,
        rawContent: `period,avg_sleep_hrs,workouts_per_wk,avg_steps,notes
2026-01,7.4,4,8900,Steady winter baseline
2026-03,7.1,3,11200,Lisbon walking week
2026-05,6.8,3,7400,Medical recovery dip
2026-07,7.6,4,9100,Recovered sleep despite income anxiety
2026-09,5.5,0,3400,Peak FinTech sprint — sleep dropped 2 hrs/night
2026-10,5.3,1,3800,Neck tension + convenience food spike
2026-11,6.9,3,7800,Rebuilding sleep after declining extension`,
      },
      {
        sourceId: 'ind_journal',
        name: 'Journal & Voice Note Transcripts',
        lane: 'Self',
        consented: true,
        consentScope: 'full_content',
        recordCount: 7,
        updatedAt: now,
        rawContent: `2026-02-14: Signed the 6-month studio lease today. Feels validating, maybe slightly ahead of signed cash.
2026-04-20: Studio is quiet and gorgeous, doing my best design work of the last three years.
2026-06-28: Panicked when Studio North froze the retainer. Realized I had no 3-month buffer once rent hit.
2026-08-12: Took the FinTech rush gig purely out of scarcity fear. Ignored two red flags on scope boundaries.
2026-09-30: Posted on LinkedIn about being 'energized' while running on 5.5 hours of sleep and dreading every Slack ping.
2026-10-21: Missed family dinner again. This lease + discount pricing trap is entirely self-inflicted.
2026-11-22: Said no to the FinTech extension even though Q4 looked sparse. First honest boundary all year — immediately slept 8 hours.`,
      },
    ];
  }

  return [
    {
      sourceId: 'team_invoices',
      name: 'Invoices & Sales Exports',
      lane: 'Revenue',
      consented: true,
      consentScope: 'full_content',
      recordCount: 8,
      updatedAt: now,
      rawContent: `date,event,account,arr_delta_usd,notes
2026-01-22,New Logo,Vanguard Logistics,+36000,Core workflow tier
2026-03-11,Enterprise Expansion,Northstar Health,+64000,Promised custom audit export by June
2026-05-29,Mid-market Close,Kestrel Retail,+24000,Self-serve + onboarding
2026-06-18,Discounted Pilot,Apex Freight,+15000,Custom SSO demanded mid-quarter
2026-08-05,Contraction,Northstar Health,-22000,Dropped seats after delayed audit module
2026-09-14,Churn,Crestline Media,-18000,Cited unresolved export timeouts
2026-11-06,Renewal + Expansion,Vanguard Logistics,+28000,Loved v3 reliability fixes
2026-12-04,New Logo,HarborBio,+42000,Clean close using standardized scope`,
    },
    {
      sourceId: 'team_project_logs',
      name: 'Project Logs & Release History',
      lane: 'Delivery',
      consented: true,
      consentScope: 'full_content',
      recordCount: 7,
      updatedAt: now,
      rawContent: `2026-02-09 | Shipped v2.8 cleanly on schedule — 99.98% uptime in Q1.
2026-04-03 | Started 3 parallel custom enterprise tracks (Northstar audit, Apex SSO, mobile beta).
2026-06-14 | Northstar audit module slipped 6 weeks; core platform debt deferred.
2026-07-22 | P1 database export timeout outage (4.5 hrs) impacted 14 accounts.
2026-09-02 | Froze all custom one-off features; initiated 6-week reliability & test-coverage reset.
2026-10-24 | Shipped v3.0 stabilized export engine; p95 latency fell 68%.
2026-11-29 | Zero P1 incidents in Nov; cycle time returned to 4.2 days.`,
    },
    {
      sourceId: 'team_retros',
      name: 'Team Retrospectives & 1:1 Notes',
      lane: 'People',
      consented: true,
      consentScope: 'full_content',
      recordCount: 5,
      updatedAt: now,
      rawContent: `2026-03-27 | Q1 Retro: High morale, clear single roadmap focus, minimal weekend work.
2026-06-26 | Q2 Retro: "We said yes to three bespoke enterprise requests without adding headcount. Engineers feel whipsawed."
2026-08-19 | Senior backend lead gave 3-week notice citing sustained on-call fatigue and shifting priorities.
2026-09-25 | Q3 Retro: Relief after feature freeze, though sales team felt blindsided by paused custom pilots.
2026-12-09 | Q4 Retro: Calmest sprint cadence since Q1; team insists on a hard cap of 1 custom bet per quarter.`,
    },
    {
      sourceId: 'team_tickets',
      name: 'Support Tickets & Escalations',
      lane: 'Customers',
      consented: true,
      consentScope: 'full_content',
      recordCount: 6,
      updatedAt: now,
      rawContent: `2026-02-15 | Avg first response: 1.8 hrs | CSAT: 96%
2026-05-19 | Ticket spike (+42% MoM) around slow CSV exports and permission bugs.
2026-07-23 | 9 enterprise escalations from July 22 outage; Crestline flagged churn risk.
2026-08-14 | CSAT dipped to 79%; backlog hit 114 open tickets.
2026-10-29 | Backlog cleared to 19 tickets after v3.0 reliability release.
2026-11-20 | CSAT recovered to 94%; Vanguard praised stability.`,
    },
    {
      sourceId: 'team_decisions',
      name: 'Leadership Memos & Public Updates',
      lane: 'Decisions',
      consented: true,
      consentScope: 'full_content',
      recordCount: 5,
      updatedAt: now,
      rawContent: `2026-03-12 | Leadership Memo: Approved custom enterprise builds to hit H1 ARR target early.
2026-07-10 | Company LinkedIn Post: "Thrilled to announce rapid enterprise expansion across Healthcare & Freight!" (Published 12 days before P1 outage and while ticket backlog was surging).
2026-08-29 | Emergency Exec Decision: Killed mobile beta and custom SSO pilots; redirected 100% engineering to core reliability.
2026-11-12 | Board Prep Note: Instituted written "Scope Gate" — sales cannot commit custom engineering without VP Eng sign-off.`,
    },
  ];
}

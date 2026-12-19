import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  financialTransactions,
  importedFiles,
  normalizedEvents,
  socialConnections,
} from '../db/schema.ts';

export type CoverageStrength = 'STRONG' | 'PARTIAL' | 'MISSING';

export interface LaneCoverageRecord {
  lane: string;
  collectionCategory: 'financial' | 'social' | 'professional' | 'personal';
  status: CoverageStrength;
  connectedSources: number;
  importedFilesCount: number;
  recordCount: number;
  dateStart: string | null;
  dateEnd: string | null;
  monthsCovered: number[];
  lastSyncAt: string | null;
  importErrors: number;
  missingSummary: string;
  dataQualityNote: string;
}

export interface AssistantRecommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  lane: string;
  category: 'financial' | 'social' | 'professional' | 'personal';
  message: string;
  actionLabel: string;
  actionType: 'upload' | 'connect';
}

export async function assessUserCoverage(
  userId: number,
  mode: 'individual' | 'team',
  year: number
): Promise<{
  lanes: LaneCoverageRecord[];
  recommendations: AssistantRecommendation[];
  overallStrengthSummary: { strong: number; partial: number; missing: number };
  hasPublicAndPrivate: boolean;
}> {
  const laneConfig: { lane: string; category: 'financial' | 'social' | 'professional' | 'personal' }[] =
    mode === 'individual'
      ? [
          { lane: 'Money', category: 'financial' },
          { lane: 'Work', category: 'professional' },
          { lane: 'Public', category: 'social' },
          { lane: 'Life', category: 'personal' },
          { lane: 'Self', category: 'personal' },
        ]
      : [
          { lane: 'Revenue', category: 'financial' },
          { lane: 'Delivery', category: 'professional' },
          { lane: 'People', category: 'personal' },
          { lane: 'Customers', category: 'professional' },
          { lane: 'Decisions', category: 'social' },
        ];

  const [files, events, txRows, conns] = await Promise.all([
    db.select().from(importedFiles).where(eq(importedFiles.userId, userId)),
    db.select().from(normalizedEvents).where(eq(normalizedEvents.userId, userId)),
    db.select().from(financialTransactions).where(eq(financialTransactions.userId, userId)),
    db.select().from(socialConnections).where(eq(socialConnections.userId, userId)),
  ]);

  const yearPrefix = `${year}-`;
  const yearEvents = events.filter((e) => e.eventDate.startsWith(yearPrefix));
  const yearTx = txRows.filter((t) => t.txDate.startsWith(yearPrefix) && !t.isDuplicate);

  const lanes: LaneCoverageRecord[] = laneConfig.map(({ lane, category }) => {
    const laneEvents = yearEvents.filter((e) => e.category === lane);
    const laneFiles = files.filter((f) => f.lane === lane || (category === 'financial' && f.category === 'financial'));
    const laneErrors = laneFiles.filter((f) => f.status === 'failed').length;

    const matchingConns = conns.filter((c) => {
      if (c.status === 'disconnected') return false;
      if (
        (c.platform === 'google_workspace' ||
          c.platform === 'google_drive' ||
          c.platform === 'google_tasks' ||
          c.platform === 'gmail') &&
        (lane === 'Work' || lane === 'Delivery')
      ) {
        return true;
      }
      if (
        (c.platform === 'google_calendar' || c.platform === 'google_photos') &&
        (lane === 'Life' || lane === 'People')
      ) {
        return true;
      }
      if ((c.platform === 'instagram' || c.platform === 'linkedin') && (lane === 'Public' || lane === 'Decisions')) {
        return true;
      }
      return false;
    });

    const dates = laneEvents.map((e) => e.eventDate).sort();
    const monthsSet = new Set<number>();
    for (const d of dates) {
      const m = Number(d.slice(5, 7));
      if (m >= 1 && m <= 12) monthsSet.add(m);
    }
    const monthsCovered = Array.from(monthsSet).sort((a, b) => a - b);

    const recordCount = category === 'financial' ? Math.max(laneEvents.length, yearTx.length) : laneEvents.length;

    let status: CoverageStrength = 'MISSING';
    if (recordCount >= 12 && monthsCovered.length >= 4) {
      status = 'STRONG';
    } else if (recordCount >= 1 || matchingConns.length > 0) {
      status = 'PARTIAL';
    }

    const lastSyncDates = matchingConns
      .map((c) => c.lastSyncAt?.toISOString() ?? null)
      .filter((x): x is string => Boolean(x))
      .sort();

    let missingSummary = '';
    if (status === 'MISSING') {
      missingSummary = `No ${year} records in ${lane}. Analyst will not invent claims here.`;
    } else if (status === 'PARTIAL') {
      const missingMonths = 12 - monthsCovered.length;
      missingSummary = `${monthsCovered.length}/12 months represented (${missingMonths} months missing).`;
    } else {
      missingSummary = `Strong multi-month span (${monthsCovered.length}/12 months).`;
    }

    const dataQualityNote =
      laneErrors > 0
        ? `${laneErrors} failed import(s) need attention or retry.`
        : recordCount === 0
        ? 'No usable rows yet.'
        : category === 'financial'
        ? `${yearTx.filter((t) => t.needsReview).length} transaction(s) flagged for review.`
        : `${laneEvents.filter((e) => e.originType === 'live_api').length} live API · ${laneEvents.filter((e) => e.originType === 'imported').length} imported.`;

    return {
      lane,
      collectionCategory: category,
      status,
      connectedSources: matchingConns.length,
      importedFilesCount: laneFiles.filter((f) => f.status !== 'failed').length,
      recordCount,
      dateStart: dates[0] ?? null,
      dateEnd: dates[dates.length - 1] ?? null,
      monthsCovered,
      lastSyncAt: lastSyncDates[lastSyncDates.length - 1] ?? null,
      importErrors: laneErrors,
      missingSummary,
      dataQualityNote,
    };
  });

  // Intelligent Collection Assistant recommendations based STRICTLY on real coverage
  const recommendations: AssistantRecommendation[] = [];
  const monthName = (m: number) =>
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] || '';

  const finLane = lanes.find((l) => l.collectionCategory === 'financial');
  if (finLane) {
    if (finLane.status === 'MISSING') {
      recommendations.push({
        id: 'rec-fin-missing',
        priority: 'high',
        lane: finLane.lane,
        category: 'financial',
        message: `No ${year} financial statements imported yet. Upload bank, card, UPI, or invoice CSV/PDF files (IMPORTED FILES only).`,
        actionLabel: 'Upload financial files',
        actionType: 'upload',
      });
    } else if (finLane.status === 'PARTIAL' && finLane.monthsCovered.length > 0 && finLane.monthsCovered.length < 10) {
      const firstM = finLane.monthsCovered[0];
      const lastM = finLane.monthsCovered[finLane.monthsCovered.length - 1];
      recommendations.push({
        id: 'rec-fin-partial',
        priority: 'medium',
        lane: finLane.lane,
        category: 'financial',
        message: `Your financial history covers ${monthName(firstM)} to ${monthName(lastM)}. Upload remaining ${year} statements to complete cash-flow trends.`,
        actionLabel: 'Add missing statements',
        actionType: 'upload',
      });
    }
    const needsRev = yearTx.filter((t) => t.needsReview).length;
    if (needsRev > 0) {
      recommendations.push({
        id: 'rec-fin-review',
        priority: 'medium',
        lane: finLane.lane,
        category: 'financial',
        message: `${needsRev} imported transaction${needsRev === 1 ? '' : 's'} have uncertain classifications. Review them to avoid miscounting transfers as income.`,
        actionLabel: 'Review transactions',
        actionType: 'upload',
      });
    }
  }

  const pubLaneForLi = lanes.find((l) => l.collectionCategory === 'social');
  const linkedInEvents = yearEvents.filter((e) => e.sourcePlatform === 'linkedin');
  const instagramEvents = yearEvents.filter((e) => e.sourcePlatform === 'instagram');
  if (linkedInEvents.length === 0 && pubLaneForLi) {
    recommendations.push({
      id: 'rec-li-import',
      priority: 'high',
      lane: mode === 'team' ? 'Decisions' : 'Public',
      category: 'social',
      message: 'Mandatory: Import your LinkedIn archive (ZIP, CSV, JSON, HTML, or PDF) to map career milestones and publishing themes.',
      actionLabel: 'Import LinkedIn History',
      actionType: 'upload',
    });
  }
  if (instagramEvents.length === 0 && pubLaneForLi) {
    recommendations.push({
      id: 'rec-ig-import',
      priority: 'high',
      lane: mode === 'team' ? 'Decisions' : 'Public',
      category: 'social',
      message: 'Mandatory: Import your Instagram data export (ZIP, JSON, CSV, HTML, or PDF) to complete public-vs-private insights.',
      actionLabel: 'Import Instagram History',
      actionType: 'upload',
    });
  }

  const workLane = lanes.find((l) => l.lane === 'Work' || l.lane === 'Delivery');
  if (workLane && workLane.status === 'MISSING') {
    recommendations.push({
      id: 'rec-work-missing',
      priority: 'high',
      lane: workLane.lane,
      category: 'professional',
      message: 'Upload calendar exports (.ics), project logs, tickets, or work CSV/PDF files to map time load and outcomes.',
      actionLabel: 'Upload work exports',
      actionType: 'upload',
    });
  }

  const selfLane = lanes.find((l) => l.lane === 'Self' || l.lane === 'People');
  if (selfLane && selfLane.status === 'MISSING') {
    recommendations.push({
      id: 'rec-self-missing',
      priority: 'low',
      lane: selfLane.lane,
      category: 'personal',
      message:
        mode === 'individual'
          ? 'No private journal or notes imported yet. Adding dated reflections unlocks honest mood-and-motive chains.'
          : 'No retrospectives or 1:1 notes uploaded yet. Morale and retention claims will remain weak without them.',
      actionLabel: mode === 'individual' ? 'Upload journal notes' : 'Upload retros',
      actionType: 'upload',
    });
  }

  const pubLane = lanes.find((l) => l.collectionCategory === 'social');
  const hasPublic = Boolean(pubLane && pubLane.recordCount > 0);
  const hasPrivate = yearEvents.some((e) => e.privacyClassification === 'private');

  return {
    lanes,
    recommendations: recommendations.slice(0, 5),
    overallStrengthSummary: {
      strong: lanes.filter((l) => l.status === 'STRONG').length,
      partial: lanes.filter((l) => l.status === 'PARTIAL').length,
      missing: lanes.filter((l) => l.status === 'MISSING').length,
    },
    hasPublicAndPrivate: hasPublic && hasPrivate,
  };
}

import {
  AskMessage,
  ConnectedSourceState,
  ReviewMode,
  YearReviewAnalysis,
} from '../types/review';

const STORAGE_KEY = 'annals_year_review_workspace_v1';

export interface PersistedWorkspaceState {
  mode: ReviewMode | null;
  year: number;
  ownerLabel: string;
  sourcesByMode: Record<ReviewMode, ConnectedSourceState[]>;
  analysisByMode: Record<ReviewMode, YearReviewAnalysis | null>;
  askHistoryByMode: Record<ReviewMode, AskMessage[]>;
}

const DEFAULT_STATE: PersistedWorkspaceState = {
  mode: null,
  year: 2026,
  ownerLabel: '',
  sourcesByMode: {
    individual: [],
    team: [],
  },
  analysisByMode: {
    individual: null,
    team: null,
  },
  askHistoryByMode: {
    individual: [],
    team: [],
  },
};

export function loadWorkspaceState(): PersistedWorkspaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
    return {
      mode: parsed.mode === 'individual' || parsed.mode === 'team' ? parsed.mode : null,
      year: typeof parsed.year === 'number' ? parsed.year : 2026,
      ownerLabel: typeof parsed.ownerLabel === 'string' ? parsed.ownerLabel : '',
      sourcesByMode: {
        individual: Array.isArray(parsed.sourcesByMode?.individual) ? parsed.sourcesByMode.individual : [],
        team: Array.isArray(parsed.sourcesByMode?.team) ? parsed.sourcesByMode.team : [],
      },
      analysisByMode: {
        individual: parsed.analysisByMode?.individual ?? null,
        team: parsed.analysisByMode?.team ?? null,
      },
      askHistoryByMode: {
        individual: Array.isArray(parsed.askHistoryByMode?.individual) ? parsed.askHistoryByMode.individual : [],
        team: Array.isArray(parsed.askHistoryByMode?.team) ? parsed.askHistoryByMode.team : [],
      },
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveWorkspaceState(state: PersistedWorkspaceState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function clearWorkspaceState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export interface RedactedShareSnapshot {
  year: number;
  mode: ReviewMode;
  ownerLabel: string;
  headline: string;
  narrative: string;
  directorNote: string;
  redactedCount: number;
  publicNodes: {
    id: string;
    date: string;
    month: number;
    lane: string;
    title: string;
    whatHappened: string;
    isTurningPoint: boolean;
    sourceName: string;
  }[];
  patternBands: {
    label: string;
    startMonth: number;
    endMonth: number;
    zoneType: string;
    description: string;
  }[];
}

export function buildRedactedShareSnapshot(analysis: YearReviewAnalysis): RedactedShareSnapshot {
  const publicNodes = analysis.nodes.filter((n) => !n.private);
  const redactedCount = analysis.nodes.length - publicNodes.length;

  return {
    year: analysis.year,
    mode: analysis.mode,
    ownerLabel: analysis.ownerLabel,
    headline: analysis.summary.headline,
    narrative: analysis.summary.narrative,
    directorNote: analysis.summary.directorNote,
    redactedCount,
    publicNodes: publicNodes.map((n) => ({
      id: n.id,
      date: n.date,
      month: n.month,
      lane: n.lane,
      title: n.title,
      whatHappened: n.whatHappened,
      isTurningPoint: n.isTurningPoint,
      sourceName: n.sourceName,
    })),
    patternBands: analysis.patternBands.map((b) => ({
      label: b.label,
      startMonth: b.startMonth,
      endMonth: b.endMonth,
      zoneType: b.zoneType,
      description: b.description,
    })),
  };
}

export function encodeShareUrl(snapshot: RedactedShareSnapshot): string {
  const json = JSON.stringify(snapshot);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#story=${encoded}`;
}

export function decodeShareHash(hash: string): RedactedShareSnapshot | null {
  try {
    if (!hash.startsWith('#story=')) return null;
    const raw = hash.slice('#story='.length).replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(raw);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as RedactedShareSnapshot;
    if (!parsed || !Array.isArray(parsed.publicNodes)) return null;
    return parsed;
  } catch {
    return null;
  }
}

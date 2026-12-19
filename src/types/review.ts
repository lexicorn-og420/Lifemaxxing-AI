export type ReviewMode = 'individual' | 'team';

export type ConfidenceLevel = 'strong' | 'weak' | 'guess';

export type IndividualLane = 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
export type TeamLane = 'Revenue' | 'Delivery' | 'People' | 'Customers' | 'Decisions';
export type LaneName = IndividualLane | TeamLane;

export type ConsentScope = 'metadata_only' | 'full_content';

export interface SourceDefinition {
  id: string;
  mode: ReviewMode;
  lane: LaneName;
  name: string;
  subtitle: string;
  scopeDescription: string;
  connectionKind: 'upload_paste' | 'google_suite_staged' | 'connector_staged';
  acceptedFormats: string;
  pastePlaceholder: string;
  privacyDefaultPrivate: boolean;
  isPublicSource?: boolean;
}

export interface ConnectedSourceState {
  sourceId: string;
  name: string;
  lane: LaneName;
  consented: boolean;
  consentScope: ConsentScope;
  rawContent: string;
  fileName?: string;
  recordCount: number;
  dateSpanLabel?: string;
  updatedAt: string;
}

export interface TimelineNode {
  id: string;
  date: string; // YYYY-MM-DD
  month: number; // 1-12
  week: number; // 1-52
  lane: LaneName;
  title: string;
  whatHappened: string;
  sourceName: string;
  sourceId: string;
  exactQuote: string;
  confidence: ConfidenceLevel;
  impact: number; // 1 to 5
  isTurningPoint: boolean;
  turningPointRank?: number;
  ledToIds: string[];
  causedByIds: string[];
  causalNote?: string;
  private: boolean;
}

export interface CrossSourceChainLink {
  stepType: 'decision' | 'consequence' | 'cost' | 'mood' | 'next_decision';
  nodeId: string;
  sourceName: string;
  lane: LaneName;
  date: string;
  summary: string;
}

export interface CrossSourceChain {
  id: string;
  title: string;
  narrative: string;
  confidence: ConfidenceLevel;
  links: CrossSourceChainLink[];
}

export interface PatternBand {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  startMonth: number;
  endMonth: number;
  zoneType: 'building' | 'drain' | 'drift' | 'surge' | 'reset';
  lane: string;
  description: string;
  evidenceNodeIds: string[];
  confidence: ConfidenceLevel;
}

export interface ChallengeExchange {
  id: string;
  timestamp: string;
  userChallenge: string;
  stance: 'conceded' | 'partially_revised' | 'defended';
  analystResponse: string;
  revisionNote: string;
}

export interface ReviewInsight {
  id: string;
  category: 'pattern' | 'turning_point' | 'blind_spot' | 'public_private_gap';
  title: string;
  claim: string;
  nuance: string;
  confidence: ConfidenceLevel;
  evidenceGapNote?: string;
  evidenceSummary: string;
  evidenceNodeIds: string[];
  publicClaim?: string;
  privateReality?: string;
  revisionNote?: string;
  challengeHistory?: ChallengeExchange[];
}

export interface PlanMilestone {
  id: string;
  action: string;
  targetMetric: string;
  linkedInsightId: string;
  linkedInsightTitle: string;
  lane: LaneName;
}

export interface QuarterPlan {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  theme: string;
  focus: string;
  milestones: PlanMilestone[];
}

export interface NextYearPlan {
  thesis: string;
  generatedFromRevisionCount: number;
  quarterlyMilestones: QuarterPlan[];
}

export interface BoardWin {
  title: string;
  detail: string;
  metric: string;
  linkedNodeIds: string[];
}

export interface BoardMiss {
  title: string;
  rootCause: string;
  linkedNodeIds: string[];
}

export interface BoardRisk {
  risk: string;
  severity: 'high' | 'medium' | 'low';
  mitigation: string;
}

export interface BoardRecommendation {
  action: string;
  owner: string;
  horizon: string;
  linkedInsightId: string;
}

export interface BoardReport {
  executiveSummary: string;
  wins: BoardWin[];
  misses: BoardMiss[];
  structuralRisks: BoardRisk[];
  capitalAndTimeAllocation: string;
  boardRecommendations: BoardRecommendation[];
}

export interface YearReviewAnalysis {
  year: number;
  mode: ReviewMode;
  ownerLabel: string;
  analyzedAt: string;
  summary: {
    headline: string;
    narrative: string;
    dominantArc: string;
    coverageHonestyNote: string;
    directorNote: string;
  };
  monthGrades: {
    month: number;
    grade: 'warm' | 'neutral' | 'drain';
    caption: string;
  }[];
  nodes: TimelineNode[];
  chains: CrossSourceChain[];
  patternBands: PatternBand[];
  insights: ReviewInsight[];
  nextYearPlan: NextYearPlan;
  boardReport?: BoardReport;
}

export interface AskCitation {
  nodeId: string;
  nodeTitle: string;
  date: string;
  relevance: string;
}

export interface AskMessage {
  id: string;
  role: 'user' | 'analyst';
  text: string;
  confidence?: ConfidenceLevel;
  evidenceGapWarning?: string;
  citations?: AskCitation[];
  followUpQuestions?: string[];
  timestamp: string;
}

export type AppScreen =
  | 'landing'
  | 'onboarding'
  | 'connect'
  | 'workspace'
  | 'story_preview';

export type WorkspaceTab = 'timeline' | 'insights' | 'plan' | 'export';

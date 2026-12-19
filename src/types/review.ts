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

export type MilestoneOriginTag = 'From History' | 'Wants' | 'Uses Asset' | 'Acquires';

export interface PlanMilestone {
  id: string;
  action: string;
  targetMetric: string;
  linkedInsightId: string;
  linkedInsightTitle: string;
  lane: LaneName;
  originTag?: MilestoneOriginTag;
  pillarNote?: string;
}

export interface HabitSystem {
  id: string;
  title: string;
  cadence: string;
  lane: LaneName;
  trigger: string;
  why: string;
}

export interface WeeklyRhythmSlot {
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  block: string;
  lane: LaneName;
  intensity: number; // 1-5
}

export interface QuarterPlan {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  theme: string;
  focus: string;
  goalLabel?: string;
  milestones: PlanMilestone[];
}

export interface NextYearPlan {
  thesis: string;
  generatedFromRevisionCount: number;
  quarterlyMilestones: QuarterPlan[];
  weeklyRhythm?: WeeklyRhythmSlot[];
  habitSystems?: HabitSystem[];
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

export interface GoalItem {
  id: string;
  title: string;
  lane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
  detail?: string;
  priority?: 'high' | 'medium' | 'low';
}

export interface UserGoalProfile {
  year: number;
  wants: GoalItem[];
  assets: GoalItem[];
  acquisitions: GoalItem[];
  constraintsText: string;
  planningHorizon: string;
  updatedAt?: string;
}

export interface WeeklyCheckinRecord {
  id: number;
  year: number;
  weekNumber: number;
  checkinDate: string;
  energyScore: number;
  focusNote: string | null;
  winsNote: string | null;
  blockerNote: string | null;
  completedFocusItems: string[];
  createdAt: string;
}

export interface MemorySearchHit {
  id: number;
  sourceTable: string;
  sourceId: string;
  sourceType: string;
  sourceLabel: string;
  eventDate: string;
  lane: string;
  privacyClassification: string;
  content: string;
  similarity: number;
}

export interface RagStats {
  totalChunks: number;
  totalEvents: number;
  bySourceType: Record<string, number>;
  byLane: Record<string, number>;
  recentChunks: Array<{
    id: number;
    sourceType: string;
    sourceLabel: string;
    eventDate: string;
    lane: string;
    privacyClassification: string;
    preview: string;
    createdAt: string;
  }>;
}

export interface DbUserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  activeMode: string;
  activeYear: number;
  ownerLabel: string | null;
  registrationStatus: 'pending_consent' | 'active';
  registeredAt: string | null;
  termsAcceptedAt: string | null;
  privacyPolicyVersion: string | null;
}


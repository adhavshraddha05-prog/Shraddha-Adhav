export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  company: string;
  bio: string;
  emailVerified: boolean;
  authProvider: 'local' | 'supabase' | 'demo';
  createdAt: string;
}

export interface StartupIdeaInput {
  startupName: string;
  description: string;
  problemStatement: string;
  proposedSolution: string;
  targetAudience: string;
  industry: string;
  location: string;
  estimatedInvestment: number;
  revenueModel: string;
  productPricing: number;
  existingCompetitors: string;
  uniqueFeatures: string;
  customerValidation: string;
}

export interface CategoryPrediction {
  category: string;
  probability: number;
}

export interface SimilarStartupMatch {
  name: string;
  category: string;
  similarity: number;
  matchedTerms: string[];
  outcomeLesson: string;
  differentiationGap: string;
}

export interface CompetitorItem {
  name: string;
  positioning: string;
  pricingTier: string;
  strength: string;
  weakness: string;
  yourAdvantage: string;
}

export interface DimensionScore {
  dimension: string;
  score: number;
  benchmark: number;
}

export interface SwotAnalysis {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
}

export interface RoadmapPhase {
  phase: string;
  timeline: string;
  objective: string;
  deliverables: string[];
}

export interface ChecklistTask {
  id: string;
  title: string;
  category: 'Validation' | 'Product' | 'Financial' | 'Investor';
  impactPoints: number;
  completed: boolean;
}

export interface FinancialParameters {
  initialCapital: number;
  monthlyFixedBurn: number;
  cac: number;
  monthlyArpu: number;
  monthlyChurnPct: number;
  initialCustomers: number;
  monthlyGrowthPct: number;
  grossMarginPct: number;
}

export interface MonthlyProjectionPoint {
  month: number;
  label: string;
  customers: number;
  revenue: number;
  expenses: number;
  netCashFlow: number;
  cashBalance: number;
}

export interface CapitalAllocationItem {
  category: string;
  amount: number;
  percentage: number;
}

export interface FinancialSummary {
  breakEvenMonth: number | null;
  breakEvenCustomers: number;
  runwayMonths: number;
  ltv: number;
  cac: number;
  ltvCacRatio: number;
  paybackMonths: number;
  projectedArrYear1: number;
  projectedArrYear2: number;
  recommendedSeedAsk: number;
  allocation: CapitalAllocationItem[];
  projections: MonthlyProjectionPoint[];
  scenarios: {
    name: 'Conservative' | 'Base Case' | 'Optimistic';
    year1Arr: number;
    breakEvenMonth: number | null;
    endCash: number;
  }[];
}

export interface ScoreSnapshot {
  timestamp: string;
  label: string;
  feasibilityScore: number;
  marketPotentialScore: number;
  financialViabilityScore: number;
  investorReadinessScore: number;
}

export interface PitchSlide {
  id: string;
  slideNumber: number;
  title: string;
  subtitle: string;
  bullets: string[];
  metricHighlight?: string;
  speakerNotes: string;
}

export interface InterviewMessage {
  id: string;
  question: string;
  answer: string;
  persona: 'Seed Angel' | 'Series A VC' | 'Technical Partner';
  scores: {
    clarity: number;
    quantitativeRigor: number;
    defensibility: number;
    overall: number;
  };
  feedback: string;
  createdAt: string;
}

export interface StartupAnalysisResult {
  summary: string;
  predictedCategory: string;
  categoryConfidence: number;
  categoryDistribution: CategoryPrediction[];
  marketPotentialScore: number;
  feasibilityScore: number;
  financialViabilityScore: number;
  investorReadinessScore: number;
  riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'High';
  verdict: string;
  mlFeatureVector: { label: string; value: number }[];
  dimensionScores: DimensionScore[];
  similarStartups: SimilarStartupMatch[];
  competitors: CompetitorItem[];
  swot: SwotAnalysis;
  recommendations: string[];
  roadmap: RoadmapPhase[];
  geminiEnriched?: {
    executiveThesis: string;
    investorHook: string;
    criticalRisks: string[];
  };
}

export interface StartupProject {
  id: string;
  userId: string;
  input: StartupIdeaInput;
  analysis: StartupAnalysisResult;
  financialParams: FinancialParameters;
  financialSummary: FinancialSummary;
  checklist: ChecklistTask[];
  scoreHistory: ScoreSnapshot[];
  pitchDeck: PitchSlide[];
  generatedPitchDecksCount: number;
  interviewHistory: InterviewMessage[];
  status: 'Active' | 'Completed' | 'Needs Pivot';
  createdAt: string;
  updatedAt: string;
}

export interface ActivityItem {
  id: string;
  type: 'analysis' | 'financial' | 'interview' | 'pitch_deck' | 'milestone';
  projectName: string;
  description: string;
  timestamp: string;
}

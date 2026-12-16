import * as tf from '@tensorflow/tfjs';
import type {
  CategoryPrediction,
  ChecklistTask,
  CompetitorItem,
  DimensionScore,
  PitchSlide,
  RoadmapPhase,
  SimilarStartupMatch,
  StartupAnalysisResult,
  StartupIdeaInput,
  SwotAnalysis,
} from '../types/startup.ts';
import { calculateFinancialSummary, deriveDefaultFinancialParams } from './financialEngine.ts';

// ---------------------------------------------------------------------------
// 1. Curated Startup Benchmark & Training Corpus (JavaScript ML Dataset)
// ---------------------------------------------------------------------------
export interface BenchmarkStartup {
  name: string;
  category: string;
  corpusText: string;
  outcomeLesson: string;
  moat: string;
  pricingHint: string;
}

const STARTUP_CATEGORIES = [
  'B2B SaaS & AI',
  'FinTech',
  'HealthTech',
  'EdTech',
  'E-Commerce & D2C',
  'CleanTech & Climate',
  'Logistics & Supply Chain',
  'Cybersecurity',
] as const;

const TRAINING_SAMPLES: { category: string; text: string }[] = [
  // B2B SaaS & AI
  { category: 'B2B SaaS & AI', text: 'automated workflow software saas enterprise b2b analytics dashboard crm api integration productivity team collaboration' },
  { category: 'B2B SaaS & AI', text: 'machine learning copilot code review developer tooling cloud deployment observability automation subscription' },
  { category: 'B2B SaaS & AI', text: 'no-code data pipeline bi reporting sql warehouse connector b2b recurring revenue seat pricing' },
  { category: 'B2B SaaS & AI', text: 'hr recruitment screening ats onboarding payroll workflow automation mid-market companies' },
  // FinTech
  { category: 'FinTech', text: 'payment gateway checkout upi api merchant settlement fraud detection treasury invoicing fintech' },
  { category: 'FinTech', text: 'micro investing wealth management portfolio rebalancing robo advisor retail tax loss harvesting' },
  { category: 'FinTech', text: 'sme working capital credit underwriting invoice factoring expense corporate card bookkeeping' },
  { category: 'FinTech', text: 'cross border remittance forex compliance kyc aml banking ledger digital wallet' },
  // HealthTech
  { category: 'HealthTech', text: 'telemedicine patient triage electronic health records ehr clinic scheduling diagnostics prescription' },
  { category: 'HealthTech', text: 'wearable remote patient monitoring chronic disease diabetes cardiac care hospital alert' },
  { category: 'HealthTech', text: 'mental health therapy coaching wellness personalized care clinician marketplace' },
  { category: 'HealthTech', text: 'pharmacy inventory lab report pathology imaging radiology ai screening healthcare' },
  // EdTech
  { category: 'EdTech', text: 'adaptive learning personalized tutoring exam prep student assessment interactive curriculum coding bootcamp' },
  { category: 'EdTech', text: 'university skill certification upskilling cohort mentorship corporate lms training platform' },
  { category: 'EdTech', text: 'language acquisition gamified flashcards speech pronunciation feedback classroom teacher tools' },
  { category: 'EdTech', text: 'stem simulation virtual lab robotics electronics education school k12 district' },
  // E-Commerce & D2C
  { category: 'E-Commerce & D2C', text: 'direct to consumer skincare sustainable apparel brand subscription box storefront checkout' },
  { category: 'E-Commerce & D2C', text: 'hyperlocal quick commerce grocery delivery dark store inventory curated marketplace' },
  { category: 'E-Commerce & D2C', text: 'virtual try on size recommendation fashion retail personalization return reduction' },
  { category: 'E-Commerce & D2C', text: 'artisan specialty coffee snacks omni-channel d2c retention loyalty commerce' },
  // CleanTech & Climate
  { category: 'CleanTech & Climate', text: 'solar microgrid battery storage ev charging fleet electrification smart grid energy efficiency' },
  { category: 'CleanTech & Climate', text: 'carbon accounting scope 3 emissions esg reporting supply chain sustainability audit' },
  { category: 'CleanTech & Climate', text: 'plastic recycling circular packaging biodegradable materials waste recovery water treatment' },
  { category: 'CleanTech & Climate', text: 'precision agriculture soil sensor irrigation drone crop yield climate resilience' },
  // Logistics & Supply Chain
  { category: 'Logistics & Supply Chain', text: 'fleet tracking route optimization last mile delivery warehouse robotics cold chain freight' },
  { category: 'Logistics & Supply Chain', text: 'demand forecasting inventory replenishment supplier procurement port customs clearance' },
  { category: 'Logistics & Supply Chain', text: 'b2b trucking load matching telematics fuel efficiency dispatch logistics platform' },
  { category: 'Logistics & Supply Chain', text: '3pl fulfillment packaging automation cross dock shipping label carrier aggregation' },
  // Cybersecurity
  { category: 'Cybersecurity', text: 'zero trust identity access management cloud security posture vulnerability scanner soc' },
  { category: 'Cybersecurity', text: 'phishing detection endpoint threat intelligence ransomware defense siem compliance' },
  { category: 'Cybersecurity', text: 'api security penetration testing devsecops secrets scanning container firewall' },
  { category: 'Cybersecurity', text: 'gdpr privacy data governance encryption audit trail enterprise risk posture' },
];

export const BENCHMARK_STARTUPS: BenchmarkStartup[] = [
  {
    name: 'Linear',
    category: 'B2B SaaS & AI',
    corpusText: 'issue tracking product roadmap software engineering teams fast keyboard workflow sprint analytics',
    outcomeLesson: 'Won engineering teams through speed, opinionated workflows, and zero-bloat UX.',
    moat: 'Workflow speed + deep Git/CI integrations',
    pricingHint: '$8–$16/seat/month',
  },
  {
    name: 'Notion',
    category: 'B2B SaaS & AI',
    corpusText: 'all in one workspace docs wiki knowledge base project database team collaboration templates',
    outcomeLesson: 'Bottom-up PLG adoption via community templates scaled into enterprise seats.',
    moat: 'Modular block architecture + template ecosystem',
    pricingHint: 'Freemium + $10/user/mo',
  },
  {
    name: 'Razorpay',
    category: 'FinTech',
    corpusText: 'payment gateway developer api merchant checkout upi subscriptions payouts compliance invoicing',
    outcomeLesson: 'Developer-first integration documentation captured startups before expanding into banking.',
    moat: 'Multi-rail payment routing + SME financial suite',
    pricingHint: '2% transaction fee',
  },
  {
    name: 'Ramp',
    category: 'FinTech',
    corpusText: 'corporate card expense automation accounting bill pay procurement cost savings finance team',
    outcomeLesson: 'Positioned around saving customers money rather than just credit rewards.',
    moat: 'Real-time spend telemetry + ERP ledger sync',
    pricingHint: 'Interchange + SaaS tier',
  },
  {
    name: 'Practo',
    category: 'HealthTech',
    corpusText: 'doctor appointment booking teleconsultation clinic management patient records diagnostics pharmacy',
    outcomeLesson: 'Solved clinic SaaS scheduling first to lock in doctor supply before consumer marketplace.',
    moat: 'Two-sided clinic SaaS + patient network',
    pricingHint: 'Clinic SaaS + booking fee',
  },
  {
    name: 'Abridge',
    category: 'HealthTech',
    corpusText: 'clinical ambient voice transcription medical documentation ehr summary physician workflow',
    outcomeLesson: 'Integrated directly inside hospital EHR workflows to eliminate physician burnout.',
    moat: 'Clinical accuracy + Epic/Cerner EHR integration',
    pricingHint: '$250–$400/clinician/mo',
  },
  {
    name: 'Duolingo',
    category: 'EdTech',
    corpusText: 'gamified language learning daily streaks adaptive spaced repetition mobile practice audio',
    outcomeLesson: 'Consumer habit loops and viral retention drove organic growth with tiny CAC.',
    moat: 'Behavioral telemetry dataset + streak retention',
    pricingHint: 'Freemium + $7–$13/mo',
  },
  {
    name: 'Coursera',
    category: 'EdTech',
    corpusText: 'university online courses professional certificates enterprise upskilling career credentials',
    outcomeLesson: 'Institutional brand partnerships created immediate trust with employers and learners.',
    moat: 'Accredited university & enterprise catalog',
    pricingHint: '$49/mo or annual pass',
  },
  {
    name: 'Zepto',
    category: 'E-Commerce & D2C',
    corpusText: '10 minute grocery delivery dark store hyperlocal inventory urban logistics quick commerce',
    outcomeLesson: 'Unit economics depended on dense dark-store throughput and high basket margin.',
    moat: 'Hyperlocal micro-fulfillment density',
    pricingHint: 'Delivery margin + basket AOV',
  },
  {
    name: 'Watershed',
    category: 'CleanTech & Climate',
    corpusText: 'enterprise carbon accounting scope 3 emissions climate reporting audit supply chain esg',
    outcomeLesson: 'Regulatory mandates turned climate tracking into a CFO-level enterprise budget item.',
    moat: 'Audit-grade emissions factor engine',
    pricingHint: 'Annual enterprise contract',
  },
  {
    name: 'Flexport',
    category: 'Logistics & Supply Chain',
    corpusText: 'freight forwarding customs visibility container tracking supply chain inventory logistics portal',
    outcomeLesson: 'Combined digital visibility software with physical freight operations for sticky revenue.',
    moat: 'Customs data graph + carrier network',
    pricingHint: 'Freight margin + SaaS platform',
  },
  {
    name: 'Wiz',
    category: 'Cybersecurity',
    corpusText: 'agentless cloud security posture vulnerability graph scanning kubernetes aws compliance',
    outcomeLesson: 'Zero-friction 5-minute agentless onboarding unlocked explosive enterprise ACV growth.',
    moat: 'Cross-cloud risk graph correlation',
    pricingHint: 'Annual workload tier',
  },
];

// ---------------------------------------------------------------------------
// 2. Text Preprocessing, Tokenizer & TF-IDF Vectorizer
// ---------------------------------------------------------------------------
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'with', 'to', 'of', 'in', 'on',
  'at', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'this',
  'that', 'these', 'those', 'it', 'its', 'we', 'our', 'you', 'your', 'they',
  'their', 'as', 'into', 'via', 'can', 'will', 'using', 'used', 'platform',
  'solution', 'startup', 'company', 'business', 'product', 'service', 'users',
  'customers', 'helps', 'help', 'make', 'makes', 'more', 'most', 'new', 'based',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function buildInputText(input: StartupIdeaInput): string {
  return [
    input.startupName,
    input.industry,
    input.description,
    input.problemStatement,
    input.proposedSolution,
    input.uniqueFeatures,
    input.targetAudience,
    input.revenueModel,
  ].join(' ');
}

// ---------------------------------------------------------------------------
// 3. Multinomial Naive Bayes Classifier (Custom JS Implementation)
// ---------------------------------------------------------------------------
export function classifyStartupCategory(input: StartupIdeaInput): {
  predictedCategory: string;
  confidence: number;
  distribution: CategoryPrediction[];
} {
  const vocab = new Set<string>();
  const classWordCounts = new Map<string, Map<string, number>>();
  const classTotalWords = new Map<string, number>();
  const classDocCounts = new Map<string, number>();

  for (const cat of STARTUP_CATEGORIES) {
    classWordCounts.set(cat, new Map());
    classTotalWords.set(cat, 0);
    classDocCounts.set(cat, 0);
  }

  for (const sample of TRAINING_SAMPLES) {
    const tokens = tokenize(sample.text);
    const wordMap = classWordCounts.get(sample.category)!;
    classDocCounts.set(sample.category, (classDocCounts.get(sample.category) || 0) + 1);
    for (const token of tokens) {
      vocab.add(token);
      wordMap.set(token, (wordMap.get(token) || 0) + 1);
      classTotalWords.set(sample.category, (classTotalWords.get(sample.category) || 0) + 1);
    }
  }

  const inputTokens = tokenize(buildInputText(input));
  const vocabSize = Math.max(1, vocab.size);
  const totalDocs = TRAINING_SAMPLES.length;

  const logProbs: { category: string; logProb: number }[] = [];

  for (const cat of STARTUP_CATEGORIES) {
    const docCount = classDocCounts.get(cat) || 1;
    let logProb = Math.log(docCount / totalDocs);
    const wordMap = classWordCounts.get(cat)!;
    const totalWords = classTotalWords.get(cat) || 0;

    // Gentle industry prior boost if user explicitly selected matching domain
    const industryLower = (input.industry || '').toLowerCase();
    if (
      (cat === 'FinTech' && industryLower.includes('fin')) ||
      (cat === 'HealthTech' && industryLower.includes('health')) ||
      (cat === 'EdTech' && industryLower.includes('ed')) ||
      (cat === 'B2B SaaS & AI' && (industryLower.includes('saas') || industryLower.includes('ai') || industryLower.includes('software'))) ||
      (cat === 'E-Commerce & D2C' && (industryLower.includes('commerce') || industryLower.includes('retail') || industryLower.includes('d2c'))) ||
      (cat === 'CleanTech & Climate' && (industryLower.includes('clean') || industryLower.includes('climate') || industryLower.includes('agri') || industryLower.includes('energy'))) ||
      (cat === 'Logistics & Supply Chain' && (industryLower.includes('logi') || industryLower.includes('supply') || industryLower.includes('mobility'))) ||
      (cat === 'Cybersecurity' && (industryLower.includes('cyber') || industryLower.includes('sec')))
    ) {
      logProb += 2.1;
    }

    for (const token of inputTokens) {
      const count = wordMap.get(token) || 0;
      logProb += Math.log((count + 1) / (totalWords + vocabSize));
    }

    logProbs.push({ category: cat, logProb });
  }

  // Softmax normalization
  const maxLog = Math.max(...logProbs.map((p) => p.logProb));
  const exps = logProbs.map((p) => ({
    category: p.category,
    exp: Math.exp(p.logProb - maxLog),
  }));
  const sumExp = exps.reduce((acc, item) => acc + item.exp, 0) || 1;

  const distribution: CategoryPrediction[] = exps
    .map((item) => ({
      category: item.category,
      probability: Number(((item.exp / sumExp) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.probability - a.probability);

  return {
    predictedCategory: distribution[0].category,
    confidence: Math.min(97, Math.max(42, Math.round(distribution[0].probability))),
    distribution,
  };
}

// ---------------------------------------------------------------------------
// 4. TF-IDF Cosine Similarity Benchmark Matcher
// ---------------------------------------------------------------------------
export function findSimilarStartups(input: StartupIdeaInput): SimilarStartupMatch[] {
  const queryText = buildInputText(input);
  const docs = [queryText, ...BENCHMARK_STARTUPS.map((b) => `${b.name} ${b.category} ${b.corpusText}`)];
  const tokenizedDocs = docs.map((d) => tokenize(d));

  const df = new Map<string, number>();
  for (const tokens of tokenizedDocs) {
    const unique = new Set(tokens);
    for (const t of unique) {
      df.set(t, (df.get(t) || 0) + 1);
    }
  }

  const N = docs.length;
  const toTfIdf = (tokens: string[]): Map<string, number> => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map<string, number>();
    const len = Math.max(1, tokens.length);
    for (const [term, count] of tf.entries()) {
      const idf = Math.log((N + 1) / ((df.get(term) || 0) + 1)) + 1;
      vec.set(term, (count / len) * idf);
    }
    return vec;
  };

  const cosine = (a: Map<string, number>, b: Map<string, number>): { sim: number; matched: string[] } => {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    const matched: string[] = [];

    for (const [k, v] of a.entries()) {
      magA += v * v;
      const bv = b.get(k);
      if (bv) {
        dot += v * bv;
        matched.push(k);
      }
    }
    for (const v of b.values()) magB += v * v;
    const denom = Math.sqrt(magA) * Math.sqrt(magB);
    return { sim: denom > 0 ? dot / denom : 0, matched };
  };

  const queryVec = toTfIdf(tokenizedDocs[0]);
  const matches = BENCHMARK_STARTUPS.map((bench, idx) => {
    const benchVec = toTfIdf(tokenizedDocs[idx + 1]);
    const { sim, matched } = cosine(queryVec, benchVec);
    const industryBonus = bench.category.toLowerCase().includes((input.industry || '').toLowerCase().slice(0, 4)) ? 0.14 : 0;
    const rawPct = Math.min(94, Math.max(18, Math.round((sim * 2.4 + industryBonus) * 100)));

    return {
      name: bench.name,
      category: bench.category,
      similarity: rawPct,
      matchedTerms: matched.slice(0, 5),
      outcomeLesson: bench.outcomeLesson,
      differentiationGap: `Differentiate from ${bench.name} (${bench.pricingHint}) by emphasizing ${
        input.uniqueFeatures.split(',')[0]?.trim() || 'vertical workflow specialization'
      }.`,
    };
  });

  return matches.sort((a, b) => b.similarity - a.similarity).slice(0, 4);
}

// ---------------------------------------------------------------------------
// 5. TensorFlow.js Neural Network Feasibility & Readiness Regressor
// ---------------------------------------------------------------------------
let cachedTfModel: tf.Sequential | null = null;
let pendingTrainingPromise: Promise<{ model: tf.Sequential; stats: typeof modelTrainingStats }> | null = null;
let modelTrainingStats = {
  trainedEpochs: 45,
  finalLoss: 0.0114,
  architecture: 'Dense(10→16, ReLU) → Dense(12, ReLU) → Dense(4, Sigmoid)',
  trainingSamples: 48,
};

async function ensureTfBackend(): Promise<void> {
  try {
    await tf.ready();
    if (!tf.getBackend()) {
      await tf.setBackend('cpu');
      await tf.ready();
    }
  } catch {
    await tf.setBackend('cpu');
    await tf.ready();
  }
}

function generateCalibrationDataset(): { xs: number[][]; ys: number[][] } {
  // Deterministic 48-sample startup calibration dataset for training the TF.js neural scorer
  const xs: number[][] = [];
  const ys: number[][] = [];
  for (let i = 0; i < 48; i++) {
    const s1 = ((i * 17) % 100) / 100;
    const s2 = ((i * 29 + 13) % 100) / 100;
    const s3 = ((i * 41 + 7) % 100) / 100;
    const s4 = ((i * 53 + 19) % 100) / 100;
    const s5 = ((i * 61 + 3) % 100) / 100;
    const s6 = ((i * 73 + 23) % 100) / 100;
    const s7 = ((i * 83 + 11) % 100) / 100;
    const s8 = ((i * 89 + 5) % 100) / 100;
    const s9 = ((i * 97 + 17) % 100) / 100;
    const s10 = ((i * 37 + 29) % 100) / 100;

    const market = Math.min(0.96, Math.max(0.25, 0.28 * s3 + 0.25 * s1 + 0.22 * s10 + 0.25 * s6));
    const feasibility = Math.min(0.96, Math.max(0.25, 0.26 * s1 + 0.24 * s2 + 0.25 * s5 + 0.25 * s8));
    const financial = Math.min(0.96, Math.max(0.22, 0.34 * s4 + 0.32 * s9 + 0.20 * s5 + 0.14 * s6));
    const readiness = Math.min(0.96, Math.max(0.24, 0.30 * s6 + 0.22 * s7 + 0.24 * financial + 0.24 * feasibility));

    xs.push([s1, s2, s3, s4, s5, s6, s7, s8, s9, s10]);
    ys.push([market, feasibility, financial, readiness]);
  }
  return { xs, ys };
}

async function trainSequentialModel(): Promise<{
  model: tf.Sequential;
  stats: typeof modelTrainingStats;
}> {
  const model = tf.sequential();
  model.add(tf.layers.dense({ inputShape: [10], units: 16, activation: 'relu' }));
  model.add(tf.layers.dense({ units: 12, activation: 'relu' }));
  model.add(tf.layers.dense({ units: 4, activation: 'sigmoid' }));

  model.compile({
    optimizer: tf.train.adam(0.03),
    loss: 'meanSquaredError',
  });

  const { xs, ys } = generateCalibrationDataset();
  const xTensor = tf.tensor2d(xs);
  const yTensor = tf.tensor2d(ys);

  try {
    const history = await model.fit(xTensor, yTensor, {
      epochs: 45,
      batchSize: 16,
      verbose: 0,
    });

    const lossHistory = history.history.loss;
    const rawLoss = Number(lossHistory[lossHistory.length - 1] ?? 0.012);
    const lastLoss = Number.isFinite(rawLoss) ? rawLoss : 0.012;

    modelTrainingStats = {
      trainedEpochs: 45,
      finalLoss: Number(lastLoss.toFixed(5)),
      architecture: 'Dense(10→16, ReLU) → Dense(12, ReLU) → Dense(4, Sigmoid)',
      trainingSamples: xs.length,
    };

    return { model, stats: modelTrainingStats };
  } finally {
    xTensor.dispose();
    yTensor.dispose();
  }
}

export async function getOrTrainNeuralModel(forceRetrain = false): Promise<{
  model: tf.Sequential;
  stats: typeof modelTrainingStats;
}> {
  if (cachedTfModel && !forceRetrain) {
    return { model: cachedTfModel, stats: modelTrainingStats };
  }

  if (pendingTrainingPromise && !forceRetrain) {
    return pendingTrainingPromise;
  }

  pendingTrainingPromise = (async () => {
    await ensureTfBackend();

    if (cachedTfModel) {
      cachedTfModel.dispose();
      cachedTfModel = null;
    }

    try {
      const trained = await trainSequentialModel();
      cachedTfModel = trained.model;
      return trained;
    } catch {
      // Fallback cleanly to CPU backend if WebGL fails in restricted environments
      await tf.setBackend('cpu');
      await tf.ready();
      const trained = await trainSequentialModel();
      cachedTfModel = trained.model;
      return trained;
    }
  })();

  try {
    return await pendingTrainingPromise;
  } finally {
    pendingTrainingPromise = null;
  }
}

export function getNeuralModelStats() {
  return modelTrainingStats;
}

// ---------------------------------------------------------------------------
// 6. Feature Extraction Vector (10 Normalized Venture Signals)
// ---------------------------------------------------------------------------
export function extractFeatureVector(input: StartupIdeaInput): {
  vector: number[];
  labeledFeatures: { label: string; value: number }[];
} {
  const clamp01 = (v: number) => Math.min(0.98, Math.max(0.18, v));

  const problemWords = tokenize(input.problemStatement).length;
  const solutionWords = tokenize(input.proposedSolution).length;
  const uniqueWords = tokenize(input.uniqueFeatures).length;
  const validationText = (input.customerValidation || '').toLowerCase();
  const revModel = (input.revenueModel || '').toLowerCase();
  const price = Math.max(1, Number(input.productPricing) || 29);
  const investment = Math.max(1000, Number(input.estimatedInvestment) || 25000);

  // 1. Problem Clarity
  const problemClarity = clamp01(0.32 + Math.min(0.62, problemWords / 28));
  // 2. Solution Differentiation
  const solutionDiff = clamp01(0.30 + Math.min(0.40, solutionWords / 30) + Math.min(0.28, uniqueWords / 18));
  // 3. Market Tailwind Index
  const highGrowthIndustries = ['ai', 'saas', 'fin', 'health', 'cyber', 'clean', 'climate', 'logi'];
  const industryMatch = highGrowthIndustries.some((k) => (input.industry || '').toLowerCase().includes(k));
  const audienceSpecificity = tokenize(input.targetAudience).length >= 3 ? 0.22 : 0.1;
  const marketTailwind = clamp01((industryMatch ? 0.66 : 0.50) + audienceSpecificity);
  // 4. Pricing & Revenue Model Viability
  const recurringBonus =
    revModel.includes('saas') || revModel.includes('sub') || revModel.includes('recurring') || revModel.includes('b2b')
      ? 0.24
      : 0.1;
  const priceSignal = price >= 15 && price <= 2500 ? 0.56 : 0.42;
  const revenueViability = clamp01(priceSignal + recurringBonus);
  // 5. Capital Efficiency
  const capitalEfficiency = clamp01(
    investment >= 10000 && investment <= 500000 ? 0.78 : investment < 10000 ? 0.56 : 0.62
  );
  // 6. Customer Validation Strength
  let valScore = 0.24 + Math.min(0.25, tokenize(validationText).length / 22);
  if (/loi|paid|revenue|pilot|paying|mrr|arr|contract/.test(validationText)) valScore += 0.36;
  else if (/interview|survey|waitlist|beta|prototype|mvp|users/.test(validationText)) valScore += 0.22;
  const validationStrength = clamp01(valScore);
  // 7. Competitive Moat Awareness
  const compCount = (input.existingCompetitors || '')
    .split(/,|;|\n/)
    .map((s) => s.trim())
    .filter(Boolean).length;
  const moatAwareness = clamp01(0.36 + (compCount >= 2 ? 0.28 : compCount === 1 ? 0.16 : 0.05) + Math.min(0.30, uniqueWords / 20));
  // 8. Execution & GTM Clarity
  const execClarity = clamp01(
    0.34 + (input.location.trim().length > 2 ? 0.18 : 0.05) + Math.min(0.42, tokenize(input.description).length / 26)
  );
  // 9. Unit Economics Proxy
  const finParams = deriveDefaultFinancialParams(input);
  const finSummary = calculateFinancialSummary(finParams);
  const unitEcon = clamp01(
    finSummary.ltvCacRatio >= 3 ? 0.84 : finSummary.ltvCacRatio >= 1.8 ? 0.65 : 0.40
  );
  // 10. Market Timing & Ecosystem Fit
  const ecosystemFit = clamp01(0.55 + (input.location.trim().length > 3 ? 0.22 : 0.08));

  const vector = [
    problemClarity,
    solutionDiff,
    marketTailwind,
    revenueViability,
    capitalEfficiency,
    validationStrength,
    moatAwareness,
    execClarity,
    unitEcon,
    ecosystemFit,
  ];

  const labels = [
    'Problem Clarity',
    'Solution Differentiation',
    'Market Tailwind',
    'Revenue Model Viability',
    'Capital Efficiency',
    'Customer Validation',
    'Competitive Moat',
    'GTM Execution Clarity',
    'Unit Economics Proxy',
    'Ecosystem Fit',
  ];

  return {
    vector,
    labeledFeatures: labels.map((label, i) => ({
      label,
      value: Math.round(vector[i] * 100),
    })),
  };
}

// ---------------------------------------------------------------------------
// 7. Full Startup Analysis Orchestrator
// ---------------------------------------------------------------------------
export async function runStartupMlAnalysis(rawInput: StartupIdeaInput): Promise<{
  analysis: StartupAnalysisResult;
  checklist: ChecklistTask[];
  pitchDeck: PitchSlide[];
}> {
  const input: StartupIdeaInput = {
    startupName: (rawInput.startupName || '').trim(),
    description: (rawInput.description || rawInput.proposedSolution || '').trim(),
    problemStatement: (rawInput.problemStatement || '').trim(),
    proposedSolution: (rawInput.proposedSolution || '').trim(),
    targetAudience: (rawInput.targetAudience || '').trim() || 'Early adopter digital buyers',
    industry: (rawInput.industry || '').trim() || 'B2B SaaS & AI',
    location: (rawInput.location || '').trim() || 'Global Markets',
    estimatedInvestment: Math.max(1000, Number(rawInput.estimatedInvestment) || 50000),
    revenueModel: (rawInput.revenueModel || '').trim() || 'B2B SaaS Subscription',
    productPricing: Math.max(1, Number(rawInput.productPricing) || 49),
    existingCompetitors: (rawInput.existingCompetitors || '').trim(),
    uniqueFeatures: (rawInput.uniqueFeatures || '').trim() || 'Vertical workflow automation',
    customerValidation: (rawInput.customerValidation || '').trim(),
  };

  if (!input.startupName || !input.problemStatement || !input.proposedSolution) {
    throw new Error('Startup Name, Problem Statement, and Proposed Solution are required for ML analysis.');
  }

  const { predictedCategory, confidence, distribution } = classifyStartupCategory(input);
  const similarStartups = findSimilarStartups(input);
  const { vector, labeledFeatures } = extractFeatureVector(input);

  const predictScores = async (retrainOnCpu = false): Promise<Float32Array | Int32Array | Uint8Array> => {
    if (retrainOnCpu) {
      await tf.setBackend('cpu');
      await tf.ready();
    }
    const { model } = await getOrTrainNeuralModel(retrainOnCpu);
    const inputTensor = tf.tensor2d([vector]);
    let predTensor: tf.Tensor | null = null;
    try {
      predTensor = model.predict(inputTensor) as tf.Tensor;
      return await predTensor.data();
    } finally {
      inputTensor.dispose();
      predTensor?.dispose();
    }
  };

  let predValues = await predictScores(false);
  if (
    predValues.length < 4 ||
    !Number.isFinite(predValues[0]) ||
    !Number.isFinite(predValues[1]) ||
    !Number.isFinite(predValues[2]) ||
    !Number.isFinite(predValues[3])
  ) {
    predValues = await predictScores(true);
  }

  // Blend neural network prediction with deterministic domain heuristics for crisp explainability
  const blend = (nnVal: number, heuristicVal: number) => {
    const safeNn = Number.isFinite(nnVal) ? nnVal : heuristicVal;
    const safeHeur = Number.isFinite(heuristicVal) ? heuristicVal : 0.55;
    return Math.min(96, Math.max(28, Math.round((safeNn * 0.6 + safeHeur * 0.4) * 100)));
  };

  const marketPotentialScore = blend(predValues[0], (vector[2] + vector[9] + vector[0]) / 3);
  const feasibilityScore = blend(predValues[1], (vector[1] + vector[4] + vector[7]) / 3);
  const financialViabilityScore = blend(predValues[2], (vector[3] + vector[8] + vector[4]) / 3);
  const investorReadinessScore = blend(
    predValues[3],
    (vector[5] * 0.35 + vector[6] * 0.25 + vector[8] * 0.25 + vector[0] * 0.15)
  );

  const avgScore = Math.round(
    (marketPotentialScore + feasibilityScore + financialViabilityScore + investorReadinessScore) / 4
  );

  const riskLevel: StartupAnalysisResult['riskLevel'] =
    avgScore >= 76 ? 'Low' : avgScore >= 60 ? 'Moderate' : avgScore >= 46 ? 'Elevated' : 'High';

  const verdict =
    investorReadinessScore >= 78
      ? 'Investor-Ready Seed Candidate'
      : investorReadinessScore >= 62
      ? 'Promising Concept — Strengthen Validation'
      : 'Early Concept — Complete Customer Discovery First';

  const parsedCompetitors = (input.existingCompetitors || '')
    .split(/,|;|\n/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 4);

  const competitorPool =
    parsedCompetitors.length > 0
      ? parsedCompetitors
      : [similarStartups[0]?.name || 'Legacy Incumbent', similarStartups[1]?.name || 'Horizontal Suite', 'Manual Spreadsheets'];

  const competitors: CompetitorItem[] = competitorPool.map((name, idx) => ({
    name,
    positioning: idx === 0 ? 'Established Market Leader' : idx === 1 ? 'Fast-Growing Challenger' : 'Indirect Alternative',
    pricingTier: idx === 0 ? `$${Math.round((input.productPricing || 49) * 1.45)}/mo` : `$${Math.round((input.productPricing || 49) * 0.9)}/mo`,
    strength: idx === 0 ? 'High brand trust and enterprise distribution' : 'Broad horizontal feature set',
    weakness: idx === 0 ? 'Complex onboarding and slow product iteration' : 'Lacks vertical depth for your target niche',
    yourAdvantage: input.uniqueFeatures.split(',')[0]?.trim() || `Tailored ${predictedCategory} automation with faster time-to-value`,
  }));

  const dimensionScores: DimensionScore[] = [
    { dimension: 'Problem Fit', score: labeledFeatures[0].value, benchmark: 72 },
    { dimension: 'Market Size', score: marketPotentialScore, benchmark: 70 },
    { dimension: 'Differentiation', score: labeledFeatures[1].value, benchmark: 68 },
    { dimension: 'Unit Economics', score: financialViabilityScore, benchmark: 66 },
    { dimension: 'Validation', score: labeledFeatures[5].value, benchmark: 60 },
    { dimension: 'Defensibility', score: labeledFeatures[6].value, benchmark: 65 },
  ];

  const swot: SwotAnalysis = {
    strengths: [
      `Clear positioning in ${predictedCategory} (${confidence}% ML classification confidence).`,
      `Distinctive wedge via ${input.uniqueFeatures.split(',')[0]?.trim() || 'focused product architecture'}.`,
      `Target pricing ($${input.productPricing || 49}) aligns with ${input.revenueModel || 'recurring SaaS'} economics.`,
    ],
    weaknesses: [
      labeledFeatures[5].value < 65
        ? 'Limited quantitative traction (paid pilots or signed LOIs) documented so far.'
        : 'Requires sustained validation conversion into repeatable enterprise sales.',
      labeledFeatures[4].value < 65
        ? 'Initial capital budget is tight relative to multi-channel customer acquisition needs.'
        : 'Early operational burn requires disciplined CAC payback monitoring.',
    ],
    opportunities: [
      `Expanding demand across ${input.targetAudience || 'modern digital operators'} in ${input.location || 'global markets'}.`,
      `Capture underserved segment ignored by ${competitorPool[0]} due to rigid legacy workflows.`,
    ],
    threats: [
      `Incumbent retaliation or feature bundling by ${competitorPool[0]}.`,
      'Rising customer acquisition costs if organic/PLG distribution is not established early.',
    ],
  };

  const recommendations: string[] = [
    labeledFeatures[5].value < 70
      ? `Secure 5–10 paid design-partner LOIs within ${input.targetAudience || 'your ICP'} before scaling paid acquisition.`
      : 'Convert existing pilot feedback into quantified ROI case studies for seed diligence.',
    `Keep CAC payback under 6 months by targeting a single high-intent acquisition wedge in ${input.location || 'your launch market'}.`,
    `Build a proprietary data or workflow moat around "${input.uniqueFeatures.split(',')[0]?.trim() || 'core intelligence'}" so ${competitorPool[0]} cannot easily replicate your wedge.`,
    `Maintain at least 14–18 months of cash runway by phasing hiring milestones against MRR triggers.`,
  ];

  const roadmap: RoadmapPhase[] = [
    {
      phase: 'Phase 1: Discovery & Wedge Validation',
      timeline: 'Days 1–30',
      objective: 'Validate problem urgency and willingness to pay.',
      deliverables: [
        `Complete 20 structured interviews with ${input.targetAudience || 'target buyers'}.`,
        'Publish landing page + interactive clickable prototype.',
        'Lock in 3–5 pilot commitments or pre-orders.',
      ],
    },
    {
      phase: 'Phase 2: MVP Launch & Unit Economics',
      timeline: 'Days 31–60',
      objective: 'Ship focused MVP and measure retention + CAC.',
      deliverables: [
        'Deploy core workflow with instrumentation and telemetry.',
        'Onboard first cohort of active pilot customers.',
        `Validate pricing at $${input.productPricing || 49} (${input.revenueModel || 'SaaS'}).`,
      ],
    },
    {
      phase: 'Phase 3: Traction & Seed Readiness',
      timeline: 'Days 61–90',
      objective: 'Prove repeatable growth loop for investor diligence.',
      deliverables: [
        'Document 2–3 quantified customer ROI case studies.',
        'Finalize 24-month financial model and data room.',
        'Run 10+ mock VC pitch rehearsals via PitchPilot Interview Simulator.',
      ],
    },
  ];

  const summary = `${input.startupName} addresses "${input.problemStatement.slice(0, 120)}${
    input.problemStatement.length > 120 ? '...' : ''
  }" within ${predictedCategory} for ${input.targetAudience || 'modern buyers'} in ${
    input.location || 'target regions'
  }. With an initial budget of $${(input.estimatedInvestment || 50000).toLocaleString()} and ${
    input.revenueModel || 'subscription'
  } monetization, our neural scoring engine rates overall investor readiness at ${investorReadinessScore}/100 (${verdict}).`;

  const checklist: ChecklistTask[] = [
    {
      id: 'chk-1',
      title: `Validate problem urgency with 15+ ${input.targetAudience || 'target'} buyer interviews`,
      category: 'Validation',
      impactPoints: 4,
      completed: labeledFeatures[5].value >= 75,
    },
    {
      id: 'chk-2',
      title: 'Secure 3 signed Letters of Intent (LOIs) or paid pilot contracts',
      category: 'Validation',
      impactPoints: 5,
      completed: /loi|paid|revenue|contract|mrr/.test((input.customerValidation || '').toLowerCase()),
    },
    {
      id: 'chk-3',
      title: 'Ship functional MVP covering the primary differentiator workflow',
      category: 'Product',
      impactPoints: 4,
      completed: /mvp|beta|live|prototype/.test((input.customerValidation || '').toLowerCase()),
    },
    {
      id: 'chk-4',
      title: 'Stress-test LTV:CAC ≥ 3.0x and 18-month runway in Financial Lab',
      category: 'Financial',
      impactPoints: 3,
      completed: false,
    },
    {
      id: 'chk-5',
      title: 'Score 75%+ on VC Partner Defense in Investor Interview Simulator',
      category: 'Investor',
      impactPoints: 4,
      completed: false,
    },
    {
      id: 'chk-6',
      title: 'Generate and review 10-slide investor pitch deck in Pitch Deck Studio',
      category: 'Investor',
      impactPoints: 3,
      completed: false,
    },
  ];

  const finParams = deriveDefaultFinancialParams(input);
  const finSummary = calculateFinancialSummary(finParams);

  const pitchDeck: PitchSlide[] = [
    {
      id: 'slide-1',
      slideNumber: 1,
      title: input.startupName,
      subtitle: `${predictedCategory} · ${input.location || 'Global Market'}`,
      bullets: [
        input.description,
        `Target Audience: ${input.targetAudience}`,
        `Business Model: ${input.revenueModel} ($${input.productPricing})`,
      ],
      metricHighlight: `Readiness Score: ${investorReadinessScore}/100`,
      speakerNotes: `Open with a concise 20-second hook explaining why ${input.startupName} exists and the massive shift happening in ${predictedCategory}.`,
    },
    {
      id: 'slide-2',
      slideNumber: 2,
      title: 'The Problem',
      subtitle: `Pain point experienced by ${input.targetAudience}`,
      bullets: [
        input.problemStatement,
        `Legacy alternatives like ${competitorPool[0]} create costly friction and slow execution.`,
        'Teams lose measurable time and margin every week to fragmented workflows.',
      ],
      metricHighlight: `Problem Fit: ${labeledFeatures[0].value}/100`,
      speakerNotes: 'Tell a relatable customer story before introducing your product.',
    },
    {
      id: 'slide-3',
      slideNumber: 3,
      title: 'Our Solution',
      subtitle: `How ${input.startupName} resolves the bottleneck`,
      bullets: [
        input.proposedSolution,
        `Core differentiator: ${input.uniqueFeatures}`,
        'Designed for rapid onboarding and immediate measurable ROI.',
      ],
      metricHighlight: `Feasibility: ${feasibilityScore}/100`,
      speakerNotes: 'Focus on the 10x improvement over the status quo, not just a list of features.',
    },
    {
      id: 'slide-4',
      slideNumber: 4,
      title: 'Market Opportunity',
      subtitle: `${predictedCategory} tailwinds & beachhead focus`,
      bullets: [
        `Initial Beachhead: ${input.targetAudience} in ${input.location || 'primary launch region'}.`,
        `Market Potential Rating: ${marketPotentialScore}/100 based on ML industry tailwinds.`,
        'Clear expansion path from initial niche wedge into adjacent enterprise workflows.',
      ],
      metricHighlight: `Year 2 Target ARR: $${finSummary.projectedArrYear2.toLocaleString()}`,
      speakerNotes: 'Bottom-up market sizing (customers × ACV) builds far more investor credibility than top-down estimates.',
    },
    {
      id: 'slide-5',
      slideNumber: 5,
      title: 'Product & Differentiation',
      subtitle: 'Defensible moat and architectural edge',
      bullets: input.uniqueFeatures
        .split(/,|;|\n/)
        .map((f) => f.trim())
        .filter(Boolean)
        .slice(0, 4)
        .concat([`Positioned cleanly ahead of ${competitorPool[0]} in usability and specialization.`])
        .slice(0, 4),
      metricHighlight: `Moat Score: ${labeledFeatures[6].value}/100`,
      speakerNotes: 'Explain why an incumbent cannot copy this in a single sprint.',
    },
    {
      id: 'slide-6',
      slideNumber: 6,
      title: 'Business & Revenue Model',
      subtitle: `${input.revenueModel} monetization & unit economics`,
      bullets: [
        `Core Pricing: $${input.productPricing} (${input.revenueModel}).`,
        `Estimated LTV: $${finSummary.ltv.toLocaleString()} vs CAC: $${finSummary.cac.toLocaleString()} (${finSummary.ltvCacRatio}x LTV:CAC).`,
        `CAC Payback Period: ${finSummary.paybackMonths} months with ${finParams.grossMarginPct}% gross margin.`,
      ],
      metricHighlight: `LTV:CAC ${finSummary.ltvCacRatio}x`,
      speakerNotes: 'Investors scrutinize payback period and gross margins—highlight your assumptions confidently.',
    },
    {
      id: 'slide-7',
      slideNumber: 7,
      title: 'Traction & Validation',
      subtitle: 'Early customer proof points',
      bullets: [
        input.customerValidation || 'Active customer discovery interviews underway with early target buyers.',
        `Similar benchmark trajectory: ${similarStartups[0]?.name} (${similarStartups[0]?.similarity}% model match).`,
        'Structured validation milestones tracked continuously in PitchPilot AI.',
      ],
      metricHighlight: `Validation Signal: ${labeledFeatures[5].value}/100`,
      speakerNotes: 'Be specific about customer conversations, pilot metrics, and retention signals.',
    },
    {
      id: 'slide-8',
      slideNumber: 8,
      title: 'Competitive Landscape',
      subtitle: 'Why we win against existing players',
      bullets: competitors.map((c) => `${c.name} (${c.positioning}) — Edge: ${c.yourAdvantage}`),
      metricHighlight: `${competitors.length} Key Benchmarks`,
      speakerNotes: 'Acknowledge competitors respectfully while demonstrating deep insight into their structural blind spots.',
    },
    {
      id: 'slide-9',
      slideNumber: 9,
      title: 'Financials & Capital Ask',
      subtitle: '24-month projection & disciplined capital allocation',
      bullets: [
        `Current Capital Plan: $${finParams.initialCapital.toLocaleString()} · Recommended Seed Ask: $${finSummary.recommendedSeedAsk.toLocaleString()}.`,
        `Projected Year 1 ARR: $${finSummary.projectedArrYear1.toLocaleString()} · Break-Even: ${
          finSummary.breakEvenMonth ? `Month ${finSummary.breakEvenMonth}` : 'Post-Month 24'
        }.`,
        '36% Product & R&D · 28% Growth & GTM · 16% Operations · 20% Legal & Reserve.',
      ],
      metricHighlight: `Seed Ask: $${finSummary.recommendedSeedAsk.toLocaleString()}`,
      speakerNotes: 'Tie your funding ask directly to concrete 18-month milestones.',
    },
    {
      id: 'slide-10',
      slideNumber: 10,
      title: '90-Day Roadmap & Next Steps',
      subtitle: 'Execution plan to reach Series-ready milestones',
      bullets: roadmap.map((r) => `${r.timeline}: ${r.phase} — ${r.objective}`),
      metricHighlight: `Verdict: ${verdict}`,
      speakerNotes: 'Close with clarity, conviction, and an invitation for follow-up diligence.',
    },
  ];

  return {
    analysis: {
      summary,
      predictedCategory,
      categoryConfidence: confidence,
      categoryDistribution: distribution,
      marketPotentialScore,
      feasibilityScore,
      financialViabilityScore,
      investorReadinessScore,
      riskLevel,
      verdict,
      mlFeatureVector: labeledFeatures,
      dimensionScores,
      similarStartups,
      competitors,
      swot,
      recommendations,
      roadmap,
    },
    checklist,
    pitchDeck,
  };
}

// ---------------------------------------------------------------------------
// 8. Local NLP Investor Answer Evaluator (Works Without Gemini API Key)
// ---------------------------------------------------------------------------
export function evaluateInterviewAnswerLocally(
  question: string,
  answer: string,
  persona: 'Seed Angel' | 'Series A VC' | 'Technical Partner',
  input: StartupIdeaInput
): {
  clarity: number;
  quantitativeRigor: number;
  defensibility: number;
  overall: number;
  feedback: string;
} {
  const words = answer.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const hasNumbers = /\d+%|\$\d+|\d+x|\d+\s*(months|days|users|customers|arr|mrr|ltv|cac)/i.test(answer);
  const mentionsMoatOrEvidence = /pilot|loi|interview|retention|margin|moat|proprietary|integration|customer|revenue|unit/i.test(
    answer
  );
  const mentionsStartupContext =
    answer.toLowerCase().includes(input.startupName.toLowerCase()) ||
    tokenize(input.uniqueFeatures).some((t) => answer.toLowerCase().includes(t));

  const clarity = Math.min(95, Math.max(32, Math.round(38 + Math.min(45, wordCount * 0.9) + (mentionsStartupContext ? 10 : 0))));
  const quantitativeRigor = Math.min(
    96,
    Math.max(25, (hasNumbers ? 72 : 40) + (wordCount >= 30 ? 14 : 4))
  );
  const defensibility = Math.min(
    95,
    Math.max(30, (mentionsMoatOrEvidence ? 68 : 42) + (mentionsStartupContext ? 16 : 6))
  );
  const overall = Math.round(clarity * 0.35 + quantitativeRigor * 0.35 + defensibility * 0.3);

  const tips: string[] = [];
  if (wordCount < 25) tips.push('Expand your answer with concrete customer proof rather than a brief summary.');
  if (!hasNumbers) tips.push('Anchor your claim with hard metrics (e.g., CAC, payback months, pilot conversion %, or ARR).');
  if (!mentionsMoatOrEvidence) tips.push('Explicitly connect your answer to customer validation evidence or structural defensibility.');
  if (tips.length === 0) {
    tips.push(`Strong ${persona} response—concise, metric-backed, and directly tied to ${input.startupName}'s wedge.`);
  }

  return {
    clarity,
    quantitativeRigor,
    defensibility,
    overall,
    feedback: `${tips.join(' ')} (Evaluated against "${question.slice(0, 56)}...")`,
  };
}

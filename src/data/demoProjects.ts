import { calculateFinancialSummary, deriveDefaultFinancialParams } from '../ml/financialEngine.ts';
import { runStartupMlAnalysis } from '../ml/startupMlEngine.ts';
import type { ActivityItem, StartupIdeaInput, StartupProject } from '../types/startup.ts';

export const SAMPLE_IDEA_PRESETS: StartupIdeaInput[] = [
  {
    startupName: 'MediFlow Triage AI',
    description: 'Automated clinical intake and triage copilot for outpatient clinics that structures patient symptoms before doctor visits.',
    problemStatement: 'Outpatient clinics waste 18–25 minutes per patient on manual symptom intake and EHR charting, leading to long wait times and clinician burnout.',
    proposedSolution: 'A multilingual voice-and-chat intake assistant that maps patient histories directly into structured SOAP notes inside clinic EHR workflows.',
    targetAudience: 'Mid-sized outpatient specialty clinics and diagnostic chains',
    industry: 'HealthTech',
    location: 'Bengaluru & Singapore',
    estimatedInvestment: 85000,
    revenueModel: 'B2B SaaS Subscription',
    productPricing: 299,
    existingCompetitors: 'Practo Ray, Phreesia, Klara',
    uniqueFeatures: 'Direct FHIR EHR write-back, regional language triage support, zero-install QR intake',
    customerValidation: '14 clinic interviews completed, 3 signed pilot LOIs covering 11 doctors, prototype tested with 120 mock cases',
  },
  {
    startupName: 'FinLedger Copilot',
    description: 'Real-time GST, cash-flow forecasting, and automated vendor reconciliation platform for D2C and B2B SMBs.',
    problemStatement: 'Growing SMBs still reconcile multi-channel payouts, invoices, and tax filings manually in spreadsheets every week, causing delayed decisions and compliance penalties.',
    proposedSolution: 'Automated bank, payment gateway, and ERP ledger synchronization with predictive 90-day cash crunch alerts and 1-click GST reconciliation.',
    targetAudience: 'D2C brands and B2B distributors ($500k–$10M revenue)',
    industry: 'FinTech',
    location: 'Mumbai & Dubai',
    estimatedInvestment: 120000,
    revenueModel: 'SaaS Subscription + Usage Tier',
    productPricing: 149,
    existingCompetitors: 'Zoho Books, TallyPrime, RazorpayX',
    uniqueFeatures: 'Automated multi-gateway settlement matching, predictive runway alerts, anomaly flagging',
    customerValidation: '22 CFO/founder interviews, 6 paying beta customers at $149/mo MRR, 94% weekly retention',
  },
  {
    startupName: 'GridPulse EV',
    description: 'Smart load-balancing and predictive maintenance software for commercial EV fleet charging depots.',
    problemStatement: 'Commercial EV logistics fleets face 35% higher electricity demand charges and unexpected charger downtime due to uncoordinated depot charging.',
    proposedSolution: 'Edge-connected OCPP energy scheduler that shifts charging to off-peak utility tariffs while predicting charger hardware faults 7 days ahead.',
    targetAudience: 'Last-mile EV logistics fleets and urban transit depot operators',
    industry: 'CleanTech & Climate',
    location: 'Pune & Berlin',
    estimatedInvestment: 150000,
    revenueModel: 'Per-Charger SaaS Subscription',
    productPricing: 79,
    existingCompetitors: 'Ampcontrol, Driivz, ChargePoint Cloud',
    uniqueFeatures: 'OCPP 2.0.1 hardware-agnostic optimization, utility tariff API sync, 22% energy cost reduction',
    customerValidation: '2 fleet depot pilots running (48 chargers), verified 19% electricity bill reduction over 60 days',
  },
];

export async function createInitialDemoWorkspace(): Promise<{
  projects: StartupProject[];
  activities: ActivityItem[];
}> {
  const projects: StartupProject[] = [];
  const now = Date.now();

  for (let i = 0; i < SAMPLE_IDEA_PRESETS.length; i++) {
    const input = SAMPLE_IDEA_PRESETS[i];
    const { analysis, checklist, pitchDeck } = await runStartupMlAnalysis(input);
    const financialParams = deriveDefaultFinancialParams(input);
    const financialSummary = calculateFinancialSummary(financialParams);

    // Simulate realistic progression across revisions so Improvement Graph has real data points
    const baseReadiness = Math.max(40, analysis.investorReadinessScore - 14);
    const midReadiness = Math.max(baseReadiness + 5, analysis.investorReadinessScore - 6);

    const createdDate = new Date(now - (28 - i * 8) * 86400000).toISOString();
    const updatedDate = new Date(now - (3 - i) * 86400000).toISOString();

    projects.push({
      id: `00000000-0000-4000-8000-00000000000${i + 1}`,
      userId: 'demo-founder',
      input,
      analysis,
      financialParams,
      financialSummary,
      checklist,
      scoreHistory: [
        {
          timestamp: createdDate,
          label: 'Initial Idea',
          feasibilityScore: Math.max(35, analysis.feasibilityScore - 11),
          marketPotentialScore: Math.max(40, analysis.marketPotentialScore - 7),
          financialViabilityScore: Math.max(38, analysis.financialViabilityScore - 12),
          investorReadinessScore: baseReadiness,
        },
        {
          timestamp: new Date(now - (14 - i * 4) * 86400000).toISOString(),
          label: 'Pricing & Moat Update',
          feasibilityScore: Math.max(42, analysis.feasibilityScore - 5),
          marketPotentialScore: Math.max(46, analysis.marketPotentialScore - 3),
          financialViabilityScore: Math.max(45, analysis.financialViabilityScore - 5),
          investorReadinessScore: midReadiness,
        },
        {
          timestamp: updatedDate,
          label: 'Validation Sync',
          feasibilityScore: analysis.feasibilityScore,
          marketPotentialScore: analysis.marketPotentialScore,
          financialViabilityScore: analysis.financialViabilityScore,
          investorReadinessScore: analysis.investorReadinessScore,
        },
      ],
      pitchDeck,
      generatedPitchDecksCount: i === 0 ? 2 : 1,
      interviewHistory:
        i === 0
          ? [
              {
                id: 'int-demo-1',
                question: 'Why can’t an incumbent EHR provider simply bundle voice intake for free?',
                answer:
                  'Incumbents charge per-seat licensing and depend on legacy templates. MediFlow connects across multiple clinic EHRs via FHIR with 3x faster regional multilingual triage, and our 3 pilot LOIs already prove 19 minutes saved per consultation.',
                persona: 'Series A VC',
                scores: { clarity: 86, quantitativeRigor: 84, defensibility: 82, overall: 84 },
                feedback: 'Strong response anchored in workflow speed, FHIR portability, and concrete pilot ROI.',
                createdAt: updatedDate,
              },
            ]
          : [],
      status: i === 1 ? 'Completed' : 'Active',
      createdAt: createdDate,
      updatedAt: updatedDate,
    });
  }

  const activities: ActivityItem[] = [
    {
      id: 'act-1',
      type: 'analysis',
      projectName: 'MediFlow Triage AI',
      description: 'Completed TensorFlow.js feasibility & similarity evaluation',
      timestamp: new Date(now - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: 'act-2',
      type: 'interview',
      projectName: 'MediFlow Triage AI',
      description: 'Scored 84/100 in Series A VC Partner defense simulation',
      timestamp: new Date(now - 8 * 3600 * 1000).toISOString(),
    },
    {
      id: 'act-3',
      type: 'pitch_deck',
      projectName: 'FinLedger Copilot',
      description: 'Generated 10-slide investor pitch deck & unit economics summary',
      timestamp: new Date(now - 26 * 3600 * 1000).toISOString(),
    },
    {
      id: 'act-4',
      type: 'financial',
      projectName: 'GridPulse EV',
      description: 'Updated 24-month runway and LTV:CAC sensitivity scenarios',
      timestamp: new Date(now - 52 * 3600 * 1000).toISOString(),
    },
  ];

  return { projects, activities };
}

import type {
  CapitalAllocationItem,
  FinancialParameters,
  FinancialSummary,
  MonthlyProjectionPoint,
  StartupIdeaInput,
} from '../types/startup.ts';

export function deriveDefaultFinancialParams(input: StartupIdeaInput): FinancialParameters {
  const investment = Math.max(5000, Number(input.estimatedInvestment) || 50000);
  const price = Math.max(5, Number(input.productPricing) || 49);
  const model = (input.revenueModel || '').toLowerCase();

  let monthlyArpu = price;
  if (model.includes('annual') || model.includes('yearly')) {
    monthlyArpu = Math.max(8, Math.round(price / 12));
  } else if (model.includes('one-time') || model.includes('license') || model.includes('hardware')) {
    monthlyArpu = Math.max(15, Math.round(price * 0.25));
  } else if (model.includes('commission') || model.includes('marketplace') || model.includes('transaction')) {
    monthlyArpu = Math.max(12, Math.round(price * 0.18 * 4));
  }

  const isEnterprise =
    input.targetAudience.toLowerCase().includes('enterprise') ||
    input.targetAudience.toLowerCase().includes('b2b') ||
    monthlyArpu >= 150;

  const monthlyFixedBurn = Math.max(
    1800,
    Math.round(investment * (isEnterprise ? 0.065 : 0.055))
  );
  const cac = isEnterprise ? Math.max(180, Math.round(monthlyArpu * 3.2)) : Math.max(25, Math.round(monthlyArpu * 2.1));
  const initialCustomers = isEnterprise ? 6 : 24;
  const monthlyGrowthPct = isEnterprise ? 14 : 18;
  const monthlyChurnPct = isEnterprise ? 2.5 : 4.8;
  const grossMarginPct =
    input.industry.toLowerCase().includes('hardware') ||
    input.industry.toLowerCase().includes('commerce') ||
    input.industry.toLowerCase().includes('agri')
      ? 58
      : 82;

  return {
    initialCapital: investment,
    monthlyFixedBurn,
    cac,
    monthlyArpu,
    monthlyChurnPct,
    initialCustomers,
    monthlyGrowthPct,
    grossMarginPct,
  };
}

function simulateScenario(
  params: FinancialParameters,
  growthMultiplier: number,
  churnMultiplier: number,
  months = 24
): { projections: MonthlyProjectionPoint[]; breakEvenMonth: number | null; endCash: number; year1Arr: number; year2Arr: number } {
  const projections: MonthlyProjectionPoint[] = [];
  let customers = Math.max(1, params.initialCustomers);
  let cashBalance = params.initialCapital;
  let breakEvenMonth: number | null = null;
  const grossMargin = Math.min(0.96, Math.max(0.15, params.grossMarginPct / 100));
  const growthRate = (params.monthlyGrowthPct / 100) * growthMultiplier;
  const churnRate = Math.min(0.35, (params.monthlyChurnPct / 100) * churnMultiplier);

  let month12Rev = 0;
  let month24Rev = 0;

  for (let m = 1; m <= months; m++) {
    const newCustomers = Math.max(1, Math.round(customers * growthRate));
    const churned = Math.round(customers * churnRate);
    customers = Math.max(1, customers + newCustomers - churned);

    const grossRevenue = Math.round(customers * params.monthlyArpu);
    const cogs = Math.round(grossRevenue * (1 - grossMargin));
    const acquisitionSpend = Math.round(newCustomers * params.cac);
    const totalExpenses = params.monthlyFixedBurn + cogs + acquisitionSpend;
    const netCashFlow = grossRevenue - totalExpenses;
    cashBalance += netCashFlow;

    if (netCashFlow >= 0 && breakEvenMonth === null) {
      breakEvenMonth = m;
    }

    if (m === 12) month12Rev = grossRevenue;
    if (m === 24) month24Rev = grossRevenue;

    projections.push({
      month: m,
      label: `M${m}`,
      customers,
      revenue: grossRevenue,
      expenses: totalExpenses,
      netCashFlow,
      cashBalance: Math.round(cashBalance),
    });
  }

  return {
    projections,
    breakEvenMonth,
    endCash: projections[projections.length - 1]?.cashBalance ?? params.initialCapital,
    year1Arr: month12Rev * 12,
    year2Arr: month24Rev * 12,
  };
}

export function calculateFinancialSummary(params: FinancialParameters): FinancialSummary {
  const base = simulateScenario(params, 1, 1, 24);
  const conservative = simulateScenario(params, 0.65, 1.35, 24);
  const optimistic = simulateScenario(params, 1.3, 0.75, 24);

  const grossMargin = Math.min(0.96, Math.max(0.15, params.grossMarginPct / 100));
  const monthlyChurn = Math.max(0.008, params.monthlyChurnPct / 100);
  const monthlyGrossProfitPerUser = params.monthlyArpu * grossMargin;
  const ltv = Math.round(monthlyGrossProfitPerUser / monthlyChurn);
  const ltvCacRatio = Number((ltv / Math.max(1, params.cac)).toFixed(2));
  const paybackMonths = Number((params.cac / Math.max(1, monthlyGrossProfitPerUser)).toFixed(1));
  const breakEvenCustomers = Math.max(
    1,
    Math.ceil(params.monthlyFixedBurn / Math.max(1, monthlyGrossProfitPerUser))
  );

  // Runway based on initial negative cash burn months
  let runwayMonths = 24;
  const firstNegativeMonth = base.projections.find((p) => p.cashBalance <= 0);
  if (firstNegativeMonth) {
    runwayMonths = Math.max(1, firstNegativeMonth.month - 1);
  } else {
    const avgEarlyBurn = Math.max(
      1,
      base.projections
        .slice(0, 6)
        .reduce((acc, p) => acc + (p.netCashFlow < 0 ? Math.abs(p.netCashFlow) : 0), 0) / 6
    );
    if (avgEarlyBurn > 100 && base.breakEvenMonth === null) {
      runwayMonths = Math.min(48, Math.max(1, Math.round(params.initialCapital / avgEarlyBurn)));
    } else {
      runwayMonths = 36;
    }
  }

  const lowestCash = Math.min(...base.projections.map((p) => p.cashBalance));
  const capitalShortfall = lowestCash < 0 ? Math.abs(lowestCash) : 0;
  const recommendedSeedAsk = Math.max(
    params.initialCapital,
    Math.round((params.initialCapital + capitalShortfall * 1.25 + params.monthlyFixedBurn * 6) / 5000) * 5000
  );

  const allocation: CapitalAllocationItem[] = [
    { category: 'Product & Engineering', amount: Math.round(params.initialCapital * 0.36), percentage: 36 },
    { category: 'Growth & Customer Acquisition', amount: Math.round(params.initialCapital * 0.28), percentage: 28 },
    { category: 'Operations & Cloud Infra', amount: Math.round(params.initialCapital * 0.16), percentage: 16 },
    { category: 'Legal, IP & Compliance', amount: Math.round(params.initialCapital * 0.08), percentage: 8 },
    { category: 'Runway Contingency Reserve', amount: Math.round(params.initialCapital * 0.12), percentage: 12 },
  ];

  return {
    breakEvenMonth: base.breakEvenMonth,
    breakEvenCustomers,
    runwayMonths,
    ltv,
    cac: params.cac,
    ltvCacRatio,
    paybackMonths,
    projectedArrYear1: base.year1Arr,
    projectedArrYear2: base.year2Arr,
    recommendedSeedAsk,
    allocation,
    projections: base.projections,
    scenarios: [
      {
        name: 'Conservative',
        year1Arr: conservative.year1Arr,
        breakEvenMonth: conservative.breakEvenMonth,
        endCash: conservative.endCash,
      },
      {
        name: 'Base Case',
        year1Arr: base.year1Arr,
        breakEvenMonth: base.breakEvenMonth,
        endCash: base.endCash,
      },
      {
        name: 'Optimistic',
        year1Arr: optimistic.year1Arr,
        breakEvenMonth: optimistic.breakEvenMonth,
        endCash: optimistic.endCash,
      },
    ],
  };
}

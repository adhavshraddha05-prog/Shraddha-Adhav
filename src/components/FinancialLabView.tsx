import React, { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext.tsx';
import { calculateFinancialSummary } from '../ml/financialEngine.ts';
import type { FinancialParameters } from '../types/startup.ts';

export const FinancialLabView: React.FC = () => {
  const { projects, activeProject, setActiveProjectId, updateProject, pushToast, setRoute } = useApp();
  const [params, setParams] = useState<FinancialParameters | null>(
    activeProject?.financialParams ?? null
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (activeProject) {
      setParams({ ...activeProject.financialParams });
    }
  }, [activeProject]);

  const summary = useMemo(() => {
    if (!params) return null;
    return calculateFinancialSummary(params);
  }, [params]);

  if (!activeProject || !params || !summary) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-10 text-center max-w-xl mx-auto">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">No Startup Selected</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
          Analyze a startup concept first so Financial Lab can model its unit economics and 24-month cash runway.
        </p>
        <button
          type="button"
          onClick={() => setRoute('analyzer')}
          className="mt-5 px-5 py-2.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
        >
          Go to Idea Analyzer
        </button>
      </div>
    );
  }

  const updateParam = <K extends keyof FinancialParameters>(key: K, val: number) => {
    setParams((prev) => (prev ? { ...prev, [key]: val } : prev));
  };

  const handleSaveModel = async () => {
    setSaving(true);
    try {
      const updatedChecklist = activeProject.checklist.map((c) =>
        c.id === 'chk-4' && summary.ltvCacRatio >= 3 ? { ...c, completed: true } : c
      );
      const financialScore = Math.min(
        96,
        Math.max(32, Math.round(summary.ltvCacRatio * 18 + (summary.runwayMonths >= 15 ? 24 : 10)))
      );

      const ok = await updateProject(
        {
          ...activeProject,
          financialParams: params,
          financialSummary: summary,
          checklist: updatedChecklist,
          analysis: {
            ...activeProject.analysis,
            financialViabilityScore: financialScore,
          },
          scoreHistory: [
            ...activeProject.scoreHistory,
            {
              timestamp: new Date().toISOString(),
              label: 'Financial Update',
              feasibilityScore: activeProject.analysis.feasibilityScore,
              marketPotentialScore: activeProject.analysis.marketPotentialScore,
              financialViabilityScore: financialScore,
              investorReadinessScore: activeProject.analysis.investorReadinessScore,
            },
          ].slice(-10),
        },
        {
          type: 'financial',
          description: `Updated financial model (${summary.ltvCacRatio}x LTV:CAC, ${summary.runwayMonths} mo runway)`,
        }
      );
      if (ok) {
        pushToast({ type: 'success', title: 'Financial model saved to project' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Financial Requirements & Unit Economics
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Stress-test burn rate, CAC payback, LTV:CAC ratio, and 24-month cash flow projections
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={activeProject.id}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.input.startupName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleSaveModel}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save to Project'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {[
          { label: 'LTV : CAC Ratio', value: `${summary.ltvCacRatio}x`, sub: summary.ltvCacRatio >= 3 ? 'Healthy >= 3x' : 'Needs optimization' },
          { label: 'Customer LTV', value: `$${summary.ltv.toLocaleString()}`, sub: `CAC $${summary.cac.toLocaleString()}` },
          { label: 'Payback Period', value: `${summary.paybackMonths} mo`, sub: `${params.grossMarginPct}% gross margin` },
          { label: 'Break-Even', value: summary.breakEvenMonth ? `Month ${summary.breakEvenMonth}` : 'Post M24', sub: `${summary.breakEvenCustomers} accounts` },
          { label: 'Cash Runway', value: `${summary.runwayMonths} mo`, sub: `Burn $${params.monthlyFixedBurn.toLocaleString()}/mo` },
          { label: 'Recommended Ask', value: `$${summary.recommendedSeedAsk.toLocaleString()}`, sub: `Y1 ARR $${summary.projectedArrYear1.toLocaleString()}` },
        ].map((kpi) => (
          <div key={kpi.label} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className="mt-1.5 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">{kpi.value}</div>
            <div className="mt-1 text-[11px] text-indigo-600 dark:text-cyan-400">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Controls + 24-Month Cashflow Chart */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Model Assumptions
          </h2>

          {[
            { key: 'initialCapital', label: 'Initial Capital ($)', min: 5000, max: 1000000, step: 5000 },
            { key: 'monthlyFixedBurn', label: 'Monthly Fixed Burn ($)', min: 1000, max: 80000, step: 500 },
            { key: 'monthlyArpu', label: 'Monthly ARPU ($)', min: 10, max: 2500, step: 10 },
            { key: 'cac', label: 'Customer Acquisition Cost ($)', min: 10, max: 3000, step: 10 },
            { key: 'monthlyGrowthPct', label: 'Monthly Growth Rate (%)', min: 2, max: 40, step: 1 },
            { key: 'monthlyChurnPct', label: 'Monthly Churn (%)', min: 0.5, max: 15, step: 0.5 },
            { key: 'grossMarginPct', label: 'Gross Margin (%)', min: 25, max: 95, step: 1 },
          ].map((ctrl) => {
            const val = params[ctrl.key as keyof FinancialParameters];
            return (
              <div key={ctrl.key}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 dark:text-slate-300">{ctrl.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{val}</span>
                </div>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={val}
                  onChange={(e) => updateParam(ctrl.key as keyof FinancialParameters, Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-1">
              24-Month Revenue vs Expenses & Cash Balance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Monthly gross revenue, total operating spend, and cumulative cash runway
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={summary.projections}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.3} />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                      color: '#F8FAFC',
                    }}
                  />
                  <Area type="monotone" dataKey="revenue" name="Monthly Revenue ($)" stroke="#22D3EE" strokeWidth={2.2} fill="url(#revGrad)" />
                  <Area type="monotone" dataKey="expenses" name="Monthly Spend ($)" stroke="#F43F5E" strokeWidth={2} fill="transparent" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Capital Allocation */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-5">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">
                Capital Allocation Plan
              </h3>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.allocation} layout="vertical">
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="category" width={145} stroke="#94A3B8" fontSize={10} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        color: '#F8FAFC',
                      }}
                    />
                    <Bar dataKey="amount" name="Allocation ($)" fill="#6366F1" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Sensitivity Scenarios */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-5">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">
                Sensitivity Scenarios
              </h3>
              <div className="space-y-2.5 text-xs">
                {summary.scenarios.map((sc) => (
                  <div key={sc.name} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{sc.name}</div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Break-even: {sc.breakEvenMonth ? `Month ${sc.breakEvenMonth}` : 'Post M24'}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold text-indigo-600 dark:text-cyan-400">
                        ${sc.year1Arr.toLocaleString()} ARR
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        M24 Cash: ${sc.endCash.toLocaleString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Download,
  Mic,
  Presentation,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext.tsx';
import { SAMPLE_IDEA_PRESETS } from '../data/demoProjects.ts';
import { calculateFinancialSummary, deriveDefaultFinancialParams } from '../ml/financialEngine.ts';
import { runStartupMlAnalysis } from '../ml/startupMlEngine.ts';
import type { StartupIdeaInput, StartupProject } from '../types/startup.ts';
import { exportFullReportToPdf } from '../utils/deckExporter.ts';

const EMPTY_INPUT: StartupIdeaInput = {
  startupName: '',
  description: '',
  problemStatement: '',
  proposedSolution: '',
  targetAudience: '',
  industry: 'B2B SaaS & AI',
  location: '',
  estimatedInvestment: 75000,
  revenueModel: 'B2B SaaS Subscription',
  productPricing: 99,
  existingCompetitors: '',
  uniqueFeatures: '',
  customerValidation: '',
};

const INDUSTRIES = [
  'B2B SaaS & AI',
  'FinTech',
  'HealthTech',
  'EdTech',
  'E-Commerce & D2C',
  'CleanTech & Climate',
  'Logistics & Supply Chain',
  'Cybersecurity',
];

export const IdeaAnalyzerView: React.FC = () => {
  const {
    activeProject,
    saveNewProject,
    updateProject,
    setRoute,
    geminiAvailable,
    pushToast,
    user,
  } = useApp();

  const [mode, setMode] = useState<'report' | 'wizard'>(activeProject ? 'report' : 'wizard');
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<StartupIdeaInput>(EMPTY_INPUT);
  const [analyzing, setAnalyzing] = useState(false);
  const [enriching, setEnriching] = useState(false);

  const updateField = <K extends keyof StartupIdeaInput>(key: K, val: StartupIdeaInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const applySamplePreset = (idx: number) => {
    setForm({ ...SAMPLE_IDEA_PRESETS[idx] });
    pushToast({ type: 'info', title: `Loaded sample: ${SAMPLE_IDEA_PRESETS[idx].startupName}` });
  };

  const handleRunAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.startupName.trim() || !form.problemStatement.trim() || !form.proposedSolution.trim()) {
      pushToast({ type: 'error', title: 'Please fill Startup Name, Problem, and Solution.' });
      return;
    }

    setAnalyzing(true);
    try {
      const { analysis, checklist, pitchDeck } = await runStartupMlAnalysis(form);
      const financialParams = deriveDefaultFinancialParams(form);
      const financialSummary = calculateFinancialSummary(financialParams);
      const now = new Date().toISOString();

      const newProject: StartupProject = {
        id: `proj-${Date.now()}`,
        userId: user?.id || 'demo-founder',
        input: { ...form },
        analysis,
        financialParams,
        financialSummary,
        checklist,
        scoreHistory: [
          {
            timestamp: now,
            label: 'Initial ML Analysis',
            feasibilityScore: analysis.feasibilityScore,
            marketPotentialScore: analysis.marketPotentialScore,
            financialViabilityScore: analysis.financialViabilityScore,
            investorReadinessScore: analysis.investorReadinessScore,
          },
        ],
        pitchDeck,
        generatedPitchDecksCount: 0,
        interviewHistory: [],
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      };

      await saveNewProject(newProject);
      setMode('report');
      setStep(1);
      pushToast({
        type: 'success',
        title: `${form.startupName} analyzed`,
        description: `Predicted ${analysis.predictedCategory} · Readiness ${analysis.investorReadinessScore}/100`,
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleToggleChecklist = async (taskId: string) => {
    if (!activeProject) return;
    const updatedChecklist = activeProject.checklist.map((c) =>
      c.id === taskId ? { ...c, completed: !c.completed } : c
    );
    const newlyCompletedPoints = updatedChecklist
      .filter((c) => c.completed)
      .reduce((sum, c) => sum + c.impactPoints, 0);

    const baselineReadiness = activeProject.scoreHistory[0]?.investorReadinessScore ?? activeProject.analysis.investorReadinessScore;
    const updatedReadiness = Math.min(97, Math.max(30, baselineReadiness + Math.round(newlyCompletedPoints * 0.7)));
    const updatedFeasibility = Math.min(
      96,
      Math.max(32, (activeProject.scoreHistory[0]?.feasibilityScore ?? activeProject.analysis.feasibilityScore) + Math.round(newlyCompletedPoints * 0.45))
    );

    const updatedProject: StartupProject = {
      ...activeProject,
      checklist: updatedChecklist,
      analysis: {
        ...activeProject.analysis,
        investorReadinessScore: updatedReadiness,
        feasibilityScore: updatedFeasibility,
      },
      status: updatedChecklist.filter((c) => c.completed).length >= 5 ? 'Completed' : 'Active',
      scoreHistory: [
        ...activeProject.scoreHistory,
        {
          timestamp: new Date().toISOString(),
          label: `Milestone (${updatedChecklist.filter((c) => c.completed).length}/${updatedChecklist.length})`,
          feasibilityScore: updatedFeasibility,
          marketPotentialScore: activeProject.analysis.marketPotentialScore,
          financialViabilityScore: activeProject.analysis.financialViabilityScore,
          investorReadinessScore: updatedReadiness,
        },
      ].slice(-10),
    };

    await updateProject(updatedProject, {
      type: 'milestone',
      description: `Updated validation checklist (${updatedReadiness}/100 investor readiness)`,
    });
  };

  const handleGeminiEnrich = async () => {
    if (!activeProject) return;
    setEnriching(true);
    try {
      const res = await fetch('/api/ai/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'PitchPilot' },
        body: JSON.stringify({ input: activeProject.input, analysis: activeProject.analysis }),
      });
      const json = await res.json();
      if (json.enriched && json.data) {
        await updateProject(
          {
            ...activeProject,
            analysis: {
              ...activeProject.analysis,
              geminiEnriched: json.data,
            },
          },
          { type: 'analysis', description: 'Added optional Gemini venture partner memo' }
        );
        pushToast({ type: 'success', title: 'Gemini Partner Thesis Added' });
      } else {
        pushToast({
          type: 'info',
          title: 'Local ML Mode Active',
          description: 'Gemini API key is not configured; core JS ML analysis remains fully active.',
        });
      }
    } finally {
      setEnriching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {mode === 'wizard' ? 'New Startup Idea Analyzer' : activeProject?.input.startupName || 'Startup Analysis'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'wizard'
              ? 'Multi-step intake processed through Naive Bayes, TF-IDF Cosine Similarity & TensorFlow.js'
              : `${activeProject?.analysis.predictedCategory} · ${activeProject?.analysis.categoryConfidence}% ML classification confidence`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeProject && (
            <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setMode('report')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  mode === 'report'
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Analysis Report
              </button>
              <button
                type="button"
                onClick={() => setMode('wizard')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  mode === 'wizard'
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Analyze New Idea
              </button>
            </div>
          )}
        </div>
      </div>

      {/* WIZARD MODE */}
      {mode === 'wizard' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStep(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    step === s
                      ? 'bg-indigo-600 text-white'
                      : step > s
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Step {s}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Quick Fill:</span>
              {SAMPLE_IDEA_PRESETS.map((preset, i) => (
                <button
                  key={preset.startupName}
                  type="button"
                  onClick={() => applySamplePreset(i)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-700 dark:text-slate-300 transition-colors"
                >
                  {preset.startupName}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleRunAnalysis} className="space-y-6">
            {step === 1 && (
              <div className="grid gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Startup Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.startupName}
                    onChange={(e) => updateField('startupName', e.target.value)}
                    placeholder="e.g., MediFlow Triage AI"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Startup Description *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={form.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    placeholder="One-paragraph elevator description of what your startup builds."
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Problem Statement *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.problemStatement}
                    onChange={(e) => updateField('problemStatement', e.target.value)}
                    placeholder="What painful, costly problem do your target customers face today?"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Proposed Solution *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.proposedSolution}
                    onChange={(e) => updateField('proposedSolution', e.target.value)}
                    placeholder="How does your product solve this problem better or faster?"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Target Audience (ICP)
                  </label>
                  <input
                    type="text"
                    value={form.targetAudience}
                    onChange={(e) => updateField('targetAudience', e.target.value)}
                    placeholder="e.g., Mid-sized outpatient clinics"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Primary Industry Hint
                  </label>
                  <select
                    value={form.industry}
                    onChange={(e) => updateField('industry', e.target.value)}
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {INDUSTRIES.map((ind) => (
                      <option key={ind} value={ind}>
                        {ind}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Target Location / Region
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => updateField('location', e.target.value)}
                    placeholder="e.g., India & Southeast Asia"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Existing Competitors (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.existingCompetitors}
                    onChange={(e) => updateField('existingCompetitors', e.target.value)}
                    placeholder="e.g., Zoho Books, TallyPrime, RazorpayX"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid sm:grid-cols-3 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Estimated Initial Investment ($)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    value={form.estimatedInvestment}
                    onChange={(e) => updateField('estimatedInvestment', Number(e.target.value))}
                    className="w-full px-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Revenue Model
                  </label>
                  <input
                    type="text"
                    value={form.revenueModel}
                    onChange={(e) => updateField('revenueModel', e.target.value)}
                    placeholder="e.g., B2B SaaS Subscription"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Product Pricing ($/unit or /mo)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.productPricing}
                    onChange={(e) => updateField('productPricing', Number(e.target.value))}
                    className="w-full px-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="grid gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Unique Features & Defensible Moat
                  </label>
                  <textarea
                    rows={3}
                    value={form.uniqueFeatures}
                    onChange={(e) => updateField('uniqueFeatures', e.target.value)}
                    placeholder="What proprietary workflow, data, or cost edge differentiates your product?"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Customer Validation Evidence
                  </label>
                  <textarea
                    rows={3}
                    value={form.customerValidation}
                    onChange={(e) => updateField('customerValidation', e.target.value)}
                    placeholder="e.g., 15 customer interviews completed, 3 pilot LOIs signed, 120 waitlist signups..."
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              {step < 4 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(4, s + 1))}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={analyzing}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20 disabled:opacity-60"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>{analyzing ? 'Running TensorFlow.js Models...' : 'Run ML Validation'}</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* REPORT MODE */}
      {mode === 'report' && activeProject && (
        <div className="space-y-6">
          {/* Action Toolbar */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-3xl">
              <div className="text-xs font-semibold text-indigo-600 dark:text-cyan-400">
                {activeProject.analysis.verdict} · Risk Level: {activeProject.analysis.riskLevel}
              </div>
              <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {activeProject.analysis.summary}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => exportFullReportToPdf(activeProject)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF Report</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('financial')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 transition-colors"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Financial Lab</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('interview')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 transition-colors"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>VC Interview</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('pitchdeck')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>Pitch Deck</span>
              </button>
            </div>
          </div>

          {/* 4 Core Neural Scores */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Investor Readiness', val: activeProject.analysis.investorReadinessScore, accent: 'text-indigo-600 dark:text-cyan-400' },
              { label: 'Feasibility Score', val: activeProject.analysis.feasibilityScore, accent: 'text-slate-900 dark:text-white' },
              { label: 'Market Potential', val: activeProject.analysis.marketPotentialScore, accent: 'text-slate-900 dark:text-white' },
              { label: 'Financial Viability', val: activeProject.analysis.financialViabilityScore, accent: 'text-emerald-600 dark:text-emerald-400' },
            ].map((s) => (
              <div key={s.label} className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
                <div className="text-xs text-slate-500 dark:text-slate-400">{s.label}</div>
                <div className={`mt-2 font-mono tabular-nums text-3xl font-bold ${s.accent}`}>
                  {s.val}/100
                </div>
              </div>
            ))}
          </div>

          {/* Radar + Naive Bayes Category Distribution */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
                6-Dimension Readiness vs Industry Benchmark
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={activeProject.analysis.dimensionScores}>
                    <PolarGrid stroke="#334155" />
                    <PolarAngleAxis dataKey="dimension" stroke="#94A3B8" fontSize={11} />
                    <Radar name="Your Startup" dataKey="score" stroke="#6366F1" fill="#6366F1" fillOpacity={0.35} />
                    <Radar name="Seed Benchmark" dataKey="benchmark" stroke="#22D3EE" fill="#22D3EE" fillOpacity={0.12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        color: '#F8FAFC',
                      }}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
                Naive Bayes Category Probabilities
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeProject.analysis.categoryDistribution.slice(0, 5)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.3} />
                    <XAxis type="number" domain={[0, 100]} stroke="#64748B" fontSize={11} />
                    <YAxis type="category" dataKey="category" width={130} stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        color: '#F8FAFC',
                      }}
                    />
                    <Bar dataKey="probability" name="Probability %" fill="#22D3EE" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Similar Startup Concepts (Cosine Similarity) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Similar Startup Concepts (TF-IDF Cosine Similarity)
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              {activeProject.analysis.similarStartups.map((sim) => (
                <div key={sim.name} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-slate-900 dark:text-white">{sim.name}</span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-indigo-600 dark:text-cyan-400">
                      {sim.similarity}% match
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sim.category}</div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-2 leading-relaxed">{sim.outcomeLesson}</p>
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 mt-1.5">{sim.differentiationGap}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Competitor Matrix */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Competitor Intelligence Matrix
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-6 py-3 font-medium">Competitor</th>
                    <th className="px-4 py-3 font-medium">Pricing Tier</th>
                    <th className="px-4 py-3 font-medium">Key Weakness</th>
                    <th className="px-6 py-3 font-medium">Your Differentiation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeProject.analysis.competitors.map((comp) => (
                    <tr key={comp.name}>
                      <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-white">{comp.name}</td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">{comp.pricingTier}</td>
                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">{comp.weakness}</td>
                      <td className="px-6 py-3.5 text-indigo-600 dark:text-cyan-400">{comp.yourAdvantage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* SWOT & Recommendations + Interactive Improvement Checklist */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                SWOT & Strategic Recommendations
              </h2>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">Strengths</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeProject.analysis.swot.strengths.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-500/8 border border-amber-500/20">
                  <div className="font-semibold text-amber-700 dark:text-amber-400 mb-1.5">Weaknesses</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeProject.analysis.swot.weaknesses.map((w) => <li key={w}>{w}</li>)}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-500/8 border border-indigo-500/20">
                  <div className="font-semibold text-indigo-700 dark:text-indigo-300 mb-1.5">Opportunities</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeProject.analysis.swot.opportunities.map((o) => <li key={o}>{o}</li>)}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-500/8 border border-rose-500/20">
                  <div className="font-semibold text-rose-700 dark:text-rose-400 mb-1.5">Threats</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeProject.analysis.swot.threats.map((t) => <li key={t}>{t}</li>)}
                  </ul>
                </div>
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Actionable Recommendations
                  </span>
                  {geminiAvailable && (
                    <button
                      type="button"
                      onClick={handleGeminiEnrich}
                      disabled={enriching}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-cyan-400 hover:underline"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{enriching ? 'Generating...' : 'Add Gemini Partner Memo'}</span>
                    </button>
                  )}
                </div>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {activeProject.analysis.recommendations.map((rec) => (
                    <li key={rec}>{rec}</li>
                  ))}
                </ul>

                {activeProject.analysis.geminiEnriched && (
                  <div className="mt-4 p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/5 text-xs space-y-1.5">
                    <div className="font-semibold text-indigo-600 dark:text-cyan-400">
                      Gemini Venture Partner Memo
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{activeProject.analysis.geminiEnriched.executiveThesis}</p>
                    <p className="text-slate-600 dark:text-slate-300 italic">{activeProject.analysis.geminiEnriched.investorHook}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Improvement Checklist */}
            <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Validation Milestones & Score Tracker
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
                Checking off completed milestones recalculates readiness and records a snapshot on your Startup Improvement Graph.
              </p>
              <div className="space-y-2.5">
                {activeProject.checklist.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => handleToggleChecklist(task.id)}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 transition-colors ${
                      task.completed
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className={`w-4.5 h-4.5 mt-0.5 shrink-0 ${
                          task.completed ? 'text-emerald-500' : 'text-slate-400'
                        }`}
                      />
                      <div>
                        <div
                          className={`text-xs font-medium ${
                            task.completed
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {task.category}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-indigo-600 dark:text-cyan-400 shrink-0">
                      +{task.impactPoints} pts
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Download,
  Loader2,
  Mic,
  Presentation,
  RefreshCw,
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
import { apiFetch, useApp } from '../context/AppContext.tsx';
import { SAMPLE_IDEA_PRESETS } from '../data/demoProjects.ts';
import { calculateFinancialSummary, deriveDefaultFinancialParams } from '../ml/financialEngine.ts';
import { runStartupMlAnalysis } from '../ml/startupMlEngine.ts';
import type { StartupIdeaInput, StartupProject } from '../types/startup.ts';
import { exportFullReportToPdf } from '../utils/deckExporter.ts';
import { ensureUuid, generateUuid } from '../utils/uuid.ts';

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

function validateAnalysisShape(
  analysis: StartupProject['analysis'] | undefined,
  pitchDeck: StartupProject['pitchDeck'] | undefined
): string | null {
  if (!analysis || !analysis.predictedCategory || !analysis.predictedCategory.trim()) {
    return 'ML classifier returned an invalid industry category.';
  }
  const numericFields = [
    analysis.categoryConfidence,
    analysis.investorReadinessScore,
    analysis.feasibilityScore,
    analysis.marketPotentialScore,
    analysis.financialViabilityScore,
  ];
  if (numericFields.some((val) => typeof val !== 'number' || !Number.isFinite(val))) {
    return 'ML scoring engine produced non-numeric scores.';
  }
  if (!analysis.swot || !Array.isArray(analysis.competitors) || !Array.isArray(analysis.recommendations)) {
    return 'ML strategic breakdown is incomplete.';
  }
  if (!Array.isArray(pitchDeck) || pitchDeck.length === 0) {
    return 'Pitch deck generator did not produce slides.';
  }
  return null;
}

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
  const [retryingSave, setRetryingSave] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [unsavedProject, setUnsavedProject] = useState<StartupProject | null>(null);

  const prevActiveIdRef = useRef<string | null>(activeProject?.id ?? null);

  useEffect(() => {
    const nextId = activeProject?.id ?? null;
    if (nextId && nextId !== prevActiveIdRef.current) {
      setUnsavedProject(null);
      setSaveError(null);
      setMode('report');
    }
    prevActiveIdRef.current = nextId;
  }, [activeProject?.id]);

  const reportProject = unsavedProject ?? activeProject;

  const updateField = <K extends keyof StartupIdeaInput>(key: K, val: StartupIdeaInput[K]) => {
    setFormError(null);
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const applySamplePreset = (idx: number) => {
    setFormError(null);
    setForm({ ...SAMPLE_IDEA_PRESETS[idx] });
    pushToast({ type: 'info', title: `Loaded sample: ${SAMPLE_IDEA_PRESETS[idx].startupName}` });
  };

  const validateWizardForm = (): { valid: boolean; targetStep: number; message?: string } => {
    if (!form.startupName.trim() || form.startupName.trim().length < 2) {
      return { valid: false, targetStep: 1, message: 'Please enter a Startup Name (at least 2 characters).' };
    }
    if (!form.description.trim() || form.description.trim().length < 10) {
      return { valid: false, targetStep: 1, message: 'Please provide a concise Startup Description (at least 10 characters).' };
    }
    if (!form.problemStatement.trim() || form.problemStatement.trim().length < 10) {
      return { valid: false, targetStep: 1, message: 'Please describe the Problem Statement (at least 10 characters).' };
    }
    if (!form.proposedSolution.trim() || form.proposedSolution.trim().length < 10) {
      return { valid: false, targetStep: 1, message: 'Please describe your Proposed Solution (at least 10 characters).' };
    }
    const inv = Number(form.estimatedInvestment);
    const price = Number(form.productPricing);
    if (!Number.isFinite(inv) || inv < 1000) {
      return { valid: false, targetStep: 3, message: 'Estimated Initial Investment must be at least $1,000.' };
    }
    if (!Number.isFinite(price) || price < 1) {
      return { valid: false, targetStep: 3, message: 'Product Pricing must be at least $1.' };
    }
    return { valid: true, targetStep: step };
  };

  const handleNextStep = () => {
    if (step === 1) {
      if (
        !form.startupName.trim() ||
        !form.description.trim() ||
        !form.problemStatement.trim() ||
        !form.proposedSolution.trim()
      ) {
        const msg = 'Please complete Startup Name, Description, Problem Statement, and Proposed Solution before continuing.';
        setFormError(msg);
        pushToast({ type: 'error', title: 'Step 1 Incomplete', description: msg });
        return;
      }
    }
    setFormError(null);
    setStep((s) => Math.min(4, s + 1));
  };

  const handleRunAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateWizardForm();
    if (!validation.valid) {
      setStep(validation.targetStep);
      setFormError(validation.message || 'Please complete all required fields.');
      pushToast({ type: 'error', title: 'Missing Required Details', description: validation.message });
      return;
    }

    const sanitizedInput: StartupIdeaInput = {
      ...form,
      startupName: form.startupName.trim(),
      description: form.description.trim(),
      problemStatement: form.problemStatement.trim(),
      proposedSolution: form.proposedSolution.trim(),
      targetAudience: form.targetAudience.trim(),
      location: form.location.trim(),
      revenueModel: form.revenueModel.trim() || 'B2B SaaS Subscription',
      existingCompetitors: form.existingCompetitors.trim(),
      uniqueFeatures: form.uniqueFeatures.trim(),
      customerValidation: form.customerValidation.trim(),
      estimatedInvestment: Math.max(1000, Number(form.estimatedInvestment) || 50000),
      productPricing: Math.max(1, Number(form.productPricing) || 49),
    };

    setAnalyzing(true);
    setFormError(null);
    setSaveError(null);

    try {
      const { analysis, checklist, pitchDeck } = await runStartupMlAnalysis(sanitizedInput);
      const validationError = validateAnalysisShape(analysis, pitchDeck);
      if (validationError) {
        setFormError(validationError);
        pushToast({ type: 'error', title: 'ML Analysis Failed', description: validationError });
        return;
      }

      const financialParams = deriveDefaultFinancialParams(sanitizedInput);
      const financialSummary = calculateFinancialSummary(financialParams);
      const now = new Date().toISOString();

      const newProject: StartupProject = {
        id: generateUuid(),
        userId: user?.id || 'demo-founder',
        input: sanitizedInput,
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

      const saveRes = await saveNewProject(newProject);
      if (saveRes.ok) {
        setUnsavedProject(null);
        setSaveError(null);
        setMode('report');
        setStep(1);
        pushToast({
          type: 'success',
          title: `${sanitizedInput.startupName} analyzed & saved`,
          description: `${analysis.predictedCategory} (${analysis.categoryConfidence}% confidence) · Readiness ${analysis.investorReadinessScore}/100`,
        });
      } else {
        // Keep the computed ML report visible so nothing shows undefined/blank,
        // while clearly warning that cloud persistence failed and letting the user retry.
        setUnsavedProject(saveRes.project ?? newProject);
        setSaveError(
          saveRes.error ||
            'Cloud save failed. Your ML analysis is shown below, but this project is not yet saved to your account.'
        );
        setMode('report');
        setStep(1);
      }
    } catch (err: any) {
      const msg = err?.message || 'Unexpected error while running startup ML models. Please try again.';
      setFormError(msg);
      pushToast({ type: 'error', title: 'Analysis Error', description: msg });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRetrySave = async (): Promise<boolean> => {
    if (!unsavedProject) return true;
    const normalizedDraft: StartupProject = {
      ...unsavedProject,
      id: ensureUuid(unsavedProject.id),
    };
    setUnsavedProject(normalizedDraft);
    setRetryingSave(true);
    try {
      const saveRes = await saveNewProject(normalizedDraft);
      if (saveRes.ok) {
        setUnsavedProject(null);
        setSaveError(null);
        pushToast({
          type: 'success',
          title: `${normalizedDraft.input.startupName} saved to your account`,
        });
        return true;
      } else {
        setUnsavedProject(saveRes.project ?? normalizedDraft);
        setSaveError(saveRes.error || 'Still unable to save project to cloud database.');
        return false;
      }
    } finally {
      setRetryingSave(false);
    }
  };

  const handleOpenToolRoute = async (targetRoute: 'financial' | 'interview' | 'pitchdeck') => {
    if (unsavedProject) {
      const saved = await handleRetrySave();
      if (!saved) return;
    }
    setRoute(targetRoute);
  };

  const handleToggleChecklist = async (taskId: string) => {
    if (!reportProject) return;
    const updatedChecklist = reportProject.checklist.map((c) =>
      c.id === taskId ? { ...c, completed: !c.completed } : c
    );
    const newlyCompletedPoints = updatedChecklist
      .filter((c) => c.completed)
      .reduce((sum, c) => sum + c.impactPoints, 0);

    const baselineReadiness =
      reportProject.scoreHistory[0]?.investorReadinessScore ?? reportProject.analysis.investorReadinessScore;
    const updatedReadiness = Math.min(97, Math.max(30, baselineReadiness + Math.round(newlyCompletedPoints * 0.7)));
    const updatedFeasibility = Math.min(
      96,
      Math.max(
        32,
        (reportProject.scoreHistory[0]?.feasibilityScore ?? reportProject.analysis.feasibilityScore) +
          Math.round(newlyCompletedPoints * 0.45)
      )
    );

    const updatedProject: StartupProject = {
      ...reportProject,
      checklist: updatedChecklist,
      analysis: {
        ...reportProject.analysis,
        investorReadinessScore: updatedReadiness,
        feasibilityScore: updatedFeasibility,
      },
      status: updatedChecklist.filter((c) => c.completed).length >= 5 ? 'Completed' : 'Active',
      scoreHistory: [
        ...reportProject.scoreHistory,
        {
          timestamp: new Date().toISOString(),
          label: `Milestone (${updatedChecklist.filter((c) => c.completed).length}/${updatedChecklist.length})`,
          feasibilityScore: updatedFeasibility,
          marketPotentialScore: reportProject.analysis.marketPotentialScore,
          financialViabilityScore: reportProject.analysis.financialViabilityScore,
          investorReadinessScore: updatedReadiness,
        },
      ].slice(-10),
    };

    if (unsavedProject) {
      setUnsavedProject(updatedProject);
      return;
    }

    await updateProject(updatedProject, {
      type: 'milestone',
      description: `Updated validation checklist (${updatedReadiness}/100 investor readiness)`,
    });
  };

  const handleGeminiEnrich = async () => {
    if (!reportProject) return;
    setEnriching(true);
    try {
      const res = await apiFetch('/api/ai/enrich', {
        method: 'POST',
        body: JSON.stringify({ input: reportProject.input, analysis: reportProject.analysis }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.enriched && json.data) {
        const enrichedProject: StartupProject = {
          ...reportProject,
          analysis: {
            ...reportProject.analysis,
            geminiEnriched: json.data,
          },
        };
        if (unsavedProject) {
          setUnsavedProject(enrichedProject);
          pushToast({ type: 'success', title: 'Gemini Partner Thesis Added (unsaved draft)' });
        } else {
          const ok = await updateProject(enrichedProject, {
            type: 'analysis',
            description: 'Added optional Gemini venture partner memo',
          });
          if (ok) {
            pushToast({ type: 'success', title: 'Gemini Partner Thesis Added' });
          }
        }
      } else {
        pushToast({
          type: 'info',
          title: 'Local ML Mode Active',
          description: 'Gemini API key is not configured; core JS ML analysis remains fully active.',
        });
      }
    } catch {
      pushToast({ type: 'error', title: 'Failed to generate optional Gemini memo' });
    } finally {
      setEnriching(false);
    }
  };

  const safeStartupName = reportProject?.input?.startupName?.trim() || 'Startup Idea Analyzer';
  const safeCategory = reportProject?.analysis?.predictedCategory?.trim() || 'Uncategorized';
  const safeConfidence = Number.isFinite(Number(reportProject?.analysis?.categoryConfidence))
    ? Number(reportProject?.analysis?.categoryConfidence)
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {mode === 'wizard' ? 'New Startup Idea Analyzer' : safeStartupName}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'wizard'
              ? 'Multi-step intake processed through Naive Bayes, TF-IDF Cosine Similarity & TensorFlow.js'
              : reportProject
              ? `${safeCategory} · ${safeConfidence}% ML classification confidence`
              : 'Run a 4-step startup evaluation to generate your ML feasibility & readiness report'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {reportProject && (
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
                onClick={() => {
                  setFormError(null);
                  setMode('wizard');
                }}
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
                  disabled={analyzing}
                  onClick={() => {
                    setFormError(null);
                    setStep(s);
                  }}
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
                  disabled={analyzing}
                  onClick={() => applySamplePreset(i)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-700 dark:text-slate-300 transition-colors"
                >
                  {preset.startupName}
                </button>
              ))}
            </div>
          </div>

          {formError && (
            <div className="mb-5 p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {analyzing && (
            <div className="mb-5 p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-xs text-indigo-700 dark:text-cyan-300 flex items-center gap-3">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                Running Multinomial Naive Bayes classifier, TF-IDF cosine similarity benchmark, and TensorFlow.js neural readiness model...
              </span>
            </div>
          )}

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
                disabled={step === 1 || analyzing}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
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
                  {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                  <span>{analyzing ? 'Running TensorFlow.js Models...' : 'Run ML Validation'}</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* EMPTY REPORT STATE */}
      {mode === 'report' && !reportProject && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-10 text-center max-w-xl mx-auto">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">No Startup Analysis Selected</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
            Submit a startup concept in the 4-step analyzer to view Naive Bayes classification, TF-IDF similarity benchmarks, and TensorFlow.js readiness scores.
          </p>
          <button
            type="button"
            onClick={() => setMode('wizard')}
            className="mt-5 px-5 py-2.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
          >
            Start Startup Analysis
          </button>
        </div>
      )}

      {/* REPORT MODE */}
      {mode === 'report' && reportProject && (
        <div className="space-y-6">
          {saveError && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200 max-w-3xl">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <div>
                  <div className="font-semibold">ML Analysis Generated — Cloud Save Incomplete</div>
                  <p className="mt-0.5 opacity-90">{saveError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRetrySave}
                disabled={retryingSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${retryingSave ? 'animate-spin' : ''}`} />
                <span>{retryingSave ? 'Retrying...' : 'Retry Save to Cloud'}</span>
              </button>
            </div>
          )}

          {/* Action Toolbar */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-3xl">
              <div className="text-xs font-semibold text-indigo-600 dark:text-cyan-400">
                {reportProject.analysis.verdict || 'ML Evaluation Complete'} · Risk Level: {reportProject.analysis.riskLevel || 'Moderate'}
              </div>
              <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {reportProject.analysis.summary || reportProject.input.description}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => exportFullReportToPdf(reportProject)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF Report</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenToolRoute('financial')}
                disabled={retryingSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 transition-colors disabled:opacity-60"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Financial Lab</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenToolRoute('interview')}
                disabled={retryingSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 transition-colors disabled:opacity-60"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>VC Interview</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenToolRoute('pitchdeck')}
                disabled={retryingSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-60"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>Pitch Deck</span>
              </button>
            </div>
          </div>

          {/* 4 Core Neural Scores */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Investor Readiness', val: reportProject.analysis.investorReadinessScore, accent: 'text-indigo-600 dark:text-cyan-400' },
              { label: 'Feasibility Score', val: reportProject.analysis.feasibilityScore, accent: 'text-slate-900 dark:text-white' },
              { label: 'Market Potential', val: reportProject.analysis.marketPotentialScore, accent: 'text-slate-900 dark:text-white' },
              { label: 'Financial Viability', val: reportProject.analysis.financialViabilityScore, accent: 'text-emerald-600 dark:text-emerald-400' },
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
                  <RadarChart data={reportProject.analysis.dimensionScores}>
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
                  <BarChart data={reportProject.analysis.categoryDistribution.slice(0, 5)} layout="vertical">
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
              {reportProject.analysis.similarStartups.map((sim) => (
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
                  {reportProject.analysis.competitors.map((comp) => (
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
                    {reportProject.analysis.swot.strengths.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-500/8 border border-amber-500/20">
                  <div className="font-semibold text-amber-700 dark:text-amber-400 mb-1.5">Weaknesses</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {reportProject.analysis.swot.weaknesses.map((w) => <li key={w}>{w}</li>)}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-500/8 border border-indigo-500/20">
                  <div className="font-semibold text-indigo-700 dark:text-indigo-300 mb-1.5">Opportunities</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {reportProject.analysis.swot.opportunities.map((o) => <li key={o}>{o}</li>)}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-500/8 border border-rose-500/20">
                  <div className="font-semibold text-rose-700 dark:text-rose-400 mb-1.5">Threats</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {reportProject.analysis.swot.threats.map((t) => <li key={t}>{t}</li>)}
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
                  {reportProject.analysis.recommendations.map((rec) => (
                    <li key={rec}>{rec}</li>
                  ))}
                </ul>

                {reportProject.analysis.geminiEnriched && (
                  <div className="mt-4 p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/5 text-xs space-y-1.5">
                    <div className="font-semibold text-indigo-600 dark:text-cyan-400">
                      Gemini Venture Partner Memo
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{reportProject.analysis.geminiEnriched.executiveThesis}</p>
                    <p className="text-slate-600 dark:text-slate-300 italic">{reportProject.analysis.geminiEnriched.investorHook}</p>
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
                {reportProject.checklist.map((task) => (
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

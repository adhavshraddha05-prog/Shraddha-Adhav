import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  ChevronDown,
  FileSpreadsheet,
  Layers,
  Mic,
  Moon,
  Presentation,
  ShieldCheck,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../context/AppContext.tsx';
import { AiOrbCanvas } from './AiOrbCanvas.tsx';
import { BrandLogo } from './BrandLogo.tsx';

const PREVIEW_CURVE = [
  { stage: 'Initial', readiness: 52, feasibility: 58 },
  { stage: 'ICP Focus', readiness: 61, feasibility: 64 },
  { stage: 'Unit Econ', readiness: 71, feasibility: 73 },
  { stage: '3 LOIs', readiness: 79, feasibility: 81 },
  { stage: 'Seed Deck', readiness: 86, feasibility: 85 },
];

const FAQS = [
  {
    q: 'How is PitchPilot AI different from ChatGPT or general-purpose AI chatbots?',
    a: 'General chatbots generate unstructured text without persistent models or quantitative checks. PitchPilot AI runs dedicated JavaScript machine learning pipelines—TF-IDF vectorization, Multinomial Naive Bayes category classification, Cosine Similarity benchmark matching, and a TensorFlow.js neural network—paired with deterministic unit-economics modeling, mock VC scoring, and persistent version-over-version readiness tracking.',
  },
  {
    q: 'Does the platform work without a Gemini API key or paid cloud services?',
    a: 'Yes. All core capabilities—ML idea classification, startup similarity detection, TensorFlow.js scoring, financial runway modeling, Web Speech interview simulation, and PPTX/PDF pitch deck exports—execute locally using JavaScript ML and deterministic financial engines. Gemini integration is strictly optional for narrative enrichment.',
  },
  {
    q: 'Can external reviewers or examiners test the full workflow without signing up?',
    a: 'Yes. Click Explore Demo to launch Demo Mode immediately with pre-analyzed sample startups persisted in browser local storage. You can also register a real founder account with encrypted password authentication and persistent workspace history.',
  },
  {
    q: 'What file formats can I export from Pitch Deck Studio?',
    a: 'You can edit any of the 10 generated investor slides inline and export directly to native Microsoft PowerPoint (.pptx) via PptxGenJS or multi-page landscape PDF via jsPDF, plus download full validation reports.',
  },
];

export const LandingPage: React.FC = () => {
  const { setRoute, enterDemoMode, user, theme, toggleTheme } = useApp();
  const [previewTab, setPreviewTab] = useState<'scoring' | 'financials' | 'ml'>('scoring');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgError, setHeroImgError] = useState(false);
  const [mlImgError, setMlImgError] = useState(false);
  const [pitchImgError, setPitchImgError] = useState(false);

  const handlePrimaryCta = () => {
    if (user) {
      setRoute('dashboard');
    } else {
      setRoute('auth');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#060918] dark:text-slate-100 transition-colors">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#060918]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <BrandLogo onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#capabilities" className="hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#ml-architecture" className="hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              ML Engine
            </a>
            <a href="#workflow" className="hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#faq" className="hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 rounded-lg shadow-sm shadow-indigo-500/25 transition-all whitespace-nowrap shrink-0"
            >
              {user ? 'Open Workspace' : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800/80">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-36 left-1/4 w-[520px] h-[520px] rounded-full bg-indigo-500/12 blur-3xl" />
          <div className="absolute top-24 right-1/6 w-[400px] h-[400px] rounded-full bg-cyan-500/10 blur-3xl" />
        </div>

        <div className="relative max-w-7xl mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-medium text-indigo-600 dark:text-cyan-400 mb-4">
              Transform Ideas into Investor-Ready Startups
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-white [text-wrap:balance]">
              Your Idea. Our Intelligence. Your Next Big Startup.
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              PitchPilot AI combines custom JavaScript & TensorFlow.js neural scoring, TF-IDF startup similarity detection, deterministic unit-economics calculators, voice-enabled VC interview rehearsals, and automated PowerPoint/PDF pitch decks in one unified venture engineering platform.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 hover:brightness-110 rounded-xl shadow-lg shadow-indigo-600/25 transition-all whitespace-nowrap shrink-0"
              >
                <span>{user ? 'Go to Dashboard' : 'Get Started Free'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={enterDemoMode}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-cyan-400/60 rounded-xl transition-all whitespace-nowrap shrink-0"
              >
                <span>Explore Demo</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="inline-flex items-center gap-2 px-3.5 py-3 text-sm font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>
            </div>

            <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-3 gap-6 max-w-xl">
              <div>
                <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">4 Models</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Naive Bayes, TF-IDF, Cosine & TF.js</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">24-Mo</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Runway & LTV:CAC Modeling</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">10-Slide</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">PPTX & PDF Deck Exports</div>
              </div>
            </div>
          </div>

          {/* Right Focal Anchor: Interactive 3D Neural Orb + Studio Backdrop */}
          <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]/90 overflow-hidden shadow-xl shadow-indigo-950/10">
            <div className="relative h-[300px] sm:h-[340px] bg-[#070B1E] flex items-center justify-center overflow-hidden">
              {!heroImgError && (
                <img
                  src="/src/assets/images/hero_startup_command_1797401640142.jpg"
                  alt="PitchPilot AI Venture Command Studio"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="absolute inset-0 w-full h-full object-cover opacity-30"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#070B1E] via-[#070B1E]/40 to-transparent" />
              <div className="relative z-10 w-full h-full">
                <AiOrbCanvas />
              </div>
            </div>

            {/* Clean Telemetry Cards Anchored Below Orb */}
            <div className="p-5 grid grid-cols-2 gap-4 bg-white dark:bg-[#0B1026] border-t border-slate-200 dark:border-slate-800">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">ML Investor Readiness</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-2xl font-bold text-indigo-600 dark:text-cyan-400">84/100</span>
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">+14% vs v1</span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">Unit Economics</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">4.2x</span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">LTV:CAC Ratio</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Dashboard Preview */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">Interactive Platform Preview</p>
            <h2 className="font-display text-3xl font-bold tracking-tight mt-1 text-slate-900 dark:text-white [text-wrap:balance]">
              Measurable Validation From First Hypothesis to Seed Pitch
            </h2>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'scoring', label: 'Readiness Curve' },
                { id: 'financials', label: 'Unit Economics' },
                { id: 'ml', label: 'ML Signal Vector' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPreviewTab(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  previewTab === tab.id
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 lg:p-8 shadow-sm">
          {previewTab === 'scoring' && (
            <div className="grid lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-4 space-y-4">
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Continuous Improvement Tracking
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Every pricing refinement, customer LOI, and mock VC defense updates your venture’s feature vector and logs a timestamped score snapshot—giving founders objective proof of investor readiness.
                </p>
                <div className="pt-2 space-y-2 text-sm">
                  <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Initial Concept Baseline</span>
                    <span className="font-mono tabular-nums font-semibold">52 / 100</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Post-Pilot Readiness</span>
                    <span className="font-mono tabular-nums font-semibold text-indigo-600 dark:text-cyan-400">86 / 100</span>
                  </div>
                </div>
              </div>
              <div className="lg:col-span-8 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={PREVIEW_CURVE}>
                    <defs>
                      <linearGradient id="previewGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366F1" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="stage" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis domain={[30, 100]} stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        color: '#F8FAFC',
                      }}
                    />
                    <Area type="monotone" dataKey="readiness" name="Investor Readiness" stroke="#6366F1" strokeWidth={2.5} fill="url(#previewGrad)" />
                    <Area type="monotone" dataKey="feasibility" name="Feasibility" stroke="#22D3EE" strokeWidth={2} fill="transparent" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {previewTab === 'financials' && (
            <div className="grid md:grid-cols-4 gap-5">
              {[
                { label: 'Recommended Seed Ask', value: '$240,000', sub: '18-month runway buffer' },
                { label: 'Projected Year 1 ARR', value: '$194,400', sub: 'Base case 16% MoM growth' },
                { label: 'LTV : CAC Ratio', value: '4.18x', sub: '5.4-month payback' },
                { label: 'Break-Even Point', value: 'Month 13', sub: '92 active B2B accounts' },
              ].map((item) => (
                <div key={item.label} className="p-5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-2">{item.value}</div>
                  <div className="text-xs text-indigo-600 dark:text-cyan-400 mt-1">{item.sub}</div>
                </div>
              ))}
            </div>
          )}

          {previewTab === 'ml' && (
            <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { name: 'Problem Clarity', score: 88 },
                { name: 'Market Tailwind', score: 84 },
                { name: 'Revenue Viability', score: 91 },
                { name: 'Validation Signal', score: 79 },
                { name: 'Competitive Moat', score: 82 },
              ].map((feat) => (
                <div key={feat.name} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{feat.name}</div>
                  <div className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white mt-1.5">{feat.score}%</div>
                  <div className="mt-3 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 rounded-full" style={{ width: `${feat.score}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section id="capabilities" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200 dark:border-slate-800/80">
        <div className="max-w-2xl mb-12">
          <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">Core Capabilities</p>
          <h2 className="font-display text-3xl font-bold tracking-tight mt-1 text-slate-900 dark:text-white [text-wrap:balance]">
            Built for Quantitative Startup Diligence
          </h2>
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Marquee Card 1 */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] overflow-hidden flex flex-col">
            <div className="h-56 bg-[#070B1E] relative overflow-hidden">
              {!mlImgError ? (
                <img
                  src="/src/assets/images/feature_ml_engine_1797401639247.jpg"
                  alt="Custom JavaScript Machine Learning Architecture"
                  referrerPolicy="no-referrer"
                  onError={() => setMlImgError(true)}
                  className="w-full h-full object-cover opacity-90"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-indigo-950 to-slate-950 flex items-center justify-center">
                  <BrainCircuit className="w-14 h-14 text-indigo-400" />
                </div>
              )}
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  01. Custom JavaScript & TensorFlow.js Validation Engine
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Tokenizes your startup thesis into TF-IDF vectors, classifies industry vertical via Multinomial Naive Bayes, matches against 12+ real benchmark companies using Cosine Similarity, and predicts 4 feasibility dimensions via a trained TensorFlow.js neural network.
                </p>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>Multinomial Naive Bayes</span>
                <span aria-hidden="true">·</span>
                <span>Cosine Similarity</span>
                <span aria-hidden="true">·</span>
                <span>4-Output Neural Regressor</span>
              </div>
            </div>
          </div>

          {/* Marquee Card 2 */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] overflow-hidden flex flex-col">
            <div className="h-56 bg-[#070B1E] relative overflow-hidden">
              {!pitchImgError ? (
                <img
                  src="/src/assets/images/feature_pitch_studio_1797401639109.jpg"
                  alt="Executive Venture Pitch Deck Studio"
                  referrerPolicy="no-referrer"
                  onError={() => setPitchImgError(true)}
                  className="w-full h-full object-cover opacity-90"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-900 to-indigo-950 flex items-center justify-center">
                  <Presentation className="w-14 h-14 text-cyan-400" />
                </div>
              )}
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  02. Automated 10-Slide Pitch Deck Studio
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Synthesizes your ML scores, SWOT, competitor moat, and financial projections into an editable 10-slide investor deck with instant .pptx and .pdf export.
                </p>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>PptxGenJS Export</span>
                <span aria-hidden="true">·</span>
                <span>jsPDF Deck & Report</span>
              </div>
            </div>
          </div>

          {/* Supporting Capabilities */}
          {[
            {
              icon: FileSpreadsheet,
              title: '03. Financial & Unit Economics Lab',
              desc: 'Simulate 24-month cash flow, break-even customers, runway months, LTV:CAC ratio, and Conservative/Base/Optimistic scenarios.',
            },
            {
              icon: Mic,
              title: '04. Voice-Enabled VC Interview Simulator',
              desc: 'Rehearse tough Seed and Series A diligence questions using Web Speech API voice transcription and speech synthesis with instant scoring.',
            },
            {
              icon: TrendingUp,
              title: '05. Measurable Improvement History',
              desc: 'Check off validation milestones and re-run evaluations to track readiness gains over time inside your persistent founder workspace.',
            },
          ].map((cap) => (
            <div
              key={cap.title}
              className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6"
            >
              <cap.icon className="w-6 h-6 text-indigo-600 dark:text-cyan-400 mb-4" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{cap.title}</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{cap.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Custom ML Architecture Section */}
      <section id="ml-architecture" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200 dark:border-slate-800/80">
        <div className="grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-indigo-600 dark:text-cyan-400">Custom Machine Learning</p>
            <h2 className="font-display text-3xl font-bold tracking-tight mt-1 text-slate-900 dark:text-white [text-wrap:balance]">
              Transparent Models Running Natively in JavaScript
            </h2>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Instead of relying on opaque chatbot prompts, PitchPilot AI extracts 10 normalized venture signals and processes them through three complementary mathematical pipelines—with live model inspection inside the ML Model Lab.
            </p>
          </div>
          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-5">
            {[
              {
                icon: Layers,
                title: 'Multinomial Naive Bayes Classifier',
                text: 'Trained on labeled venture corpora across 8 industries with Laplace smoothing and softmax probability calibration.',
              },
              {
                icon: BarChart3,
                title: 'TF-IDF Cosine Similarity Engine',
                text: 'Computes term-frequency inverse-document-frequency vectors to surface closest historical startup analogs and moat gaps.',
              },
              {
                icon: BrainCircuit,
                title: 'TensorFlow.js Sequential Neural Net',
                text: 'A 10 → 16 → 12 → 4 dense neural regressor predicting Market, Feasibility, Financial, and Investor Readiness scores.',
              },
              {
                icon: ShieldCheck,
                title: 'Deterministic Financial Engine',
                text: 'Exact arithmetic formulas for CAC payback, gross-margin adjusted LTV, break-even month, and seed runway buffers.',
              },
            ].map((item) => (
              <div key={item.title} className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
                <item.icon className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-3" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works & Validation Process */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200 dark:border-slate-800/80">
        <div className="max-w-2xl mb-10">
          <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">Validation Process</p>
          <h2 className="font-display text-3xl font-bold tracking-tight mt-1 text-slate-900 dark:text-white">
            Four Steps From Raw Concept to Diligence-Ready
          </h2>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              step: '01. Structured Intake',
              desc: 'Capture problem, solution, ICP, pricing, competitors, and validation evidence in our guided 4-step analyzer.',
            },
            {
              step: '02. Neural ML Scoring',
              desc: 'Inspect category probabilities, similar startup analogs, SWOT, and 6-axis readiness scores in seconds.',
            },
            {
              step: '03. Financial Stress-Test',
              desc: 'Tune CAC, ARPU, churn, and burn sliders to validate 18-month runway and LTV:CAC health.',
            },
            {
              step: '04. Interview & Pitch Export',
              desc: 'Defend your thesis in voice-enabled VC interviews and export polished .pptx and .pdf pitch decks.',
            },
          ].map((s) => (
            <div key={s.step} className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{s.step}</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="max-w-4xl mx-auto px-6 py-16 border-t border-slate-200 dark:border-slate-800/80">
        <h2 className="font-display text-3xl font-bold tracking-tight text-center text-slate-900 dark:text-white mb-10">
          Frequently Asked Questions
        </h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                >
                  <span className="text-sm sm:text-base">{item.q}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/80 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom CTA */}
        <div className="mt-14 p-8 rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/90 via-[#0B1026] to-slate-950 text-center text-white">
          <h3 className="font-display text-2xl font-bold">Ready to Validate Your Startup Thesis?</h3>
          <p className="mt-2 text-sm text-slate-300 max-w-xl mx-auto">
            Launch an interactive Demo Workspace immediately or create a founder account to save your project history.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="px-6 py-2.5 text-sm font-semibold rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white transition-colors"
            >
              Get Started
            </button>
            <button
              type="button"
              onClick={enterDemoMode}
              className="px-6 py-2.5 text-sm font-semibold rounded-xl border border-slate-600 hover:border-cyan-400 text-slate-100 transition-colors"
            >
              Explore Demo
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-4">
            <span className="font-display font-semibold text-slate-800 dark:text-slate-200">PitchPilot AI</span>
            <span aria-hidden="true">·</span>
            <span>Transform Ideas into Investor-Ready Startups</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Capabilities
            </a>
            <a href="#ml-architecture" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              ML Models
            </a>
            <a href="#faq" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              FAQ
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

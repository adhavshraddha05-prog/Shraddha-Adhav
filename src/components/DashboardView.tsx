import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calculator,
  CheckCircle2,
  FolderPlus,
  Mic,
  Presentation,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext.tsx';

const AnimatedNumber: React.FC<{ value: number; suffix?: string }> = ({ value, suffix = '' }) => {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const start = 0;
    const duration = 500;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (value - start) * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return (
    <span className="font-mono tabular-nums">
      {display}
      {suffix}
    </span>
  );
};

export const DashboardView: React.FC = () => {
  const {
    user,
    projects,
    projectsLoading,
    projectsError,
    refreshProjects,
    activities,
    activeProject,
    setActiveProjectId,
    setRoute,
  } = useApp();

  const stats = useMemo(() => {
    const total = projects.length;
    if (total === 0) {
      return {
        total: 0,
        avgReadiness: 0,
        bestInvestorScore: 0,
        completedCount: 0,
        generatedDecks: 0,
      };
    }
    const avgReadiness = Math.round(
      projects.reduce((sum, p) => sum + p.analysis.investorReadinessScore, 0) / total
    );
    const bestInvestorScore = Math.max(...projects.map((p) => p.analysis.investorReadinessScore));
    const completedCount = projects.filter(
      (p) => p.status === 'Completed' || p.checklist.filter((c) => c.completed).length >= 4
    ).length;
    const generatedDecks = projects.reduce((sum, p) => sum + (p.generatedPitchDecksCount || 0), 0);
    return { total, avgReadiness, bestInvestorScore, completedCount, generatedDecks };
  }, [projects]);

  const categoryData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of projects) {
      const cat = p.analysis.predictedCategory || 'Other';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([category, count]) => ({
      category: category.replace(' & ', '/'),
      count,
    }));
  }, [projects]);

  const monthlyTrends = useMemo(() => {
    const map = new Map<string, { month: string; analyses: number; avgScore: number; sumScore: number }>();
    const ordered = [...projects].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    for (const p of ordered) {
      const d = new Date(p.createdAt);
      const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit' });
      const existing = map.get(label) || { month: label, analyses: 0, avgScore: 0, sumScore: 0 };
      existing.analyses += 1;
      existing.sumScore += p.analysis.investorReadinessScore;
      existing.avgScore = Math.round(existing.sumScore / existing.analyses);
      map.set(label, existing);
    }
    return Array.from(map.values());
  }, [projects]);

  const improvementSeries = useMemo(() => {
    if (!activeProject) return [];
    return activeProject.scoreHistory.map((snap, i) => ({
      step: snap.label || `v${i + 1}`,
      readiness: snap.investorReadinessScore,
      feasibility: snap.feasibilityScore,
      financial: snap.financialViabilityScore,
    }));
  }, [activeProject]);

  if (projectsLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="space-y-6 max-w-2xl mx-auto mt-8">
        {projectsError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <div>
                <div className="font-semibold">Unable to Load Saved Projects from Supabase</div>
                <p className="mt-0.5 opacity-90">{projectsError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => refreshProjects()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-500 text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Load</span>
            </button>
          </div>
        )}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-cyan-400 flex items-center justify-center mx-auto mb-4">
            <FolderPlus className="w-6 h-6" />
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Welcome, {user?.name || 'Founder'}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Your venture workspace is ready. Analyze your first startup idea to unlock real ML readiness scores, unit-economics projections, VC interview prep, and automated pitch deck exports.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setRoute('analyzer')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              <span>Analyze First Startup</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Personalized Welcome Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Welcome back, {user?.name?.split(' ')[0] || 'Founder'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Tracking {stats.total} startup {stats.total === 1 ? 'concept' : 'concepts'} with live TensorFlow.js readiness telemetry and unit-economics models.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setRoute('analyzer')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>New Validation</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('financial')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Financial Lab</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('interview')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>VC Practice</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('pitchdeck')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Presentation className="w-3.5 h-3.5" />
            <span>Pitch Deck</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ideas Analyzed</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            <AnimatedNumber value={stats.total} />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active portfolio</div>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Readiness Score</div>
          <div className="mt-2 text-2xl font-bold text-indigo-600 dark:text-cyan-400">
            <AnimatedNumber value={stats.avgReadiness} suffix="/100" />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Across all projects</div>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Top Investor Readiness</div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            <AnimatedNumber value={stats.bestInvestorScore} suffix="/100" />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Highest venture score</div>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Completed Projects</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            <AnimatedNumber value={stats.completedCount} />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Milestones achieved</div>
        </div>

        <div className="col-span-2 lg:col-span-1 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Generated Pitch Decks</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            <AnimatedNumber value={stats.generatedDecks} />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Ready for export</div>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Startup Improvement Graph */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4.5 h-4.5 text-indigo-500 dark:text-cyan-400" />
                <span>Startup Improvement Graph</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Readiness & feasibility progression across validation updates
              </p>
            </div>
            <select
              value={activeProject?.id || ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.input.startupName}
                </option>
              ))}
            </select>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={improvementSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.35} />
                <XAxis dataKey="step" stroke="#64748B" fontSize={12} />
                <YAxis domain={[20, 100]} stroke="#64748B" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#F8FAFC',
                  }}
                />
                <Line type="monotone" dataKey="readiness" name="Investor Readiness" stroke="#6366F1" strokeWidth={2.5} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="feasibility" name="Feasibility" stroke="#22D3EE" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="financial" name="Financial Viability" stroke="#A78BFA" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 flex flex-col">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-4">
            Recent Activity
          </h2>
          {activities.length === 0 ? (
            <div className="text-sm text-slate-500 dark:text-slate-400 my-auto text-center py-8">
              Activity logs will appear here as you run analyses and pitch rehearsals.
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-64 pr-1">
              {activities.slice(0, 8).map((act) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white truncate">{act.projectName}</span>
                    <span className="text-[11px] text-slate-400 font-mono shrink-0">
                      {new Date(act.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-snug">{act.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Category Distribution + Monthly Trends */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
            Startup Category Distribution
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Classified via Multinomial Naive Bayes model
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.3} />
                <XAxis dataKey="category" stroke="#64748B" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#64748B" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#F8FAFC',
                  }}
                />
                <Bar dataKey="count" name="Startups" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
            Monthly Analysis & Score Trends
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Average readiness score by creation cohort
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyTrends}>
                <defs>
                  <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.3} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} />
                <YAxis domain={[0, 100]} stroke="#64748B" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#F8FAFC',
                  }}
                />
                <Area type="monotone" dataKey="avgScore" name="Avg Readiness" stroke="#22D3EE" strokeWidth={2.5} fill="url(#trendGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Active Projects Quick Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Evaluated Startup Portfolio
          </h2>
          <button
            type="button"
            onClick={() => setRoute('projects')}
            className="text-xs font-semibold text-indigo-600 dark:text-cyan-400 hover:underline"
          >
            Manage All
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-6 py-3 font-medium">Startup</th>
                <th className="px-4 py-3 font-medium">Predicted Category</th>
                <th className="px-4 py-3 font-medium text-right">Readiness</th>
                <th className="px-4 py-3 font-medium text-right">Feasibility</th>
                <th className="px-4 py-3 font-medium">Risk</th>
                <th className="px-6 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors">
                  <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-white">
                    {p.input.startupName}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                    {p.analysis.predictedCategory}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-indigo-600 dark:text-cyan-400">
                    {p.analysis.investorReadinessScore}/100
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {p.analysis.feasibilityScore}/100
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-indigo-500" />
                      {p.analysis.riskLevel}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProjectId(p.id);
                        setRoute('analyzer');
                      }}
                      className="text-xs font-semibold text-indigo-600 dark:text-cyan-400 hover:underline"
                    >
                      Inspect Report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

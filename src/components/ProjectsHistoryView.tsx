import React, { useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

export const ProjectsHistoryView: React.FC = () => {
  const { projects, projectsLoading, projectsError, refreshProjects, setActiveProjectId, setRoute, deleteProject } = useApp();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of projects) set.add(p.analysis.predictedCategory);
    return Array.from(set);
  }, [projects]);

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      const matchesCat = categoryFilter === 'All' || p.analysis.predictedCategory === categoryFilter;
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q ||
        p.input.startupName.toLowerCase().includes(q) ||
        p.input.description.toLowerCase().includes(q) ||
        p.analysis.predictedCategory.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [projects, categoryFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Projects & Improvement History
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Filter saved startup validations and track readiness growth across versions
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => refreshProjects()}
            disabled={projectsLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${projectsLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('analyzer')}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            Analyze New Startup
          </button>
        </div>
      </div>

      {projectsError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200 max-w-3xl">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <div>
              <div className="font-semibold">Failed to Load Saved Projects from Supabase</div>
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

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search startup projects..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {projectsLoading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-52 rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No matching startup projects found.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const firstScore = p.scoreHistory[0]?.investorReadinessScore ?? p.analysis.investorReadinessScore;
            const delta = p.analysis.investorReadinessScore - firstScore;
            const completedTasks = p.checklist.filter((c) => c.completed).length;

            return (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-5 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>{p.analysis.predictedCategory}</span>
                    <span>{p.status}</span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1">
                    {p.input.startupName}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                    {p.input.description}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-slate-400 text-[10px]">Readiness</div>
                    <div className="font-bold text-indigo-600 dark:text-cyan-400">
                      {p.analysis.investorReadinessScore}/100
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 text-[10px]">Improvement</div>
                    <div className={delta >= 0 ? 'font-bold text-emerald-500' : 'font-bold text-rose-500'}>
                      {delta >= 0 ? `+${delta}` : delta} pts
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 text-[10px]">Milestones</div>
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      {completedTasks}/{p.checklist.length}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveProjectId(p.id);
                      setRoute('analyzer');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-cyan-400 hover:underline"
                  >
                    <span>Open Report</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteProject(p.id)}
                    aria-label={`Delete ${p.input.startupName}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

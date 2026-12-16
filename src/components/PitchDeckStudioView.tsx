import React, { useEffect, useState } from 'react';
import { Download, FileText, Save } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { PitchSlide } from '../types/startup.ts';
import { exportPitchDeckToPdf, exportPitchDeckToPptx } from '../utils/deckExporter.ts';

export const PitchDeckStudioView: React.FC = () => {
  const { projects, activeProject, setActiveProjectId, updateProject, pushToast, setRoute } = useApp();
  const [slides, setSlides] = useState<PitchSlide[]>(activeProject?.pitchDeck ?? []);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [exportingPptx, setExportingPptx] = useState(false);

  useEffect(() => {
    if (activeProject) {
      setSlides(activeProject.pitchDeck.map((s) => ({ ...s, bullets: [...s.bullets] })));
      setSelectedIdx(0);
    }
  }, [activeProject]);

  if (!activeProject || slides.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-10 text-center max-w-xl mx-auto">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">No Pitch Deck Loaded</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
          Analyze a startup idea first to auto-generate a 10-slide investor deck ready for PowerPoint and PDF export.
        </p>
        <button
          type="button"
          onClick={() => setRoute('analyzer')}
          className="mt-5 px-5 py-2.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
        >
          Analyze Startup
        </button>
      </div>
    );
  }

  const currentSlide = slides[selectedIdx] || slides[0];

  const updateSlideField = <K extends keyof PitchSlide>(key: K, value: PitchSlide[K]) => {
    setSlides((prev) => prev.map((s, idx) => (idx === selectedIdx ? { ...s, [key]: value } : s)));
  };

  const handleSaveSlides = async () => {
    const updatedChecklist = activeProject.checklist.map((c) =>
      c.id === 'chk-6' ? { ...c, completed: true } : c
    );
    const ok = await updateProject(
      {
        ...activeProject,
        pitchDeck: slides,
        checklist: updatedChecklist,
      },
      {
        type: 'pitch_deck',
        description: `Saved edits to ${activeProject.input.startupName} 10-slide investor deck`,
      }
    );
    if (ok) {
      pushToast({ type: 'success', title: 'Pitch deck slides saved' });
    }
  };

  const handleExportPptx = async () => {
    setExportingPptx(true);
    try {
      const updated = {
        ...activeProject,
        pitchDeck: slides,
        generatedPitchDecksCount: (activeProject.generatedPitchDecksCount || 0) + 1,
      };
      await exportPitchDeckToPptx(updated);
      const ok = await updateProject(updated, {
        type: 'pitch_deck',
        description: `Exported PowerPoint (.pptx) deck for ${activeProject.input.startupName}`,
      });
      if (ok) {
        pushToast({ type: 'success', title: 'PowerPoint (.pptx) downloaded' });
      }
    } catch {
      pushToast({ type: 'error', title: 'Failed to export PowerPoint (.pptx) file' });
    } finally {
      setExportingPptx(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      const updated = {
        ...activeProject,
        pitchDeck: slides,
        generatedPitchDecksCount: (activeProject.generatedPitchDecksCount || 0) + 1,
      };
      exportPitchDeckToPdf(updated);
      const ok = await updateProject(updated, {
        type: 'pitch_deck',
        description: `Exported PDF investor deck for ${activeProject.input.startupName}`,
      });
      if (ok) {
        pushToast({ type: 'success', title: 'Pitch Deck PDF downloaded' });
      }
    } catch {
      pushToast({ type: 'error', title: 'Failed to export Pitch Deck PDF' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Pitch Deck Studio
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Edit any slide inline and export directly to PowerPoint (.pptx) or PDF
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            onClick={handleSaveSlides}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Deck</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-400"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportPptx}
            disabled={exportingPptx}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingPptx ? 'Generating...' : 'Download .pptx'}</span>
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Slide List */}
        <div className="lg:col-span-3 space-y-2 max-h-[600px] overflow-y-auto pr-1">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`w-full p-3 rounded-xl border text-left transition-colors ${
                selectedIdx === idx
                  ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-950/50'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="text-[11px] font-mono text-indigo-600 dark:text-cyan-400">
                Slide {s.slideNumber}
              </div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                {s.title}
              </div>
            </button>
          ))}
        </div>

        {/* Slide Preview + Inline Editor */}
        <div className="lg:col-span-9 space-y-5">
          {/* 16:9 Live Preview Canvas */}
          <div className="rounded-2xl border border-slate-800 bg-[#0B1026] text-white p-8 sm:p-10 min-h-[340px] flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between text-xs text-cyan-400 font-mono mb-4">
                <span>
                  {activeProject.input.startupName.toUpperCase()} · {activeProject.analysis.predictedCategory}
                </span>
                <span className="text-slate-400">
                  {currentSlide.slideNumber} / {slides.length}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">{currentSlide.title}</h2>
              <p className="text-sm text-slate-400 mt-1">{currentSlide.subtitle}</p>

              {currentSlide.metricHighlight && (
                <div className="mt-5 px-4 py-2.5 rounded-xl bg-indigo-950/60 border border-indigo-500/40 text-sm font-mono font-semibold text-cyan-300">
                  {currentSlide.metricHighlight}
                </div>
              )}

              <ul className="mt-6 space-y-2.5 text-sm text-slate-200 list-disc pl-5">
                {currentSlide.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-800 text-[11px] text-slate-500 flex justify-between">
              <span>PitchPilot AI · Investor Deck Preview</span>
              <span>Transform Ideas into Investor-Ready Startups</span>
            </div>
          </div>

          {/* Inline Slide Editor */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Edit Slide {currentSlide.slideNumber} Content
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Title</label>
                <input
                  type="text"
                  value={currentSlide.title}
                  onChange={(e) => updateSlideField('title', e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Metric Highlight
                </label>
                <input
                  type="text"
                  value={currentSlide.metricHighlight || ''}
                  onChange={(e) => updateSlideField('metricHighlight', e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subtitle</label>
              <input
                type="text"
                value={currentSlide.subtitle}
                onChange={(e) => updateSlideField('subtitle', e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Bullet Points (one per line)
              </label>
              <textarea
                rows={4}
                value={currentSlide.bullets.join('\n')}
                onChange={(e) =>
                  updateSlideField(
                    'bullets',
                    e.target.value.split('\n').filter((l) => l.trim().length > 0)
                  )
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Speaker Notes (included in .pptx export)
              </label>
              <textarea
                rows={2}
                value={currentSlide.speakerNotes}
                onChange={(e) => updateSlideField('speakerNotes', e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

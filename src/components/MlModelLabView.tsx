import React, { useState } from 'react';
import { BrainCircuit, RefreshCw, Play } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  classifyStartupCategory,
  findSimilarStartups,
  getNeuralModelStats,
  getOrTrainNeuralModel,
} from '../ml/startupMlEngine.ts';
import type { StartupIdeaInput } from '../types/startup.ts';

export const MlModelLabView: React.FC = () => {
  const { activeProject, pushToast } = useApp();
  const [stats, setStats] = useState(getNeuralModelStats());
  const [retraining, setRetraining] = useState(false);
  const [sampleText, setSampleText] = useState(
    'Automated cloud security posture scanner and zero-trust API firewall for fintech engineering teams.'
  );
  const [testResult, setTestResult] = useState<{
    category: string;
    confidence: number;
    topMatch: string;
    similarity: number;
  } | null>(null);

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      const { stats: newStats } = await getOrTrainNeuralModel(true);
      setStats({ ...newStats });
      pushToast({
        type: 'success',
        title: 'TensorFlow.js Model Retrained',
        description: `Final MSE Loss: ${newStats.finalLoss} across ${newStats.trainedEpochs} epochs`,
      });
    } finally {
      setRetraining(false);
    }
  };

  const handleRunSandbox = () => {
    const mockInput: StartupIdeaInput = {
      startupName: 'Sandbox Concept',
      description: sampleText,
      problemStatement: sampleText,
      proposedSolution: sampleText,
      targetAudience: 'Enterprise Teams',
      industry: '',
      location: 'Global',
      estimatedInvestment: 50000,
      revenueModel: 'SaaS Subscription',
      productPricing: 99,
      existingCompetitors: '',
      uniqueFeatures: sampleText,
      customerValidation: '',
    };
    const cls = classifyStartupCategory(mockInput);
    const matches = findSimilarStartups(mockInput);
    setTestResult({
      category: cls.predictedCategory,
      confidence: cls.confidence,
      topMatch: matches[0]?.name || 'Linear',
      similarity: matches[0]?.similarity || 45,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Custom JavaScript & TensorFlow.js ML Lab
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Inspect model architecture, retrain neural weights live, and test raw text classification
          </p>
        </div>

        <button
          type="button"
          onClick={handleRetrain}
          disabled={retraining}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
          <span>{retraining ? 'Training 45 Epochs...' : 'Retrain Neural Network'}</span>
        </button>
      </div>

      {/* Model Architecture Cards */}
      <div className="grid md:grid-cols-3 gap-5">
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Model 1 · Category Classifier</div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
            Multinomial Naive Bayes
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
            Custom JavaScript NLP classifier with Laplace smoothing & softmax probability distribution across 8 venture verticals.
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Model 2 · Concept Matcher</div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
            TF-IDF Cosine Similarity
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
            Vectorizes problem, solution, and differentiators into sparse TF-IDF weights to measure cosine distance against 12 benchmark startups.
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Model 3 · Neural Feasibility Regressor</div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
            TensorFlow.js Sequential MLP
          </h2>
          <div className="mt-2 space-y-1 text-xs font-mono tabular-nums text-indigo-600 dark:text-cyan-400">
            <div>{stats.architecture}</div>
            <div>
              Epochs: {stats.trainedEpochs} · Samples: {stats.trainingSamples} · Loss: {stats.finalLoss}
            </div>
          </div>
        </div>
      </div>

      {/* Live Feature Vector for Active Project */}
      {activeProject && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <BrainCircuit className="w-4.5 h-4.5 text-indigo-500 dark:text-cyan-400" />
            <span>10-Feature Neural Input Vector: {activeProject.input.startupName}</span>
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {activeProject.analysis.mlFeatureVector.map((feat) => (
              <div key={feat.label} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{feat.label}</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-1">
                  {feat.value}%
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400"
                    style={{ width: `${feat.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Classifier Sandbox */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Live NLP Classification & Similarity Sandbox
        </h2>
        <textarea
          rows={3}
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          className="w-full px-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
        />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleRunSandbox}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run JS Classifier</span>
          </button>

          {testResult && (
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <span className="text-indigo-600 dark:text-cyan-400 font-bold">
                Category: {testResult.category} ({testResult.confidence}%)
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                Closest Analog: {testResult.topMatch} ({testResult.similarity}% cosine match)
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { evaluateInterviewAnswerLocally } from '../ml/startupMlEngine.ts';
import type { InterviewMessage, StartupProject } from '../types/startup.ts';

type Persona = 'Seed Angel' | 'Series A VC' | 'Technical Partner';

function buildQuestions(project: StartupProject, persona: Persona): string[] {
  const { input, analysis, financialSummary } = project;
  const competitor = analysis.competitors[0]?.name || 'incumbents';
  if (persona === 'Seed Angel') {
    return [
      `Why are ${input.targetAudience || 'your early adopters'} urgently looking to replace ${competitor} right now?`,
      `Walk me through your validation evidence—how many real buyers confirmed they will pay $${input.productPricing}?`,
      `With $${input.estimatedInvestment.toLocaleString()} initial capital, what exact milestone will you prove in the next 90 days?`,
    ];
  }
  if (persona === 'Series A VC') {
    return [
      `Your financial model projects $${financialSummary.ltv.toLocaleString()} LTV against $${financialSummary.cac.toLocaleString()} CAC (${financialSummary.ltvCacRatio}x). What happens to payback if CAC rises 40%?`,
      `If ${competitor} copies "${input.uniqueFeatures.split(',')[0]?.trim() || 'your core feature'}" next quarter, what structural moat keeps customers locked into ${input.startupName}?`,
      `What is your repeatable go-to-market wedge to grow from initial pilots to $${financialSummary.projectedArrYear2.toLocaleString()} ARR?`,
    ];
  }
  return [
    `What technical bottleneck or data advantage makes ${input.startupName}'s architecture difficult to replicate?`,
    `How do you ensure reliability, onboarding speed, and low gross-margin erosion as usage scales in ${analysis.predictedCategory}?`,
    `What is the single biggest execution risk in your 90-day MVP roadmap and how are you de-risking it?`,
  ];
}

export const InterviewSimulatorView: React.FC = () => {
  const { projects, activeProject, setActiveProjectId, updateProject, geminiAvailable, pushToast, setRoute } = useApp();
  const [persona, setPersona] = useState<Persona>('Series A VC');
  const [qIndex, setQIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [listening, setListening] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const recognitionRef = useRef<any>(null);

  const questions = useMemo(() => {
    if (!activeProject) return [];
    return buildQuestions(activeProject, persona);
  }, [activeProject, persona]);

  const currentQuestion = questions[qIndex % Math.max(1, questions.length)] || '';

  if (!activeProject) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-10 text-center max-w-xl mx-auto">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">No Startup Selected</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
          Analyze a startup idea first to rehearse tailored investor diligence questions.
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

  const speakQuestion = () => {
    if (!('speechSynthesis' in window)) {
      pushToast({ type: 'error', title: 'Speech synthesis is not supported in this browser.' });
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(currentQuestion);
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  };

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast({
        type: 'info',
        title: 'Voice dictation unavailable in this browser',
        description: 'You can type your response directly in the editor below.',
      });
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event: any) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript + ' ';
      }
      setAnswer(transcript.trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim()) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }

    setEvaluating(true);
    try {
      let scores = evaluateInterviewAnswerLocally(currentQuestion, answer, persona, activeProject.input);

      if (geminiAvailable) {
        const res = await fetch('/api/ai/interview-eval', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'PitchPilot' },
          body: JSON.stringify({
            question: currentQuestion,
            answer,
            persona,
            startupName: activeProject.input.startupName,
            category: activeProject.analysis.predictedCategory,
          }),
        }).catch(() => null);

        if (res && res.ok) {
          const json = await res.json();
          if (json.enriched && json.data) {
            const d = json.data;
            const overall = Math.round((d.clarity + d.quantitativeRigor + d.defensibility) / 3);
            scores = {
              clarity: d.clarity,
              quantitativeRigor: d.quantitativeRigor,
              defensibility: d.defensibility,
              overall,
              feedback: d.feedback,
            };
          }
        }
      }

      const entry: InterviewMessage = {
        id: `int-${Date.now()}`,
        question: currentQuestion,
        answer: answer.trim(),
        persona,
        scores: {
          clarity: scores.clarity,
          quantitativeRigor: scores.quantitativeRigor,
          defensibility: scores.defensibility,
          overall: scores.overall,
        },
        feedback: scores.feedback,
        createdAt: new Date().toISOString(),
      };

      const nextHistory = [entry, ...activeProject.interviewHistory];
      const avgInterview = Math.round(
        nextHistory.reduce((sum, item) => sum + item.scores.overall, 0) / nextHistory.length
      );

      const updatedChecklist = activeProject.checklist.map((c) =>
        c.id === 'chk-5' && avgInterview >= 75 ? { ...c, completed: true } : c
      );

      const boostedReadiness =
        scores.overall >= 75
          ? Math.min(97, activeProject.analysis.investorReadinessScore + 2)
          : activeProject.analysis.investorReadinessScore;

      await updateProject(
        {
          ...activeProject,
          interviewHistory: nextHistory,
          checklist: updatedChecklist,
          analysis: {
            ...activeProject.analysis,
            investorReadinessScore: boostedReadiness,
          },
          scoreHistory: [
            ...activeProject.scoreHistory,
            {
              timestamp: new Date().toISOString(),
              label: `VC Defense (${scores.overall}%)`,
              feasibilityScore: activeProject.analysis.feasibilityScore,
              marketPotentialScore: activeProject.analysis.marketPotentialScore,
              financialViabilityScore: activeProject.analysis.financialViabilityScore,
              investorReadinessScore: boostedReadiness,
            },
          ].slice(-10),
        },
        {
          type: 'interview',
          description: `Scored ${scores.overall}/100 on ${persona} interview defense`,
        }
      );

      setAnswer('');
      setQIndex((prev) => (prev + 1) % questions.length);
      pushToast({
        type: 'success',
        title: `Answer Evaluated: ${scores.overall}/100`,
        description: 'Session logged to your project improvement timeline.',
      });
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Investor Interview Simulator
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Practice tough VC questions using Web Speech API voice input & speech synthesis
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

          <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(['Seed Angel', 'Series A VC', 'Technical Partner'] as Persona[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPersona(p);
                  setQIndex(0);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  persona === p
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active Question & Answer Studio */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-indigo-600 dark:text-cyan-400">
                {persona} · Question {(qIndex % questions.length) + 1} of {questions.length}
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1.5 leading-snug">
                {currentQuestion}
              </h2>
            </div>
            <button
              type="button"
              onClick={speakQuestion}
              title="Read question aloud"
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-600 dark:text-slate-300 shrink-0"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitAnswer} className="space-y-4">
            <textarea
              rows={5}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Respond with concrete numbers, customer validation evidence, and structural moat..."
              className="w-full px-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/90 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                  listening
                    ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{listening ? 'Stop Dictation' : 'Speak Answer (Voice)'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQIndex((prev) => (prev + 1) % questions.length)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Skip Question
                </button>
                <button
                  type="submit"
                  disabled={evaluating || !answer.trim()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{evaluating ? 'Scoring...' : 'Evaluate Answer'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Interview History */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1026] p-6 flex flex-col">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
            Evaluated Defense Log
          </h2>
          {activeProject.interviewHistory.length === 0 ? (
            <div className="text-sm text-slate-500 dark:text-slate-400 my-auto text-center py-10">
              Submit your first answer to receive Clarity, Quantitative Rigor, and Defensibility scores.
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-[420px] pr-1">
              {activeProject.interviewHistory.map((item) => (
                <div key={item.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-indigo-600 dark:text-cyan-400">{item.persona}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {item.scores.overall}/100
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{item.question}</p>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>Clarity: {item.scores.clarity}</span>
                    <span>Metrics: {item.scores.quantitativeRigor}</span>
                    <span>Moat: {item.scores.defensibility}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200 dark:border-slate-800">
                    {item.feedback}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

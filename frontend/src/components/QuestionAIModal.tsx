import React, { useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Brain,
  Lightbulb,
  RotateCcw,
  X,
} from 'lucide-react';
import { MathText } from '../components/MathText';

interface IQuestionAIAnalysis {
  analysisVersion?: string;
  cognitiveSkill?: string;
  questionPattern?: string;
  solutionApproach?: string;
  concepts?: string[];
  subConcepts?: string[];
  reasoningType?: string[];
  difficultyAssessment?: string;
  commonTraps?: string[];
  distractorPatterns?: string[];
  requiredKnowledge?: string[];
  gateCharacteristics?: string[];
  analyzedAt?: string;
}

export interface QuestionAIModalProps {
  isOpen: boolean;
  question: any | null;
  onClose: () => void;
  onReanalyze: (id: string) => void;
  isAnalyzing: boolean;
}

function normalizeDisplaySubject(subject?: string): string {
  if (!subject) return '';
  return subject.trim().toLowerCase() === 'databases' ? 'DBMS' : subject;
}

export const QuestionAIModal: React.FC<{
  isOpen: boolean;
  question: any | null;
  onClose: () => void;
  onReanalyze: (id: string) => void;
  isAnalyzing: boolean;
}> = ({ isOpen, question, onClose, onReanalyze, isAnalyzing }) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !question) return null;

  const a: IQuestionAIAnalysis = question.aiAnalysis || {};
  const concepts = Array.isArray(a.concepts) ? a.concepts : [];
  const subConcepts = Array.isArray(a.subConcepts) ? a.subConcepts : [];
  const reasoningTypes = Array.isArray(a.reasoningType) ? a.reasoningType : [];
  const commonTraps = Array.isArray(a.commonTraps) ? a.commonTraps : [];
  const distractorPatterns = Array.isArray(a.distractorPatterns) ? a.distractorPatterns : [];
  const requiredKnowledge = Array.isArray(a.requiredKnowledge) ? a.requiredKnowledge : [];
  const gateCharacteristics = Array.isArray(a.gateCharacteristics) ? a.gateCharacteristics : [];

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="GATE Question Intelligence Inspector"
      onClick={handleBackdropClick}
    >
      <div className="bg-slate-900 border border-purple-900/50 rounded-2xl max-w-3xl w-full p-4 sm:p-6 shadow-2xl my-4 sm:my-8 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/30">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-white">GATE Question Intelligence</h3>
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-purple-950 text-purple-300 border border-purple-800 rounded">
                  v{a.analysisVersion || '3b-v1'}
                </span>
                {a.cognitiveSkill && (
                  <span className="px-2 py-0.5 text-[10px] font-mono uppercase font-bold bg-blue-950 text-blue-300 border border-blue-800 rounded">
                    {a.cognitiveSkill}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 font-mono">
                {question.id} • {normalizeDisplaySubject(question.subject)} • {question.topic}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI intelligence modal"
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="space-y-4">
          {/* Question Pattern Archetype */}
          <div className="p-4 rounded-xl bg-slate-950 border border-purple-900/40">
            <div className="text-xs font-mono uppercase font-bold text-purple-300 mb-1.5 flex items-center space-x-1.5">
              <Activity className="w-4 h-4" />
              <span>Problem Archetype & Pattern</span>
            </div>
            <div className="text-sm text-slate-200 leading-relaxed font-normal">
              <MathText content={a.questionPattern || 'No pattern extracted.'} />
            </div>
          </div>

          {/* Abstract Solution Strategy */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-xs font-mono uppercase font-bold text-slate-300 mb-1.5 flex items-center space-x-1.5">
              <BookOpen className="w-4 h-4" />
              <span>Abstract Solution Approach</span>
            </div>
            <div className="text-xs text-slate-300 leading-relaxed space-y-1">
              <MathText content={a.solutionApproach || 'No solution strategy recorded.'} />
            </div>
          </div>

          {/* Concepts & Sub-Concepts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="text-[11px] font-mono uppercase font-bold text-slate-400 mb-2">
                Core Concepts:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {concepts.map((c, i) => (
                  <span
                    key={`${c}-${i}`}
                    className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-purple-950/60 text-purple-300 border border-purple-800/60"
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="text-[11px] font-mono uppercase font-bold text-slate-400 mb-2">
                Sub-Concepts:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {subConcepts.map((sc, i) => (
                  <span
                    key={`${sc}-${i}`}
                    className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-800 text-slate-300 border border-slate-700"
                  >
                    {sc}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Reasoning & Difficulty Assessment */}
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs font-mono">
            <span className="text-slate-400">Reasoning Types:</span>
            {reasoningTypes.map((r, i) => (
              <span
                key={`${r}-${i}`}
                className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800 uppercase text-[10px]"
              >
                {r}
              </span>
            ))}
            <span className="text-slate-500 mx-1">|</span>
            <span className="text-slate-400">AI Difficulty:</span>
            <span
              className={`px-2 py-0.5 rounded uppercase text-[10px] font-bold ${
                a.difficultyAssessment === 'Easy'
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                  : a.difficultyAssessment === 'Hard'
                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                  : 'bg-amber-950 text-amber-300 border border-amber-800'
              }`}
            >
              {a.difficultyAssessment || 'Medium'}
            </span>
          </div>

          {/* Common Pitfalls & Traps */}
          {commonTraps.length > 0 && (
            <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-900/40">
              <div className="text-xs font-mono uppercase font-bold text-rose-400 mb-2 flex items-center space-x-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>Common Student Traps & Pitfalls</span>
              </div>
              <ul className="text-xs text-rose-200/90 space-y-1.5 list-disc list-inside">
                {commonTraps.map((t, i) => (
                  <li key={i} className="leading-relaxed">
                    <MathText content={t} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Distractor Misconceptions (for MCQ/MSQ) */}
          {distractorPatterns.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-900/40">
              <div className="text-xs font-mono uppercase font-bold text-amber-400 mb-2 flex items-center space-x-1.5">
                <Lightbulb className="w-4 h-4" />
                <span>Distractor Misconceptions</span>
              </div>
              <ul className="text-xs text-amber-200/90 space-y-1.5 list-disc list-inside">
                {distractorPatterns.map((d, i) => (
                  <li key={i} className="leading-relaxed">
                    <MathText content={d} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Required Knowledge & GATE Characteristics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {requiredKnowledge.length > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] font-mono uppercase font-bold text-slate-400 mb-1.5">
                  Required Knowledge:
                </div>
                <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                  {requiredKnowledge.map((k, i) => (
                    <li key={i}>
                      <MathText content={k} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {gateCharacteristics.length > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] font-mono uppercase font-bold text-slate-400 mb-1.5">
                  GATE Characteristics:
                </div>
                <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                  {gateCharacteristics.map((g, i) => (
                    <li key={i}>
                      <MathText content={g} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 mt-4 border-t border-slate-800 text-xs font-mono text-slate-400">
          <span>Analyzed: {a.analyzedAt ? new Date(a.analyzedAt).toLocaleString() : 'N/A'}</span>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => onReanalyze(String(question.id))}
              disabled={isAnalyzing}
              className="px-3 py-1.5 rounded-lg bg-purple-950 hover:bg-purple-900 text-purple-300 border border-purple-800 font-bold transition flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAnalyzing ? 'Re-Analyzing...' : 'Re-Analyze (Force)'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer font-sans transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuestionAIModal;

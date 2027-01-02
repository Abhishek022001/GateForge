import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Bookmark,
  BookOpen,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid,
  Hash,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { ExamBadge } from '../components/ExamBadge';
import { ExplanationCard } from '../components/ExplanationCard';
import { FigureViewer } from '../components/FigureViewer';
import { GateCalculatorModal } from '../components/GateCalculatorModal';
import { MathText } from '../components/MathText';
import { OptionCard } from '../components/OptionCard';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import { IAnswerEvaluation, IQuestion } from '../types/question';
import { formatReferenceAnswer } from '../utils/formatters';
import type { IPracticeFilter } from './HomePage';

interface PracticePageProps {
  onBackToHome: () => void;
  isModalOpen?: boolean;
  setIsModalOpen?: (open: boolean) => void;
  initialFilter?: IPracticeFilter | null;
}

interface NATInputProps {
  value: string | string[] | number | undefined;
  onChange: (val: string) => void;
  isSubmitted: boolean;
  evaluation: IAnswerEvaluation | null;
}

const NATInput: React.FC<NATInputProps> = ({ value, onChange, isSubmitted, evaluation }) => {
  const isCorrect = evaluation?.isCorrect;

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6">
        <div className="flex items-center space-x-2 text-xs font-mono uppercase tracking-wider text-teal-400 font-semibold mb-3">
          <Hash className="w-4 h-4" />
          <span>Numerical Answer Input (Decimal / Integer)</span>
        </div>

        {!isSubmitted ? (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <input
                type="number"
                step="any"
                value={value !== undefined && value !== null ? String(value) : ''}
                onChange={(e) => onChange(e.target.value)}
                placeholder="Enter numerical value (e.g. 5.0, 9, 31)"
                className="w-full px-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className={`p-4 rounded-xl border font-mono flex items-center justify-between ${
                isCorrect
                  ? 'bg-emerald-950/30 border-emerald-600 text-emerald-200'
                  : 'bg-rose-950/30 border-rose-600 text-rose-200'
              }`}
            >
              <div>
                <span className="text-xs uppercase text-slate-400 block mb-1">
                  Your Submitted Value:
                </span>
                <span className="text-xl font-bold">
                  {evaluation ? formatReferenceAnswer(evaluation.userAnswer) : ''}
                </span>
              </div>
              <div className="text-right">
                <span className="text-xs uppercase text-slate-400 block mb-1">
                  Expected Answer:
                </span>
                <span className="text-xl font-bold text-emerald-400">
                  {evaluation ? formatReferenceAnswer(evaluation.correctAnswer) : ''}
                </span>
              </div>
            </div>
            {evaluation?.tolerance !== undefined && (
              <div className="text-xs text-slate-400 font-mono">
                Allowed Numerical Tolerance: ±{evaluation.tolerance}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface SubmitQuizModalProps {
  isOpen: boolean;
  unansweredCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

const SubmitQuizModal: React.FC<SubmitQuizModalProps> = ({
  isOpen,
  unansweredCount,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-quiz-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm gf-fade-in"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
        <div className="flex items-center space-x-3 mb-4">
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h3 id="submit-quiz-title" className="text-lg font-bold text-white">
            Submit Practice Quiz?
          </h3>
        </div>

        <div className="text-sm text-slate-300 leading-relaxed mb-6">
          {unansweredCount > 0 ? (
            <>
              You still have{' '}
              <strong className="text-amber-400 font-mono font-bold text-base">
                {unansweredCount}
              </strong>{' '}
              unanswered / skipped question(s).
              <br />
              <br />
              Unanswered questions will <strong>not</strong> be penalized with negative marks. Are you sure you want to submit your quiz now?
            </>
          ) : (
            <>
              All questions in this session have been answered. Ready to submit and view your final evaluation and score?
            </>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:space-x-3">
          <button
            type="button"
            onClick={onCancel}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer text-center"
          >
            Continue Practice
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20 transition cursor-pointer text-center"
          >
            Confirm &amp; Submit Quiz
          </button>
        </div>
      </div>
    </div>
  );
};

export const PracticePage: React.FC<PracticePageProps> = ({
  onBackToHome,
  isModalOpen: controlledModalOpen,
  setIsModalOpen: setControlledModalOpen,
  initialFilter,
}) => {
  const { showToast } = useToast();
  const [internalModalOpen, setInternalModalOpen] = useState(false);
  const isModalOpen = controlledModalOpen ?? internalModalOpen;
  const setIsModalOpen = setControlledModalOpen ?? setInternalModalOpen;

  const [questions, setQuestions] = useState<IQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [evaluations, setEvaluations] = useState<Record<string, IAnswerEvaluation>>({});
  const [userAnswers, setUserAnswers] = useState<Record<string, string | string[] | number>>({});
  const [flaggedQuestions, setFlaggedQuestions] = useState<Record<string, boolean>>({});
  const [visitedQuestions, setVisitedQuestions] = useState<Record<number, boolean>>({});
  const [selectedPaper, setSelectedPaper] = useState<string>(
    initialFilter?.year ? String(initialFilter.year) : 'all'
  );
  const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isCalculatorOpen, setIsCalculatorOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isQuizSubmitted, setIsQuizSubmitted] = useState<boolean>(false);
  const [reviewFilter, setReviewFilter] = useState<
    'all' | 'correct' | 'incorrect' | 'flagged' | 'unanswered'
  >('all');
  const [timerSeconds, setTimerSeconds] = useState<number>(0);

  useEffect(() => {
    if (isQuizSubmitted || isLoading) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isQuizSubmitted, isLoading]);

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  useEffect(() => {
    if (initialFilter?.year) {
      setSelectedPaper(String(initialFilter.year));
    }
  }, [initialFilter?.year]);

  const loadQuestions = async () => {
    setIsLoading(true);
    setError(null);
    setSubmitError(null);
    try {
      const filter = selectedPaper && selectedPaper !== 'all' ? { year: selectedPaper } : undefined;
      const result = await api.getPaginatedQuestions(filter, 1, 100, false);
      const loaded = result.data || [];

      if (initialFilter?.questionId) {
        const matchIdx = loaded.findIndex((q) => q.id === initialFilter.questionId);
        setCurrentIndex(matchIdx !== -1 ? matchIdx : 0);
      } else {
        setCurrentIndex(0);
      }

      setQuestions(loaded);
      setEvaluations({});
      setUserAnswers({});
      setFlaggedQuestions({});
      setVisitedQuestions({ 0: true });
      setIsQuizSubmitted(false);
      setReviewFilter('all');
      setTimerSeconds(0);
    } catch (err: any) {
      setError(err?.message || 'Could not connect to backend.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, [selectedPaper]);

  const currentQuestion = questions[currentIndex];
  const currentEvaluation = currentQuestion ? evaluations[currentQuestion.id] || null : null;
  const currentAnswer = currentQuestion ? userAnswers[currentQuestion.id] : undefined;
  const isFlagged = currentQuestion ? Boolean(flaggedQuestions[currentQuestion.id]) : false;

  useEffect(() => {
    if (currentQuestion) {
      setVisitedQuestions((prev) => ({ ...prev, [currentIndex]: true }));
    }
  }, [currentIndex, currentQuestion]);

  const handleSelectOption = (optionId: string) => {
    if (currentEvaluation || isQuizSubmitted || isSubmitting || !currentQuestion) return;
    setSubmitError(null);

    if (currentQuestion.questionType === 'MSQ') {
      const currentList = Array.isArray(currentAnswer) ? [...currentAnswer] : [];
      const exists = currentList.includes(optionId);
      const nextList = exists
        ? currentList.filter((id) => id !== optionId)
        : [...currentList, optionId].sort();
      setUserAnswers((prev) => ({ ...prev, [currentQuestion.id]: nextList }));
    } else {
      setUserAnswers((prev) => ({ ...prev, [currentQuestion.id]: optionId }));
    }
  };

  const handleNATChange = (val: string) => {
    if (currentEvaluation || isQuizSubmitted || isSubmitting || !currentQuestion) return;
    setSubmitError(null);
    setUserAnswers((prev) => ({ ...prev, [currentQuestion.id]: val }));
  };

  const handleClearResponse = () => {
    if (currentEvaluation || isQuizSubmitted || isSubmitting || !currentQuestion) return;
    setSubmitError(null);
    setUserAnswers((prev) => {
      const next = { ...prev };
      delete next[currentQuestion.id];
      return next;
    });
    showToast('Response cleared', 'info');
  };

  const handleToggleFlag = () => {
    if (!currentQuestion) return;
    const nextState = !isFlagged;
    setFlaggedQuestions((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    showToast(nextState ? 'Marked for Review' : 'Unmarked for Review', 'info');
  };

  const handleSubmitAnswer = async () => {
    if (!currentQuestion || currentAnswer === undefined || isSubmitting || isQuizSubmitted) return;

    if (
      currentQuestion.questionType === 'MSQ' &&
      (!Array.isArray(currentAnswer) || currentAnswer.length === 0)
    ) {
      showToast('Please select at least one option for this MSQ question.', 'warning');
      return;
    }

    if (currentQuestion.questionType === 'NAT' && (currentAnswer === '' || currentAnswer === null)) {
      showToast('Please enter a numerical answer before submitting.', 'warning');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const evalData = await api.submitAnswer(currentQuestion.id, currentAnswer);
      setEvaluations((prev) => ({ ...prev, [currentQuestion.id]: evalData }));
      if (evalData.isCorrect) {
        showToast('Correct! Marks awarded.', 'success');
      } else {
        showToast('Answer recorded. Check derivation below.', 'warning');
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not submit your answer. Please try again.';
      setSubmitError(msg);
      showToast(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextQuestion = () => {
    setSubmitError(null);
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      setIsModalOpen(true);
    }
  };

  const handlePreviousQuestion = () => {
    setSubmitError(null);
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  const handleJump = (idx: number) => {
    setSubmitError(null);
    if (idx >= 0 && idx < questions.length) {
      setCurrentIndex(idx);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setIsPaletteOpen(false);
      }
    }
  };

  const handleConfirmSubmitQuiz = () => {
    setIsModalOpen(false);
    setIsQuizSubmitted(true);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isQuizSubmitted || isLoading || isCalculatorOpen || isModalOpen) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        if (e.key === 'Enter' && tag === 'input') {
          handleSubmitAnswer();
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleNextQuestion();
      } else if (e.key === 'ArrowLeft' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handlePreviousQuestion();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleToggleFlag();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleClearResponse();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (currentEvaluation) {
          handleNextQuestion();
        } else {
          handleSubmitAnswer();
        }
      } else if (currentQuestion?.options) {
        const key = e.key.toUpperCase();
        if (['1', 'A'].includes(key) && currentQuestion.options[0]) {
          handleSelectOption(currentQuestion.options[0].id);
        }
        if (['2', 'B'].includes(key) && currentQuestion.options[1]) {
          handleSelectOption(currentQuestion.options[1].id);
        }
        if (['3', 'C'].includes(key) && currentQuestion.options[2]) {
          handleSelectOption(currentQuestion.options[2].id);
        }
        if (['4', 'D'].includes(key) && currentQuestion.options[3]) {
          handleSelectOption(currentQuestion.options[3].id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentIndex,
    currentQuestion,
    currentAnswer,
    currentEvaluation,
    isQuizSubmitted,
    isLoading,
    isCalculatorOpen,
    isModalOpen,
  ]);

  const answeredCount = Object.keys(evaluations).length;
  const totalQuestions = questions.length;
  const unansweredCount = totalQuestions - answeredCount;
  const correctCount = Object.values(evaluations).filter((e) => e.isCorrect).length;
  const incorrectCount = answeredCount - correctCount;
  const flaggedCount = Object.values(flaggedQuestions).filter(Boolean).length;

  const totalMarks = useMemo(() => {
    let marks = 0;
    for (const [qId, evalItem] of Object.entries(evaluations)) {
      const q = questions.find((item) => item.id === qId);
      const qMarks = q?.marks || 1;
      if (evalItem.isCorrect) {
        marks += qMarks;
      } else if (evalItem.questionType === 'MCQ') {
        marks -= qMarks === 2 ? 0.66 : 0.33;
      }
    }
    return marks.toFixed(2);
  }, [evaluations, questions]);

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 text-center">
        <div className="inline-block p-4 rounded-2xl bg-slate-900 border border-white/[0.08] shadow-2xl mb-4">
          <div className="w-8 h-8 border-[3px] border-brand-500 border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
        <h3 className="text-lg font-bold text-white mb-1">Loading Authentic GATE CBT Simulation</h3>
        <p className="text-xs text-slate-400 font-mono">
          Initializing official questions, diagrams, and KaTeX mathematical engine...
        </p>
      </div>
    );
  }

  if (error || questions.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <div className="p-6 rounded-2xl bg-rose-950/30 border border-rose-800/80 shadow-2xl">
          <h3 className="text-lg font-bold text-white mb-2">Practice Session Unavailable</h3>
          <p className="text-xs text-rose-300/80 mb-6">
            {error || 'No questions loaded for selected filter.'}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={loadQuestions}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer transition"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={() => setSelectedPaper('all')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer transition"
            >
              Reset Paper Filter
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Summary View
  if (isQuizSubmitted) {
    const filteredQuestions = questions.filter((q) => {
      const evalItem = evaluations[q.id];
      if (reviewFilter === 'correct') return evalItem?.isCorrect === true;
      if (reviewFilter === 'incorrect') return evalItem && evalItem.isCorrect === false;
      if (reviewFilter === 'unanswered') return !evalItem;
      if (reviewFilter === 'flagged') return Boolean(flaggedQuestions[q.id]);
      return true;
    });

    return (
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 gf-fade-in">
        <div className="bg-slate-900/90 border border-white/[0.08] rounded-2xl p-6 sm:p-8 shadow-2xl mb-10">
          <div className="text-center mb-8">
            <div className="inline-flex p-3 rounded-2xl bg-brand-950/80 border border-brand-800/80 mb-3 shadow-glow">
              <Award className="w-7 h-7 text-brand-400" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              GATE CS Official Practice Results
            </h2>
            <p className="text-xs text-slate-400 font-mono mt-1">
              Time Elapsed: <strong className="text-brand-300">{formatTime(timerSeconds)}</strong> •
              Standard Official GATE Marking Scheme
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-8">
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center">
              <div className="text-xs font-mono uppercase text-slate-400 mb-1">Total Questions</div>
              <div className="text-2xl font-mono font-bold text-slate-200">{totalQuestions}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center">
              <div className="text-xs font-mono uppercase text-slate-400 mb-1">Attempted</div>
              <div className="text-2xl font-mono font-bold text-brand-400">{answeredCount}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center">
              <div className="text-xs font-mono uppercase text-slate-400 mb-1">Unanswered</div>
              <div className="text-2xl font-mono font-bold text-slate-400">{unansweredCount}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-950 border border-emerald-900/40 text-center">
              <div className="text-xs font-mono uppercase text-emerald-400 mb-1">Correct</div>
              <div className="text-2xl font-mono font-bold text-emerald-400">{correctCount}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-950 border border-rose-900/40 text-center">
              <div className="text-xs font-mono uppercase text-rose-400 mb-1">Incorrect</div>
              <div className="text-2xl font-mono font-bold text-rose-400">{incorrectCount}</div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-brand-950/30 border border-brand-800/40 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-brand-400 font-semibold">
                Net Score (Authentic GATE Marking)
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                1-Mark MCQ: +1 / -0.33 • 2-Mark MCQ: +2 / -0.66 • MSQ &amp; NAT: No Negative Marking
              </div>
            </div>
            <div className="text-3xl font-mono font-extrabold text-brand-300">
              {totalMarks} <span className="text-sm font-sans text-slate-400">Marks</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6 mt-6 border-t border-slate-800">
            <button
              type="button"
              onClick={loadQuestions}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center justify-center space-x-2 cursor-pointer transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Retake Practice</span>
            </button>
            <button
              type="button"
              onClick={onBackToHome}
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer transition"
            >
              Back to Overview
            </button>
          </div>
        </div>

        {/* Detailed Question Review */}
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-white">Comprehensive Question Review</h3>
            <div className="flex items-center space-x-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs font-mono overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: `All (${totalQuestions})`, active: 'bg-slate-800 text-white font-bold' },
                  { id: 'correct', label: `Correct (${correctCount})`, active: 'bg-emerald-950 text-emerald-300 font-bold' },
                  { id: 'incorrect', label: `Incorrect (${incorrectCount})`, active: 'bg-rose-950 text-rose-300 font-bold' },
                  { id: 'flagged', label: `Flagged (${flaggedCount})`, active: 'bg-purple-950 text-purple-300 font-bold' },
                  { id: 'unanswered', label: `Unanswered (${unansweredCount})`, active: 'bg-slate-800 text-slate-300 font-bold' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReviewFilter(tab.id)}
                  className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
                    reviewFilter === tab.id ? tab.active : 'text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredQuestions.map((q) => {
            const evalItem = evaluations[q.id];
            const isAttempted = Boolean(evalItem);
            const isCorrect = evalItem?.isCorrect;
            const qMarks = q.marks || 1;
            const expectedAns = evalItem?.correctAnswer ?? q.correctAnswer;

            return (
              <div
                key={q.id}
                className="bg-slate-900/80 border border-white/[0.08] rounded-2xl p-6 shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold text-slate-400">
                      Q{questions.findIndex((item) => item.id === q.id) + 1}
                    </span>
                    <ExamBadge label={q.questionType} variant="type" questionType={q.questionType} />
                    <ExamBadge label={q.subject} variant="subject" />
                    <ExamBadge label={q.difficulty} variant="difficulty" difficulty={q.difficulty} />
                    <ExamBadge
                      label={`${qMarks} Mark${qMarks > 1 ? 's' : ''}`}
                      variant="marks"
                      marks={qMarks}
                    />
                    {flaggedQuestions[q.id] && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-950 text-purple-300 border border-purple-800">
                        Flagged
                      </span>
                    )}
                  </div>

                  <div>
                    {!isAttempted ? (
                      <span className="px-2.5 py-1 rounded-md text-xs font-mono bg-slate-800 text-slate-400 border border-slate-700">
                        Unanswered (0 Marks)
                      </span>
                    ) : isCorrect ? (
                      <span className="px-2.5 py-1 rounded-md text-xs font-mono bg-emerald-950 text-emerald-400 border border-emerald-800 font-bold">
                        Correct (+{qMarks}.00 Marks)
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-md text-xs font-mono bg-rose-950 text-rose-400 border border-rose-800 font-bold">
                        {q.questionType === 'MCQ'
                          ? `Incorrect (-${qMarks === 2 ? '0.66' : '0.33'} Marks)`
                          : 'Incorrect (0.00 Marks)'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-base text-slate-100 mb-4 leading-relaxed">
                  <MathText content={q.question} />
                </div>

                {q.imageUrl && (
                  <FigureViewer
                    imageUrl={q.imageUrl}
                    year={q.year || q.source?.year}
                    questionNumber={q.questionNumber || q.id}
                  />
                )}

                {q.options && q.options.length > 0 && (
                  <div className="space-y-2 mb-4">
                    {q.options.map((opt) => {
                      const isCorrectOpt = Array.isArray(expectedAns)
                        ? expectedAns.includes(opt.id)
                        : expectedAns === opt.id;
                      const isUserSelected =
                        isAttempted &&
                        (Array.isArray(evalItem.userAnswer)
                          ? evalItem.userAnswer.includes(opt.id)
                          : evalItem.userAnswer === opt.id);

                      let optStyles = 'bg-slate-950/60 border-slate-800 text-slate-300';
                      if (isCorrectOpt) {
                        optStyles =
                          'bg-emerald-950/30 border-emerald-600/80 text-emerald-100 font-semibold';
                      } else if (isUserSelected && !isCorrectOpt) {
                        optStyles =
                          'bg-rose-950/30 border-rose-600/80 text-rose-100 line-through';
                      }

                      return (
                        <div
                          key={opt.id}
                          className={`p-3 rounded-xl border text-xs flex items-start space-x-3 ${optStyles}`}
                        >
                          <span className="font-mono font-bold">{opt.id}.</span>
                          <div className="flex-1">
                            <MathText content={opt.text} />
                          </div>
                          {isCorrectOpt && (
                            <span className="text-emerald-400 text-[10px] uppercase font-mono font-bold">
                              Correct Option
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.questionType === 'NAT' && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs mb-4 flex items-center justify-between">
                    <div>
                      Your Entry:{' '}
                      <strong className="text-white">
                        {evalItem ? formatReferenceAnswer(evalItem.userAnswer) : 'Not Answered'}
                      </strong>
                    </div>
                    <div>
                      Correct Expected:{' '}
                      <strong className="text-emerald-400">
                        {formatReferenceAnswer(expectedAns) || 'Submit to reveal'}
                      </strong>
                    </div>
                  </div>
                )}

                {(evalItem?.explanation || q.explanation) && (
                  <div className="bg-slate-950/60 rounded-xl p-4 border border-slate-800/80 text-xs leading-relaxed text-slate-300">
                    <div className="font-mono uppercase font-bold text-slate-400 mb-1.5 flex items-center space-x-1.5">
                      <BookOpen className="w-4 h-4 text-brand-400" />
                      <span>Solution &amp; Derivation:</span>
                    </div>
                    <MathText content={evalItem?.explanation || q.explanation || ''} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Active Practice CBT Simulation
  const percentage = Math.round(((currentIndex + 1) / totalQuestions) * 100);
  const isMSQ = currentQuestion?.questionType === 'MSQ';
  const isNAT = currentQuestion?.questionType === 'NAT';
  const isCurrentAnswered = currentEvaluation !== null;
  const hasSelectedAnswer = isMSQ
    ? Array.isArray(currentAnswer) && currentAnswer.length > 0
    : currentAnswer !== undefined && currentAnswer !== '';
  const qMarks = currentQuestion?.marks || 1;

  const renderPaletteButtons = (btnHeightClass: string) =>
    questions.map((q, idx) => {
      const isCurrent = idx === currentIndex;
      const evalItem = evaluations[q.id];
      const ans = userAnswers[q.id];
      const hasInput =
        ans !== undefined && ans !== '' && (!Array.isArray(ans) || ans.length > 0);
      const isQFlagged = Boolean(flaggedQuestions[q.id]);
      const isVisited = Boolean(visitedQuestions[idx]);

      let btnStyles = 'bg-slate-850 text-slate-400 border-slate-700 hover:bg-slate-800';
      if (isQFlagged && (evalItem || hasInput)) {
        btnStyles = 'bg-purple-800 text-white border-purple-500 font-bold ring-2 ring-emerald-400';
      } else if (isQFlagged) {
        btnStyles = 'bg-purple-700 text-white border-purple-500 font-bold';
      } else if (evalItem) {
        btnStyles = evalItem.isCorrect
          ? 'bg-emerald-600 text-white border-emerald-500 font-bold'
          : 'bg-rose-900 text-rose-200 border-rose-700 font-bold';
      } else if (hasInput) {
        btnStyles = 'bg-emerald-600 text-white border-emerald-500 font-bold';
      } else if (isVisited) {
        btnStyles = 'bg-rose-950 text-rose-300 border-rose-800';
      }

      if (isCurrent) {
        btnStyles += ' ring-2 ring-brand-400 font-extrabold shadow-glow';
      }

      return (
        <button
          key={q.id}
          type="button"
          onClick={() => handleJump(idx)}
          className={`${btnHeightClass} rounded-lg border font-mono text-xs transition flex items-center justify-center cursor-pointer ${btnStyles}`}
          title={`Q${idx + 1} (${q.questionType}) • ${q.subject}`}
        >
          {idx + 1}
        </button>
      );
    });

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 min-w-0">
      <SubmitQuizModal
        isOpen={isModalOpen}
        unansweredCount={unansweredCount}
        onConfirm={handleConfirmSubmitQuiz}
        onCancel={() => setIsModalOpen(false)}
      />

      <GateCalculatorModal
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
      />

      {/* Top Practice Navigation & Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-4 sm:mb-5">
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center space-x-1.5 text-xs font-medium text-slate-400 hover:text-white transition cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Back to Overview</span>
          <span className="sm:hidden">Back</span>
        </button>

        <div className="order-3 sm:order-none w-full sm:w-auto flex items-center space-x-1 sm:space-x-1.5 bg-slate-900 p-1 rounded-xl border border-white/[0.08] text-xs font-mono overflow-x-auto no-scrollbar max-w-full min-w-0">
          {[
            { label: 'All Papers', val: 'all' },
            { label: 'GATE 2025', val: '2025' },
            { label: 'GATE 2024', val: '2024' },
            { label: 'GATE 2023', val: '2023' },
            { label: 'GATE 2022', val: '2022' },
          ].map((p) => (
            <button
              key={p.val}
              type="button"
              onClick={() => setSelectedPaper(p.val)}
              className={`px-2.5 sm:px-3 py-1 rounded-lg transition cursor-pointer whitespace-nowrap text-[11px] sm:text-xs ${
                selectedPaper === p.val
                  ? 'bg-brand-600 text-white font-bold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsCalculatorOpen(true)}
            className="inline-flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono font-semibold transition cursor-pointer shadow-sm"
            title="Open GATE Virtual Scientific Calculator"
          >
            <Calculator className="w-4 h-4" />
            <span className="hidden sm:inline">Calculator</span>
            <span className="sm:hidden">Calc</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPaletteOpen((v) => !v)}
            className={`inline-flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold transition cursor-pointer shadow-sm ${
              isPaletteOpen
                ? 'bg-brand-950 text-brand-300 border-brand-600'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
            title="Toggle GATE Question Palette"
          >
            <Grid className="w-4 h-4" />
            <span>Palette</span>
            <span className="hidden sm:inline">
              ({answeredCount}/{totalQuestions})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-mono font-bold transition cursor-pointer"
          >
            <Flag className="w-4 h-4" />
            <span className="hidden sm:inline">Submit Quiz</span>
            <span className="sm:hidden">Submit</span>
          </button>
        </div>
      </div>

      {/* Exam Live Info Strip */}
      <div className="w-full bg-slate-900/80 border border-white/[0.08] rounded-xl p-4 shadow-sm mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-brand-400">
              Question
            </span>
            <span className="text-sm font-semibold text-slate-200 whitespace-nowrap">
              <span className="text-brand-400 font-mono font-bold text-base">
                {currentIndex + 1}
              </span>{' '}
              of <span className="font-mono">{totalQuestions}</span>
            </span>
            <span className="text-slate-600 hidden sm:inline">|</span>
            <span className="inline-flex items-center space-x-1.5 text-xs font-mono text-slate-300 bg-slate-950 px-2.5 py-0.5 rounded border border-slate-800 whitespace-nowrap">
              <Clock className="w-3.5 h-3.5" />
              <span className="text-white font-bold">{formatTime(timerSeconds)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-mono">
            <span className="text-slate-300">
              Attempted: <strong className="text-white">{answeredCount}</strong>/{totalQuestions}
            </span>
            {flaggedCount > 0 && (
              <span className="text-purple-400 bg-purple-950/70 border border-purple-800 px-2 py-0.5 rounded">
                Flagged: {flaggedCount}
              </span>
            )}
            {answeredCount > 0 && (
              <span className="text-emerald-400 bg-emerald-950/70 border border-emerald-800 px-2 py-0.5 rounded">
                Correct: {correctCount}
              </span>
            )}
            <span className="text-slate-400 font-bold">{percentage}%</span>
          </div>
        </div>

        <div className="relative w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-brand-600 to-indigo-500 rounded-full transition-all duration-300"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {/* Inline Submission Error Banner */}
      {submitError && (
        <div
          role="alert"
          className="mb-4 bg-rose-950/30 border border-rose-800/80 rounded-xl px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="break-words">{submitError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmitError(null)}
            aria-label="Dismiss error"
            className="p-1 rounded-md text-rose-300 hover:text-white hover:bg-rose-900/50 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        <div className={`min-w-0 ${isPaletteOpen ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          {currentQuestion && (
            <div className="bg-slate-900/90 border border-white/[0.08] rounded-2xl shadow-xl overflow-hidden backdrop-blur-sm min-w-0">
              {/* Card Header */}
              <div className="p-4 sm:p-5 border-b border-white/[0.08] bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <ExamBadge label={currentQuestion.exam || 'GATE CS'} variant="primary" />
                  <ExamBadge
                    label={currentQuestion.questionType}
                    variant="type"
                    questionType={currentQuestion.questionType}
                  />
                  <ExamBadge label={currentQuestion.subject} variant="subject" />
                  <ExamBadge
                    label={currentQuestion.difficulty}
                    variant="difficulty"
                    difficulty={currentQuestion.difficulty}
                  />
                  <ExamBadge
                    label={`${qMarks} Mark${qMarks > 1 ? 's' : ''}`}
                    variant="marks"
                    marks={qMarks}
                  />
                  {(currentQuestion.year || currentQuestion.source?.year) && (
                    <span className="px-2 py-0.5 rounded text-xs font-mono bg-slate-800 text-slate-300 border border-slate-700">
                      {currentQuestion.year || currentQuestion.source?.year}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold border whitespace-nowrap ${
                      currentQuestion.questionType === 'MCQ'
                        ? 'bg-rose-950/50 text-rose-300 border-rose-800/60'
                        : 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60'
                    }`}
                  >
                    {currentQuestion.questionType === 'MCQ'
                      ? `Negative Marking: -${qMarks === 2 ? '0.66' : '0.33'}`
                      : 'No Negative Marking'}
                  </span>

                  <button
                    type="button"
                    onClick={handleToggleFlag}
                    className={`px-3 py-1 rounded-xl text-xs font-mono font-semibold border transition cursor-pointer flex items-center space-x-1.5 whitespace-nowrap ${
                      isFlagged
                        ? 'bg-purple-900 text-white border-purple-500 shadow-sm'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white'
                    }`}
                    title="Mark for Review (Hotkey: [F])"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{isFlagged ? 'Flagged [F]' : 'Mark Review [F]'}</span>
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 md:p-8 min-w-0">
                <div className="text-base md:text-lg leading-relaxed text-slate-100 font-normal mb-6 overflow-x-auto break-words">
                  <MathText content={currentQuestion.question} />
                </div>

                {currentQuestion.imageUrl && (
                  <FigureViewer
                    imageUrl={currentQuestion.imageUrl}
                    year={currentQuestion.year || currentQuestion.source?.year}
                    questionNumber={currentQuestion.questionNumber || currentQuestion.id}
                  />
                )}

                {!isNAT && currentQuestion.options && (
                  <div className="space-y-3 mb-8">
                    <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-semibold mb-2 flex items-center justify-between">
                      <span>
                        {isMSQ ? 'Select one or more options (MSQ):' : 'Select one option (MCQ):'}
                      </span>
                      {isMSQ && (
                        <span className="text-purple-400 text-[11px] lowercase">
                          multiple options may be correct
                        </span>
                      )}
                    </div>
                    {currentQuestion.options.map((option) => {
                      const isSelected = isMSQ
                        ? Array.isArray(currentAnswer) && currentAnswer.includes(option.id)
                        : currentAnswer === option.id;

                      const isUserSelection =
                        currentEvaluation !== null
                          ? Array.isArray(currentEvaluation.userAnswer)
                            ? currentEvaluation.userAnswer.includes(option.id)
                            : currentEvaluation.userAnswer === option.id
                          : false;

                      const isCorrectOption =
                        currentEvaluation !== null
                          ? Array.isArray(currentEvaluation.correctAnswer)
                            ? currentEvaluation.correctAnswer.includes(option.id)
                            : currentEvaluation.correctAnswer === option.id
                          : null;

                      return (
                        <OptionCard
                          key={option.id}
                          option={option}
                          isMSQ={isMSQ}
                          isSelected={isSelected}
                          isSubmitted={isCurrentAnswered}
                          isCorrectOption={isCorrectOption}
                          isUserSelection={isUserSelection}
                          onSelect={handleSelectOption}
                          disabled={isSubmitting}
                        />
                      );
                    })}
                  </div>
                )}

                {isNAT && (
                  <div className="mb-8">
                    <NATInput
                      value={currentAnswer}
                      onChange={handleNATChange}
                      isSubmitted={isCurrentAnswered}
                      evaluation={currentEvaluation}
                    />
                  </div>
                )}

                {currentEvaluation && <ExplanationCard evaluation={currentEvaluation} />}

                {/* Bottom Action Footer */}
                <div className="mt-8 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
                  <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 sm:space-x-2.5">
                    <button
                      type="button"
                      onClick={handlePreviousQuestion}
                      disabled={currentIndex === 0 || isSubmitting}
                      className="inline-flex items-center justify-center space-x-1 sm:space-x-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 border border-slate-700 transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span className="hidden sm:inline">Previous [←]</span>
                      <span className="sm:hidden">Prev</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearResponse}
                      disabled={!hasSelectedAnswer || isCurrentAnswered || isSubmitting}
                      className="px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-mono font-semibold bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 disabled:opacity-30 transition cursor-pointer disabled:cursor-not-allowed text-center"
                      title="Clear current selection (Hotkey: [C])"
                    >
                      <span className="hidden sm:inline">Clear [C]</span>
                      <span className="sm:hidden">Clear</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleNextQuestion}
                      disabled={isSubmitting}
                      className="inline-flex items-center justify-center space-x-1 sm:space-x-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                      title="Move to next question without answering"
                    >
                      <span className="hidden sm:inline">
                        {currentIndex < totalQuestions - 1
                          ? isCurrentAnswered
                            ? 'Next Question'
                            : 'Next / Skip'
                          : 'Review / Finish'}{' '}
                        [→]
                      </span>
                      <span className="sm:hidden">Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-end sm:space-x-3 w-full sm:w-auto">
                    {!isCurrentAnswered ? (
                      <button
                        type="button"
                        onClick={handleSubmitAnswer}
                        disabled={!hasSelectedAnswer || isSubmitting}
                        className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-lg shadow-brand-600/25 disabled:opacity-40 disabled:hover:bg-brand-600 transition-all cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isSubmitting ? (
                          <span>Evaluating...</span>
                        ) : (
                          <>
                            <Send className="w-4 h-4" />
                            <span className="hidden sm:inline">Save &amp; Submit [Enter]</span>
                            <span className="sm:hidden">Save &amp; Submit</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleNextQuestion}
                        className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-lg shadow-brand-600/25 transition-all cursor-pointer"
                      >
                        <span className="hidden sm:inline">
                          {currentIndex < totalQuestions - 1 ? 'Next Question' : 'View Results'} [Enter]
                        </span>
                        <span className="sm:hidden">
                          {currentIndex < totalQuestions - 1 ? 'Next Question' : 'View Results'}
                        </span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/60 text-center text-[11px] font-mono text-slate-400 hidden sm:block">
                  Hotkeys: <span className="text-slate-300">[1-4 / A-D]</span> Select Option •{' '}
                  <span className="text-slate-300">[F]</span> Mark Review •{' '}
                  <span className="text-slate-300">[C]</span> Clear •{' '}
                  <span className="text-slate-300">[Enter]</span> Submit •{' '}
                  <span className="text-slate-300">[← / →]</span> Navigate
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Sidebar Palette */}
        {isPaletteOpen && (
          <div className="hidden lg:block lg:col-span-1 bg-slate-900/95 border border-white/[0.08] rounded-2xl p-5 shadow-2xl backdrop-blur-md sticky top-20">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
              <div className="flex items-center space-x-2 text-xs font-mono font-bold text-white uppercase">
                <Grid className="w-4 h-4" />
                <span>Question Palette</span>
              </div>
              <button
                type="button"
                onClick={() => setIsPaletteOpen(false)}
                aria-label="Close palette"
                className="p-1 rounded-md text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono mb-4 pb-3 border-b border-slate-800 text-slate-400">
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-emerald-600 inline-block"></span>
                <span>Answered ({answeredCount})</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-purple-600 inline-block"></span>
                <span>Flagged ({flaggedCount})</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-rose-950 border border-rose-800 inline-block"></span>
                <span>Not Answered</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-slate-800 border border-slate-700 inline-block"></span>
                <span>Not Visited</span>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2 max-h-[380px] overflow-y-auto pr-1">
              {renderPaletteButtons('h-8')}
            </div>
          </div>
        )}

        {/* Mobile Slide-Over Palette Drawer */}
        {isPaletteOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm gf-fade-in">
            <div className="w-full max-w-xs sm:max-w-sm h-full bg-slate-900 border-l border-white/[0.1] p-4 sm:p-5 flex flex-col shadow-2xl overflow-y-auto">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-mono font-bold text-white uppercase">
                  <Grid className="w-4 h-4" />
                  <span>Question Palette</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPaletteOpen(false)}
                  aria-label="Close question palette"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-800/80 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono mb-4 pb-3 border-b border-slate-800 text-slate-400">
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-600 inline-block"></span>
                  <span>Answered ({answeredCount})</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-purple-600 inline-block"></span>
                  <span>Flagged ({flaggedCount})</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-rose-950 border border-rose-800 inline-block"></span>
                  <span>Not Answered</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-slate-800 border border-slate-700 inline-block"></span>
                  <span>Not Visited</span>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-2 overflow-y-auto flex-grow pr-1">
                {renderPaletteButtons('h-9')}
              </div>

              <div className="pt-3 mt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsPaletteOpen(false)}
                  className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold cursor-pointer transition"
                >
                  Close Palette
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

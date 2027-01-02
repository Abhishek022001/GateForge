import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Brain,
  Copy,
  Database,
  Image as ImageIcon,
  Search,
  Tag,
  Terminal,
  Upload,
} from 'lucide-react';
import { ExamBadge } from '../components/ExamBadge';
import { FigureViewer } from '../components/FigureViewer';
import { ImportModal } from '../components/ImportModal';
import { MathText } from '../components/MathText';
import { QuestionAIModal } from '../components/QuestionAIModal';
import { useToast } from '../components/Toast';
import { getApiBaseUrl } from '../services/api';

interface ITaxonomy {
  subjects: string[];
  questionTypes: string[];
  difficultyLevels: string[];
  sourceTypes: string[];
}

interface IPaginationState {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function normalizeDisplaySubject(subject?: string): string {
  if (!subject) return '';
  return subject.trim().toLowerCase() === 'databases' ? 'DBMS' : subject;
}

function isOfficialPyqSource(sourceType?: string): boolean {
  const norm = (sourceType || '').toUpperCase();
  return norm === 'PYQ' || norm === 'OFFICIAL_PYQ';
}

function formatNatAnswer(q: any): string {
  if (q.correctAnswer !== null && q.correctAnswer !== undefined && String(q.correctAnswer).trim() !== '') {
    return String(q.correctAnswer);
  }
  const range = q.numericalAnswer || q.numericalRange;
  if (range && typeof range.min === 'number' && typeof range.max === 'number') {
    return range.min === range.max ? String(range.min) : `${range.min} to ${range.max}`;
  }
  return 'N/A';
}

function optionMatchesSet(optId: string, ans: unknown): boolean {
  if (Array.isArray(ans)) {
    return ans.map((a) => String(a).trim().toUpperCase()).includes(optId.toUpperCase());
  }
  if (typeof ans === 'string') {
    return ans
      .split(',')
      .map((a) => a.trim().toUpperCase())
      .includes(optId.toUpperCase());
  }
  return false;
}

export const QuestionBankPage: React.FC<{
  onStartPracticeWithFilter?: (filter?: Record<string, any>) => void;
}> = ({ onStartPracticeWithFilter }) => {
  const { showToast } = useToast();
  const [questions, setQuestions] = useState<any[]>([]);
  const [pagination, setPagination] = useState<IPaginationState>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [taxonomy, setTaxonomy] = useState<ITaxonomy>({
    subjects: [],
    questionTypes: [],
    difficultyLevels: [],
    sourceTypes: [],
  });
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('');
  const [selectedSource, setSelectedSource] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [selectedMarks, setSelectedMarks] = useState<string>('');
  const [onlyFigures, setOnlyFigures] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedAIStatus, setSelectedAIStatus] = useState<string>(''); // '', 'true', 'false'
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [selectedQuestionForAI, setSelectedQuestionForAI] = useState<any | null>(null);
  const [analyzingQuestionIds, setAnalyzingQuestionIds] = useState<Record<string, boolean>>({});
  const [isModalAnalyzing, setIsModalAnalyzing] = useState<boolean>(false);

  const fetchTaxonomy = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/taxonomy`, { signal });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data) {
        const subjects: string[] = Array.isArray(json.data.subjects)
          ? Array.from(new Set<string>(json.data.subjects.map(normalizeDisplaySubject)))
          : [];
        setTaxonomy({
          subjects,
          questionTypes: Array.isArray(json.data.questionTypes) ? json.data.questionTypes : [],
          difficultyLevels: Array.isArray(json.data.difficultyLevels)
            ? json.data.difficultyLevels
            : [],
          sourceTypes: Array.isArray(json.data.sourceTypes) ? json.data.sourceTypes : [],
        });
      }
    } catch (e: unknown) {
      if ((e as { name?: string })?.name === 'AbortError') return;
      console.warn('Could not fetch taxonomy:', e);
    }
  }, []);

  const loadBankQuestions = useCallback(
    async (page = 1, signal?: AbortSignal) => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        params.append('page', String(page));
        params.append('limit', String(pagination.limit));
        params.append('includeAnswer', 'true');

        if (selectedSubject) params.append('subject', selectedSubject);
        if (selectedType) params.append('questionType', selectedType);
        if (selectedDifficulty) params.append('difficulty', selectedDifficulty);
        if (selectedSource) params.append('sourceType', selectedSource);
        if (selectedAIStatus) params.append('analyzed', selectedAIStatus);
        if (selectedYear) params.append('year', selectedYear);
        if (selectedMarks) params.append('marks', selectedMarks);
        if (onlyFigures) params.append('hasFigure', 'true');
        if (searchQuery.trim()) params.append('search', searchQuery.trim());

        const res = await fetch(`${getApiBaseUrl()}/api/questions?${params.toString()}`, {
          signal,
        });
        const json = await res.json().catch(() => null);

        if (res.ok && json?.success) {
          setQuestions(Array.isArray(json.data) ? json.data : []);
          if (json.pagination) {
            setPagination(json.pagination as IPaginationState);
          }
        } else if (!signal?.aborted) {
          showToast(json?.error || `Failed to load questions (HTTP ${res.status}).`, 'error');
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Error loading question bank:', err);
        showToast(`Failed to load questions: ${msg}`, 'error');
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [
      pagination.limit,
      selectedSubject,
      selectedType,
      selectedDifficulty,
      selectedSource,
      selectedAIStatus,
      selectedYear,
      selectedMarks,
      onlyFigures,
      searchQuery,
      showToast,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchTaxonomy(controller.signal);
    return () => controller.abort();
  }, [fetchTaxonomy]);

  useEffect(() => {
    const controller = new AbortController();
    void loadBankQuestions(pagination.page, controller.signal);
    return () => controller.abort();
  }, [loadBankQuestions, pagination.page]);

  const handleAnalyzeSingleQuestion = async (questionId: string, force = false) => {
    setAnalyzingQuestionIds((prev) => ({ ...prev, [questionId]: true }));
    try {
      const res = await fetch(
        `${getApiBaseUrl()}/api/ai/analyze-question/${encodeURIComponent(questionId)}${
          force ? '?force=true' : ''
        }`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data?.aiAnalysis) {
        setQuestions((prev) =>
          prev.map((q) => (q.id === questionId ? { ...q, aiAnalysis: json.data.aiAnalysis } : q))
        );
        if (selectedQuestionForAI?.id === questionId) {
          setSelectedQuestionForAI((prev: any) =>
            prev ? { ...prev, aiAnalysis: json.data.aiAnalysis } : prev
          );
        }
        showToast('Question pattern analysis complete!', 'success');
      } else {
        showToast(json?.error || `Question analysis failed (HTTP ${res.status}).`, 'error');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Single question analysis failed:', err);
      showToast(`Question analysis failed: ${msg}`, 'error');
    } finally {
      setAnalyzingQuestionIds((prev) => ({ ...prev, [questionId]: false }));
    }
  };

  const handleModalReanalyze = async (questionId: string) => {
    setIsModalAnalyzing(true);
    try {
      await handleAnalyzeSingleQuestion(questionId, true);
    } finally {
      setIsModalAnalyzing(false);
    }
  };

  const handleResetFilters = () => {
    setSelectedSubject('');
    setSelectedType('');
    setSelectedDifficulty('');
    setSelectedSource('');
    setSelectedYear('');
    setSelectedMarks('');
    setOnlyFigures(false);
    setSelectedAIStatus('');
    setSearchQuery('');
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  const handleCopyQuestion = (text: string) => {
    if (!navigator.clipboard?.writeText) {
      showToast('Clipboard unavailable in this browser.', 'error');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => showToast('Question LaTeX copied to clipboard', 'info'))
      .catch(() => showToast('Failed to copy question text.', 'error'));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <QuestionAIModal
        isOpen={Boolean(selectedQuestionForAI)}
        question={selectedQuestionForAI}
        onClose={() => setSelectedQuestionForAI(null)}
        onReanalyze={handleModalReanalyze}
        isAnalyzing={
          isModalAnalyzing ||
          Boolean(selectedQuestionForAI?.id && analyzingQuestionIds[selectedQuestionForAI.id])
        }
      />

      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={() => {
          setPagination((p) => ({ ...p, page: 1 }));
          void loadBankQuestions(1);
        }}
      />

      {/* Header & Stats Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-brand-950 text-brand-400 border border-brand-800">
              Data Foundation
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">GATE CS Question Bank</h1>
          </div>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Browse, filter, and inspect structured official GATE questions (2022–2025) with
            authentic schematics, LaTeX, and solutions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsImportModalOpen(true)}
          className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-500 text-white shadow-lg shadow-brand-600/20 transition cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>Import Questions (JSON)</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-slate-900/90 border border-white/[0.08] rounded-2xl p-5 mb-8 shadow-sm">
        {/* Row 1: Search and Select Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          {/* Search */}
          <div className="lg:col-span-2 relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              aria-label="Search question bank"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              placeholder="Search question text, topic, concept..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {/* Subject Select */}
          <div>
            <select
              aria-label="Filter by subject"
              value={selectedSubject}
              onChange={(e) => {
                setSelectedSubject(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-brand-500 font-mono"
            >
              <option value="">All Subjects</option>
              {(taxonomy.subjects || []).map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          {/* Type Select */}
          <div>
            <select
              aria-label="Filter by question type"
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-brand-500 font-mono"
            >
              <option value="">All Question Types</option>
              <option value="MCQ">MCQ (Single Choice)</option>
              <option value="MSQ">MSQ (Multi Select)</option>
              <option value="NAT">NAT (Numerical)</option>
            </select>
          </div>

          {/* Difficulty Select */}
          <div>
            <select
              aria-label="Filter by difficulty"
              value={selectedDifficulty}
              onChange={(e) => {
                setSelectedDifficulty(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-brand-500 font-mono"
            >
              <option value="">All Difficulties</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>
          </div>
        </div>

        {/* Row 2: Year Pills & Diagram Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-3 border-t border-slate-800/80 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-semibold mr-1">Official Year:</span>
            {[
              { label: 'All Years', val: '' },
              { label: '2025 (Set 1 & 2)', val: '2025' },
              { label: '2024 (Set 1 & 2)', val: '2024' },
              { label: '2023', val: '2023' },
              { label: '2022', val: '2022' },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setSelectedYear(item.val);
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                  selectedYear === item.val
                    ? 'bg-brand-950 text-brand-300 border-brand-600 font-bold shadow-sm'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Diagram Only Filter */}
            <button
              type="button"
              onClick={() => {
                setOnlyFigures((v) => !v);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              aria-pressed={onlyFigures}
              className={`px-2.5 py-1 rounded-lg border transition cursor-pointer flex items-center space-x-1.5 ${
                onlyFigures
                  ? 'bg-amber-950 text-amber-300 border-amber-600 font-bold shadow-sm'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
              }`}
              title="Filter questions with schematic circuits and figures"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Diagram Only</span>
            </button>

            {/* Marks Filter */}
            <div className="flex items-center space-x-1 pl-2 border-l border-slate-800">
              <span className="text-slate-400">Marks:</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedMarks('');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  !selectedMarks ? 'bg-slate-800 text-white font-bold' : 'text-slate-400'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMarks('1');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  selectedMarks === '1'
                    ? 'bg-slate-800 text-brand-300 font-bold border border-slate-700'
                    : 'text-slate-400'
                }`}
              >
                1 Mark
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMarks('2');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  selectedMarks === '2'
                    ? 'bg-slate-800 text-amber-300 font-bold border border-slate-700'
                    : 'text-slate-400'
                }`}
              >
                2 Marks
              </button>
            </div>
          </div>
        </div>

        {/* Row 3: Source, AI Status & Result Count */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-3 text-slate-400">
            <div className="flex items-center space-x-1">
              <span>Source:</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedSource('');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  !selectedSource ? 'bg-slate-800 text-white font-bold' : 'hover:text-slate-200'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedSource('PYQ');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  selectedSource === 'PYQ'
                    ? 'bg-blue-950 text-blue-300 font-bold border border-blue-800'
                    : 'hover:text-slate-200'
                }`}
              >
                Official PYQ
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedSource('MANUAL');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  selectedSource === 'MANUAL'
                    ? 'bg-slate-800 text-slate-200 font-bold border border-slate-700'
                    : 'hover:text-slate-200'
                }`}
              >
                Manual / Core
              </button>
            </div>

            <div className="flex items-center space-x-1 pl-2 border-l border-slate-800">
              <span className="text-purple-400 flex items-center space-x-1">
                <Brain className="w-3.5 h-3.5" />
                <span>AI Status:</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedAIStatus('');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  !selectedAIStatus
                    ? 'bg-purple-950 text-purple-300 font-bold border border-purple-800'
                    : 'hover:text-slate-200'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedAIStatus('true');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  selectedAIStatus === 'true'
                    ? 'bg-purple-900 text-white font-bold border border-purple-600'
                    : 'hover:text-purple-300'
                }`}
              >
                ✦ Analyzed
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedAIStatus('false');
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  selectedAIStatus === 'false'
                    ? 'bg-slate-800 text-slate-300 font-bold border border-slate-700'
                    : 'hover:text-slate-200'
                }`}
              >
                Unanalyzed
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <span className="text-slate-400">
              Showing <strong className="text-white">{questions.length}</strong> of{' '}
              <strong className="text-brand-400">{pagination.total}</strong> questions
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs text-brand-400 hover:text-brand-300 underline cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        </div>
      </div>

      {/* Question List */}
      {isLoading ? (
        <div className="py-16 text-center">
          <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-400 font-mono">
            Loading questions with authentic LaTeX rendering...
          </p>
        </div>
      ) : questions.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center flex flex-col items-center">
          <Database className="w-8 h-8 text-slate-500" />
          <h3 className="text-base font-bold text-white mt-3 mb-1">No Questions Found</h3>
          <p className="text-xs text-slate-400 mb-4">
            No questions match the selected filter criteria.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-500 text-white cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4 mb-8">
          {questions.map((q, idx) => {
            const isExpanded = expandedQuestionId === q.id;
            const source = q.source || {};
            const sourceType: string = source.type || 'MANUAL';
            const isOfficial = isOfficialPyqSource(sourceType);
            const displayYear = q.year || source.year || undefined;
            const displaySubject = normalizeDisplaySubject(q.subject);
            const isAnalyzed = Boolean(q.aiAnalysis?.analyzed);
            const isAnalyzingThis = Boolean(analyzingQuestionIds[q.id]);
            const concepts: string[] = Array.isArray(q.concepts) ? q.concepts : [];
            const options: Array<{ id: string; text: string }> = Array.isArray(q.options)
              ? q.options
              : [];

            return (
              <div
                key={q.id}
                className="bg-slate-900/80 border border-white/[0.08] hover:border-white/[0.14] rounded-2xl p-5 transition-all shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-brand-400">
                      #{(pagination.page - 1) * pagination.limit + idx + 1}
                    </span>
                    <ExamBadge
                      label={q.questionType}
                      variant="type"
                      questionType={q.questionType}
                    />
                    <ExamBadge
                      label={isOfficial ? 'Official GATE PYQ' : sourceType}
                      variant="source"
                      sourceType={sourceType}
                    />
                    <ExamBadge label={displaySubject} variant="subject" />
                    <ExamBadge
                      label={q.difficulty}
                      variant="difficulty"
                      difficulty={q.difficulty}
                    />
                    {q.marks && (
                      <ExamBadge
                        label={`${q.marks} Mark${q.marks > 1 ? 's' : ''}`}
                        variant="marks"
                        marks={q.marks}
                      />
                    )}
                    {displayYear && (
                      <span className="px-2 py-0.5 rounded text-xs font-mono bg-slate-950 text-slate-300 border border-slate-800">
                        {displayYear}
                      </span>
                    )}

                    {q.imageUrl && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-950/70 text-amber-300 border border-amber-800/60 flex items-center space-x-1">
                        <ImageIcon className="w-3 h-3" />
                        <span>Diagram</span>
                      </span>
                    )}

                    {/* AI Intel Badge / Action */}
                    {isAnalyzed ? (
                      <button
                        type="button"
                        onClick={() => setSelectedQuestionForAI(q)}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-purple-950/80 text-purple-300 border border-purple-700 hover:bg-purple-900/70 transition flex items-center space-x-1 cursor-pointer"
                        title="View extracted GATE pattern profile & solution strategy"
                      >
                        <Brain className="w-3 h-3" />
                        <span>✦ Groq Intel</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleAnalyzeSingleQuestion(String(q.id))}
                        disabled={isAnalyzingThis}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-slate-800 hover:bg-purple-950 text-slate-300 hover:text-purple-300 border border-slate-700 hover:border-purple-800 transition flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                        title="Analyze question with Groq (Llama 3.3 70B)"
                      >
                        <Brain className="w-3 h-3" />
                        <span>{isAnalyzingThis ? 'Analyzing...' : 'Analyze (Groq)'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleCopyQuestion(String(q.question || ''))}
                      aria-label="Copy question LaTeX"
                      className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition cursor-pointer"
                      title="Copy Question LaTeX"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartPracticeWithFilter?.({
                          questionId: q.id,
                          ...(displayYear ? { year: displayYear } : {}),
                        })
                      }
                      className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-brand-950 hover:bg-brand-900 text-brand-300 border border-brand-800 hover:border-brand-700 transition flex items-center space-x-1 cursor-pointer"
                      title="Practice this question"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Practice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                      className="text-xs font-mono font-bold text-brand-400 hover:text-brand-300 transition cursor-pointer flex items-center space-x-1 ml-1"
                    >
                      <span>{isExpanded ? 'Hide Details' : 'View Details & Solution'}</span>
                    </button>
                  </div>
                </div>

                {/* Question Text */}
                <div className="text-sm sm:text-base text-slate-100 mb-3 leading-relaxed">
                  <MathText content={String(q.question || '')} />
                </div>

                {/* Official Figure (if present) */}
                {q.imageUrl && (
                  <FigureViewer
                    imageUrl={q.imageUrl}
                    year={displayYear}
                    questionNumber={q.questionNumber || q.id}
                    caption={
                      isOfficial && displayYear && q.questionNumber
                        ? `GATE ${displayYear} Q.${q.questionNumber}`
                        : undefined
                    }
                  />
                )}

                {/* Concepts & Topic Tags */}
                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                  <span className="text-[11px] font-mono text-slate-400 mr-1 flex items-center space-x-1">
                    <Tag className="w-3 h-3" />
                    <span>Topic:</span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300">
                    {q.topic} {q.subtopic ? `• ${q.subtopic}` : ''}
                  </span>

                  {concepts.map((concept) => (
                    <span
                      key={concept}
                      className="px-2 py-0.5 rounded-full bg-brand-950/60 border border-brand-800/40 text-[10px] font-mono text-brand-300"
                    >
                      {concept}
                    </span>
                  ))}
                </div>

                {/* Expandable Details Drawer */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-slate-800 space-y-4">
                    {/* Options if MCQ/MSQ */}
                    {options.length > 0 && (
                      <div>
                        <div className="text-xs font-mono uppercase text-slate-400 font-bold mb-2">
                          Options:
                        </div>
                        <div className="space-y-1.5">
                          {options.map((opt) => {
                            const isPrimaryCorrect = optionMatchesSet(opt.id, q.correctAnswer);
                            const isAltCorrect =
                              !isPrimaryCorrect &&
                              Array.isArray(q.alternateCorrectAnswers) &&
                              q.alternateCorrectAnswers.some((altSet: unknown) =>
                                optionMatchesSet(opt.id, altSet)
                              );
                            const isCorrect = isPrimaryCorrect || isAltCorrect;

                            return (
                              <div
                                key={opt.id}
                                className={`p-2.5 rounded-xl border text-xs flex items-start space-x-2.5 ${
                                  isCorrect
                                    ? 'bg-emerald-950/30 border-emerald-600 text-emerald-100 font-medium'
                                    : 'bg-slate-950/60 border-slate-800 text-slate-300'
                                }`}
                              >
                                <span className="font-mono font-bold">{opt.id}.</span>
                                <div className="flex-1">
                                  <MathText content={opt.text} />
                                </div>
                                {isPrimaryCorrect && (
                                  <span className="text-emerald-400 font-mono text-[10px] uppercase font-bold">
                                    Correct
                                  </span>
                                )}
                                {isAltCorrect && (
                                  <span className="text-emerald-300 font-mono text-[10px] uppercase font-bold">
                                    Accepted (Alt)
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* NAT Answer details */}
                    {q.questionType === 'NAT' && (
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono flex items-center justify-between">
                        <span>
                          Expected Numerical Value:{' '}
                          <strong className="text-emerald-400 text-sm">
                            {formatNatAnswer(q)}
                          </strong>
                        </span>
                        {typeof q.numericalTolerance === 'number' && (
                          <span className="text-slate-400">
                            Tolerance: ±{q.numericalTolerance}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Explanation */}
                    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs leading-relaxed text-slate-200">
                      <div className="font-mono uppercase font-bold text-slate-400 mb-1.5 flex items-center space-x-1.5">
                        <BookOpen className="w-4 h-4" />
                        <span>Step-by-Step Explanation:</span>
                      </div>
                      <MathText content={String(q.explanation || 'Explanation not available yet.')} />
                    </div>

                    {/* Provenance Metadata */}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400 p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <span>
                        <strong>ID:</strong> {q.id}
                      </span>
                      <span>
                        <strong>Source:</strong> {sourceType} (
                        {[
                          source.exam || 'GATE',
                          displayYear ? String(displayYear) : null,
                          source.paper ? `Paper: ${source.paper}` : null,
                          source.questionNumber ? `Q#${source.questionNumber}` : null,
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        )
                      </span>
                      {Array.isArray(q.reasoningType) && q.reasoningType.length > 0 && (
                        <span>
                          <strong>Reasoning:</strong> {q.reasoningType.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl p-4 font-mono text-xs">
          <button
            type="button"
            onClick={() => setPagination((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
            disabled={pagination.page <= 1 || isLoading}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 disabled:hover:bg-slate-800 transition cursor-pointer"
          >
            Previous Page
          </button>

          <span className="text-slate-400">
            Page <strong className="text-white">{pagination.page}</strong> of{' '}
            <strong className="text-white">{pagination.totalPages}</strong>
          </span>

          <button
            type="button"
            onClick={() =>
              setPagination((p) => ({ ...p, page: Math.min(p.totalPages, p.page + 1) }))
            }
            disabled={pagination.page >= pagination.totalPages || isLoading}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 disabled:hover:bg-slate-800 transition cursor-pointer"
          >
            Next Page
          </button>
        </div>
      )}
    </div>
  );
};

export default QuestionBankPage;

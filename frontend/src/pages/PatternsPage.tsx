import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Brain,
  Cpu,
  Layers,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import { MathText } from '../components/MathText';
import { QuestionAIModal } from '../components/QuestionAIModal';
import { useToast } from '../components/Toast';
import { getApiBaseUrl } from '../services/api';

interface IDistributionItem {
  key: string;
  count: number;
  percentage: number;
}

interface IConceptFrequency {
  concept: string;
  count: number;
}

interface IPatternItem {
  questionId?: string;
  subject: string;
  topic: string;
  cognitiveSkill?: string;
  questionPattern: string;
  solutionApproach?: string;
  reasoningType?: string[];
}

interface IPatternAnalytics {
  totalQuestions: number;
  analyzedQuestions: number;
  unanalyzedQuestions: number;
  coveragePercentage: number;
  conceptFrequencies: {
    topGlobal: IConceptFrequency[];
    bySubject: Record<string, IConceptFrequency[]>;
  };
  reasoningTypeDistribution: IDistributionItem[];
  cognitiveSkillDistribution: IDistributionItem[];
  commonQuestionPatterns: IPatternItem[];
  commonTraps: unknown[];
}

const EMPTY_PATTERNS: IPatternAnalytics = {
  totalQuestions: 0,
  analyzedQuestions: 0,
  unanalyzedQuestions: 0,
  coveragePercentage: 0,
  conceptFrequencies: { topGlobal: [], bySubject: {} },
  reasoningTypeDistribution: [],
  cognitiveSkillDistribution: [],
  commonQuestionPatterns: [],
  commonTraps: [],
};

function normalizeDisplaySubject(subject: string): string {
  return subject.trim().toLowerCase() === 'databases' ? 'DBMS' : subject;
}

export const PatternsPage: React.FC<{
  onNavigateToBank?: (filter?: Record<string, any>) => void;
}> = ({ onNavigateToBank }) => {
  const { showToast } = useToast();
  const [patterns, setPatterns] = useState<IPatternAnalytics | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBulkRunning, setIsBulkRunning] = useState<boolean>(false);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('ALL');
  const [selectedQuestionForAI, setSelectedQuestionForAI] = useState<any | null>(null);
  const [isModalAnalyzing, setIsModalAnalyzing] = useState<boolean>(false);

  const loadPatterns = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/ai/patterns`, { signal });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data) {
        setPatterns(json.data as IPatternAnalytics);
      } else if (!signal?.aborted) {
        showToast(json?.error || `Failed to load pattern analytics (HTTP ${res.status}).`, 'error');
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Error fetching pattern analytics:', err);
      showToast(`Failed to load pattern analytics: ${msg}`, 'error');
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, [showToast]);

  useEffect(() => {
    const controller = new AbortController();
    void loadPatterns(controller.signal);
    return () => controller.abort();
  }, [loadPatterns]);

  const handleAnalyzeAllUnanalyzed = async () => {
    setIsBulkRunning(true);
    setBulkProgress('Fetching unanalyzed questions...');

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/questions?analyzed=false&limit=100`);
      const json = await res.json().catch(() => null);
      const unanalyzedList: Array<{ id: string }> = Array.isArray(json?.data) ? json.data : [];

      if (!res.ok || !json?.success) {
        const msg = json?.error || `Failed to fetch unanalyzed questions (HTTP ${res.status}).`;
        setBulkProgress(`Batch failed: ${msg}`);
        showToast(msg, 'error');
        return;
      }

      if (unanalyzedList.length === 0) {
        setBulkProgress('All questions in the database are already analyzed!');
        showToast('All questions are already analyzed.', 'info');
        return;
      }

      setBulkProgress(`Analyzing ${unanalyzedList.length} questions in batch...`);
      const bulkRes = await fetch(`${getApiBaseUrl()}/api/ai/analyze-questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionIds: unanalyzedList.map((q) => q.id),
          force: false,
          concurrency: 2,
        }),
      });
      const bulkJson = await bulkRes.json().catch(() => null);

      if (bulkRes.ok && bulkJson?.success && bulkJson.data) {
        const summary = `Batch complete! Analyzed: ${bulkJson.data.analyzed}, Skipped: ${bulkJson.data.skipped}, Failed: ${bulkJson.data.failed}.`;
        setBulkProgress(summary);
        showToast(summary, 'success');
        await loadPatterns();
      } else {
        const msg = bulkJson?.error || `Batch failed (HTTP ${bulkRes.status}).`;
        setBulkProgress(`Batch failed: ${msg}`);
        showToast(msg, 'error');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setBulkProgress(`Batch error: ${msg}`);
      showToast(`Batch analysis error: ${msg}`, 'error');
    } finally {
      setIsBulkRunning(false);
      window.setTimeout(() => setBulkProgress(null), 5000);
    }
  };

  const handleModalReanalyze = async (questionId: string) => {
    setIsModalAnalyzing(true);
    try {
      const res = await fetch(
        `${getApiBaseUrl()}/api/ai/analyze-question/${encodeURIComponent(questionId)}?force=true`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data) {
        setSelectedQuestionForAI((prev: any) =>
          prev ? { ...prev, aiAnalysis: json.data.aiAnalysis } : prev
        );
        showToast('Question pattern analysis refreshed.', 'success');
        await loadPatterns();
      } else {
        showToast(json?.error || `Re-analysis failed (HTTP ${res.status}).`, 'error');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Re-analysis failed:', err);
      showToast(`Re-analysis failed: ${msg}`, 'error');
    } finally {
      setIsModalAnalyzing(false);
    }
  };

  const handleOpenPatternProfile = async (questionId?: string) => {
    if (!questionId) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/questions/${encodeURIComponent(questionId)}`);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data) {
        setSelectedQuestionForAI(json.data);
      } else {
        showToast(json?.error || `Could not load question ${questionId}.`, 'error');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Network error loading AI profile: ${msg}`, 'error');
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-16 text-center">
        <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-400 font-mono">
          Aggregating GATE Question Patterns & Intelligence...
        </p>
      </div>
    );
  }

  const p = patterns || EMPTY_PATTERNS;
  const rawSubjects = Object.keys(p.conceptFrequencies?.bySubject || {}).map(normalizeDisplaySubject);
  const subjectOptions = ['ALL', ...Array.from(new Set(rawSubjects))];
  const filteredPatterns =
    selectedSubjectFilter === 'ALL'
      ? p.commonQuestionPatterns || []
      : (p.commonQuestionPatterns || []).filter(
          (item) => normalizeDisplaySubject(item.subject) === selectedSubjectFilter
        );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <QuestionAIModal
        isOpen={Boolean(selectedQuestionForAI)}
        question={selectedQuestionForAI}
        onClose={() => setSelectedQuestionForAI(null)}
        onReanalyze={handleModalReanalyze}
        isAnalyzing={isModalAnalyzing}
      />

      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8 bg-slate-900/90 border border-purple-900/40 rounded-2xl p-4 sm:p-6 shadow-xl backdrop-blur-sm min-w-0">
        <div className="min-w-0">
          <div className="flex items-center space-x-2.5 mb-1.5">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/30 shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white font-sans">GATE Pattern Intelligence</h1>
          </div>
          <p className="text-xs text-slate-400 max-w-2xl font-mono">
            Aggregate pedagogical pattern analysis over existing GATE PYQs. Evaluates reasoning
            types, problem archetypes, student trap patterns, and concept recurrences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => void loadPatterns()}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono font-semibold transition cursor-pointer flex items-center space-x-1.5 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleAnalyzeAllUnanalyzed}
            disabled={isBulkRunning || p.unanalyzedQuestions === 0}
            className="px-3.5 sm:px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold font-mono transition cursor-pointer disabled:opacity-40 flex items-center space-x-1.5 shadow-md shadow-purple-900/30 max-w-full"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isBulkRunning ? 'Analyzing Batch...' : `Analyze Unanalyzed (${p.unanalyzedQuestions})`}
            </span>
          </button>
        </div>
      </div>

      {bulkProgress && (
        <div
          className="p-3.5 mb-6 rounded-xl bg-purple-950/40 border border-purple-800 text-xs font-mono text-purple-200 flex items-center space-x-2"
          role="status"
        >
          <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
          <span>{bulkProgress}</span>
        </div>
      )}

      {/* Top 4 Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-mono text-slate-400 uppercase mb-1">Total PYQs</div>
          <div className="text-2xl font-black text-white font-mono">{p.totalQuestions}</div>
          <div className="text-[10px] text-slate-500 font-mono mt-1">In Question Bank</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-mono text-purple-400 uppercase mb-1">AI Analyzed</div>
          <div className="text-2xl font-black text-purple-300 font-mono">{p.analyzedQuestions}</div>
          <div className="text-[10px] text-purple-400/70 font-mono mt-1">
            Structural profiles generated
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-mono text-amber-400 uppercase mb-1">Unanalyzed</div>
          <div className="text-2xl font-black text-amber-300 font-mono">{p.unanalyzedQuestions}</div>
          <div className="text-[10px] text-slate-500 font-mono mt-1">Pending AI extraction</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-mono text-emerald-400 uppercase mb-1">
            Analysis Coverage
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">
            {p.coveragePercentage}%
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all"
              style={{ width: `${p.coveragePercentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* Two-Column Analytics Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
        {/* Left Column: Distributions & Concepts */}
        <div className="space-y-6 min-w-0">
          {/* Reasoning Types Distribution */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
            <div className="text-xs font-mono uppercase font-bold text-slate-300 mb-3 flex items-center space-x-1.5">
              <BarChart3 className="w-4 h-4" />
              <span>Reasoning Type Breakdown</span>
            </div>
            <div className="space-y-2.5">
              {(p.reasoningTypeDistribution || []).length === 0 ? (
                <div className="text-xs text-slate-500 font-mono">No analyzed questions yet.</div>
              ) : (
                (p.reasoningTypeDistribution || []).map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-slate-300 capitalize">{item.key}</span>
                      <span className="text-slate-400">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-purple-600 to-indigo-500 h-full rounded-full"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cognitive Skills Breakdown */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
            <div className="text-xs font-mono uppercase font-bold text-slate-300 mb-3 flex items-center space-x-1.5">
              <Layers className="w-4 h-4" />
              <span>Cognitive Skill Distribution</span>
            </div>
            <div className="space-y-2.5">
              {(p.cognitiveSkillDistribution || []).length === 0 ? (
                <div className="text-xs text-slate-500 font-mono">No analyzed questions yet.</div>
              ) : (
                (p.cognitiveSkillDistribution || []).map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-slate-300 uppercase text-[11px] font-bold">
                        {item.key}
                      </span>
                      <span className="text-slate-400">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-blue-600 to-teal-500 h-full rounded-full"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Top Global Concepts */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
            <div className="text-xs font-mono uppercase font-bold text-slate-300 mb-3 flex items-center space-x-1.5">
              <Tag className="w-4 h-4" />
              <span>Top Concept Frequencies</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(p.conceptFrequencies?.topGlobal || []).slice(0, 15).map((c) => (
                <button
                  key={c.concept}
                  type="button"
                  onClick={() => onNavigateToBank?.({ concept: c.concept })}
                  disabled={!onNavigateToBank}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono bg-purple-950/50 text-purple-300 border border-purple-800/50 flex items-center space-x-1 ${
                    onNavigateToBank ? 'hover:bg-purple-900/60 cursor-pointer transition' : ''
                  }`}
                >
                  <span>{c.concept}</span>
                  <span className="text-[10px] font-bold text-purple-400 bg-purple-900/60 px-1.5 py-0.2 rounded-full">
                    {c.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Question Patterns Catalog */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-900 border border-slate-800 min-w-0">
            <div className="text-xs font-mono uppercase font-bold text-slate-200 flex items-center space-x-1.5 min-w-0">
              <Cpu className="w-4 h-4 shrink-0" />
              <span className="truncate">GATE Question Patterns Catalog ({filteredPatterns.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full w-full sm:w-auto">
              <label htmlFor="patterns-subject-filter" className="text-[11px] font-mono text-slate-400 shrink-0">
                Filter Subject:
              </label>
              <select
                id="patterns-subject-filter"
                value={selectedSubjectFilter}
                onChange={(e) => setSelectedSubjectFilter(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 max-w-full px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                {subjectOptions.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredPatterns.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center">
              <Brain className="w-8 h-8 text-purple-400" />
              <h3 className="text-sm font-bold text-white mt-2 mb-1">No Patterns Available</h3>
              <p className="text-xs text-slate-400">
                Click &quot;Analyze Unanalyzed&quot; to generate structured pattern intelligence from
                questions.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredPatterns.map((pat, idx) => {
                const displaySubject = normalizeDisplaySubject(pat.subject);
                return (
                  <div
                    key={pat.questionId || idx}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-purple-900/50 transition shadow-sm min-w-0 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => onNavigateToBank?.({ subject: displaySubject })}
                          disabled={!onNavigateToBank}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-950 text-purple-300 border border-purple-800 ${
                            onNavigateToBank ? 'hover:bg-purple-900 cursor-pointer transition' : ''
                          }`}
                        >
                          {displaySubject}
                        </button>
                        <span className="text-xs text-slate-400 font-mono break-words">{pat.topic}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {pat.cognitiveSkill && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-blue-950 text-blue-300 border border-blue-800">
                            {pat.cognitiveSkill}
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-slate-500 break-all">{pat.questionId}</span>
                      </div>
                    </div>

                    <div className="text-xs text-purple-200 font-medium mb-3 leading-relaxed overflow-x-auto break-words">
                      <strong className="text-purple-400 font-mono uppercase mr-1">Pattern:</strong>
                      <MathText content={pat.questionPattern} />
                    </div>

                    {pat.solutionApproach && (
                      <div className="text-xs text-slate-300 bg-slate-950/70 p-3 rounded-xl border border-slate-800 mb-3 leading-relaxed overflow-x-auto break-words">
                        <strong className="text-slate-400 font-mono uppercase mr-1 block mb-1">
                          Solution Strategy:
                        </strong>
                        <MathText content={pat.solutionApproach} />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono text-slate-400">Reasoning:</span>
                        {(pat.reasoningType || []).map((r) => (
                          <span
                            key={r}
                            className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-slate-800 text-slate-300"
                          >
                            {r}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleOpenPatternProfile(pat.questionId)}
                        className="text-xs font-mono font-bold text-purple-400 hover:text-purple-300 underline cursor-pointer"
                      >
                        View Full AI Profile →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PatternsPage;

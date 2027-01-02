import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Database,
  Cpu,
  BookOpen,
  Activity,
  Users,
  Brain,
} from 'lucide-react';
import { api, getOrCreateClientSessionId } from '../services/api';
import { formatVisitCount } from '../utils/formatters';

export interface IPracticeFilter {
  year?: number | string;
  paper?: string;
  questionId?: string;
}

interface HomePageProps {
  onStartAIPractice: () => void;
  onExploreQuestionBank: () => void;
  onStartPracticeWithFilter?: (filter: IPracticeFilter) => void;
  onOpenAITutor?: () => void;
}

interface IStatsData {
  totalQuestions: number;
  officialPyqs: number;
  analyzedQuestions: number;
  subjectsCovered: number;
  practiceModes: number;
  uniqueVisitors?: number;
  peopleVisitedSoFar?: number;
  totalVisits?: number;
}

const SUBJECTS = [
  {
    name: 'Data Structures',
    desc: 'AVL Trees, Heaps, Hashing, Graph Traversals, Asymptotic Growth',
  },
  {
    name: 'Algorithms',
    desc: 'Master Theorem, Dynamic Programming, Greedy, Graph Algorithms',
  },
  {
    name: 'Operating Systems',
    desc: 'Process Synchronization, Semaphores, Page Replacement, CPU Scheduling',
  },
  {
    name: 'DBMS',
    desc: 'Relational Algebra, Normalization (3NF, BCNF), Serializability, SQL',
  },
  {
    name: 'Computer Networks',
    desc: 'Sliding Window (SR, GBN), Subnetting, TCP/IP, Congestion Control',
  },
  {
    name: 'Theory of Computation',
    desc: 'DFA Minimization, Regular Languages, CFG, Turing Machines',
  },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Official GATE PYQs',
    desc: 'Authoritative question papers ingested from official organizing institute archives.',
  },
  {
    step: '02',
    title: 'Extraction & Key Mapping',
    desc: 'Automated parsing into structured MCQ, MSQ, and NAT representations with official keys.',
  },
  {
    step: '03',
    title: 'Structured Question Bank',
    desc: 'Strict schema validation, normalized mathematical notation, and provenance tracking.',
  },
  {
    step: '04',
    title: 'AI Pattern Analysis',
    desc: 'Groq (Llama 3.3 70B) extracts cognitive depth, reasoning types, distractor patterns, and common traps.',
  },
  {
    step: '05',
    title: 'Context Retrieval',
    desc: 'Dynamically selects relevant analyzed official PYQs as few-shot conceptual anchors.',
  },
  {
    step: '06',
    title: 'Groq Model Generation',
    desc: 'Generates candidate questions conditioned on official patterns with bounded retries.',
  },
  {
    step: '07',
    title: 'Correctness Verification',
    desc: 'Independent semantic verifier audits mathematical correctness, unambiguous keys, and logic.',
  },
  {
    step: '08',
    title: 'Originality Check',
    desc: 'Deterministic similarity guard catches exact copies, trivial renamings, and near-duplicates.',
  },
  {
    step: '09',
    title: 'AI Practice & Server Scoring',
    desc: 'Interactive multi-question sessions with zero answer leakage and server-side evaluation.',
  },
];

const OFFICIAL_EXAM_PAPERS = [
  {
    year: '2025',
    institute: 'IIT Roorkee',
    badge: 'Latest Official Paper',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-800',
    title: 'GATE CS 2025 (Set 1 & Set 2)',
    description:
      '130 official questions parsed with official answer keys and 18 high-resolution schematic circuit & automata figures.',
    sets: [
      { label: 'Set 1 (65 Qs)', filter: { year: '2025', paper: 'Set 1' } },
      { label: 'Set 2 (65 Qs)', filter: { year: '2025', paper: 'Set 2' } },
    ],
  },
  {
    year: '2024',
    institute: 'IISc Bangalore',
    badge: 'Master Archive',
    badgeColor: 'bg-blue-950 text-blue-300 border-blue-800',
    title: 'GATE CS 2024 (Set 1 & Set 2)',
    description:
      '130 official questions with complete MCQ, MSQ, and NAT validation and 18 extracted schematic diagrams.',
    sets: [
      { label: 'Set 1 (65 Qs)', filter: { year: '2024', paper: 'Set 1' } },
      { label: 'Set 2 (65 Qs)', filter: { year: '2024', paper: 'Set 2' } },
    ],
  },
  {
    year: '2023 & 2022',
    institute: 'IIT Kanpur & IIT Kharagpur',
    badge: 'Historical Gold Standard',
    badgeColor: 'bg-purple-950 text-purple-300 border-purple-800',
    title: 'GATE CS 2023 & 2022 Master Papers',
    description:
      '111 verified examination questions with authentic mathematical derivations and 13 extracted technical figures.',
    sets: [
      { label: '2023 Paper (65 Qs)', filter: { year: '2023' } },
      { label: '2022 Paper (46 Qs)', filter: { year: '2022' } },
    ],
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  onStartAIPractice,
  onExploreQuestionBank,
  onStartPracticeWithFilter,
  onOpenAITutor,
}) => {
  const [stats, setStats] = useState<IStatsData | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState<boolean>(true);
  const [statsError, setStatsError] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    const fetchStats = async () => {
      try {
        setIsLoadingStats(true);
        setStatsError(false);
        const data = await api.getStats(getOrCreateClientSessionId());
        if (isMounted) {
          setStats(data);
        }
      } catch (err) {
        console.error('Failed to load system statistics:', err);
        if (isMounted) {
          setStatsError(true);
        }
      } finally {
        if (isMounted) {
          setIsLoadingStats(false);
        }
      }
    };

    fetchStats();
    return () => {
      isMounted = false;
    };
  }, []);

  const visitCount = stats?.peopleVisitedSoFar ?? stats?.uniqueVisitors ?? 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 sm:pt-8 sm:pb-16">
      {/* Hero Section */}
      <div className="text-center max-w-3xl mx-auto mb-8 sm:mb-10">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/90 border border-slate-700/80 text-slate-300 text-xs font-medium mb-5">
          <BookOpen className="w-3.5 h-3.5 text-slate-400" />
          <span>Official GATE CS Archive</span>
        </div>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-4 leading-tight [text-wrap:balance]">
          AI-Powered GATE CS Practice Built from{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-300 to-purple-400">
            Official PYQ Patterns
          </span>
        </h1>

        <p className="max-w-xl mx-auto text-sm sm:text-base text-slate-400 leading-relaxed [text-wrap:balance] mb-8">
          Generate fresh MCQ, MSQ, and NAT problems from official exam patterns. Answers stay hidden until you submit.
        </p>

        {/* Structured 3-Tier Call to Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStartAIPractice}
            className="w-full sm:w-auto h-11 px-5 rounded-xl text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer bg-brand-600 hover:bg-brand-500 text-white font-semibold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
          >
            <span>Start AI Practice</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {onOpenAITutor && (
            <button
              type="button"
              onClick={onOpenAITutor}
              className="w-full sm:w-auto h-11 px-5 rounded-xl text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-700 hover:border-slate-600 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
            >
              <Brain className="w-4 h-4 text-slate-300" strokeWidth={1.75} />
              <span>AI Tutor</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExploreQuestionBank}
            className="w-full sm:w-auto h-11 px-5 rounded-xl text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer bg-transparent hover:bg-slate-900/70 text-slate-400 hover:text-slate-100 border border-transparent hover:border-slate-800 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
          >
            <Database className="w-4 h-4" />
            <span>Question Bank</span>
          </button>
        </div>
      </div>

      {/* Real Dynamically Loaded Statistics (No Hardcoded Numbers) */}
      <div className="mb-10 sm:mb-12 bg-slate-900/70 border border-slate-800/90 rounded-2xl p-5 sm:p-7 backdrop-blur-sm shadow-xl">
        <div className="flex items-center justify-between mb-5 pb-3.5 border-b border-slate-800/80">
          <div className="flex items-center space-x-2.5">
            <Activity className="w-4 h-4 text-brand-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-300">
              Live System Statistics
            </h2>
          </div>
          <div className="flex items-center space-x-3 text-xs font-mono">
            {visitCount > 0 && (
              <span className="hidden sm:inline-flex items-center space-x-1.5 text-slate-500 border-r border-slate-800 pr-3">
                <Users className="w-3.5 h-3.5 text-slate-600" />
                <span className="text-slate-400 font-semibold">{formatVisitCount(visitCount)}</span>
                <span>visits</span>
              </span>
            )}
            <span className="inline-flex items-center space-x-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Synchronized</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 transition-colors hover:border-slate-700">
            <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
              Official PYQs
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
              {isLoadingStats ? (
                <div className="h-8 w-16 bg-slate-800 rounded animate-pulse" />
              ) : statsError ? (
                <span className="text-slate-500 text-lg">--</span>
              ) : (
                stats?.officialPyqs ?? 0
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1">Verified GATE archive</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 transition-colors hover:border-slate-700">
            <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
              Analyzed Questions
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-brand-300 font-mono">
              {isLoadingStats ? (
                <div className="h-8 w-16 bg-slate-800 rounded animate-pulse" />
              ) : statsError ? (
                <span className="text-slate-500 text-lg">--</span>
              ) : (
                stats?.analyzedQuestions ?? 0
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1">AI concept &amp; pattern models</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 transition-colors hover:border-slate-700">
            <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
              Subjects Covered
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-indigo-300 font-mono">
              {isLoadingStats ? (
                <div className="h-8 w-16 bg-slate-800 rounded animate-pulse" />
              ) : statsError ? (
                <span className="text-slate-500 text-lg">--</span>
              ) : (
                stats?.subjectsCovered ?? 0
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1">Core GATE CS syllabus</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 transition-colors hover:border-slate-700">
            <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
              AI Practice Modes
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-purple-300 font-mono">
              {isLoadingStats ? (
                <div className="h-8 w-16 bg-slate-800 rounded animate-pulse" />
              ) : statsError ? (
                <span className="text-slate-500 text-lg">--</span>
              ) : (
                stats?.practiceModes ?? 4
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1">MCQ • MSQ • NAT • Mixed</div>
          </div>
        </div>
      </div>

      {/* Official GATE Examination Simulation Suite */}
      <div className="mb-20">
        <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center space-x-2 text-xs font-mono uppercase tracking-wider text-emerald-400 font-semibold mb-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Official Ingested Archive</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Official GATE Examination Simulator
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xl">
              Simulate full official Computer Science papers (2022–2025) under authentic GATE conditions with scientific calculator, question palette, and official scoring.
            </p>
          </div>
          <button
            type="button"
            onClick={onExploreQuestionBank}
            className="text-xs font-mono font-semibold text-brand-400 hover:text-brand-300 flex items-center space-x-1 cursor-pointer"
          >
            <span>
              {stats?.totalQuestions
                ? `Browse All ${stats.totalQuestions} Questions`
                : 'Browse Question Bank'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {OFFICIAL_EXAM_PAPERS.map((paper) => (
            <div
              key={paper.year}
              className="bg-slate-900/70 border border-white/[0.08] hover:border-white/[0.16] rounded-2xl p-6 transition-all shadow-lg flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span
                    className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${paper.badgeColor}`}
                  >
                    {paper.badge}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">{paper.institute}</span>
                </div>

                <h3 className="text-base font-bold text-white mb-2 group-hover:text-brand-300 transition-colors">
                  {paper.title}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed mb-6">{paper.description}</p>
              </div>

              <div className="pt-4 border-t border-white/[0.06] flex items-center gap-2.5">
                {paper.sets.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (onStartPracticeWithFilter) {
                        onStartPracticeWithFilter(s.filter);
                      } else {
                        onStartAIPractice();
                      }
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl text-xs font-mono font-bold bg-slate-800 hover:bg-brand-600 text-slate-200 hover:text-white border border-slate-700/80 hover:border-brand-500 transition-all cursor-pointer text-center"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* How It Works Architecture Pipeline Section */}
      <div className="mb-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="inline-flex items-center space-x-1.5 text-xs font-mono uppercase tracking-wider text-brand-400 font-semibold mb-2">
            <Cpu className="w-4 h-4" />
            <span>End-to-End System Architecture</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            How It Works
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-2">
            A 9-stage verified pipeline transforming historical official exams into high-yield, verified practice.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PIPELINE_STEPS.map((item) => (
            <div
              key={item.step}
              className="bg-slate-900/60 border border-slate-800 hover:border-slate-700/80 rounded-xl p-5 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-brand-400 font-bold border border-slate-700">
                    Stage {item.step}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-100 mb-1.5">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed font-normal">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Curriculum Coverage Cards */}
      <div>
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Curriculum &amp; Disciplines
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Comprehensive question patterns covering fundamental GATE CS disciplines
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {SUBJECTS.map((subj) => (
            <div
              key={subj.name}
              className="bg-slate-900/60 border border-slate-800/80 hover:border-slate-700 rounded-xl p-5 transition-all group"
            >
              <h3 className="text-base font-semibold text-slate-200 mb-2">{subj.name}</h3>
              <p className="text-xs text-slate-400 leading-relaxed font-normal">{subj.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

import React from 'react';

interface ExamBadgeProps {
  label?: string;
  variant?: 'primary' | 'secondary' | 'difficulty' | 'subject' | 'year' | 'neutral' | 'type' | 'marks' | 'source';
  difficulty?: 'Easy' | 'Medium' | 'Hard' | string;
  questionType?: string;
  sourceType?: string;
  marks?: number | string;
}

export const ExamBadge: React.FC<ExamBadgeProps> = ({
  label,
  variant = 'neutral',
  difficulty,
  questionType,
  sourceType,
  marks,
}) => {
  let styleClasses = 'bg-slate-800/80 text-slate-300 border-white/[0.08]';

  if (variant === 'type') {
    if (questionType === 'MSQ') {
      styleClasses = 'bg-purple-950/80 text-purple-300 border-purple-700/60 font-bold';
    } else if (questionType === 'NAT') {
      styleClasses = 'bg-teal-950/80 text-teal-300 border-teal-700/60 font-bold';
    } else {
      styleClasses = 'bg-blue-950/80 text-blue-300 border-blue-700/60 font-bold';
    }
  } else if (variant === 'marks') {
    if (marks === 2 || String(marks) === '2') {
      styleClasses = 'bg-amber-950/80 text-amber-300 border-amber-700/60 font-bold';
    } else {
      styleClasses = 'bg-slate-850 text-slate-300 border-slate-700 font-medium';
    }
  } else if (variant === 'difficulty' && difficulty) {
    if (difficulty === 'Easy') {
      styleClasses = 'bg-emerald-950/70 text-emerald-300 border-emerald-700/50';
    } else if (difficulty === 'Medium') {
      styleClasses = 'bg-amber-950/70 text-amber-300 border-amber-700/50';
    } else {
      styleClasses = 'bg-rose-950/70 text-rose-300 border-rose-700/50';
    }
  } else if (variant === 'source') {
    if (sourceType === 'PYQ' || sourceType === 'OFFICIAL_PYQ') {
      styleClasses = 'bg-emerald-950/80 text-emerald-300 border-emerald-600/60 font-bold';
    } else if (sourceType === 'AI_GENERATED') {
      styleClasses = 'bg-fuchsia-950/80 text-fuchsia-300 border-fuchsia-600/60 font-bold';
    } else {
      styleClasses = 'bg-slate-800/80 text-slate-400 border-slate-700 font-medium';
    }
  } else if (variant === 'primary') {
    styleClasses = 'bg-brand-950/80 text-brand-300 border-brand-700/60 font-semibold';
  } else if (variant === 'subject') {
    styleClasses = 'bg-slate-850 text-slate-200 border-white/[0.08]';
  } else if (variant === 'year') {
    styleClasses = 'bg-purple-950/80 text-purple-300 border-purple-700/60 font-mono';
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-mono border tracking-wide uppercase ${styleClasses}`}
    >
      {label}
    </span>
  );
};

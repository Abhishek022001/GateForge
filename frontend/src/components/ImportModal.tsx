import React, { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { getApiBaseUrl } from '../services/api';

interface IImportErrorDetail {
  index: number;
  errors: string[];
}

interface IImportDuplicateDetail {
  index: number;
  reason: string;
}

interface IImportSummary {
  total: number;
  imported: number;
  duplicates: number;
  failed: number;
  errors?: IImportErrorDetail[];
  duplicateDetails?: IImportDuplicateDetail[];
}

export interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: () => void;
}

const SAMPLE_TEMPLATE = `[
  {
    "question": "What is the time complexity of building a heap of $n$ elements using the bottom-up Heapify approach?",
    "subject": "Algorithms",
    "topic": "Heaps and Priority Queues",
    "subtopic": "Build-Heap Time Complexity",
    "concepts": ["heapify", "binary heap", "sum of infinite series", "time complexity"],
    "year": 2024,
    "exam": "GATE CS",
    "paper": "CS",
    "questionNumber": 25,
    "questionType": "MCQ",
    "difficulty": "Medium",
    "options": [
      "$\\\\Theta(n \\\\log_2 n)$",
      "$\\\\Theta(n)$",
      "$\\\\Theta(n^2)$",
      "$\\\\Theta(\\\\log_2 n)$"
    ],
    "correctAnswer": "B",
    "explanation": "Building a heap bottom-up takes $\\\\sum_{h=0}^{\\\\lfloor \\\\log n \\\\rfloor} \\\\lceil n / 2^{h+1} \\\\rceil O(h) = O(n \\\\sum_{h=0}^\\\\infty h / 2^h) = O(n)$.",
    "source": {
      "type": "PYQ",
      "exam": "GATE",
      "year": 2024,
      "paper": "CS",
      "questionNumber": 25
    },
    "reasoningType": ["calculation", "conceptual"]
  }
]`;

export const ImportModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: () => void;
}> = ({ isOpen, onClose, onImportSuccess }) => {
  const [jsonText, setJsonText] = useState<string>('');
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importSummary, setImportSummary] = useState<IImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isImporting, onClose]);

  if (!isOpen) return null;

  const handlePasteSample = () => {
    setJsonText(SAMPLE_TEMPLATE);
    setError(null);
    setImportSummary(null);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isImporting) {
      onClose();
    }
  };

  const handleRunImport = async () => {
    setError(null);
    setImportSummary(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Invalid JSON syntax: ${msg}`);
      return;
    }

    if (!Array.isArray(parsed)) {
      setError('Top-level JSON must be an array of question objects.');
      return;
    }

    setIsImporting(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/questions/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: parsed }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setImportSummary(json.summary || null);
        onImportSuccess();
      } else {
        setError(json?.error || `Import failed (HTTP ${res.status}).`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Network/API error: ${msg}`);
    } finally {
      setIsImporting(false);
    }
  };

  const errorsList = Array.isArray(importSummary?.errors) ? importSummary.errors : [];
  const duplicateList = Array.isArray(importSummary?.duplicateDetails)
    ? importSummary.duplicateDetails
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Question Import (JSON)"
      onClick={handleBackdropClick}
    >
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-4 sm:p-6 shadow-2xl my-4 sm:my-8 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-brand-500/10 text-brand-400 border border-brand-500/30">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Bulk Question Import (JSON)</h3>
              <p className="text-xs text-slate-400 font-mono">
                Import structured previous year questions (PYQ) or manual questions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3.5 mb-4 rounded-xl bg-rose-950/40 border border-rose-800 text-xs text-rose-300" role="alert">
            <strong>Error:</strong> {error}
          </div>
        )}

        {importSummary && (
          <div className="p-4 mb-4 rounded-xl bg-emerald-950/30 border border-emerald-800/60 text-xs text-emerald-200">
            <div className="font-bold text-sm mb-2 text-emerald-300">Import Summary:</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono mb-2">
              <span className="p-2 bg-slate-950/60 rounded border border-slate-800">
                Total: {importSummary.total}
              </span>
              <span className="p-2 bg-emerald-950/60 rounded border border-emerald-800 text-emerald-300">
                Imported: {importSummary.imported}
              </span>
              <span className="p-2 bg-amber-950/60 rounded border border-amber-800 text-amber-300">
                Duplicates: {importSummary.duplicates}
              </span>
              <span className="p-2 bg-rose-950/60 rounded border border-rose-800 text-rose-300">
                Failed: {importSummary.failed}
              </span>
            </div>
            {errorsList.length > 0 && (
              <div className="mt-2 text-rose-300 space-y-1">
                <strong className="block">Validation Issues:</strong>
                {errorsList.map((err) => (
                  <div key={err.index}>
                    • Record {err.index + 1}: {(err.errors || []).join(', ')}
                  </div>
                ))}
              </div>
            )}
            {duplicateList.length > 0 && (
              <div className="mt-2 text-amber-300 space-y-1">
                <strong className="block">Duplicates Skipped:</strong>
                {duplicateList.map((dup) => (
                  <div key={dup.index}>
                    • Record {dup.index + 1}: {dup.reason}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-1.5">
            <label htmlFor="bulk-import-json">Paste JSON Array:</label>
            <button
              type="button"
              onClick={handlePasteSample}
              className="text-brand-400 hover:text-brand-300 underline cursor-pointer"
            >
              Insert Sample PYQ Template
            </button>
          </div>
          <textarea
            id="bulk-import-json"
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='[ { "question": "...", "subject": "DBMS", "topic": "...", "questionType": "MCQ", "options": [...], "correctAnswer": "A", "explanation": "..." } ]'
            rows={10}
            className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <div className="flex items-center justify-end space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleRunImport}
            disabled={!jsonText.trim() || isImporting}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-brand-500 hover:bg-brand-400 text-white disabled:opacity-40 transition cursor-pointer"
          >
            {isImporting ? 'Validating & Importing...' : 'Validate & Import'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ImportModal;

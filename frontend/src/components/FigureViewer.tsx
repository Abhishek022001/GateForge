import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, ZoomIn, ZoomOut, Contrast, X } from 'lucide-react';

interface FigureLightboxModalProps {
  isOpen: boolean;
  imageUrl?: string;
  caption?: string;
  year?: number | string;
  questionNumber?: number | string;
  onClose: () => void;
}

export const FigureLightboxModal: React.FC<FigureLightboxModalProps> = ({
  isOpen,
  imageUrl,
  caption,
  year,
  questionNumber,
  onClose,
}) => {
  const [scale, setScale] = useState(1);
  const [isInverted, setIsInverted] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setScale((s) => Math.min(3, s + 0.25));
      if (e.key === '-' || e.key === '_') setScale((s) => Math.max(0.5, s - 0.25));
      if (e.key === '0') setScale(1);
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !imageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GATE Schematic Figure Viewer"
      className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-md gf-fade-in"
    >
      {/* Lightbox Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/[0.08] bg-slate-950/80">
        <div className="flex items-center space-x-2.5 sm:space-x-3">
          <div className="p-1.5 sm:p-2 rounded-xl bg-brand-500/10 text-brand-400 border border-brand-500/20">
            <ImageIcon className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-white flex items-center space-x-1.5 sm:space-x-2">
              <span>GATE Schematic</span>
              {year != null && year !== '' && (
                <span className="px-1.5 sm:px-2 py-0.5 rounded text-[10px] font-mono bg-brand-950 text-brand-300 border border-brand-800">
                  {year}
                </span>
              )}
              {questionNumber != null && questionNumber !== '' && (
                <span className="px-1.5 sm:px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  Q{questionNumber}
                </span>
              )}
            </h4>
            <p className="text-[11px] sm:text-xs text-slate-400 font-mono mt-0.5 hidden sm:block">
              {caption || 'Pristine Vector/Raster Extraction from Organizing Institute Master Paper'}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center space-x-1 sm:space-x-2">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
            className="p-1.5 sm:p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 hover:border-slate-700 transition cursor-pointer"
            title="Zoom Out (-)"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono font-semibold text-slate-300 min-w-[40px] sm:min-w-[50px] text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, s + 0.25))}
            className="p-1.5 sm:p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 hover:border-slate-700 transition cursor-pointer"
            title="Zoom In (+)"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] sm:text-xs font-mono text-slate-300 border border-slate-800 hover:border-slate-700 transition cursor-pointer"
            title="Reset Zoom (100%)"
          >
            1:1
          </button>
          <button
            type="button"
            onClick={() => setIsInverted((v) => !v)}
            className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-mono transition cursor-pointer flex items-center space-x-1 border ${
              isInverted
                ? 'bg-amber-950/80 text-amber-300 border-amber-700'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
            }`}
            title="Toggle Inverted Color Mode"
          >
            <Contrast className="w-4 h-4" />
            <span className="hidden sm:inline">{isInverted ? 'Inverted' : 'Original'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 sm:p-2 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 hover:border-rose-800 transition cursor-pointer ml-1 sm:ml-2"
            title="Close Lightbox (ESC)"
            aria-label="Close lightbox"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div
        className="flex-1 overflow-auto flex items-center justify-center p-3 sm:p-8 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`transition-all duration-150 inline-block rounded-2xl shadow-2xl overflow-hidden border border-slate-700/80 ${
            isInverted ? 'invert bg-black' : 'bg-white p-2 sm:p-3'
          }`}
          style={{ transform: `scale(${scale})`, transformOrigin: 'center center' }}
        >
          <img
            src={imageUrl}
            alt={caption || 'GATE Exam Figure'}
            className="max-w-[92vw] max-h-[72vh] sm:max-w-[85vw] sm:max-h-[75vh] object-contain rounded-lg select-none"
            draggable={false}
          />
        </div>
      </div>

      <div className="px-6 py-2 bg-slate-950/80 border-t border-white/[0.08] text-center text-[11px] font-mono text-slate-400">
        Keyboard Shortcuts: [+] Zoom In • [-] Zoom Out • [0] Reset • [ESC] Close
      </div>
    </div>
  );
};

interface FigureViewerProps {
  imageUrl?: string;
  caption?: string;
  year?: number | string;
  questionNumber?: number | string;
  className?: string;
}

export const FigureViewer: React.FC<FigureViewerProps> = ({
  imageUrl,
  caption,
  year,
  questionNumber,
  className = '',
}) => {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isInverted, setIsInverted] = useState(false);

  if (!imageUrl) return null;

  return (
    <>
      <div
        className={`my-5 rounded-2xl border border-white/[0.08] bg-slate-900/60 overflow-hidden shadow-lg group ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-slate-950/80 border-b border-white/[0.06] text-xs font-mono">
          <div className="flex items-center space-x-1.5 sm:space-x-2 text-slate-300">
            <span className="p-1 rounded bg-brand-500/10 text-brand-400">
              <ImageIcon className="w-4 h-4" />
            </span>
            <span className="font-semibold text-white hidden sm:inline">
              Official Examination Figure
            </span>
            <span className="font-semibold text-white sm:hidden">Figure</span>
            {year != null && year !== '' && <span className="text-slate-500">•</span>}
            {year != null && year !== '' && <span className="text-brand-300">GATE {year}</span>}
            {questionNumber != null && questionNumber !== '' && (
              <span className="text-slate-400 font-bold">Q{questionNumber}</span>
            )}
          </div>

          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              onClick={() => setIsInverted((v) => !v)}
              className={`px-2 py-1 rounded text-[11px] font-mono transition cursor-pointer border ${
                isInverted
                  ? 'bg-amber-950/70 text-amber-300 border-amber-800'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
              title="Toggle Inverted Color Mode"
            >
              <span className="flex items-center space-x-1">
                <Contrast className="w-3.5 h-3.5" />
                <span>Invert</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="px-2 sm:px-2.5 py-1 rounded text-[11px] font-mono bg-brand-950/80 hover:bg-brand-900 text-brand-300 border border-brand-800 hover:border-brand-700 transition flex items-center space-x-1 sm:space-x-1.5 cursor-pointer"
              title="Expand figure in full-screen zoom lightbox"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Expand &amp; Zoom</span>
              <span className="sm:hidden">Zoom</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsLightboxOpen(true)}
          className="w-full p-4 flex flex-col items-center justify-center cursor-zoom-in bg-slate-950/40 hover:bg-slate-950/20 transition-all"
        >
          <div
            className={`p-3 rounded-xl transition-all shadow-md ${
              isInverted ? 'invert bg-black' : 'bg-white border border-slate-200'
            }`}
          >
            <img
              src={imageUrl}
              alt={caption || 'GATE Figure'}
              className="max-h-[340px] max-w-full object-contain rounded select-none"
              loading="lazy"
            />
          </div>
          <span className="text-[11px] font-mono text-slate-400 mt-2.5">
            Click schematic to expand in full-resolution lightbox
          </span>
        </button>
      </div>

      <FigureLightboxModal
        isOpen={isLightboxOpen}
        imageUrl={imageUrl}
        caption={caption}
        year={year}
        questionNumber={questionNumber}
        onClose={() => setIsLightboxOpen(false)}
      />
    </>
  );
};

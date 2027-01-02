import React, { useEffect, useState } from 'react';
import { Calculator, X } from 'lucide-react';

interface GateCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GateCalculatorModal: React.FC<GateCalculatorModalProps> = ({ isOpen, onClose }) => {
  const [display, setDisplay] = useState('0');
  const [history, setHistory] = useState('');
  const [isRad, setIsRad] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleDigit = (d: string | number) => {
    setDisplay((prev) => (prev === '0' || prev === 'Error' ? String(d) : prev + String(d)));
  };

  const handleClear = () => {
    setDisplay('0');
    setHistory('');
  };

  const handleBackspace = () => {
    setDisplay((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
  };

  const handleOp = (op: string) => {
    setHistory(`${display} ${op}`);
    setDisplay('0');
  };

  const handleUnary = (type: string) => {
    try {
      const val = parseFloat(display);
      let res = val;
      const factor = isRad ? 1 : Math.PI / 180;
      switch (type) {
        case 'sin':
          res = Math.sin(val * factor);
          break;
        case 'cos':
          res = Math.cos(val * factor);
          break;
        case 'tan':
          res = Math.tan(val * factor);
          break;
        case 'log':
          res = Math.log10(val);
          break;
        case 'ln':
          res = Math.log(val);
          break;
        case 'sqrt':
          res = Math.sqrt(val);
          break;
        case 'sqr':
          res = val * val;
          break;
        case 'inv':
          res = 1 / val;
          break;
        case 'fact': {
          if (val < 0 || val > 170) throw new Error('Range');
          let f = 1;
          for (let i = 2; i <= Math.floor(val); i++) f *= i;
          res = f;
          break;
        }
        case 'neg':
          res = -val;
          break;
      }
      setDisplay(String(Number(res.toFixed(8))));
    } catch (_) {
      setDisplay('Error');
    }
  };

  const handleConst = (c: 'pi' | 'e') => {
    if (c === 'pi') setDisplay(String(Math.PI));
    if (c === 'e') setDisplay(String(Math.E));
  };

  const handleEquals = () => {
    try {
      if (!history) return;
      const [left, op] = history.split(' ');
      const a = parseFloat(left);
      const b = parseFloat(display);
      let res: number | string = 0;
      switch (op) {
        case '+':
          res = a + b;
          break;
        case '-':
          res = a - b;
          break;
        case '×':
          res = a * b;
          break;
        case '÷':
          res = b !== 0 ? a / b : 'Error';
          break;
        case '^':
          res = Math.pow(a, b);
          break;
        case '%':
          res = a % b;
          break;
        default:
          res = b;
      }
      setHistory(`${history} ${display} =`);
      setDisplay(typeof res === 'number' ? String(Number(res.toFixed(8))) : res);
    } catch (_) {
      setDisplay('Error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GATE Scientific Virtual Calculator"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm gf-fade-in"
    >
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden font-mono">
        <div className="flex items-center justify-between px-3.5 sm:px-5 py-2.5 sm:py-3.5 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center space-x-2 text-white text-xs font-bold">
            <Calculator className="w-4 h-4" />
            <span>GATE Scientific Virtual Calculator</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculator"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 sm:p-4 bg-slate-950/90 border-b border-slate-800">
          <div className="text-right text-[11px] text-slate-500 h-5 font-mono overflow-hidden">
            {history}
          </div>
          <div className="text-right text-xl sm:text-2xl font-bold text-white tracking-wider font-mono select-all overflow-x-auto">
            {display}
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-800/80 text-[10px] text-slate-400">
            <button
              type="button"
              onClick={() => setIsRad((v) => !v)}
              className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                isRad ? 'bg-brand-500/20 text-brand-300 border border-brand-500/40' : 'text-slate-400'
              }`}
            >
              {isRad ? 'RAD' : 'DEG'}
            </button>
            <span className="text-slate-400 font-mono">Official GATE CBT Simulation</span>
          </div>
        </div>

        <div className="p-2.5 sm:p-4 grid grid-cols-5 gap-1.5 sm:gap-2 bg-slate-900 text-[11px] sm:text-xs">
          <button type="button" onClick={() => handleUnary('sin')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">sin</button>
          <button type="button" onClick={() => handleUnary('cos')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">cos</button>
          <button type="button" onClick={() => handleUnary('tan')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">tan</button>
          <button type="button" onClick={handleBackspace} className="p-2 sm:p-2.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 font-semibold cursor-pointer" aria-label="Backspace">⌫</button>
          <button type="button" onClick={handleClear} className="p-2 sm:p-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer">C</button>

          <button type="button" onClick={() => handleUnary('ln')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">ln</button>
          <button type="button" onClick={() => handleUnary('log')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">log₁₀</button>
          <button type="button" onClick={() => handleUnary('sqrt')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">√x</button>
          <button type="button" onClick={() => handleOp('^')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">xʸ</button>
          <button type="button" onClick={() => handleOp('÷')} className="p-2 sm:p-2.5 rounded-lg bg-brand-950 text-brand-300 border border-brand-800 hover:bg-brand-900 font-bold cursor-pointer">÷</button>

          <button type="button" onClick={() => handleUnary('sqr')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">x²</button>
          <button type="button" onClick={() => handleDigit(7)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">7</button>
          <button type="button" onClick={() => handleDigit(8)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">8</button>
          <button type="button" onClick={() => handleDigit(9)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">9</button>
          <button type="button" onClick={() => handleOp('×')} className="p-2 sm:p-2.5 rounded-lg bg-brand-950 text-brand-300 border border-brand-800 hover:bg-brand-900 font-bold cursor-pointer">×</button>

          <button type="button" onClick={() => handleUnary('inv')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">1/x</button>
          <button type="button" onClick={() => handleDigit(4)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">4</button>
          <button type="button" onClick={() => handleDigit(5)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">5</button>
          <button type="button" onClick={() => handleDigit(6)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">6</button>
          <button type="button" onClick={() => handleOp('-')} className="p-2 sm:p-2.5 rounded-lg bg-brand-950 text-brand-300 border border-brand-800 hover:bg-brand-900 font-bold cursor-pointer">−</button>

          <button type="button" onClick={() => handleUnary('fact')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">n!</button>
          <button type="button" onClick={() => handleDigit(1)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">1</button>
          <button type="button" onClick={() => handleDigit(2)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">2</button>
          <button type="button" onClick={() => handleDigit(3)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">3</button>
          <button type="button" onClick={() => handleOp('+')} className="p-2 sm:p-2.5 rounded-lg bg-brand-950 text-brand-300 border border-brand-800 hover:bg-brand-900 font-bold cursor-pointer">+</button>

          <button type="button" onClick={() => handleConst('pi')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">π</button>
          <button type="button" onClick={() => handleConst('e')} className="p-2 sm:p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer">e</button>
          <button type="button" onClick={() => handleDigit(0)} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">0</button>
          <button type="button" onClick={() => handleDigit('.')} className="p-2 sm:p-2.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-white font-bold cursor-pointer">.</button>
          <button type="button" onClick={handleEquals} className="p-2 sm:p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer shadow-lg shadow-emerald-600/20">=</button>
        </div>
      </div>
    </div>
  );
};

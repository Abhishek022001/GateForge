import React, { createContext, useCallback, useContext, useState } from 'react';

type ToastType = 'info' | 'success' | 'error' | 'warning';

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType, duration?: number) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'info', duration = 3200) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-20 md:bottom-5 right-4 sm:right-5 z-[100] flex flex-col gap-2.5 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto px-4 py-3 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-mono flex items-center space-x-2.5 transition-all transform gf-fade-in ${
              t.type === 'error'
                ? 'bg-rose-950/90 border-rose-800 text-rose-200 shadow-rose-950/50'
                : t.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-800 text-emerald-200 shadow-emerald-950/50'
                : t.type === 'warning'
                ? 'bg-amber-950/90 border-amber-800 text-amber-200 shadow-amber-950/50'
                : 'bg-slate-900/95 border-slate-700 text-slate-200 shadow-slate-950/50'
            }`}
          >
            <span aria-hidden="true">
              {t.type === 'error' ? '⚠️' : t.type === 'success' ? '✓' : t.type === 'warning' ? '⚡' : 'ℹ️'}
            </span>
            <span className="flex-1 font-sans">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

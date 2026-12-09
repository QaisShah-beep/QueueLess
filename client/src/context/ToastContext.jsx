import { createContext, useContext, useState, useCallback } from 'react';
import { IconCheckCircle, IconAlertTriangle, IconInfo, IconX } from '../components/Icons.jsx';

const ToastContext = createContext(null);

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      success: () => {},
      error: () => {},
      info: () => {},
      warning: () => {},
    };
  }
  return ctx;
};

const STYLES = {
  success: {
    wrap: 'border-emerald-200/90 bg-white text-slate-800',
    badge: 'bg-emerald-50 text-emerald-600',
    Icon: IconCheckCircle,
  },
  error: {
    wrap: 'border-rose-200/90 bg-white text-slate-800',
    badge: 'bg-rose-50 text-rose-600',
    Icon: IconAlertTriangle,
  },
  warning: {
    wrap: 'border-amber-200/90 bg-white text-slate-800',
    badge: 'bg-amber-50 text-amber-600',
    Icon: IconAlertTriangle,
  },
  info: {
    wrap: 'border-indigo-200/90 bg-white text-slate-800',
    badge: 'bg-indigo-50 text-indigo-600',
    Icon: IconInfo,
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const remove = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type, title, message = '') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setTimeout(() => remove(id), 4200);
      return id;
    },
    [remove]
  );

  const apiObj = {
    success: (title, message) => push('success', title, message),
    error: (title, message) => push('error', title, message),
    warning: (title, message) => push('warning', title, message),
    info: (title, message) => push('info', title, message),
  };

  return (
    <ToastContext.Provider value={apiObj}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-20 z-[100] flex w-full max-w-sm flex-col gap-2.5 sm:right-6"
      >
        {toasts.map((t) => {
          const style = STYLES[t.type] || STYLES.info;
          const Icon = style.Icon;
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-3.5 shadow-lift animate-toast ${style.wrap}`}
            >
              <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${style.badge}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-xs font-bold text-slate-900">{t.title}</p>
                {t.message && <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">{t.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => remove(t.id)}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label="Dismiss notification"
              >
                <IconX className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

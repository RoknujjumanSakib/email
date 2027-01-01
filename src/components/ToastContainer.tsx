import { X } from 'lucide-react';
import { useCrm } from '../context/CrmContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useCrm();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const toneClasses =
          t.tone === 'error'
            ? 'bg-red-50 border-red-200 text-red-900'
            : t.tone === 'info'
              ? 'bg-slate-50 border-slate-300 text-slate-900'
              : 'bg-white border-slate-300 text-slate-900';
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-lg border shadow-sm text-sm ${toneClasses}`}
          >
            <span className="leading-snug">{t.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-700 shrink-0 mt-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

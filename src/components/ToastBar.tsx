import { useEffect, useState } from 'react';
import { Check, Info, AlertTriangle, X } from 'lucide-react';

export type SsgToastTone = 'success' | 'info' | 'warning';

export interface SsgToastPayload {
  id?: string;
  message: string;
  tone?: SsgToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

const TOAST_EVENT = 'ssg-toast-dispatch';

export function showSsgToast(payload: SsgToastPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SsgToastPayload>(TOAST_EVENT, { detail: payload }));
}

interface ActiveToast extends Required<Pick<SsgToastPayload, 'id' | 'message' | 'tone'>> {
  actionLabel?: string;
  onAction?: () => void;
}

export function ToastHost() {
  const [toast, setToast] = useState<ActiveToast | null>(null);

  useEffect(() => {
    let timer: number | null = null;
    const handleEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<SsgToastPayload>).detail;
      if (!detail?.message) return;
      if (timer) window.clearTimeout(timer);
      const id = detail.id || String(Date.now());
      setToast({
        id,
        message: detail.message,
        tone: detail.tone || 'success',
        actionLabel: detail.actionLabel,
        onAction: detail.onAction,
      });
      timer = window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, detail.durationMs ?? 2800);
    };
    window.addEventListener(TOAST_EVENT, handleEvent);
    return () => {
      window.removeEventListener(TOAST_EVENT, handleEvent);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-3 w-full max-w-sm pointer-events-none no-print"
    >
      <div className="pointer-events-auto flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0F172A] dark:bg-slate-800 text-white border border-white/15 shadow-2xl ssg-card-enter">
        <div className="flex items-center gap-2 min-w-0">
          {toast.tone === 'success' && (
            <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 ssg-check-pop">
              <Check className="w-3.5 h-3.5" />
            </span>
          )}
          {toast.tone === 'info' && (
            <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
              <Info className="w-3.5 h-3.5" />
            </span>
          )}
          {toast.tone === 'warning' && (
            <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          )}
          <span className="text-xs font-semibold truncate">{toast.message}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
              className="px-2 py-1 text-[11px] font-bold text-blue-300 hover:text-white bg-white/10 rounded-lg cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Close notification"
            className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

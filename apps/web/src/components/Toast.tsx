import { useEffect, useEffectEvent } from 'react';
import type { ToastState } from './use-toast';

/** How long a toast stays by default. */
const DEFAULT_MS = 4_000;

interface ToastRegionProps {
  /** The toast to show, or null for none. */
  toast: ToastState | null;
  /** Called after the toast duration and when the user clicks the close button. */
  onClose: () => void;
}

/**
 * A short message at the bottom of the screen, for example after a save.
 * The polite live region stays in the page even without a message, so screen
 * readers reliably read a message put into it. A toast hides itself after its duration.
 */
export function ToastRegion({ toast, onClose }: ToastRegionProps) {
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-4 bottom-4 z-20 mx-auto max-w-md">
      {toast && <ToastCard key={toast.id} toast={toast} onClose={onClose} />}
    </div>
  );
}

function ToastCard({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  const { message, action, durationMs = DEFAULT_MS } = toast;
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const timer = setTimeout(close, durationMs);
    return () => clearTimeout(timer);
  }, [durationMs]);

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
      <span>{message}</span>
      <div className="flex shrink-0 items-center gap-1">
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="rounded-md px-2 py-1 font-semibold text-indigo-200 hover:bg-slate-800"
          >
            {action.label}
          </button>
        )}
        <button
          type="button"
          aria-label="Zamknij komunikat"
          onClick={onClose}
          className="rounded-md px-2 py-1 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          ×
        </button>
      </div>
    </div>
  );
}

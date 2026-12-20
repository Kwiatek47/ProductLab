import { useCallback, useState } from 'react';

export interface ToastOptions {
  /** How long the toast stays. Default: about 4 seconds. */
  durationMs?: number;
  /** An optional button next to the message, for example "Cofnij". */
  action?: { label: string; onClick: () => void };
}

export interface ToastState extends ToastOptions {
  /** A new id for each `show`, so a repeated message starts its timer again. */
  id: number;
  message: string;
}

/**
 * State of one success toast: `show` a message, `hide` it. Render it with `<ToastRegion toast={toast} onClose={hide} />`.
 * A new `show` replaces the toast that is shown, so only one toast shows at a time.
 * `initial` shows a message from the first render, for example one passed in the navigation state.
 */
export function useToast(initial?: string) {
  const [toast, setToast] = useState<ToastState | null>(() => (initial ? { id: 1, message: initial } : null));
  const show = useCallback(
    (message: string, options: ToastOptions = {}) => setToast((old) => ({ id: (old?.id ?? 0) + 1, message, ...options })),
    [],
  );
  const hide = useCallback(() => setToast(null), []);
  return { toast, show, hide };
}

export type ToastControls = Pick<ReturnType<typeof useToast>, 'show' | 'hide'>;

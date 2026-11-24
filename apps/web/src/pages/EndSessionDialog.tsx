import { useState } from 'react';

interface EndSessionDialogProps {
  /** False while the connection is lost (state 2.4): the end cannot be sent. */
  connected: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

/** State 3.1 "Potwierdzenie końca" (spec 005/R16): the user confirms the end. */
export function EndSessionDialog({ connected, onCancel, onConfirm }: EndSessionDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const confirm = () => {
    setBusy(true);
    setError('');
    onConfirm().catch(() => {
      setError('Nie udało się zakończyć sesji. Spróbuj ponownie.');
      setBusy(false);
    });
  };

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-session-title"
        className="w-full max-w-md rounded-lg bg-white p-5 shadow-lg"
      >
        <h2 id="end-session-title" className="text-lg font-semibold">
          Zakończyć sesję?
        </h2>
        <p className="mt-2 text-slate-700">
          Po zakończeniu nie wrócisz do rozmowy ani do tablicy. Agent oceni Twoją pracę.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-md border border-slate-300 px-4 py-2 font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            Wróć do rozmowy
          </button>
          <button
            type="button"
            disabled={busy || !connected}
            onClick={confirm}
            className="rounded-md bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            Zakończ i oceń
          </button>
        </div>
      </div>
    </div>
  );
}

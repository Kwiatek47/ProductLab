import { useState } from 'react';
import type { PhaseProposal } from '../api';

interface PhaseProposalCardProps {
  proposal: PhaseProposal;
  /** False while the connection is lost (state 2.4). */
  connected: boolean;
  /** Sends `phase:respond`. Rejects when the answer failed. */
  onRespond: (accept: boolean) => Promise<void>;
}

/**
 * State 2.3 "Koniec czasu fazy, propozycja kolejnej" (spec 005, "User
 * interface"): the agent proposes the next phase, the user moves on or asks
 * for more time (spec 005/R14).
 */
export function PhaseProposalCard({ proposal, connected, onRespond }: PhaseProposalCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const answer = (accept: boolean) => {
    setBusy(true);
    setError('');
    onRespond(accept)
      .catch(() => setError('Nie udało się wysłać odpowiedzi. Spróbuj ponownie.'))
      .finally(() => setBusy(false));
  };

  return (
    <section
      role="region"
      aria-label="Propozycja zmiany fazy"
      className="flex flex-wrap items-center gap-3 border-b border-indigo-200 bg-indigo-50 px-4 py-3 text-sm sm:px-6"
    >
      <p className="min-w-0 flex-1 basis-60 text-indigo-900">
        Agent proponuje przejście do fazy <strong>{proposal.nextPhase.name}</strong>.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !connected}
          onClick={() => answer(false)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
        >
          Jeszcze chwilę
        </button>
        <button
          type="button"
          disabled={busy || !connected}
          onClick={() => answer(true)}
          className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Przejdź dalej
        </button>
      </div>
      {error && (
        <p role="alert" className="w-full text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}

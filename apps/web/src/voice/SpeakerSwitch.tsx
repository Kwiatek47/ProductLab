import { useState } from 'react';

interface SpeakerSwitchProps {
  enabled: boolean;
  /** False when the server has no voice provider. */
  available: boolean;
  /** Sends `voice:output`. */
  onToggle: (enabled: boolean) => Promise<void>;
}

/**
 * Speaker switch in the conversation header (spec 006/R8). The label says
 * whether the agent voice is on or off.
 */
export function SpeakerSwitch({ enabled, available, onToggle }: SpeakerSwitchProps) {
  const [busy, setBusy] = useState(false);
  const label = enabled ? 'Głos agenta włączony' : 'Głos agenta wyłączony';

  return (
    <button
      type="button"
      aria-pressed={enabled}
      aria-label={label}
      title={label}
      disabled={!available || busy}
      onClick={() => {
        setBusy(true);
        onToggle(!enabled)
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
      className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:hover:bg-transparent"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 9v6h4l5 4V5L8 9H4z" strokeLinejoin="round" />
        {enabled ? (
          <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
        ) : (
          <path d="M17 9l5 6M22 9l-5 6" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}

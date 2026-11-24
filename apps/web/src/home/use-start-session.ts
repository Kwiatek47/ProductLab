import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError, type CreateSessionInput } from '../api';

/** Message of the API's 400 for a task without the chosen mode (docs/api.md, POST /api/sessions). */
const MODE_NOT_SUPPORTED = 'The task does not support this mode';

export const startMessages = {
  noTask: 'Brak zadań dla tego trybu i poziomu.',
  taskGone: 'To zadanie nie jest już dostępne. Odśwież listę.',
  modeNotSupported: 'To zadanie nie obsługuje wybranego trybu.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie.',
};

/**
 * Creates a session and opens it in the brief state (spec 003, "User
 * interface"). A 409 opens the user's active session instead (spec 003/R5).
 */
export function useStartSession() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = (input: CreateSessionInput) => {
    setBusy(true);
    setError('');
    api
      .createSession(input)
      .then((session) => navigate(`/sessions/${session.id}`))
      .catch((reason: unknown) => {
        setBusy(false);
        if (!(reason instanceof ApiError)) {
          setError(startMessages.unknown);
        } else if (reason.status === 409 && reason.body?.activeSessionId) {
          void navigate(`/sessions/${reason.body.activeSessionId}`);
        } else if (reason.status === 404) {
          setError(input.taskId ? startMessages.taskGone : startMessages.noTask);
        } else if (reason.status === 400 && reason.body?.message === MODE_NOT_SUPPORTED) {
          setError(startMessages.modeNotSupported);
        } else {
          setError(startMessages.unknown);
        }
      });
  };

  return { start, busy, error };
}

import { useEffect, useState } from 'react';

type ApiStatus = 'checking' | 'ok' | 'error';

const statusText: Record<ApiStatus, string> = {
  checking: 'Sprawdzanie połączenia z serwerem…',
  ok: 'Serwer działa.',
  error: 'Brak połączenia z serwerem.',
};

export function App() {
  const [status, setStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    fetch('/api/health')
      .then((response) => setStatus(response.ok ? 'ok' : 'error'))
      .catch(() => setStatus('error'));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-4 text-slate-900">
      <h1 className="text-3xl font-bold">ProductLab</h1>
      <p role="status">{statusText[status]}</p>
    </main>
  );
}

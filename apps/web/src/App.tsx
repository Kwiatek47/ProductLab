import { useEffect, useState } from 'react';
import { api, ApiError, onUnauthorized, type User } from './api';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';

type AuthState =
  | { status: 'loading' }
  | { status: 'offline' }
  | { status: 'anonymous' }
  | { status: 'user'; user: User };

const LOGIN_PATH = '/login';

/**
 * App shell. Without a login session every page shows the login page at
 * /login (spec 001, "User interface"). After login the user goes to /.
 */
export function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((user) => active && setAuth({ status: 'user', user }))
      .catch((error: unknown) => {
        if (!active) return;
        const anonymous = error instanceof ApiError && error.status === 401;
        setAuth({ status: anonymous ? 'anonymous' : 'offline' });
      });
    const unsubscribe = onUnauthorized(() => setAuth({ status: 'anonymous' }));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const path = window.location.pathname;
    if (auth.status === 'anonymous' && path !== LOGIN_PATH) {
      window.history.replaceState(null, '', LOGIN_PATH);
    } else if (auth.status === 'user' && path === LOGIN_PATH) {
      window.history.replaceState(null, '', '/');
    }
  }, [auth.status]);

  switch (auth.status) {
    case 'loading':
      return <CenteredText text="Ładowanie…" />;
    case 'offline':
      return <CenteredText text="Brak połączenia z serwerem." />;
    case 'anonymous':
      return <LoginPage onLoggedIn={(user) => setAuth({ status: 'user', user })} />;
    case 'user':
      return (
        <HomePage
          user={auth.user}
          onLogout={async () => {
            await api.logout().catch(() => undefined);
            setAuth({ status: 'anonymous' });
          }}
        />
      );
  }
}

function CenteredText({ text }: { text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-700">
      <p role="status">{text}</p>
    </main>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { api, ApiError, onUnauthorized, type User } from './api';
import { AdminPage } from './pages/AdminPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { SessionDetailsPage } from './pages/SessionDetailsPage';
import { SessionPage } from './pages/SessionPage';

type AuthState =
  | { status: 'loading' }
  | { status: 'offline' }
  | { status: 'anonymous' }
  | { status: 'user'; user: User };

/**
 * App shell with the routes: /login, / (home), /sessions/:id,
 * /sessions/:id/details (spec 008/R2) and /admin
 * (only for ADMIN; a USER goes to /, spec 002/A12).
 * Without a login session every page goes to /login (spec 001, "User
 * interface"). After login the user goes to /.
 */
export function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });
  // A success message for the next login page, for example after an account delete (spec 001/R13).
  const [loginNotice, setLoginNotice] = useState<string | undefined>();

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

  if (auth.status === 'loading') return <CenteredText text="Ładowanie…" />;
  if (auth.status === 'offline') return <CenteredText text="Brak połączenia z serwerem." />;

  const user = auth.status === 'user' ? auth.user : null;
  const loggedIn = (page: ReactNode) => (user ? page : <Navigate to="/login" replace />);

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/" replace />
            ) : (
              <LoginPage
                notice={loginNotice}
                onNoticeShown={() => setLoginNotice(undefined)}
                onLoggedIn={(loggedInUser) => {
                  setLoginNotice(undefined);
                  setAuth({ status: 'user', user: loggedInUser });
                }}
              />
            )
          }
        />
        <Route
          path="/"
          element={loggedIn(
            user && (
              <HomePage
                user={user}
                onLogout={async () => {
                  await api.logout().catch(() => undefined);
                  setAuth({ status: 'anonymous' });
                }}
                onUserChange={(changed) => setAuth({ status: 'user', user: changed })}
                onAccountDeleted={() => {
                  setLoginNotice('Konto zostało usunięte.');
                  setAuth({ status: 'anonymous' });
                }}
              />
            ),
          )}
        />
        <Route path="/sessions/:id" element={loggedIn(<SessionPage />)} />
        <Route path="/sessions/:id/details" element={loggedIn(<SessionDetailsPage />)} />
        <Route
          path="/admin"
          element={loggedIn(user?.role === 'ADMIN' ? <AdminPage user={user} /> : <Navigate to="/" replace />)}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

function CenteredText({ text }: { text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-700">
      <p role="status">{text}</p>
    </main>
  );
}

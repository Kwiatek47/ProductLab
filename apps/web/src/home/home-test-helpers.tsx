import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { AvailableTask, ModesResponse, Page, Progress, SessionListItem, User } from '../api';
import { HomePage } from '../pages/HomePage';
import { SessionRouteProbe } from './SessionRouteProbe';
import { jsonResponse, stubFetch, testModes, testUser } from '../test-helpers';

export const AVAILABLE_URL = 'GET /api/tasks/available?page=1&limit=100';
export const ACTIVE_URL = 'GET /api/sessions?status=CREATED,IN_PROGRESS&limit=1';
/** The first page of the history tab without a status filter. */
export const HISTORY_URL = 'GET /api/sessions?page=1&limit=20';
export const PROGRESS_URL = 'GET /api/progress';

/** Progress of a user without a COMPLETED session (spec 008, "Edge cases"). */
export const emptyProgress: Progress = {
  sessions: 0,
  averageScore: null,
  scoreChange: null,
  solvedTasks: 0,
  activeTasks: 3,
  criteria: [],
};

export function page<T>(items: T[]): Page<T> {
  return { items, total: items.length, page: 1, limit: 100 };
}

function task(overrides: Partial<AvailableTask> & Pick<AvailableTask, 'id' | 'number' | 'title'>): AvailableTask {
  return {
    text: `Zaprojektuj: ${overrides.title}.`,
    modes: ['SYSTEM_DESIGN'],
    level: 'MID',
    status: 'NEW',
    bestScore: null,
    ...overrides,
  };
}

/** Three tasks: one solved with a score, one tried, one new. */
export const testTasks: AvailableTask[] = [
  task({ id: 'task-1', number: 1, title: 'Skracacz linków', level: 'JUNIOR', status: 'SOLVED', bestScore: 66 }),
  task({ id: 'task-2', number: 2, title: 'Czat dla zespołów', level: 'SENIOR', status: 'TRIED' }),
  task({ id: 'task-3', number: 3, title: 'Rezerwacja wizyt', level: 'MID', status: 'NEW', text: 'Pacjenci rezerwują wizyty.' }),
];

/** Modes with one more mode than System Design, to check the mode choice. */
export const twoModes: ModesResponse = {
  ...testModes,
  modes: [
    ...testModes.modes,
    {
      key: 'PRODUCT_SENSE',
      name: 'Product Sense',
      phases: [{ key: 'product_sense', name: 'Zrozumienie produktu', timeLimitSeconds: 900 }],
      totalSeconds: 900,
    },
  ],
};

export const activeSession: SessionListItem = {
  id: 'active-1',
  status: 'IN_PROGRESS',
  mode: 'SYSTEM_DESIGN',
  level: 'MID',
  language: 'PL',
  createdAt: '2026-11-24T10:00:00.000Z',
  task: { id: 'task-2', number: 2, title: 'Czat dla zespołów' },
  overallScore: null,
};

type Route = () => Response | Promise<Response>;

/** Stubs fetch with the requests of the home page. `routes` adds or replaces answers. */
export function stubHome(routes: Record<string, Route> = {}) {
  return stubFetch({
    'GET /api/modes': () => jsonResponse(200, testModes),
    [AVAILABLE_URL]: () => jsonResponse(200, page(testTasks)),
    [ACTIVE_URL]: () => jsonResponse(200, page([])),
    [HISTORY_URL]: () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 20 }),
    [PROGRESS_URL]: () => jsonResponse(200, emptyProgress),
    ...routes,
  });
}

/** The home page at /, with /sessions/:id and /admin as plain text routes. `state` is the navigation state of /. */
export function renderHome(user: User = testUser, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/', state }]}>
      <Routes>
        <Route
          path="/"
          element={
            <HomePage
              user={user}
              onLogout={() => Promise.resolve()}
              onUserChange={() => undefined}
              onAccountDeleted={() => undefined}
            />
          }
        />
        <Route path="/sessions/:id" element={<SessionRouteProbe />} />
        <Route path="/admin" element={<p>Panel admina strona</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The JSON body of the POST request sent through a stubbed fetch. */
export function postedBody(fetch: ReturnType<typeof stubFetch>): unknown {
  const body = fetch.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body;
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}

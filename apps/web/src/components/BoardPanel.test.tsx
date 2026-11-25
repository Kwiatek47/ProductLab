import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import type { Board } from '../board';
import { SocketError } from '../session-socket';
import { stubScreenWidth } from '../test-helpers';
import { BoardPanel, type BoardUpdate } from './BoardPanel';

const emptyBoard: Board = { nodes: [], edges: [] };

const twoNodes: Board = {
  nodes: [
    { id: 'n1', type: 'client', position: { x: 40, y: 40 }, data: { text: 'Aplikacja' } },
    { id: 'n2', type: 'service', position: { x: 220, y: 40 }, data: { text: 'API' } },
  ],
  edges: [{ id: 'e1', source: 'n1', target: 'n2', label: 'HTTPS' }],
};

let sent: BoardUpdate[];
let send: (update: BoardUpdate) => Promise<unknown>;
let reload: () => Promise<{ board: Board; boardVersion: number } | undefined>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  sent = [];
  send = vi.fn((update: BoardUpdate) => {
    sent.push(update);
    return Promise.resolve({ phaseId: update.phaseId, version: update.version });
  });
  reload = vi.fn(() => Promise.resolve(undefined));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderBoard(board = emptyBoard, boardVersion = 0, readOnly = false) {
  render(
    <BoardPanel
      phase={{ id: 'phase-1', key: 'system_design', name: 'Projekt systemu', board, boardVersion }}
      readOnly={readOnly}
      send={send}
      reload={reload}
    />,
  );
}

/** Moves time past the 0.5 s sync delay and lets the acknowledgement settle. */
async function passSyncDelay() {
  await act(async () => {
    vi.advanceTimersByTime(500);
    await Promise.resolve();
  });
}

function palette() {
  return screen.getByRole('list', { name: 'Paleta' });
}

describe('BoardPanel', () => {
  it('shows the title, the hint, the System Design palette and the empty board text', () => {
    renderBoard();

    expect(screen.getByRole('heading', { name: 'Tablica · Projekt systemu' })).toBeInTheDocument();
    expect(screen.getByText('Strzałki rysujesz od kropki do kropki.')).toBeInTheDocument();
    expect(screen.getByText('Pusta tablica. Kliknij element w palecie, żeby go dodać.')).toBeInTheDocument();
    expect(within(palette()).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Klient',
      'Serwis',
      'Baza danych',
      'Cache',
      'Kolejka',
    ]);
  });

  it('keeps the board light when the system uses dark mode, like the rest of the app (T25)', () => {
    renderBoard();

    // React Flow follows prefers-color-scheme unless the light mode is forced: the board was black in dark mode.
    expect(document.querySelector('.react-flow')).toHaveClass('light');
  });

  it('adds a node from the palette and sends the board 0.5 s after the change, with the next version', async () => {
    renderBoard(emptyBoard, 3);

    fireEvent.click(within(palette()).getByRole('button', { name: 'Serwis' }));

    expect(screen.queryByText('Pusta tablica. Kliknij element w palecie, żeby go dodać.')).not.toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(499);
      await Promise.resolve();
    });
    expect(sent).toEqual([]);
    await passSyncDelay();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      phaseId: 'phase-1',
      version: 4,
      nodes: [{ id: expect.any(String) as string, type: 'service', position: { x: 40, y: 40 }, data: { text: 'Serwis' } }],
      edges: [],
    });
  });

  it('sends one update for several quick changes, and the next one with the following version', async () => {
    renderBoard();

    fireEvent.click(within(palette()).getByRole('button', { name: 'Klient' }));
    fireEvent.click(within(palette()).getByRole('button', { name: 'Baza danych' }));
    await passSyncDelay();
    fireEvent.click(within(palette()).getByRole('button', { name: 'Kolejka' }));
    await passSyncDelay();

    expect(sent.map((update) => [update.version, update.nodes.map((node) => node.type)])).toEqual([
      [1, ['client', 'db']],
      [2, ['client', 'db', 'queue']],
    ]);
    expect(sent[1]?.nodes.map((node) => node.position.x)).toEqual([40, 280, 520]);
  });

  it('syncRef sends the unsent changes at once and resolves after the acknowledgement, also after a send in flight', async () => {
    const syncRef: { current?: () => Promise<void> } = {};
    let acknowledge: () => void = () => {};
    send = vi.fn((update: BoardUpdate) => {
      sent.push(update);
      if (sent.length > 1) return Promise.resolve({ phaseId: update.phaseId, version: update.version });
      return new Promise((resolve) => {
        acknowledge = () => resolve({ phaseId: update.phaseId, version: update.version });
      });
    });
    render(
      <BoardPanel
        phase={{ id: 'phase-1', key: 'system_design', name: 'Projekt systemu', board: emptyBoard, boardVersion: 0 }}
        readOnly={false}
        send={send}
        reload={reload}
        syncRef={syncRef}
      />,
    );

    fireEvent.click(within(palette()).getByRole('button', { name: 'Klient' }));
    await passSyncDelay();
    fireEvent.click(within(palette()).getByRole('button', { name: 'Serwis' }));
    let synced = false;
    await act(async () => {
      const sync = syncRef.current?.().then(() => {
        synced = true;
      });
      acknowledge();
      await sync;
    });

    expect(synced).toBe(true);
    expect(sent.map((update) => [update.version, update.nodes.map((node) => node.type)])).toEqual([
      [1, ['client']],
      [2, ['client', 'service']],
    ]);
  });

  it('shows the selected node with "Edytuj" and "Usuń", and edits its text', async () => {
    renderBoard(twoNodes, 1);
    fireEvent.click(screen.getByText('API'));

    const selection = screen.getByRole('region', { name: 'Zaznaczono' });
    fireEvent.click(within(selection).getByRole('button', { name: 'Edytuj' }));
    const field = within(selection).getByRole('textbox', { name: 'Tekst elementu' });
    fireEvent.change(field, { target: { value: 'API Gateway' } });
    fireEvent.click(within(selection).getByRole('button', { name: 'Zapisz' }));
    await passSyncDelay();

    expect(screen.getByText('API Gateway')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.version).toBe(2);
    expect(sent[0]?.nodes[1]?.data.text).toBe('API Gateway');
  });

  it('edits the text after a double click on the node', () => {
    renderBoard(twoNodes, 1);

    fireEvent.doubleClick(screen.getByText('API'));

    expect(screen.getByRole('textbox', { name: 'Tekst elementu' })).toHaveValue('API');
  });

  it('deletes the selected node with its connections', async () => {
    renderBoard(twoNodes, 1);
    fireEvent.click(screen.getByText('API'));

    fireEvent.click(within(screen.getByRole('region', { name: 'Zaznaczono' })).getByRole('button', { name: 'Usuń' }));
    await passSyncDelay();

    expect(screen.queryByText('API')).not.toBeInTheDocument();
    expect(sent[0]).toEqual({ phaseId: 'phase-1', version: 2, nodes: [twoNodes.nodes[0]], edges: [] });
  });

  it('reloads the board from the server after STALE_BOARD_VERSION, and continues from its version', async () => {
    const server: Board = {
      nodes: [{ id: 'n9', type: 'db', position: { x: 40, y: 200 }, data: { text: 'Baza z drugiej karty' } }],
      edges: [],
    };
    let stale = true;
    send = vi.fn((update: BoardUpdate) => {
      sent.push(update);
      if (!stale) return Promise.resolve({});
      stale = false;
      return Promise.reject(new SocketError('STALE_BOARD_VERSION', 'stale'));
    });
    reload = vi.fn(() => Promise.resolve({ board: server, boardVersion: 5 }));
    renderBoard(twoNodes, 1);
    fireEvent.click(within(palette()).getByRole('button', { name: 'Cache' }));

    await passSyncDelay();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(reload).toHaveBeenCalledOnce();
    expect(screen.getByText('Baza z drugiej karty')).toBeInTheDocument();
    expect(screen.queryByText('API')).not.toBeInTheDocument();
    fireEvent.click(within(palette()).getByRole('button', { name: 'Kolejka' }));
    await passSyncDelay();
    expect(sent.map((update) => update.version)).toEqual([2, 6]);
  });

  it('is read-only: no palette and no selection actions', () => {
    renderBoard(twoNodes, 1, true);

    expect(screen.queryByRole('list', { name: 'Paleta' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('API'));
    expect(screen.queryByRole('region', { name: 'Zaznaczono' })).not.toBeInTheDocument();
  });

  it('below 768 px is read-only with the phone note, even in a live phase (spec 004/R8)', async () => {
    stubScreenWidth(375);
    renderBoard(twoNodes, 1);

    expect(screen.getByText('Na telefonie tablica jest tylko do podglądu.')).toBeInTheDocument();
    expect(screen.queryByText('Strzałki rysujesz od kropki do kropki.')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Paleta' })).not.toBeInTheDocument();
    expect(screen.getByText('Aplikacja')).toBeInTheDocument();
    fireEvent.click(screen.getByText('API'));
    fireEvent.doubleClick(screen.getByText('API'));
    expect(screen.queryByRole('region', { name: 'Zaznaczono' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await passSyncDelay();
    expect(sent).toEqual([]);
  });

  it('becomes editable when the screen grows to 768 px', () => {
    const screenSize = stubScreenWidth(767);
    renderBoard(twoNodes, 1);
    expect(screen.queryByRole('list', { name: 'Paleta' })).not.toBeInTheDocument();

    act(() => screenSize.setWidth(768));

    expect(palette()).toBeInTheDocument();
    expect(screen.queryByText('Na telefonie tablica jest tylko do podglądu.')).not.toBeInTheDocument();
  });

  it('still sends a change made just before the screen narrows to a phone', async () => {
    const screenSize = stubScreenWidth(1024);
    renderBoard(emptyBoard, 2);
    fireEvent.click(within(palette()).getByRole('button', { name: 'Serwis' }));

    act(() => screenSize.setWidth(375));
    await passSyncDelay();

    expect(sent.map((update) => [update.version, update.nodes.length])).toEqual([[3, 1]]);
  });

  it('shows no phone note on a board that is read-only anyway', () => {
    stubScreenWidth(375);
    renderBoard(twoNodes, 1, true);

    expect(screen.queryByText('Na telefonie tablica jest tylko do podglądu.')).not.toBeInTheDocument();
  });

  it('gives React Flow a box with a fixed height, so the board is not 0 px high in a column layout', () => {
    // jsdom has no layout. React Flow takes 100% of its parent's height, and a percentage of
    // a flex item in a column has no height on a 360 px phone (I1 bug). An absolute box
    // inside the board area with a minimum height always has one.
    renderBoard(twoNodes, 1, true);

    const canvasBox = document.querySelector('.react-flow')?.parentElement;
    expect(canvasBox).toHaveClass('absolute', 'inset-0');
    expect(canvasBox?.parentElement?.className).toMatch(/\brelative\b.*\bmin-h-/);
  });

  it('after a failed send, waits for the next change instead of sending again', async () => {
    let fail = true;
    send = vi.fn((update: BoardUpdate) => {
      sent.push(update);
      if (!fail) return Promise.resolve({});
      fail = false;
      return Promise.reject(new SocketError('INVALID_STATE', 'Session is not in progress'));
    });
    renderBoard();
    fireEvent.click(within(palette()).getByRole('button', { name: 'Serwis' }));
    await passSyncDelay();
    await passSyncDelay();
    await passSyncDelay();

    expect(sent).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się zapisać tablicy.');

    fireEvent.click(within(palette()).getByRole('button', { name: 'Kolejka' }));
    await passSyncDelay();
    expect(sent.map((update) => update.version)).toEqual([1, 1]);
  });

  it('sends nothing when the board becomes read-only before the delay ends', async () => {
    const { rerender } = render(
      <BoardPanel
        phase={{ id: 'phase-1', key: 'system_design', name: 'Projekt systemu', board: emptyBoard, boardVersion: 0 }}
        readOnly={false}
        send={send}
        reload={reload}
      />,
    );
    fireEvent.click(within(palette()).getByRole('button', { name: 'Serwis' }));

    rerender(
      <BoardPanel
        phase={{ id: 'phase-1', key: 'system_design', name: 'Projekt systemu', board: emptyBoard, boardVersion: 0 }}
        readOnly
        send={send}
        reload={reload}
      />,
    );
    await passSyncDelay();

    expect(sent).toEqual([]);
  });

  it('"Usuń" removes every selected element', async () => {
    renderBoard(
      {
        nodes: [
          ...twoNodes.nodes,
          { id: 'n3', type: 'db', position: { x: 400, y: 40 }, data: { text: 'Baza' } },
        ],
        edges: twoNodes.edges,
      },
      1,
    );
    fireEvent.click(screen.getByText('API'));
    // React Flow adds to the selection while Control is held.
    fireEvent.keyDown(document, { key: 'Control', code: 'ControlLeft' });
    fireEvent.click(screen.getByText('Baza'));
    fireEvent.keyUp(document, { key: 'Control', code: 'ControlLeft' });

    fireEvent.click(within(screen.getByRole('region', { name: 'Zaznaczono' })).getByRole('button', { name: 'Usuń' }));
    await passSyncDelay();

    expect(sent[0]?.nodes.map((node) => node.id)).toEqual(['n1']);
    expect(sent[0]?.edges).toEqual([]);
  });
});

describe('BoardPanel before the page closes (spec 004/R4, R7)', () => {
  it('B1: sends the pending change at once on pagehide, before the 0.5 s delay', async () => {
    renderBoard(emptyBoard, 2);
    fireEvent.click(within(palette()).getByRole('button', { name: 'Serwis' }));

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.version).toBe(3);
    expect(sent[0]?.nodes.map((node) => node.type)).toEqual(['service']);
    await passSyncDelay();
    expect(sent).toHaveLength(1);
  });

  it('B1: sends the pending change at once when the page becomes hidden', async () => {
    renderBoard();
    fireEvent.click(within(palette()).getByRole('button', { name: 'Klient' }));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });

    visibility.mockRestore();
    expect(sent.map((update) => update.nodes.map((node) => node.type))).toEqual([['client']]);
  });

  it('B2: sends nothing on pagehide when no change is pending', async () => {
    renderBoard(twoNodes, 1);
    fireEvent.click(within(palette()).getByRole('button', { name: 'Klient' }));
    await passSyncDelay();
    expect(sent).toHaveLength(1);

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });

    expect(sent).toHaveLength(1);
  });

  it('B2: sends nothing on pagehide for an untouched board', async () => {
    renderBoard(twoNodes, 1);

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
    });

    expect(sent).toEqual([]);
  });
});

describe('BoardPanel palettes of Product sense and UI (spec 004/R2, A9)', () => {
  function renderPhase(key: string, name: string, board = emptyBoard) {
    render(
      <BoardPanel phase={{ id: 'phase-2', key, name, board, boardVersion: 0 }} readOnly={false} send={send} reload={reload} />,
    );
  }

  const screenBoard: Board = {
    nodes: [
      {
        id: 's1',
        type: 'screen',
        position: { x: 40, y: 40 },
        data: { title: 'Mapa sal', blocks: [{ kind: 'map', text: 'Mapa piętra' }] },
      },
    ],
    edges: [],
  };

  it('shows the Product sense palette and adds a card with a text', async () => {
    renderPhase('product_sense', 'Product sense');

    expect(within(palette()).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Użytkownik',
      'Problem',
      'Cel',
      'Metryka',
      'Funkcja',
    ]);
    fireEvent.click(within(palette()).getByRole('button', { name: 'Metryka' }));
    await passSyncDelay();

    expect(sent[0]?.nodes).toEqual([
      { id: expect.any(String) as string, type: 'metric', position: { x: 40, y: 40 }, data: { text: 'Metryka' } },
    ]);
  });

  it('adds a screen with a title and no blocks; "Blok" works only with a selected screen', async () => {
    renderPhase('ui', 'Projekt interfejsu');
    const block = within(palette()).getByRole('button', { name: 'Blok' });
    expect(block).toBeDisabled();

    fireEvent.click(within(palette()).getByRole('button', { name: 'Ekran' }));
    await passSyncDelay();

    expect(sent[0]?.nodes).toEqual([
      { id: expect.any(String) as string, type: 'screen', position: { x: 40, y: 40 }, data: { title: 'Ekran', blocks: [] } },
    ]);
    expect(within(palette()).getByRole('button', { name: 'Blok' })).toBeEnabled();
  });

  it('shows the title and the blocks inside a screen', () => {
    renderPhase('ui', 'Projekt interfejsu', screenBoard);

    const node = screen.getByText('Mapa sal').closest('.react-flow__node');
    expect(node).not.toBeNull();
    // React Flow hides nodes in jsdom until they are measured, so the list is found by its label attribute.
    expect(node?.querySelector('ol[aria-label="Bloki"]')).toHaveTextContent('MapaMapa piętra');
  });

  it('adds a block of the chosen kind to the selected screen, after the other blocks', async () => {
    renderPhase('ui', 'Projekt interfejsu', screenBoard);
    fireEvent.click(screen.getByText('Mapa sal'));

    fireEvent.click(within(palette()).getByRole('button', { name: 'Blok' }));
    fireEvent.click(screen.getByRole('button', { name: 'Przycisk' }));
    await passSyncDelay();

    expect(sent[0]?.nodes[0]?.data).toEqual({
      title: 'Mapa sal',
      blocks: [
        { kind: 'map', text: 'Mapa piętra' },
        { kind: 'button', text: 'Przycisk' },
      ],
    });
  });

  it('allows at most 8 blocks in a screen', () => {
    const full: Board = {
      nodes: [
        {
          id: 's1',
          type: 'screen',
          position: { x: 40, y: 40 },
          data: { title: 'Pełny', blocks: Array.from({ length: 8 }, () => ({ kind: 'text' as const, text: 'x' })) },
        },
      ],
      edges: [],
    };
    renderPhase('ui', 'Projekt interfejsu', full);
    fireEvent.click(screen.getByText('Pełny'));

    expect(within(palette()).getByRole('button', { name: 'Blok' })).toBeDisabled();
  });

  it('edits the screen title, and edits and deletes a block', async () => {
    renderPhase('ui', 'Projekt interfejsu', screenBoard);
    fireEvent.doubleClick(screen.getByText('Mapa sal'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Tytuł ekranu' }), { target: { value: 'Rezerwacja' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    const selection = screen.getByRole('region', { name: 'Zaznaczono' });
    fireEvent.click(within(selection).getByRole('button', { name: 'Edytuj blok 1' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Tekst bloku' }), { target: { value: 'Mapa budynku' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    await passSyncDelay();
    expect(sent[0]?.nodes[0]?.data).toEqual({ title: 'Rezerwacja', blocks: [{ kind: 'map', text: 'Mapa budynku' }] });

    fireEvent.click(within(screen.getByRole('region', { name: 'Zaznaczono' })).getByRole('button', { name: 'Usuń blok 1' }));
    await passSyncDelay();
    expect(sent[1]?.nodes[0]?.data).toEqual({ title: 'Rezerwacja', blocks: [] });
  });
});

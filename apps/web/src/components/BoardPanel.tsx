import {
  addEdge,
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BLOCK_KINDS,
  blockLabel,
  BOARD_LIMITS,
  elementLabel,
  freePosition,
  newElementId,
  newNodeData,
  nodeText,
  palettes,
  SCREEN_TYPE,
  toWireBoard,
  type BlockKind,
  type Board,
  type BoardEdge,
  type BoardNode,
  type BoardNodeData,
  type ScreenBlock,
} from '../board';
import { SocketError } from '../session-socket';
import { PHONE_QUERY, useMediaQuery } from '../use-media-query';

/** Payload of `board:update` (docs/api.md). */
export interface BoardUpdate extends Board {
  phaseId: string;
  version: number;
}

export interface BoardPanelProps {
  phase: { id: string; key: string; name: string; board: Board; boardVersion: number };
  /** Ended session or a phase that is not current: pan and zoom only (spec 004/R3, R8). Always on a phone. */
  readOnly: boolean;
  /** Sends `board:update`. Rejects with SocketError. */
  send: (update: BoardUpdate) => Promise<unknown>;
  /** Joins again and returns the server's board of this phase (after STALE_BOARD_VERSION). */
  reload: () => Promise<{ board: Board; boardVersion: number } | undefined>;
  /**
   * Gets a function that sends the unsent changes at once and resolves when
   * the server has them, for example before the phase changes (spec 004/R6).
   */
  syncRef?: { current?: () => Promise<void> };
}

type ElementNode = Node<BoardNodeData>;

/** The board sends its state this long after the last change (spec 004/R4). */
export const SYNC_DELAY_MS = 500;

const arrow = { type: MarkerType.ArrowClosed, width: 18, height: 18 } as const;

function ElementNodeView({ data, type, selected }: NodeProps<ElementNode>) {
  return (
    <div
      className={`w-36 rounded-md border bg-white px-3 py-2 text-center shadow-sm ${
        selected ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-slate-300'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !bg-slate-500" />
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{elementLabel(type)}</p>
      <p className="break-words text-sm text-slate-900">{nodeText(data)}</p>
      {type === SCREEN_TYPE && (
        <ol aria-label="Bloki" className="mt-1 space-y-1 text-left">
          {(data.blocks ?? []).map((block, index) => (
            <li key={index} className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs">
              <span className="font-medium text-slate-500">{blockLabel(block.kind)}</span>
              {block.text && <span className="block break-words text-slate-800">{block.text}</span>}
            </li>
          ))}
        </ol>
      )}
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !bg-indigo-600" />
    </div>
  );
}

/** Every element type of every palette uses the same node view. */
const nodeTypes: NodeTypes = Object.fromEntries(
  Object.values(palettes)
    .flat()
    .map((item) => [item.type, ElementNodeView]),
);

function toNodes(board: Board): ElementNode[] {
  return board.nodes.map((node: BoardNode) => ({ ...node, data: { ...node.data } }));
}

function toEdges(board: Board): Edge[] {
  return board.edges.map((edge: BoardEdge) => ({ ...edge, markerEnd: arrow }));
}

function edgeLabel(edge: Edge | undefined): string {
  return typeof edge?.label === 'string' ? edge.label : '';
}

/** What the edit field changes: a node text or screen title, an edge label, or one block of a screen. */
type Editing =
  | { kind: 'node' | 'edge'; id: string; value: string }
  | { kind: 'block'; id: string; index: number; value: string };

function editLabel(editing: Editing, screen: boolean): string {
  if (editing.kind === 'block') return 'Tekst bloku';
  if (editing.kind === 'edge') return 'Etykieta połączenia';
  return screen ? 'Tytuł ekranu' : 'Tekst elementu';
}

/**
 * The board of one phase, artboard "3. Sesja" (spec 004, "User interface"):
 * palette on the left, React Flow board, selection actions. The board sends
 * its full state 0.5 s after the last change, one update at a time, and
 * reloads from the server after STALE_BOARD_VERSION.
 */
export function BoardPanel({ phase, readOnly: readOnlyProp, send, reload, syncRef }: BoardPanelProps) {
  // Below 768 px the board is only for viewing (spec 004/R8).
  const phone = useMediaQuery(PHONE_QUERY);
  const readOnly = readOnlyProp || phone;
  const [nodes, setNodes] = useState<ElementNode[]>(() => toNodes(phase.board));
  const [edges, setEdges] = useState<Edge[]>(() => toEdges(phase.board));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [choosingBlock, setChoosingBlock] = useState(false);
  const [syncError, setSyncError] = useState(false);
  // Fit a loaded board once. An empty board keeps the default view, so new nodes appear top left.
  const [fitOnLoad] = useState(phase.board.nodes.length > 0);

  // Sync state lives in refs: it must not re-render the board.
  const latest = useRef({ nodes, edges });
  const version = useRef(phase.boardVersion);
  /** The board the server has, as wire JSON. */
  const serverBoard = useRef(JSON.stringify(toWireBoard(nodes, edges)));
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);
  /** The send in flight, or a resolved promise. It never rejects. */
  const pending = useRef<Promise<void>>(Promise.resolve());
  const unmounted = useRef(false);
  // Only the session state stops sending: a change made just before a phone layout still goes out.
  const readOnlyRef = useRef(readOnlyProp);
  const flushRef = useRef<() => void>(() => {});

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), SYNC_DELAY_MS);
  }, []);

  const replaceBoard = useCallback((board: Board, boardVersion: number) => {
    version.current = boardVersion;
    serverBoard.current = JSON.stringify(toWireBoard(board.nodes, board.edges));
    setNodes(toNodes(board));
    setEdges(toEdges(board));
    setEditing(null);
  }, []);

  const flush = useCallback(() => {
    if (inFlight.current || unmounted.current || readOnlyRef.current) return;
    const board = toWireBoard(latest.current.nodes, latest.current.edges);
    const json = JSON.stringify(board);
    if (json === serverBoard.current) return;
    const next = version.current + 1;
    inFlight.current = true;
    let sent = false;
    pending.current = send({ phaseId: phase.id, version: next, ...board })
      .then(() => {
        version.current = next;
        serverBoard.current = json;
        sent = true;
        setSyncError(false);
      })
      .catch(async (error: unknown) => {
        if (error instanceof SocketError && error.code === 'STALE_BOARD_VERSION') {
          // Another tab won (spec 004, "Edge cases"): the server's board replaces this one.
          const fresh = await reload().catch(() => undefined);
          if (fresh && !unmounted.current) replaceBoard(fresh.board, fresh.boardVersion);
          return;
        }
        // No retry loop: the next change of the user tries again.
        setSyncError(true);
      })
      .finally(() => {
        inFlight.current = false;
        // Changes made during a successful request go out now.
        const changed = JSON.stringify(toWireBoard(latest.current.nodes, latest.current.edges)) !== serverBoard.current;
        if (sent && changed && !unmounted.current) schedule();
      })
      .then(() => undefined);
  }, [phase.id, send, reload, replaceBoard, schedule]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    if (!syncRef) return;
    syncRef.current = async () => {
      // A send in flight ends first; then the changes made since go out without the delay.
      await pending.current;
      clearTimeout(timer.current);
      flushRef.current();
      await pending.current;
    };
    return () => {
      syncRef.current = undefined;
    };
  }, [syncRef]);

  useEffect(() => {
    latest.current = { nodes, edges };
    readOnlyRef.current = readOnlyProp;
    if (readOnlyProp) {
      clearTimeout(timer.current);
      return;
    }
    if (JSON.stringify(toWireBoard(nodes, edges)) !== serverBoard.current) schedule();
  }, [nodes, edges, readOnlyProp, schedule]);

  useEffect(() => {
    // A reload or close within the 0.5 s delay must not lose the last change (spec 004/R4, R7).
    // flush sends nothing when the server already has this board.
    const flushNow = () => {
      clearTimeout(timer.current);
      flushRef.current();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      clearTimeout(timer.current);
    };
  }, []);

  const selectedNode = nodes.find((node) => node.selected);
  const selectedEdge = selectedNode ? undefined : edges.find((edge) => edge.selected);
  const palette = palettes[phase.key] ?? [];
  const hasScreens = palette.some((item) => item.type === SCREEN_TYPE);
  const selectedScreen = selectedNode?.type === SCREEN_TYPE ? selectedNode : undefined;
  const canAddBlock = selectedScreen !== undefined && (selectedScreen.data.blocks ?? []).length < BOARD_LIMITS.blocks;

  const addNode = (type: string, label: string) => {
    setNodes((current) => [
      ...current.map((node) => ({ ...node, selected: false })),
      { id: newElementId('n'), type, position: freePosition(current, edges), data: newNodeData(type, label), selected: true },
    ]);
    setEdges((current) => current.map((edge) => ({ ...edge, selected: false })));
  };

  /** Changes the blocks of one screen. */
  const updateBlocks = (id: string, change: (blocks: ScreenBlock[]) => ScreenBlock[]) => {
    setNodes((current) =>
      current.map((node) => (node.id === id ? { ...node, data: { ...node.data, blocks: change(node.data.blocks ?? []) } } : node)),
    );
  };

  /** "Blok": adds a block of the chosen kind at the end of the selected screen (spec 004, "User interface"). */
  const addBlock = (kind: BlockKind, label: string) => {
    if (selectedScreen && canAddBlock) updateBlocks(selectedScreen.id, (blocks) => [...blocks, { kind, text: label }]);
    setChoosingBlock(false);
  };

  const onConnect = (connection: Connection) => {
    if (edges.length >= BOARD_LIMITS.edges) return;
    setNodes((current) => current.map((node) => ({ ...node, selected: false })));
    setEdges((current) =>
      addEdge<Edge>(
        { ...connection, id: newElementId('e'), markerEnd: arrow, selected: true },
        current.map((edge) => ({ ...edge, selected: false })),
      ),
    );
  };

  const startEditing = (kind: 'node' | 'edge', id: string) => {
    const node = nodes.find((candidate) => candidate.id === id);
    const value = kind === 'node' ? (node ? nodeText(node.data) : '') : edgeLabel(edges.find((edge) => edge.id === id));
    // A double click may come before the selection: the edited element is the selected one.
    setNodes((current) => current.map((node) => ({ ...node, selected: kind === 'node' && node.id === id })));
    setEdges((current) => current.map((edge) => ({ ...edge, selected: kind === 'edge' && edge.id === id })));
    setEditing({ kind, id, value });
  };

  const saveEditing = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const value = editing.value.slice(0, BOARD_LIMITS.text);
    if (editing.kind === 'block') {
      const { index } = editing;
      updateBlocks(editing.id, (blocks) => blocks.map((block, at) => (at === index ? { ...block, text: value } : block)));
    } else if (editing.kind === 'node') {
      setNodes((current) =>
        current.map((node) =>
          node.id !== editing.id
            ? node
            : { ...node, data: node.type === SCREEN_TYPE ? { ...node.data, title: value } : { text: value } },
        ),
      );
    } else {
      setEdges((current) =>
        current.map((edge) => (edge.id === editing.id ? { ...edge, label: value.trim() === '' ? undefined : value } : edge)),
      );
    }
    setEditing(null);
  };

  /** Removes every selected element and the connections of removed nodes, like the Delete key. */
  const removeSelected = () => {
    const removed = new Set(nodes.filter((node) => node.selected).map((node) => node.id));
    setNodes((current) => current.filter((node) => !removed.has(node.id)));
    setEdges((current) =>
      current.filter((edge) => !edge.selected && !removed.has(edge.source) && !removed.has(edge.target)),
    );
    setEditing(null);
  };

  const selectedName = selectedNode
    ? `${elementLabel(selectedNode.type ?? '')}: ${nodeText(selectedNode.data) || '(bez tekstu)'}`
    : selectedEdge
      ? `Połączenie${edgeLabel(selectedEdge) ? `: ${edgeLabel(selectedEdge)}` : ''}`
      : '';

  return (
    <section aria-labelledby="board-title" className="flex min-h-0 flex-col rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 id="board-title" className="font-semibold">
          Tablica · {phase.name}
        </h2>
        {!readOnly && <p className="text-sm text-slate-500">Strzałki rysujesz od kropki do kropki.</p>}
        {phone && !readOnlyProp && <p className="text-sm text-slate-500">Na telefonie tablica jest tylko do podglądu.</p>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {!readOnly && (
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:w-36 sm:border-b-0 sm:border-r">
            <ul aria-label="Paleta" className="flex flex-wrap gap-2 sm:flex-col sm:flex-nowrap">
              {palette.map((item) => (
                <li key={item.type}>
                  <button
                    type="button"
                    disabled={nodes.length >= BOARD_LIMITS.nodes}
                    onClick={() => addNode(item.type, item.label)}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-left text-sm hover:border-indigo-500 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
              {hasScreens && (
                <li>
                  <button
                    type="button"
                    disabled={!canAddBlock}
                    aria-expanded={choosingBlock && canAddBlock}
                    title={canAddBlock ? undefined : 'Zaznacz ekran, żeby dodać blok (najwyżej 8).'}
                    onClick={() => setChoosingBlock((open) => !open)}
                    className="w-full rounded-md border border-dashed border-slate-400 px-3 py-1.5 text-left text-sm hover:border-indigo-500 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    Blok
                  </button>
                </li>
              )}
            </ul>
            {choosingBlock && canAddBlock && (
              <ul aria-label="Rodzaj bloku" className="flex flex-wrap gap-1 sm:flex-col">
                {BLOCK_KINDS.map((item) => (
                  <li key={item.kind}>
                    <button
                      type="button"
                      onClick={() => addBlock(item.kind, item.label)}
                      className="w-full rounded-md bg-slate-100 px-2 py-1 text-left text-xs hover:bg-indigo-100"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="relative min-h-[24rem] flex-1 lg:min-h-[28rem]">
          {/* React Flow takes 100% of its parent. A percentage height of a flex item in a column
              resolves to 0, so React Flow fills this absolute box instead. */}
          <div className="absolute inset-0">
            <ReactFlow<ElementNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              // The app has no dark mode; without this React Flow turns the board black in a dark system theme.
              forceColorMode="light"
              onNodesChange={(changes) => setNodes((current) => changes.applyTo(current))}
              onEdgesChange={(changes) => setEdges((current) => changes.applyTo(current))}
              onConnect={onConnect}
              onNodeDoubleClick={(_event, node) => !readOnly && startEditing('node', node.id)}
              onEdgeDoubleClick={(_event, edge) => !readOnly && startEditing('edge', edge.id)}
              nodesDraggable={!readOnly}
              nodesConnectable={!readOnly}
              elementsSelectable={!readOnly}
              deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
              zoomOnDoubleClick={false}
              fitView={fitOnLoad}
              fitViewOptions={{ maxZoom: 1 }}
              proOptions={{ hideAttribution: true }}
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
          {nodes.length === 0 && (
            <p className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-slate-500">
              {readOnly ? 'Pusta tablica.' : 'Pusta tablica. Kliknij element w palecie, żeby go dodać.'}
            </p>
          )}
        </div>
      </div>
      {!readOnly && (selectedNode ?? selectedEdge) && (
        <div role="region" aria-label="Zaznaczono" className="border-t border-slate-200 px-4 py-3 text-sm">
          {editing ? (
            <form onSubmit={saveEditing} className="flex flex-wrap items-center gap-2">
              <label htmlFor="board-edit" className="sr-only">
                {editLabel(editing, selectedScreen !== undefined)}
              </label>
              <input
                id="board-edit"
                autoFocus
                value={editing.value}
                maxLength={BOARD_LIMITS.text}
                onChange={(event) => setEditing({ ...editing, value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setEditing(null);
                }}
                className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 focus:border-indigo-500 focus:outline-none"
              />
              <button type="submit" className="rounded-md bg-indigo-600 px-3 py-1 font-medium text-white hover:bg-indigo-700">
                Zapisz
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-100"
              >
                Anuluj
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Zaznaczono</span>
              <span className="min-w-0 flex-1 truncate text-slate-600">{selectedName}</span>
              <button
                type="button"
                onClick={() =>
                  selectedNode ? startEditing('node', selectedNode.id) : selectedEdge && startEditing('edge', selectedEdge.id)
                }
                className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-100"
              >
                Edytuj
              </button>
              <button
                type="button"
                onClick={removeSelected}
                className="rounded-md border border-red-300 px-3 py-1 text-red-700 hover:bg-red-50"
              >
                Usuń
              </button>
            </div>
          )}
          {selectedScreen && (
            <ol aria-label="Bloki ekranu" className="mt-2 space-y-1">
              {(selectedScreen.data.blocks ?? []).map((block, index) => (
                <li key={index} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-slate-600">
                    {index + 1}. {blockLabel(block.kind)}
                    {block.text ? `: ${block.text}` : ''}
                  </span>
                  <button
                    type="button"
                    aria-label={`Edytuj blok ${index + 1}`}
                    onClick={() => setEditing({ kind: 'block', id: selectedScreen.id, index, value: block.text })}
                    className="rounded-md border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100"
                  >
                    Edytuj
                  </button>
                  <button
                    type="button"
                    aria-label={`Usuń blok ${index + 1}`}
                    onClick={() => {
                      updateBlocks(selectedScreen.id, (blocks) => blocks.filter((_, at) => at !== index));
                      setEditing(null);
                    }}
                    className="rounded-md border border-red-300 px-2 py-0.5 text-xs text-red-700 hover:bg-red-50"
                  >
                    Usuń
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {syncError && (
        <p role="alert" className="border-t border-slate-200 px-4 py-2 text-sm text-red-700">
          Nie udało się zapisać tablicy. Spróbuję ponownie po następnej zmianie.
        </p>
      )}
    </section>
  );
}

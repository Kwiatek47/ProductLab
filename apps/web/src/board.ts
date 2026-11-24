/**
 * The board of one phase in the format of `board:update` and the session
 * state (docs/api.md, spec 004/R2). React Flow nodes and edges carry more
 * fields; `toWireBoard` keeps only these.
 */
export interface BoardNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: { text: string };
}

export interface BoardEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface Board {
  nodes: BoardNode[];
  edges: BoardEdge[];
}

/** Limits of spec 004/R5. The server checks them too. */
export const BOARD_LIMITS = { nodes: 100, edges: 200, text: 200 } as const;

export interface PaletteItem {
  type: string;
  /** Polish label shown in the palette and on the node. */
  label: string;
}

/** Palettes per phase key (product.md, "Boards"). T14 adds the Product sense and UI palettes. */
export const palettes: Record<string, PaletteItem[]> = {
  system_design: [
    { type: 'client', label: 'Klient' },
    { type: 'service', label: 'Serwis' },
    { type: 'db', label: 'Baza danych' },
    { type: 'cache', label: 'Cache' },
    { type: 'queue', label: 'Kolejka' },
  ],
};

/** Polish label of an element type. Types are unique across the palettes. */
export function elementLabel(type: string): string {
  return Object.values(palettes).flat().find((item) => item.type === type)?.label ?? type;
}

/** Keeps only the fields of the contract, so unknown fields never reach the server. */
export function toWireBoard(
  nodes: readonly { id: string; type?: string; position: { x: number; y: number }; data: { text: string } }[],
  edges: readonly { id: string; source: string; target: string; label?: unknown }[],
): Board {
  return {
    nodes: nodes.map((node) => ({
      id: node.id,
      type: node.type ?? '',
      position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
      data: { text: node.data.text },
    })),
    edges: edges.map((edge) =>
      typeof edge.label === 'string' && edge.label !== ''
        ? { id: edge.id, source: edge.source, target: edge.target, label: edge.label }
        : { id: edge.id, source: edge.source, target: edge.target },
    ),
  };
}

const cell = { width: 200, height: 120, columns: 4, x: 40, y: 40 };

/** The first grid cell without a node near it: "a node in a free place" (spec 004, "User interface"). */
export function freePosition(nodes: readonly { position: { x: number; y: number } }[]): { x: number; y: number } {
  for (let index = 0; ; index += 1) {
    const x = cell.x + (index % cell.columns) * cell.width;
    const y = cell.y + Math.floor(index / cell.columns) * cell.height;
    const taken = nodes.some(
      (node) => Math.abs(node.position.x - x) < cell.width * 0.6 && Math.abs(node.position.y - y) < cell.height * 0.6,
    );
    if (!taken) return { x, y };
  }
}

/** A new element id. Not crypto.randomUUID: it needs HTTPS outside localhost. */
export function newElementId(prefix: 'n' | 'e'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

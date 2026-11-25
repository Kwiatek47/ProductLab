/** The element type of a UI screen. It has a title and blocks instead of a text (product.md, "Boards"). */
export const SCREEN_TYPE = 'screen';

/** Kinds of blocks inside a UI screen, with their Polish labels (product.md, "Boards"). */
export const BLOCK_KINDS = [
  { kind: 'map', label: 'Mapa' },
  { kind: 'legend', label: 'Legenda' },
  { kind: 'button', label: 'Przycisk' },
  { kind: 'text', label: 'Tekst' },
  { kind: 'list', label: 'Lista' },
] as const;

export type BlockKind = (typeof BLOCK_KINDS)[number]['kind'];

/** One block of a UI screen. The blocks of a screen are ordered. */
export interface ScreenBlock {
  kind: BlockKind;
  text: string;
}

/**
 * `text` for a card, or `title` and `blocks` for a UI screen (spec 004/R2).
 * A type alias, not an interface: React Flow needs node data that fits `Record<string, unknown>`.
 */
export type BoardNodeData = {
  text?: string;
  title?: string;
  blocks?: ScreenBlock[];
};

/**
 * The board of one phase in the format of `board:update` and the session
 * state (docs/api.md, spec 004/R2). React Flow nodes and edges carry more
 * fields; `toWireBoard` keeps only these.
 */
export interface BoardNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: BoardNodeData;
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
export const BOARD_LIMITS = { nodes: 100, edges: 200, text: 200, blocks: 8 } as const;

export interface PaletteItem {
  type: string;
  /** Polish label shown in the palette and on the node. */
  label: string;
}

/** Palettes per phase key (product.md, "Boards"). */
export const palettes: Record<string, PaletteItem[]> = {
  product_sense: [
    { type: 'user', label: 'Użytkownik' },
    { type: 'problem', label: 'Problem' },
    { type: 'goal', label: 'Cel' },
    { type: 'metric', label: 'Metryka' },
    { type: 'feature', label: 'Funkcja' },
  ],
  ui: [{ type: SCREEN_TYPE, label: 'Ekran' }],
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

/** Polish label of a block kind. */
export function blockLabel(kind: string): string {
  return BLOCK_KINDS.find((item) => item.kind === kind)?.label ?? kind;
}

/** The main text of a node: the text of a card or the title of a screen. */
export function nodeText(data: BoardNodeData): string {
  return data.text ?? data.title ?? '';
}

/** The fields of a new element: a screen starts with its label as the title and no blocks. */
export function newNodeData(type: string, label: string): BoardNodeData {
  return type === SCREEN_TYPE ? { title: label, blocks: [] } : { text: label };
}

/** Keeps only the fields of the contract, so unknown fields never reach the server. */
export function toWireBoard(
  nodes: readonly { id: string; type?: string; position: { x: number; y: number }; data: BoardNodeData }[],
  edges: readonly { id: string; source: string; target: string; label?: unknown }[],
): Board {
  return {
    nodes: nodes.map((node) => ({
      id: node.id,
      type: node.type ?? '',
      position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
      data: wireData(node.type ?? '', node.data),
    })),
    edges: edges.map((edge) =>
      typeof edge.label === 'string' && edge.label !== ''
        ? { id: edge.id, source: edge.source, target: edge.target, label: edge.label }
        : { id: edge.id, source: edge.source, target: edge.target },
    ),
  };
}

function wireData(type: string, data: BoardNodeData): BoardNodeData {
  if (type === SCREEN_TYPE) {
    return {
      title: data.title ?? '',
      blocks: (data.blocks ?? []).map((block) => ({ kind: block.kind, text: block.text })),
    };
  }
  return { text: data.text ?? '' };
}

/** The box of a card on the board (`w-36` in BoardPanel), used until React Flow has measured it. */
export const NODE_SIZE = { width: 144, height: 64 } as const;

/** Free space kept around a new element, so an edge label fits between neighbours. */
const GAP = 48;
/** Grid of places for new elements: columns are one element width plus 2 gaps apart. */
const cell = { width: NODE_SIZE.width + 2 * GAP, height: NODE_SIZE.height + GAP, columns: 4, x: 40, y: 40 };

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PlacedNode {
  id?: string;
  position: { x: number; y: number };
  /** Set by React Flow after the node was rendered. */
  measured?: { width?: number; height?: number };
}

function nodeBox(node: PlacedNode): Box {
  return {
    ...node.position,
    width: node.measured?.width ?? NODE_SIZE.width,
    height: node.measured?.height ?? NODE_SIZE.height,
  };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Whether the segment from `a` to `b` passes through the box (Liang-Barsky clipping). */
function segmentCrosses(a: { x: number; y: number }, b: { x: number; y: number }, box: Box): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let leave = 1;
  const sides: [number, number][] = [
    [-dx, a.x - box.x],
    [dx, box.x + box.width - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.height - a.y],
  ];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) enter = Math.max(enter, t);
      else leave = Math.min(leave, t);
    }
  }
  return enter <= leave;
}

function centre(box: Box): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The first grid place where a new element covers no element and no edge,
 * with a gap around it: "a node in a free place" (spec 004, "User interface").
 * An edge is the straight line between the centres of its elements.
 */
export function freePosition(
  nodes: readonly PlacedNode[],
  edges: readonly { source: string; target: string }[],
): { x: number; y: number } {
  const boxes = nodes.map(nodeBox);
  const byId = new Map(nodes.flatMap((node, index) => (node.id ? [[node.id, boxes[index] as Box] as const] : [])));
  const lines = edges.flatMap((edge) => {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    return source && target ? [[centre(source), centre(target)] as const] : [];
  });
  for (let index = 0; ; index += 1) {
    const x = cell.x + (index % cell.columns) * cell.width;
    const y = cell.y + Math.floor(index / cell.columns) * cell.height;
    const around = { x: x - GAP, y: y - GAP, width: NODE_SIZE.width + 2 * GAP, height: NODE_SIZE.height + 2 * GAP };
    const taken =
      boxes.some((box) => overlaps(around, box)) || lines.some(([from, to]) => segmentCrosses(from, to, around));
    if (!taken) return { x, y };
  }
}

/** A new element id. Not crypto.randomUUID: it needs HTTPS outside localhost. */
export function newElementId(prefix: 'n' | 'e'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

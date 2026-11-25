import type { PaletteElement } from '../catalog/definitions';

/** The element type of a UI screen (product.md, "Boards"). It has a title and blocks instead of a text. */
export const SCREEN_TYPE = 'screen';

/** Kinds of blocks inside a UI screen (product.md, "Boards"). */
export const BLOCK_KINDS = ['map', 'legend', 'button', 'text', 'list'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** One block of a UI screen. The blocks of a screen are ordered. */
export interface ScreenBlock {
  kind: BlockKind;
  text: string;
}

/**
 * Fields of a node (spec 004/R2): `text` for a card, or `title` and
 * `blocks` for a UI screen. `boardProblems` checks which fields a type has.
 */
export interface BoardNodeData {
  text?: string;
  title?: string;
  blocks?: ScreenBlock[];
}

/**
 * The board of one phase (spec 004/R1, R2): React Flow nodes and edges as
 * one JSON document. This is the wire format of `board:update` and the
 * format stored in Redis and in `SessionPhase.board`.
 */
export interface BoardNode {
  id: string;
  /** A type from the palette of the phase. */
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

/** Limits of spec 004/R5. */
export const BOARD_LIMITS = { nodes: 100, edges: 200, text: 200, id: 100, blocks: 8 } as const;

export const EMPTY_BOARD: Board = { nodes: [], edges: [] };

/** The main text of a node: the text of a card or the title of a screen. */
export function nodeText(node: BoardNode): string {
  return node.data.text ?? node.data.title ?? '';
}

/**
 * The rules of spec 004/R5 that need the phase: node types from the palette,
 * the fields of each type, at most 8 blocks per screen, edges between
 * existing nodes, unique ids. The shape and the other limits are checked
 * before (BoardUpdateDto). Returns one line per problem.
 */
export function boardProblems(board: Board, palette: readonly PaletteElement[]): string[] {
  const problems: string[] = [];
  const types = new Set(palette.map((element) => element.type));
  const nodeIds = new Set<string>();
  board.nodes.forEach((node, index) => {
    if (!types.has(node.type)) problems.push(`nodes[${index}].type is not in the palette of the phase`);
    else problems.push(...dataProblems(node, `nodes[${index}].data`));
    if (nodeIds.has(node.id)) problems.push(`nodes[${index}].id is repeated`);
    nodeIds.add(node.id);
  });
  const edgeIds = new Set<string>();
  board.edges.forEach((edge, index) => {
    if (!nodeIds.has(edge.source)) problems.push(`edges[${index}].source is not a node of the board`);
    if (!nodeIds.has(edge.target)) problems.push(`edges[${index}].target is not a node of the board`);
    if (edgeIds.has(edge.id)) problems.push(`edges[${index}].id is repeated`);
    edgeIds.add(edge.id);
  });
  return problems;
}

/** A screen has a title and blocks; every other element has a text. */
function dataProblems(node: BoardNode, path: string): string[] {
  const { text, title, blocks } = node.data;
  if (node.type === SCREEN_TYPE) {
    if (title === undefined || blocks === undefined || text !== undefined) {
      return [`${path} must have title and blocks, and no text, for a screen`];
    }
    return blocks.length > BOARD_LIMITS.blocks ? [`${path}.blocks must have at most ${BOARD_LIMITS.blocks} blocks`] : [];
  }
  return text === undefined || title !== undefined || blocks !== undefined
    ? [`${path} must have text, and no title or blocks`]
    : [];
}

/** True when two boards differ at most in positions: moving is not a change (spec 005/R5). */
export function sameContent(a: Board, b: Board): boolean {
  return contentKey(a) === contentKey(b);
}

function contentKey(board: Board): string {
  return JSON.stringify({
    nodes: board.nodes.map((node) => [
      node.id,
      node.type,
      node.data.text ?? null,
      node.data.title ?? null,
      (node.data.blocks ?? []).map((block) => [block.kind, block.text]),
    ]),
    edges: board.edges.map((edge) => [edge.id, edge.source, edge.target, edge.label ?? '']),
  });
}

import type { PaletteElement } from '../catalog/definitions';

/**
 * The board of one phase (spec 004/R1, R2): React Flow nodes and edges as
 * one JSON document. This is the wire format of `board:update` and the
 * format stored in Redis and in `SessionPhase.board`.
 * T14 adds the UI screen fields (`title`, `blocks`).
 */
export interface BoardNode {
  id: string;
  /** A type from the palette of the phase. */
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

/** Limits of spec 004/R5. */
export const BOARD_LIMITS = { nodes: 100, edges: 200, text: 200, id: 100 } as const;

export const EMPTY_BOARD: Board = { nodes: [], edges: [] };

/**
 * The rules of spec 004/R5 that need the phase: node types from the palette,
 * edges between existing nodes, unique ids. The shape and the limits are
 * checked before (BoardUpdateDto). Returns one line per problem.
 */
export function boardProblems(board: Board, palette: readonly PaletteElement[]): string[] {
  const problems: string[] = [];
  const types = new Set(palette.map((element) => element.type));
  const nodeIds = new Set<string>();
  board.nodes.forEach((node, index) => {
    if (!types.has(node.type)) problems.push(`nodes[${index}].type is not in the palette of the phase`);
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

/** True when two boards differ at most in positions: moving is not a change (spec 005/R5). */
export function sameContent(a: Board, b: Board): boolean {
  return contentKey(a) === contentKey(b);
}

function contentKey(board: Board): string {
  return JSON.stringify({
    nodes: board.nodes.map((node) => [node.id, node.type, node.data.text]),
    edges: board.edges.map((edge) => [edge.id, edge.source, edge.target, edge.label ?? '']),
  });
}

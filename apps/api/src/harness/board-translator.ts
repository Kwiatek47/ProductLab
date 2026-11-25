import { type Board, type BoardEdge, type BoardNode, nodeText, SCREEN_TYPE, type ScreenBlock } from '../sessions/board';

/**
 * Board translator (spec 005/R5, architecture.md "Agent harness"): turns a
 * board into short text for the interviewer. Elements by type, connections
 * with labels, unconnected elements, and the changes since the last agent
 * turn. Moving an element is not a change. Pure code, no AI.
 */
export function describeBoard(board: Board, previous: Board): string {
  const changes = boardChanges(board, previous);
  const changeText =
    changes.length === 0
      ? 'Changes since your last turn: none.'
      : ['Changes since your last turn:', ...changes.map((change) => `- ${change}`)].join('\n');
  return [describeBoardContent(board), changeText].join('\n');
}

/**
 * The board without a change list: elements by type, connections with
 * labels and unconnected elements. The evaluator reads final boards this way (spec 007/R2).
 */
export function describeBoardContent(board: Board): string {
  if (board.nodes.length === 0) return 'The board is empty.';

  const names = namesOf(board);
  const byType = new Map<string, string[]>();
  for (const node of board.nodes) {
    byType.set(node.type, [...(byType.get(node.type) ?? []), names.get(node.id) ?? '']);
  }
  const elements = [...byType].map(([type, list]) => `- ${type}: ${list.join(', ')}`);

  const connections =
    board.edges.length === 0
      ? ['Connections: none.']
      : ['Connections:', ...board.edges.map((edge) => `- ${connectionText(edge, names)}`)];

  const connected = new Set(board.edges.flatMap((edge) => [edge.source, edge.target]));
  const unconnected = board.nodes.filter((node) => !connected.has(node.id)).map((node) => names.get(node.id));
  const unconnectedText = unconnected.length === 0 ? [] : [`Unconnected elements: ${unconnected.join(', ')}`];

  const screens = board.nodes.filter((node) => node.type === SCREEN_TYPE);
  const screenText =
    screens.length === 0
      ? []
      : ['Screens and their blocks:', ...screens.map((node) => `- ${names.get(node.id)}: ${blocksText(node.data.blocks)}`)];

  return [
    `Board (${board.nodes.length} elements, ${board.edges.length} connections):`,
    'Elements by type:',
    ...elements,
    ...screenText,
    ...connections,
    ...unconnectedText,
  ].join('\n');
}

/** One line per change from `previous` to `board`. Positions are ignored. */
export function boardChanges(board: Board, previous: Board): string[] {
  const names = namesOf(board);
  const previousNames = namesOf(previous);
  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  const previousNodes = new Map(previous.nodes.map((node) => [node.id, node]));
  const edges = new Map(board.edges.map((edge) => [edge.id, edge]));
  const previousEdges = new Map(previous.edges.map((edge) => [edge.id, edge]));

  const added = board.nodes
    .filter((node) => !previousNodes.has(node.id))
    .map((node) => `added ${node.type} ${names.get(node.id)}`);
  const removed = previous.nodes
    .filter((node) => !nodes.has(node.id))
    .map((node) => `removed ${node.type} ${previousNames.get(node.id)}`);
  const renamed = board.nodes.flatMap((node) => {
    const before = previousNodes.get(node.id);
    return before && cleanText(nodeText(before)) !== cleanText(nodeText(node))
      ? [`changed text of ${node.type} ${previousNames.get(node.id)} to ${names.get(node.id)}`]
      : [];
  });
  const reblocked = board.nodes.flatMap((node) => {
    const before = previousNodes.get(node.id);
    if (!before || node.type !== SCREEN_TYPE) return [];
    const blocks = blocksText(node.data.blocks);
    return blocksText(before.data.blocks) === blocks ? [] : [`changed blocks of screen ${names.get(node.id)} to: ${blocks}`];
  });
  const addedEdges = board.edges
    .filter((edge) => !previousEdges.has(edge.id))
    .map((edge) => `added connection ${connectionText(edge, names)}`);
  const removedEdges = previous.edges
    .filter((edge) => !edges.has(edge.id))
    .map((edge) => `removed connection ${connectionText(edge, previousNames)}`);
  const relabelled = board.edges.flatMap((edge) => {
    const before = previousEdges.get(edge.id);
    if (!before || cleanText(before.label ?? '') === cleanText(edge.label ?? '')) return [];
    const route = `${names.get(edge.source)} -> ${names.get(edge.target)}`;
    return [`changed label of connection ${route} from ${labelText(before)} to ${labelText(edge)}`];
  });
  return [...added, ...removed, ...renamed, ...reblocked, ...addedEdges, ...removedEdges, ...relabelled];
}

/** The quoted text of each node, or its type when it has no text. */
function namesOf(board: Board): Map<string, string> {
  return new Map(board.nodes.map((node) => [node.id, nodeName(node)]));
}

function nodeName(node: BoardNode): string {
  const text = cleanText(nodeText(node));
  return text ? JSON.stringify(text) : `(${node.type} without text)`;
}

/** The blocks of a screen in order: kind and quoted text, or the kind alone. */
function blocksText(blocks: readonly ScreenBlock[] | undefined): string {
  if (!blocks || blocks.length === 0) return 'no blocks';
  return blocks
    .map((block) => {
      const text = cleanText(block.text);
      return text ? `${block.kind} ${JSON.stringify(text)}` : block.kind;
    })
    .join(', ');
}

function connectionText(edge: BoardEdge, names: Map<string, string>): string {
  const label = cleanText(edge.label ?? '');
  const route = `${names.get(edge.source) ?? '(missing)'} -> ${names.get(edge.target) ?? '(missing)'}`;
  return label ? `${route} (${label})` : route;
}

function labelText(edge: BoardEdge): string {
  const label = cleanText(edge.label ?? '');
  return label ? JSON.stringify(label) : 'none';
}

/** One line: the model gets no line breaks or extra spaces from the user's text. */
function cleanText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

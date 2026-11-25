import { freePosition, NODE_SIZE, type BoardEdge, type BoardNode } from './board';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function box(node: { position: { x: number; y: number } }): Box {
  return { ...node.position, ...NODE_SIZE };
}

function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Distance between two boxes along the axis where they are apart (0 when they overlap). */
function gap(a: Box, b: Box): number {
  const dx = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), 0);
  const dy = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height), 0);
  return Math.max(dx, dy);
}

function center(item: Box): { x: number; y: number } {
  return { x: item.x + item.width / 2, y: item.y + item.height / 2 };
}

/** Checks points along the straight line between the centres of two boxes. */
function lineCrosses(from: Box, to: Box, other: Box): boolean {
  const a = center(from);
  const b = center(to);
  for (let step = 0; step <= 400; step += 1) {
    const x = a.x + ((b.x - a.x) * step) / 400;
    const y = a.y + ((b.y - a.y) * step) / 400;
    if (x > other.x && x < other.x + other.width && y > other.y && y < other.y + other.height) return true;
  }
  return false;
}

/** Adds `count` elements one after another, like palette clicks. */
function addElements(nodes: BoardNode[], edges: BoardEdge[], count: number): BoardNode[] {
  const all = [...nodes];
  for (let index = 0; index < count; index += 1) {
    all.push({ id: `new-${index}`, type: 'service', position: freePosition(all, edges), data: { text: 'Serwis' } });
  }
  return all.slice(nodes.length);
}

describe('freePosition (spec 004, "User interface")', () => {
  it('B3: 6 new elements cover no element and not the line between 2 joined elements', () => {
    const joined: BoardNode[] = [
      { id: 'n1', type: 'client', position: { x: 40, y: 40 }, data: { text: 'Aplikacja' } },
      { id: 'n2', type: 'service', position: { x: 520, y: 160 }, data: { text: 'API' } },
    ];
    const edges: BoardEdge[] = [{ id: 'e1', source: 'n1', target: 'n2', label: 'HTTPS' }];

    const added = addElements(joined, edges, 6);

    const boxes = [...joined, ...added].map(box);
    boxes.forEach((first, index) =>
      boxes.slice(index + 1).forEach((second) => expect(overlap(first, second)).toBe(false)),
    );
    const [from, to] = joined.map(box) as [Box, Box];
    added.map(box).forEach((item) => expect(lineCrosses(from, to, item)).toBe(false));
  });

  it('does not cover an element placed between the grid places', () => {
    const nodes: BoardNode[] = [{ id: 'n1', type: 'client', position: { x: 100, y: 50 }, data: { text: 'Aplikacja' } }];

    const added = addElements(nodes, [], 3);

    added.map(box).forEach((item) => expect(overlap(item, box(nodes[0] as BoardNode))).toBe(false));
  });

  it('leaves room for an edge label between neighbours', () => {
    const added = addElements([], [], 6);

    const boxes = added.map(box);
    boxes.forEach((first, index) =>
      boxes.slice(index + 1).forEach((second) => expect(gap(first, second)).toBeGreaterThanOrEqual(48)),
    );
    // Columns are at least one element width plus a gap apart.
    expect((added[1]?.position.x ?? 0) - (added[0]?.position.x ?? 0)).toBeGreaterThanOrEqual(NODE_SIZE.width + 48);
  });

  it('uses the measured size of an element when React Flow has it', () => {
    // A screen with long blocks is wider and taller than a card.
    const large = { position: { x: 40, y: 40 }, measured: { width: 400, height: 400 } };

    const position = freePosition([large], []);

    expect(overlap({ ...position, ...NODE_SIZE }, { x: 40, y: 40, width: 400, height: 400 })).toBe(false);
  });
});

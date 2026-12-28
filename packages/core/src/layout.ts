/** Deterministic left-to-right layered layout for one graph scope. */
export interface LayoutNode { id: string; width: number; height: number }
export interface LayoutEdge { source: string; target: string }
export interface LayoutOptions { columnGap?: number; rowGap?: number; maxRows?: number; origin?: { x: number; y: number } }

/**
 * Consumers sit left of what they depend on, so wires read left to right.
 * Cycles are tolerated: edges that close a cycle do not influence layering. Very deep graphs are
 * folded into a bounded number of columns.
 * Identical input always gives identical output; callers decide when to apply it.
 */
export function layeredLayout(
  nodes: LayoutNode[], edges: LayoutEdge[], options: LayoutOptions = {}
): Map<string, { x: number; y: number }> {
  const { columnGap = 84, rowGap = 36, maxRows = 7, origin = { x: 60, y: 60 } } = options;
  const byId = new Map([...nodes].sort((a, b) => a.id.localeCompare(b.id)).map(node => [node.id, node]));
  const out = new Map<string, string[]>([...byId.keys()].map(id => [id, []]));
  const incoming = new Map<string, string[]>([...byId.keys()].map(id => [id, []]));
  // Sorting comes last: a caller may pass every edge of a project for a scope of ten nodes.
  const inside = edges.filter(({ source, target }) => source !== target && byId.has(source) && byId.has(target));
  const seen = new Set<string>();
  for (const { source, target } of inside.sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target))) {
    const key = JSON.stringify([source, target]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.get(source)!.push(target);
    incoming.get(target)!.push(source);
  }

  // Greedy ordering (Eades, Lin, Smyth): sources first, sinks last, and in a cycle the node that
  // relies on most and is relied on least goes first. Widely used parts therefore end on the right.
  const outCount = new Map([...byId.keys()].map(id => [id, out.get(id)!.length]));
  const inCount = new Map([...byId.keys()].map(id => [id, incoming.get(id)!.length]));
  const remaining = new Set(byId.keys());
  const head: string[] = [];
  const tail: string[] = [];
  const take = (id: string, list: string[]) => {
    remaining.delete(id);
    list.push(id);
    for (const target of out.get(id)!) inCount.set(target, inCount.get(target)! - 1);
    for (const source of incoming.get(id)!) outCount.set(source, outCount.get(source)! - 1);
  };
  while (remaining.size) {
    let found = true;
    while (found) {
      found = false;
      for (const id of [...remaining]) if (outCount.get(id) === 0) { take(id, tail); found = true; }
      for (const id of [...remaining]) if (inCount.get(id) === 0) { take(id, head); found = true; }
    }
    let best: string | undefined;
    for (const id of remaining) if (best === undefined || outCount.get(id)! - inCount.get(id)! > outCount.get(best)! - inCount.get(best)!) best = id;
    if (best !== undefined) take(best, head);
  }
  const sequence = [...head, ...tail.reverse()];
  const order = new Map(sequence.map((id, position) => [id, position]));
  const layer = new Map<string, number>();
  for (const id of sequence) {
    const value = layer.get(id) ?? 0;
    layer.set(id, value);
    for (const target of out.get(id)!) if (order.get(target)! > order.get(id)!) layer.set(target, Math.max(layer.get(target) ?? 0, value + 1));
  }

  // Long chains and heavily circular graphs would become an unreadable strip, so neighbouring layers share columns.
  const depth = Math.max(0, ...layer.values()) + 1;
  const widest = Math.max(8, Math.ceil(Math.sqrt(byId.size) * 1.3));
  if (depth > widest) for (const [id, value] of layer) layer.set(id, Math.floor(value * widest / depth));

  const linked = [...byId.keys()].filter(id => out.get(id)!.length || incoming.get(id)!.length);
  const isolated = [...byId.keys()].filter(id => !out.get(id)!.length && !incoming.get(id)!.length);
  const columns: string[][] = [];
  for (const id of linked) (columns[layer.get(id)!] ??= []).push(id);

  // Barycentre sweeps reduce crossings between neighbouring columns.
  const rank = new Map<string, number>();
  const rerank = (column: string[]) => column.forEach((id, index) => rank.set(id, index / Math.max(1, column.length)));
  columns.forEach(rerank);
  const mean = (ids: string[]) => ids.length ? ids.reduce((sum, id) => sum + rank.get(id)!, 0) / ids.length : 0.5;
  for (let sweep = 0; sweep < 6; sweep += 1) {
    const neighbours = sweep % 2 ? out : incoming;
    for (const column of sweep % 2 ? [...columns].reverse() : columns) {
      const weight = new Map(column.map(id => [id, mean(neighbours.get(id)!)]));
      column.sort((a, b) => weight.get(a)! - weight.get(b)! || a.localeCompare(b));
      rerank(column);
    }
  }

  const positions = new Map<string, { x: number; y: number }>();
  const tracks = columns.flatMap(column => {
    const parts: string[][] = [];
    for (let index = 0; index < column.length; index += maxRows) parts.push(column.slice(index, index + maxRows));
    return parts;
  });
  const heightOf = (ids: string[]) => ids.reduce((sum, id) => sum + byId.get(id)!.height + rowGap, -rowGap);
  const tallest = Math.max(0, ...tracks.map(heightOf));
  let x = origin.x;
  for (const track of tracks) {
    let y = origin.y + (tallest - heightOf(track)) / 2;
    for (const id of track) { positions.set(id, { x: Math.round(x), y: Math.round(y) }); y += byId.get(id)!.height + rowGap; }
    x += Math.max(...track.map(id => byId.get(id)!.width)) + columnGap;
  }

  // Unconnected nodes form a separate grid so that proximity never suggests a relationship:
  // beside a narrow graph, below a wide one.
  const beside = tracks.length > 0 && tracks.length < 4;
  const left = beside ? x + rowGap : origin.x;
  const cellHeight = Math.max(1, ...isolated.map(id => byId.get(id)!.height)) + rowGap;
  const rows = beside ? Math.max(2, Math.floor((tallest + rowGap) / cellHeight)) : 0;
  const perRow = beside ? Math.ceil(isolated.length / rows) : Math.max(3, tracks.length || Math.ceil(Math.sqrt(isolated.length * 1.6)));
  let y = origin.y + (tracks.length && !beside ? tallest + rowGap * 2.5 : 0);
  for (let index = 0; index < isolated.length; index += perRow) {
    const row = isolated.slice(index, index + perRow).map(id => byId.get(id)!);
    let cursor = left;
    for (const node of row) { positions.set(node.id, { x: Math.round(cursor), y: Math.round(y) }); cursor += node.width + rowGap; }
    y += Math.max(...row.map(node => node.height)) + rowGap;
  }
  return positions;
}

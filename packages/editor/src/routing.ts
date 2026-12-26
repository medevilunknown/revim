// Wire geometry: keeps connections from running behind cards they do not belong to.
export interface Box { x: number; y: number; width: number; height: number }
export interface End { x: number; y: number; /** 1 when the wire leaves or arrives on the right edge, -1 on the left. */ side: 1 | -1 }
const CLEARANCE = 20;
const ATTEMPTS = 4;

function cubic(from: End, to: End): [number, number, number, number, number, number, number, number] {
  // Backward wires bow outward so that they remain distinguishable from forward ones.
  const reach = to.x >= from.x ? Math.max(48, (to.x - from.x) * 0.5) : Math.min(260, 90 + (from.x - to.x) * 0.3);
  return [from.x, from.y, from.x + reach * from.side, from.y, to.x + reach * to.side, to.y, to.x, to.y];
}
function hits(points: { x: number; y: number }[], boxes: Box[]): Box[] {
  return boxes.filter(box => points.some(point => point.x > box.x - 4 && point.x < box.x + box.width + 4 && point.y > box.y - 4 && point.y < box.y + box.height + 4));
}
function sample([x0, y0, x1, y1, x2, y2, x3, y3]: ReturnType<typeof cubic>): { x: number; y: number }[] {
  return Array.from({ length: 33 }, (_, step) => {
    const t = step / 32, u = 1 - t;
    return { x: u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, y: u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3 };
  });
}

/** `obstacles` must not contain the two cards the wire joins. */
export function route(from: End, to: End, obstacles: Box[]): { path: string; label: { x: number; y: number } } {
  const direct = cubic(from, to);
  const plain = { path: `M${from.x} ${from.y}C${direct.slice(2).join(" ")}`, label: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 } };
  if (from.side !== 1 || to.side !== -1 || to.x - from.x < 120) return plain;
  const blocking = new Set(hits(sample(direct), obstacles));
  if (!blocking.size) return plain;

  // Travel along a clear lane above or below everything in the way, whichever is the shorter detour.
  const middle = (from.y + to.y) / 2;
  const lanes = [-1, 1].map(direction => {
    const seen = new Set(blocking);
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const list = [...seen];
      const y = direction < 0 ? Math.min(...list.map(box => box.y)) - CLEARANCE : Math.max(...list.map(box => box.y + box.height)) + CLEARANCE;
      const left = Math.max(from.x + 40, Math.min(...list.map(box => box.x)) - 16), right = Math.min(to.x - 40, Math.max(...list.map(box => box.x + box.width)) + 16);
      if (right <= left) return null;
      const first = cubic(from, { x: left, y, side: -1 }), last = cubic({ x: right, y, side: 1 }, to);
      const ease = (curve: typeof first) => { const half = (curve[6] - curve[0]) * 0.55; curve[2] = curve[0] + half; curve[4] = curve[6] - half; return curve; };
      ease(first); ease(last);
      const line = Array.from({ length: 24 }, (_, step) => ({ x: left + (right - left) * step / 23, y }));
      const extra = hits([...sample(first), ...line, ...sample(last)], obstacles).filter(box => !seen.has(box));
      if (!extra.length) return { cost: Math.abs(y - middle), path: `M${from.x} ${from.y}C${first.slice(2).join(" ")}H${right}C${last.slice(2).join(" ")}`, label: { x: (left + right) / 2, y } };
      extra.forEach(box => seen.add(box));
    }
    return null;
  }).filter(lane => lane !== null).sort((a, b) => a.cost - b.cost);
  return lanes[0] ?? plain;
}

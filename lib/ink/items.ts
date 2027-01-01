import type { InkItem } from "./wire";

// The shapes of strokes and figures: packing, outlines to draw, and what touches what.

export type Box = { left: number; top: number; right: number; bottom: number };

export const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
export const union = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
});
export const grow = (box: Box, by: number): Box => ({
  left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by,
});
export const unionAll = (boxes: Box[]) => (boxes.length ? boxes.reduce(union) : null);

/* ---------------------------------------------------------------- packing */

/** Steps per page unit: fine enough to stay sharp when zoomed in. */
const STEPS = 20;

/**
 * Packs [x, y, pressure, …] into base64, about 4 characters a point: the way from the
 * point before, in steps, 7 bits to a byte, then the pressure from 0 to 100.
 */
export function packPoints(points: ArrayLike<number>) {
  const bytes: number[] = [];
  const put = (value: number) => {
    let rest = value < 0 ? -2 * value - 1 : 2 * value;
    for (; rest > 127; rest = Math.floor(rest / 128)) bytes.push((rest % 128) | 128);
    bytes.push(rest);
  };
  let lastX = 0;
  let lastY = 0;
  for (let i = 0; i < points.length; i += 3) {
    const x = Math.round(points[i] * STEPS);
    const y = Math.round(points[i + 1] * STEPS);
    put(x - lastX);
    put(y - lastY);
    bytes.push(Math.round(Math.min(1, Math.max(0, points[i + 2])) * 100));
    lastX = x;
    lastY = y;
  }
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.slice(i, i + 8192));
  return btoa(text);
}

function unpackPoints(packed: string) {
  const text = atob(packed);
  const points: number[] = [];
  let at = 0;
  const take = () => {
    let value = 0;
    for (let scale = 1; at < text.length; scale *= 128) {
      const byte = text.charCodeAt(at++);
      value += (byte & 127) * scale;
      if (byte < 128) break;
    }
    return value % 2 ? -(value + 1) / 2 : value / 2;
  };
  let x = 0;
  let y = 0;
  while (at < text.length) {
    x += take();
    y += take();
    points.push(x / STEPS, y / STEPS, text.charCodeAt(at++) / 100);
  }
  return points;
}

const unpacked = new WeakMap<InkItem, number[]>();
/** The points of a stroke as [x, y, pressure, …], from its own corner. */
export function pointsOf(item: InkItem) {
  let points = unpacked.get(item);
  if (!points) unpacked.set(item, (points = unpackPoints(item.points ?? "")));
  return points;
}

/** A stroke from page coordinates, as [x, y, pressure, …]. */
export function makeStroke(
  base: Pick<InkItem, "id" | "position" | "color" | "size">, points: ArrayLike<number>,
): InkItem {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    left = Math.min(left, points[i]);
    right = Math.max(right, points[i]);
    top = Math.min(top, points[i + 1]);
    bottom = Math.max(bottom, points[i + 1]);
  }
  const local = Array.from(points, (value, i) => (i % 3 === 0 ? value - left : i % 3 === 1 ? value - top : value));
  return { ...base, kind: "stroke", x: left, y: top, w: right - left, h: bottom - top, points: packPoints(local) };
}

/* ---------------------------------------------------------------- drawing */

/** Half the thickness at a pressure. 0.5, which a mouse always has, gives the chosen size. */
const radius = (size: number, pressure: number) => (size / 2) * (0.3 + 1.4 * pressure);

/**
 * Adds a stroke to a path, from point `from` to the last one. It is filled, not stroked,
 * because its thickness changes: a tapered piece for every bit of the way, and a disc
 * at both ends and in sharp corners. All go the same way round, so that overlaps stay filled.
 */
export function addStroke(path: Path2D, points: ArrayLike<number>, size: number, from = 0, to = points.length / 3 - 1) {
  const disc = (x: number, y: number, r: number) => {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2, true);
    path.closePath();
  };
  // Every point but the first and last is the handle of a curve between the middles next to it.
  const first = from === 0;
  let x = first ? points[0] : (points[from * 3 - 3] + points[from * 3]) / 2;
  let y = first ? points[1] : (points[from * 3 - 2] + points[from * 3 + 1]) / 2;
  let r = radius(size, first ? points[2] : (points[from * 3 - 1] + points[from * 3 + 2]) / 2);
  disc(x, y, r);

  let normalX = 0;
  let normalY = 0;
  const piece = (toX: number, toY: number, toR: number) => {
    const length = Math.hypot(toX - x, toY - y);
    if (length < 0.01) return;
    const nx = -(toY - y) / length;
    const ny = (toX - x) / length;
    // In a gentle bend it starts at the edge where the last piece ended, which leaves no
    // gap. In a sharp one that would fold it over, so a disc fills the corner.
    const bend = Math.hypot(nx - normalX, ny - normalY);
    if (bend > 0.5 || bend * r > length * 0.7) {
      if (normalX || normalY) disc(x, y, r);
      normalX = nx;
      normalY = ny;
    }
    path.moveTo(x + normalX * r, y + normalY * r);
    path.lineTo(toX + nx * toR, toY + ny * toR);
    path.lineTo(toX - nx * toR, toY - ny * toR);
    path.lineTo(x - normalX * r, y - normalY * r);
    path.closePath();
    x = toX;
    y = toY;
    r = toR;
    normalX = nx;
    normalY = ny;
  };

  const last = points.length / 3 - 1;
  for (let i = Math.max(1, from); i <= to; i++) {
    const at = i * 3;
    const [px, py] = [points[at], points[at + 1]];
    if (i === last) {
      piece(px, py, radius(size, points[at + 2]));
      break;
    }
    const endX = (px + points[at + 3]) / 2;
    const endY = (py + points[at + 4]) / 2;
    const endR = radius(size, (points[at + 2] + points[at + 5]) / 2);
    const [startX, startY, startR] = [x, y, r];
    const way = Math.hypot(px - x, py - y) + Math.hypot(endX - px, endY - py);
    const bend = Math.hypot(x - 2 * px + endX, y - 2 * py + endY);
    const steps = Math.min(12, Math.max(1, Math.ceil(Math.min(way / 1.5, Math.sqrt(bend) * 2.2))));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const s = 1 - t;
      piece(
        s * s * startX + 2 * s * t * px + t * t * endX,
        s * s * startY + 2 * s * t * py + t * t * endY,
        startR + (endR - startR) * t,
      );
    }
  }
  disc(x, y, r);
}

const arrowHead = (item: InkItem) => Math.min(12 + item.size * 3, Math.hypot(item.w, item.h) * 0.6);

const paths = new WeakMap<InkItem, Path2D>();
/** What to fill (strokes) or trace (shapes), from the corner of the item. */
function pathOf(item: InkItem) {
  let path = paths.get(item);
  if (path) return path;
  path = new Path2D();
  const { kind, w, h } = item;
  if (kind === "stroke") addStroke(path, pointsOf(item), item.size);
  else if (kind === "rect") path.rect(0, 0, w, h);
  else if (kind === "ellipse") path.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else {
    path.moveTo(0, 0);
    path.lineTo(w, h);
    if (kind === "arrow") {
      const angle = Math.atan2(h, w);
      const head = arrowHead(item);
      path.moveTo(w - head * Math.cos(angle - 0.5), h - head * Math.sin(angle - 0.5));
      path.lineTo(w, h);
      path.lineTo(w - head * Math.cos(angle + 0.5), h - head * Math.sin(angle + 0.5));
    }
  }
  paths.set(item, path);
  return path;
}

export function drawItem(context: CanvasRenderingContext2D, item: InkItem, dx = 0, dy = 0) {
  const x = item.x + dx;
  const y = item.y + dy;
  const path = pathOf(item);
  context.translate(x, y);
  if (item.kind === "stroke") {
    context.fillStyle = item.color;
    context.fill(path);
  } else {
    context.strokeStyle = item.color;
    context.lineWidth = item.size;
    context.lineJoin = context.lineCap = "round";
    context.stroke(path);
  }
  context.translate(-x, -y);
}

/* ------------------------------------------------------------- what is where */

/** Around the middle of its lines, without their thickness. */
export const frameOf = ({ x, y, w, h }: InkItem): Box => ({
  left: Math.min(x, x + w), top: Math.min(y, y + h), right: Math.max(x, x + w), bottom: Math.max(y, y + h),
});

/** Everything that drawing it can touch. */
export const boxOf = (item: InkItem) =>
  grow(frameOf(item), item.kind === "stroke" ? item.size * 0.85 + 1 : item.size / 2 + 1 + (item.kind === "arrow" ? arrowHead(item) : 0));

/** Its line on the page as [x, y, x, y, …]. */
function lineOf(item: InkItem) {
  const { kind, x, y, w, h } = item;
  if (kind === "stroke") {
    const points = pointsOf(item);
    const line: number[] = [];
    for (let i = 0; i < points.length; i += 3) line.push(x + points[i], y + points[i + 1]);
    return line;
  }
  if (kind === "rect") return [x, y, x + w, y, x + w, y + h, x, y + h, x, y];
  if (kind === "ellipse") {
    return Array.from({ length: 33 }, (_, i) => (i / 32) * Math.PI * 2)
      .flatMap((angle) => [x + (w / 2) * (1 + Math.cos(angle)), y + (h / 2) * (1 + Math.sin(angle))]);
  }
  return [x, y, x + w, y + h];
}

function pointToPiece(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

const side = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
  (bx - ax) * (py - ay) - (by - ay) * (px - ax);

/** Whether something that moves from a to b, this far around it, touches the item. */
export function touches(item: InkItem, ax: number, ay: number, bx: number, by: number, reach: number) {
  const line = lineOf(item);
  const near = reach + item.size / 2;
  if (line.length === 2) return pointToPiece(line[0], line[1], ax, ay, bx, by) <= near;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [cx, cy, dx, dy] = [line[i], line[i + 1], line[i + 2], line[i + 3]];
    if (
      (side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 &&
        side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0) ||
      pointToPiece(ax, ay, cx, cy, dx, dy) <= near || pointToPiece(bx, by, cx, cy, dx, dy) <= near ||
      pointToPiece(cx, cy, ax, ay, bx, by) <= near || pointToPiece(dx, dy, ax, ay, bx, by) <= near
    ) return true;
  }
  return false;
}

/** Whether more than half of the item lies inside a loop [x, y, x, y, …]. */
export function isCircled(item: InkItem, loop: number[]) {
  const line = lineOf(item);
  let inside = 0;
  for (let i = 0; i < line.length; i += 2) {
    const [x, y] = [line[i], line[i + 1]];
    let odd = false;
    for (let a = 0, b = loop.length - 2; a < loop.length; b = a, a += 2) {
      if (
        loop[a + 1] > y !== loop[b + 1] > y &&
        x < ((loop[b] - loop[a]) * (y - loop[a + 1])) / (loop[b + 1] - loop[a + 1]) + loop[a]
      ) odd = !odd;
    }
    if (odd) inside++;
  }
  return inside * 4 > line.length;
}

/* ---------------------------------------------------------------- changing */

export function moveItem(item: InkItem, dx: number, dy: number): InkItem {
  const moved = { ...item, x: item.x + dx, y: item.y + dy };
  // Both are measured from its corner, so they stay right.
  const path = paths.get(item);
  const points = unpacked.get(item);
  if (path) paths.set(moved, path);
  if (points) unpacked.set(moved, points);
  return moved;
}

/** Stretches an item away from a fixed point. */
export function scaleItem(item: InkItem, fixedX: number, fixedY: number, sx: number, sy: number): InkItem {
  const scaled = {
    ...item,
    x: fixedX + (item.x - fixedX) * sx, y: fixedY + (item.y - fixedY) * sy, w: item.w * sx, h: item.h * sy,
  };
  if (item.kind !== "stroke") return scaled;
  // Writing that gets smaller as a whole also gets thinner.
  if (sx === sy) scaled.size = Math.min(100, Math.max(0.4, item.size * sx));
  scaled.points = packPoints(pointsOf(item).map((value, i) => (i % 3 === 0 ? value * sx : i % 3 === 1 ? value * sy : value)));
  return scaled;
}

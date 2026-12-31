import { toHinglish } from "./hinglish";
import { BOARD, boxHeight, readingTime, sentencesOf, type Drawing, type Scene } from "./lesson";

// Where the words on the board go, and when each shape is drawn. The model picks
// the places of the shapes; this keeps the words readable and apart.

export type Words = { text: string; x: number; y: number; size: number };
export type Placed = Drawing & {
  key: string;
  words: Words | null;
  /** Seconds after its sentence has begun, and how long the chalk needs. */
  delay: number;
  time: number;
};

type Area = { left: number; top: number; right: number; bottom: number };

const CAPTION = 3.2;
/** How wide a letter is, as a part of its height. */
const LETTER = 0.54;
const EDGE = 1.5;

const widthOf = (text: string, size: number) => text.length * size * LETTER;
const around = (x: number, y: number, width: number, height: number): Area =>
  ({ left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 });
const shared = (a: Area, b: Area) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export const isLong = ({ type }: Drawing) => type === "arrow" || type === "line" || type === "wave";
export const WALL_WIDTH = 8;
/** Where a shape is in the end. */
const endOf = (item: Drawing) =>
  item.animate === "move" && !isLong(item) ? { x: item.x2, y: item.y2 } : { x: item.x, y: item.y };

/** The room a shape takes, without its words. */
function areasOf(item: Drawing): Area[] {
  const { x, y } = endOf(item);
  const { type, size } = item;
  if (type === "label") return [];
  if (type === "box") return [around(x, y, size, boxHeight(size))];
  if (type === "wall") return [around(x, y, WALL_WIDTH, size)];
  if (!isLong(item)) return [around(x, y, size * 2, size * 2)];
  const thick = type === "wave" ? size * 2 : 1.5;
  return Array.from({ length: 13 }, (_, i) =>
    around(item.x + ((item.x2 - item.x) * i) / 12, item.y + ((item.y2 - item.y) * i) / 12, thick, thick));
}

/** Ends a wave, arrow or line at the edge of what it runs into, and starts it at the edge of what it leaves. */
function trim(item: Drawing, solids: Drawing[]): Drawing {
  if (!isLong(item)) return item;
  const areas = solids.flatMap(areasOf);
  const inside = (x: number, y: number) =>
    areas.some(({ left, right, top, bottom }) => x > left - 0.8 && x < right + 0.8 && y > top && y < bottom);
  const [dx, dy] = [item.x2 - item.x, item.y2 - item.y];
  const at = (part: number) => [item.x + dx * part, item.y + dy * part] as const;
  let [start, end] = [0, 1];
  while (start < 0.5 && inside(...at(start))) start += 0.02;
  while (end > 0.5 && inside(...at(end))) end -= 0.02;
  // It lies inside something as a whole, so that is meant.
  if (start >= 0.5) start = 0;
  if (end <= 0.5) end = 1;
  const [[x, y], [x2, y2]] = [at(start), at(end)];
  return { ...item, x, y, x2, y2, waves: item.waves * (end - start) };
}

function placeWords(item: Drawing, taken: Area[], shapes: Area[]): Words | null {
  const text = toHinglish(item.text);
  if (!text) return null;
  const { x, y } = endOf(item);
  if (item.type === "box") {
    return { text, x, y, size: Math.min(3.8, (item.size - 2) / (text.length * LETTER)) };
  }
  const size = item.type === "label" ? item.size : CAPTION;
  const width = widthOf(text, size);
  const height = size * 1.25;
  let spots: [number, number][];
  if (item.type === "label") {
    spots = [[x, y], [x, y - height], [x, y + height], [x, y - 2 * height], [x, y + 2 * height]];
  } else if (isLong(item)) {
    const length = Math.hypot(item.x2 - item.x, item.y2 - item.y) || 1;
    // At a right angle to the line, on its upper side first.
    let side = [(item.y2 - item.y) / length, -(item.x2 - item.x) / length];
    if (side[1] > 0) side = [-side[0], -side[1]];
    const off = (item.type === "wave" ? item.size : 0.6) + 0.6 * height + (Math.abs(side[0]) * width) / 2;
    // Beside the middle, or else further along.
    spots = [[0.5, 1], [0.5, -1], [0.25, 1], [0.78, 1], [0.25, -1], [0.78, -1], [0.5, 1.7], [0.5, -1.7], [0.5, 2.5], [0.5, -2.5]]
      .map(([along, times]) => [
        item.x + (item.x2 - item.x) * along + side[0] * off * times,
        item.y + (item.y2 - item.y) * along + side[1] * off * times,
      ]);
  } else {
    const down = (item.type === "wall" ? item.size / 2 : item.type === "source" ? item.size * 1.7 : item.size) + height * 0.7;
    const across = (item.type === "wall" ? WALL_WIDTH / 2 : item.size) + width / 2 + 1;
    spots = [[x, y + down], [x, y - down], [x + across, y], [x - across, y]];
    // Further away, when something is in the way: a photon inside an atom.
    for (let far = 3; far <= 18; far += 3) {
      spots.push([x, y + down + far], [x, y - down - far], [x + across + far, y], [x - across - far, y]);
    }
  }
  let best: Words | null = null;
  let least = Infinity;
  for (const [i, [wantX, wantY]] of spots.entries()) {
    const at = {
      x: Math.min(BOARD.width - EDGE - width / 2, Math.max(EDGE + width / 2, wantX)),
      y: Math.min(BOARD.height - EDGE - height / 2, Math.max(EDGE + height / 2, wantY)),
    };
    const area = around(at.x, at.y, width, height);
    const cost = i * 0.4 + taken.reduce((sum, other) => sum + shared(area, other) * 5, 0)
      + shapes.reduce((sum, other) => sum + shared(area, other), 0) * 1.5;
    if (cost < least) {
      least = cost;
      best = { text, ...at, size };
    }
  }
  return best;
}

/** The part of the board to show, so that a small drawing is large and in the middle. */
function viewOf(items: Placed[]) {
  const areas = items.flatMap((item) => [
    ...areasOf(item), ...(isLong(item) ? [] : [around(item.x, item.y, 6, 6)]),
    ...(item.type === "source" ? [around(item.x, item.y, item.size * 3.5, item.size * 3.5)] : []),
    ...(item.words ? [around(item.words.x, item.words.y, widthOf(item.words.text, item.words.size), item.words.size * 1.25)] : []),
  ]);
  if (!areas.length) return `0 0 ${BOARD.width} ${BOARD.height}`;
  const [left, top] = [Math.min(...areas.map((area) => area.left)), Math.min(...areas.map((area) => area.top))];
  const [right, bottom] = [Math.max(...areas.map((area) => area.right)), Math.max(...areas.map((area) => area.bottom))];
  const ratio = BOARD.width / BOARD.height;
  const width = Math.max(66, right - left + 10, (bottom - top + 7) * ratio);
  const height = width / ratio;
  return [(left + right - width) / 2, (top + bottom - height) / 2, width, height].map((value) => value.toFixed(2)).join(" ");
}

/** What is on the board during a scene: the faint rest of earlier ones, and the new drawing. */
export function boardAt(scenes: Scene[], index: number): { old: Placed[]; now: Placed[]; view: string } {
  let first = index;
  while (first > 0 && scenes[first].board === "keep") first--;
  let old: Placed[] = [];
  let now: Placed[] = [];
  for (let i = first; i <= index; i++) {
    const { narration } = scenes[i];
    const solids = scenes[i].draw.filter((item) => !isLong(item) && item.type !== "label" && item.animate !== "move");
    const draw = scenes[i].draw.map((item) => trim(item, solids));
    // Drawn again in the same place: only the new one stays.
    old = [...old, ...now].filter((before) => !draw.some((item) =>
      item.type === before.type && Math.hypot(item.x - before.x, item.y - before.y) < 6));
    const taken = old.flatMap(({ words }) => (words ? [around(words.x, words.y, widthOf(words.text, words.size), words.size * 1.25)] : []));
    const shapes = [...old, ...draw].flatMap(areasOf);
    const sentences = sentencesOf(narration);
    now = draw.map((item, nr) => {
      const words = placeWords(item, taken, shapes);
      if (words) taken.push(around(words.x, words.y, widthOf(words.text, words.size), words.size * 1.25));
      const together = draw.filter(({ line }) => line === item.line);
      const room = ((readingTime(sentences[item.line - 1] ?? "") / 1000) * 0.85) / together.length;
      return {
        ...item, words, key: `${i}-${nr}`,
        delay: together.indexOf(item) * room, time: Math.min(1.6, Math.max(0.6, room * 0.8)),
      };
    });
  }
  return { old, now, view: viewOf([...old, ...now]) };
}

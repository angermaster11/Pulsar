import type { CSSProperties, ReactNode } from "react";
import { boxHeight } from "@/lib/lesson";
import { isLong, WALL_WIDTH, type Placed, type Words } from "@/lib/board-layout";

// The blackboard of teach mode. Every shape is made of chalk strokes that draw
// themselves with CSS, so that a pause can hold all of them at once.

/** How fast all waves travel, in units of the board a second. */
const WAVE_SPEED = 9;

/** Always the same small numbers from -1 to 1 for the same seed, for lines like from a hand. */
const shake = (seed: number) => Math.sin(seed * 127.1 + 11.7) * 0.6 + Math.sin(seed * 41.3) * 0.4;
const n = (value: number) => value.toFixed(2);

function straight(x: number, y: number, x2: number, y2: number, seed: number) {
  const length = Math.hypot(x2 - x, y2 - y) || 1;
  const bend = shake(seed) * Math.min(0.7, length * 0.02);
  return `M${n(x)} ${n(y)}Q${n((x + x2) / 2 - ((y2 - y) / length) * bend)} ${n((y + y2) / 2 + ((x2 - x) / length) * bend)} ${n(x2)} ${n(y2)}`;
}

/** A ring that ends a little past where it began. */
function ring(x: number, y: number, radius: number, seed: number) {
  const points = Array.from({ length: 58 }, (_, i) => {
    const angle = (i / 54) * 2 * Math.PI - 1.9;
    const r = radius * (1 + 0.012 * Math.sin(angle * 2 + seed) + 0.01 * Math.sin(angle * 3 + seed * 2) + i * 0.0005);
    return `${n(x + r * Math.cos(angle))} ${n(y + r * Math.sin(angle))}`;
  });
  return `M${points.join("L")}`;
}

function rectangle(x: number, y: number, width: number, height: number, seed: number) {
  const [l, r, t, b] = [x - width / 2, x + width / 2, y - height / 2, y + height / 2];
  return straight(l, t, r, t, seed) + straight(r, t, r, b, seed + 1) + straight(r, b, l, b, seed + 2) + straight(l, b, l, t - 0.3, seed + 3);
}

type Timed = CSSProperties & Record<`--${string}`, string | number>;
const timing = (delay: number, time: number): Timed => ({ "--delay": `${delay.toFixed(2)}s`, "--time": `${time.toFixed(2)}s` });

/** One stroke, with a second fainter one beside it the way chalk crumbles. */
function Stroke({ make, seed = 1, delay, time, thin }: {
  make: (seed: number) => string; seed?: number; delay: number; time: number; thin?: boolean;
}) {
  return (
    <>
      <path className="chalk" data-thin={thin} d={make(seed)} pathLength={1} style={timing(delay, time)} />
      <path className="chalk chalk-dust" d={make(seed + 5.3)} pathLength={1} style={timing(delay + 0.04, time)} />
    </>
  );
}

function Writing({ words, delay }: { words: Words; delay: number }) {
  return (
    <text x={n(words.x)} y={n(words.y)} fontSize={n(words.size)} className="chalk-text" textAnchor="middle" dominantBaseline="central">
      {[...words.text].map((letter, i) => <tspan key={i} style={timing(delay + i * 0.045, 0.12)}>{letter}</tspan>)}
    </text>
  );
}

function arrowHead(x: number, y: number, angle: number, size: number) {
  const side = (turn: number) => `${n(x + size * Math.cos(angle + turn))} ${n(y + size * Math.sin(angle + turn))}`;
  return `M${side(2.6)}L${n(x)} ${n(y)}L${side(-2.6)}`;
}

function Wave({ item, id }: { item: Omit<Placed, "key">; id: string }) {
  const { x, y, x2, y2, size, waves, delay, time } = item;
  const length = Math.max(4, Math.hypot(x2 - x, y2 - y) - 2.2);
  const angle = Math.atan2(y2 - y, x2 - x);
  const one = length / waves;
  // One wavelength too long at the start, so that it can move on by one without a gap.
  const steps = Math.ceil((waves + 1) * 18);
  const points = Array.from({ length: steps + 1 }, (_, i) =>
    `${n(-one + (i / 18) * one)} ${n(-size * Math.sin((i / 18) * 2 * Math.PI))}`);
  return (
    <g transform={`translate(${n(x)} ${n(y)}) rotate(${n((angle * 180) / Math.PI)})`}>
      <clipPath id={id}>
        <rect className="wave-door" x={0} y={-size - 1} width={n(length)} height={2 * size + 2} style={timing(delay, time)} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <path
          className="wave-line" d={`M${points.join("L")}`}
          style={{ "--one": `${n(-one)}px`, "--time": `${(one / WAVE_SPEED).toFixed(2)}s` } as Timed}
        />
      </g>
      <path className="chalk" d={arrowHead(length + 2.2, 0, 0, 2.2)} pathLength={1} style={timing(delay + time, 0.25)} />
    </g>
  );
}

type Solid = Pick<Placed, "x" | "y" | "size" | "delay" | "time">;

function Atom({ x, y, size, delay, time }: Solid) {
  const shells = [{ radius: size * 0.6, electrons: 2 }, { radius: size, electrons: 3 }];
  return (
    <g transform={`translate(${n(x)} ${n(y)})`}>
      <circle className="chalk-fill" r={n(size * 0.2)} style={timing(delay, 0.3)} />
      {shells.map(({ radius, electrons }, nr) => (
        <g key={nr}>
          <Stroke make={(seed) => ring(0, 0, radius, seed)} seed={nr + 1} thin delay={delay + (nr + 0.4) * time * 0.4} time={time * 0.45} />
          <g className="electrons" data-back={nr === 1} style={{ "--time": `${4 + nr * 3}s` } as Timed}>
            {Array.from({ length: electrons }, (_, i) => {
              const angle = (i / electrons) * 2 * Math.PI + nr;
              return (
                <circle
                  key={i} className="chalk-fill electron" cx={n(radius * Math.cos(angle))} cy={n(radius * Math.sin(angle))}
                  r={0.95} style={timing(delay + (nr + 1) * time * 0.45, 0.25)}
                />
              );
            })}
          </g>
        </g>
      ))}
    </g>
  );
}

function Wall({ x, y, size, delay, time }: Solid) {
  const [left, right, top, bottom] = [x - WALL_WIDTH / 2, x + WALL_WIDTH / 2, y - size / 2, y + size / 2];
  const rows = Math.max(4, Math.round(size / 3.6));
  const high = size / rows;
  let bricks = "";
  for (let row = 0; row < rows; row++) {
    if (row) bricks += straight(left, top + row * high, right, top + row * high, row);
    const joint = x + (row % 2 ? 1.7 : -1.7);
    bricks += straight(joint, top + row * high, joint, Math.min(bottom, top + (row + 1) * high), row + 9);
  }
  return (
    <>
      <Stroke make={(seed) => rectangle(x, y, WALL_WIDTH, size, seed)} delay={delay} time={time * 0.6} />
      <path className="chalk bricks" data-thin d={bricks} pathLength={1} style={timing(delay + time * 0.5, time * 0.6)} />
    </>
  );
}

function Source({ x, y, size, delay, time }: Solid) {
  const rays = Array.from({ length: 9 }, (_, i) => {
    // All around, except where the socket is.
    const angle = Math.PI * (0.75 + (i / 8) * 1.5);
    const at = (r: number) => [x + r * Math.cos(angle), y + r * Math.sin(angle)] as const;
    return straight(...at(size * 1.3), ...at(size * 1.7), i);
  }).join("");
  const neck = size * 0.4;
  const socket = [0, 0.22, 0.44].map((down, i) =>
    straight(x - neck, y + size * (1.05 + down), x + neck, y + size * (1.05 + down), i)).join("");
  return (
    <>
      <circle className="chalk-fill glow" cx={x} cy={y} r={n(size * 0.95)} style={timing(delay + time * 0.8, 0.6)} />
      <Stroke make={(seed) => ring(x, y, size, seed)} delay={delay} time={time * 0.5} />
      <path className="chalk" d={socket} pathLength={1} style={timing(delay + time * 0.45, time * 0.25)} />
      <g className="rays"><path className="chalk" d={rays} pathLength={1} style={timing(delay + time * 0.7, time * 0.4)} /></g>
    </>
  );
}

const SENDS_RADIO = /radio|antenna|tower|station|signal|wi-?fi|phone|mobile/i;

function Antenna({ x, y, size, delay, time }: Solid) {
  const [foot, top] = [y + size * 1.5, y - size * 0.5];
  const mast = straight(x - size * 0.7, foot, x, top, 1) + straight(x + size * 0.7, foot, x, top, 2)
    + straight(x - size * 0.45, y + size * 0.8, x + size * 0.45, y + size * 0.8, 3) + straight(x - size * 0.2, y + size * 0.15, x + size * 0.2, y + size * 0.15, 4);
  const arcs = [0.55, 0.95].flatMap((part) => [-1, 1].map((side) => {
    const r = size * part;
    return `M${n(x + side * r * 0.75)} ${n(top - r * 0.66)}A${n(r)} ${n(r)} 0 0 ${side > 0 ? 1 : 0} ${n(x + side * r * 0.75)} ${n(top + r * 0.66)}`;
  })).join("");
  return (
    <>
      <Stroke make={() => mast} delay={delay} time={time * 0.6} />
      <circle className="chalk-fill" cx={x} cy={n(top)} r={n(size * 0.14)} style={timing(delay + time * 0.6, 0.2)} />
      <g className="rays"><path className="chalk" d={arcs} pathLength={1} style={timing(delay + time * 0.7, time * 0.4)} /></g>
    </>
  );
}

function shapeOf({ key: _key, ...item }: Placed, id: string): ReactNode {
  const { type, x, y, x2, y2, size, delay, time } = item;
  switch (type) {
    case "circle": return (
      <>
        <circle className="chalk-fill tint" cx={x} cy={y} r={n(size)} style={timing(delay + time * 0.8, 0.6)} />
        <Stroke make={(seed) => ring(x, y, size, seed)} delay={delay} time={time} />
      </>
    );
    case "box": return (
      <>
        <rect
          className="chalk-fill tint" x={n(x - size / 2)} y={n(y - boxHeight(size) / 2)} width={n(size)} height={n(boxHeight(size))}
          style={timing(delay + time * 0.8, 0.6)}
        />
        <Stroke make={(seed) => rectangle(x, y, size, boxHeight(size), seed)} delay={delay} time={time} />
      </>
    );
    case "line": return <Stroke make={(seed) => straight(x, y, x2, y2, seed)} delay={delay} time={time} />;
    case "arrow": return (
      <>
        <Stroke make={(seed) => straight(x, y, x2, y2, seed)} delay={delay} time={time * 0.8} />
        <path className="chalk" d={arrowHead(x2, y2, Math.atan2(y2 - y, x2 - x), 2.6)} pathLength={1} style={timing(delay + time * 0.8, 0.25)} />
      </>
    );
    case "wave": return <Wave item={item} id={id} />;
    case "atom": return <Atom {...item} />;
    case "wall": return <Wall {...item} />;
    case "source": return SENDS_RADIO.test(item.text) ? <Antenna {...item} /> : <Source {...item} />;
    case "label": return null;
  }
}

function Shape({ item, id }: { item: Placed; id: string }) {
  const { words, delay, time } = item;
  const moves = item.animate === "move" && !isLong(item);
  const [dx, dy] = moves ? [item.x2 - item.x, item.y2 - item.y] : [0, 0];
  const middle = isLong(item) ? [(item.x + item.x2) / 2, (item.y + item.y2) / 2] : [item.x, item.y];
  return (
    <g data-color={item.color}>
      <g
        className={moves ? "chalk-move" : undefined}
        style={moves ? { ...timing(delay + time + 0.1, 1.5), "--dx": `${n(dx)}px`, "--dy": `${n(dy)}px` } as Timed : undefined}
      >
        <g
          className={item.animate === "pulse" ? "chalk-pulse" : undefined}
          style={{ ...timing(delay + time, 1.4), transformOrigin: `${n(middle[0])}px ${n(middle[1])}px` }}
        >
          {shapeOf(item, id)}
        </g>
        {/* Its place is where the shape stops. */}
        {words && <Writing words={{ ...words, x: words.x - dx, y: words.y - dy }} delay={delay + (item.type === "label" ? 0 : time * 0.7)} />}
      </g>
    </g>
  );
}

/** Shows the new drawing up to the sentence that is being spoken, counted from 0. */
export function Board({ old, now, view, sentence, take, paused, label }: {
  old: Placed[]; now: Placed[]; view: string; sentence: number;
  /** Another number draws everything again. */
  take: number;
  paused: boolean; label: string;
}) {
  return (
    <svg className="board" viewBox={view} data-paused={paused} role="img" aria-label={label}>
      <g className="board-old">
        {old.map((item) => <Shape key={item.key} item={item} id={`old-${item.key}`} />)}
      </g>
      <g key={take}>
        {now.filter(({ line }) => line <= sentence + 1).map((item) => <Shape key={item.key} item={item} id={`now-${take}-${item.key}`} />)}
      </g>
    </svg>
  );
}

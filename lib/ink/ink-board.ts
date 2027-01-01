import {
  addStroke, boxOf, drawItem, frameOf, grow, isCircled, makeStroke, moveItem, overlaps, scaleItem, touches, union, unionAll,
  type Box,
} from "./items";
import { PAGE_WIDTH, type InkItem, type InkKind } from "./wire";

// The page you write on. It works without React, so that nothing stands between the pen
// and the screen:
//
// - There are two canvases the size of the window, not of the page. The lower one has
//   everything that is finished, and only the part that changed is drawn again: when you
//   scroll, the picture is shifted and just the new edge is drawn. The upper one has what
//   is moving now: the stroke under the pen, the loop, the selection.
// - Everything is drawn at most once per frame, in frame().

export type InkTool = "pen" | "eraser" | "select" | Exclude<InkKind, "stroke">;
export type InkChange = { before: InkItem | null; after: InkItem | null };
export type InkState = {
  tool: InkTool;
  color: string;
  size: number;
  /** Whether a finger writes. If not, it moves the page. */
  finger: boolean;
  /** In percent of the width of the window. */
  zoom: number;
  selected: number;
  canUndo: boolean;
  canRedo: boolean;
  canPaste: boolean;
};

type Point = { x: number; y: number };
type Entry = { item: InkItem; box: Box };
/** Where a handle sits: -1 is left or top, 1 is right or bottom. */
type Handle = Point & { hx: number; hy: number };
type Action =
  | { type: "write"; points: number[]; id: string; position: number; fixed: number }
  | { type: "erase"; at: Point; erased: Set<string> }
  | { type: "shape"; from: Point; item: InkItem | null }
  | { type: "loop"; loop: number[] }
  | { type: "move"; from: Point; frame: Box; dx: number; dy: number; tap: boolean }
  | { type: "resize"; from: Point; frame: Box; handle: Handle; items: InkItem[] };

const ACCENT = "#a9d4ff";
const MAX_ZOOM = 5;
/** On a small screen, a page starts at least this large if what is on it still fits. */
const READABLE = 0.75;
const MAX_UNDO = 200;
/** A stroke that never ends is cut here, so that it can be saved. */
const MAX_POINTS = 6000;
const HANDLES = [-1, 0, 1].flatMap((hy) => [-1, 0, 1].map((hx) => ({ hx, hy }))).filter(({ hx, hy }) => hx || hy);
const SETTINGS = "pulsar.ink";

/** What was copied. Outside the board, so that it can be pasted on another page. */
let copied: InkItem[] = [];

const byPosition = (a: Entry, b: Entry) =>
  a.item.position - b.item.position || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** A pen moves several times per frame. Some browsers give an empty list for a single move. */
function everyMove(event: PointerEvent) {
  const events = event.getCoalescedEvents?.() ?? [];
  return events.length ? events : [event];
}

type Parts = {
  /** Scrolls. */
  scroller: HTMLElement;
  /** As large as the page, so that there is something to scroll. */
  sizer: HTMLElement;
  /** Stays in the window and holds the canvases. */
  stage: HTMLElement;
  base: HTMLCanvasElement;
  live: HTMLCanvasElement;
  /** The buttons next to a selection. */
  bar: HTMLElement;
};

export class InkBoard {
  state: InkState = {
    tool: "pen", color: "#eef1f6", size: 4, finger: true, zoom: 100,
    selected: 0, canUndo: false, canRedo: false, canPaste: copied.length > 0,
  };

  private entries: Entry[] = [];
  private byId = new Map<string, Entry>();
  private undoStack: InkChange[][] = [];
  private redoStack: InkChange[][] = [];

  private action: Action | null = null;
  private pointer: number | null = null;
  private expected: number[] = [];
  private selection = new Set<string>();
  /** Not on the lower canvas: erased just now, or moving on the upper one. */
  private hidden = new Set<string>();

  private zoom = 1;
  private fit = 1;
  private ratio = 1;
  /** What the lower canvas shows now, in its own pixels. */
  private shown = { x: 0, y: 0, zoom: 0 };
  private dirty: Box | null = null;
  private fresh: Entry[] = [];
  private stale = true;
  private frameRequest = 0;

  private touches = new Map<number, Point>();
  private glide = { x: 0, y: 0, time: 0, moved: false };
  private lastPen = -Infinity;
  /** The button was pressed somewhere else, such as on the tools, and is still down. */
  private pressedOutside = false;
  private fingerChosen = false;

  private base: CanvasRenderingContext2D;
  private live: CanvasRenderingContext2D;
  private listeners = new Set<() => void>();
  private stop = new AbortController();
  private resizing: ResizeObserver;

  constructor(
    private readonly parts: Parts,
    items: InkItem[],
    private readonly onChange: (changes: InkChange[]) => void,
    private readonly onWriting: (writing: boolean) => void,
  ) {
    this.base = parts.base.getContext("2d")!;
    this.live = parts.live.getContext("2d")!;
    this.readSettings();
    this.load(items);
    this.measure();
    this.listen();
    this.resizing = new ResizeObserver(() => this.measure());
    this.resizing.observe(parts.scroller);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get busy() {
    return this.action !== null;
  }

  destroy() {
    this.finish();
    this.stop.abort();
    this.resizing.disconnect();
    cancelAnimationFrame(this.frameRequest);
    this.onWriting(false);
  }

  /** Shows what another device saved. */
  replace(items: InkItem[]) {
    this.load(items);
    this.select([]);
    this.stale = true;
    this.grow();
  }

  /* -------------------------------------------------------------- settings */

  setTool(tool: InkTool) {
    this.finish();
    this.select([]);
    this.update({ tool });
  }

  setPen(pen: { color?: string; size?: number }) {
    this.finish();
    // With a selection it changes that. With the eraser in hand, it means that you want to write.
    if (this.selection.size) this.commit(this.selectedItems().map((before) => ({ before, after: { ...before, ...pen } })));
    const toPen = !this.selection.size && (this.state.tool === "eraser" || this.state.tool === "select");
    this.update({ ...pen, ...(toPen && { tool: "pen" }) });
    this.saveSettings();
  }

  setFinger(finger: boolean) {
    this.fingerChosen = true;
    this.update({ finger });
    this.saveSettings();
  }

  private readSettings() {
    try {
      const { color, size, finger } = JSON.parse(localStorage.getItem(SETTINGS) ?? "{}");
      if (/^#[0-9a-f]{6}$/.test(color)) this.state.color = color;
      if (size >= 1 && size <= 40) this.state.size = size;
      if (typeof finger === "boolean") [this.state.finger, this.fingerChosen] = [finger, true];
    } catch {
      // Unreadable settings: start with the usual pen.
    }
  }

  private saveSettings() {
    const { color, size, finger } = this.state;
    localStorage.setItem(SETTINGS, JSON.stringify({ color, size, ...(this.fingerChosen && { finger }) }));
  }

  private update(change: Partial<InkState>) {
    const next = { ...this.state, ...change };
    if ((Object.keys(next) as (keyof InkState)[]).every((key) => next[key] === this.state[key])) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  /* ----------------------------------------------------------------- items */

  private load(items: InkItem[]) {
    this.entries = items.map((item) => ({ item, box: boxOf(item) })).sort(byPosition);
    this.byId = new Map(this.entries.map((entry) => [entry.item.id, entry]));
  }

  private nextPosition() {
    return Math.max(Date.now(), (this.entries.at(-1)?.item.position ?? 0) + 1);
  }

  /** Puts changes on the page and gives them to be saved. */
  private apply(changes: InkChange[]) {
    let removed = false;
    let sorted = true;
    for (const { before, after } of changes) {
      const id = (after ?? before)!.id;
      const entry = this.byId.get(id);
      if (entry) this.touch(entry.box);
      if (!after) {
        this.byId.delete(id);
        removed ||= entry !== undefined;
        continue;
      }
      const box = boxOf(after);
      if (entry) {
        entry.item = after;
        entry.box = box;
        this.touch(box);
        continue;
      }
      const added = { item: after, box };
      const last = this.entries.at(-1);
      if (last && byPosition(last, added) > 0) sorted = false;
      // On top of everything, so nothing else has to be drawn again.
      if (sorted && !removed) this.fresh.push(added);
      else this.touch(box);
      this.entries.push(added);
      this.byId.set(id, added);
    }
    if (removed) this.entries = this.entries.filter((entry) => this.byId.get(entry.item.id) === entry);
    if (!sorted) {
      this.entries.sort(byPosition);
      this.stale = true;
    }
    this.onChange(changes);
    this.grow();
  }

  private commit(changes: InkChange[]) {
    if (!changes.length) return;
    this.undoStack.push(changes);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
    this.apply(changes);
    this.showHistory();
  }

  undo() {
    this.travel(this.undoStack, this.redoStack, ({ before, after }) => ({ before: after, after: before }));
  }

  redo() {
    this.travel(this.redoStack, this.undoStack, (change) => change);
  }

  private travel(from: InkChange[][], to: InkChange[][], direction: (change: InkChange) => InkChange) {
    this.finish();
    const changes = from.pop();
    if (!changes) return;
    to.push(changes);
    this.select([]);
    this.apply(changes.map(direction));
    this.showHistory();
  }

  private showHistory() {
    this.update({ canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0 });
  }

  /* ------------------------------------------------------------- selection */

  private select(ids: Iterable<string>) {
    this.selection = new Set(ids);
    this.update({ selected: this.selection.size });
    this.ask();
  }

  private selectedItems() {
    return this.entries.filter(({ item }) => this.selection.has(item.id)).map(({ item }) => item);
  }

  private selectionFrame() {
    return unionAll(this.selectedItems().map(frameOf));
  }

  selectAll() {
    this.setTool("select");
    this.select(this.byId.keys());
  }

  copy() {
    if (!this.selection.size) return;
    copied = this.selectedItems();
    this.update({ canPaste: true });
  }

  cut() {
    this.copy();
    this.remove();
  }

  remove() {
    const items = this.selectedItems();
    this.select([]);
    this.commit(items.map((before) => ({ before, after: null })));
  }

  duplicate() {
    this.insert(this.selectedItems(), 24, 24);
  }

  /** Puts what was copied in the middle of the window. */
  paste() {
    const frame = unionAll(copied.map(frameOf));
    if (!frame) return;
    const { clientWidth, clientHeight } = this.parts.scroller;
    const middle = this.toPage(clientWidth / 2, clientHeight / 2);
    // Not exactly on top of the last thing that was pasted.
    const aside = (this.undoStack.length % 5) * 12;
    this.insert(
      copied,
      middle.x - (frame.left + frame.right) / 2 + aside,
      middle.y - (frame.top + frame.bottom) / 2 + aside,
    );
  }

  private insert(items: InkItem[], dx: number, dy: number) {
    const frame = unionAll(items.map(frameOf));
    if (!frame) return;
    this.finish();
    [dx, dy] = this.keepOnPage(frame, dx, dy);
    const position = this.nextPosition();
    const added = items.map((item, i) => {
      const copy = moveItem(item, dx, dy);
      copy.id = crypto.randomUUID();
      copy.position = position + i;
      return copy;
    });
    this.commit(added.map((after) => ({ before: null, after })));
    this.update({ tool: "select" });
    this.select(added.map((item) => item.id));
  }

  /** The way to move a frame, cut short where it would leave the page. */
  private keepOnPage(frame: Box, dx: number, dy: number) {
    return [
      Math.max(-frame.left, Math.min(dx, Math.max(-frame.left, PAGE_WIDTH - frame.right))),
      Math.max(dy, -frame.top),
    ];
  }

  private handles(): Handle[] {
    const items = this.selectedItems();
    if (!items.length) return [];
    const [only] = items;
    if (items.length === 1 && (only.kind === "line" || only.kind === "arrow")) {
      return [{ x: only.x, y: only.y, hx: -1, hy: -1 }, { x: only.x + only.w, y: only.y + only.h, hx: 1, hy: 1 }];
    }
    const frame = grow(unionAll(items.map(frameOf))!, 10 / this.zoom);
    const middle = { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 };
    return HANDLES.map(({ hx, hy }) => ({
      hx, hy,
      x: hx < 0 ? frame.left : hx > 0 ? frame.right : middle.x,
      y: hy < 0 ? frame.top : hy > 0 ? frame.bottom : middle.y,
    }));
  }

  /** The topmost item at a place. Inside a shape counts when no line is near. */
  private itemAt({ x, y }: Point) {
    const reach = 8 / this.zoom;
    const spot = { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach };
    const near = this.entries.filter(({ box }) => overlaps(box, spot)).map(({ item }) => item).reverse();
    return near.find((item) => touches(item, x, y, x, y, reach))
      ?? near.find((item) => {
        const frame = frameOf(item);
        return (item.kind === "rect" || item.kind === "ellipse") &&
          x > frame.left && x < frame.right && y > frame.top && y < frame.bottom;
      });
  }

  /* --------------------------------------------------------------- actions */

  private start(event: PointerEvent, at: Point) {
    // The other end of a pen is an eraser.
    const tool = event.pointerType === "pen" && event.buttons & 32 ? "eraser" : this.state.tool;
    if (tool !== "select" && this.selection.size) this.select([]);
    if (tool === "pen") {
      this.action = { type: "write", points: [], id: crypto.randomUUID(), position: this.nextPosition(), fixed: 0 };
      this.write(at, event);
    } else if (tool === "eraser") {
      this.action = { type: "erase", at, erased: new Set() };
      this.erase(at);
    } else if (tool === "select") {
      const reach = (event.pointerType === "mouse" ? 9 : 16) / this.zoom;
      const handle = this.handles()
        .map((candidate) => ({ candidate, far: Math.hypot(candidate.x - at.x, candidate.y - at.y) }))
        .filter(({ far }) => far < reach).sort((a, b) => a.far - b.far)[0]?.candidate;
      const frame = this.selectionFrame();
      const around = frame && grow(frame, 10 / this.zoom);
      if (handle) {
        const items = this.selectedItems();
        this.hide(this.selection);
        this.action = { type: "resize", from: at, frame: frame!, handle, items };
      } else if (around && at.x > around.left && at.x < around.right && at.y > around.top && at.y < around.bottom) {
        this.action = { type: "move", from: at, frame: frame!, dx: 0, dy: 0, tap: true };
      } else {
        this.select([]);
        this.action = { type: "loop", loop: [at.x, at.y] };
      }
    } else {
      this.action = { type: "shape", from: at, item: null };
    }
    this.ask();
  }

  private move(event: PointerEvent, at: Point) {
    const action = this.action!;
    if (action.type === "write") {
      for (const each of everyMove(event)) this.write(this.at(each), each);
      // Where the browser thinks the pen will be when this is on the screen.
      this.expected = (event.getPredictedEvents?.() ?? []).slice(0, 3).flatMap((each) => {
        const { x, y } = this.at(each);
        return [x, y, this.pressureOf(each)];
      });
    } else if (action.type === "erase") {
      for (const each of everyMove(event)) this.erase(this.at(each));
    } else if (action.type === "loop") {
      action.loop.push(at.x, at.y);
    } else if (action.type === "move") {
      const [dx, dy] = [at.x - action.from.x, at.y - action.from.y];
      if (action.tap && Math.hypot(dx, dy) * this.zoom < 4) return;
      if (action.tap) this.hide(this.selection);
      action.tap = false;
      [action.dx, action.dy] = this.keepOnPage(action.frame, dx, dy);
    } else if (action.type === "resize") {
      action.items = this.resized(action, at, event.shiftKey);
    } else if (action.type === "shape") {
      action.item = this.shape(action.from, at, event.shiftKey);
    }
    this.ask();
  }

  /** Ends what is going on and keeps the result. */
  private finish() {
    const action = this.action;
    if (!action) return;
    this.action = null;
    this.expected = [];
    if (this.pointer !== null) this.release(this.pointer);
    this.pointer = null;
    this.onWriting(false);

    if (action.type === "write") {
      this.commit([{ before: null, after: this.strokeOf(action) }]);
    } else if (action.type === "erase") {
      const erased = this.entries.filter(({ item }) => action.erased.has(item.id));
      this.hidden.clear();
      this.commit(erased.map(({ item }) => ({ before: item, after: null })));
    } else if (action.type === "shape") {
      const { x, y } = action.from;
      // A tap gives a shape of a usual size.
      const after = action.item ?? this.shape(action.from, { x: Math.min(PAGE_WIDTH, x + 180), y: y + 110 }, false);
      this.commit([{ before: null, after }]);
      this.update({ tool: "select" });
      this.select([after.id]);
    } else if (action.type === "loop") {
      const [x, y] = action.loop;
      const { left, top, right, bottom } = action.loop.reduce(
        (box, value, i) => i % 2
          ? { ...box, top: Math.min(box.top, value), bottom: Math.max(box.bottom, value) }
          : { ...box, left: Math.min(box.left, value), right: Math.max(box.right, value) },
        { left: x, right: x, top: y, bottom: y },
      );
      if (Math.max(right - left, bottom - top) * this.zoom < 8) this.pick({ x, y });
      else {
        const loop = { left, top, right, bottom };
        this.select(this.entries.filter(({ item, box }) => overlaps(box, loop) && isCircled(item, action.loop)).map(({ item }) => item.id));
      }
    } else if (action.type === "move") {
      if (action.tap) this.pick(action.from);
      else {
        const items = this.selectedItems();
        this.unhide();
        this.commit(items.map((before) => ({ before, after: moveItem(before, action.dx, action.dy) })));
      }
    } else {
      this.unhide();
      this.commit(action.items.flatMap((after) => {
        const before = this.byId.get(after.id)?.item;
        return before && before !== after ? [{ before, after }] : [];
      }));
    }
    this.ask();
  }

  /** Ends what is going on as if it had not happened. */
  private cancel() {
    const action = this.action;
    if (!action) return;
    this.action = null;
    this.expected = [];
    if (this.pointer !== null) this.release(this.pointer);
    this.pointer = null;
    this.onWriting(false);
    if (action.type === "write") this.touch(boxOf(this.strokeOf(action)));
    this.unhide();
    this.ask();
  }

  private pick(at: Point) {
    const item = this.itemAt(at);
    this.select(item ? [item.id] : []);
  }

  private hide(ids: Iterable<string>) {
    for (const id of ids) {
      this.hidden.add(id);
      this.touch(this.byId.get(id)!.box);
    }
  }

  private unhide() {
    for (const id of this.hidden) {
      const entry = this.byId.get(id);
      if (entry) this.touch(entry.box);
    }
    this.hidden.clear();
  }

  private pressureOf(event: PointerEvent) {
    // Only a pen can press. Some phones report odd numbers for a finger.
    return event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 0.5;
  }

  private write(at: Point, event: PointerEvent) {
    const action = this.action as Extract<Action, { type: "write" }>;
    const { points } = action;
    const pressure = this.pressureOf(event);
    const last = points.length - 3;
    if (last < 0) {
      points.push(at.x, at.y, pressure);
      return;
    }
    // Evens out a trembling hand a little. The expected points make up for the delay.
    const x = points[last] + (at.x - points[last]) * 0.7;
    const y = points[last + 1] + (at.y - points[last + 1]) * 0.7;
    if (Math.hypot(x - points[last], y - points[last + 1]) * this.zoom < 0.6) {
      // A pen lands lightly and then presses.
      if (points.length === 3) points[2] = Math.max(points[2], pressure);
      return;
    }
    points.push(x, y, points[last + 2] + (pressure - points[last + 2]) * 0.4);

    if (points.length >= MAX_POINTS * 3) {
      this.action = null;
      this.commit([{ before: null, after: this.strokeOf(action) }]);
      this.action = { type: "write", points: points.slice(-3), id: crypto.randomUUID(), position: this.nextPosition(), fixed: 0 };
    }
  }

  private strokeOf(action: Extract<Action, { type: "write" }>) {
    const { color, size } = this.state;
    return makeStroke({ id: action.id, position: action.position, color, size }, action.points);
  }

  private erase(to: Point) {
    const action = this.action as Extract<Action, { type: "erase" }>;
    const { x, y } = action.at;
    const reach = 7 / this.zoom;
    const way = grow({ left: Math.min(x, to.x), right: Math.max(x, to.x), top: Math.min(y, to.y), bottom: Math.max(y, to.y) }, reach);
    for (const { item, box } of this.entries) {
      if (!overlaps(box, way) || action.erased.has(item.id)) continue;
      if (!touches(item, x, y, to.x, to.y, reach)) continue;
      action.erased.add(item.id);
      this.hide([item.id]);
    }
    action.at = to;
  }

  private shape(from: Point, to: Point, even: boolean): InkItem {
    let [w, h] = [to.x - from.x, to.y - from.y];
    const kind = this.state.tool as Exclude<InkKind, "stroke">;
    const straight = kind === "line" || kind === "arrow";
    if (even && straight) {
      const angle = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * (Math.PI / 4);
      const length = Math.hypot(w, h);
      [w, h] = [length * Math.cos(angle), length * Math.sin(angle)];
    } else if (even) {
      const length = Math.max(Math.abs(w), Math.abs(h));
      [w, h] = [length * (Math.sign(w) || 1), length * (Math.sign(h) || 1)];
    }
    const { color, size } = this.state;
    const action = this.action as { item?: InkItem | null } | null;
    return {
      id: action?.item?.id ?? crypto.randomUUID(), position: action?.item?.position ?? this.nextPosition(),
      kind, color, size, points: null, w: straight ? w : Math.abs(w), h: straight ? h : Math.abs(h),
      x: straight ? from.x : Math.min(from.x, from.x + w), y: straight ? from.y : Math.min(from.y, from.y + h),
    };
  }

  private resized({ from, frame, handle: { hx, hy } }: Extract<Action, { type: "resize" }>, at: Point, even: boolean) {
    const items = this.selectedItems();
    const [dx, dy] = [at.x - from.x, at.y - from.y];
    const [only] = items;
    if (items.length === 1 && (only.kind === "line" || only.kind === "arrow")) {
      return [hx < 0
        ? { ...only, x: only.x + dx, y: only.y + dy, w: only.w - dx, h: only.h - dy }
        : { ...only, w: only.w + dx, h: only.h + dy }];
    }
    const [width, height] = [frame.right - frame.left, frame.bottom - frame.top];
    const stretch = (length: number, change: number) => (length < 1 ? 1 : Math.max(Math.min(8, length), length + change) / length);
    let sx = hx ? stretch(width, hx * dx) : 1;
    let sy = hy ? stretch(height, hy * dy) : 1;
    // Writing keeps its proportions when you pull a corner.
    if (hx && hy && (even || items.some((item) => item.kind === "stroke"))) {
      sx = sy = width < 1 ? sy : height < 1 ? sx : Math.max(sx, sy);
    }
    return items.map((item) => scaleItem(item, hx < 0 ? frame.right : frame.left, hy < 0 ? frame.bottom : frame.top, sx, sy));
  }

  /* --------------------------------------------------------------- pointer */

  /** From the window to the page. */
  private toPage(left: number, top: number): Point {
    const { x, y } = this.scrolled();
    return { x: (left + x / this.ratio) / this.zoom, y: (top + y / this.ratio) / this.zoom };
  }

  private corner = { left: 0, top: 0 };
  private at(event: PointerEvent): Point {
    const { x, y } = this.toPage(event.clientX - this.corner.left, event.clientY - this.corner.top);
    return { x: clamp(x, 0, PAGE_WIDTH), y: Math.max(0, y) };
  }

  /** Keeps getting the moves of a pointer that leaves the page. */
  private hold(pointer: number) {
    try {
      this.parts.live.setPointerCapture(pointer);
    } catch {
      // The browser no longer knows this pointer. Writing works without it.
    }
  }

  private release(pointer: number) {
    if (this.parts.live.hasPointerCapture(pointer)) this.parts.live.releasePointerCapture(pointer);
  }

  private listen() {
    const { live, scroller } = this.parts;
    const options = { signal: this.stop.signal };
    const still = { ...options, passive: false };
    live.addEventListener("pointerdown", (event) => this.onDown(event), options);
    live.addEventListener("pointermove", (event) => this.onMove(event), options);
    live.addEventListener("pointerup", (event) => this.onUp(event, false), options);
    live.addEventListener("pointercancel", (event) => this.onUp(event, true), options);
    // Otherwise the browser may start to select or drag things and take the pen away.
    live.addEventListener("mousedown", (event) => event.preventDefault(), options);
    window.addEventListener("pointerdown", (event) => (this.pressedOutside = event.target !== live), { ...options, capture: true });
    window.addEventListener("pointerup", () => (this.pressedOutside = false), { ...options, capture: true });
    live.addEventListener("contextmenu", (event) => event.preventDefault(), options);
    // Keeps iPads from turning writing into text, and phones from selecting or zooming.
    live.addEventListener("touchstart", (event) => event.preventDefault(), still);
    scroller.addEventListener("scroll", () => this.ask(), options);
    scroller.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      this.corner = scroller.getBoundingClientRect();
      this.zoomAt(this.zoom * Math.exp(-clamp(event.deltaY, -60, 60) * 0.006), event.clientX, event.clientY);
    }, still);
  }

  private onDown(event: PointerEvent) {
    this.corner = this.parts.scroller.getBoundingClientRect();
    this.parts.live.focus({ preventScroll: true });
    this.glide.time = 0;
    if (event.pointerType === "touch") {
      // The hand that holds the pen.
      if (this.action && this.pointer !== null && !this.touches.has(this.pointer)) return;
      if (event.timeStamp - this.lastPen < 500) return;
      this.hold(event.pointerId);
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.glide = { x: 0, y: 0, time: 0, moved: false };
      if (this.touches.size > 1) return this.cancel();
      if (!this.state.finger) return;
    } else {
      // Only the tip or the eraser of a pen, and the left button of a mouse. When the tip
      // comes down while another button is held, that is a move: see onMove.
      if (!(event.buttons & 33)) return;
      if (this.action && !this.touches.size) {
        // Some systems send a pen as a mouse as well.
        if (event.pointerType === "mouse" && event.timeStamp - this.lastPen < 1000) return;
        // Drawing tablets can lose the event for lifting the pen. Keep that stroke and go on.
        this.finish();
      }
      if (event.pointerType === "pen") {
        this.lastPen = event.timeStamp;
        // Whoever has a pen rests a hand on the screen, so fingers stop writing.
        if (!this.fingerChosen && this.state.finger) this.update({ finger: false });
      }
      this.cancel();
      this.touches.clear();
    }
    this.hold(event.pointerId);
    this.pointer = event.pointerId;
    this.onWriting(true);
    this.start(event, this.at(event));
  }

  private onMove(event: PointerEvent) {
    if (event.pointerType === "pen") this.lastPen = event.timeStamp;
    if (event.pointerType !== "touch") {
      const pressed = (event.buttons & 33) !== 0;
      if (!pressed) this.pressedOutside = false;
      // The pen was lifted, and nobody said so.
      if (!pressed && this.action && event.pointerId === this.pointer) return this.finish();
      // It is down, but the start was lost or the system cut the stroke: go on writing.
      const writes = this.state.tool === "pen" || this.state.tool === "eraser";
      if (pressed && !this.action && writes && !this.pressedOutside) return this.onDown(event);
    }
    if (event.pointerId === this.pointer && this.action) return this.move(event, this.at(event));
    if (this.touches.has(event.pointerId)) this.pan(event);
  }

  private onUp(event: PointerEvent, cancelled: boolean) {
    const touch = this.touches.delete(event.pointerId);
    if (event.pointerId === this.pointer) {
      // When the system takes a finger away, it was a gesture. A pen was writing.
      if (cancelled && touch) this.cancel();
      else {
        if (this.action?.type === "write" && !cancelled) this.landed(this.at(event));
        this.finish();
      }
    } else if (touch && !this.touches.size && this.glide.moved && event.timeStamp - this.glide.time < 60) {
      this.coast();
    }
  }

  /** The stroke ends exactly where the pen left the page. */
  private landed({ x, y }: Point) {
    const { points } = this.action as Extract<Action, { type: "write" }>;
    const last = points.length - 3;
    if (Math.hypot(x - points[last], y - points[last + 1]) * this.zoom > 0.6) points.push(x, y, points[last + 2]);
  }

  /** One finger moves the page, two also zoom it. */
  private pan(event: PointerEvent) {
    const { scroller } = this.parts;
    const before = [...this.touches.values()];
    const old = this.touches.get(event.pointerId)!;
    const [dx, dy] = [event.clientX - old.x, event.clientY - old.y];
    if (!this.glide.moved && this.touches.size === 1 && Math.hypot(dx, dy) < 8) return;
    this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (before.length === 1) {
      const passed = Math.max(1, event.timeStamp - this.glide.time);
      if (this.glide.moved) {
        this.glide.x = this.glide.x * 0.6 + (dx / passed) * 0.4;
        this.glide.y = this.glide.y * 0.6 + (dy / passed) * 0.4;
      }
      this.glide.moved = true;
      this.glide.time = event.timeStamp;
      scroller.scrollBy(-dx, -dy);
      return;
    }
    const after = [...this.touches.values()];
    const spread = ([a, b]: Point[]) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const [a, b] = after;
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    scroller.scrollBy((before[0].x + before[1].x) / 2 - middle.x, (before[0].y + before[1].y) / 2 - middle.y);
    this.zoomAt((this.zoom * spread(after)) / spread(before), middle.x, middle.y);
  }

  private coast() {
    let last = performance.now();
    this.glide.time = last;
    const { time } = this.glide;
    const step = (now: number) => {
      // A new touch sets another time.
      if (this.glide.time !== time || this.stop.signal.aborted) return;
      const passed = Math.min(40, now - last);
      last = now;
      this.parts.scroller.scrollBy(-this.glide.x * passed, -this.glide.y * passed);
      const slower = Math.exp(-passed / 325);
      this.glide.x *= slower;
      this.glide.y *= slower;
      if (Math.hypot(this.glide.x, this.glide.y) > 0.02) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------ size, zoom */

  private measure() {
    const { scroller, stage, base, live } = this.parts;
    const { clientWidth: width, clientHeight: height } = scroller;
    if (!width || !height) return;
    const first = this.shown.zoom === 0;
    const filled = !first && this.zoom === this.fit;
    const place = { x: scroller.scrollLeft / this.zoom, y: scroller.scrollTop / this.zoom };
    this.ratio = Math.min(3, window.devicePixelRatio || 1);
    stage.style.width = `${width}px`;
    stage.style.height = `${height}px`;
    for (const canvas of [base, live]) {
      canvas.width = Math.round(width * this.ratio);
      canvas.height = Math.round(height * this.ratio);
    }
    this.fit = width / PAGE_WIDTH;
    if (first) {
      const right = this.entries.reduce((far, { box }) => Math.max(far, box.right), 0);
      this.zoom = clamp(width / (right + 24), this.fit, Math.max(this.fit, READABLE));
    } else {
      this.zoom = filled ? this.fit : clamp(this.zoom, this.fit, MAX_ZOOM);
    }
    this.stale = true;
    this.grow();
    // What you were reading stays at the top, also when the page gets larger.
    scroller.scrollTo(place.x * this.zoom, place.y * this.zoom);
    this.update({ zoom: Math.round((this.zoom / this.fit) * 100) });
    // Now and not in the next frame: a canvas is empty after its size was set.
    this.frame();
  }

  /** Makes the page a good part of a window longer than what is on it. */
  private grow() {
    const { scroller, sizer } = this.parts;
    const window = scroller.clientHeight / this.zoom;
    const end = this.entries.reduce((far, { box }) => Math.max(far, box.bottom), 0);
    const height = Math.max(end + window * 0.8, window, scroller.scrollTop / this.zoom + window);
    sizer.style.width = `${Math.floor(PAGE_WIDTH * this.zoom + 0.01)}px`;
    sizer.style.height = `${Math.floor(height * this.zoom)}px`;
    this.ask();
  }

  /** Zooms and keeps this place of the window where it is. */
  private zoomAt(zoom: number, clientX: number, clientY: number) {
    const next = clamp(zoom, this.fit, Math.max(this.fit, MAX_ZOOM));
    if (next === this.zoom) return;
    const [left, top] = [clientX - this.corner.left, clientY - this.corner.top];
    const place = this.toPage(left, top);
    this.zoom = next;
    this.grow();
    this.parts.scroller.scrollTo(place.x * next - left, place.y * next - top);
    this.update({ zoom: Math.round((next / this.fit) * 100) });
  }

  zoomBy(factor: number) {
    this.corner = this.parts.scroller.getBoundingClientRect();
    const { clientWidth, clientHeight } = this.parts.scroller;
    this.zoomAt(this.zoom * factor, this.corner.left + clientWidth / 2, this.corner.top + clientHeight / 2);
  }

  /* --------------------------------------------------------------- drawing */

  private scrolled() {
    const { scrollLeft, scrollTop } = this.parts.scroller;
    return { x: Math.round(scrollLeft * this.ratio), y: Math.round(scrollTop * this.ratio) };
  }

  /** This part of the lower canvas is no longer right. */
  private touch(box: Box) {
    this.dirty = this.dirty ? union(this.dirty, box) : box;
    this.ask();
  }

  private ask() {
    this.frameRequest ||= requestAnimationFrame(() => {
      this.frameRequest = 0;
      this.frame();
    });
  }

  private usePage(context: CanvasRenderingContext2D) {
    const scale = this.zoom * this.ratio;
    context.setTransform(scale, 0, 0, scale, -this.shown.x, -this.shown.y);
  }

  private frame() {
    const { width, height } = this.parts.base;
    const { x, y } = this.scrolled();
    const [dx, dy] = [x - this.shown.x, y - this.shown.y];
    if (this.zoom !== this.shown.zoom || Math.abs(dx) >= width || Math.abs(dy) >= height) this.stale = true;
    this.shown = { x, y, zoom: this.zoom };

    if (this.stale) this.paint(0, 0, width, height);
    else {
      if (dx || dy) {
        this.base.setTransform(1, 0, 0, 1, 0, 0);
        this.base.globalCompositeOperation = "copy";
        this.base.drawImage(this.parts.base, -dx, -dy);
        this.base.globalCompositeOperation = "source-over";
        if (dy) this.paint(0, dy > 0 ? height - dy : 0, width, Math.abs(dy));
        if (dx) this.paint(dx > 0 ? width - dx : 0, 0, Math.abs(dx), height);
      }
      if (this.dirty) {
        const scale = this.zoom * this.ratio;
        const left = Math.max(0, Math.floor(this.dirty.left * scale - x));
        const top = Math.max(0, Math.floor(this.dirty.top * scale - y));
        const right = Math.min(width, Math.ceil(this.dirty.right * scale - x));
        const bottom = Math.min(height, Math.ceil(this.dirty.bottom * scale - y));
        if (right > left && bottom > top) this.paint(left, top, right - left, bottom - top);
      }
      this.usePage(this.base);
      for (const { item } of this.fresh) if (!this.hidden.has(item.id)) drawItem(this.base, item);
    }
    this.stale = false;
    this.dirty = null;
    this.fresh = [];
    this.drawLive();
  }

  /** Draws one part of the lower canvas again, given in its pixels. */
  private paint(left: number, top: number, width: number, height: number) {
    const context = this.base;
    const scale = this.zoom * this.ratio;
    const seen = {
      left: (left + this.shown.x) / scale, top: (top + this.shown.y) / scale,
      right: (left + width + this.shown.x) / scale, bottom: (top + height + this.shown.y) / scale,
    };
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.beginPath();
    context.rect(left, top, width, height);
    context.clip();
    context.clearRect(left, top, width, height);
    this.usePage(context);
    for (const { item, box } of this.entries) {
      if (overlaps(box, seen) && !this.hidden.has(item.id)) drawItem(context, item);
    }
    const { action } = this;
    if (action?.type === "write" && action.fixed) this.drawWriting(context, action.points, 0, action.fixed);
    context.restore();
  }

  private drawWriting(context: CanvasRenderingContext2D, points: number[], from: number, to?: number) {
    const path = new Path2D();
    addStroke(path, points, this.state.size, from, to);
    context.fillStyle = this.state.color;
    context.fill(path);
  }

  private drawLive() {
    const { live: context, action, zoom } = this;
    const { width, height } = this.parts.live;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    this.usePage(context);

    if (action?.type === "write") {
      // The older part of a long stroke moves to the lower canvas, so that it costs
      // the same to go on with a stroke no matter how long it already is.
      const settled = action.points.length / 3 - 10;
      if (settled - action.fixed > 120) {
        this.usePage(this.base);
        this.drawWriting(this.base, action.points, action.fixed, settled);
        action.fixed = settled;
      }
      this.drawWriting(context, this.expected.length ? [...action.points, ...this.expected] : action.points, action.fixed);
    } else if (action?.type === "shape" && action.item) {
      drawItem(context, action.item);
    } else if (action?.type === "erase") {
      context.beginPath();
      context.arc(action.at.x, action.at.y, 7 / zoom, 0, Math.PI * 2);
      context.strokeStyle = ACCENT;
      context.lineWidth = 1.5 / zoom;
      context.stroke();
    } else if (action?.type === "loop") {
      context.beginPath();
      for (let i = 0; i < action.loop.length; i += 2) context.lineTo(action.loop[i], action.loop[i + 1]);
      context.fillStyle = "rgb(169 212 255 / 0.08)";
      context.fill();
      context.strokeStyle = ACCENT;
      context.lineWidth = 1.5 / zoom;
      context.setLineDash([6 / zoom, 5 / zoom]);
      context.stroke();
      context.setLineDash([]);
    }
    if (this.selection.size) this.drawSelection(context);
    this.placeBar();
  }

  private drawSelection(context: CanvasRenderingContext2D) {
    const { action, zoom } = this;
    const [dx, dy] = action?.type === "move" ? [action.dx, action.dy] : [0, 0];
    const items = action?.type === "resize" ? action.items : this.selectedItems();
    if (action?.type === "resize" || (action?.type === "move" && !action.tap)) {
      const scale = zoom * this.ratio;
      const seen = {
        left: this.shown.x / scale - dx, top: this.shown.y / scale - dy,
        right: (this.shown.x + this.parts.live.width) / scale - dx, bottom: (this.shown.y + this.parts.live.height) / scale - dy,
      };
      for (const item of items) if (overlaps(boxOf(item), seen)) drawItem(context, item, dx, dy);
    }
    const frame = unionAll(items.map(frameOf));
    if (!frame) return;
    context.strokeStyle = ACCENT;
    context.lineWidth = 1.5 / zoom;
    const { left, top, right, bottom } = grow(frame, 10 / zoom);
    context.strokeRect(left + dx, top + dy, right - left, bottom - top);
    if (action) return;
    context.fillStyle = "#000";
    for (const handle of this.handles()) {
      context.beginPath();
      context.arc(handle.x, handle.y, 5 / zoom, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
  }

  /** Puts the buttons above the selection, or below when there is no room. */
  private placeBar() {
    const { bar, scroller } = this.parts;
    const frame = this.action ? null : this.selectionFrame();
    bar.hidden = !frame;
    if (!frame) return;
    const scale = (value: number, shift: number) => value * this.zoom - shift / this.ratio;
    const { offsetWidth, offsetHeight } = bar;
    const middle = (scale(frame.left, this.shown.x) + scale(frame.right, this.shown.x)) / 2;
    const above = scale(frame.top, this.shown.y) - offsetHeight - 24;
    const below = scale(frame.bottom, this.shown.y) + 24;
    const left = clamp(middle - offsetWidth / 2, 8, scroller.clientWidth - offsetWidth - 8);
    const top = clamp(above >= 8 ? above : below, 8, scroller.clientHeight - offsetHeight - 8);
    bar.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
}

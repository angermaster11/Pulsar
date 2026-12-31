"use client";

import { useEffect, useRef, type RefObject } from "react";
import { BOTTOM, draw, HALF_WIDTH, poseFor, TOP, type Activity, type Pose } from "./companion-drawing";
import { savedOutfit, type OutfitId } from "./outfits";
import "./companion.css";

// The AI you talk to on Home: a small floating robot. Its pose, light and face
// follow what it is doing, and its mouth follows the sound of its voice.

/** The robot does not get bigger than this, however much room there is. */
const LARGEST = 1.45;

/** Fills the space it is given, and glides when that space changes. */
export function Companion({ activity, level, outfit }: {
  activity: Activity;
  /** How loud the voice is right now, 0 to 1. */
  level: RefObject<() => number>;
  /** The one chosen in Settings when left out. */
  outfit?: OutfitId;
}) {
  const space = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const doing = useRef(activity);
  const wearing = useRef<OutfitId>("classic");
  const repaint = useRef(() => {});

  useEffect(() => {
    doing.current = activity;
    repaint.current();
  }, [activity]);
  useEffect(() => {
    wearing.current = outfit ?? savedOutfit();
    repaint.current();
  }, [outfit]);

  useEffect(() => {
    // Kept here: React empties the refs before it stops this effect.
    const holder = space.current!;
    const canvas = canvasRef.current!;
    const c = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer: [number, number] = [0, 0];
    const goal = { x: 0, y: 0, scale: 1 };
    let place: typeof goal | null = null;
    let pose: Pose | null = null;
    let ratio = 1;
    let frame = 0;
    let last = 0;
    let loud = 0;
    let nextBlink = 2;

    const approach = <T extends Record<string, number>>(now: T, to: T, amount: number) => {
      for (const key in now) now[key] = (now[key] + (to[key] - now[key]) * amount) as T[typeof key];
    };

    const paint = (seconds: number) => {
      const calm = still.matches;
      const passed = Math.min(0.1, Math.max(0, seconds - last));
      last = seconds;
      const ease = (speed: number) => (calm ? 1 : 1 - Math.exp(-passed * speed));
      const heard = calm ? (doing.current === "speaking" ? 0.35 : 0) : level.current();
      loud += (heard - loud) * ease(heard > loud ? 32 : 16);

      const target = poseFor(doing.current, seconds, loud, pointer);
      if (!pose) pose = target;
      approach(pose, target, ease(7));
      if (!place) place = { ...goal };
      approach(place, goal, ease(6));

      if (seconds > nextBlink + 0.18) nextBlink = seconds + 1.8 + Math.random() * 3.5;
      const lid = calm || seconds < nextBlink ? 1 : Math.abs(((seconds - nextBlink) / 0.18) * 2 - 1);

      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      c.translate(place.x, place.y);
      c.scale(place.scale, place.scale);
      draw(c, pose, seconds, loud, lid, wearing.current);
    };
    const loop = (time: number) => {
      paint(time / 1000);
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      if (still.matches) paint(0);
      else frame = requestAnimationFrame(loop);
    };
    repaint.current = () => still.matches && paint(0);

    const resize = new ResizeObserver(() => {
      const all = canvas.getBoundingClientRect();
      const mine = holder.getBoundingClientRect();
      if (!all.width || !all.height) return;
      ratio = Math.min(2, window.devicePixelRatio);
      const [width, height] = [Math.round(all.width * ratio), Math.round(all.height * ratio)];
      // Setting the size clears the canvas, even to the same size.
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      goal.scale = Math.max(0.1, Math.min(LARGEST, mine.height / (BOTTOM - TOP), mine.width / (HALF_WIDTH * 2)));
      goal.x = mine.left - all.left + mine.width / 2;
      goal.y = mine.top - all.top + mine.height / 2 - ((TOP + BOTTOM) / 2) * goal.scale;
      start();
    });
    resize.observe(canvas);
    resize.observe(holder);

    const look = (event: PointerEvent) => {
      const all = canvas.getBoundingClientRect();
      pointer[0] = Math.max(-1, Math.min(1, (event.clientX - all.left - goal.x) / 420));
      pointer[1] = Math.max(-1, Math.min(1, (event.clientY - all.top - goal.y) / 420));
    };
    window.addEventListener("pointermove", look);
    still.addEventListener("change", start);

    return () => {
      cancelAnimationFrame(frame);
      repaint.current = () => {};
      resize.disconnect();
      window.removeEventListener("pointermove", look);
      still.removeEventListener("change", start);
    };
  }, [level]);

  return (
    <div ref={space} className="companion" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}

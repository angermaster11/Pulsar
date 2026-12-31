"use client";

import { useEffect, useRef } from "react";

// A pulsar: a spinning star whose magnetic axis is tilted, so its two beams
// sweep around like a lighthouse. The disc is the wind it throws off, which
// ripples outward as the star turns. Lengths are in star radii.
const SPIN = 0.95; // radians per second
const AXIS_TILT = 0.62;
const CAMERA_PITCH = 0.36;
const CAMERA_ROLL = -0.24;
const CAMERA_DISTANCE = 20;
const RINGS = 30;
const RING_STEPS = 120;
const STEPS_PER_STROKE = 5;
const BEAM_LENGTH = 11;
const BEAM_CONES = 14;

type Vec = [number, number, number];
type Point = { x: number; y: number; near: number };

const add = (a: Vec, b: Vec, scale: number): Vec => [
  a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale,
];

function draw(
  c: CanvasRenderingContext2D, width: number, height: number, focus: [number, number], time: number,
) {
  const centerX = width * focus[0];
  const centerY = height * focus[1];
  const unit = Math.min(width, height) * 0.088;
  const turn = time * SPIN;

  /** Screen position; near is positive in front of the star's centre. */
  const project = ([x, y, z]: Vec): Point => {
    const up = y * Math.cos(CAMERA_PITCH) - z * Math.sin(CAMERA_PITCH);
    const near = z * Math.cos(CAMERA_PITCH) + y * Math.sin(CAMERA_PITCH);
    const scale = (unit * CAMERA_DISTANCE) / (CAMERA_DISTANCE - near);
    return {
      x: centerX + (x * Math.cos(CAMERA_ROLL) - up * Math.sin(CAMERA_ROLL)) * scale,
      y: centerY - (x * Math.sin(CAMERA_ROLL) + up * Math.cos(CAMERA_ROLL)) * scale,
      near,
    };
  };

  // Magnetic axis, and two directions square to it.
  const [sinT, cosT] = [Math.sin(AXIS_TILT), Math.cos(AXIS_TILT)];
  const axis: Vec = [sinT * Math.cos(turn), cosT, sinT * Math.sin(turn)];
  const side: Vec = [cosT * Math.cos(turn), -sinT, cosT * Math.sin(turn)];
  const across: Vec = [-Math.sin(turn), 0, Math.cos(turn)];
  const towardUs = project(axis).near;
  const flash = Math.abs(towardUs) ** 5;

  c.clearRect(0, 0, width, height);
  c.globalCompositeOperation = "lighter";
  c.lineCap = "round";

  // Strokes are split into those behind the star and those in front of it.
  const layers: (() => void)[][] = [[], []];
  const line = (points: Point[], color: string, alpha: number, thickness: number) => {
    if (alpha < 0.012) return;
    const middle = points[points.length >> 1];
    layers[middle.near > 0 ? 1 : 0].push(() => {
      c.beginPath();
      points.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.strokeStyle = `rgb(${color} / ${alpha})`;
      c.lineWidth = thickness;
      c.stroke();
    });
  };

  // The rippling wind.
  for (let ring = 0; ring < RINGS; ring++) {
    const out = ring / (RINGS - 1);
    const radius = 2 + out * 8.5;
    const swell = 0.75 * Math.min(1, (radius - 1.4) / 3.5);
    const heightAt = (angle: number) => Math.cos(angle - turn + radius * 1.35);
    const fade = Math.min(1, (1 - out) * 1.5) * Math.min(1, out * 6 + 0.3);
    for (let start = 0; start < RING_STEPS; start += STEPS_PER_STROKE) {
      const points: Point[] = [];
      for (let i = start; i <= start + STEPS_PER_STROKE; i++) {
        const angle = (i / RING_STEPS) * Math.PI * 2;
        points.push(project([
          radius * Math.cos(angle), swell * heightAt(angle), radius * Math.sin(angle),
        ]));
      }
      const middle = ((start + STEPS_PER_STROKE / 2) / RING_STEPS) * Math.PI * 2;
      const crest = ((heightAt(middle) + 1) / 2) ** 2;
      line(points, "150 200 255", fade * (0.09 + 0.62 * crest), 0.8 + crest * 0.8);
    }
  }

  // Magnetic field lines, which turn with the star.
  for (const reach of [2.5, 3.9]) {
    for (let i = 0; i < 10; i++) {
      const around = (i / 10) * Math.PI * 2;
      const outward = add([0, 0, 0], side, Math.cos(around));
      const direction = add(outward, across, Math.sin(around));
      const first = Math.asin(Math.sqrt(1 / reach));
      for (let part = 0; part < 8; part++) {
        const points = [0, 1, 2, 3, 4].map((step) => {
          const angle = first + ((part + step / 4) / 8) * (Math.PI - 2 * first);
          const r = reach * Math.sin(angle) ** 2;
          return project(add(add([0, 0, 0], axis, r * Math.cos(angle)), direction, r * Math.sin(angle)));
        });
        line(points, "190 205 255", 0.17, 0.9);
      }
    }
  }

  // Beams, each carrying two oscillating waves.
  for (const sign of [1, -1]) {
    const facing = towardUs * sign;
    const power = 0.45 + 0.55 * Math.max(0, facing);
    layers[facing > 0 ? 1 : 0].push(() => {
      const from = project([0, 0, 0]);
      const to = project(add([0, 0, 0], axis, sign * BEAM_LENGTH));
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const [nx, ny] = [-(to.y - from.y) / length, (to.x - from.x) / length];
      const glow = c.createLinearGradient(from.x, from.y, to.x, to.y);
      glow.addColorStop(0, `rgb(215 235 255 / ${0.085 * power})`);
      glow.addColorStop(0.35, `rgb(130 190 255 / ${0.034 * power})`);
      glow.addColorStop(1, "rgb(90 150 255 / 0)");
      c.fillStyle = glow;
      // Many faint cones on top of each other give the beam a soft edge.
      for (let cone = 1; cone <= BEAM_CONES; cone++) {
        const spread = (cone / BEAM_CONES) ** 1.4 * 1.5;
        const [near, far] = [unit * 0.01 * spread, unit * 1.25 * spread];
        c.beginPath();
        c.moveTo(from.x + nx * near, from.y + ny * near);
        c.lineTo(to.x + nx * far, to.y + ny * far);
        c.lineTo(to.x - nx * far, to.y - ny * far);
        c.lineTo(from.x - nx * near, from.y - ny * near);
        c.fill();
      }
      for (const phase of [0, Math.PI]) {
        const wave = c.createLinearGradient(from.x, from.y, to.x, to.y);
        wave.addColorStop(0, `rgb(255 255 255 / ${0.9 * power})`);
        wave.addColorStop(1, "rgb(140 195 255 / 0)");
        c.strokeStyle = wave;
        c.lineWidth = 1.3;
        c.beginPath();
        for (let i = 0; i <= 110; i++) {
          const s = 1 + (i / 110) * (BEAM_LENGTH - 1);
          const swing = (0.03 + 0.055 * s) * Math.sin(s * 2.6 - time * 5 + phase);
          const p = project(add(add([0, 0, 0], axis, sign * s), across, swing));
          if (i) c.lineTo(p.x, p.y);
          else c.moveTo(p.x, p.y);
        }
        c.stroke();
      }
    });
  }

  const glowAt = (x: number, y: number, radius: number, color: string, alpha: number) => {
    const glow = c.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `rgb(${color} / ${alpha})`);
    glow.addColorStop(0.3, `rgb(${color} / ${alpha * 0.32})`);
    glow.addColorStop(1, `rgb(${color} / 0)`);
    c.fillStyle = glow;
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };

  layers[0].forEach((stroke) => stroke());
  glowAt(centerX, centerY, unit * (5 + 2.5 * flash), "95 160 255", 0.42 + 0.3 * flash);

  // The star's surface swells and shrinks as it oscillates.
  c.globalCompositeOperation = "source-over";
  c.beginPath();
  for (let i = 0; i <= 90; i++) {
    const angle = (i / 90) * Math.PI * 2;
    const r = unit * (1 + 0.022 * Math.sin(time * 2.4)
      + 0.007 * Math.sin(4 * angle + time * 2) + 0.005 * Math.sin(7 * angle - time * 3));
    c.lineTo(centerX + r * Math.cos(angle), centerY + r * Math.sin(angle));
  }
  const surface = c.createRadialGradient(
    centerX - unit * 0.25, centerY - unit * 0.3, 0, centerX, centerY, unit * 1.05,
  );
  surface.addColorStop(0, "#ffffff");
  surface.addColorStop(0.45, "#d9ebff");
  surface.addColorStop(0.82, "#7db8ff");
  surface.addColorStop(1, "#3f7fe0");
  c.fillStyle = surface;
  c.fill();

  c.globalCompositeOperation = "lighter";
  const pole = project(add([0, 0, 0], axis, towardUs > 0 ? 0.95 : -0.95));
  glowAt(pole.x, pole.y, unit * 1.3, "255 255 255", 0.9 * Math.abs(towardUs));
  layers[1].forEach((stroke) => stroke());
}

export function PulsarStar({ className, centered = false }: {
  className?: string;
  centered?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let width = 0;
    let height = 0;
    let visible = true;

    const paint = (seconds: number) => {
      // Beside the text on wide screens, above it on tall ones.
      const focus: [number, number] = centered
        ? [0.5, 0.5]
        : width > height ? [0.7, 0.45] : [0.5, 0.29];
      draw(context, width, height, focus, seconds);
    };
    const loop = (time: number) => {
      paint(time / 1000);
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      if (still.matches) paint(1);
      else if (visible) frame = requestAnimationFrame(loop);
    };
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      start();
    });
    resize.observe(canvas);
    // No drawing while scrolled out of view.
    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      start();
    });
    onScreen.observe(canvas);
    still.addEventListener("change", start);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      onScreen.disconnect();
      still.removeEventListener("change", start);
    };
  }, [centered]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

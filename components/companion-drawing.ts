import { outfit as findOutfit, type OutfitId } from "./outfits";

// How the robot on Home looks: a pose for each activity, and the drawing itself.
// Lengths are in units, with the centre of its head at 0, 0.
export const TOP = -112;
export const BOTTOM = 186;
export const HALF_WIDTH = 165;
const EAR = 101;

export type Activity = "idle" | "listening" | "thinking" | "speaking";
type Color = [number, number, number];

const LIGHT: Record<Activity, Color> = {
  idle: [169, 212, 255],
  listening: [126, 240, 208],
  thinking: [195, 176, 255],
  speaking: [255, 207, 143],
};

export type Pose = {
  /** Where the head turns, -1 to 1: right and down are positive. */
  yaw: number; pitch: number;
  /** Lean of the head, in radians. */
  tilt: number;
  /** Where the eyes look, on top of the turn of the head. */
  lookX: number; lookY: number;
  eyes: number;
  smile: number; mouth: number;
  leftX: number; leftY: number; leftTurn: number;
  rightX: number; rightY: number; rightTurn: number;
  /** How much of each activity's effect is showing. */
  listening: number; thinking: number; speaking: number;
  red: number; green: number; blue: number;
};

const REST = {
  yaw: 0, pitch: 0, tilt: 0, lookX: 0, lookY: 0, eyes: 1, smile: 1, mouth: 15,
  leftX: -88, leftY: 128, leftTurn: 0.25, rightX: 88, rightY: 128, rightTurn: -0.25,
  listening: 0, thinking: 0, speaking: 0,
};

export function poseFor(activity: Activity, time: number, level: number, pointer: [number, number]): Pose {
  const [red, green, blue] = LIGHT[activity];
  const base = { ...REST, red, green, blue };
  switch (activity) {
    // Leans in with a hand behind its ear, and nods along with your voice.
    case "listening":
      return {
        ...base, listening: 1, yaw: -0.25, pitch: 0.1 + level * 0.35, tilt: 0.13, eyes: 1.16, smile: 0.7, mouth: 11,
        rightX: 134, rightY: 14, rightTurn: 0.3,
      };
    // Looks up and away with a hand on its chin.
    case "thinking":
      return {
        ...base, thinking: 1, yaw: 0.35 + 0.12 * Math.sin(time * 0.9), pitch: -0.35, tilt: -0.09,
        lookX: 0.75 + 0.25 * Math.sin(time * 1.3), lookY: -0.9, eyes: 0.82, smile: -0.25, mouth: 7,
        leftX: -48, leftY: 142, leftTurn: 1.1,
        rightX: 40, rightY: 86 + 3 * Math.max(0, Math.sin(time * 5)), rightTurn: -0.9,
      };
    // Talks with its hands.
    case "speaking":
      return {
        ...base, speaking: 1, yaw: 0.16 * Math.sin(time * 0.8), pitch: -level * 0.2, tilt: 0.05 * Math.sin(time * 1.1),
        leftX: -104 - 8 * Math.sin(time * 1.7), leftY: 112 - level * 34 + 7 * Math.sin(time * 2.1), leftTurn: 0.6,
        rightX: 104 + 8 * Math.sin(time * 1.5), rightY: 112 - level * 34 + 7 * Math.cos(time * 1.9), rightTurn: -0.6,
      };
    default:
      return { ...base, yaw: pointer[0] * 0.5, pitch: pointer[1] * 0.4, lookX: pointer[0] * 0.6, lookY: pointer[1] * 0.5 };
  }
}

/** Draws one moment of it. */
export function draw(c: CanvasRenderingContext2D, pose: Pose, time: number, level: number, blink: number, wearing: OutfitId) {
  const outfit = findOutfit(wearing);
  const light = `${Math.round(pose.red)} ${Math.round(pose.green)} ${Math.round(pose.blue)}`;
  const shine = (alpha: number) => `rgb(${light} / ${alpha})`;
  const float = 5 * Math.sin(time * 1.5);
  c.lineCap = c.lineJoin = "round";

  const glow = (x: number, y: number, radius: number, alpha: number) => {
    const fill = c.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, shine(alpha));
    fill.addColorStop(0.45, shine(alpha * 0.32));
    fill.addColorStop(1, shine(0));
    c.fillStyle = fill;
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  /** Pearl, lit from the upper left. */
  const shell = (x: number, y: number, radius: number) => {
    const fill = c.createRadialGradient(x - radius * 0.35, y - radius * 0.55, 0, x, y, radius * 1.25);
    fill.addColorStop(0, "#ffffff");
    fill.addColorStop(0.45, "#dbe6f4");
    fill.addColorStop(0.8, "#93a6c4");
    fill.addColorStop(1, "#52637f");
    return fill;
  };

  /** Colours what was just drawn, and keeps its light and shade. */
  const tint = (color?: string) => {
    if (!color) return;
    c.globalCompositeOperation = "multiply";
    c.fillStyle = color;
    c.fill();
    c.globalCompositeOperation = "source-over";
  };

  glow(0, 20, 215 + 25 * level, 0.3 + 0.2 * level);

  // Your voice runs into its ears, and its own voice runs out.
  c.lineWidth = 2.6;
  for (let wave = 0; wave < 3; wave++) {
    const phase = (time * 0.75 + wave / 3) % 1;
    for (const side of [-1, 1]) {
      const middle = side > 0 ? 0 : Math.PI;
      const arc = (radius: number, x: number, alpha: number) => {
        if (alpha < 0.01) return;
        c.strokeStyle = shine(Math.min(1, alpha));
        c.beginPath();
        c.arc(x, 0, radius, middle - 0.62, middle + 0.62);
        c.stroke();
      };
      const fade = Math.sin(phase * Math.PI);
      arc(24 + (1 - phase) * 62, side * EAR * 0.86, pose.listening * fade * (0.22 + 1.1 * level));
      arc(122 + phase * 62, 0, pose.speaking * fade * (0.1 + 1.2 * level));
    }
  }

  // Thoughts circle the top of its head like a halo, behind it and then in front of it.
  const thoughts = (front: boolean) => {
    if (pose.thinking < 0.02) return;
    c.save();
    c.translate(0, -80 + float);
    c.rotate(pose.tilt);
    for (let i = 0; i < 3; i++) {
      for (let tail = 39; tail >= 0; tail--) {
        const angle = time * 2.3 + (i / 3) * Math.PI * 2 - tail * 0.026;
        const near = Math.sin(angle);
        if (near > 0 !== front) continue;
        c.fillStyle = shine(pose.thinking * (tail ? 0.3 * (1 - tail / 40) ** 1.5 : 1) * (0.7 + 0.3 * near));
        c.beginPath();
        c.arc(Math.cos(angle) * 126, near * 21, (4.8 + 1.4 * near) * (1 - tail / 55), 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  };
  thoughts(false);

  // Body, with a heartbeat on its chest.
  c.save();
  c.translate(0, float * 0.6);
  outfit.back?.(c, time);
  c.beginPath();
  c.moveTo(-46, 98);
  c.bezierCurveTo(-60, 138, -34, 176, 0, 176);
  c.bezierCurveTo(34, 176, 60, 138, 46, 98);
  c.bezierCurveTo(26, 86, -26, 86, -46, 98);
  c.fillStyle = shell(0, 128, 56);
  c.fill();
  outfit.body?.(c);
  if (outfit.pulse) {
    const beat = (time * 0.9) % 1;
    c.lineWidth = 3;
    c.strokeStyle = `rgb(${outfit.pulse} / 0.35)`;
    const pulse = new Path2D("M-24 132H-11L-4 119L5 145L11 132H24");
    c.stroke(pulse);
    c.strokeStyle = `rgb(${outfit.pulse} / 0.9)`;
    c.setLineDash([26, 90]);
    c.lineDashOffset = 26 - beat * 112;
    c.stroke(pulse);
    c.setLineDash([]);
  }
  c.restore();

  // The head turns around its neck.
  const { yaw, pitch } = pose;
  c.save();
  c.translate(0, float);
  c.translate(0, 72);
  c.rotate(pose.tilt);
  c.translate(0, -72);

  for (const side of [-1, 1]) {
    const x = side * EAR - yaw * 9;
    c.fillStyle = shell(x, 0, 24);
    c.beginPath();
    c.ellipse(x, 2, 15, 27, 0, 0, Math.PI * 2);
    c.fill();
    tint(outfit.ears);
    c.strokeStyle = shine(0.75 + 0.25 * level);
    c.lineWidth = 3 + pose.listening * (1 + 4 * level);
    c.beginPath();
    c.ellipse(x + side * 5, 2, 6, 15, 0, 0, Math.PI * 2);
    c.stroke();
    if (pose.listening > 0.02) glow(x + side * 8, 2, 46, pose.listening * (0.2 + 0.6 * level));
  }

  c.beginPath();
  c.roundRect(-98, -80, 196, 156, 74);
  c.fillStyle = shell(0, 0, 98);
  c.fill();
  outfit.helmet?.(c, yaw);

  // The dark glass of its face moves with the turn of the head.
  c.save();
  c.translate(yaw * 13, 2 + pitch * 10);
  c.beginPath();
  c.roundRect(-78, -56, 156, 112, 52);
  const glass = c.createLinearGradient(0, -56, 0, 56);
  glass.addColorStop(0, "#1a2436");
  glass.addColorStop(0.5, "#080c14");
  glass.addColorStop(1, "#04060a");
  c.fillStyle = glass;
  c.fill();
  c.strokeStyle = "rgb(20 30 48 / 0.55)";
  c.lineWidth = 2;
  c.stroke();
  c.clip();
  glow(0, 74, 110, 0.22 + 0.25 * level);

  c.fillStyle = c.strokeStyle = `rgb(${light})`;
  c.shadowColor = shine(0.9);
  c.shadowBlur = 16;
  const eyeX = yaw * 7 + pose.lookX * 9;
  const eyeY = -9 + pitch * 6 + pose.lookY * 9;
  const eyeHeight = Math.max(4, 33 * pose.eyes * blink);
  for (const side of [-1, 1]) {
    c.beginPath();
    c.roundRect(side * 30 + eyeX - 9, eyeY - eyeHeight / 2, 18, eyeHeight, Math.min(9, eyeHeight / 2));
    c.fill();
  }

  // Closed it is a line. Sound opens it.
  const open = pose.speaking * Math.min(1, level * 1.25);
  const wide = pose.mouth - open * 2 + 2.5 * open * Math.sin(time * 11);
  c.save();
  c.translate(yaw * 7 + pose.lookX * 3, 26 + pitch * 6 - open * 4);
  c.beginPath();
  c.moveTo(-wide, -pose.smile * 3);
  c.quadraticCurveTo(0, pose.smile * 7 - open * 7, wide, -pose.smile * 3);
  c.quadraticCurveTo(0, pose.smile * 7 + open * 36, -wide, -pose.smile * 3);
  c.lineWidth = 4;
  c.fill();
  c.stroke();
  c.restore();
  c.shadowBlur = 0;

  const gloss = c.createLinearGradient(-60, -56, -20, 10);
  gloss.addColorStop(0, "rgb(255 255 255 / 0.2)");
  gloss.addColorStop(1, "rgb(255 255 255 / 0)");
  c.fillStyle = gloss;
  c.beginPath();
  c.ellipse(-26, -48, 62, 26, -0.16, 0, Math.PI * 2);
  c.fill();
  c.restore();

  if (outfit.face) {
    c.save();
    c.translate(yaw * 13 + eyeX * 0.6, 2 + pitch * 10 + (eyeY + 9) * 0.6);
    outfit.face(c);
    c.restore();
  }
  if (outfit.hat) {
    c.save();
    c.translate(yaw * 5, 0);
    outfit.hat(c, time);
    c.restore();
  }
  c.restore();

  thoughts(true);

  for (const [x, y, turn, lag] of [
    [pose.leftX, pose.leftY, pose.leftTurn, 0.5], [pose.rightX, pose.rightY, pose.rightTurn, 0.9],
  ]) {
    c.save();
    c.translate(x, y + 5 * Math.sin(time * 1.5 - lag));
    if (outfit.sleeve) {
      // It ends at the wrist, which points to the shoulder.
      c.save();
      c.rotate(Math.atan2(106 - y, Math.sign(x) * 46 - x));
      const fold = c.createLinearGradient(0, -17, 0, 17);
      fold.addColorStop(0, "rgb(255 255 255 / 0.22)");
      fold.addColorStop(0.5, "rgb(255 255 255 / 0)");
      fold.addColorStop(1, "rgb(4 8 24 / 0.4)");
      c.beginPath();
      c.roundRect(5, -16, 25, 32, 9);
      for (const paint of [outfit.sleeve, fold]) {
        c.fillStyle = paint;
        c.fill();
      }
      c.restore();
    }
    const hold = (inFront: boolean) => {
      if (!outfit.held || x > 0 || inFront !== !!outfit.heldInFront) return;
      c.save();
      outfit.held(c);
      c.restore();
    };
    hold(false);
    c.save();
    c.rotate(turn);
    c.fillStyle = shell(0, 0, 21);
    c.shadowColor = "rgb(5 10 20 / 0.45)";
    c.shadowBlur = 12;
    c.beginPath();
    c.ellipse(0, 0, 15, 21, 0, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;
    tint(outfit.gloves);
    c.restore();
    hold(true);
    c.restore();
  }
}

/** A still picture of the robot in an outfit. */
export function drawPortrait(canvas: HTMLCanvasElement, wearing: OutfitId) {
  const ratio = Math.min(2, window.devicePixelRatio);
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  const c = canvas.getContext("2d")!;
  const scale = Math.min(canvas.height / (BOTTOM - TOP + 24), canvas.width / 280);
  c.translate(canvas.width / 2, canvas.height / 2 - ((TOP + BOTTOM - 8) / 2) * scale);
  c.scale(scale, scale);
  draw(c, poseFor("idle", 0, 0, [0, 0]), 0.5, 0, 1, wearing);
}

// What a writing note is made of, as it is stored. Used by the browser and the server.

export const INK_KINDS = ["stroke", "rect", "ellipse", "line", "arrow"] as const;
export type InkKind = (typeof INK_KINDS)[number];

/**
 * A pen stroke or shape. Never changed in place: an edit makes a new object, which
 * is what undo goes back to. Lengths are in page units; the page is PAGE_WIDTH wide.
 */
export type InkItem = {
  id: string;
  /** Higher is on top. */
  position: number;
  kind: InkKind;
  color: string;
  size: number;
  /** The box around it. For a line or arrow, the start and the way to its end. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Strokes only. See packPoints in items.ts. */
  points: string | null;
};

export type InkPage = { content_version: number; more: boolean; items: InkItem[] };

export const PAGE_WIDTH = 1200;
/** Most items that one request can save or remove. */
export const MAX_BATCH = 2000;
export const INK_NOT_SET_UP =
  "Run supabase/migrations/0011_writing.sql in the Supabase SQL Editor to write with a pen";

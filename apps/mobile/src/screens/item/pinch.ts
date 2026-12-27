import type { TextPiece } from "@inborn/core";

export interface Size {
  width: number;
  height: number;
}

/** How much larger the picture is than when it fits, and how far its centre is from the centre of the box. */
export interface Placed {
  scale: number;
  x: number;
  y: number;
}

/** A part of the page, in shares of it from the top left. */
export interface Area extends Size {
  x: number;
  y: number;
}

export const MAX_SCALE = 6;
export const WHOLE: Placed = { scale: 1, x: 0, y: 0 };

/** Large enough to read a doubtful number, small enough to still see the row it stands in. */
const SENTENCE_SCALE = 2.5;
const SENTENCE_WIDTH = 0.9;
const SENTENCE_HEIGHT = 0.6;

/** The largest a picture of this shape (width / height) is inside the box. */
export function fit(box: Size, ratio: number): Size {
  const width = Math.min(box.width, box.height * ratio);
  return { width, height: width / ratio };
}

const within = (n: number, limit: number, give: number): number => (Math.abs(n) <= limit ? n : Math.sign(n) * (limit + (Math.abs(n) - limit) * give));

/** Keeps the picture over the box. `give` is how much of a pull past the edge still shows while the finger is down. */
export function keepIn(v: Placed, box: Size, fitted: Size, give = 0): Placed {
  const scale = Math.min(MAX_SCALE, Math.max(1, v.scale));
  return {
    scale,
    x: within(v.x, Math.max(0, (fitted.width * scale - box.width) / 2), give),
    y: within(v.y, Math.max(0, (fitted.height * scale - box.height) / 2), give),
  };
}

/** Larger or smaller around a point of the box (from its centre): what is under the fingers stays there. */
export function zoomAt(v: Placed, factor: number, at: { x: number; y: number }): Placed {
  const scale = Math.min(MAX_SCALE, Math.max(1, v.scale * factor));
  const by = scale / v.scale;
  return { scale, x: at.x - (at.x - v.x) * by, y: at.y - (at.y - v.y) * by };
}

/** Where a piece of a leaning photo stands on the photo itself: the centre of its box. The box leans by the same angle around it. */
export function onPhoto<P extends TextPiece>(p: P, ratio: number): P {
  const angle = ((p.lean ?? 0) * Math.PI) / 180;
  const x = p.x + p.width / 2 - 0.5;
  const y = (p.y + p.height / 2 - 0.5) / ratio;
  return { ...p, x: p.x + x * (Math.cos(angle) - 1) - y * Math.sin(angle), y: p.y + (x * Math.sin(angle) + y * (Math.cos(angle) - 1)) * ratio };
}

export function boundsOf(pieces: readonly TextPiece[]): Area | null {
  if (!pieces.length) return null;
  const x = Math.min(...pieces.map((p) => p.x));
  const y = Math.min(...pieces.map((p) => p.y));
  return { x, y, width: Math.max(...pieces.map((p) => p.x + p.width)) - x, height: Math.max(...pieces.map((p) => p.y + p.height)) - y };
}

/** Where to stand to read one part of the page. */
export function placeFor(area: Area, box: Size, fitted: Size): Placed {
  const wide = (box.width * SENTENCE_WIDTH) / Math.max(1, area.width * fitted.width);
  const high = (box.height * SENTENCE_HEIGHT) / Math.max(1, area.height * fitted.height);
  const scale = Math.max(1, Math.min(wide, high, SENTENCE_SCALE));
  const from = (start: number, length: number, full: number) => (0.5 - start - length / 2) * full * scale;
  return keepIn({ scale, x: from(area.x, area.width, fitted.width), y: from(area.y, area.height, fitted.height) }, box, fitted);
}

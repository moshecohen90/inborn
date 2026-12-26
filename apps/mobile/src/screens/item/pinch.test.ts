import { describe, expect, it } from "vitest";
import { boundsOf, fit, keepIn, MAX_SCALE, onPhoto, placeFor, WHOLE, zoomAt } from "./pinch";

const box = { width: 400, height: 500 };
/* An A4 page, upright. */
const page = fit(box, 210 / 297);

describe("a page under two fingers", () => {
  it("fits whole into the box, whichever side is the tight one", () => {
    expect(page.height).toBeCloseTo(500);
    expect(page.width).toBeCloseTo(353.5, 1);
    expect(fit(box, 2)).toEqual({ width: 400, height: 200 });
  });

  it("keeps the point under the fingers where it is", () => {
    const at = { x: 80, y: -120 };
    const v = zoomAt({ scale: 1.5, x: 10, y: 20 }, 2, at);
    expect(v.scale).toBe(3);
    /* The same point of the picture, before and after. */
    expect((at.x - v.x) / v.scale).toBeCloseTo((at.x - 10) / 1.5);
    expect((at.y - v.y) / v.scale).toBeCloseTo((at.y - 20) / 1.5);
  });

  it("stops at the largest and at the whole page without moving on", () => {
    expect(zoomAt({ scale: MAX_SCALE, x: 5, y: 6 }, 3, { x: 100, y: 100 })).toEqual({ scale: MAX_SCALE, x: 5, y: 6 });
    expect(zoomAt(WHOLE, 0.2, { x: 100, y: 100 })).toEqual(WHOLE);
  });

  it("never leaves a gap at the edge, and gives a little while it is pulled", () => {
    const v = { scale: 2, x: 9999, y: -9999 };
    const edge = keepIn(v, box, page);
    expect(edge.x).toBeCloseTo((page.width * 2 - 400) / 2);
    expect(edge.y).toBeCloseTo(-(1000 - 500) / 2);
    const pulled = keepIn({ scale: 1, x: 100, y: 0 }, box, page, 0.3);
    expect(pulled.x).toBeCloseTo(30);
  });

  it("goes to a sentence: readable, in the box, centred where the page allows it", () => {
    const middle = placeFor({ x: 0.3, y: 0.45, width: 0.4, height: 0.03 }, box, page);
    expect(middle.scale).toBe(2.5);
    expect(middle.x).toBeCloseTo(0);
    const corner = placeFor({ x: 0.05, y: 0.02, width: 0.3, height: 0.02 }, box, page);
    expect(corner).toEqual(keepIn(corner, box, page));
    expect(corner.y).toBeCloseTo((page.height * corner.scale - box.height) / 2);
    expect(placeFor({ x: 0, y: 0, width: 1, height: 1 }, box, page).scale).toBe(1);
  });

  it("takes the pieces of a sentence as one place", () => {
    const piece = (x: number, y: number) => ({ text: "", x, y, width: 0.2, height: 0.02 });
    expect(boundsOf([])).toBeNull();
    const b = boundsOf([piece(0.5, 0.1), piece(0.1, 0.13)])!;
    expect([b.x, b.y, b.width, b.height].map((n) => Number(n.toFixed(2)))).toEqual([0.1, 0.1, 0.6, 0.05]);
  });

  it("finds a word of a leaning photo where it stands on the photo", () => {
    const straight = { text: "", x: 0.65, y: 0.49, width: 0.2, height: 0.02 };
    expect(onPhoto(straight, 0.75)).toEqual(straight);
    /* A quarter of the width to the right of the middle; turned by a right angle, as far below it. */
    const p = onPhoto({ ...straight, lean: 90 }, 0.75);
    expect(p.x + p.width / 2).toBeCloseTo(0.5);
    expect(p.y + p.height / 2).toBeCloseTo(0.5 + 0.25 * 0.75);
    const slight = onPhoto({ ...straight, lean: 5 }, 0.75);
    expect(slight.y).toBeGreaterThan(straight.y);
    expect(slight.x).toBeLessThan(straight.x);
  });
});

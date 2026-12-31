import { describe, expect, it } from "vitest";
import { doorFace } from "./doorFace";
import type { Reading } from "./reading";

const reading = (r: Partial<Reading>): Reading => ({ sent: null, downloads: 0, broken: false, asked: null, fetching: false, ...r });

describe("the foot of the main screen", () => {
  it("shows the bytes Android counted, zero included", () => {
    expect(doorFace(true, reading({ sent: 0 }))).toEqual({ ring: "sealed", key: "home.sent", sent: 0, fetching: false });
    expect(doorFace(true, reading({ sent: 1234, broken: true }))).toEqual({ ring: "unsealed", key: "home.sent", sent: 1234, fetching: false });
  });

  it("never turns a count that could not be read into a zero", () => {
    expect(doorFace(true, reading({ sent: null }))).toEqual({ ring: "loading", key: "home.proof", sent: null, fetching: false });
  });

  it("gives no number where nothing is counted", () => {
    for (const r of [reading({}), reading({ fetching: true }), reading({ downloads: 2 }), reading({ broken: true })]) expect(doorFace(false, r).sent).toBeNull();
    expect(doorFace(false, reading({ fetching: true })).key).toBe("home.downloading");
    expect(doorFace(false, reading({ broken: true, fetching: true })).ring).toBe("unsealed");
  });
});

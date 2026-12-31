import { describe, expect, it } from "vitest";
import type { Reading } from "./reading";
import { ringFace } from "./ringFace";

const reading = (r: Partial<Reading> = {}): Reading => ({ sent: null, downloads: 0, broken: false, asked: null, fetching: false, ...r });

describe("what the proof ring says", () => {
  it("shows the system's own count where there is one", () => {
    expect(ringFace(true, reading({ sent: 0 }), false)).toMatchObject({ ring: "sealed", value: "0 B", tone: "sealed", name: "proof.sentTo" });
    expect(ringFace(true, reading({ sent: 1200, broken: true }), false)).toMatchObject({ ring: "unsealed", tone: "danger", name: "proof.sentTo" });
  });

  it("never shows a count it could not read as nothing", () => {
    expect(ringFace(true, reading(), true)).toMatchObject({ ring: "loading", value: null, name: "proof.unmeasured" });
  });

  it("gives no number in the opening on a device that does not count", () => {
    expect(ringFace(false, reading(), true).value).toBeNull();
  });

  it("counts downloads on the proof page of such a device, and drops the number when something else connected", () => {
    expect(ringFace(false, reading({ downloads: 1 }), false)).toMatchObject({ value: "1", tone: "text", name: "proof.connectionsOpened" });
    expect(ringFace(false, reading({ broken: true }), false)).toMatchObject({ ring: "unsealed", value: null });
  });
});

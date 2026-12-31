import { describe, expect, it } from "vitest";
import { sentForm } from "./sentForm";

describe("the line under an answer", () => {
  it("Android: the number that was read, and a broken ring at the first byte", () => {
    expect(sentForm(true, 0, true, false)).toEqual({ key: "sent.live", ring: "generating", counted: true });
    expect(sentForm(true, 0, false, false)).toEqual({ key: "sent.done", ring: "sealed", counted: true });
    expect(sentForm(true, 740, true, false)).toEqual({ key: "sent.live", ring: "unsealed", counted: true });
    expect(sentForm(true, 740, false, false)?.ring).toBe("unsealed");
  });

  it("Android: a reading that failed has no number and no closed ring; an answer nobody counted has no line", () => {
    expect(sentForm(true, null, false, false)).toEqual({ key: "sent.done.unmeasured", ring: "loading", counted: false });
    expect(sentForm(true, null, true, false)).toEqual({ key: "sent.live.here", ring: "loading", counted: false });
    expect(sentForm(true, undefined, false, false)).toBeNull();
  });

  it("elsewhere: never a number, whatever is stored", () => {
    for (const sent of [0, 740, null, undefined])
      for (const live of [true, false])
        for (const downloading of [true, false]) expect(sentForm(false, sent, live, downloading)?.counted).toBe(false);
    expect(sentForm(false, undefined, false, false)?.key).toBe("sent.done.here");
    expect(sentForm(false, undefined, false, true)?.key).toBe("sent.done.download");
  });
});

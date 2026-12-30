import { describe, expect, it } from "vitest";
import { arrivalGate } from "./arrivalGate";

describe("arrivalGate", () => {
  it("takes nothing while the app is locked, then everything in the order it came", () => {
    const taken: string[] = [];
    const gate = arrivalGate<string>((x) => taken.push(x));
    gate.arrive("a");
    gate.arrive("b");
    expect(taken).toEqual([]);
    gate.setOpen(true);
    expect(taken).toEqual(["a", "b"]);
    gate.arrive("c");
    expect(taken).toEqual(["a", "b", "c"]);
  });

  it("closes again with the lock, also in the middle of a drain", () => {
    const taken: string[] = [];
    const gate = arrivalGate<string>((x) => {
      taken.push(x);
      gate.setOpen(false);
    });
    gate.arrive("a");
    gate.arrive("b");
    gate.setOpen(true);
    expect(taken).toEqual(["a"]);
    gate.setOpen(true);
    expect(taken).toEqual(["a", "b"]);
  });
});

import { describe, expect, it } from "vitest";
import { paywallFor } from "../src/index";

describe("value moments", () => {
  it("gates Pro-only models and leaves the rest alone", () => {
    expect(paywallFor("free", { kind: "model", proOnly: true })).toBe(true);
    expect(paywallFor("free", { kind: "model", proOnly: false })).toBe(false);
    expect(paywallFor("pro", { kind: "model", proOnly: true })).toBe(false);
  });
  it("answers per feature by tier", () => {
    expect(paywallFor("free", { kind: "feature", feature: "proModels" })).toBe(true);
    expect(paywallFor("pro", { kind: "feature", feature: "proModels" })).toBe(false);
  });
});

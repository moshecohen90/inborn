import { describe, expect, it } from "vitest";
import { redirectSystemPath } from "../src/app/+native-intent";

describe("redirectSystemPath", () => {
  it("a file's own address is never a route: the app opens on its first screen", () => {
    for (const path of ["content://media/external/downloads/1000050223", "file:///storage/emulated/0/Download/Qwen3.5-0.8B-Q4_K_M.gguf"])
      for (const initial of [true, false]) expect(redirectSystemPath({ path, initial }), path).toBe("/");
  });

  it("leaves the app's own links alone", () => {
    expect(redirectSystemPath({ path: "inborn://vault", initial: false })).toBe("inborn://vault");
    expect(redirectSystemPath({ path: "/settings", initial: true })).toBe("/settings");
  });
});

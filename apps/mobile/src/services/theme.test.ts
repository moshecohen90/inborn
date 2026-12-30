import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Appearance: {}, Platform: { OS: "ios" }, useColorScheme: () => null }));
vi.mock("@inborn/ui", () => ({ dark: {}, light: {} }));

const { resolveScheme } = await import("./theme");

describe("theme: Auto is the phone's own setting", () => {
  it("follows the system at any hour, and is light when the system reports nothing", () => {
    vi.useFakeTimers();
    for (const hour of [3, 12, 22]) {
      vi.setSystemTime(new Date(2026, 0, 5, hour));
      expect(resolveScheme("auto", "dark")).toBe("dark");
      expect(resolveScheme("auto", "light")).toBe("light");
      expect(resolveScheme("auto", null)).toBe("light");
      expect(resolveScheme("auto", "unspecified")).toBe("light");
    }
    vi.useRealTimers();
  });

  it("a picked theme wins over the system", () => {
    expect(resolveScheme("light", "dark")).toBe("light");
    expect(resolveScheme("dark", "light")).toBe("dark");
  });
});

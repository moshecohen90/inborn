import { describe, expect, it } from "vitest";
import { machineOf } from "./machine";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15";
const machine = (userAgent: string, maxTouchPoints = 0) => machineOf({ userAgent, maxTouchPoints });

describe("the machine a browser runs on", () => {
  it("is a computer for a desktop browser, and for one with a touch screen", () => {
    expect(machine(MAC)).toBe("computer");
    expect(machine("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0.0.0 Safari/537.36", 10)).toBe("computer");
    expect(machine("Mozilla/5.0 (X11; Linux x86_64) Chrome/142.0.0.0 Safari/537.36")).toBe("computer");
  });
  it("is a phone or a tablet for theirs, the iPad that says it is a Mac included", () => {
    expect(machine("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile/15E148 Safari/604.1", 5)).toBe("phone");
    expect(machine("Mozilla/5.0 (Linux; Android 16; Pixel 10) Chrome/142.0.0.0 Mobile Safari/537.36", 5)).toBe("phone");
    expect(machine("Mozilla/5.0 (Linux; Android 16; SM-X910) Chrome/142.0.0.0 Safari/537.36", 5)).toBe("tablet");
    expect(machine(MAC, 5)).toBe("tablet");
  });
});

import { beforeEach, expect, it, vi } from "vitest";

let read: (() => { tx: number; rx: number } | null) | null = null;
vi.mock("expo", () => ({ requireOptionalNativeModule: () => (read ? { getUidBytes: () => read!() } : null) }));

const load = async () => {
  vi.resetModules();
  return import("../modules/traffic-meter");
};

beforeEach(() => {
  read = null;
});

it("has no counter without the native part", async () => {
  expect((await load()).hasTrafficCounter()).toBe(false);
});

it("has no counter on a device whose kernel does not keep one, so the screen never shows 0 bytes for it", async () => {
  read = () => null;
  expect((await load()).hasTrafficCounter()).toBe(false);
});

it("has a counter where the kernel gives numbers", async () => {
  read = () => ({ tx: 5, rx: 7 });
  const meter = await load();
  expect(meter.hasTrafficCounter()).toBe(true);
  expect(meter.getUidBytes()).toEqual({ tx: 5, rx: 7 });
});

it("asks again after a read that failed, instead of deciding there is no counter", async () => {
  read = () => {
    throw new Error("system server died");
  };
  const meter = await load();
  expect(meter.hasTrafficCounter()).toBe(true);
  read = () => null;
  expect(meter.hasTrafficCounter()).toBe(false);
});

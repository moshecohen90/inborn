import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bytesSince, countSent, SENT_POLL_MS, sentInAll } from "./countSent";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("shows the count the moment a question is asked, again whenever it moves, and once more at the end", () => {
  let n = 0;
  const seen: (number | null)[] = [];
  const end = countSent(() => n, (s) => seen.push(s));
  expect(seen).toEqual([0]);
  vi.advanceTimersByTime(SENT_POLL_MS * 4);
  expect(seen).toEqual([0]);
  n = 740;
  vi.advanceTimersByTime(SENT_POLL_MS);
  expect(seen).toEqual([0, 740]);
  n = 800;
  expect(end()).toBe(800);
  n = 900;
  vi.advanceTimersByTime(SENT_POLL_MS * 4);
  expect(end()).toBe(800);
  expect(seen).toEqual([0, 740, 800]);
});

it("a reading that fails is passed on as unknown", () => {
  let reading: number | null = 0;
  const seen: (number | null)[] = [];
  const end = countSent(() => reading, (s) => seen.push(s));
  reading = null;
  vi.advanceTimersByTime(SENT_POLL_MS);
  expect(seen).toEqual([0, null]);
  expect(end()).toBeNull();
});

it("counts from the question on, and an unknown start or end is unknown, never zero", () => {
  let tx: number | null = 5_000;
  const sent = bytesSince(() => tx);
  expect(sent()).toBe(0);
  tx = 5_740;
  expect(sent()).toBe(740);
  tx = 10;
  expect(sent()).toBe(0);
  tx = null;
  expect(sent()).toBeNull();
  const never = bytesSince(() => tx);
  tx = 5_000;
  expect(never()).toBeNull();
});

it("a continued answer adds both parts", () => {
  expect(sentInAll(0, 740)).toBe(740);
  expect(sentInAll(null, 0)).toBeNull();
  expect(sentInAll(0, null)).toBeNull();
});

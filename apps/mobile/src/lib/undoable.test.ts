import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NOTHING, undoable, type Undoable } from "./undoable";

let state: Undoable;
beforeEach(() => {
  state = NOTHING;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const list = (remove: (id: string) => Promise<void>) => undoable(remove, (s) => (state = s));
const settle = () => vi.advanceTimersByTimeAsync(0);

it("takes a delete back within its five seconds", async () => {
  const remove = vi.fn(async () => undefined);
  const u = list(remove);
  u.request("a");
  expect(state.pending).toBe("a");
  u.undo();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(remove).not.toHaveBeenCalled();
  expect(state).toEqual(NOTHING);
});

it("offers no Undo once the removal has begun, and the row stays away while it runs", async () => {
  let gone!: () => void;
  const u = list(() => new Promise<void>((ok) => (gone = ok)));
  u.request("a");
  vi.advanceTimersByTime(5_000);
  expect(state).toEqual({ pending: null, leaving: ["a"], failed: false });
  u.undo();
  expect(state.leaving).toEqual(["a"]);
  gone();
  await settle();
  expect(state).toEqual(NOTHING);
});

it("a second delete neither brings the first row back nor waits for it", async () => {
  const gone: Record<string, () => void> = {};
  const u = list((id) => new Promise<void>((ok) => (gone[id] = ok)));
  u.request("a");
  u.request("b");
  expect(state).toEqual({ pending: "b", leaving: ["a"], failed: false });
  gone.a!();
  await settle();
  expect(state).toEqual({ pending: "b", leaving: [], failed: false });
});

it("a removal that failed brings the row back and says so for a while", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const u = list(() => Promise.reject(new Error("locked")));
  u.request("a");
  await vi.advanceTimersByTimeAsync(5_000);
  expect(state).toEqual({ pending: null, leaving: [], failed: true });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(state).toEqual(NOTHING);
});

it("leaving the screen removes at once", () => {
  const remove = vi.fn(async () => undefined);
  const u = list(remove);
  u.request("a");
  u.commit();
  expect(remove).toHaveBeenCalledWith("a");
});

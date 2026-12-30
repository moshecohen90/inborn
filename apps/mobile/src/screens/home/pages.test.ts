import { expect, it, vi } from "vitest";
import { Pages } from "./pages";

const two = (drop: (uri: string) => void) => {
  const pages = new Pages(drop);
  pages.add({ uri: "1.jpg", text: "one" });
  pages.add({ uri: "2.jpg", text: "two" });
  return pages;
};

it("a paper that could not be saved keeps its photos, and the second try saves all of them", async () => {
  const drop = vi.fn();
  const pages = two(drop);
  await expect(pages.save(() => Promise.reject(new Error("disk full")))).rejects.toThrow("disk full");
  expect(drop).not.toHaveBeenCalled();
  expect(pages.count).toBe(2);
  const saved: string[] = [];
  await pages.save(async (all) => void saved.push(...all.map((p) => p.text)));
  expect(saved).toEqual(["one", "two"]);
  expect(drop.mock.calls.flat()).toEqual(["1.jpg", "2.jpg"]);
  expect(pages.count).toBe(0);
});

it("the photos are there until the save is over, and one paper is saved once", async () => {
  const drop = vi.fn();
  const pages = two(drop);
  let written!: () => void;
  const write = vi.fn(() => new Promise<void>((ok) => (written = ok)));
  const first = pages.save(write);
  expect(pages.saving).toBe(true);
  await pages.save(write);
  expect(write).toHaveBeenCalledTimes(1);
  expect(drop).not.toHaveBeenCalled();
  written();
  await first;
  expect(pages.saving).toBe(false);
  expect(drop).toHaveBeenCalledTimes(2);
});

it("giving the paper up deletes its photos", () => {
  const drop = vi.fn();
  const pages = two(drop);
  pages.clear();
  expect(drop).toHaveBeenCalledTimes(2);
  expect(pages.last).toBeUndefined();
});

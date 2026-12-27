import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { saving } from "./saving";

afterEach(() => vi.restoreAllMocks());

it("closes only once the change is written", async () => {
  const closed = vi.fn();
  const said: boolean[] = [];
  let written!: () => void;
  const busy: boolean[] = [];
  const done = saving((f) => said.push(f), (now) => busy.push(now))(() => new Promise<void>((ok) => (written = ok)), closed);
  await Promise.resolve();
  expect(closed).not.toHaveBeenCalled();
  expect(busy).toEqual([true]);
  written();
  await done;
  expect(closed).toHaveBeenCalledTimes(1);
  expect(said).toEqual([false]);
  expect(busy).toEqual([true, false]);
});

it("a change that was not written stays open, says so, and can be saved again", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const closed = vi.fn();
  const said: boolean[] = [];
  const busy: boolean[] = [];
  const save = saving((f) => said.push(f), (now) => busy.push(now));
  await save(() => Promise.reject(new Error("disk full")), closed);
  expect(closed).not.toHaveBeenCalled();
  expect(said).toEqual([false, true]);
  expect(busy).toEqual([true, false]);
  await save(async () => undefined, closed);
  expect(closed).toHaveBeenCalledTimes(1);
  expect(said).toEqual([false, true, false]);
});

it("a second tap while the first is being written writes nothing twice", async () => {
  const work = vi.fn(async () => undefined);
  const save = saving(() => undefined);
  await Promise.all([save(work), save(work)]);
  expect(work).toHaveBeenCalledTimes(1);
});

const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");

it("no editor of an item lets go of its save", () => {
  for (const f of ["screens/item/Transcript.tsx", "screens/item/Document.tsx", "screens/item/PageScreen.tsx", "screens/item/FolderSheet.tsx", "screens/item/Item.tsx", "screens/home/Home.tsx"])
    expect(read(f), f).not.toMatch(/void service\??\.(correct|strike|editForm|rename|renameFolder|putFolder)\(/);
  expect(read("components/shell/RenameField.tsx")).toContain("save(() => onSave(text.trim()), ");
});

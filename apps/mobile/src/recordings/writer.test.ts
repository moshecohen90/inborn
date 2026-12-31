import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ old: true, notes: new Map<string, string>(), active: "" }));

vi.mock("react-native", () => ({ AppState: { currentState: "active" } }));
vi.mock("../engine", () => ({ makeRoom: () => undefined }));
vi.mock("../vault/device", () => ({ writesSlowly: () => phone.old }));
vi.mock("../vault/store", () => ({ getVault: () => ({ activeModel: () => ({ path: phone.active }) }) }));
vi.mock("../../modules/litert-lm", () => ({
  liteRtLm: { version: "0.21.0", phone: "phone/1", pid: 7, recall: (key: string) => phone.notes.get(key) ?? null, remember: (key: string, value: string) => void phone.notes.set(key, value), exitReason: () => null },
}));
const { phoneWriter } = await import("./writer");

const GOOGLE = "file:///models/gemma-4-E4B-it.litertlm";
const start = (gpu: boolean) => phone.notes.set("start:gemma-4-E4B-it.litertlm", JSON.stringify({ phone: "phone/1", version: "0.21.0", gpu, proven: true, busy: null }));

beforeEach(() => {
  phone.old = true;
  phone.notes.clear();
  phone.active = GOOGLE;
});

it("an old phone starts the notes by itself when its graphics chip writes them", () => {
  expect(phoneWriter.slow()).toBe(false);
  start(true);
  expect(phoneWriter.slow()).toBe(false);
});

it("an old phone waits to be asked for the notes when its processor writes them", () => {
  start(false);
  expect(phoneWriter.slow()).toBe(true);
  phone.active = "file:///models/ternary-bonsai.gguf";
  expect(phoneWriter.slow()).toBe(true);
});

it("a newer phone starts the notes by itself on either", () => {
  phone.old = false;
  start(false);
  expect(phoneWriter.slow()).toBe(false);
});

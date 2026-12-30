import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { BUNDLED_MANIFEST } from "@inborn/core";

const REPO = path.resolve(__dirname, "../../..");
const CONFIG = readFileSync(path.join(REPO, "apps/mobile/app.config.ts"), "utf8");
const deliveries = BUNDLED_MANIFEST.models.flatMap((m) => m.delivery);

/** Each pack's delivery type in `ALL_PACKS`, read out of app.config.ts the way check-android-bundle.sh reads it. */
function packTypes(): Record<string, string> {
  const packs = /^const ALL_PACKS = \{([\s\S]*?)^\} as const;/m.exec(CONFIG)?.[1] ?? "";
  return Object.fromEntries([...packs.matchAll(/name: "([a-z0-9_]+)", deliveryType: "([a-z-]+)"/g)].map((m) => [m[1]!, m[2]!]));
}

describe("what the install itself carries", () => {
  it("no language model: the first screen a person meets is the size the store shows", () => {
    expect(deliveries.filter((d) => d.kind === "bundled")).toEqual([]);
    expect(CONFIG).not.toMatch(/deliveryType: "install-time"/);
  });

  /* Play once fetched 700 MB of fast-follow packs right after the install, with no way to stop it. */
  it("every Play pack is on demand, in the catalog and in app.config.ts", () => {
    const types = packTypes();
    const packs = deliveries.flatMap((d) => (d.kind === "play-asset-pack" ? [d] : []));
    expect(Object.keys(types).sort()).toEqual([...new Set(packs.map((d) => d.pack))].sort());
    expect(new Set([...Object.values(types), ...packs.map((d) => d.mode)])).toEqual(new Set(["on-demand"]));
  });
});

/** `check-shipping-bundles.mjs --models` against a tiny catalog, so the red is watched without 1.8 GB of files. */
describe("the release gate refuses a build without the files the catalog ships, byte for byte", () => {
  const GATE = path.join(REPO, "scripts/check-shipping-bundles.mjs");
  const dir = mkdtempSync(path.join(tmpdir(), "inborn-models-"));
  const bytes = { model: Buffer.from("writer-bytes"), speech: Buffer.from("speech-bytes") };
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  const catalog = path.join(dir, "manifest.json");
  const speech = path.join(dir, "speech-files.json");
  writeFileSync(catalog, JSON.stringify({ models: [{ id: "writer", file: "w.gguf", bytes: bytes.model.length, sha256: sha(bytes.model), delivery: [{ kind: "play-asset-pack", pack: "inborn_model_writer", mode: "on-demand", file: "w.gguf" }, { kind: "https", path: "w.gguf" }] }] }));
  writeFileSync(speech, JSON.stringify([{ file: "s.bin", bytes: bytes.speech.length, sha256: sha(bytes.speech) }]));
  const run = (target: string) => {
    try {
      return { code: 0, out: execFileSync("node", [GATE, "--models", target], { encoding: "utf8", env: { ...process.env, INBORN_CATALOG: catalog, INBORN_SPEECH_FILES: speech } }) };
    } catch (e) {
      const err = e as { status: number; stdout: string };
      return { code: err.status, out: err.stdout };
    }
  };

  it("iOS: needs the speech file at the bundle root, unaltered", () => {
    const archive = path.join(dir, "Inborn.xcarchive");
    const app = path.join(archive, "Products/Applications/Inborn.app");
    mkdirSync(app, { recursive: true });
    expect(run(archive)).toMatchObject({ code: 1, out: expect.stringContaining("FAIL s.bin missing") });
    writeFileSync(path.join(app, "s.bin"), Buffer.from("speech-bytez"));
    expect(run(app)).toMatchObject({ code: 1, out: expect.stringContaining("FAIL s.bin is 12 B") });
    writeFileSync(path.join(app, "s.bin"), bytes.speech);
    expect(run(archive).code).toBe(0);
  });

  it("Android: needs the speech file in the base module and the model in its pack", () => {
    const stage = path.join(dir, "aab");
    mkdirSync(path.join(stage, "base/assets"), { recursive: true });
    mkdirSync(path.join(stage, "inborn_model_writer/assets"), { recursive: true });
    writeFileSync(path.join(stage, "base/assets/s.bin"), bytes.speech);
    const aab = path.join(dir, "app.aab");
    execFileSync("zip", ["-qr", aab, "base"], { cwd: stage });
    expect(run(aab)).toMatchObject({ code: 1, out: expect.stringContaining("FAIL writer missing (inborn_model_writer/assets/w.gguf)") });
    writeFileSync(path.join(stage, "inborn_model_writer/assets/w.gguf"), bytes.model);
    execFileSync("zip", ["-qr", aab, "inborn_model_writer"], { cwd: stage });
    expect(run(aab).code).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { BUNDLED_MANIFEST, androidWriter } from "@inborn/core";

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
  const writer = androidWriter({ ramGB: 8 })!;
  /* One file in two packs, the way a model over Play's 1.5 GB is carried. */
  const pack = (n: number) => ({ kind: "play-asset-pack", pack: `w_${n}`, mode: "on-demand", file: `w.bin.${n}of2`, bytes: 6 });
  const catalog = path.join(dir, "manifest.json");
  const speech = path.join(dir, "speech-files.json");
  writeFileSync(catalog, JSON.stringify({ models: [{ id: writer, role: "chat", file: "w.bin", bytes: bytes.model.length, sha256: sha(bytes.model), delivery: [pack(1), pack(2), { kind: "https", path: "w.bin" }] }] }));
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

  it("Android: needs the speech file in the base module and every piece of the model, whole and in order", () => {
    const stage = path.join(dir, "aab");
    mkdirSync(path.join(stage, "base/assets"), { recursive: true });
    writeFileSync(path.join(stage, "base/assets/s.bin"), bytes.speech);
    const aab = path.join(dir, "app.aab");
    const put = (n: number, piece: Buffer) => {
      mkdirSync(path.join(stage, `w_${n}/assets`), { recursive: true });
      writeFileSync(path.join(stage, `w_${n}/assets/w.bin.${n}of2`), piece);
      execFileSync("zip", ["-qr", aab, `w_${n}`], { cwd: stage });
    };
    const [first, second] = [bytes.model.subarray(0, 6), bytes.model.subarray(6)];
    execFileSync("zip", ["-qr", aab, "base"], { cwd: stage });
    put(1, first);
    expect(run(aab)).toMatchObject({ code: 1, out: expect.stringContaining(`FAIL ${writer} missing (w_2/assets/w.bin.2of2)`) });
    put(2, second);
    expect(run(aab).code).toBe(0);
    put(1, second);
    put(2, first);
    expect(run(aab)).toMatchObject({ code: 1, out: expect.stringContaining(`FAIL ${writer}`) });
  });
});

describe("the bundle gate looks for what the licences screen opens", () => {
  it("refuses a bundle without the notices of one of the engine's packages", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "inborn-notices-"));
    const ocr = readFileSync(path.join(REPO, "apps/mobile/modules/doc-extract/ocr-files.json"), "utf8").match(/[a-z_]+\.traineddata(?=")/g)!;
    const packs = execFileSync("node", [path.join(REPO, "scripts/android-packs.mjs")], { encoding: "utf8" }).trim().split("\n");
    const put = (file: string) => {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), "x");
      execFileSync("zip", ["-q", "app.aab", file], { cwd: dir });
    };
    for (const f of [...new Set(ocr)]) put(`base/assets/tessdata/${f}`);
    for (const p of packs) put(`${p}/assets/x.bin`);
    put("base/assets/litert-lm/litertlm.txt");
    const gate = () => spawnSync("bash", [path.join(REPO, "scripts/check-android-bundle.sh"), path.join(dir, "app.aab")], { encoding: "utf8" });
    expect(gate()).toMatchObject({ status: 1, stdout: expect.stringContaining("FAIL: base/assets/litert-lm/litert.txt is missing") });
    put("base/assets/litert-lm/litert.txt");
    expect(gate().status).toBe(0);
    rmSync(dir, { recursive: true });
  });
});

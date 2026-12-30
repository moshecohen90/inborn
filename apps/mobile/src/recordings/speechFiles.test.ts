import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLED_MANIFEST, modelParts } from "@inborn/core";
import { BASE_FILE, COHERE_ENCODER, COHERE_ID, VAD_FILE, WHISPER_SMALL_ID, believable, listenerFor } from "./speechModels";

const root = join(__dirname, "../..");
const shipped = JSON.parse(readFileSync(join(root, "speech-files.json"), "utf8")) as { file: string; bytes: number; sha256: string; url: string }[];

describe("the speech files", () => {
  it("the app loads the very files the build puts inside it", () => {
    expect(shipped.map((f) => f.file).sort()).toEqual([BASE_FILE, VAD_FILE].sort());
    for (const f of shipped) {
      expect(f.sha256, f.file).toMatch(/^[0-9a-f]{64}$/);
      expect(f.url, f.file).toMatch(/^https:\/\/huggingface\.co\//);
    }
  });

  it("the better listeners are in the catalog, and Play has a pack for each of their files", () => {
    const config = readFileSync(join(root, "app.config.ts"), "utf8");
    for (const id of [COHERE_ID, WHISPER_SMALL_ID]) {
      const model = BUNDLED_MANIFEST.models.find((m) => m.id === id);
      expect(model?.role, id).toBe("speech");
      const packs = model!.delivery.flatMap((d) => (d.kind === "play-asset-pack" ? [d] : []));
      expect(packs.map((p) => p.file).sort(), id).toEqual(modelParts(model!).map((p) => p.file).sort());
      for (const p of packs) expect(config, p.pack).toContain(`name: "${p.pack}", deliveryType: "on-demand", assets: { "${p.file}": "${p.file}" }`);
    }
  });

  it("the second file the listener opens is the catalog's second part", () => {
    expect(BUNDLED_MANIFEST.models.find((m) => m.id === COHERE_ID)?.parts?.[1]?.file).toBe(COHERE_ENCODER);
  });
});

describe("the language a small model says it heard", () => {
  it("is doubted when hardly anyone here would speak it", () => {
    expect(believable("cy", ["en"])).toBe(false);
    expect(believable("cy", ["en", "cy"])).toBe(true);
    for (const heard of ["en", "nl", "he", "ja"]) expect(believable(heard, ["en"]), heard).toBe(true);
  });
  it("decides which better listener is offered", () => {
    for (const l of ["en", "ja", "de", "fr", "es", "pt", "ko", "zh"]) expect(listenerFor(l), l).toBe(COHERE_ID);
    expect(listenerFor("he")).toBe(WHISPER_SMALL_ID);
  });
});

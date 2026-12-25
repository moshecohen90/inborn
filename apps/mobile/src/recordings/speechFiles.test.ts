import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLED_MANIFEST } from "@inborn/core";
import { BASE_FILE, PARAKEET_ID, VAD_FILE, WHISPER_SMALL_ID, believable, listenerFor } from "./speechModels";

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

  it("the better listeners are in the catalog, and Play has a pack for each", () => {
    const config = readFileSync(join(root, "app.config.ts"), "utf8");
    for (const id of [PARAKEET_ID, WHISPER_SMALL_ID]) {
      const model = BUNDLED_MANIFEST.models.find((m) => m.id === id);
      expect(model?.role, id).toBe("speech");
      const pack = model?.delivery.find((d) => d.kind === "play-asset-pack");
      expect(pack && "pack" in pack ? config.includes(`name: "${pack.pack}", deliveryType: "on-demand", assets: { "${model!.file}": "${model!.file}" }`) : false, id).toBe(true);
    }
  });
});

describe("the language a small model says it heard", () => {
  it("is doubted when hardly anyone here would speak it", () => {
    expect(believable("cy", ["en"])).toBe(false);
    expect(believable("cy", ["en", "cy"])).toBe(true);
    for (const heard of ["en", "nl", "he", "ja"]) expect(believable(heard, ["en"]), heard).toBe(true);
  });
  it("decides which better listener is offered", () => {
    expect(listenerFor("de")).toBe(PARAKEET_ID);
    expect(listenerFor("ja")).toBe(WHISPER_SMALL_ID);
  });
});

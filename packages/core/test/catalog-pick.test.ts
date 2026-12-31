import { describe, expect, it } from "vitest";
import { BUNDLED_MANIFEST, androidChipName, androidWriter, offeredOn, chipClassFor, defaultTier, expectedSpeed, isLegacyAndroidChip, maxTier, pickDefault, ramFit, type DeviceProfile } from "../src/index";

const models = BUNDLED_MANIFEST.models.filter((m) => offeredOn(m, "web"));
const onIphone = BUNDLED_MANIFEST.models.filter((m) => offeredOn(m, "ios"));
const onAndroid = (ramGB: number, chipName: string | null = "Snapdragon 8 Gen 2") => BUNDLED_MANIFEST.models.filter((m) => offeredOn(m, "android", { ramGB, chipName }));
const phone = (ramGB: number, pro = false): DeviceProfile => ({ ramGB, deviceClass: "phone", pro });
const desktop = (ramGB: number, pro = false, gpuGB?: number): DeviceProfile => ({ ramGB, deviceClass: "desktop", pro, gpuGB });

describe("pickDefault (spec §6.3)", () => {
  it("3–4 GB phones get Instant, 6 / 8 / 12 GB phones get Fast", () => {
    expect(pickDefault(models, phone(3))?.id).toBe("instant");
    expect(pickDefault(models, phone(4))?.id).toBe("instant");
    expect(pickDefault(models, phone(6))?.id).toBe("fast");
    expect(pickDefault(models, phone(8))?.id).toBe("fast");
    expect(pickDefault(models, phone(12))?.id).toBe("fast");
  });
  it("desktop defaults follow the table but never hand a free user a Pro tier", () => {
    expect(pickDefault(models, desktop(8, true))?.id).toBe("sharp");
    expect(pickDefault(models, desktop(8, false))?.id).toBe("fast");
    expect(pickDefault(models, desktop(16, true))?.id).toBe("sharp"); // Power is not in catalog v1 yet
    expect(defaultTier(desktop(16))).toBe("power");
  });
  it("never returns a model below the RAM floor and returns nothing when nothing fits", () => {
    expect(pickDefault(models, phone(2))).toBeUndefined();
    expect(pickDefault([], phone(8))).toBeUndefined();
  });
  it("an iPhone is offered one text model, and below 6 GB none at all", () => {
    expect(onIphone.filter((m) => m.role === "chat").map((m) => m.id)).toEqual(["writer"]);
    for (const ram of [6, 8, 12, 16]) expect(pickDefault(onIphone, phone(ram))?.id, `${ram} GB`).toBe("writer");
    for (const ram of [3, 4]) expect(pickDefault(onIphone, phone(ram)), `${ram} GB`).toBeUndefined();
  });
  it("an Android phone with a new chip is offered the one text model its memory carries, and below 6 GB none at all", () => {
    for (const [ram, id] of [[6, "writer-e2b"], [7, "writer-e2b"], [8, "writer-e4b"], [12, "writer-e4b"], [16, "writer-e4b"]] as const) {
      expect(androidWriter({ ramGB: ram, chipName: "Snapdragon 8 Gen 2" }), `${ram} GB`).toBe(id);
      expect(onAndroid(ram).filter((m) => m.role === "chat").map((m) => m.id), `${ram} GB`).toEqual([id]);
      expect(pickDefault(onAndroid(ram), phone(ram))?.id, `${ram} GB`).toBe(id);
    }
    for (const ram of [3, 4]) expect(onAndroid(ram).filter((m) => m.role === "chat"), `${ram} GB`).toEqual([]);
  });
  it("the large text model goes only to phones whose chip is known to carry it, whatever their memory", () => {
    const writerOf = (soc: string | null, ramGB = 12) => androidWriter({ ramGB, chipName: androidChipName(soc, null) });
    const carries = [
      "SM8450", "SM8475", "SM8550", "SM8635", "SM8650-AC", "SM8735", "SM8750", "SM8845", "SM8850", "SM8950", "SM8975", "SM7475", "SM7675",
      "MT6895", "MT6896Z/CZA", "MT6897", "MT6899", "MT6983", "MT6985", "MT6989", "MT6991", "MT6993", "MT6995",
      "Tensor G3", "Tensor G4", "Tensor G5", "Tensor G6", "Tensor G10", "zuma", "zuma pro", "s5e9925", "s5e9945", "S5E9955", "s5e9965",
    ];
    for (const soc of carries) expect(writerOf(soc, 8), soc).toBe("writer-e4b");
    const smaller = ["SDM845", "SM8150", "SM8250", "SM8350", "SM7325", "SM7450", "SM7550", "SM7750", "SM6450", "MT6877", "MT6891", "MT6893", "Tensor", "Tensor G2", "gs101", "gs201", "s5e9840", "s5e8845", "ranchu", "unknown", "", null];
    for (const soc of smaller) expect(writerOf(soc), String(soc)).toBe("writer-e2b");
    for (const soc of carries) expect(writerOf(soc, 6), soc).toBe("writer-e2b");
  });
  it("a OnePlus 6T with 8 GB is offered the 2.48 GB file", () => {
    const [writer] = onAndroid(8, androidChipName(null, "ONEPLUS A6013")).filter((m) => m.role === "chat");
    expect(writer!.id).toBe("writer-e2b");
    expect((writer!.bytes / 1e9).toFixed(2)).toBe("2.48");
  });
  it("a phone keeps the text model it already holds, and is not asked for another download", () => {
    expect(androidWriter({ ramGB: 8, chipName: "Snapdragon 845", held: ["speech", "writer-e4b"] })).toBe("writer-e4b");
    expect(androidWriter({ ramGB: 12, chipName: "Snapdragon 8 Elite", held: ["writer-e2b"] })).toBe("writer-e2b");
    expect(androidWriter({ ramGB: 12, chipName: "Snapdragon 8 Elite", held: ["writer"] })).toBe("writer-e4b");
  });
  it("every phone is offered the speech models, whatever its memory", () => {
    for (const ram of [3, 6, 8]) expect(onAndroid(ram).filter((m) => m.role === "speech").map((m) => m.id)).toEqual(onIphone.filter((m) => m.role === "speech").map((m) => m.id));
  });
});

describe("maxTier and ramFit", () => {
  it("a 4 GB phone tops out at Instant; bigger devices reach further", () => {
    expect(maxTier(phone(4))).toBe("instant");
    expect(maxTier(phone(12))).toBe("power");
    expect(maxTier(desktop(32))).toBe("studio");
    expect(maxTier(desktop(16, false, 24))).toBe("studio");
  });
  it("Sharp runs slowly on 6 GB and well from 8 GB up", () => {
    const sharp = models.find((m) => m.id === "sharp")!;
    expect(ramFit(sharp, 4)).toBe("no");
    expect(ramFit(sharp, 6)).toBe("slowly");
    expect(ramFit(sharp, 8)).toBe("well");
  });
});

describe("expected speed (spec §6.4)", () => {
  it("classes devices by platform and RAM and always answers with a range", () => {
    expect(chipClassFor({ os: "ios", ramGB: 6 })).toBe("ios-mid");
    expect(chipClassFor({ os: "ios", ramGB: 8 })).toBe("ios-high");
    expect(chipClassFor({ os: "android", ramGB: 8, chipName: "Snapdragon 845" })).toBe("android-legacy");
    expect(chipClassFor({ os: "android", ramGB: 12, chipName: "Snapdragon 8 Gen 1" })).toBe("android-legacy");
    expect(chipClassFor({ os: "android", ramGB: 12, chipName: "Snapdragon 8 Gen 2" })).toBe("android-flagship");
    expect(chipClassFor({ os: "android", ramGB: 8, chipName: "Tensor G4" })).toBe("android-high");
    expect(chipClassFor({ os: "android", ramGB: 6, chipName: "Snapdragon 845" })).toBe("android-mid");
    expect(chipClassFor({ os: "android", ramGB: 4 })).toBe("android-entry");
    expect(chipClassFor({ os: "android", ramGB: 12 })).toBe("android-flagship");
    expect(chipClassFor({ os: "macos", ramGB: 16 })).toBe("desktop-apple");
    expect(chipClassFor({ os: "windows", ramGB: 32, discreteGpu: true })).toBe("desktop-gpu");
    const [min, max] = expectedSpeed("ios-high", "sharp")!;
    expect(min).toBeLessThan(max);
    expect(expectedSpeed("android-entry", "sharp")).toBeUndefined();
    expect(expectedSpeed("web", undefined)).toBeUndefined();
  });

  /* Measured on the phones: OnePlus 6T (Snapdragon 845, 8 GB) Instant 12–15.5 tok/s and Fast 5–5.8 tok/s; iPhone 13 Pro Instant 36 tok/s. */
  const within20 = (range: readonly [number, number], measured: number[]) => measured.every((m) => m >= range[0] * 0.8 && m <= range[1] * 1.2 && m >= range[0] && m <= range[1]);
  it("a Snapdragon 845 phone is a legacy chip whatever its RAM, and its ranges hold the OnePlus 6T numbers", () => {
    const sixT = chipClassFor({ os: "android", ramGB: 8, chipName: "Snapdragon 845" });
    expect(sixT).toBe("android-legacy");
    expect(within20(expectedSpeed(sixT, "instant")!, [15.5, 12])).toBe(true);
    expect(within20(expectedSpeed(sixT, "fast")!, [5, 5.8])).toBe(true);
    expect(isLegacyAndroidChip("Snapdragon 865")).toBe(true);
    expect(isLegacyAndroidChip("Snapdragon 8 Gen 2")).toBe(false);
    expect(isLegacyAndroidChip(null)).toBe(false);
  });
  it("modern 8 GB Androids and the iPhone 13 Pro keep their anchors", () => {
    expect(chipClassFor({ os: "android", ramGB: 8, chipName: "Snapdragon 8 Gen 3" })).toBe("android-high");
    expect(chipClassFor({ os: "android", ramGB: 8 })).toBe("android-high");
    expect(expectedSpeed("android-high", "instant")![0]).toBeGreaterThanOrEqual(expectedSpeed("android-legacy", "instant")![1]);
    expect(within20(expectedSpeed(chipClassFor({ os: "ios", ramGB: 6 }), "instant")!, [36])).toBe(true);
  });
});

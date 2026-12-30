import { describe, expect, it } from "vitest";
import { BUNDLED_MANIFEST, deviceRecommendation, offeredOn, pickDefault, recommendationRoomNote, type DeviceProfile, type StorageRoom } from "../src/index";

const catalog = BUNDLED_MANIFEST.models.filter((m) => offeredOn(m, "web"));
const phone = (ramGB: number): DeviceProfile => ({ ramGB, deviceClass: "phone" });

describe("one recommended model per device (F345)", () => {
  it("the device default is the same model for a phone or tablet chatting in English or no language yet", () => {
    const chips = { phone: ["ios-entry", "ios-mid", "ios-high", "ios-flagship", "android-entry", "android-legacy", "android-mid", "android-high", "android-flagship"], tablet: ["ios-mid", "ios-high", "ios-flagship"] } as const;
    for (const deviceClass of ["phone", "tablet"] as const)
      for (const chip of chips[deviceClass])
        for (const ramGB of [3, 4, 6, 8, 12, 16])
          for (const languageCode of [null, "en"]) {
            const device: DeviceProfile = { ramGB, deviceClass, chip };
            expect(deviceRecommendation({ use: "chat", languageCode, device, installed: ["instant"], catalog })?.model.id, `${deviceClass} ${chip} ${ramGB} ${languageCode}`).toBe(pickDefault(catalog, device)?.id);
          }
  });
  it("a Pro computer with 16 GB hears about Sharp", () => {
    const device: DeviceProfile = { ramGB: 16, deviceClass: "desktop", pro: true };
    expect(deviceRecommendation({ use: "chat", languageCode: "en", device, installed: [], catalog })?.model.id).toBe("sharp");
  });
});

describe("free space in the one recommendation (F13)", () => {
  const MB = 1024 ** 2;
  const GB = 1024 ** 3;
  /* The browser's rule: the file plus 256 MB of headroom. */
  const webRoom = (freeBytes: number, onDisk: string[] = []): StorageRoom => ({ freeBytes, onDisk, neededBytes: (m) => m.bytes + 256 * MB });
  const chat = (room: StorageRoom | null, installed: string[] = []) => ({ use: "chat" as const, languageCode: "en", device: phone(8), installed, catalog, room });

  it("with 944 MB free the best model that fits leads, and the note names the one that did not", () => {
    const rec = chat(webRoom(944 * MB));
    const fast = catalog.find((m) => m.id === "fast")!;
    expect(deviceRecommendation(rec)?.model.id).toBe("instant");
    expect(pickDefault(catalog, phone(6), rec.room)?.id).toBe("instant");
    expect(recommendationRoomNote(rec)).toMatchObject({ skipped: { id: "fast" }, picked: { id: "instant" }, freeBytes: 944 * MB, neededBytes: fast.bytes + 256 * MB });
  });
  it("with room for both, space changes nothing and there is no note", () => {
    const rec = chat(webRoom(20 * GB));
    expect(deviceRecommendation(rec)?.model.id).toBe("fast");
    expect(recommendationRoomNote(rec)).toBeNull();
  });
  it("a model already on the disk needs no room", () => {
    const rec = chat(webRoom(105 * MB, ["fast"]), ["fast"]);
    expect(deviceRecommendation(rec)?.model.id).toBe("fast");
    expect(recommendationRoomNote(rec)).toBeNull();
  });
  it("when nothing fits (105 MB) the ranking is unchanged and there is no note: the no-space state speaks", () => {
    const rec = chat(webRoom(105 * MB));
    expect(deviceRecommendation(rec)?.model.id).toBe("fast");
    expect(pickDefault(catalog, phone(6), rec.room)?.id).toBe("fast");
    expect(recommendationRoomNote(rec)).toBeNull();
  });
  it("native rule (file plus the 2 GB reserve): 3 GB free fits Instant, not Fast", () => {
    const room: StorageRoom = { freeBytes: 3 * GB };
    expect(deviceRecommendation({ ...chat(room), languageCode: null })?.model.id).toBe("instant");
    expect(pickDefault(catalog, phone(8), room)?.id).toBe("instant");
  });
  it("unknown space never demotes anything", () => {
    expect(deviceRecommendation(chat(null))?.model.id).toBe("fast");
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { RECORDER_NEEDS_BYTES, recordingSpace } from "./space";

it("where the recorder would refuse, the person hears there is no space and not a number of minutes", () => {
  expect(recordingSpace(0)).toEqual({ kind: "full" });
  expect(recordingSpace(RECORDER_NEEDS_BYTES - 1)).toEqual({ kind: "full" });
});

it("little space is told in the minutes that will really be kept", () => {
  expect(recordingSpace(RECORDER_NEEDS_BYTES)).toEqual({ kind: "space", minutes: 21 });
  expect(recordingSpace(2 * 1024 ** 3)).toBeNull();
});

it("the limit is the one both recorders hold", () => {
  const recorder = join(__dirname, "../../../modules/recorder");
  const kotlin = readFileSync(join(recorder, "android/src/main/java/com/inbornapp/recorder/Recorder.kt"), "utf8");
  const swift = readFileSync(join(recorder, "ios/Recorder.swift"), "utf8");
  expect(kotlin).toContain("usableSpace < START_FREE_BYTES");
  expect(kotlin).toMatch(/MIN_FREE_BYTES = 40L? \* 1024 \* 1024/);
  expect(kotlin).toContain("START_FREE_BYTES = 2 * MIN_FREE_BYTES");
  expect(swift).toContain("minFreeBytes = 40 * 1024 * 1024");
  expect(swift).toContain("startFreeBytes = 2 * minFreeBytes");
});

import { describe, expect, it } from "vitest";
import { ItemPlayer, type NativePlayer } from "./player";

function setup() {
  const calls: string[] = [];
  const native: NativePlayer = {
    play: (path, from) => calls.push(`play ${path} ${from}`),
    pausePlayer: () => calls.push("pause"),
    seek: (ms) => calls.push(`seek ${ms}`),
    setSpeed: (r) => calls.push(`speed ${r}`),
    closePlayer: () => calls.push("close"),
  };
  const player = new ItemPlayer(native);
  player.setFile("a.wav", 60_000);
  calls.length = 0;
  return { player, calls };
}

describe("the item player", () => {
  it("opens at the place chosen before the first play, then goes on from where it is", () => {
    const { player, calls } = setup();
    player.seek(12_000);
    player.toggle();
    player.heard({ positionMs: 14_000, durationMs: 60_000, playing: true });
    player.toggle();
    player.heard({ positionMs: 14_100, durationMs: 60_000, playing: false });
    player.toggle();
    expect(calls).toEqual(["speed 1", "play a.wav 12000", "pause", "play a.wav null"]);
  });

  it("starts over at the end", () => {
    const { player, calls } = setup();
    player.play(50_000);
    player.heard({ positionMs: 60_000, durationMs: 60_000, playing: false });
    player.toggle();
    expect(calls.at(-1)).toBe("play a.wav 0");
  });

  it("keeps its place when the finished recording is compressed into another file", () => {
    const { player, calls } = setup();
    player.play(0);
    player.heard({ positionMs: 20_000, durationMs: 60_000, playing: false });
    player.setFile("a.m4a", 60_000);
    player.seek(21_000);
    expect(calls).not.toContain("seek 21000");
    player.toggle();
    expect(calls.at(-1)).toBe("play a.m4a 21000");
  });

  it("goes round the speeds and hands the chosen one over with the first play", () => {
    const { player, calls } = setup();
    player.nextSpeed();
    expect(calls).toEqual([]);
    player.toggle();
    player.nextSpeed();
    player.nextSpeed();
    expect(calls).toEqual(["speed 1.5", "play a.wav 0", "speed 2", "speed 1"]);
  });

  it("says so when the file cannot be played, and tries again on the next tap", () => {
    const { player, calls } = setup();
    player.toggle();
    player.heard({ positionMs: 0, durationMs: 0, playing: false, error: "missing" });
    expect(player.getState()).toMatchObject({ failed: true, playing: false, durationMs: 60_000 });
    player.toggle();
    expect(player.getState().failed).toBe(false);
    expect(calls.filter((c) => c.startsWith("play"))).toHaveLength(2);
  });

  it("ignores what another screen's player says before this one is opened", () => {
    const { player } = setup();
    player.heard({ positionMs: 9000, durationMs: 9000, playing: true });
    expect(player.getState()).toMatchObject({ playing: false, positionMs: 0 });
  });
});

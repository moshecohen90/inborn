import { useEffect, useState } from "react";
import { onRecorder, recorder } from "../../modules/recorder";
import { ItemPlayer } from "./player";

const silent = { play() {}, pausePlayer() {}, seek() {}, setSpeed() {}, closePlayer() {} };

/** One player per open item; parts of the page subscribe to it themselves, so a tick does not redraw the page. */
export function usePlayer(path: string | null, durationMs: number): ItemPlayer {
  const [player] = useState(() => new ItemPlayer(recorder ?? silent));
  useEffect(() => player.setFile(path, durationMs), [player, path, durationMs]);
  useEffect(() => {
    const off = onRecorder("onPlayer", (e) => player.heard(e));
    return () => {
      off();
      player.close();
    };
  }, [player]);
  return player;
}

import { useEffect, useState } from "react";
import { onRecorder, recorder } from "../../modules/recorder";

const BARS = 48;
/* Quieter than this is the noise of the microphone itself. */
const FLOOR_DB = 60;
/* A voice across a table is well above it, a covered microphone below. */
const HEARD = 0.15;

export interface Level {
  ms: number;
  /** 0..1, newest last. */
  levels: readonly number[];
  /** How long nothing has been loud enough to be a voice. */
  quietMs: number;
}

/** How long the running recording is and how loud its last seconds were. */
export function useLevel(): Level {
  const [level, setLevel] = useState<Level>(() => ({ ms: recorder?.state().durationMs ?? 0, levels: [], quietMs: 0 }));
  useEffect(
    () =>
      onRecorder("onLevel", (e) =>
        setLevel((l) => {
          const now = Math.max(0, Math.min(1, 1 + e.db / FLOOR_DB));
          return { ms: e.durationMs, levels: [...l.levels, now].slice(-BARS), quietMs: now > HEARD ? 0 : l.quietMs + Math.max(0, e.durationMs - l.ms) };
        }),
      ),
    [],
  );
  return level;
}

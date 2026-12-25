import { useEffect, useState } from "react";
import { onRecorder, recorder } from "../../modules/recorder";

const BARS = 48;
/* Quieter than this is the noise of the microphone itself. */
const FLOOR_DB = 60;

export interface Level {
  ms: number;
  /** 0..1, newest last. */
  levels: readonly number[];
}

/** How long the running recording is and how loud its last seconds were. */
export function useLevel(): Level {
  const [level, setLevel] = useState<Level>(() => ({ ms: recorder?.state().durationMs ?? 0, levels: [] }));
  useEffect(
    () =>
      onRecorder("onLevel", (e) =>
        setLevel((l) => ({ ms: e.durationMs, levels: [...l.levels, Math.max(0, Math.min(1, 1 + e.db / FLOOR_DB))].slice(-BARS) })),
      ),
    [],
  );
  return level;
}

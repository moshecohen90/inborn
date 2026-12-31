import { useEffect, useRef, useState } from "react";
import { comparing, type Comparison, type TranscriptLine } from "@inborn/core";

/** `service.read` gives new lines every time the worker moves on; the comparison starts again only when the words did. */
function useWords(lines: TranscriptLine[] | null): TranscriptLine[] | null {
  const kept = useRef(lines);
  const had = kept.current;
  const same = !!had && !!lines && had.length === lines.length && had.every((l, i) => l.no === lines[i]!.no && l.text === lines[i]!.text && l.startMs === lines[i]!.startMs);
  if (!same) kept.current = lines;
  return kept.current;
}

/* Long enough that the wait for the next timer does not add up, short enough that a tap is answered at once. */
const TURN_MS = 40;

/** What changed between two papers, worked out in steps so the screen stays alive under a long contract. Null lines: not yet. */
export function useComparison(older: TranscriptLine[] | null, newer: TranscriptLine[] | null, photo: boolean): { result: Comparison | null; failed: boolean } {
  const before = useWords(older);
  const after = useWords(newer);
  const [shown, setShown] = useState<{ result: Comparison | null; failed: boolean }>({ result: null, failed: false });
  useEffect(() => {
    if (!before || !after) return;
    const steps = comparing(before, after, { photo });
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const until = Date.now() + TURN_MS;
      try {
        do {
          const turn = steps.next();
          if (turn.done) return setShown({ result: turn.value, failed: false });
        } while (Date.now() < until);
      } catch (e: unknown) {
        console.warn("[compare]", e);
        return setShown({ result: null, failed: true });
      }
      timer = setTimeout(step, 0);
    };
    timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [before, after, photo]);
  return shown;
}

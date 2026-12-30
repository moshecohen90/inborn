import type { DownloadAwake } from "../vault/keepAwake";
import type { RecordingsState } from "./service";

const WRITING = "writing";

interface Worker {
  getState: () => Pick<RecordingsState, "work" | "live">;
  subscribe: (l: () => void) => () => void;
}

/** Writing stops when an iPhone locks itself, so the screen stays on for it; not while recording, which goes on behind the lock. */
export function awakeWhileWriting(worker: Worker, awake: Pick<DownloadAwake, "hold" | "release">): () => void {
  const look = () => {
    const { work, live } = worker.getState();
    if (work && !live) awake.hold(WRITING);
    else awake.release(WRITING);
  };
  const off = worker.subscribe(look);
  look();
  return () => {
    off();
    awake.release(WRITING);
  };
}

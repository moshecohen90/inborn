import { AppState } from "react-native";
import { onGraphicsChip } from "../adapters/liteRtStart";
import { getEngine, loadSession, makeRoom, wasAskedWithin, wasStoppedByGuard } from "../engine";
import { writesSlowly } from "../vault/device";
import { getVault } from "../vault/store";
import { WriterStopped, type Writer } from "./service";

/** With the app open someone who just got an answer is likely to ask on; with it closed there is nobody to keep waiting. */
export const QUIET_MS = 60_000;
const quietMs = () => (AppState.currentState === "active" ? QUIET_MS : 0);

/** Models that get what was said right often enough to put it in someone's notes (docs/qa); smaller ones may only chat. */
export const WRITES_NOTES: ReadonlySet<string> = new Set(["writer-e4b", "writer-e2b", "writer", "sharp"]);

/** The processor of an old phone makes a talk's notes last longer than the talk; its graphics chip does not. */
export const slowWith = (file: string | undefined): boolean => writesSlowly() && !(file && onGraphicsChip(file));

/** The chat's own language model, one reply at a time behind whatever the user asks it. */
export const phoneWriter: Writer = {
  model() {
    const id = getVault().activeModel()?.model.id;
    return id && WRITES_NOTES.has(id) ? id : null;
  },
  slow: () => slowWith(getVault().activeModel()?.path),
  busy: () => wasAskedWithin(quietMs()),
  release: makeRoom,
  async complete(messages, schema, maxTokens, signal) {
    const session = await loadSession();
    let text = "";
    let done = false;
    for await (const d of getEngine().engine.generate(session, messages, { schema, maxTokens, temperature: 0.2, repeatPenalty: 1, reasoning: false, background: true }, signal)) {
      if (d.text) text += d.text;
      if (d.done) done = true;
    }
    if (!signal.aborted && (!done || wasStoppedByGuard())) throw new WriterStopped("the phone stopped the notes");
    return text;
  },
};

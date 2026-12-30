const AGAIN_MS = 250;

/** The engine forgets a stop that reaches it while it is still starting, so it is told again until the run has ended. Call what comes back then. */
export function stopUntilEnded(signal: AbortSignal, stop: () => unknown): () => void {
  let again: ReturnType<typeof setInterval> | undefined;
  const onAbort = () => {
    stop();
    again ??= setInterval(stop, AGAIN_MS);
  };
  if (signal.aborted) onAbort();
  else signal.addEventListener("abort", onAbort, { once: true });
  return () => {
    signal.removeEventListener("abort", onAbort);
    clearInterval(again);
  };
}

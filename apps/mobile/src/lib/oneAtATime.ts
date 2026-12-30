/** Runs one piece of work at a time: a second tap that lands while the first is still at it does nothing. */
export function oneAtATime(): (work: () => Promise<void>) => Promise<void> {
  let running = false;
  return async (work) => {
    if (running) return;
    running = true;
    try {
      await work();
    } finally {
      running = false;
    }
  };
}

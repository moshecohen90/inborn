export interface ArrivalGate<T> {
  arrive(item: T): void;
  setOpen(open: boolean): void;
}

/** Holds what another app hands over while Inborn is locked or out of sight, and lets it in, in order, once the owner is in. */
export function arrivalGate<T>(take: (item: T) => void): ArrivalGate<T> {
  const waiting: T[] = [];
  let open = false;
  const drain = () => {
    while (open && waiting.length) take(waiting.shift() as T);
  };
  return {
    arrive: (item) => {
      waiting.push(item);
      drain();
    },
    setOpen: (now) => {
      open = now;
      drain();
    },
  };
}

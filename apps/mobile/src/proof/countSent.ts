export const SENT_POLL_MS = 500;

/** Bytes from this moment on. A reading that fails is no reading, never a zero. */
export function bytesSince(read: () => number | null): () => number | null {
  const start = read();
  return () => {
    const now = read();
    return start === null || now === null ? null : Math.max(0, now - start);
  };
}

/** An answer that was continued: both parts count, and one part nobody could read leaves the whole unknown. */
export const sentInAll = (before: number | null, now: number | null): number | null => (before === null || now === null ? null : before + now);

/** Shows what has left the device while an answer is being written, and hands over the last reading when it ends. */
export function countSent(read: () => number | null, show: (sent: number | null) => void): () => number | null {
  let last = read();
  show(last);
  const look = () => {
    const now = read();
    if (now !== last) show((last = now));
    return now;
  };
  const timer = setInterval(look, SENT_POLL_MS);
  let over = false;
  return () => {
    if (over) return last;
    over = true;
    clearInterval(timer);
    return look();
  };
}

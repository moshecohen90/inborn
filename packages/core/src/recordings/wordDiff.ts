/** Which word of one text is which word of the other. */
export const NONE = -1;

/* Below this a gap is compared exactly; above it, runs of words that stand only once in each text divide it first. */
const SMALL = 600;
const RUNS = [8, 4, 2, 1];
/* Two stretches further apart than this have nothing to line up, and looking for it costs the square of it. */
const FAR = 900;

/** For each word of `a` its place in `b`, or NONE. Places only go up. */
export function align(a: readonly string[], b: readonly string[]): Int32Array {
  const ids = new Map<string, number>();
  const numbered = (words: readonly string[]) =>
    Int32Array.from(words, (w) => {
      let id = ids.get(w);
      if (id === undefined) ids.set(w, (id = ids.size));
      return id;
    });
  const x = numbered(a);
  const y = numbered(b);
  const to = new Int32Array(a.length).fill(NONE);
  const gaps: [number, number, number, number, number][] = [[0, x.length, 0, y.length, 0]];
  while (gaps.length) {
    let [i0, i1, j0, j1, level] = gaps.pop()!;
    while (i0 < i1 && j0 < j1 && x[i0] === y[j0]) to[i0++] = j0++;
    while (i0 < i1 && j0 < j1 && x[i1 - 1] === y[j1 - 1]) to[--i1] = --j1;
    if (i0 === i1 || j0 === j1) continue;
    let found: [number, number][] = [];
    if (i1 - i0 + j1 - j0 > SMALL) for (; level < RUNS.length && !found.length; level++) found = onlyOnce(x, i0, i1, y, j0, j1, RUNS[level]!);
    if (!found.length) {
      shortest(x, i0, i1, y, j0, j1, to);
      continue;
    }
    let [i, j] = [i0, j0];
    for (const [p, q] of found) {
      if (p < i || q < j) continue;
      gaps.push([i, p, j, q, level]);
      [i, j] = [p, q];
      while (i < i1 && j < j1 && x[i] === y[j]) to[i++] = j++;
    }
    gaps.push([i, i1, j, j1, level]);
  }
  return to;
}

/** Runs of `size` words that stand once in each text, as the longest list that keeps its order in both. */
function onlyOnce(x: Int32Array, i0: number, i1: number, y: Int32Array, j0: number, j1: number, size: number): [number, number][] {
  const hash = (t: Int32Array, at: number) => {
    let h = 17;
    for (let k = 0; k < size; k++) h = (Math.imul(h, 31) + t[at + k]! + 1) | 0;
    return h;
  };
  const MANY = -2;
  const place = (t: Int32Array, from: number, to: number) => {
    const out = new Map<number, number>();
    for (let i = from; i + size <= to; i++) {
      const h = hash(t, i);
      out.set(h, out.has(h) ? MANY : i);
    }
    return out;
  };
  const inX = place(x, i0, i1);
  const inY = place(y, j0, j1);
  const pairs: [number, number][] = [];
  for (const [h, i] of inX) {
    const j = inY.get(h);
    if (i === MANY || j === undefined || j === MANY) continue;
    let k = 0;
    while (k < size && x[i + k] === y[j + k]) k++;
    if (k === size) pairs.push([i, j]);
  }
  pairs.sort((p, q) => p[0] - q[0]);
  /* Longest rising list of places in `b`. */
  const ends: number[] = [];
  const previous = new Int32Array(pairs.length).fill(NONE);
  for (let p = 0; p < pairs.length; p++) {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const mid = (low + high) >> 1;
      if (pairs[ends[mid]!]![1] < pairs[p]![1]) low = mid + 1;
      else high = mid;
    }
    if (low) previous[p] = ends[low - 1]!;
    ends[low] = p;
  }
  const out: [number, number][] = [];
  for (let p = ends.length ? ends[ends.length - 1]! : NONE; p !== NONE; p = previous[p]!) out.push(pairs[p]!);
  return out.reverse();
}

/** Myers: the fewest words taken out and put in. */
function shortest(x: Int32Array, i0: number, i1: number, y: Int32Array, j0: number, j1: number, to: Int32Array): void {
  const n = i1 - i0;
  const m = j1 - j0;
  const max = Math.min(n + m, FAR);
  const off = max + 1;
  const far = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(far.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && far[off + k - 1]! < far[off + k + 1]!) ? far[off + k + 1]! : far[off + k - 1]! + 1;
      let j = i - k;
      while (i < n && j < m && x[i0 + i] === y[j0 + j]) {
        i++;
        j++;
      }
      far[off + k] = i;
      if (i < n || j < m) continue;
      for (let D = d, X = n, Y = m; D >= 0; D--) {
        const was = trace[D]!;
        const at = (q: number) => was[q + D + 1]!;
        const diagonal = X - Y;
        const from = diagonal === -D || (diagonal !== D && at(diagonal - 1) < at(diagonal + 1)) ? diagonal + 1 : diagonal - 1;
        const px = D ? at(from) : 0;
        const py = D ? px - from : 0;
        while (X > px && Y > py && X > 0 && Y > 0 && x[i0 + X - 1] === y[j0 + Y - 1]) to[i0 + --X] = j0 + --Y;
        X = px;
        Y = py;
      }
      return;
    }
  }
}

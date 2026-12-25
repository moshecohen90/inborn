/**
 * A QR code as one SVG path, drawn at build time so the page fetches nothing and runs nothing for it.
 * Byte mode, error correction level L, versions 1 to 10 (271 bytes), ISO/IEC 18004.
 */

/** Per version: error-correction codewords per block, then the data codewords of each block. */
const VERSIONS = [
  [7, [19]], [10, [34]], [15, [55]], [20, [80]], [26, [108]],
  [18, [68, 68]], [20, [78, 78]], [24, [97, 97]], [30, [116, 116]], [18, [68, 68, 69, 69]],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function remainder(data, degree) {
  let gen = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const out = [...data, ...new Array(degree).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = out[i];
    if (factor) gen.forEach((c, j) => { out[i + j] ^= mul(c, factor); });
  }
  return out.slice(data.length);
}

function codewords(bytes, version) {
  const [ecc, blocks] = VERSIONS[version - 1];
  const capacity = blocks.reduce((a, b) => a + b, 0);
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  let at = 0;
  const parts = blocks.map((n) => data.slice(at, (at += n)));
  const checks = parts.map((p) => remainder(p, ecc));
  const out = [];
  for (let i = 0; i < Math.max(...blocks); i++) for (const p of parts) if (i < p.length) out.push(p[i]);
  for (let i = 0; i < ecc; i++) for (const c of checks) out.push(c[i]);
  return out;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function bch(value, poly, length) {
  let rest = value << length;
  const top = 31 - Math.clz32(poly);
  while (rest && 31 - Math.clz32(rest) >= top) rest ^= poly << (31 - Math.clz32(rest) - top);
  return (value << length) | rest;
}

function draw(version, words, mask) {
  const n = 17 + 4 * version;
  const grid = Array.from({ length: n }, () => new Array(n).fill(null));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) grid[r][c] = v ? 1 : 0; };
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(r0 + r, c0 + c, ring !== 2 && ring < 4);
    }
  }
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const centres = ALIGN[version - 1];
  for (const r of centres) for (const c of centres) {
    if (grid[r][c] !== null && r !== 6 && c !== 6) continue;
    if ((r === 6 && (c === 6 || c === n - 7)) || (c === 6 && r === n - 7)) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  }
  const format = bch((1 << 3) | mask, 0x537, 10) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const bit = (format >> i) & 1;
    const near = i < 6 ? i : i < 8 ? i + 1 : n - 15 + i;
    set(near, 8, bit);
    set(8, i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i, bit);
  }
  set(n - 8, 8, 1);
  if (version > 6) {
    const info = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      set(a, b, (info >> i) & 1);
      set(b, a, (info >> i) & 1);
    }
  }
  let i = 0;
  let up = true;
  for (let right = n - 1; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let step = 0; step < n; step++) {
      const r = up ? n - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (grid[r][c] !== null) continue;
        const bit = i < words.length * 8 ? (words[i >> 3] >> (7 - (i & 7))) & 1 : 0;
        i++;
        grid[r][c] = MASKS[mask](r, c) ? bit ^ 1 : bit;
      }
    }
  }
  return grid;
}

function penalty(grid) {
  const n = grid.length;
  let score = 0;
  const lines = [...grid, ...grid.map((_, c) => grid.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) { run++; continue; }
      if (run >= 5) score += run - 2;
      run = 1;
    }
    const text = line.join("");
    for (let at = 0; at + 11 <= n; at++) {
      const part = text.slice(at, at + 11);
      if (part === "10111010000" || part === "00001011101") score += 40;
    }
  }
  for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) {
    const v = grid[r][c];
    if (v === grid[r - 1][c] && v === grid[r][c - 1] && v === grid[r - 1][c - 1]) score += 3;
  }
  const dark = grid.flat().filter(Boolean).length / (n * n);
  return score + 10 * Math.floor(Math.abs(dark * 100 - 50) / 5);
}

export function qrMatrix(text) {
  const bytes = [...Buffer.from(text)];
  const version = VERSIONS.findIndex(([, blocks], i) => bytes.length * 8 + 4 + (i < 9 ? 8 : 16) <= blocks.reduce((a, b) => a + b, 0) * 8) + 1;
  if (!version) throw new Error(`the QR address is too long: ${bytes.length} bytes`);
  const words = codewords(bytes, version);
  return MASKS.map((_, m) => draw(version, words, m)).reduce((best, grid) => (penalty(grid) < penalty(best) ? grid : best));
}

/** Dark modules on a light tile in both colour schemes: many phone cameras do not read an inverted code. */
export function qrSvg(text, label) {
  const grid = qrMatrix(text);
  const size = grid.length + 8;
  const path = grid.map((row, r) => row.map((v, c) => (v ? `M${c + 4} ${r + 4}h1v1h-1z` : "")).join("")).join("");
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#0A0D11"/></svg>`;
}

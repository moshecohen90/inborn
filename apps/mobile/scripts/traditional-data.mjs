#!/usr/bin/env node
/* Writes src/recordings/traditional/data.json from OpenCC's Simplified → Traditional (Taiwan) dictionaries, keeping only what changes a result. */
import { writeFileSync } from "node:fs";
import { URL } from "node:url";

const RELEASE = "ver.1.4.2";
const read = async (name) => {
  const res = await fetch(`https://raw.githubusercontent.com/BYVoid/OpenCC/${RELEASE}/data/dictionary/${name}.txt`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const pairs = (await res.text()).split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
  /* Characters outside the basic plane are names of places and fish nobody dictates; two code units each would break the length rule below. */
  return new Map(pairs.map(([from, to]) => [from, to.split(" ")[0]]).filter(([from, to]) => !/[\u{10000}-\u{10ffff}]/u.test(from + to)));
};

const [characters, phrases, taiwan] = [await read("STCharacters"), await read("STPhrases"), await read("TWVariants")];
/* "被发" is hair worn loose in the classics and "was found/sent" in every sentence spoken today. */
phrases.delete("被发");
/* "明了" is "clear" on its own and the end of 说明了, 表明了, 证明了 nearly always. */
phrases.delete("明了");
/* Taiwan's own medicine writes 濕疹 and 風濕, not the dictionary's 溼. */
taiwan.set("溼", "濕");

const inTaiwan = (text) => [...text].map((c) => taiwan.get(c) ?? c).join("");
const single = new Map([...characters].map(([from, to]) => [from, inTaiwan(to)]));
for (const [from, to] of taiwan) if (!characters.has(from)) single.set(from, to);

function convert(text, words, longest = 12) {
  let out = "";
  for (let i = 0; i < text.length; ) {
    let n = Math.min(longest, text.length - i);
    while (n > 1 && !words.has(text.slice(i, i + n))) n--;
    const piece = text.slice(i, i + n);
    out += n > 1 ? words.get(piece) : (single.get(piece) ?? piece);
    i += n;
  }
  return out;
}

const all = new Map([...phrases].map(([from, to]) => [from, inTaiwan(to)]));
const plain = (text) => convert(text, new Map(), 1);
const special = new Map([...all].filter(([from, to]) => to !== plain(from)));

/* A word of two characters that needs no entry of its own still has to stand where it stops a special one from starting inside it: 说明|了, not 说|明了. */
const rests = new Map();
for (const from of special.keys()) for (let n = 1; n < from.length; n++) rests.set(from.slice(0, n), [...(rests.get(from.slice(0, n)) ?? []), from.slice(n)]);
const guards = [...all.keys()].filter((word) => word.length === 2 && !special.has(word) && (rests.get(word[1]) ?? []).some((rest) => convert(word + rest, special) !== convert(word + rest, all)));

const data = {
  characters: [...single].filter(([from, to]) => from !== to).map((p) => p.join("")).join(""),
  phrases: [...special].map((p) => p.join("")).join(" "),
  guards: guards.join(""),
};
writeFileSync(new URL("../src/recordings/traditional/data.json", import.meta.url), `${JSON.stringify(data)}\n`);
console.log(`${data.characters.length / 2} characters, ${special.size} phrases, ${guards.length} guards`);

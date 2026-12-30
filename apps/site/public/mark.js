/* Looks for the mark Inborn puts in a text its AI wrote. The file is read on this page and goes nowhere. */
/* global Blob, DecompressionStream, Response, TextDecoder */
const ENDS = 0x06054b50;
const ENTRY = 0x02014b50;
const isMark = (value) => /trainedAlgorithmicMedia\s*$/i.test(value ?? "");
const attribute = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*("|')(.*?)\\1`, "i").exec(tag)?.[2];
const text = (bytes) => new TextDecoder().decode(bytes);

/** One part of a Word file, which is a zip: the list at its end says where each part starts. */
async function part(bytes, name) {
  const at = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && at.getUint32(end, true) !== ENDS) end -= 1;
  if (end < 0) throw new Error("not a zip");
  let entry = at.getUint32(end + 16, true);
  for (let left = at.getUint16(end + 10, true); left > 0; left -= 1) {
    if (at.getUint32(entry, true) !== ENTRY) throw new Error("damaged zip");
    const nameLength = at.getUint16(entry + 28, true);
    if (text(bytes.subarray(entry + 46, entry + 46 + nameLength)) === name) {
      const local = at.getUint32(entry + 42, true);
      const start = local + 30 + at.getUint16(local + 26, true) + at.getUint16(local + 28, true);
      const packed = bytes.subarray(start, start + at.getUint32(entry + 20, true));
      if (at.getUint16(entry + 10, true) === 0) return text(packed);
      return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    }
    entry += 46 + nameLength + at.getUint16(entry + 30, true) + at.getUint16(entry + 32, true);
  }
  return null;
}

/** "yes", "no", or "other" for a kind of file that this page does not read. */
export async function look(name, bytes) {
  const kind = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase();
  if (kind === "docx") {
    const properties = ((await part(bytes, "docProps/custom.xml")) ?? "").split(/<\/(?:\w+:)?property>/);
    return properties.some((p) => attribute(p.slice(p.lastIndexOf("property ")), "name") === "DigitalSourceType" && isMark(p.replace(/<[^>]*>/g, ""))) ? "yes" : "no";
  }
  if (kind === "html" || kind === "htm") {
    const metas = text(bytes).match(/<meta\b[^>]*>/gi) ?? [];
    return metas.some((m) => attribute(m, "name")?.toLowerCase() === "digitalsourcetype" && isMark(attribute(m, "content"))) ? "yes" : "no";
  }
  if (kind === "md" || kind === "txt") {
    const head = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text(bytes))?.[1] ?? "";
    return head.split(/\r?\n/).some((line) => /^ai_generated:\s*true\s*$/.test(line) || (line.startsWith("digital_source_type:") && isMark(line))) ? "yes" : "no";
  }
  return "other";
}

function watch(box) {
  const input = box.querySelector("input");
  const answer = box.querySelector(".answer");
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    const result = await file.arrayBuffer().then((b) => look(file.name, new Uint8Array(b))).catch(() => "broken");
    answer.textContent = `${file.name}: ${box.dataset[result]}`;
    answer.dataset.result = result;
    input.value = ""; // the same file, changed, can be chosen again
  });
}
if (typeof document !== "undefined") document.querySelectorAll("[data-mark]").forEach(watch);

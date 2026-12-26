const COMMA: ReadonlySet<string> = new Set(["de", "es", "fr", "pt"]);

let comma = false;
let octets = false;

/** From here on sizes are written the way this language writes them: "1,21 GB" in German, "1,21 Go" in French. */
export function writeSizesFor(locale: string): void {
  const language = locale.split("-")[0] ?? "";
  comma = COMMA.has(language);
  octets = language === "fr";
}

/** "1.21 GB" as the app's language writes it. */
export function localSize(english: string): string {
  const marked = comma ? english.replace(".", ",") : english;
  return octets ? marked.replace(/B$/, "o") : marked;
}

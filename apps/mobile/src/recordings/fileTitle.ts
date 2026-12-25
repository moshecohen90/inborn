/* What cameras, recorders, scanners and messengers call their files, in the languages the app speaks. */
const NAMELESS = new Set(
  (
    "img dsc dscn pxl vid aud ptt rec mov mvi scan scanned scanner document documents doc file image photo picture screenshot recording record audio voice memo note notes video sound track " +
    "new untitled unnamed attachment whatsapp signal telegram camscanner adobe office lens download downloads downloaded copy final draft version page pages part call " +
    "aufnahme aufnahmen sprachmemo sprachnachricht dokument datei bild foto neue neues neuer kopie seite " +
    "grabacion grabación nota voz nueva nuevo documento archivo imagen copia página pagina " +
    "enregistrement nouvel nouveau nouvelle mémo vocal vocale fichier copie " +
    "gravação gravacao novo nova arquivo imagem áudio cópia"
  ).split(" "),
);
const NAMELESS_CJK = /新規|録音|音声|ボイスメモ|スキャン|書類|文書|文件|写真|画像|無題|新增|錄音|語音|備忘錄|掃描|照片|圖片|檔案|새로운|새|녹음|음성|메모|스캔|문서|사진|이미지|파일/g;

/** A name somebody chose stays as the title; IMG_2041 only stands in until the notes name the item. */
export function fileTitle(fileName: string): { title: string; titleSource: "user" | "date" } | null {
  const title = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_\s]+/g, " ")
    .trim();
  if (!title) return null;
  const words = title.toLowerCase().split(/[^\p{L}\p{M}]+/u);
  const said = words.filter((w) => w.length >= 3 && !NAMELESS.has(w));
  const cjk = title.replace(NAMELESS_CJK, "").match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  return { title, titleSource: said.length >= 2 || cjk >= 4 ? "user" : "date" };
}

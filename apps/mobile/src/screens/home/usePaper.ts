import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { assertImportable, detectLanguage, ExtractError, type ExtractFailure } from "@inborn/core";
import { chooseFile } from "../../documents/chooseFile";
import { createExtractors, nativeOcr } from "../../documents/extract";
import { deleteFile, readHead, sizeOf, tempCopy } from "../../documents/files";
import { isSound, ITEM_TYPES, pickedName } from "../../documents/office";
import { pickPhoto, uprightPhoto } from "../../images/pick";
import { afterSheetClose } from "../../lib/sheetHandover";
import { hasWords, readPaper } from "../../recordings/readPaper";
import type { Sheet } from "../../recordings/service";

export type PaperStage =
  | { kind: "reading"; page: number }
  | { kind: "read"; pages: number; preview: string }
  | { kind: "blank"; pages: number }
  | { kind: "denied" | "failed" | "blankFile" }
  | { kind: "error"; reason: ExtractFailure };

export interface PaperFlow {
  /** The sheet of a scan, or what went wrong with a file; null while neither has anything to say. */
  stage: PaperStage | null;
  /** The file being read, for the same card an audio file has while its sound is taken out. */
  reading: { name: string; page: number; pages: number } | null;
  /** The camera, for the first page or one more. */
  scan(): void;
  open(): Promise<void>;
  /** The same for a file that is already here: picked, or shared in by another app. */
  take(file: PickedFile): Promise<void>;
  /** Closes the sheet and keeps what was read; on a page still being read it only drops that page. */
  close(): void;
  cancel(): void;
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
}

interface Page {
  uri: string;
  text: string;
}

const PREVIEW = 200;

interface Options {
  /** What becomes of the pages once they are read. */
  add: (sheets: Sheet[], language: string | null, name: string) => Promise<void>;
  /** Pages the paper already has: the next one is counted after them. */
  from?: number;
  importAudio?: (file: { uri: string; name: string }) => Promise<void>;
}

/** From a paper in the hand or a file on the phone to its pages: photograph or pick, and read it here. */
export function usePaper({ add, from = 0, importAudio }: Options): PaperFlow {
  const { t } = useTranslation();
  const [stage, setStage] = useState<PaperStage | null>(null);
  const [reading, setReading] = useState<PaperFlow["reading"]>(null);
  const kept = useRef<Page[]>([]);
  const job = useRef<AbortController | null>(null);
  const tools = useMemo(() => ({ extractors: createExtractors(), ocr: nativeOcr() }), []);

  const rest = (): PaperStage | null => {
    const last = kept.current.at(-1);
    return last ? { kind: "read", pages: kept.current.length, preview: last.text.replace(/\s+/g, " ").trim().slice(0, PREVIEW) } : null;
  };

  const photograph = async () => {
    const shot = await pickPhoto("camera");
    if (!shot.ok) return setStage(shot.reason === "cancelled" ? rest() : { kind: shot.reason === "permission" ? "denied" : "failed" });
    const ac = new AbortController();
    job.current = ac;
    const page = from + kept.current.length + 1;
    setStage({ kind: "reading", page });
    let used = false;
    try {
      const name = t("item.page", { page });
      const { pages } = await readPaper({ uri: shot.uri, name, kind: "image", bytes: sizeOf(shot.uri) }, { ...tools, signal: ac.signal });
      const text = pages.join("\n");
      if (!hasWords(text)) return setStage({ kind: "blank", pages: kept.current.length });
      kept.current.push({ uri: shot.uri, text });
      used = true;
      setStage(rest());
    } catch (e: unknown) {
      if (ac.signal.aborted) return;
      console.warn("[scan]", e);
      setStage({ kind: "failed" });
    } finally {
      if (!used) deleteFile(shot.uri);
      if (job.current === ac) job.current = null;
    }
  };

  const keep = async () => {
    const pages = kept.current;
    kept.current = [];
    setStage(null);
    if (!pages.length) return;
    try {
      const sheets = pages.map((p, i) => ({ kind: "photo" as const, name: t("item.page", { page: from + i + 1 }), uri: p.uri, pages: [p.text] }));
      await add(sheets, detectLanguage(pages.map((p) => p.text).join("\n")), "");
    } catch (e: unknown) {
      console.warn("[scan] keep", e);
      setStage({ kind: "failed" });
    } finally {
      for (const p of pages) deleteFile(p.uri);
    }
  };

  const open = async () => {
    const file = await chooseFile(ITEM_TYPES).catch(() => null);
    if (file) await take({ uri: file.uri, name: pickedName(file.uri, file.name) });
  };

  const take = async ({ uri, name, mimeType }: PickedFile) => {
    if (importAudio && isSound(uri, name, mimeType ?? undefined)) return importAudio({ uri, name });
    const ac = new AbortController();
    job.current = ac;
    let copy: string | null = null;
    try {
      const bytes = sizeOf(uri);
      const kind = assertImportable(name, bytes, readHead(uri, 64));
      copy = tempCopy(uri, name);
      if (kind === "image") {
        const whole = copy;
        copy = await uprightPhoto(whole);
        if (copy !== whole) deleteFile(whole);
      }
      const { pages, language } = await readPaper({ uri: copy, name, kind, bytes }, { ...tools, signal: ac.signal, onPage: (page, all) => setReading({ name, page, pages: all }) });
      if (!pages.some(hasWords)) return setStage({ kind: "blankFile" });
      await add([{ kind: kind === "image" ? "photo" : kind === "pdf" ? "pdf" : "file", name, uri: copy, pages }], language, name);
    } catch (e: unknown) {
      if (ac.signal.aborted) return;
      console.warn("[open]", e);
      setStage(e instanceof ExtractError ? { kind: "error", reason: e.reason } : { kind: "failed" });
    } finally {
      if (copy) deleteFile(copy);
      setReading(null);
      if (job.current === ac) job.current = null;
    }
  };

  const cancel = () => job.current?.abort();

  return {
    stage,
    reading,
    open,
    take,
    cancel,
    scan: () => {
      const up = stage !== null;
      setStage(null);
      if (up) afterSheetClose(() => void photograph());
      else void photograph();
    },
    close: () => {
      if (stage?.kind === "reading") {
        cancel();
        setStage(rest());
      } else void keep();
    },
  };
}

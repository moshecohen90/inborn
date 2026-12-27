import { useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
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
import { Pages } from "./pages";

export type PaperStage =
  | { kind: "reading"; page: number }
  | { kind: "read"; pages: number; preview: string }
  /** The pages are read and could not be saved; they are still here. */
  | { kind: "unsaved"; pages: number }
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
  /** The same for a file that is already here: picked, or shared in by another app. `folder` when it is not the one that is open. */
  take(file: PickedFile, folder?: string | null): Promise<void>;
  /** Closes the sheet and keeps what was read; on a page still being read it only drops that page. */
  close(): void;
  /** Deletes the pages that could not be saved. */
  discard(): void;
  cancel(): void;
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
}

const PREVIEW = 200;

interface Options {
  /** What becomes of the pages once they are read. */
  add: (sheets: Sheet[], language: string | null, name: string, folder?: string | null) => Promise<void>;
  /** Pages the paper already has: the next one is counted after them. */
  from?: number;
  importAudio?: (file: { uri: string; name: string }, folder?: string | null) => Promise<void>;
}

/** From a paper in the hand or a file on the phone to its pages: photograph or pick, and read it here. */
export function usePaper({ add, from = 0, importAudio }: Options): PaperFlow {
  const { t } = useTranslation();
  const [stage, setStage] = useState<PaperStage | null>(null);
  const [reading, setReading] = useState<PaperFlow["reading"]>(null);
  const [kept] = useState(() => new Pages(deleteFile));
  const job = useRef<AbortController | null>(null);
  const tools = useMemo(() => ({ extractors: createExtractors(), ocr: nativeOcr() }), []);

  const rest = (): PaperStage | null => {
    const { last } = kept;
    return last ? { kind: "read", pages: kept.count, preview: last.text.replace(/\s+/g, " ").trim().slice(0, PREVIEW) } : null;
  };

  const photograph = async () => {
    const shot = await pickPhoto("camera");
    if (!shot.ok) return setStage(shot.reason === "cancelled" ? rest() : { kind: shot.reason === "permission" ? "denied" : "failed" });
    const ac = new AbortController();
    job.current = ac;
    const page = from + kept.count + 1;
    setStage({ kind: "reading", page });
    let used = false;
    try {
      const name = t("item.page", { page });
      const { pages } = await readPaper({ uri: shot.uri, name, kind: "image", bytes: sizeOf(shot.uri) }, { ...tools, signal: ac.signal });
      const text = pages.join("\n");
      if (!hasWords(text)) return setStage({ kind: "blank", pages: kept.count });
      kept.add({ uri: shot.uri, text });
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
    setStage(null);
    try {
      await kept.save((pages) =>
        add(
          pages.map((p, i) => ({ kind: "photo" as const, name: t("item.page", { page: from + i + 1 }), uri: p.uri, pages: [p.text] })),
          detectLanguage(pages.map((p) => p.text).join("\n")),
          "",
        ),
      );
    } catch (e: unknown) {
      console.warn("[scan] keep", e);
      afterSheetClose(() => setStage({ kind: "unsaved", pages: kept.count }));
    }
  };

  const open = async () => {
    const file = await chooseFile(ITEM_TYPES).catch(() => null);
    if (!file) return;
    try {
      await take({ uri: file.uri, name: pickedName(file.uri, file.name) });
    } finally {
      /* The iPhone hands over a copy of its own, which nothing else deletes. */
      if (Platform.OS === "ios") deleteFile(file.uri);
    }
  };

  const take = async ({ uri, name, mimeType }: PickedFile, folder?: string | null) => {
    if (importAudio && isSound(uri, name, mimeType ?? undefined)) return importAudio({ uri, name }, folder);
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
      if (!pages.some(Boolean)) return setStage({ kind: "blankFile" });
      await add([{ kind: kind === "image" ? "photo" : kind === "pdf" ? "pdf" : "file", name, uri: copy, pages }], language, name, folder);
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
    discard: () => {
      kept.clear();
      setStage(null);
    },
    scan: () => {
      if (kept.saving) return;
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

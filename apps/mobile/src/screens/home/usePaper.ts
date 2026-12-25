import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { assertImportable, detectLanguage, ExtractError, type ExtractFailure } from "@inborn/core";
import { chooseFile } from "../../documents/chooseFile";
import { createExtractors, nativeOcr } from "../../documents/extract";
import { deleteFile, readHead, sizeOf, tempCopy } from "../../documents/files";
import { isSound, ITEM_TYPES, pickedName } from "../../documents/office";
import { pickPhoto, uprightPhoto } from "../../images/pick";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useRecordings } from "../../recordings";
import { hasWords, readPaper } from "../../recordings/readPaper";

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
  /** Closes the sheet and keeps what was read; on a page still being read it only drops that page. */
  close(): void;
  cancel(): void;
}

interface Page {
  uri: string;
  text: string;
}

const PREVIEW = 200;

/** From a paper in the hand or a file on the phone to an item: photograph or pick, read it here, open it. */
export function usePaper({ importAudio, folder, onItem }: { importAudio: (file: { uri: string; name: string }) => Promise<string | null>; folder: string | null; onItem: (id: string) => void }): PaperFlow {
  const { service } = useRecordings();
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
    const page = kept.current.length + 1;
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
    if (!service || !pages.length) return;
    try {
      const sheets = pages.map((p, i) => ({ kind: "photo" as const, name: t("item.page", { page: i + 1 }), uri: p.uri, pages: [p.text] }));
      onItem(await service.addPaper(sheets, detectLanguage(pages.map((p) => p.text).join("\n")), "", folder));
    } catch (e: unknown) {
      console.warn("[scan] keep", e);
      setStage({ kind: "failed" });
    } finally {
      for (const p of pages) deleteFile(p.uri);
    }
  };

  const open = async () => {
    if (!service) return;
    const file = await chooseFile(ITEM_TYPES).catch(() => null);
    if (!file) return;
    const name = pickedName(file.uri, file.name);
    if (isSound(file.uri, name)) {
      const id = await importAudio({ uri: file.uri, name });
      if (id) onItem(id);
      return;
    }
    const ac = new AbortController();
    job.current = ac;
    let copy: string | null = null;
    try {
      const bytes = sizeOf(file.uri);
      const kind = assertImportable(name, bytes, readHead(file.uri, 64));
      copy = tempCopy(file.uri, name);
      if (kind === "image") {
        const whole = copy;
        copy = await uprightPhoto(whole);
        if (copy !== whole) deleteFile(whole);
      }
      const { pages, language } = await readPaper({ uri: copy, name, kind, bytes }, { ...tools, signal: ac.signal, onPage: (page, all) => setReading({ name, page, pages: all }) });
      if (!pages.some(hasWords)) return setStage({ kind: "blankFile" });
      onItem(await service.addPaper([{ kind: kind === "image" ? "photo" : kind === "pdf" ? "pdf" : "file", name, uri: copy, pages }], language, name, folder));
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

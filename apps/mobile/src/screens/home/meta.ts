import { PAGE_MS, clock, isPaper, nextMonth, pageAt, type Recording } from "@inborn/core";
import type { RecordingsState } from "../../recordings/service";
import { formatWhen } from "../../lib/when";

type T = (key: string, options?: Record<string, unknown>) => string;

const size = (t: T, r: Recording) => (isPaper(r) ? t("documents.pages", { count: Math.round(r.durationMs / PAGE_MS) }) : clock(r.durationMs));
const join = (parts: (string | false | null)[]) => parts.filter(Boolean).join(" · ");

/** What the worker is doing with this item right now, in a few words. */
export function liveState(t: T, r: Recording, state: Pick<RecordingsState, "live" | "work">): string | null {
  if (state.live?.id === r.id) return t(state.live.paused ? "recorder.paused" : "recorder.recording");
  if (state.work?.id !== r.id) return null;
  const { step, form, share } = state.work;
  const percent = Math.floor(share * 100);
  if (step === "form" && form) return t("item.status.form", { form: t(`form.${form}`), percent });
  return step === "notes" ? t("home.meta.notes") : t("home.meta.writing", { percent });
}

/** While a title is only the date, the line under it says what the thing is instead of the date again. */
const what = (t: T, r: Recording, date: () => string) => (r.origin === "sample" ? t("home.example") : r.titleSource === "date" ? t(`kind.${r.origin}`) : date());

/** One line under the title in the list: when, how long, and either what is happening or what came of it. The folder is left out inside it. */
export function rowMeta(t: T, locale: string, r: Recording, state: Pick<RecordingsState, "live" | "work">, inFolder = false): string {
  const live = liveState(t, r, state);
  return join([!inFolder && r.folder, what(t, r, () => formatWhen(r.createdAt, locale)), r.stage !== "recording" && size(t, r), live ?? join([...r.forms.map((f) => t(`form.${f}`)), r.openTasks > 0 && t("home.meta.tasks", { count: r.openTasks })])]);
}

/** The line under the title on the item page. A language we have no name for is left out. */
export function pageMeta(t: T, locale: string, r: Recording): string {
  const language = r.language ? t(`language.${r.language}`, { defaultValue: "" }) : "";
  return join([what(t, r, () => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(r.createdAt))), size(t, r), language]);
}

/* It is always the first of a month, and these two languages write that day as an ordinal. */
const FIRST: Record<string, string> = { fr: "1er ", "pt-BR": "1º " };

/** The day the free documents start again. */
export const freeAgain = (locale: string): string => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(new Date(nextMonth(Date.now()))).replace(/^1 /, FIRST[locale] ?? "1 ");

/** Where a line stands: the minute of a recording, the page of a paper. */
export const placeIn = (t: T, r: Recording, ms: number): string => (isPaper(r) ? t("item.page", { page: pageAt(ms) }) : clock(ms));

import { LOCALE_NAMES } from "@inborn/i18n";

/** A language in its own name, the way its reader looks for it. */
export function languageName(tag: string): string {
  if (tag in LOCALE_NAMES) return LOCALE_NAMES[tag as keyof typeof LOCALE_NAMES];
  try {
    return new Intl.DisplayNames([tag], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

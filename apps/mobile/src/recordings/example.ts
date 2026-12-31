import { File, Paths } from "expo-file-system";
import { i18next } from "@inborn/i18n";
import type { Example } from "./service";

const shipped = (name: string) => new File(Paths.bundle, name);

/** The lease that comes inside the app (assets/examples, made by design/examples/lease.mjs), in the language it opened in. */
export const example = (): Example => {
  const file = `lease-${i18next.language}`;
  return { ...(JSON.parse(shipped(`${file}.json`).textSync()) as Omit<Example, "uri">), uri: shipped(`${file}.pdf`).uri };
};

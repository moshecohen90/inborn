import { File, Paths } from "expo-file-system";
import { i18next } from "@inborn/i18n";
import type { Example } from "./service";

const shipped = (name: string) => new File(Paths.bundle, name);

/** The dictations that come inside the app (assets/examples), in the language it opened in; the lawyer's ends up on top. */
export const examples = (): Example[] =>
  ["doctor", "lawyer"].map((who) => {
    const name = `example-${i18next.language}-${who}`;
    return { ...(JSON.parse(shipped(`${name}.json`).textSync()) as Omit<Example, "audio">), audio: shipped(`${name}.m4a`).uri };
  });

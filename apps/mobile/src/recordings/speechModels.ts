import { TRANSLATION_LANGUAGES } from "@inborn/core";

/** The two files inside the app itself (speech-files.json, plugins/withBundledSpeech.js): the first recording needs no download. */
export const BASE_FILE = "ggml-base-q5_1.bin";
export const VAD_FILE = "ggml-silero-v6.2.0.bin";

/** Catalog ids of the two better listeners a user can add; the smallest one ships inside the app. */
export const PARAKEET_ID = "speech-parakeet";
export const WHISPER_SMALL_ID = "speech-whisper-small";

/** What Parakeet TDT 0.6B v3 was trained on: 25 European languages. */
export const PARAKEET_LANGUAGES: ReadonlySet<string> = new Set("bg cs da de el en es et fi fr hr hu it lt lv mt nl pl pt ro ru sk sl sv uk".split(" "));

/** The better listener for someone who speaks `language`. */
export const listenerFor = (language: string): string => (PARAKEET_LANGUAGES.has(language) ? PARAKEET_ID : WHISPER_SMALL_ID);

const WIDELY_SPOKEN: ReadonlySet<string> = new Set(TRANSLATION_LANGUAGES.map((l) => l.code));

/**
 * Whether a language the small model heard by itself may be true: in a noisy English meeting it hears Welsh, and more
 * surely than it hears the English around it.
 */
export const believable = (heard: string, phone: readonly string[]): boolean => PARAKEET_LANGUAGES.has(heard) || WIDELY_SPOKEN.has(heard) || phone.includes(heard);

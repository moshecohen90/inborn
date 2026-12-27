import { TRANSLATION_LANGUAGES } from "@inborn/core";

/** The two files inside the app itself (speech-files.json, plugins/withBundledSpeech.js): the first recording needs no download. */
export const BASE_FILE = "ggml-base-q5_1.bin";
export const VAD_FILE = "ggml-silero-v6.2.0.bin";

/** Catalog ids of the two better listeners a user can add; the smallest one ships inside the app. */
export const COHERE_ID = "speech-cohere";
export const WHISPER_SMALL_ID = "speech-whisper-small";

/** Cohere Transcribe opens two files: the catalog's first part writes, this one listens. */
export const COHERE_ENCODER = "mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf";
export const COHERE_LANGUAGES: ReadonlySet<string> = new Set("ar de el en es fr it ja ko nl pl pt vi zh".split(" "));

/** The better listener for someone who speaks `language`. */
export const listenerFor = (language: string): string => (COHERE_LANGUAGES.has(language) ? COHERE_ID : WHISPER_SMALL_ID);

const WIDELY_SPOKEN: ReadonlySet<string> = new Set([...TRANSLATION_LANGUAGES.map((l) => l.code), ..."bg cs da el et fi hr hu lt lv mt nl ro sk sl sv".split(" ")]);

/**
 * Whether a language the small model heard by itself may be true: in a noisy English meeting it hears Welsh, and more
 * surely than it hears the English around it.
 */
export const believable = (heard: string, phone: readonly string[]): boolean => WIDELY_SPOKEN.has(heard) || phone.includes(heard);

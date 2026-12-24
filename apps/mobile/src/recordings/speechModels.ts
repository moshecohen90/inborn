/** Catalog ids of the two better listeners a user can add; the smallest one ships inside the app. */
export const PARAKEET_ID = "speech-parakeet";
export const WHISPER_SMALL_ID = "speech-whisper-small";

/** What Parakeet TDT 0.6B v3 was trained on: 25 European languages. */
export const PARAKEET_LANGUAGES: ReadonlySet<string> = new Set("bg cs da de el en es et fi fr hr hu it lt lv mt nl pl pt ro ru sk sl sv uk".split(" "));

/** The better listener for someone who speaks `language`. */
export const listenerFor = (language: string): string => (PARAKEET_LANGUAGES.has(language) ? PARAKEET_ID : WHISPER_SMALL_ID);

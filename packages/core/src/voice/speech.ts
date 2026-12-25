import { scriptOf } from "../chat/language";

/** Which engine a tap on the mic uses (spec §7.4). Both run on the device. */
export type DictationEngine = "system" | "whisper";

export interface DictationSignals {
  /** The OS recogniser can run fully on the device for the wanted locale; anything else would send audio to a server. */
  systemOnDevice: boolean;
  /** The speech model that ships inside the app can be used here (the phone apps; not a browser). */
  whisperReady: boolean;
}

/** The system engine first: it writes while the person speaks. */
export function chooseDictation(s: DictationSignals): DictationEngine | null {
  if (s.systemOnDevice) return "system";
  return s.whisperReady ? "whisper" : null;
}

/** BCP 47 tag for reading `text` aloud: the script decides, the UI locale breaks the Latin tie. */
export function speechLanguage(text: string, uiLocale: string): string {
  switch (scriptOf(text)) {
    case "hebrew":
      return "he-IL";
    case "arabic":
      return "ar-SA";
    case "cyrillic":
      return "ru-RU";
    case "cjk":
      return "zh-CN";
    case "japanese":
      return "ja-JP";
    case "korean":
      return "ko-KR";
    case "greek":
      return "el-GR";
    default:
      return normalizeLocale(uiLocale);
  }
}

const REGION: Record<string, string> = { en: "en-US", de: "de-DE", fr: "fr-FR", es: "es-ES", pt: "pt-BR", ja: "ja-JP", he: "he-IL", it: "it-IT", ar: "ar-SA", ru: "ru-RU", zh: "zh-CN" };

/** "pt-BR" stays, "pt_BR" and "de" become tags a synthesiser understands. */
export function normalizeLocale(locale: string): string {
  const tag = locale.replace("_", "-");
  const [lang, region] = tag.split("-");
  if (!lang) return "en-US";
  if (region) return `${lang.toLowerCase()}-${region.toUpperCase()}`;
  return REGION[lang.toLowerCase()] ?? lang.toLowerCase();
}

export interface SpeechVoice {
  identifier: string;
  language: string;
  /** "Enhanced" on iOS, `quality` from Android; "network" marks a voice that needs a connection (web `localService === false`). */
  quality?: string;
  /** False when the platform says the voice is synthesised remotely; undefined when it cannot say. */
  local?: boolean;
}

/** Best local voice for a language: exact tag, then same language, enhanced quality first; never a network voice. */
export function pickVoice(voices: SpeechVoice[], language: string): SpeechVoice | undefined {
  const want = normalizeLocale(language).toLowerCase();
  const lang = want.split("-")[0]!;
  const local = voices.filter((v) => v.local !== false && v.quality?.toLowerCase() !== "network");
  const rank = (v: SpeechVoice) => (v.quality?.toLowerCase() === "enhanced" || v.quality?.toLowerCase() === "premium" ? 0 : 1);
  const exact = local.filter((v) => v.language.replace("_", "-").toLowerCase() === want).sort((a, b) => rank(a) - rank(b));
  if (exact[0]) return exact[0];
  const same = local.filter((v) => v.language.replace("_", "-").toLowerCase().split("-")[0] === lang).sort((a, b) => rank(a) - rank(b));
  return same[0];
}

/**
 * Sentences for the synthesiser: one utterance per sentence keeps "stop" responsive and lets a screen reader follow
 * (§10.8 #53 "announcements per sentence"). Long sentences are split at clause boundaries near `max`.
 */
export function speechChunks(text: string, max = 240): string[] {
  const out: string[] = [];
  const sentences = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?؟。！？])\s+|\n+/);
  for (const s of sentences) {
    let rest = s.trim();
    while (rest.length > max) {
      let cut = rest.lastIndexOf(", ", max);
      if (cut < max / 2) cut = rest.lastIndexOf(" ", max);
      if (cut < max / 2) cut = max;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/** iOS reports "interrupted" when the just-dismissed permission alert takes the audio session with it. */
export const DICTATION_START_RETRY_WINDOW_MS = 500;

/**
 * Whether a failed system-dictation start should be retried silently once: only the audio-session interruption
 * that lands within the retry window of `start()` (the permission alert closing), and only on the first attempt.
 */
export function shouldRetryDictationStart(s: { code: string; afterMs: number; attempt: number }): boolean {
  return s.code === "interrupted" && s.attempt === 0 && s.afterMs >= 0 && s.afterMs <= DICTATION_START_RETRY_WINDOW_MS;
}

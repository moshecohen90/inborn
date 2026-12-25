import { languageRank, languageTierOf, useRank, useTierOf } from "./fit";
import { TIER_ORDER, defaultTier, fitsRoom, maxTier, ramFit, roomNote, type DeviceProfile, type RamFit, type RoomNote, type StorageRoom } from "./pick";
import { tooSlowHere } from "./speed";
import { ENGINE_VERSION, type CatalogModel, type LanguageTier, type UseCase, type UseTier } from "./types";
import type { QuickActionId } from "../chat/quickActions";
import { isRewriteAsk } from "../chat/length";
import { isPlainChatTurn } from "../chat/smallTalk";

/** §7.8 recommendation rule: by use, by language, on this device. Pure; the vault and the chat both call it. */
export interface RecommendInput {
  use: UseCase;
  /** Several uses at once (the vault's Best for): a model is as good as its weakest; absent or one item ranks by `use` alone. */
  uses?: readonly UseCase[];
  /** ISO 639-1 of what the user writes (or the app language); null when unknown, then language does not rank. */
  languageCode: string | null;
  device: DeviceProfile;
  /** Ids ready to load now. */
  installed: readonly string[];
  catalog: readonly CatalogModel[];
  engineVersion?: number;
  /** Free space right now; with it, a model that fits outranks every one that does not. Unknown when absent. */
  room?: StorageRoom | null;
}

export interface RecommendReason {
  use: UseCase;
  useTier: UseTier;
  languageCode: string | null;
  languageTier: LanguageTier | null;
  ramFit: RamFit;
  installed: boolean;
  /** Set only for several uses: each picked use with its tier; `use` / `useTier` then name the weakest. */
  useTiers?: { use: UseCase; tier: UseTier }[];
}

export interface ModelRecommendation {
  model: CatalogModel;
  reason: RecommendReason;
}

const tierIndex = (m: CatalogModel): number => (m.tier ? TIER_ORDER.indexOf(m.tier) : -1);

/** The picked use this model is worst at (the first one on a tie); several uses are only as good as this one. */
export function weakestUse(model: Pick<CatalogModel, "fit">, uses: readonly UseCase[]): { use: UseCase; tier: UseTier } {
  return uses.map((use) => ({ use, tier: useTierOf(model, use)! })).reduce((a, b) => (useRank(b.tier) < useRank(a.tier) ? b : a));
}

/** At least "good" at every picked use: the vault lists these above its "not good at all of these" line. */
export const goodAtAll = (r: ModelRecommendation): boolean => r.reason.useTier !== "weak";

/** Chat models this device can run, best first: language, then use, then runs well, then already installed, then the §6.3 tier. */
export function rankModels(input: RecommendInput): ModelRecommendation[] {
  const { device, languageCode, use } = input;
  const several = !!input.uses && input.uses.length > 1;
  const ceiling = TIER_ORDER.indexOf(maxTier(device));
  const wanted = TIER_ORDER.indexOf(defaultTier(device));
  const engine = input.engineVersion ?? ENGINE_VERSION;
  const rows = input.catalog
    /* A tier that measures below a usable rate on this chip class is still installable, never recommended (QA F37). */
    .filter((m) => m.role === "chat" && m.fit && m.tier && m.minEngine <= engine && tierIndex(m) <= ceiling && ramFit(m, device.ramGB) !== "no" && !tooSlowHere(device.chip, m.tier))
    .map((model): ModelRecommendation => {
      const reason: RecommendReason = { use, useTier: useTierOf(model, use)!, languageCode, languageTier: languageTierOf(model, languageCode), ramFit: ramFit(model, device.ramGB), installed: input.installed.includes(model.id) };
      if (!several) return { model, reason };
      const weakest = weakestUse(model, input.uses!);
      return { model, reason: { ...reason, use: weakest.use, useTier: weakest.tier, useTiers: input.uses!.map((u) => ({ use: u, tier: useTierOf(model, u)! })) } };
    });
  const score = (r: ModelRecommendation): number[] => [
    /* Good at all the picked uses leads, above room and language, so the vault's one divider splits every section cleanly. */
    ...(several ? [goodAtAll(r) ? 1 : 0] : []),
    fitsRoom(r.model, input.room) ? 1 : 0,
    languageCode ? languageRank(r.reason.languageTier ?? undefined) : 0,
    useRank(r.reason.useTier),
    r.reason.ramFit === "well" ? 1 : 0,
    r.reason.installed ? 1 : 0,
    -Math.abs(tierIndex(r.model) - wanted),
    -tierIndex(r.model),
  ];
  return rows.sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sb[i]! - sa[i]!;
    return 0;
  });
}

export const recommendModel = (input: RecommendInput): ModelRecommendation | null => rankModels(input)[0] ?? null;

/**
 * The one RECOMMENDED every surface names (Moshe 23.9, decision 6: the best model for this device first): §7.8 on
 * use, language and device, with what is already installed left out, so a bundled Instant never outranks the tier
 * the device is meant to run. The vault, the chat's Model sheet and the browser offer all call this.
 */
export const deviceRecommendation = (input: RecommendInput): ModelRecommendation | null => rankModels({ ...input, installed: [] })[0] ?? null;

/** "Fast needs 1.55 GB; you have 944 MB": set when the free space, and nothing else, moved `deviceRecommendation` off its first choice. */
export const recommendationRoomNote = (input: RecommendInput): RoomNote | null =>
  roomNote(input.room, (room) => deviceRecommendation({ ...input, room })?.model);

/** True when even this pick is basic/none for the language or weak for the use; the vault then says "nothing here is good at…" instead of RECOMMENDED. An unrated language (tier null) is never a claim either way. */
export const recommendationIsWeak = (r: ModelRecommendation): boolean =>
  (r.reason.languageCode !== null && (r.reason.languageTier === "basic" || r.reason.languageTier === "none")) || r.reason.useTier === "weak";

export interface UseSignals {
  text: string;
  hasDocuments?: boolean;
  quickAction?: QuickActionId | null;
  dictated?: boolean;
}

const CODE_MARKS: readonly RegExp[] = [
  /\b(?:function|const|let|var|def|class|import|return|public|private|void|int|fn|struct|impl|elif|lambda)\b[^\n]*[{(:;=]/,
  /=>|::|->|\+\+|&&|\|\|/,
  /<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?>/i,
  /;\s*$/m,
  /\b(?:SELECT|INSERT|UPDATE|DELETE)\b[\s\S]+\b(?:FROM|INTO|SET|WHERE)\b/i,
  /#include|#!\/|\$\(|\bnpm |\bpip |\bgit |\bconsole\.log|printf\(|System\.out/,
  /\b(?:code|bug|regex|script|compile|stack ?trace|exception|function|typescript|python|javascript|sql)\b/i,
];
const MATH_MARKS: readonly RegExp[] = [/\b(?:solve|equation|integral|derivative|probability|theorem|prove|logarithm|matrix)\b/i, /\d\s*[+\-*/×÷^]\s*\d+\s*=/, /\\(?:frac|int|sum|sqrt)\b/, /\b\d+\s*[+\-*/×÷]\s*\d+\s*[+\-*/×÷=]/];

/* "Write a Python function that…" names one code word, which `looksLikeCode` (two marks) rightly reads as prose. */
const CODE_ASK =
  /\b(?:write|create|make|give me|implement|build)\b[^.?!\n]{0,40}\b(?:function|script|code|program|class|regex|query|snippet)\b|(?:schreib|erstell)[^.?!\n]{0,40}(?:funktion|skript|code|programm)|(?:escrib|crea|haz)[^.?!\n]{0,40}(?:función|script|código|programa)|(?:écri|crée|fais)[^.?!\n]{0,40}(?:fonction|script|code|programme)|(?:escrev|cri[ae]|faça)[^.?!\n]{0,40}(?:função|script|código|programa)|(?:関数|スクリプト|コード|プログラム)[^。？\n]{0,20}(?:書い|作っ|作成)|(?:함수|스크립트|코드|프로그램)[^.?\n]{0,20}(?:작성|짜|만들|써)|(?:寫|写|編寫|编写)[^。？\n]{0,20}(?:函數|函数|程式|程序|代碼|代码|腳本|脚本)/i;

export const looksLikeCode = (text: string): boolean => /```/.test(text) || CODE_MARKS.filter((re) => re.test(text)).length >= 2;
export const looksLikeMath = (text: string): boolean => MATH_MARKS.some((re) => re.test(text));

const QUICK_USE: Record<QuickActionId, UseCase> = { shorten: "writing", fixGrammar: "writing", translate: "translate", explain: "chat" };

/** What the user decided to do, from the strongest signal down: attached documents, a quick action, code or math in the text, dictation, else chat. */
export function detectUse(s: UseSignals): UseCase {
  /* "thank you" or "And now" with a file attached is not a documents question, so it never earns the documents model advice. */
  if (s.hasDocuments && !isPlainChatTurn(s.text)) return "documents";
  if (s.quickAction) return QUICK_USE[s.quickAction];
  if (looksLikeCode(s.text) || CODE_ASK.test(s.text)) return "code";
  if (looksLikeMath(s.text)) return "math";
  if (s.dictated) return "voice";
  if (isRewriteAsk(s.text)) return "writing";
  return "chat";
}

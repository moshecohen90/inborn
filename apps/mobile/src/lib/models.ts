import { BUNDLED_MANIFEST, type CatalogModel } from "@inborn/core";

/** Friendly model names for chips and labels (§8.2: "friendly name only, no size"), taken from the catalog so the chip never disagrees with the vault. */
const NAMES: Record<string, string> = Object.fromEntries(BUNDLED_MANIFEST.models.map((m) => [m.id, m.name.toUpperCase()]));

export const IMPORT_PREFIX = "import:";
const QUANT_SUFFIX = /[-_.](?:i?q\d[a-z0-9_]*|f16|f32|bf16|fp16)$/i;

/** "import:Qwen3.5-0.8B-Q4_K_M.gguf" → "Qwen3.5-0.8B": the file name without extension and quantization tag (§6.6 import). */
export function importDisplayName(id: string): string {
  const file = id.startsWith(IMPORT_PREFIX) ? id.slice(IMPORT_PREFIX.length) : id;
  const base = file.replace(/\.gguf$/i, "").replace(/\.bin$/i, "");
  const trimmed = base.replace(QUANT_SUFFIX, "");
  return (trimmed || base).replace(/[_]+/g, " ").trim();
}

export const modelLabel = (id: string): string => NAMES[id] ?? (id.startsWith(IMPORT_PREFIX) ? importDisplayName(id).toUpperCase() : id.toUpperCase());
export const modelNames = (): Record<string, string> => ({ ...NAMES });

/* Every writer does the same job for the reader, whichever file the phone gets, so they share one name and one line. */
const copyKey = (id: string): string => (id.startsWith("writer-") ? "writer" : id);

/** The engine used when no model is installed yet (packages/core NullLM); it answers with one fixed line and loads nothing. */
export const NULL_MODEL_ID = "null";

/** What a line calls the engine: the loaded model, or the localized "no model" wording, never the raw id. */
export const chipLabel = (t: Translate, modelId: string): string => (modelId === NULL_MODEL_ID ? t("onboarding.model.none") : t(`models.name.${copyKey(modelId)}`, { defaultValue: modelLabel(modelId) }));

/** The chat's load log line, naming its subject; null for the no-model engine, which has nothing to report (QA F16). Shape `<engine> loaded … in N ms` is what scripts/web-smoke.mjs reads. */
export function describeLoad(engineId: string, modelId: string, uri: string, ms: number): string | null {
  if (modelId === NULL_MODEL_ID || engineId === NULL_MODEL_ID) return null;
  return `[inborn] ${engineId} loaded model ${modelLabel(modelId)} (${modelId}) from ${uri} in ${ms} ms`;
}

/** Anything with a `t`: the resolver is called from components and from plain functions alike. */
export type Translate = (key: string, options?: Record<string, unknown>) => string;

/** A model's name in the user's language: the companions carry a locale key, so one pack has one name on every screen (F346); chat tiers keep the catalog name. */
export const modelName = (t: Translate, model: Pick<CatalogModel, "id" | "name">): string => t(`models.name.${copyKey(model.id)}`, { defaultValue: model.name });

/* The manifest is signed, so its English text cannot be translated in place; the locale files carry a key per catalog id
   and the manifest line is the fallback for imported and Hugging Face files, which have no key. */
export const modelCopy = (t: Translate, model: Pick<CatalogModel, "id" | "goodFor">): string => (model.goodFor ? t(`models.copy.${copyKey(model.id)}.goodFor`, { defaultValue: model.goodFor }) : "");

/* Photo packs and the document index served features that are gone; their files stay until the reader removes them. */
const UNUSED_ROLES: readonly CatalogModel["role"][] = ["vision", "embedding"];

/** What a file does for the reader, or that nothing uses it any more. */
export const modelPurpose = (t: Translate, model: Pick<CatalogModel, "id" | "goodFor" | "role">): string => (UNUSED_ROLES.includes(model.role) ? t("storage.models.unused") : modelCopy(t, model));

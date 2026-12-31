/* Phones report a little under their marketing size (7.4 GiB on an "8 GB" phone); §6.3 speaks in marketing sizes. */
export function marketingRamGB(bytes: number): number {
  const gb = bytes / 1024 ** 3;
  const steps = [2, 3, 4, 6, 8, 12, 16, 24, 32, 64, 128];
  return steps.find((s) => gb <= s + 0.05) ?? Math.round(gb);
}

/**
 * The one RAM number every reader uses: the marketed size, never raw GiB. The guard read raw GiB while the vault and
 * the catalog read the marketed size, which put a "6 GB" phone on both sides of Fast's 6 GB minimum (QA F43).
 */
export const ramGBFromBytes = (totalBytes: number | null | undefined): number | null => (totalBytes && totalBytes > 0 ? marketingRamGB(totalBytes) : null);

/* Android 12+ reports the SoC id (`Build.SOC_MODEL`); the marketing name is what a buyer recognises. */
const ANDROID_SOCS: Record<string, string> = {
  SDM845: "Snapdragon 845",
  SDM855: "Snapdragon 855",
  SM8150: "Snapdragon 855",
  SM8250: "Snapdragon 865",
  SM8350: "Snapdragon 888",
  SM8450: "Snapdragon 8 Gen 1",
  SM8475: "Snapdragon 8+ Gen 1",
  SM8550: "Snapdragon 8 Gen 2",
  SM8635: "Snapdragon 8s Gen 3",
  SM8650: "Snapdragon 8 Gen 3",
  SM8735: "Snapdragon 8s Gen 4",
  SM8750: "Snapdragon 8 Elite",
  SM8845: "Snapdragon 8 Gen 5",
  SM8850: "Snapdragon 8 Elite Gen 5",
  SM8950: "Snapdragon 8 Elite Gen 6",
  SM8975: "Snapdragon 8 Elite Extreme Gen 6",
  SM7325: "Snapdragon 778G",
  SM7450: "Snapdragon 7 Gen 1",
  SM7475: "Snapdragon 7+ Gen 2",
  SM7550: "Snapdragon 7 Gen 3",
  SM7675: "Snapdragon 7+ Gen 3",
  SM6375: "Snapdragon 695",
  SM6450: "Snapdragon 6 Gen 1",
  GS101: "Tensor",
  GS201: "Tensor G2",
  ZUMA: "Tensor G3",
  "ZUMA PRO": "Tensor G4",
  S5E9925: "Exynos 2200",
  S5E9945: "Exynos 2400",
  S5E9955: "Exynos 2500",
  S5E9965: "Exynos 2600",
  MT6891: "Dimensity 1100",
  MT6893: "Dimensity 1200",
  MT6895: "Dimensity 8100",
  MT6896: "Dimensity 8200",
  MT6897: "Dimensity 8300",
  MT6899: "Dimensity 8400",
  MT6983: "Dimensity 9000",
  MT6985: "Dimensity 9200",
  MT6989: "Dimensity 9300",
  MT6991: "Dimensity 9400",
  MT6993: "Dimensity 9500",
  MT6995: "Dimensity 9600 Pro",
};

/* Phones on Android 11 and older have no SoC field; the few models we measured on are named by their model code. */
const ANDROID_MODELS: Record<string, string> = {
  "ONEPLUS A6013": "Snapdragon 845",
  "ONEPLUS A6003": "Snapdragon 845",
  "ONEPLUS A6010": "Snapdragon 845",
  "ONEPLUS A6000": "Snapdragon 845",
  "PIXEL 6": "Tensor",
  "PIXEL 6 PRO": "Tensor",
  "PIXEL 6A": "Tensor",
  "PIXEL 7": "Tensor G2",
  "PIXEL 7 PRO": "Tensor G2",
  "PIXEL 7A": "Tensor G2",
  "PIXEL 8": "Tensor G3",
  "PIXEL 8 PRO": "Tensor G3",
  "PIXEL 8A": "Tensor G3",
  "PIXEL 9": "Tensor G4",
  "PIXEL 9 PRO": "Tensor G4",
  "PIXEL 9A": "Tensor G4",
};

/** "Snapdragon 845" from the SoC id or the model code; null when neither is known (the caller falls back to the model name). */
export function androidChipName(socModel: string | null | undefined, modelName: string | null | undefined): string | null {
  const soc = (socModel ?? "").trim().toUpperCase();
  if (soc && soc !== "UNKNOWN") {
    /* A Pixel reports the name itself. */
    if (/^TENSOR( G\d+)?$/.test(soc)) return soc.replace("TENSOR", "Tensor");
    if (ANDROID_SOCS[soc]) return ANDROID_SOCS[soc]!;
    /* Some vendors report a lowercase or suffixed id ("sm8550-ab"); match the leading id. */
    const base = Object.keys(ANDROID_SOCS).find((k) => soc.startsWith(k));
    if (base) return ANDROID_SOCS[base]!;
  }
  const model = (modelName ?? "").trim().toUpperCase();
  return model ? (ANDROID_MODELS[model] ?? null) : null;
}

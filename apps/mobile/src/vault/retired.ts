/** Models earlier versions put on phones and the catalog no longer carries. */
export const RETIRED_MODELS: readonly { id: string; files: readonly string[]; packs: readonly string[] }[] = [
  { id: "speech-whisper-base", files: ["ggml-base.bin"], packs: ["inborn_model_speech"] },
];

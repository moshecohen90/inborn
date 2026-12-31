/** Models earlier versions put on phones and the catalog no longer carries. */
export const RETIRED_MODELS: readonly { id: string; files: readonly string[]; packs: readonly string[] }[] = [
  { id: "speech-whisper-base", files: ["ggml-base.bin"], packs: ["inborn_model_speech"] },
];

/** Packs of models the catalog still knows but this app no longer ships: a copy the vault adopted stays, whatever Play itself still holds goes. */
export const RETIRED_PACKS: readonly string[] = ["inborn_model", "inborn_model_fast", "inborn_model_sharp", "inborn_model_sharp_2", "inborn_model_embed", "inborn_model_vision", "inborn_model_vision_fast"];

/** Models of the catalog that a newer one took over from: a copy on the phone goes once the newer one works there. */
export const REPLACED_MODELS: readonly string[] = ["writer"];

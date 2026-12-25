/* Web / desktop: the speech model ships inside the phone apps only. */
export interface Transcription {
  text: string;
  language?: string;
  whisperLanguage: string;
  ms: number;
}

export const whisperAvailable = (): boolean => false;

class WhisperEngine {
  loadMs = 0;
  async load(): Promise<never> {
    throw new Error("whisper-unavailable");
  }
  async transcribe(_samples: Float32Array, _opts: { language?: string; signal?: AbortSignal } = {}): Promise<Transcription> {
    throw new Error("whisper-unavailable");
  }
  async transcribeFile(_uri: string, _opts: { language?: string } = {}): Promise<Transcription> {
    throw new Error("whisper-unavailable");
  }
  rest(): void {}
  async unload(): Promise<void> {}
}

let engine: WhisperEngine | null = null;
export const getWhisper = (): WhisperEngine => (engine ??= new WhisperEngine());

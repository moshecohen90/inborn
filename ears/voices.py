import json, os, sys, time, torch, numpy as np, soundfile as sf
from qwen_tts import Qwen3TTSModel
torch.set_num_threads(os.cpu_count())
job = json.load(open("ears/voices/jobs.json"))[sys.argv[1]]; os.makedirs("takes", exist_ok=True)
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", device_map="cpu", dtype=torch.float32)
prompt = m.create_voice_clone_prompt(ref_audio="ears/voices/" + job["ref"], ref_text=job["ref_text"], x_vector_only_mode=False)
east = job["lang"] == "Chinese"
for seed in job["seeds"]:
    for n, text in job["paras"].items():
        torch.manual_seed(seed); np.random.seed(seed); t = time.time()
        # 12.5 tokens a second; a take that runs far past its text is a runaway
        wavs, sr = m.generate_voice_clone(text=text, language=job["lang"], voice_clone_prompt=prompt, max_new_tokens=int(len(text) * (5 if east else 1.6)) + 60)
        a = wavs[0]; sf.write(f"takes/{sys.argv[1]}-{n}-{seed}.wav", a, sr)
        print(sys.argv[1], n, seed, "sec", round(len(a) / sr, 2), "took", round(time.time() - t), flush=True)

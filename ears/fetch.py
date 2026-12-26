import csv, io, os, subprocess, sys, tarfile, urllib.request
R = sys.argv[1]; N = 40; os.makedirs(R, exist_ok=True)
H = "https://huggingface.co/datasets/google/fleurs/resolve/main/data/"
for lang in ["en_us", "es_419", "pt_br", "de_de", "fr_fr", "ja_jp", "ko_kr", "cmn_hans_cn"]:
    want, seen = {}, set()
    for line in urllib.request.urlopen(H + lang + "/test.tsv", timeout=120).read().decode("utf-8").splitlines():
        c = line.split("\t")
        if c[0] in seen: continue
        seen.add(c[0]); want[c[1]] = (len(want), c[2])
        if len(want) >= N: break
    left = set(want)
    with tarfile.open(fileobj=urllib.request.urlopen(H + lang + "/audio/test.tar.gz", timeout=300), mode="r|gz") as t:
        for m in t:
            n = os.path.basename(m.name)
            if n not in left: continue
            i, text = want[n]; p = f"{R}/{lang}-{i:03d}"
            open(p + ".src", "wb").write(t.extractfile(m).read())
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", p + ".src", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", p + ".wav"], check=True)
            os.remove(p + ".src"); open(p + ".txt", "w").write(text); left.discard(n)
            if not left: break
    print(lang, len(want) - len(left), flush=True)

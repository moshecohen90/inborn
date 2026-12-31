# a llama-server look-alike over LiteRT-LM, only what run2.mjs asks: POST /v1/chat/completions. usage: lite.py <model> <port> [cpu|gpu]
import http.server, json, sys, time, litert_lm as L
L.set_min_log_severity(L.LogSeverity.ERROR)
be = L.Backend.GPU() if sys.argv[3:4] == ["gpu"] else L.Backend.CPU()
engine = L.Engine(sys.argv[1], backend=be, max_num_tokens=16384, enable_benchmark=True).__enter__()
def answer(b):
    m = b["messages"]; budget = b.get("thinking_budget_tokens", 0); think = bool(b.get("chat_template_kwargs", {}).get("enable_thinking"))
    t = time.time()
    with engine.create_conversation(messages=[L.Message.system(m[0]["content"])], max_output_tokens=b["max_tokens"],
        sampler_config=L.SamplerConfig(top_k=40, top_p=b["top_p"], temperature=b["temperature"], seed=b["seed"]),
        thinking_config=L.ThinkingConfig(enable_thinking=think, thinking_token_budget=budget or (-1 if think else 0))) as c:
        r = c.send_message(m[1]["content"]); i = c.get_benchmark_info()
    text = "".join(x.get("text", "") for x in r.get("content", []) if x.get("type") == "text")
    print(json.dumps({"s": round(time.time() - t, 1), "bench": str(i)[:900]}), flush=True)
    read = getattr(i, "last_prefill_token_count", 0); wrote = getattr(i, "last_decode_token_count", 0)
    return {"choices": [{"message": {"content": text, "reasoning_content": (r.get("channels") or {}).get("thought", "")}, "finish_reason": str(r.get("finish_reason", "stop"))}], "usage": {"prompt_tokens": read, "completion_tokens": wrote}}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, o):
        d = json.dumps(o).encode(); self.send_response(code); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_GET(self): self.send(200, {"status": "ok"})
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["content-length"])))
        try: self.send(200, answer(b))
        except Exception as e: print("ERR", repr(e)[:400], flush=True); self.send(500, {"error": repr(e)[:200]})
print("ready", flush=True)
http.server.HTTPServer(("127.0.0.1", int(sys.argv[2])), H).serve_forever()

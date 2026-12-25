/* The worked examples: a tap on a note plays the sentence it came from. Without this file the text still reads. */
/* global URL, requestAnimationFrame, IntersectionObserver */
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function player(box) {
  const audio = box.querySelector("audio");
  const button = box.querySelector(".play");
  const strip = box.querySelector(".strip");
  const head = box.querySelector(".head");
  const clock = box.querySelector(".at");
  const now = box.querySelector(".now");
  const lines = [...box.querySelectorAll(".said")];
  const total = Number(box.dataset.seconds);
  const shown = () => box.getClientRects().length > 0;
  let ready;
  let frame = 0;

  /* The host answers a request for part of a file with the whole file, and Chrome cannot jump inside that: play it from memory. */
  const load = () =>
    (ready ??= fetch(box.dataset.src)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => new Promise((ok, bad) => {
        audio.addEventListener("loadedmetadata", ok, { once: true });
        audio.addEventListener("error", bad, { once: true });
        audio.preload = "auto"; // WebKit never loads a blob while preload is "none"
        audio.src = URL.createObjectURL(blob);
        audio.load();
      })));

  function show() {
    const at = audio.currentTime;
    head.style.transform = `translateX(${(Math.min(at / total, 1) * strip.clientWidth).toFixed(1)}px)`;
    if (clock.textContent !== time(at)) clock.textContent = time(at);
    const line = lines.filter((l) => Number(l.dataset.at) <= at + 0.05).pop();
    if (!line || line.getAttribute("aria-current") === "true") return;
    for (const l of lines) l.removeAttribute("aria-current");
    line.setAttribute("aria-current", "true");
    const words = line.querySelector(".words");
    now.textContent = words.textContent;
    if (words.lang) now.lang = words.lang;
    // On a phone the lines scroll in a box of their own; moving the box never moves the page.
    const list = line.closest("ol");
    list.scrollTop = line.offsetTop - (list.clientHeight - line.offsetHeight) / 2;
  }
  function tick() {
    show();
    frame = audio.paused ? 0 : requestAnimationFrame(tick);
  }

  async function playFrom(seconds) {
    try {
      await load();
    } catch {
      ready = undefined;
      now.setAttribute("role", "alert");
      now.textContent = box.dataset.failed;
      return;
    }
    if (!shown()) return; // the reader switched to the other example while this one loaded
    now.removeAttribute("role");
    if (seconds !== undefined) audio.currentTime = seconds;
    box.classList.add("started");
    show();
    // A phone may refuse sound that starts long after the tap; it is loaded by now, so the next tap plays.
    await audio.play().catch(() => {});
  }

  const label = () => {
    button.setAttribute("aria-label", audio.paused ? button.dataset.play : button.dataset.pause);
    box.classList.toggle("playing", !audio.paused);
  };
  audio.addEventListener("play", () => { label(); frame ||= requestAnimationFrame(tick); });
  audio.addEventListener("pause", label);
  audio.addEventListener("seeked", show);

  button.addEventListener("click", () => (audio.paused ? playFrom(audio.ended ? 0 : undefined) : audio.pause()));
  strip.addEventListener("click", (e) => {
    const { left, width } = strip.getBoundingClientRect();
    playFrom(Math.max(0, ((e.clientX - left) / width) * total));
  });
  box.addEventListener("click", (e) => {
    const link = e.target.closest("a[data-at]");
    if (!link) return;
    e.preventDefault();
    playFrom(Number(link.dataset.at));
  });
  /* A hidden example is never "in sight", so only the one on show loads its sound. */
  new IntersectionObserver((seen, watch) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    box.classList.add("seen");
    load().catch(() => { ready = undefined; });
  }).observe(box);

  return { shown, start: () => playFrom(0), stop: () => audio.pause() };
}

const players = [...document.querySelectorAll("[data-demo]")].map(player);
document.querySelector("[data-hear]")?.addEventListener("click", () => players.find((p) => p.shown())?.start());
document.querySelector(".pick")?.addEventListener("change", () => players.forEach((p) => p.stop()));

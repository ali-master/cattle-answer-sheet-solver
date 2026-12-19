import { profileHeaders, splitExtraction } from "../src/profile";
import { stages, streamType, type Stage } from "../src/progress";

const labels: Record<Stage, string> = {
  upload: "ارسال تصویر به سرور",
  prepare: "آماده‌سازی تصویر",
  send: "ارسال به مدل و انتظار برای پاسخ",
  receive: "دریافت پاسخ مدل",
  review: "بازخوانی ردیف‌های مشکوک",
  validate: "بررسی نهایی پاسخ‌ها",
};
const fa = (n: number) => n.toLocaleString("fa-IR");

export async function readSheet(file: File, status: HTMLElement) {
  const panel = document.createElement("div");
  panel.className = "read-progress";
  panel.setAttribute("aria-hidden", "true");
  panel.innerHTML = `<div><strong>خوانش تصویر</strong><time dir="ltr"></time></div>
    <div class="read-steps">${stages.map(() => "<i></i>").join("")}</div>`;
  status.before(panel);
  const started = performance.now();
  const clock = panel.querySelector("time")!;
  function tick() {
    const sec = Math.floor((performance.now() - started) / 1000);
    clock.textContent = [Math.floor(sec / 60), sec % 60].map(n => fa(n).padStart(2, "۰")).join(":");
  }
  tick();
  const timer = setInterval(tick, 1000);
  let current: Stage | undefined;
  function show(stage: Stage, count = 0) {
    const index = stages.indexOf(stage);
    if (index < 0) return;
    if (current !== stage) {
      status.textContent = labels[stage] + "…";
      panel.querySelectorAll("i").forEach((item, i) => {
        item.className = i < index ? "done" : i === index ? "active" : "";
      });
      current = stage;
    }
    panel.querySelector("strong")!.textContent = count
      ? fa(count) + (stage === "review" ? " ردیف برای بازخوانی" : " ردیف دریافت شد")
      : "مرحلهٔ " + fa(index + 1) + " از " + fa(stages.length);
    if (stage === "receive" && count && count % 10 === 0)
      status.textContent = labels[stage] + " · " + fa(count) + " ردیف";
  }
  const form = new FormData();
  form.append("file", file);
  show("upload");
  try {
    const response = await fetch("/api/extract", {
      method: "POST", headers: { ...profileHeaders, Accept: streamType }, body: form,
    });
    if (!response.headers.get("content-type")?.startsWith(streamType)) {
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "پردازش تصویر انجام نشد.");
      return splitExtraction(data);
    }
    if (!response.body) throw Error("ارتباط با سرور برقرار نشد.");
    let buffer = "";
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "progress") show(event.stage, event.count);
          if (event.type === "error") throw Error(event.error);
          if (event.type === "result") return splitExtraction(event.result);
        }
      }
      throw Error("پاسخ مدل ناتمام ماند. دوباره تلاش کنید.");
    } finally {
      await reader.cancel().catch(() => {});
    }
  } catch (e) {
    if (e instanceof SyntaxError) throw Error("پاسخ سرور خوانا نبود. دوباره تلاش کنید.");
    throw e;
  } finally {
    clearInterval(timer);
    panel.remove();
  }
}

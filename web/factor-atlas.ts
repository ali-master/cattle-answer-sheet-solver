import type { Sheet } from "../src/contract";
import type { scoreCattell } from "./cattell";

type Factor = ReturnType<typeof scoreCattell>[number];
const digits = new Intl.NumberFormat("fa-IR").format;

export function renderFactorAtlas(
  scores: Factor[],
  sheet: Sheet,
  reviewQuestion: (question: number) => void,
) {
  const keys = document.getElementById("atlas-keys")!;
  const detail = document.getElementById("atlas-detail")!;
  const rows = new Map(sheet.answers.map((row) => [row.question, row]));
  const complete = scores.filter((f) => f.raw !== null).length;
  document.getElementById("factor-atlas")!.style.setProperty("--completion", (complete / scores.length) * 100 + "%");
  document.getElementById("atlas-count")!.textContent =
    digits(complete) +
    " / " +
    digits(scores.length);
  keys.replaceChildren();

  function select(f: Factor) {
    for (const button of keys.querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.code === f.code),
      );
    document.getElementById("atlas-code")!.textContent = f.code;
    document.getElementById("atlas-name")!.textContent = f.name;
    document.getElementById("atlas-band")!.textContent = f.pending.length
      ? "در انتظار پاسخ قطعی"
      : f.balance === null
        ? "بازهٔ هنجار تعریف نشده است"
        : "تراز " + digits(f.balance) + " از ۱۰";
    document.getElementById("atlas-answers")!.textContent =
      digits(f.total - f.pending.length) + " از " + digits(f.total);
    document.getElementById("atlas-raw")!.textContent =
      f.raw === null ? "—" : digits(f.raw) + " از " + digits(f.max);
    document.getElementById("atlas-max")!.textContent =
      f.bandMax === null ? "—" : digits(f.bandMax);
    const review = document.getElementById("atlas-review")!;
    review.hidden = !f.pending.length;
    review.replaceChildren();
    if (f.pending.length) {
      review.append("نیازمند بازبینی");
      for (const question of f.pending) {
        const row = rows.get(question);
        const chip = document.createElement(row ? "button" : "span");
        const status = !row
          ? "خارج از پاسخ‌های خوانده‌شده"
          : row.status === "blank"
            ? "خالی"
            : "نامشخص";
        chip.textContent = "سؤال " + digits(question) + " · " + status;
        if (row) chip.onclick = () => reviewQuestion(question);
        review.append(chip);
      }
    }
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      detail.animate(
        [
          { opacity: 0.6, transform: "translateY(3px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 190 },
      );
    }
  }

  for (const f of scores) {
    const key = document.createElement("button");
    key.type = "button";
    key.dataset.code = f.code;
    key.setAttribute("aria-controls", "atlas-detail");
    const balance = f.balance;
    const value =
      balance === null ? (f.pending.length ? "؟" : "∗") : digits(balance);
    key.style.setProperty("--level", String((balance ?? 0) * 10) + "%");
    key.dataset.band =
      balance === null
        ? "unknown"
        : balance <= 3
          ? "low"
          : balance >= 8
            ? "high"
            : "middle";
    const label =
      f.code +
      " · " +
      f.name +
      " · " +
      (balance === null
        ? f.pending.length
          ? "ناقص"
          : "هنجار نامشخص"
        : "تراز " + value);
    key.title = label;
    key.setAttribute("aria-label", label);
    const meter = document.createElement("i");
    const code = document.createElement("bdi");
    code.textContent = f.code;
    const score = document.createElement("strong");
    score.textContent = value;
    key.append(score, meter, code);
    key.onclick = () => select(f);
    keys.append(key);
  }
  select(scores.find((f) => f.pending.length) ?? scores[0]);
}

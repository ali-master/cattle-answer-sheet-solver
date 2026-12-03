import { renderFactorAtlas } from "./factor-atlas";
import { clearFactorCharts, drawFactorCharts } from "./factor-charts";
import type { Sheet } from "../src/contract";
import { scoreCattell } from "./cattell";

const digits = new Intl.NumberFormat("fa-IR");
const display = (n: number | null) => (n === null ? "—" : digits.format(n));

export function renderCattellReport(
  sheet: Sheet,
  reviewQuestion: (question: number) => void,
) {
  const body = document.querySelector<HTMLTableSectionElement>("#factor-rows")!;
  const summary = document.getElementById("factor-summary")!;
  const notes = document.getElementById("factor-notes")!;
  clearFactorCharts();
  body.replaceChildren();
  notes.replaceChildren();
  const incompatible = sheet.answers.some(
    (a) => a.question < 1 || a.question > 187,
  );
  document.getElementById("factor-data")!.hidden = incompatible;
  document.getElementById("factor-atlas")!.hidden = incompatible;
  summary.hidden = !incompatible;
  if (incompatible) {
    summary.textContent =
      "شماره‌های این پاسخ‌نامه خارج از بازهٔ ۱ تا ۱۸۷ هستند. این کلید مخصوص فرم ۱۸۷ سؤالی کتل است.";
    return;
  }
  const scores = scoreCattell(sheet);
  drawFactorCharts(scores);
  renderFactorAtlas(scores, sheet, reviewQuestion);
  for (const factor of scores) {
    const row = body.insertRow();
    const label = document.createElement("th");
    label.scope = "row";
    const code = document.createElement("bdi");
    code.textContent = factor.code;
    label.append(code, " " + factor.name);
    row.append(label);
    row.insertCell().textContent =
      display(factor.total - factor.pending.length) +
      " از " +
      display(factor.total);
    row.insertCell().textContent =
      display(factor.raw) + " از " + display(factor.max);
    const balance = row.insertCell();
    balance.textContent = factor.pending.length
      ? "ناقص"
      : display(factor.balance);
    row.insertCell().textContent = display(factor.bandMax);
    if (factor.pending.length) {
      const note = document.createElement("li");
      note.textContent =
        factor.code +
        " · سؤال‌های بدون پاسخ قطعی: " +
        factor.pending.map(display).join("، ");
      notes.append(note);
    }
  }
}

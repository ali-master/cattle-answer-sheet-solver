import type { Sheet } from "../src/contract";
import { bindEntryKeys, latinDigits, type Action } from "./manual-keys";

const total = 187;
const fa = new Intl.NumberFormat("fa-IR").format;
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const values = { a: 1, b: 2, c: 3 } as const;
const letters = ["", "الف", "ب", "ج"];
type Answer = Sheet["answers"][number];

export type ManualProgress = { cursor: number; entered: number[] };

export function emptySheet(): Sheet {
  return {
    answers: Array.from({ length: total }, (_, i) => ({ question: i + 1, value: null, status: "blank" })),
    warnings: [],
  };
}

/** Keep explicit blanks distinct from untouched rows without changing the report or JSON schema. */
export function readProgress(sheet: Sheet, value: unknown): ManualProgress | null {
  if (!value || typeof value !== "object" || !("cursor" in value) || !("entered" in value) ||
      !Array.isArray(value.entered) || sheet.answers.length !== total ||
      sheet.answers.some((answer, i) => answer.question !== i + 1)) return null;
  const valid = (q: unknown): q is number => typeof q === "number" && Number.isInteger(q) && q >= 1 && q <= total;
  if (!valid(value.cursor)) return null;
  const entered = new Set<number>(value.entered.filter(valid));
  for (const answer of sheet.answers) if (answer.status !== "blank") entered.add(answer.question);
  return { cursor: value.cursor, entered: [...entered] };
}

function symbol(row: Answer) {
  return row.value ? letters[row.value] : row.status === "blank" ? "خالی" : "بررسی";
}

export function setupManual(save: () => boolean, finish: (review: boolean) => void) {
  const dialog = get<HTMLDialogElement>("manual");
  const strip = get("entry-strip");
  const heading = get("entry-number");
  const jump = get<HTMLFormElement>("entry-jump");
  const input = jump.querySelector("input")!;
  const pending = get<HTMLButtonElement>("entry-pending");
  const hint = get("entry-hint");
  const actionButton = (key: Action) => dialog.querySelector<HTMLButtonElement>(`[data-entry="${key}"]`)!;
  let active: { sheet: Sheet; progress: ManualProgress } | null = null;
  let saved = true;

  // Reuse the same buttons to keep keyboard focus stable, even during rapid input.
  const neighbors = Array.from({ length: 7 }, () => {
    const button = document.createElement("button");
    button.append(document.createElement("span"), document.createElement("strong"));
    button.onclick = () => move(Number(button.dataset.question));
    strip.append(button);
    return button;
  });

  function paint() {
    if (!active) return;
    const { answers } = active.sheet;
    const { entered, cursor } = active.progress;
    const complete = entered.length === total;
    const current = answers[cursor - 1]!;
    get("entry-count").textContent = fa(entered.length) + " از ۱۸۷ ثبت شده";
    dialog.querySelector<HTMLElement>(".entry-track div")!.style.width = 100 * entered.length / total + "%";
    pending.hidden = complete;
    heading.textContent = fa(cursor);
    get("entry-current").textContent = entered.includes(cursor) ?
      "پاسخ فعلی · " + symbol(current) : "پاسخ را انتخاب کنید";
    const start = Math.max(1, Math.min(cursor - 3, total - neighbors.length + 1));
    neighbors.forEach((button, index) => {
      const row = answers[start + index - 1]!;
      const done = entered.includes(row.question);
      button.dataset.question = String(row.question);
      button.dataset.state = done ? row.status : "pending";
      button.setAttribute("aria-current", String(row.question === cursor));
      button.setAttribute("aria-label", "سؤال " + fa(row.question) + "، " + (done ? symbol(row) : "ثبت‌نشده"));
      button.firstElementChild!.textContent = fa(row.question);
      button.lastElementChild!.textContent = !done ? "·" : row.value ? symbol(row) : row.status === "blank" ? "○" : "؟";
    });
    for (const action of ["a", "b", "c", "blank", "uncertain"] as const) {
      const match = action === "blank" || action === "uncertain" ? current.status === action : current.value === values[action];
      actionButton(action).setAttribute("aria-pressed", String(entered.includes(cursor) && match));
    }
    actionButton("previous").disabled = cursor === 1;
    actionButton("next").disabled = cursor === total;
    hint.textContent = !saved ? "ذخیره در مرورگر ممکن نشد. پیش از خروج، نتیجه را دانلود کنید." :
      complete ? "هر ۱۸۷ سؤال ثبت شد. می‌توانید مشخصات را تکمیل کنید." :
      cursor === total ? "آخرین سؤال است. سؤال‌های ثبت‌نشده را بررسی کنید." :
      "با هر پاسخ به سؤال بعد می‌روید. پیشرفت در همین مرورگر ذخیره می‌شود.";
  }

  function move(question: number) {
    if (!active || question < 1 || question > total) return;
    active.progress.cursor = question;
    input.value = "";
    saved = save();
    paint();
    if (!dialog.contains(document.activeElement) || document.activeElement?.matches(":disabled")) {
      heading.focus({ preventScroll: true });
    }
  }

  const closeKeys = bindEntryKeys(dialog, action => {
    if (!active) return;
    const { cursor, entered } = active.progress;
    if (action === "previous" || action === "next") {
      move(cursor + (action === "next" ? 1 : -1));
      return;
    }
    const row = active.sheet.answers[cursor - 1]!;
    if (action === "blank" || action === "uncertain") {
      row.value = null;
      row.status = action;
    } else {
      row.value = values[action];
      row.status = "answered";
    }
    if (!entered.includes(cursor)) entered.push(cursor);
    move(Math.min(total, cursor + 1));
  });

  pending.onclick = () => {
    if (!active) return;
    const { entered } = active.progress;
    const first = active.sheet.answers.find(row => !entered.includes(row.question));
    if (first) move(first.question);
  };
  jump.onsubmit = event => {
    event.preventDefault();
    const text = latinDigits(input.value.trim());
    if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > total) {
      hint.textContent = "شماره‌ای بین ۱ تا ۱۸۷ وارد کنید.";
      input.select();
      return;
    }
    move(Number(text));
    heading.focus({ preventScroll: true });
  };
  get("entry-close").onclick = () => dialog.close();
  get("entry-review").onclick = () => dialog.close("review");
  dialog.onclose = () => {
    active = null;
    finish(dialog.returnValue === "review");
  };

  return {
    open(sheet: Sheet, progress: ManualProgress) {
      active = { sheet, progress };
      dialog.returnValue = "";
      input.value = "";
      saved = save();
      paint();
      dialog.showModal();
      heading.focus({ preventScroll: true });
    },
    sync(sheet: Sheet | null, progress: ManualProgress | null) {
      if (!dialog.open) return;
      if (!sheet || !progress) {
        closeKeys();
        dialog.close();
      } else {
        active = { sheet, progress };
        paint();
      }
    },
  };
}

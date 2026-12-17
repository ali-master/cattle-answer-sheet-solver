import { setupCouple } from "./couple";
import "./theme";
import "./studio";
import { createAnswerTick } from "./answer-tick";
import { clearFactorCharts } from "./factor-charts";
import { renderCattellReport } from "./cattell-report";
import { validateResult, type Sheet } from "../src/contract";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const input = (id: string) => el<HTMLInputElement>(id);
const number = (value: number) => value.toLocaleString("fa-IR");
const labels = {
  all: "همه",
  answered: "پاسخ‌داده‌شده",
  blank: "خالی",
  uncertain: "نیازمند بررسی",
};
const marks = { answered: "✓", blank: "○", uncertain: "؟" };
const letters = ["", "الف", "ب", "ج"];
type Filter = keyof typeof labels;
let selected: File | null = null,
  url = "",
  busy = false,
  result: Sheet | null = null,
  filter: Filter = "all";
for (const icon of document.querySelectorAll<HTMLElement>("[data-icon]"))
  icon.innerHTML =
    '<svg aria-hidden="true"><use href="/icons.svg#' +
    icon.dataset.icon +
    '"></use></svg>';
function sync() {
  for (const id of ["pick", "snap", "remove"]) btn(id).disabled = busy;
  const update = btn("apply-update");
  update.disabled = busy || update.getAttribute("aria-busy") === "true";
  btn("submit").disabled = busy || !selected || !navigator.onLine;
  el("network-status").hidden = navigator.onLine;
  btn("submit").querySelector("span")!.textContent = busy
    ? "در حال خواندن پاسخ‌نامه…"
    : "خواندن پاسخ‌نامه";
  el("drop").setAttribute("aria-busy", String(busy));
}
window.addEventListener("online", sync);
window.addEventListener("offline", sync);
sync();
const report = el<HTMLDialogElement>("factor-report");
report.addEventListener("close", () => {
  if (!report.open) clearFactorCharts();
});
function reviewQuestion(question: number) {
  report.close();
  filter = "all";
  render();
  const choice = document.querySelector<HTMLElement>(
    `#rows [data-question="${question}"] button[aria-pressed="true"]`,
  );
  choice?.focus({ preventScroll: true });
  choice?.scrollIntoView({ block: "center" });
}
btn("show-factors").onclick = () => {
  if (!result) return;
  report.showModal();
  report.querySelector(".factor-content")!.scrollTop = 0;
  renderCattellReport(result, reviewQuestion);
};
function choose(file: File | null) {
  if (busy) return;
  if (file && file.size > 12 * 1024 * 1024) {
    el("feedback").textContent = "حجم تصویر باید حداکثر ۱۲ مگابایت باشد.";
    return;
  }
  if (url) URL.revokeObjectURL(url);
  if (report.open) report.close();
  selected = file;
  result = null;
  filter = "all";
  url = file ? URL.createObjectURL(file) : "";
  const photo = el<HTMLImageElement>("photo");
  if (file) photo.src = url;
  else photo.removeAttribute("src");
  el("filename").textContent = file?.name || "";
  el("preview").hidden = !file;
  el("empty").hidden = !!file;
  btn("remove").hidden = !file;
  btn("pick").querySelector("span")!.textContent = file
    ? "تعویض تصویر"
    : "انتخاب تصویر";
  el("output").hidden = true;
  el("waiting").hidden = false;
  el("feedback").textContent = "";
  el("copy-status").textContent = "";
  sync();
}
for (const [trigger, id] of [
  ["pick", "gallery"],
  ["snap", "camera"],
] as const) {
  btn(trigger).onclick = () => input(id).click();
  input(id).onchange = () => {
    const file = input(id).files?.[0];
    if (file) choose(file);
    input(id).value = "";
  };
}
btn("remove").onclick = () => choose(null);
const drop = el("drop");
for (const name of ["dragover", "dragleave", "drop"])
  drop.addEventListener(name, (e) => {
    e.preventDefault();
    drop.classList.toggle("drag", name === "dragover" && !busy);
    if (name === "drop") {
      const files = (e as DragEvent).dataTransfer?.files;
      if (files?.length === 1) choose(files[0]!);
      else if (!busy)
        el("feedback").textContent = "هر بار یک تصویر انتخاب کنید.";
    }
  });
function node(tag: string, value: string) {
  const n = document.createElement(tag);
  n.textContent = value;
  return n;
}
const storageKey = "answer-sheet:review:v1";
let sheetId = "";

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ id: sheetId, result }));
    el("save-state").textContent = "✓ ذخیره‌شده در این مرورگر";
  } catch {
    el("save-state").textContent =
      "ذخیره در مرورگر ممکن نیست؛ برای نگهداری، JSON را دانلود کنید.";
  }
}

function restore(raw: string | null) {
  let restored: Sheet | null = null;
  let id = "";
  if (raw) {
    const draft = JSON.parse(raw);
    if (typeof draft.id !== "string" || !draft.id) return;
    id = draft.id;
    restored = validateResult(draft.result);
  }
  // A pending upload and its preview belong to this tab.
  if (selected && !result) return;
  if (id !== sheetId) {
    choose(null);
  }
  result = restored;
  sheetId = id;
  if (result) {
    render();
    el("save-state").textContent = "✓ ذخیره‌شده در این مرورگر";
  }
}

btn("forget").onclick = () => {
  if (!window.confirm("نتیجهٔ ذخیره‌شده و اصلاحات آن پاک شوند؟")) return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    el("save-state").textContent = "پاک کردن حافظهٔ مرورگر ممکن نیست.";
    return;
  }
  choose(null);
  sheetId = "";
};

window.addEventListener("storage", (event) => {
  if (busy || (event.key !== storageKey && event.key !== null)) return;
  try {
    restore(localStorage.getItem(storageKey));
  } catch {
    /* Invalid external data. */
  }
});

function renderReviewQueue(answers: Sheet["answers"]) {
  const queue = el("review-queue");
  const pending = answers.filter((a) => a.status !== "answered");
  queue.hidden = !pending.length;
  queue.replaceChildren();
  if (!pending.length) return;
  queue.append(node("strong", "مرور سریع"));
  const links = node("div", "");
  links.className = "review-jumps";
  for (const answer of pending) {
    const link = node(
      "button",
      marks[answer.status] + " " + number(answer.question),
    );
    link.dataset.state = answer.status;
    link.title =
      "رفتن به سؤال " + number(answer.question) + "، " + labels[answer.status];
    link.setAttribute("aria-label", link.title);
    link.onclick = () => {
      if (filter !== "all" && filter !== answer.status) {
        filter = "all";
        render();
      }
      const cell = el("rows").querySelector<HTMLElement>(
        `[data-question="${answer.question}"] [aria-pressed=true]`,
      );
      cell?.focus({ preventScroll: true });
      cell?.scrollIntoView({ block: "center" });
    };
    links.append(link);
  }
  queue.append(links);
}

function blockCaption(
  table: HTMLTableElement,
  first: number,
  last: number,
  byNumber: Map<number, Sheet["answers"][number]>,
) {
  const caption = table.createCaption();
  const range = node("strong", number(first) + " تا " + number(last));
  const map = node("span", "");
  map.className = "block-map";
  map.setAttribute("aria-hidden", "true");
  let answered = 0;
  for (let q = first; q <= last; q++) {
    const state = byNumber.get(q)?.status ?? "missing";
    const dot = node("i", "");
    dot.dataset.state = state;
    map.append(dot);
    if (state === "answered") answered++;
  }
  caption.append(
    node("span", "سؤال‌های"),
    range,
    map,
    node(
      "small",
      number(answered) + " پاسخ قطعی از " + number(last - first + 1),
    ),
  );
}

const shareFormat = new Intl.NumberFormat("fa-IR", {
  style: "percent",
  maximumFractionDigits: 1,
});
const metricIcons = {
  all: "layers",
  answered: "check",
  blank: "circle-dashed",
  uncertain: "scan-search",
};

function metricCard(key: Filter, count: number, answers: Sheet["answers"]) {
  const title = key === "all" ? "تعداد سؤال‌ها" : labels[key];
  const share = answers.length ? count / answers.length : 0;
  const card = document.createElement("button");
  card.className = "metric " + key;
  card.type = "button";
  card.setAttribute(
    "aria-label",
    "نمایش " + labels[key] + "، " + number(count) + " سؤال",
  );
  card.setAttribute("aria-pressed", String(filter === key));
  card.setAttribute("aria-controls", "rows");
  card.onclick = () => {
    filter = key;
    render();
    el("stats")
      .querySelector<HTMLButtonElement>(".metric." + key)
      ?.focus({ preventScroll: true });
  };
  const emblem = node("i", "");
  emblem.className = "metric-emblem";
  emblem.setAttribute("aria-hidden", "true");
  emblem.innerHTML =
    '<svg><use href="/icons.svg#' + metricIcons[key] + '"></use></svg>';
  const footer = node(
    "small",
    key === "all"
      ? number(
          new Set(answers.map((a) => Math.floor((a.question - 1) / 40))).size,
        ) + " بلوک خوانده‌شده"
      : shareFormat.format(share) + " از پاسخ‌نامه",
  );
  footer.className = "metric-foot";

  // Each tick covers consecutive rows in the ordered sheet. Rare flags stay visible.
  const strip = node("span", "");
  strip.className = "metric-strip";
  strip.setAttribute("aria-hidden", "true");
  const bins = Math.min(42, answers.length);
  for (let i = 0; i < bins; i++) {
    const group = answers.slice(
      Math.floor((i * answers.length) / bins),
      Math.floor(((i + 1) * answers.length) / bins),
    );
    const tick = node("i", "");
    if (key === "all") {
      const firstPending = group.find((a) => a.status !== "answered");
      tick.dataset.state = firstPending?.status ?? "answered";
    } else if (group.some((a) => a.status === key)) tick.className = "hit";
    strip.append(tick);
  }
  card.append(
    node("small", title),
    node("strong", number(count)),
    emblem,
    footer,
    strip,
  );
  return card;
}

function render(editedQuestion?: number) {
  if (!result) return;
  if (report.open) renderCattellReport(result, reviewQuestion);
  const filters = el("filters"),
    rows = el("rows");
  filters.replaceChildren();
  rows.replaceChildren();
  el("stats").replaceChildren();
  for (const key of Object.keys(labels) as Filter[]) {
    const count =
      key === "all"
        ? result.answers.length
        : result.answers.filter((a) => a.status === key).length;
    el("stats").append(metricCard(key, count, result.answers));
    const b = node("button", labels[key]);
    b.setAttribute("aria-pressed", String(filter === key));
    b.onclick = () => {
      filter = key;
      render();
      el("filters").querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    };
    filters.append(b);
  }
  const visible = result.answers.filter(
    (a) => filter === "all" || a.status === filter,
  );
  renderReviewQueue(result.answers);
  const byNumber = new Map(result.answers.map((a) => [a.question, a]));
  let previous = 0;
  let currentBlock = -1;
  let body: HTMLTableSectionElement;
  for (const answer of visible) {
    const block = Math.floor((answer.question - 1) / 40);
    if (block !== currentBlock) {
      currentBlock = block;
      const table = document.createElement("table");
      table.className = "sheet-block";
      const first = block * 40 + 1;
      const last = Math.min(first + 39, result.answers.at(-1)!.question);
      blockCaption(
        table,
        Math.max(first, result.answers[0].question),
        last,
        byNumber,
      );
      const header = table.createTHead().insertRow();
      for (const label of ["سؤال", "الف", "ب", "ج", "خالی", "بررسی"]) {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = label;
        header.append(th);
      }
      body = table.createTBody();
      rows.append(table);
    }
    if (filter === "all" && previous && answer.question - previous > 1) {
      const gap = body!.insertRow();
      gap.className = "sheet-gap";
      const gapCell = gap.insertCell();
      gapCell.colSpan = 6;
      const start = previous + 1,
        end = answer.question - 1;
      gapCell.textContent =
        "⋯ " +
        (start === end
          ? "سؤال " + number(start)
          : number(start) + " تا " + number(end)) +
        " · خوانده‌نشده";
    }
    previous = answer.question;
    const row = body!.insertRow();
    row.className = "row";
    row.dataset.question = String(answer.question);
    row.dataset.state = answer.status;
    const title = "سؤال " + number(answer.question);
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = number(answer.question);
    if (answer.status !== "answered")
      heading.append(
        node("small", answer.status === "blank" ? "خالی" : "بررسی"),
      );
    row.append(heading);
    for (const key of [1, 2, 3, "blank", "uncertain"] as const) {
      const value = typeof key === "number" ? key : null;
      const state = typeof key === "number" ? "answered" : key;
      const label = typeof key === "number" ? letters[key]! : labels[key];
      const active = answer.value === value && answer.status === state;
      const choice = node("button", "");
      if (active && state === "answered") {
        choice.append(createAnswerTick(answer.question === editedQuestion));
      } else {
        const symbol = node("span", active ? marks[state] : "");
        symbol.className = "choice-symbol";
        symbol.setAttribute("aria-hidden", "true");
        choice.append(symbol);
      }
      choice.title =
        title + "، " + label + (value ? " (" + number(value) + ")" : "");
      choice.setAttribute("aria-label", title + "، " + label);
      choice.setAttribute("aria-pressed", String(active));
      choice.dataset.choice = String(key);
      choice.onclick = () => {
        if (active) return;
        answer.value = value;
        answer.status = state;
        persist();
        render(answer.question);
        const focus =
          rows.querySelector<HTMLElement>(
            `[data-question="${answer.question}"] [data-choice="${key}"]`,
          ) ??
          rows.querySelector<HTMLElement>("button") ??
          filters.querySelector<HTMLElement>("[aria-pressed=true]");
        focus?.focus();
      };
      row.insertCell().append(choice);
    }
  }
  if (!visible.length) rows.append(node("p", "پاسخی برای نمایش وجود ندارد."));
  el("warnings").replaceChildren(...result.warnings.map((w) => node("li", w)));
  el("waiting").hidden = true;
  el("output").hidden = false;
}
btn("submit").onclick = async () => {
  if (!selected || busy || !navigator.onLine) return;
  busy = true;
  sync();
  el("feedback").textContent = "تصویر در حال پردازش است…";
  try {
    const data = new FormData();
    data.append("file", selected);
    const res = await fetch("/api/extract", { method: "POST", body: data });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "پردازش تصویر انجام نشد.");
    result = validateResult(body);
    sheetId = crypto.randomUUID?.() ?? String(Date.now());
    persist();
    filter = "all";
    render();
    el("feedback").textContent = "خوانش پایان یافت.";
    el("results").focus();
  } catch (e) {
    el("feedback").textContent =
      e instanceof TypeError
        ? "ارتباط با سرور برقرار نشد. دوباره تلاش کنید."
        : e instanceof Error
          ? e.message
          : "خطای پردازش";
  } finally {
    busy = false;
    sync();
  }
};
const json = () => JSON.stringify(result, null, 2);
btn("download").onclick = () => {
  const href = URL.createObjectURL(
    new Blob([json()], { type: "application/json;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = href;
  a.download = "answer-sheet-results.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};
btn("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(json());
    el("copy-status").textContent = "JSON کپی شد.";
  } catch {
    el("copy-status").textContent =
      "دسترسی به کلیپ‌بورد فراهم نیست. از دانلود استفاده کنید.";
  }
};

try {
  restore(localStorage.getItem(storageKey));
} catch {
  /* Storage may be unavailable or malformed. */
}

setupCouple(() => result, (sheet, review) => {
  report.showModal();
  report.querySelector(".factor-content")!.scrollTop = 0;
  renderCattellReport(sheet, question => {
    report.close();
    review(question);
  });
});

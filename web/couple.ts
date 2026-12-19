import { parseDraft, reviewDraft, savedMessage, saveError } from "./review-storage";
import { bindPhoto } from "./photo";
import { readSheet } from "./extract";
import { profileEditor } from "./profile";
import { printDate, todayInTehran } from "../src/report-date";
import { jalaaliMonthLength } from "jalaali-js";
import { type Sheet } from "../src/contract";
import { scoreCattell } from "./cattell";

const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const fa = (n: number) => n.toLocaleString("fa-IR");

function reportNames(people: { name?: string; family: string }[]) {
  const encoder = new TextEncoder();
  // Reserve room for both names, the Persian date and the PDF extension.
  const limit = new Uint8Array(people.length === 1 ? 200 : 100);
  return people.map(({ name, family }, i) => {
    const full = [name, family].filter(Boolean).join(" ").replace(/\s+/gu, " ").trim();
    const fallback = people.length === 1 ? "آزمودنی" : i === 0 ? "نفر اول" : "نفر دوم";
    return full.slice(0, encoder.encodeInto(full, limit).read).trim() || fallback;
  }).join(" و ");
}

function element(tag: string, text: string) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function setupReportDate(prefix = "") {
  const today = todayInTehran();
  const day = get<HTMLSelectElement>(prefix + "report-day");
  const month = get<HTMLSelectElement>(prefix + "report-month");
  const year = get<HTMLSelectElement>(prefix + "report-year");
  const months = "فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند".split(" ");
  months.forEach((name, i) => month.add(new Option(name, String(i + 1))));
  for (let y = today.year + 10; y >= 1300; y--) {
    year.add(new Option(y.toLocaleString("fa-IR", { useGrouping: false }), String(y)));
  }
  year.value = String(today.year);
  month.value = String(today.month);
  function refreshDays() {
    const max = jalaaliMonthLength(Number(year.value), Number(month.value));
    const selected = Math.min(Number(day.value) || today.day, max);
    day.replaceChildren();
    for (let d = 1; d <= max; d++) day.add(new Option(fa(d), String(d)));
    day.value = String(selected);
  }
  year.onchange = month.onchange = refreshDays;
  refreshDays();
  return () => ({ year: Number(year.value), month: Number(month.value), day: Number(day.value) });
}

export function setupCouple(
  currentSheet: () => Sheet | null,
  single: ReturnType<typeof profileEditor>,
  show: (sheet: Sheet, review: (question: number) => void) => void,
) {
  const read = get<HTMLButtonElement>("pair-read");
  const reportDate = setupReportDate();
  const pdf = get<HTMLButtonElement>("pair-pdf");
  const preview = get<HTMLDialogElement>("pair-preview");
  const download = get<HTMLAnchorElement>("pair-download");
  const image = preview.querySelector("img")!;
  const grid = get("pair-grid");
  const message = get("pair-message");
  let busy = false;
  const lines = document.querySelectorAll<HTMLElement>(
    "#capture-title .line-mask > span",
  );
  const lead = document.querySelector<HTMLElement>(".capture-core .lead")!;
  const original = [
    lines[0].textContent,
    lines[1].textContent,
    lead.textContent,
  ];
  function switchMode(pair: boolean) {
    lines[0].textContent = pair ? "دو پاسخ‌نامه را بخوانید." : original[0];
    lines[1].textContent = pair ? "تفاوت‌ها را ببینید." : original[1];
    lead.textContent = pair
      ? "برای هر نفر یک تصویر انتخاب کنید. پس از مرور پاسخ‌ها، گزارش مشترک را دریافت کنید."
      : original[2];
    document.body.classList.toggle("couple", pair);
    get("pair").hidden = !pair;
    get("solo-mode").setAttribute("aria-pressed", String(!pair));
    get("pair-mode").setAttribute("aria-pressed", String(pair));
    document
      .querySelectorAll<HTMLAnchorElement>(
        'a[href="#reader"],a[href="#pair"],a[href="#results"],a[href="#pair-review"]',
      )
      .forEach((link) => {
        const reader = ["#reader", "#pair"].includes(link.hash);
        link.hash = reader
          ? pair
            ? "pair"
            : "reader"
          : pair
            ? "pair-review"
            : "results";
      });
  }
  get("solo-mode").onclick = () => switchMode(false);
  get("pair-mode").onclick = () => switchMode(true);

  const storageKey = "answer-sheet:pair:v1";
  const saveState = get("pair-save-state");
  const forget = get<HTMLButtonElement>("pair-forget");
  const people = ["نفر اول", "نفر دوم"].map((label, index) => {
    const card = document.createElement("article");
    card.innerHTML = `
      <div class="pair-name"><b>${fa(index + 1)}</b><input maxlength="40" placeholder="${label}" aria-label="نام ${label}" /></div>
      <div class="pair-upload">
        <button type="button" class="sheet-thumbnail" hidden>
          <img alt="" /><small>مشاهدهٔ تصویر <b aria-hidden="true">⤢</b></small>
        </button>
        <div class="pair-sources">
          <label>
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="انتخاب فایل برای ${label}" />
            <svg aria-hidden="true"><use href="/icons.svg#folder-open"></use></svg>انتخاب فایل
          </label>
          <label>
            <input type="file" accept="image/*" capture="environment" aria-label="دوربین برای ${label}" />
            <svg aria-hidden="true"><use href="/icons.svg#camera"></use></svg>دوربین
          </label>
        </div>
      </div>
      <p role="status"></p><button hidden>تحلیل فردی</button>`;
    document.querySelector(".pair-cards")!.append(card);
    const pickers = card.querySelectorAll<HTMLInputElement>("[type=file]");
    const name = card.querySelector("input")!;
    name.autocomplete = "off";
    const editor = profileEditor("partner-" + index, label);
    get("pair-profiles").append(editor.box);
    editor.box.hidden = true;
    const setPhoto = bindPhoto(card.querySelector<HTMLButtonElement>(".sheet-thumbnail")!, editor.box, "پاسخ‌نامهٔ " + label);
    const status = card.querySelector("p")!;
    const analyze = card.querySelector<HTMLButtonElement>(":scope > button")!;
    const person = {
      label,
      id: "",
      setPhoto,
      pickers,
      editor,
      name,
      status,
      analyze,
      file: null as File | null,
      sheet: null as Sheet | null,
    };
    editor.box.addEventListener("input", () => {
      if (person.sheet) persistPair();
    });
    editor.name.oninput = () => {
      name.value = editor.name.value;
      render();
    };
    editor.family.oninput = () => render();
    name.oninput = () => {
      editor.name.value = name.value;
      if (person.sheet) persistPair();
      if (people.some((p) => p.sheet)) render();
    };
    function selectImage(picker: HTMLInputElement) {
      const file = picker.files?.[0];
      if (!file) return;
      picker.value = "";
      if (file.size > 12 * 1024 * 1024) {
        status.textContent = "تصویر جدید باید کمتر از ۱۲ مگابایت باشد.";
        return;
      }
      const replacing = !!person.sheet;
      if (person.file || replacing) {
        name.value = "";
        editor.fill();
        editor.box.hidden = true;
      }
      person.file = file;
      person.sheet = null;
      person.id = "";
      if (replacing) persistPair();
      setPhoto(file);
      status.textContent = file.name;
      render();
    }
    for (const picker of pickers) picker.onchange = () => selectImage(picker);
    analyze.onclick = () => {
      if (!person.sheet) return;
      const heading = get("factor-title");
      const originalTitle = heading.textContent;
      heading.textContent = "نتایج آزمون کتل · " + title(person);
      get("factor-report").addEventListener(
        "close",
        () => {
          heading.textContent = originalTitle;
        },
        { once: true },
      );
      show(person.sheet, (q) => {
        const field = grid.querySelector<HTMLSelectElement>(
          `[data-row="${q}"] select:nth-of-type(${index + 1})`,
        );
        field?.focus();
        field?.scrollIntoView({ block: "center" });
      });
    };
    return person;
  });
  function persistPair() {
    try {
      const slots = people.map(p => p.sheet ? reviewDraft(p.id, p.sheet, p.editor) : null);
      if (slots.some(Boolean)) localStorage.setItem(storageKey, JSON.stringify(slots));
      else localStorage.removeItem(storageKey);
      saveState.textContent = savedMessage;
    } catch {
      saveState.textContent = saveError;
    }
  }

  function applyPair(slots: (ReturnType<typeof parseDraft> | null)[]) {
    people.forEach((p, index) => {
      const draft = slots[index];
      if (!draft || draft.id !== p.id) {
        p.setPhoto(null);
        p.file = null;
        p.status.textContent = "";
      }
      p.id = draft?.id ?? "";
      p.sheet = draft?.result ?? null;
      p.editor.fill(draft?.profile, draft?.includeDetails);
      p.editor.box.hidden = !draft;
      p.name.value = p.editor.name.value;
    });
    saveState.textContent = savedMessage;
    render();
  }

  function restorePair() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) {
        if (people.some(p => p.sheet)) applyPair([null, null]);
        return;
      }
      const slots: unknown = JSON.parse(raw);
      if (!Array.isArray(slots) || slots.length !== 2) return;
      // Validate both slots before changing either person.
      const drafts = slots.map(slot => slot === null ? null : parseDraft(slot));
      if (drafts.some(d => d?.result.answers.some(a => a.question > 187))) return;
      applyPair(drafts);
    } catch {
      // Storage can be blocked or malformed; keep the current review usable.
    }
  }

  forget.onclick = () => {
    if (!window.confirm("مشخصات و پاسخ‌های ذخیره‌شدهٔ هر دو نفر پاک شوند؟")) return;
    try {
      localStorage.removeItem(storageKey);
    } catch {
      saveState.textContent = "پاک کردن حافظهٔ مرورگر ممکن نیست.";
      return;
    }
    applyPair([null, null]);
    get("pair-status").textContent = "";
    get("pair").scrollIntoView();
  };
  window.addEventListener("storage", event => {
    if (event.key !== storageKey && event.key !== null) return;
    if (busy || people.some(p => p.file && !p.sheet)) return;
    restorePair();
  });

  const title = (person: (typeof people)[number]) =>
    [person.name.value.trim(), person.editor.family.value.trim()].filter(Boolean).join(" ") || person.label;
  function sync() {
    get("pair").setAttribute("aria-busy", String(busy));
    forget.disabled = busy;
    const complete = people.every((person) => person.sheet);
    read.disabled =
      busy ||
      !navigator.onLine ||
      complete ||
      people.some((person) => !person.sheet && !person.file);
    read.textContent = busy
      ? "در حال خواندن…"
      : complete
        ? "هر دو پاسخ‌نامه خوانده شد"
        : people.some((p) => p.sheet)
          ? "خواندن پاسخ‌نامهٔ باقی‌مانده"
          : "خواندن هر دو پاسخ‌نامه";
    pdf.disabled = busy || !complete || !navigator.onLine;
    for (const p of people) {
      for (const picker of p.pickers) picker.disabled = busy;
      p.name.disabled = busy;
      p.analyze.hidden = !p.sheet;
    }
  }
  function chart() {
    const scores = people.map((p) => p.sheet && scoreCattell(p.sheet));
    const area = get("pair-chart");
    area.replaceChildren();
    const legend = get("pair-legend");
    legend.replaceChildren(...people.map((p) => element("strong", title(p))));
    for (const factor of scores[0] ?? scores[1] ?? []) {
      const row = element("div", "");
      row.append(element("b", factor.code + " · " + factor.name));
      for (const list of scores) {
        const n = list?.find((f) => f.code === factor.code)?.balance;
        const bar = element("span", n ? fa(n) : "—");
        bar.title = title(people[row.children.length - 1]);
        bar.style.setProperty("--score", (n ?? 0) * 10 + "%");
        row.append(bar);
      }
      area.append(row);
    }
    for (const p of people) {
      if (!p.sheet) continue;
      const count = p.sheet.answers.filter(
        (a) => a.status === "answered",
      ).length;
      p.status.textContent =
        fa(count) + " پاسخ قطعی · " + fa(187 - count) + " مورد بازبینی";
    }
  }
  function renderWarnings() {
    message.replaceChildren();
    for (const p of people) {
      if (p.sheet?.warnings.length)
        message.append(
          element("p", title(p) + " · " + p.sheet.warnings.join(" ")),
        );
    }
  }
  function render() {
    sync();
    message.textContent = "";
    get("pair-review").hidden = !people.some((p) => p.sheet);
    grid.replaceChildren();
    chart();
    if (get("pair-review").hidden) return;
    const header = element("div", "");
    header.append(
      element("b", "سؤال"),
      ...people.map((p) => element("strong", title(p))),
    );
    grid.append(header);
    renderWarnings();
    for (let q = 1; q <= 187; q++) {
      const row = element("div", "");
      row.dataset.row = String(q);
      row.append(element("b", fa(q)));
      for (const p of people) {
        const field = document.createElement("select");
        field.setAttribute("aria-label", title(p) + "، سؤال " + fa(q));
        const answer = p.sheet?.answers.find((a) => a.question === q);
        for (const [value, text] of Object.entries({
          "1": "الف · ۱",
          "2": "ب · ۲",
          "3": "ج · ۳",
          blank: "خالی",
          uncertain: "بررسی",
          missing: "ناخوانده",
        })) {
          field.add(new Option(text, value));
        }
        field.disabled = !p.sheet;
        field.value = String(answer?.value ?? answer?.status ?? "missing");
        field.dataset.pending = String(!answer?.value);
        field.onchange = () => {
          if (!p.sheet) return;
          const rows = p.sheet.answers.filter((a) => a.question !== q);
          const value =
            ([1, 2, 3] as const).find((n) => String(n) === field.value) ?? null;
          if (field.value !== "missing")
            rows.push({
              question: q,
              value,
              status: value
                ? "answered"
                : field.value === "blank"
                  ? "blank"
                  : "uncertain",
            });
          p.sheet.answers = rows.sort((a, b) => a.question - b.question);
          field.dataset.pending = String(!value);
          persistPair();
          chart();
        };
        row.append(field);
      }
      grid.append(row);
    }
  }
  read.onclick = async () => {
    busy = true;
    sync();
    get("pair-status").textContent = "";
    await Promise.all(
      people.map(async (p) => {
        if (p.sheet || !p.file) return;
        try {
          const { sheet, profile } = await readSheet(p.file, p.status);
          if (
            !sheet.answers.length ||
            sheet.answers.some((a) => a.question > 187)
          )
            throw Error("فرم ۱۸۷ سؤالی کتل را انتخاب کنید.");
          p.sheet = sheet;
          p.id = crypto.randomUUID?.() ?? String(Date.now());
          p.editor.fill(profile);
          p.name.value = p.name.value.trim() || p.editor.name.value;
          p.editor.name.value = p.name.value;
          p.editor.box.hidden = false;
          persistPair();
          render();
        } catch (e) {
          p.status.textContent =
            e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : "خوانش انجام نشد. دوباره تلاش کنید.";
        }
      }),
    );
    busy = false;
    sync();
    if (
      people.every((p) => p.sheet) &&
      document.body.classList.contains("couple")
    )
      get("pair-review").scrollIntoView();
  };
  get("pair-close").onclick = () => preview.close();
  preview.onclose = () => {
    URL.revokeObjectURL(image.src);
    URL.revokeObjectURL(download.href);
    download.onclick = null;
    download.download = "";
  };
  type Subject = ReturnType<typeof single.read> & { sheet: Sheet | null };
  type Report = { date: ReturnType<typeof todayInTehran> } & (Subject | { people: Subject[] });
  async function openReport(payload: Report) {
    const individual = !("people" in payload);
    const response = await fetch(individual ? "/api/report" : "/api/couple-report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    const bytes = Uint8Array.from(atob(data.pdf), c => c.charCodeAt(0));
    const blob = new Blob([data.preview], { type: "image/svg+xml" });
    image.src = URL.createObjectURL(blob);
    try {
      await image.decode();
    } catch {
      URL.revokeObjectURL(image.src);
      throw Error("نمایش گزارش ممکن نشد. دوباره تلاش کنید.");
    }
    download.href = URL.createObjectURL(
      new Blob([bytes], { type: "application/pdf" }),
    );
    const names = reportNames(individual ? [payload] : payload.people);
    const setFilename = () => {
      const date = printDate(todayInTehran()).replaceAll("/", "-");
      download.download = `${names} - ${date}.pdf`;
    };
    setFilename();
    download.onclick = setFilename;
    image.alt = individual ? "پیش‌نمایش گزارش فردی" : "پیش‌نمایش گزارش تحلیلی زوجین";
    preview.showModal();
    preview.scrollTop = 0;
  }

  const singleDate = setupReportDate("single-");
  const singlePdf = get<HTMLButtonElement>("individual-pdf");
  singlePdf.onclick = async () => {
    const sheet = currentSheet();
    if (!sheet) return;
    const status = get("single-message");
    singlePdf.disabled = true;
    status.textContent = "در حال ساخت گزارش…";
    get("results").inert = true;
    try {
      await openReport({ date: singleDate(), sheet, ...single.read() });
      status.textContent = "";
    } catch (error) {
      status.textContent = error instanceof Error && !(error instanceof TypeError)
        ? error.message : "اتصال به سرور برای ساخت گزارش برقرار نشد.";
    } finally {
      get("results").inert = false;
      singlePdf.disabled = false;
    }
  };

  pdf.onclick = async () => {
    pdf.disabled = true;
    get("pair-review").setAttribute("aria-busy", "true");
    renderWarnings();
    get("pair-review").inert = true;
    get("pair").inert = true;
    pdf.textContent = "در حال ساخت گزارش…";
    try {
      await openReport({
        date: reportDate(),
        people: people.map((p) => ({ ...p.editor.read(), sheet: p.sheet })),
      });
    } catch (e) {
      message.textContent =
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "دریافت گزارش انجام نشد.";
    } finally {
      get("pair-review").setAttribute("aria-busy", "false");
      get("pair-review").inert = false;
      get("pair").inert = false;
      pdf.textContent = "پیش‌نمایش گزارش زوجین";
      sync();
    }
  };
  window.addEventListener("online", sync);
  window.addEventListener("offline", sync);
  restorePair();
  sync();
}

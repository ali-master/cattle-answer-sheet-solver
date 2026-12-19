const defaults = {
  a: "1", b: "2", c: "3", blank: "0", uncertain: "4",
  previous: "ArrowRight", next: "ArrowLeft",
};
export type Action = keyof typeof defaults;
type Keymap = typeof defaults;
const labels: Record<Action, string> = {
  a: "گزینهٔ الف", b: "گزینهٔ ب", c: "گزینهٔ ج", blank: "خالی",
  uncertain: "نیازمند بررسی", previous: "سؤال قبلی", next: "سؤال بعدی",
};
const actions = Object.keys(defaults) as Action[];
const storageKey = "answer-sheet:manual-keys:v1";
const arrows: Record<string, string> = { ArrowRight: "→", ArrowLeft: "←", ArrowDown: "↓", ArrowUp: "↑" };
const rows = {
  en: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
  fa: ["ضصثقفغعهخحجچ", "شسیبلاتنمکگ", "ظطزرذدپوژآ"],
};
const digits = "1234567890";
const allowed = new Set([...Object.keys(arrows), ...digits, ...rows.en.join(""), ...rows.fa.join("")]);

export const latinDigits = (text: string) =>
  text.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15));

function normalized(key: string) {
  if (key.length !== 1) return key;
  return latinDigits(key).toLowerCase().replace("ي", "ی").replace("ك", "ک");
}

function legend(key: string) {
  return arrows[key] ?? (/^\d$/.test(key) ? Number(key).toLocaleString("fa-IR") : key.toUpperCase());
}

function readKeys(): Keymap {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved && actions.every(action => allowed.has(saved[action])) &&
      new Set(actions.map(action => saved[action])).size === actions.length) return saved;
  } catch { /* The default layout also works without persistent storage. */ }
  return defaults;
}

function commandFor(keys: Keymap, key: string) {
  return actions.find(action => keys[action] === key);
}

function tone(action: Action) {
  if (action === "previous" || action === "next") return "move";
  if (action === "blank" || action === "uncertain") return "status";
  return "answer";
}

/** Preview assignments in a separate draft. Only Save changes the sheet's shortcuts. */
export function bindEntryKeys(dialog: HTMLDialogElement, run: (action: Action) => void) {
  const settings = document.querySelector<HTMLDialogElement>("#entry-keys")!;
  const button = (id: string) => settings.querySelector<HTMLButtonElement>("#keys-" + id)!;
  const fields = settings.querySelector("#key-fields")!;
  const board = settings.querySelector<HTMLDivElement>("#key-board")!;
  const status = settings.querySelector("#keys-status")!;
  const error = settings.querySelector("#keys-error")!;
  const languages = settings.querySelectorAll<HTMLButtonElement>("[data-layout]");
  let keys = readKeys();
  let draft = { ...keys };
  let target: Action | undefined;
  let conflict: Action | undefined;
  let layout: keyof typeof rows = "en";

  const bindings = actions.map(action => {
    const control = dialog.querySelector<HTMLButtonElement>(`[data-entry="${action}"]`)!;
    control.onclick = () => run(action);
    const command = document.createElement("button");
    const cap = document.createElement("kbd");
    command.dataset.command = action;
    command.dataset.tone = tone(action);
    command.append(cap, labels[action]);
    command.onclick = () => {
      if (target === action) return idle();
      target = action;
      conflict = undefined;
      const key = draft[action];
      if (key.length === 1 && !digits.includes(key)) showLayout(/[a-z]/.test(key) ? "en" : "fa");
      paint(labels[action] + " · کلید جدید را بزنید");
    };
    fields.append(command);
    return { action, command, cap, control };
  });

  function refresh() {
    for (const { action, control } of bindings) {
      control.querySelector("kbd")!.textContent = legend(keys[action]);
      control.setAttribute("aria-keyshortcuts", keys[action]);
    }
  }

  function showLayout(language: keyof typeof rows) {
    if (language === layout && board.childElementCount) return;
    layout = language;
    board.dataset.language = language;
    for (const toggle of languages) toggle.setAttribute("aria-pressed", String(toggle.dataset.layout === layout));
    const keypad = [[...digits], ...rows[layout].map(row => [...row]), ["ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"]];
    board.replaceChildren(...keypad.map(row => {
      const strip = document.createElement("div");
      for (const key of row) {
        const cap = document.createElement("button");
        // Keyboard users can press the key directly without tabbing through every cap.
        cap.tabIndex = -1;
        cap.dataset.key = key;
        cap.textContent = legend(key);
        cap.onclick = () => {
          if (target) capture(key);
          else {
            const owner = bindings.find(b => draft[b.action] === key);
            if (owner) owner.command.click();
            else status.textContent = "اول فرمان موردنظر را انتخاب کنید.";
          }
        };
        strip.append(cap);
      }
      return strip;
    }));
  }

  function paint(message: string) {
    status.textContent = message;
    settings.dataset.mode = conflict ? "conflict" : target ? "listening" : "idle";
    button("stop").hidden = !target;
    button("save").disabled = !!conflict;
    error.parentElement!.hidden = !conflict;
    error.textContent = conflict ? "این کلید برای «" + labels[conflict] + "» است. کلید دیگری بزنید یا جای دو کلید را عوض کنید." : "";
    for (const { action, command, cap } of bindings) {
      cap.textContent = legend(draft[action]);
      command.setAttribute("aria-pressed", String(action === target));
      command.setAttribute("aria-label", labels[action] + "، کلید " + legend(draft[action]));
      command.classList.toggle("occupied", action === conflict);
    }
    for (const cap of board.querySelectorAll<HTMLButtonElement>("button")) {
      const key = cap.dataset.key!;
      const owner = commandFor(draft, key);
      cap.dataset.tone = owner ? tone(owner) : "";
      cap.classList.toggle("selected", !!owner && owner === target);
      cap.classList.toggle("occupied", !!owner && owner === conflict);
      cap.setAttribute("aria-label", legend(key) + (owner ? "، " + labels[owner] : ""));
      cap.title = owner ? labels[owner] : legend(key);
    }
  }

  function idle(message = "ذخیره فقط در این مرورگر") {
    target = conflict = undefined;
    paint(message);
  }

  function capture(key: string) {
    if (!target) return;
    const action = target;
    if (key.length === 1 && !digits.includes(key)) showLayout(/[a-z]/.test(key) ? "en" : "fa");
    const cap = board.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)!;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cap.animate([{ transform: "translateY(4px) scale(.93)" }, { transform: "translateY(-2px)" }, { transform: "none" }], 300);
    }
    const owner = commandFor(draft, key);
    if (owner && owner !== action) {
      conflict = owner;
      paint("کلید تکراری · " + legend(key));
      return;
    }
    draft[action] = key;
    idle(labels[action] + " ← " + legend(key));
  }

  for (const toggle of languages) toggle.onclick = () => {
    showLayout(toggle.dataset.layout as keyof typeof rows);
    paint(status.textContent!);
  };
  button("swap").onclick = () => {
    if (!target || !conflict) return;
    [draft[target], draft[conflict]] = [draft[conflict], draft[target]];
    idle("دو کلید جابه‌جا شدند");
  };
  button("stop").onclick = () => idle();
  settings.oncancel = event => {
    if (!target) return;
    event.preventDefault();
    idle();
  };
  dialog.querySelector<HTMLButtonElement>("#keys-open")!.onclick = () => {
    draft = { ...keys };
    showLayout(layout);
    idle();
    settings.showModal();
  };
  button("cancel").onclick = () => settings.close();
  button("reset").onclick = () => {
    draft = { ...defaults };
    idle("کلیدهای پیش‌فرض بازیابی شدند");
  };
  button("save").onclick = () => {
    keys = { ...draft };
    refresh();
    try {
      localStorage.setItem(storageKey, JSON.stringify(keys));
      settings.close();
    } catch {
      idle("تغییرات فقط تا زمان بستن صفحه فعال‌اند.");
    }
  };
  refresh();
  window.addEventListener("storage", event => {
    if (event.key === storageKey || event.key === null) {
      keys = readKeys();
      refresh();
    }
  });
  window.addEventListener("keydown", event => {
    if (!dialog.open || event.isComposing || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable]"))) return;
    const key = normalized(event.key);
    if (settings.open) {
      if (!target) return;
      if (!allowed.has(key)) {
        if (key.length === 1 && key !== " ") status.textContent = "یک حرف، عدد یا کلید جهت بزنید.";
        return;
      }
      event.preventDefault();
      if (!event.repeat) capture(key);
      return;
    }
    const action = commandFor(keys, key);
    if (!action) return;
    event.preventDefault();
    if (!event.repeat) run(action);
  });
  return () => settings.close();
}

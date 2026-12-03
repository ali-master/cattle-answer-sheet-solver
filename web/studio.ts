import { createAnswerTick } from "./answer-tick";

const menu = document.querySelector<HTMLDialogElement>("#mobile-nav")!;
const openMenu = document.querySelector<HTMLButtonElement>("#open-nav")!;
openMenu.onclick = () => menu.showModal();
menu.addEventListener("click", event => {
  if ((event.target as Element).closest("a")) menu.close();
});
matchMedia("(min-width: 801px)").addEventListener("change", event => {
  if (event.matches && menu.open) menu.close();
});

const sampleChoices = document.querySelectorAll<HTMLButtonElement>("[data-sample]");
for (const choice of sampleChoices) choice.onclick = () => {
  if (choice.getAttribute("aria-pressed") === "true") return;
  for (const other of sampleChoices) {
    other.setAttribute("aria-pressed", String(other === choice));
    other.querySelector("i")!.replaceChildren();
  }
  const value = Number(choice.dataset.sample);
  if (value) choice.querySelector("i")!.append(createAnswerTick(true));
  document.getElementById("sample-value")!.textContent = value
    ? "پاسخ نمونه «" + choice.textContent?.trim() + "» است. مقدار عددی " + value.toLocaleString("fa-IR")
    : "پاسخ نمونه خالی است.";
};

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
const installGuide = document.querySelector<HTMLDialogElement>("#install-guide")!;
const installButtons = document.querySelectorAll<HTMLButtonElement>("[data-install]");
const standalone = matchMedia("(display-mode: standalone)");
let installPrompt: InstallPrompt | null = null;
let installed = false;
function updateInstallButtons() {
  const hide = installed || standalone.matches || document.referrer.startsWith("android-app://dev.usestrict.cattle");
  for (const button of installButtons) button.hidden = hide;
}
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event as InstallPrompt;
});
window.addEventListener("appinstalled", () => {
  installed = true;
  installPrompt = null;
  if (installGuide.open) installGuide.close();
  updateInstallButtons();
});
standalone.addEventListener("change", updateInstallButtons);
updateInstallButtons();
for (const button of installButtons) button.onclick = async () => {
  if (menu.open) menu.close();
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      await prompt.userChoice;
      return;
    } catch { /* The browser may have withdrawn its install prompt. */ }
  }
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  document.getElementById("install-steps")!.textContent = appleMobile
    ? "در Safari منوی اشتراک‌گذاری (Share) را باز کنید و «افزودن به صفحهٔ اصلی» (Add to Home Screen) را بزنید."
    : "در منوی مرورگر یا کنار نوار آدرس، گزینهٔ نصب برنامه یا افزودن به صفحهٔ اصلی را انتخاب کنید. اگر این گزینه را نمی‌بینید، صفحه را در Chrome یا Edge باز کنید.";
  installGuide.showModal();
};

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    const updates = document.querySelector<HTMLElement>("#update-offer")!;
    const apply = document.querySelector<HTMLButtonElement>("#apply-update")!;
    let requested = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (requested) location.reload();
      else updates.hidden = true;
    });
    navigator.serviceWorker.register("/sw.js").then(registration => {
      function offer() {
        updates.hidden = !(navigator.serviceWorker.controller && registration.waiting);
      }
      offer();
      registration.addEventListener("updatefound", () => {
        registration.installing?.addEventListener("statechange", offer);
      });
      apply.onclick = () => {
        if (!registration.waiting || document.getElementById("drop")?.getAttribute("aria-busy") === "true") return;
        if (!document.getElementById("preview")?.hidden &&
            !window.confirm("برای به‌روزرسانی، صفحه دوباره باز می‌شود و تصویر انتخاب‌شده پاک خواهد شد. ادامه می‌دهید؟")) return;
        requested = true;
        registration.waiting.postMessage("activate-update");
      };
    }).catch(() => {
      // The online reader also works when the browser restricts local storage.
    });
  });
}
function chromeColor() {
  const dark = document.documentElement.dataset.theme === "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0c0c0c" : "#f8f7f2");
}
document.addEventListener("themechange", chromeColor);
chromeColor();

const motion = matchMedia("(prefers-reduced-motion: reduce)");
if (!motion.matches && typeof Element.prototype.animate === "function") {
  function reveal(elements: NodeListOf<Element>, masked = false) {
    if (motion.matches) return;
    elements.forEach((element, index) => {
      element.animate([
        { opacity: 0, transform: masked ? "translateY(92%)" : "translateY(14px)" },
        { opacity: 1, transform: "translateY(0)" },
      ], { duration: masked ? 830 : 610, delay: index * 75, fill: "backwards", easing: "cubic-bezier(.16,1,.3,1)" });
    });
  }
  reveal(document.querySelectorAll("#capture-title .line-mask > span"), true);
  reveal(document.querySelectorAll("[data-entrance]"));
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        if (entry.target.id === "waiting") entry.target.classList.add("is-visible");
        else reveal(entry.target.querySelectorAll(".line-mask > span"), true);
        observer.unobserve(entry.target);
      }
    });
    observer.observe(document.querySelector(".review-intro")!);
    observer.observe(document.getElementById("waiting")!);
  }
  motion.addEventListener("change", () => {
    if (motion.matches) document.getAnimations().forEach(animation => animation.cancel());
  });
}

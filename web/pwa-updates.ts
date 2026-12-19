function connectUpdates(registration: ServiceWorkerRegistration) {
  const workers = navigator.serviceWorker;
  const pageRevision = document.querySelector<HTMLMetaElement>('meta[name="app-revision"]')!.content;
  const toast = document.getElementById("update-offer")!;
  const apply = document.querySelector<HTMLButtonElement>("#apply-update")!;
  const defer = document.querySelector<HTMLButtonElement>("#defer-update")!;
  const announcement = document.getElementById("update-announcement")!;
  const applyLabel = apply.textContent;
  let activeRevision: string | null = null;
  let dismissed: ServiceWorker | null = null;
  let applying: ServiceWorker | null = null;

  function availableUpdate() {
    if (!workers.controller) return null;
    if (registration.waiting) return registration.waiting;
    // Another tab may already have activated the release while this page was open.
    return activeRevision && activeRevision !== pageRevision ? workers.controller : null;
  }

  function showOffer() {
    if (applying) {
      if (applying.state !== "redundant") return;
      applying = null;
      apply.removeAttribute("aria-busy");
      apply.disabled = document.getElementById("drop")?.getAttribute("aria-busy") === "true";
      defer.disabled = false;
      apply.textContent = applyLabel;
    }
    const worker = availableUpdate();
    const visible = !!worker && worker !== dismissed;
    if (visible && toast.hidden) announcement.textContent = document.getElementById("update-title")!.textContent;
    if (!visible) announcement.textContent = "";
    toast.hidden = !visible;
  }

  function watchInstallation() {
    registration.installing?.addEventListener("statechange", showOffer);
    showOffer();
  }

  function askController() {
    workers.controller?.postMessage({ type: "cattell:get-revision" });
  }
  workers.addEventListener("message", event => {
    if (event.data?.type === "cattell:active-revision" && event.source === workers.controller &&
        typeof event.data.revision === "string") {
      activeRevision = event.data.revision;
      showOffer();
    } else if (event.data?.type === "cattell:update-ready" &&
        (event.source === registration.installing || event.source === registration.waiting)) {
      // The precache is complete; the install event may still be settling.
      watchInstallation();
    }
  });
  workers.addEventListener("controllerchange", () => {
    if (applying && workers.controller) {
      applying = null;
      location.reload();
      return;
    }
    activeRevision = null;
    askController();
    showOffer();
  });
  registration.addEventListener("updatefound", watchInstallation);
  watchInstallation();
  askController();

  function checkForUpdate() {
    if (document.visibilityState === "visible" && navigator.onLine) {
      void registration.update().catch(() => { /* Keep using the cached release while unreachable. */ });
    }
  }
  document.addEventListener("visibilitychange", checkForUpdate);
  window.addEventListener("online", checkForUpdate);
  window.setInterval(checkForUpdate, 60 * 60 * 1000);

  defer.onclick = () => {
    dismissed = availableUpdate();
    showOffer();
  };
  apply.onclick = () => {
    const worker = availableUpdate();
    if (!worker || applying || document.querySelector('#drop[aria-busy="true"], #pair[aria-busy="true"], #pair-review[aria-busy="true"]')) return;
    if (document.querySelector("#preview:not([hidden]), .pair-upload .sheet-thumbnail:not([hidden])") &&
        !window.confirm("برای به‌روزرسانی، صفحه دوباره باز می‌شود و تصاویر انتخاب‌شده و ویرایش‌های زوجین پاک خواهند شد. ادامه می‌دهید؟")) return;
    if (worker === workers.controller) {
      location.reload();
      return;
    }
    applying = worker;
    apply.setAttribute("aria-busy", "true");
    apply.disabled = true;
    defer.disabled = true;
    apply.textContent = "در حال به‌روزرسانی…";
    announcement.textContent = apply.textContent;
    worker.addEventListener("statechange", showOffer);
    worker.postMessage("activate-update");
  };
}

if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(connectUpdates).catch(() => {
    // The online reader also works when the browser restricts service workers.
  });
}

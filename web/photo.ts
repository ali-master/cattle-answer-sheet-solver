const viewer = document.querySelector<HTMLDialogElement>("#sheet-viewer")!;
const view = viewer.querySelector<HTMLElement>(".sheet-viewport")!;
const image = view.querySelector("img")!;
const error = view.querySelector("p")!;
const zoomIn = viewer.querySelector<HTMLButtonElement>('[data-zoom="in"]')!;
const zoomOut = viewer.querySelector<HTMLButtonElement>('[data-zoom="out"]')!;
let scale = 1;

// Anchor zoom to the tapped mark, or to the viewport centre for toolbar buttons.
function zoom(next: number, x = view.clientWidth / 2, y = view.clientHeight / 2) {
  if (!image.naturalWidth || !viewer.open) return;
  const left = (view.scrollLeft + x - image.offsetLeft) / image.offsetWidth;
  const top = (view.scrollTop + y - image.offsetTop) / image.offsetHeight;
  scale = Math.max(1, Math.min(5, next));
  const fit = Math.min(view.clientWidth / image.naturalWidth, view.clientHeight / image.naturalHeight);
  image.style.width = Math.round(image.naturalWidth * fit * scale) + "px";
  view.scrollLeft = left * image.offsetWidth + image.offsetLeft - x;
  view.scrollTop = top * image.offsetHeight + image.offsetTop - y;
  image.style.cursor = scale === 1 ? "zoom-in" : "zoom-out";
  zoomOut.disabled = scale === 1;
  zoomIn.disabled = scale === 5;
}

zoomIn.onclick = () => zoom(scale + 1);
zoomOut.onclick = () => zoom(scale - 1);
viewer.querySelector<HTMLButtonElement>('[data-zoom="fit"]')!.onclick = () => zoom(1);
image.onclick = e => {
  const rect = view.getBoundingClientRect();
  zoom(scale === 1 ? 3 : 1, e.clientX - rect.left, e.clientY - rect.top);
};
image.onload = () => zoom(1);
image.onerror = () => {
  if (!viewer.open) return;
  image.hidden = true;
  error.hidden = false;
  zoomIn.disabled = zoomOut.disabled = true;
};
new ResizeObserver(() => zoom(scale)).observe(view);
viewer.onclick = event => {
  if (event.target === viewer) viewer.close();
};
viewer.onclose = () => {
  if (viewer.open) return;
  image.removeAttribute("src");
  viewer.querySelector("bdi")!.textContent = "";
};

// Both entry points share one local object URL, owned by this slot alone.
export function bindPhoto(trigger: HTMLButtonElement, editor: HTMLElement, label: string) {
  const review = document.createElement("button");
  review.type = "button";
  review.hidden = true;
  review.className = "review-photo";
  review.innerHTML = '<img alt="" /><span>مشاهدهٔ اصل پاسخ‌نامه</span><b aria-hidden="true">⤢</b>';
  editor.append(review);
  const buttons = [trigger, review];
  let url = "";
  let filename = "";
  for (const button of buttons) {
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", "مشاهدهٔ تصویر " + label);
    button.onclick = () => {
      if (!url) return;
      viewer.querySelector("h2")!.textContent = label;
      viewer.querySelector("bdi")!.textContent = filename;
      error.hidden = true;
      image.hidden = false;
      image.alt = label;
      image.style.width = "";
      scale = 1;
      viewer.showModal();
      image.src = url;
    };
  }
  return (file: File | null) => {
    if (url) {
      if (image.src === url) viewer.close();
      URL.revokeObjectURL(url);
    }
    filename = file?.name ?? "";
    url = file ? URL.createObjectURL(file) : "";
    for (const button of buttons) {
      button.hidden = !file;
      const thumbnail = button.querySelector("img")!;
      if (url) thumbnail.src = url;
      else thumbnail.removeAttribute("src");
    }
  };
}

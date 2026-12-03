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


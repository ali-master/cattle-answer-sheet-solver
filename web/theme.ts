const key = "answer-sheet:theme";
const root = document.documentElement;
const system = matchMedia("(prefers-color-scheme: dark)");
const switches = document.querySelectorAll<HTMLButtonElement>(".theme-switch");

let preference = root.dataset.theme;
function update() {
  const dark = preference ? preference === "dark" : system.matches;
  root.dataset.theme = dark ? "dark" : "light";
  for (const button of switches)
    button.setAttribute("aria-pressed", String(dark));
  document.dispatchEvent(new Event("themechange"));
}

function change(theme?: string) {
  preference = theme === "dark" || theme === "light" ? theme : undefined;
  update();
}
for (const button of switches)
  button.onclick = () => {
    const next =
      button.getAttribute("aria-pressed") === "true" ? "light" : "dark";
    try {
      localStorage.setItem(key, next);
    } catch {
      /* The switch also works in memory. */
    }
    change(next);
  };
system.addEventListener("change", update);
window.addEventListener("storage", (event) => {
  if (event.key === key || event.key === null)
    change(event.newValue ?? undefined);
});
update();

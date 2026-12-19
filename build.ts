import { createHash } from "node:crypto";
import { shellFiles } from "./src/shell-assets";
import { mkdir, copyFile } from "node:fs/promises";
await mkdir("build", { recursive: true });
const result = await Bun.build({
  entrypoints: ["web/app.ts"],
  outdir: "build",
  target: "browser",
  minify: true,
});
if (!result.success) throw new AggregateError(result.logs);
await Bun.$`bunx --no-install tailwindcss -i web/index.css -o build/styles.css --minify`;
await copyFile(
  "node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2",
  "build/font.woff2",
);
const names = [
  "scan-line",
  "scan-text",
  "upload-cloud",
  "menu", "arrow-down", "arrow-up-left", "x", "paperclip", "aperture", "wifi-off",
  "camera",
  "keyboard", "sliders-horizontal", "arrow-left", "corner-down-left",
  "folder-open",
  "image",
  "info",
  "lock-keyhole",
  "list-checks",
  "sun",
  "moon",
  "radar",
  "chart-pie",
  "maximize",
  "layers",
  "circle-dashed",
  "scan-search",
  "check",
  "circle-help",
  "minus",
  "copy",
  "download",
  "trash-2",
  "refresh-cw",
  "clipboard-list",
];
const symbols = await Promise.all(
  names.map(async (name) => {
    const svg = await Bun.file(
      "node_modules/lucide-static/icons/" + name + ".svg",
    ).text();
    return (
      '<symbol id="' +
      name +
      '" viewBox="0 0 24 24">' +
      svg.slice(
        svg.indexOf(">", svg.indexOf("<svg")) + 1,
        svg.lastIndexOf("</svg>"),
      ) +
      "</symbol>"
    );
  }),
);
await Bun.write(
  "build/icons.svg",
  '<svg xmlns="http://www.w3.org/2000/svg">' + symbols.join("") + "</svg>",
);

for (const name of [...shellFiles.filter(name => !["app.js", "styles.css", "font.woff2", "icons.svg"].includes(name)), "assetlinks.json"]) {
  await copyFile("web/pwa/" + name, "build/" + name);
}
const shellPaths = ["/", ...shellFiles.map(file => "/" + file)];
const worker = await Bun.file("web/pwa/sw.js").text();
const html = await Bun.file("web/index.html").text();
const revision = createHash("sha256").update(worker).update("index.html").update(html);
for (const file of shellFiles) {
  revision.update(file).update(await Bun.file("build/" + file).bytes());
}
const cacheName = "cattell-shell-" + revision.digest("hex").slice(0, 20);
await Bun.write("build/index.html", html.replace("__SHELL_CACHE__", cacheName));
await Bun.write("build/sw.js", worker
  .replace("__SHELL_CACHE__", cacheName)
  .replace("__SHELL_PATHS__", JSON.stringify(shellPaths)));

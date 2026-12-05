import { expect, test } from "@playwright/test";
import { copyFile, cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { shellFiles } from "../src/shell-assets";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const files = new Set(["index.html", "sw.js", ...shellFiles]);
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "application/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json",
};

test("a waiting release offers an update without interrupting other tabs", async ({ page, context }) => {
  const previous = await mkdtemp(join(tmpdir(), "cattell-pwa-release-"));
  const currentBuild = resolve("build");
  let serving = join(previous, "build");
  let failDownload = false;
  let finishRead!: () => void;
  const reading = new Promise<void>(resolve => { finishRead = resolve; });
  const origin = createServer(async (req, res) => {
    const path = new URL(req.url!, "http://localhost").pathname;
    res.setHeader("cache-control", "no-store");
    if (path === "/api/extract" && req.method === "POST") {
      req.resume();
      await reading;
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "دوباره تلاش کنید." }));
    } else {
      const file = path === "/" ? "index.html" : path.slice(1);
      if (!files.has(file) || (failDownload && file === "styles.css")) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
      res.end(await readFile(join(serving, file)));
    }
  });
  try {
    await cp("web", join(previous, "web"), { recursive: true });
    await Promise.all([
      copyFile("build.ts", join(previous, "build.ts")),
      copyFile("package.json", join(previous, "package.json")),
      symlink(resolve("node_modules"), join(previous, "node_modules"), "dir"),
      symlink(resolve("src"), join(previous, "src"), "dir"),
    ]);
    const html = await readFile("web/index.html", "utf8");
    await writeFile(join(previous, "web/index.html"), html.replace("<title>", "<title>نسخهٔ پیشین · "));
    await promisify(execFile)("bun", ["run", "build"], { cwd: previous });
    origin.listen(0, "127.0.0.1");
    await once(origin, "listening");
    const url = "http://127.0.0.1:" + (origin.address() as AddressInfo).port;
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(url);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const toast = page.locator("#update-offer");
    await expect(toast).toBeHidden();
    const other = await context.newPage();
    await other.goto(url);
    await other.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
    await page.bringToFront();
    await page.locator("#guide").scrollIntoViewIfNeeded();

    const revision = 'meta[name="app-revision"]';
    const oldRevision = await page.locator(revision).getAttribute("content");
    serving = currentBuild;
    failDownload = true;
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const failed = new Promise<void>(resolve => reg.addEventListener("updatefound", () => {
        const installing = reg.installing!;
        installing.addEventListener("statechange", () => { if (installing.state === "redundant") resolve(); });
      }, { once: true }));
      await reg.update();
      await failed;
    });
    await expect(toast).toBeHidden();
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting === null)).toBe(true);
    failDownload = false;
    const readyMessage = page.evaluate(() => new Promise<string>(resolve => {
      navigator.serviceWorker.addEventListener("message", function onReady(event) {
        if (event.data?.type === "cattell:update-ready") {
          navigator.serviceWorker.removeEventListener("message", onReady);
          resolve(event.data.revision);
        }
      });
    }));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(toast).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#update-announcement")).toHaveText(/نسخهٔ تازه/);
    const nextRevision = await readyMessage;
    expect(nextRevision).toMatch(/^cattell-shell-[a-f0-9]{20}$/);
    expect(nextRevision).not.toBe(oldRevision);
    await expect(page.locator(revision)).toHaveAttribute("content", oldRevision!);
    await toast.getByRole("button", { name: "بعداً" }).click();
    await expect(toast).toBeHidden();

    await page.reload();
    await expect(toast).toBeVisible();
    await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
    await page.locator("#submit").click();
    await expect(page.locator("#apply-update")).toBeDisabled();
    finishRead();
    await expect(page.locator("#apply-update")).toBeEnabled();
    page.once("dialog", dialog => dialog.dismiss());
    await page.locator("#apply-update").click();
    await expect(page.locator("#photo")).toBeVisible();
    await expect(toast).toBeVisible();
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#apply-update").click();
    await expect(page.locator(revision)).toHaveAttribute("content", nextRevision);
    await expect(toast).toBeHidden();
    await expect(other.locator("#update-offer")).toBeVisible();
    await expect(other.locator(revision)).toHaveAttribute("content", oldRevision!);
    await expect(other.locator("#photo")).toBeVisible();
    other.once("dialog", dialog => dialog.accept());
    await other.locator("#apply-update").click();
    await expect(other.locator(revision)).toHaveAttribute("content", nextRevision);
    await expect(other.locator("#update-offer")).toBeHidden();
  } finally {
    finishRead();
    origin.closeAllConnections();
    if (origin.listening) await new Promise<void>(resolve => origin.close(() => resolve()));
    await rm(previous, { recursive: true, force: true });
  }
});

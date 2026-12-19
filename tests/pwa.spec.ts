import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("the installed shell reopens offline, edits, scores and exports the saved sheet", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await page.locator("#submit").click();
  await expect(page.locator("#output")).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#network-status")).toBeVisible();
  await page.getByRole("button", { name: "سؤال ۷، ج", exact: true }).click();
  await page.locator("#show-factors").click();
  await expect(page.locator("#factor-report")).toBeVisible();
  await expect(page.locator("#factor-rows tr")).toHaveCount(17);
  await expect(page.locator("#profile-radar")).toBeVisible();
  await page.keyboard.press("Escape");
  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  const result = JSON.parse(await readFile((await (await download).path())!, "utf8"));
  expect(result.answers).toHaveLength(4);
  expect(result.answers).toContainEqual({ question: 7, value: 3, status: "answered" });
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await expect(page.locator("#photo")).toBeVisible();
  await expect(page.locator("#submit")).toBeDisabled();
  expect(await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(key => key.startsWith("cattell-shell-"))!);
    return (await cache.keys()).map(request => new URL(request.url).pathname).sort();
  })).toEqual(["/", "/app.js", "/apple-touch-icon.png", "/font.woff2", "/icon-192.png", "/icon-512.png",
    "/icon.svg", "/icons.svg", "/manifest.webmanifest", "/maskable-512.png", "/styles.css"].sort());
  await context.setOffline(false);
  await expect(page.locator("#submit")).toBeEnabled();
});

test("mobile navigation, installation help and public Android association", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.locator('[data-sample="3"]').click();
  await expect(page.locator("#sample-value")).toHaveText(/«ج».*۳/);
  expect(await page.evaluate(() => localStorage.getItem("answer-sheet:review:v1"))).toBeNull();
  await page.locator("#open-nav").click();
  const menuTheme = page.locator("#mobile-nav .theme-switch");
  const pressed = await menuTheme.getAttribute("aria-pressed");
  await menuTheme.click();
  await expect(menuTheme).toHaveAttribute("aria-pressed", String(pressed !== "true"));
  await expect(page.locator(".studio-nav .theme-switch")).toBeHidden();
  await page.locator("#mobile-nav a[href='#guide']").click();
  await expect(page.locator("#mobile-nav")).toBeHidden();
  await expect(page).toHaveURL(/#guide$/);
  await page.locator("#open-nav").click();
  await page.locator("#mobile-nav [data-install]").click();
  await expect(page.locator("#install-guide")).toBeVisible();
  await page.keyboard.press("Escape");
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.headers()["content-type"]).toContain("application/manifest+json");
  expect(await manifest.json()).toMatchObject({ scope: "/", start_url: "/", display: "standalone", dir: "rtl" });
  const links = await request.get("/.well-known/assetlinks.json", { maxRedirects: 0 });
  expect(links.status()).toBe(200);
  expect(links.headers()["content-type"]).toContain("application/json");
  const [statement] = await links.json();
  expect(statement.target.package_name).toBe("dev.usestrict.cattle");
  expect(statement.target.sha256_cert_fingerprints[0]).toMatch(/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test("native install banner stays enabled and the install button prompts once", async ({ page }) => {
  await page.goto("/");
  const allowed = await page.evaluate(() => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => {
        document.body.dataset.prompts = String(Number(document.body.dataset.prompts || 0) + 1);
      },
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    return window.dispatchEvent(event);
  });
  expect(allowed).toBe(true);
  await expect(page.locator("body")).not.toHaveAttribute("data-prompts", "1");
  const install = page.locator("[data-install]:visible").first();
  await install.click();
  await expect(page.locator("body")).toHaveAttribute("data-prompts", "1");
  await install.click();
  await expect(page.locator("#install-guide")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(page.locator("#install-guide")).toBeHidden();
  await expect(page.locator("[data-install]:visible")).toHaveCount(0);
});

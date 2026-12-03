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

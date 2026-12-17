import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("partners retry independently, edit, compare and preview a server PDF", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let first = 0,
    second = 0;
  await page.route("**/api/extract", async (route) => {
    const isFirst = route.request().postDataBuffer()!.includes("rows-1-5.png");
    if (isFirst) first++;
    else if (++second === 1)
      return route.fulfill({ status: 503, json: { error: "تلاش مجدد" } });
    const answers = Array.from({ length: 187 }, (_, i) => ({
      question: i + 1,
      value: isFirst ? 1 : 3,
      status: "answered",
    }));
    await route.fulfill({ json: { answers, warnings: [] } });
  });
  await page.goto("/");
  await page.locator("#pair-mode").click();
  const inputs = page.locator(".pair-upload input:not([capture])");
  const cameras = page.locator('.pair-upload input[capture="environment"]');
  await expect(inputs).toHaveCount(2);
  await expect(cameras).toHaveCount(2);
  await inputs.first().setInputFiles("tests/fixtures/rows-1-5.png");
  await cameras.last().setInputFiles("tests/fixtures/rows-1-5.png");
  await expect(page.locator(".pair-upload img").last()).toBeVisible();
  await inputs.last().setInputFiles("tests/fixtures/corrected-ticks.png");
  await expect(page.locator(".pair-cards p").first()).toHaveText("rows-1-5.png");
  await page.locator("#pair-read").click();
  await expect(page.locator(".pair-cards article").last()).toContainText(
    "تلاش مجدد",
  );
  await page.locator("#pair-read").click();
  await expect(page.locator("#pair-pdf")).toBeEnabled();
  expect([first, second]).toEqual([1, 2]);
  const choices = page.locator('[data-row="5"] select');
  await choices.first().selectOption("2");
  await expect(choices.last()).toHaveValue("3");
  for (const card of await page.locator(".pair-cards article").all()) {
    await card.locator("button").click();
    await expect(page.locator("#factor-rows tr")).toHaveCount(17);
    await page.keyboard.press("Escape");
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.selectOption("#report-year", "1403");
  await page.selectOption("#report-month", "12");
  await page.selectOption("#report-day", "30");
  await page.selectOption("#report-year", "1404");
  await expect(page.locator("#report-day")).toHaveValue("29");
  const reportRequest = page.waitForRequest("**/api/couple-report");
  await page.locator("#pair-pdf").click();
  expect((await reportRequest).postDataJSON().date).toEqual({year: 1404, month: 12, day: 29});
  await expect(page.locator("#pair-preview")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("#pair-preview img")
        .evaluate((img) => (img as HTMLImageElement).naturalHeight),
    )
    .toBeGreaterThan(0);
  const event = page.waitForEvent("download");
  await page.locator("#pair-download").click();
  const file = await readFile(await (await event).path());
  expect(file.subarray(0, 5).toString()).toBe("%PDF-");
  expect(file.includes("Estedad-Regular")).toBe(true);
  await page.locator("#pair-close").click();
  await page.locator("#solo-mode").click();
  await expect(page.locator("#reader")).toBeVisible();
});

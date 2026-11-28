import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
for (const width of [375, 1280])
  test(
    "select, retry, review and export at " + width,
    async ({ page, context }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/");
      let sends = 0;
      await page.route("**/api/extract", async (route) => {
        sends++;
        if (sends === 1)
          await route.fulfill({ status: 502, json: { error: "خطای آزمایشی" } });
        else await route.continue();
      });
      await page
        .locator("#gallery")
        .setInputFiles("tests/fixtures/rows-1-5.png");
      await expect(page.locator("#photo")).toBeVisible();
      expect(sends).toBe(0);
      await page.locator("#submit").click();
      await expect(page.locator("#feedback")).toContainText("خطای آزمایشی");
      await expect(page.locator("#photo")).toBeVisible();
      await page.locator("#submit").click();
      await expect(page.locator("#rows")).toContainText("ج");
      await page.getByRole("button", { name: "خالی", exact: true }).click();
      await expect(page.locator(".row:not(.head)")).toHaveCount(1);
      const pending = page.waitForEvent("download");
      await page.locator("#download").click();
      const file = await pending;
      expect(file.suggestedFilename()).toBe("answer-sheet-results.json");
      const exported = JSON.parse(await readFile((await file.path())!, "utf8"));
      expect(exported.answers).toHaveLength(4);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.locator("#copy").click();
      expect(
        JSON.parse(await page.evaluate(() => navigator.clipboard.readText())),
      ).toEqual(exported);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.locator("#remove").click();
      await expect(page.locator("#submit")).toBeDisabled();
    },
  );

test("edits update filters, exports and the saved review across tabs", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await page.locator("#submit").click();
  await expect(page.locator("#output")).toBeVisible();
  const second = await context.newPage();
  await second.goto("/");
  await page
    .locator("#filters")
    .getByRole("button", { name: "نیازمند بررسی" })
    .click();
  await page.getByRole("button", { name: "سؤال ۷، ج", exact: true }).click();
  await expect(page.locator("#rows .row")).toHaveCount(0);
  const choice = second.getByRole("button", { name: "سؤال ۷، ج", exact: true });
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator("#stats .answered strong")).toHaveText("۳");
  await page.getByRole("button", { name: "سؤال ۵، خالی", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.locator("#download").click();
  const file = await pending;
  const result = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(result.answers).toContainEqual({
    question: 7,
    value: 3,
    status: "answered",
  });
  expect(result.answers).toContainEqual({
    question: 5,
    value: null,
    status: "blank",
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#forget").click();
  await expect(second.locator("#output")).toBeHidden();
  await page.reload();
  await expect(page.locator("#output")).toBeHidden();
});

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

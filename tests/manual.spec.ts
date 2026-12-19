import { test, expect } from "@playwright/test";
import { expectReportInk } from "./report-ink";

test("enter 187 answers by keyboard and download a personal PDF without OCR", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", r => { if (r.method() === "POST") requests.push(new URL(r.url()).pathname); });
  await page.goto("/");
  await page.locator("#manual-start").click();
  const keys = Array.from({ length: 187 }, (_, i) => String(i % 3 + 1));
  await page.keyboard.type(keys.join(""));
  await expect(page.locator("#entry-count")).toHaveText("۱۸۷ از ۱۸۷ ثبت شده");
  await expect(page.locator("#entry-number")).toHaveText("۱۸۷");
  await expect(page.locator("#entry-pending")).toBeHidden();
  await page.locator("#entry-review").click();
  await expect(page.locator("#single-name")).toBeFocused();
  await page.locator("#single-name").fill("سارا");
  await page.locator('#single-profile [name="family"]').fill("نمونه");
  await page.locator('#single-profile [name="age"]').pressSequentially("31");
  await page.locator('#single-profile [type="checkbox"]').check();
  await expect(page.locator("#rows .row")).toHaveCount(187);
  await page.reload();
  await expect(page.locator("#single-name")).toHaveValue("سارا");
  expect(requests).toEqual([]);
  const report = page.waitForRequest("**/api/report");
  await page.locator("#individual-pdf").click();
  const payload = (await report).postDataJSON();
  expect(payload).toMatchObject({ name: "سارا", family: "نمونه", age: "31" });
  expect(payload.sheet).toEqual({
    answers: keys.map((key, i) => ({question: i + 1, status: "answered", value: Number(key)})),
    warnings: [],
  });
  await expectReportInk(page, 2);
  const event = page.waitForEvent("download");
  await page.locator("#pair-download").click();
  const file = await event;
  expect(file.suggestedFilename()).toMatch(/^سارا نمونه .*\.pdf$/);
  expect(await file.failure()).toBeNull();
  expect(requests).toEqual(["/api/report"]);
});

test("custom shortcuts persist, detect duplicates and ignore held keys, modifiers and text fields", async ({page}) => {
  await page.goto("/");
  await page.locator("#manual-start").click();
  await page.locator("#keys-open").click();
  const key = page.locator('[data-command="a"]');
  await key.click();
  await page.keyboard.press("2");
  await expect(page.locator("#keys-save")).toBeDisabled();
  await expect(page.locator("#keys-status")).toContainText("تکراری");
  await expect(page.locator("#keys-error")).toContainText("گزینهٔ ب");
  await page.keyboard.press("q");
  await expect(key.locator("kbd")).toHaveText("Q");
  await page.locator('[data-command="next"]').click();
  await page.keyboard.press("w");
  await expect(page.locator("#entry-number")).toHaveText("۱");
  await page.locator("#keys-save").click();
  await page.keyboard.press("Control+q");
  await page.keyboard.press("1");
  await page.keyboard.down("q");
  await page.keyboard.down("q");
  await page.keyboard.up("q");
  await expect(page.locator("#entry-number")).toHaveText("۲");
  await page.keyboard.press("w");
  await expect(page.locator("#entry-number")).toHaveText("۳");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("0");
  await page.keyboard.press("4");
  await page.reload();
  await page.locator("#manual-start").click();
  await expect(page.locator("#entry-number")).toHaveText("۴");
  await expect(page.locator("#entry-count")).toHaveText("۳ از ۱۸۷ ثبت شده");
  await page.keyboard.press("q");
  const input = page.locator("#entry-jump input");
  await input.pressSequentially("187");
  await expect(page.locator("#entry-number")).toHaveText("۵");
  await input.press("Enter");
  await page.keyboard.press("3");
  await expect(page.locator("#entry-number")).toHaveText("۱۸۷");
  await page.locator("#entry-pending").click();
  await expect(page.locator("#entry-number")).toHaveText("۵");
  await page.locator("#keys-open").click();
  await page.locator("#keys-reset").click();
  await page.locator("#keys-save").click();
  await page.keyboard.press("1");
  await expect(page.locator("#entry-number")).toHaveText("۶");
  await page.keyboard.press("Escape");
  await expect(page.locator('#rows [data-question="2"]')).toHaveAttribute("data-state", "blank");
  await expect(page.locator('#rows [data-question="3"]')).toHaveAttribute("data-state", "uncertain");
  await expect(page.locator('#rows [data-question="187"] [data-choice="3"]')).toHaveAttribute("aria-pressed", "true");
});

test("shortcut capture swaps conflicts and cancels pending or unsaved assignments", async ({page}) => {
  await page.goto("/");
  await page.locator("#manual-start").click();
  await page.locator("#keys-open").click();
  const editor = page.locator("#entry-keys");
  const a = editor.locator('[data-command="a"]');
  const b = editor.locator('[data-command="b"]');
  await a.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+x");
  await expect(a).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();
  await expect(a).toHaveAttribute("aria-pressed", "false");
  await a.click();
  await a.dispatchEvent("keydown", { key: "۲", bubbles: true });
  await page.locator("#keys-swap").click();
  await expect(a.locator("kbd")).toHaveText("۲");
  await expect(b.locator("kbd")).toHaveText("۱");
  await page.locator("#keys-save").click();
  await page.keyboard.press("2");
  await expect(page.locator('#entry-strip [data-question="1"] strong')).toHaveText("الف");
  await page.locator("#keys-open").click();
  await b.click();
  await page.keyboard.press("ArrowUp");
  await expect(b.locator("kbd")).toHaveText("↑");
  await page.locator("#keys-cancel").click();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#entry-number")).toHaveText("۲");
  await page.keyboard.press("1");
  await expect(page.locator('#entry-strip [data-question="2"] strong')).toHaveText("ب");
});

test.describe("touch entry", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("jump, correct, resume and clear a draft on a narrow phone", async ({page}) => {
    await page.goto("/");
    await page.locator("#manual-start").tap();
    await page.locator('[data-entry="b"]').tap();
    await page.locator('[data-entry="blank"]').tap();
    await page.locator('[data-entry="uncertain"]').tap();
    await page.locator("#entry-jump input").fill("۷۹");
    await page.locator("#entry-jump button").tap();
    await page.locator('[data-entry="c"]').tap();
    await expect(page.locator("#entry-number")).toHaveText("۸۰");
    await page.locator('[data-entry="previous"]').tap();
    await expect(page.locator('[data-entry="c"]')).toHaveAttribute("aria-pressed","true");
    await page.locator('[data-entry="a"]').tap();
    await expect(page.locator("#entry-count")).toHaveText("۴ از ۱۸۷ ثبت شده");
    for (const id of ["#manual", "#entry-keys"]) {
      if (id === "#entry-keys") await page.locator("#keys-open").tap();
      expect(await page.locator(id).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await page.locator('[data-command="c"]').tap();
    await page.locator('[data-layout="fa"]').tap();
    await page.locator('[data-key="گ"]').tap();
    await expect(page.locator('[data-command="c"] kbd')).toHaveText("گ");
    await page.locator("#keys-save").tap();
    await expect(page.locator('[data-entry="c"]')).toHaveAttribute("aria-keyshortcuts", "گ");
    await page.locator("#entry-review").tap();
    await expect(page.locator('#rows [data-question="79"] [data-choice="1"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('#rows [data-question="4"] [data-choice="2"]').tap();
    await page.locator("#manual-resume").tap();
    await expect(page.locator("#entry-count")).toHaveText("۵ از ۱۸۷ ثبت شده");
    await page.locator("#entry-review").tap();
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#forget").tap();
    await page.reload();
    await expect(page.locator("#output")).toBeHidden();
    await page.locator("#manual-start").tap();
    await expect(page.locator("#entry-count")).toHaveText("۰ از ۱۸۷ ثبت شده");
  });
});

test("Persian and Arabic digits work offline and replacing a sheet requires confirmation", async ({page, context, browserName}) => {
  await page.goto("/");
  if (browserName === "chromium") {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
  }
  await page.locator("#manual-start").click();
  for (const key of ["۱", "٢", "۳"]) {
    await page.locator("#entry-number").dispatchEvent("keydown", { key, bubbles: true });
  }
  await expect(page.locator("#entry-number")).toHaveText("۴");
  await page.locator("#entry-review").click();
  await page.locator("#single-name").fill("نمونه");
  page.once("dialog", dialog => dialog.dismiss());
  await page.locator("#manual-new").click();
  await expect(page.locator("#single-name")).toHaveValue("نمونه");
  await page.locator("#manual-resume").click();
  await expect(page.locator("#entry-number")).toHaveText("۴");
  await page.locator("#entry-review").click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#manual-new").click();
  await expect(page.locator("#entry-count")).toHaveText("۰ از ۱۸۷ ثبت شده");
  await page.locator("#entry-review").click();
  await expect(page.locator("#single-name")).toHaveValue("");
});

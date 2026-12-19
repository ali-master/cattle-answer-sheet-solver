import { expectReportInk } from "./report-ink";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("partners retry independently, edit, compare and preview a server PDF", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  // Nowruz in Tehran while the UTC date is still March 20.
  await page.clock.setFixedTime(new Date("2025-03-20T20:31:00Z"));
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
    expect(route.request().headers()["x-report-profile"]).toBe("1");
    const profile = { title: isFirst ? "آقای" : "خانم", name: isFirst ? "امیر" : "مریم",
      family: "نمونه", age: "۳۰", occupation: "", education: "" };
    await route.fulfill({ json: { answers, warnings: [], profile } });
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
  await expect(page.locator("#partner-0-name")).toHaveValue("امیر");
  await expect(page.locator("#partner-1-name")).toHaveValue("مریم");
  await page.locator("#partner-1-name").fill("مینا");
  await page.locator("#pair-profiles [type=checkbox]").last().check();
  expect([first, second]).toEqual([1, 2]);
  const choices = page.locator('[data-row="5"] select');
  await choices.first().selectOption("2");
  await expect(choices.last()).toHaveValue("3");
  for (const card of await page.locator(".pair-cards article").all()) {
    await card.getByRole("button", { name: "تحلیل فردی" }).click();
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
  const payload = (await reportRequest).postDataJSON();
  expect(payload.people[0].name).toBe("امیر");
  expect(payload.people[0].age).toBeUndefined();
  expect(payload.people[1]).toMatchObject({name:"مینا",age:"30"});
  expect(payload.date).toEqual({year: 1404, month: 12, day: 29});
  await expect(page.locator("#pair-preview")).toBeVisible();
  await expectReportInk(page, 2);
  const event = page.waitForEvent("download");
  await page.locator("#pair-download").click();
  const download = await event;
  expect(download.suggestedFilename()).toBe("امیر نمونه و مینا نمونه - ۱۴۰۴-۰۱-۰۱.pdf");
  const file = await readFile(await download.path());
  expect(file.subarray(0, 5).toString()).toBe("%PDF-");
  expect(file.includes("EstedadReport-Regular")).toBe(true);
  expect(file.includes("EstedadReport-Bold")).toBe(true);
  await page.locator("#pair-close").click();
  await page.locator("#solo-mode").click();
  await expect(page.locator("#reader")).toBeVisible();
});

test("partner profiles stay paired with corrections across reload, replacement and deletion", async ({page, context}) => {
  await page.goto("/");
  await page.locator("#pair-mode").click();
  const files = page.locator(".pair-upload input:not([capture])");
  await files.first().setInputFiles("tests/fixtures/rows-1-5.png");
  await files.last().setInputFiles("tests/fixtures/corrected-ticks.png");
  await page.locator("#pair-read").click();
  await expect(page.locator("#pair-pdf")).toBeEnabled();
  const first = page.locator("#partner-0-name");
  const second = page.locator("#partner-1-name");
  await first.fill("امیر");
  await second.fill("مینا");
  await page.locator("#pair-profiles [name=occupation]").last().fill("معلم");
  const details = page.locator("#pair-profiles [type=checkbox]").last();
  await details.check();
  const choices = page.locator('[data-row="5"] select');
  await choices.last().selectOption("1");
  await page.reload();
  await page.locator("#pair-mode").click();
  await expect(first).toHaveValue("امیر");
  await expect(second).toHaveValue("مینا");
  await expect(page.locator("#pair-profiles [name=occupation]").last()).toHaveValue("معلم");
  await expect(details).toBeChecked();
  await expect(choices.first()).toHaveValue("3");
  await expect(choices.last()).toHaveValue("1");
  await expect(page.locator(".sheet-thumbnail:visible")).toHaveCount(0);
  await expect(page.locator("#pair-pdf")).toBeEnabled();
  const other = await context.newPage();
  await other.goto("/");
  await other.locator("#pair-mode").click();
  await page.locator(".pair-name input").first().fill("علی");
  await expect(other.locator("#partner-0-name")).toHaveValue("علی");
  await files.first().setInputFiles("tests/fixtures/corrected-ticks.png");
  await expect(first).toHaveValue("");
  await expect(second).toHaveValue("مینا");
  await expect(page.locator("#pair-read")).toBeEnabled();
  await page.locator("#pair-read").click();
  await expect(page.locator("#pair-pdf")).toBeEnabled();
  await expect(choices.last()).toHaveValue("1");
  page.once("dialog", d => d.accept());
  await page.locator("#pair-forget").click();
  await expect(other.locator("#pair-review")).toBeHidden();
  await page.reload();
  await page.locator("#pair-mode").click();
  await expect(page.locator("#pair-review")).toBeHidden();
  await expect(second).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("answer-sheet:pair:v1"))).toBeNull();
});

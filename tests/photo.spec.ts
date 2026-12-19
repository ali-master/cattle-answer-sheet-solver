import { test, expect } from "@playwright/test";

test("preview follows the current file, zooms and closes without uploading", async ({page}) => {
  await page.setViewportSize({width: 375, height: 800});
  let requests = 0;
  page.on("request", r => { if (r.url().endsWith("/api/extract")) requests++; });
  await page.goto("/");
  const viewer = page.locator("#sheet-viewer");
  const image = viewer.locator("img");
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await page.locator("#preview").press("Enter");
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("bdi")).toHaveText("rows-1-5.png");
  await expect(image).toHaveAttribute("src",(await page.locator("#photo").getAttribute("src"))!);
  await expect(viewer.locator('[data-zoom="out"]')).toBeDisabled();
  const width = (await image.boundingBox())!.width;
  await viewer.locator('[data-zoom="in"]').click();
  expect((await image.boundingBox())!.width).toBeGreaterThan(width);
  await viewer.locator('[data-zoom="fit"]').click();
  await expect(viewer.locator('[data-zoom="out"]')).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.locator("#preview")).toBeFocused();
  await page.locator("#camera").setInputFiles("tests/fixtures/corrected-ticks.png");
  await page.locator("#photo").click();
  await expect(viewer.locator("bdi")).toHaveText("corrected-ticks.png");
  await viewer.getByRole("button", {name:"بستن تصویر"}).click();
  await page.locator("#remove").click();
  await expect(page.locator("#preview")).toBeHidden();
  await expect(image).not.toHaveAttribute("src", /blob:/);
  expect(requests).toBe(0);
});

test("each partner can reopen their own original during review", async ({ page }) => {
  await page.setViewportSize({width:360,height:800});
  await page.goto("/");
  await page.locator("#pair-mode").click();
  const files = ["rows-1-5.png","corrected-ticks.png"];
  const viewer = page.locator("#sheet-viewer");
  for (const [i,file] of files.entries()) {
    const card = page.locator(".pair-upload").nth(i);
    await card.locator("input").first().setInputFiles("tests/fixtures/" + file);
    await card.locator("img").click();
    await expect(viewer.locator("bdi")).toHaveText(file);
    await page.keyboard.press("Escape");
  }
  await page.locator("#pair-read").click();
  for (const [i,file] of files.entries()) {
    await page.locator("#pair-profiles .review-photo").nth(i).click();
    await expect(viewer.locator("bdi")).toHaveText(file);
    await expect(viewer.locator("img")).toHaveAttribute("src",(await page.locator(".pair-upload img").nth(i).getAttribute("src"))!);
    await page.keyboard.press("Escape");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

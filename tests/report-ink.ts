import { expect, type Page } from "@playwright/test";

// A valid image size alone cannot distinguish a blank sheet from rendered text.
export async function expectReportInk(page: Page, minimumPages: number) {
  const image = page.locator("#pair-preview img");
  await expect(image).toBeVisible();
  const counts = await image.evaluate(async node => {
    const img = node as HTMLImageElement;
    await img.decode();
    const pages = Math.round(img.naturalHeight / img.naturalWidth / Math.SQRT2);
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 848 * pages;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return Array.from({ length: pages }, (_, index) => {
      const pixels = ctx.getImageData(60, index * 848 + 64, 480, 688).data;
      let ink = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i + 3] > 160 && pixels[i] < 180) ink++;
      return ink;
    });
  });
  expect(counts.length).toBeGreaterThanOrEqual(minimumPages);
  for (const ink of counts) expect(ink).toBeGreaterThan(1000);
}

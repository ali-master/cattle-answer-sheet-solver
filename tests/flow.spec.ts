import { expectReportInk } from "./report-ink";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("only the edited tick draws, and reduced motion shows the finished mark", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await page.locator("#submit").click();
  await expect(page.locator("#rows .answer-tick")).toHaveCount(2);
  await expect(page.locator("#rows .fresh-ink")).toHaveCount(0);

  const choice = page.getByRole("button", { name: "سؤال ۷، ج", exact: true });
  await choice.press("Enter");
  await expect(choice).toBeFocused();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await expect(choice.locator(".tick-stroke")).toHaveCSS("animation-name", "tick-write");
  await expect(page.locator("#rows .fresh-ink")).toHaveCount(1);
  await page.reload();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#rows .fresh-ink")).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  const next = page.getByRole("button", { name: "سؤال ۷، ب", exact: true });
  await next.click();
  await expect(next.locator(".answer-tick")).toBeVisible();
  await expect(next.locator(".tick-stroke")).toHaveCSS("animation-name", "none");
  await expect(next.locator(".tick-stroke")).toHaveCSS("stroke-dasharray", "none");
});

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

test("individual PDF previews and downloads from the mobile review", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2025-03-21T20:29:00Z"));
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/");
  await page.evaluate(() => {
    const answers = Array.from({ length: 187 }, (_, i) => ({
      question: i + 1,
      value: i === 52 ? null : 2,
      status: i === 52 ? "blank" : "answered",
    }));
    localStorage.setItem(
      "answer-sheet:review:v1",
      JSON.stringify({ id: "layout-test", result: { answers, warnings: [] } }),
    );
  });
  await page.reload();
  await page.locator("#single-name").fill("آزمودنی");
  await page.locator('#single-profile [name="family"]').fill("نمونه");
  await page.locator("#single-report-day").selectOption("1");
  const request = page.waitForRequest("**/api/report");
  await page.locator("#individual-pdf").click();
  const body = (await request).postDataJSON();
  expect(body.name).toBe("آزمودنی");
  expect(body.family).toBe("نمونه");
  expect(body.date.day).toBe(1);
  expect(body.sheet.answers[52].status).toBe("blank");
  await expectReportInk(page, 2);
  // The dialog stays open past midnight in Tehran.
  await page.clock.setFixedTime(new Date("2025-03-21T20:31:00Z"));
  const pending = page.waitForEvent("download");
  await page.locator("#pair-download").click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("آزمودنی نمونه - ۱۴۰۴-۰۱-۰۲.pdf");
  expect(await file.failure()).toBeNull();

  await page.locator("#pair-close").click();
  await page.locator("#single-name").clear();
  await page.locator('#single-profile [name="family"]').clear();
  await page.locator("#individual-pdf").click();
  await expect(page.locator("#pair-download")).toHaveAttribute("download", "آزمودنی - ۱۴۰۴-۰۱-۰۲.pdf");
});

test("full sheet follows the five right-to-left paper blocks", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/");
  await page.evaluate(() => {
    const answers = Array.from({ length: 187 }, (_, i) => ({
      question: i + 1,
      value: 2,
      status: "answered",
    }));
    localStorage.setItem(
      "answer-sheet:review:v1",
      JSON.stringify({ id: "layout-test", result: { answers, warnings: [] } }),
    );
  });
  await page.reload();
  const blocks = page.locator(".sheet-block");
  await expect(blocks).toHaveCount(5);
  const first = await blocks.first().boundingBox();
  const last = await blocks.last().boundingBox();
  expect(first!.x).toBeGreaterThan(last!.x);
  expect(first!.y).toBe(last!.y);
  await expect(blocks.last().locator("tbody tr")).toHaveCount(27);
  await page.setViewportSize({ width: 375, height: 850 });
  expect((await blocks.nth(1).boundingBox())!.y).toBeGreaterThan(
    (await blocks.first().boundingBox())!.y,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Cattell results match the legacy all-Alef report and follow a correction", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.evaluate(() => {
    const answers = Array.from({ length: 187 }, (_, i) => ({
      question: i + 1,
      value: 1,
      status: "answered",
    }));
    localStorage.setItem(
      "answer-sheet:review:v1",
      JSON.stringify({ id: "scoring", result: { answers, warnings: [] } }),
    );
  });
  await page.reload();
  const open = page.getByRole("button", { name: "نتایج", exact: true });
  await open.click();
  const rows = page.locator("#factor-rows tr");
  await expect(rows).toHaveCount(17);
  // Raw score and balance read from the public legacy deployment.
  const oracle = [
    [10, 7],
    [3, 1],
    [14, 5],
    [14, 7],
    [14, 7],
    [10, 3],
    [14, 6],
    [10, 6],
    [10, 5],
    [14, 7],
    [10, 5],
    [14, 7],
    [10, 5],
    [10, 6],
    [10, 3],
    [14, 6],
    [6, 10],
  ];
  const digits = new Intl.NumberFormat("fa-IR");
  for (const [i, [raw, balance]] of oracle.entries()) {
    await expect(rows.nth(i).locator("td").nth(1)).toHaveText(
      new RegExp("^" + digits.format(raw) + " از "),
    );
    await expect(rows.nth(i).locator("td").nth(2)).toHaveText(
      digits.format(balance),
    );
  }
  expect(
    await page
      .locator("#factor-report")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  const pane = page.getByRole("region", { name: "محتوای گزارش کتل" });
  await pane.focus();
  await page.keyboard.press("End");
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "بستن", exact: true })).toBeInViewport();
  expect(await pane.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "سؤال ۵، ج", exact: true }).click();
  await open.click();
  await expect(rows.nth(2)).toContainText("۱۶ از ۲۶");
  await page.getByRole("button", { name: "بستن", exact: true }).click();
  await page.getByRole("button", { name: "سؤال ۵، خالی", exact: true }).click();
  await open.click();
  await expect(rows.nth(2)).toContainText("ناقص");
  await expect(page.locator("#factor-notes")).toContainText("۵");
  await expect(rows.nth(1).locator("td").nth(2)).toHaveText("۱");
});

test("chart values follow reviewed answers and the theme persists", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  const theme = page.locator(".studio-nav .theme-switch");
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  await theme.click();
  await page.reload();
  await expect(theme).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => {
    const answers = Array.from({ length: 187 }, (_, i) => ({
      question: i + 1,
      value: 1,
      status: "answered",
    }));
    localStorage.setItem(
      "answer-sheet:review:v1",
      JSON.stringify({ id: "theme-chart", result: { answers, warnings: [] } }),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "نتایج", exact: true }).click();
  await expect(page.locator("#profile-radar")).toBeVisible();
  await expect(page.locator("#score-ring")).toBeVisible();
  await expect(page.locator("#charted-count")).toHaveText("۱۶");
  await expect(page.locator(".rank-row")).toHaveCount(16);
  await expect(page.locator("#band-legend strong")).toHaveText([
    "۳",
    "۱۳",
    "۰",
    "۰",
  ]);
  await expect(page.locator("#factor-report .theme-switch")).toHaveCount(0);
  const ringImage = () => page.locator("canvas#score-ring").evaluate(
    canvas => (canvas as HTMLCanvasElement).toDataURL(),
  );
  const lightRing = await ringImage();
  await page.locator("#atlas-keys [data-code=V]").click();
  const second = await context.newPage();
  await second.goto("/");
  await second.locator(".studio-nav .theme-switch").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(async () => (await ringImage()) !== lightRing).toBe(true);
  await expect(page.locator("#atlas-code")).toHaveText("V");
  expect(
    await page
      .locator(".rank-track i")
      .first()
      .evaluate((n) => getComputedStyle(n).animationName),
  ).toBe("none");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "سؤال ۵، خالی", exact: true }).click();
  await page.getByRole("button", { name: "نتایج", exact: true }).click();
  await expect(page.locator("#charted-count")).toHaveText("۱۵");
  await expect(page.locator("#chart-exclusions")).toContainText("C");
  await expect(page.locator(".rank-row")).toHaveCount(15);
});

test("factor atlas opens pending questions in the editable sheet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.evaluate(() => {
    const answers = Array.from({ length: 187 }, (_, i) =>
      i === 52
        ? { question: 53, value: null, status: "blank" }
        : { question: i + 1, value: 1, status: "answered" },
    );
    localStorage.setItem(
      "answer-sheet:review:v1",
      JSON.stringify({ id: "atlas", result: { answers, warnings: [] } }),
    );
  });
  await page.reload();
  await page.locator("#show-factors").click();
  await expect(page.locator("#atlas-count")).toHaveText("۱۶ / ۱۷");
  await expect(page.locator("#atlas-code")).toHaveText("B");
  await page.locator('#atlas-keys [data-code="V"]').click();
  await expect(page.locator("#atlas-name")).toHaveText("اعتبار");
  await page.locator('#atlas-keys [data-code="B"]').click();
  await page
    .getByRole("button", { name: "سؤال ۵۳ · خالی", exact: true })
    .click();
  await expect(page.locator("#factor-report")).toBeHidden();
  await expect(
    page.locator('[data-question="53"] [data-choice="blank"]'),
  ).toBeFocused();
  await page.locator('[data-question="53"] [data-choice="2"]').click();
  await page.locator("#show-factors").click();
  await expect(page.locator("#atlas-count")).toHaveText("۱۷ / ۱۷");
});

test("review grid distinguishes missing numbers, blank and ambiguous answers", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem(
      "answer-sheet:review:v1",
      JSON.stringify({
        id: "review-states",
        result: {
          answers: [
            { question: 1, value: 1, status: "answered" },
            { question: 3, value: null, status: "blank" },
            { question: 4, value: null, status: "uncertain" },
          ],
          warnings: [],
        },
      }),
    ),
  );
  await page.reload();
  await expect(page.locator(".sheet-gap")).toHaveText(/سؤال ۲ · خوانده‌نشده/);
  await expect(page.locator(".block-map [data-state=missing]")).toHaveCount(1);
  await page
    .locator("#filters")
    .getByRole("button", { name: "خالی", exact: true })
    .click();
  await page
    .getByRole("button", { name: "رفتن به سؤال ۴، نیازمند بررسی" })
    .click();
  await expect(
    page.locator('[data-question="4"] [data-choice=uncertain]'),
  ).toBeFocused();
  await page.locator('[data-question="4"] [data-choice="2"]').click();
  await expect(page.locator('[data-question="4"]')).toHaveAttribute(
    "data-state",
    "answered",
  );
  await expect(page.locator(".review-jumps button")).toHaveCount(1);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("answer-sheet:review:v1")!).result
          .answers.length,
    ),
  ).toBe(3);
});

test("individual metadata persists alongside answers but stays out of exports", async ({page, context}) => {
  await page.setViewportSize({width:375,height:850});
  await page.route("**/api/extract", route => route.fulfill({json:{
    answers:[{question:1,value:1,status:"answered"}], warnings:[],
    profile:{title:"خانم", name:"مینا",family:"آزمایشی",age:"۲۸",education:"",occupation:"معلم"},
  }}));
  await page.goto("/");
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await page.locator("#submit").click();
  await expect(page.locator("#single-name")).toHaveValue("مینا");
  await expect(page.locator("#single-profile [name=age]")).toHaveValue("28");
  await page.reload();
  await expect(page.locator("#single-name")).toHaveValue("مینا");
  await expect(page.locator("#single-profile [name=occupation]")).toHaveValue("معلم");
  const other = await context.newPage();
  await other.goto("/");
  await page.locator("#single-name").fill("مهسا");
  await expect(other.locator("#single-name")).toHaveValue("مهسا");
  await page.reload();
  await expect(page.locator("#single-name")).toHaveValue("مهسا");
  await expect(page.locator(".review-photo:visible")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  const exported = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(Object.keys(exported).sort()).toEqual(["answers", "warnings"]);
  const pending = page.waitForRequest("**/api/report");
  await page.locator("#individual-pdf").click();
  const body = (await pending).postDataJSON();
  expect(body).toMatchObject({name:"مهسا",family:"آزمایشی",title:"خانم"});
  expect(body.sheet.profile).toBeUndefined();
  expect(body.occupation).toBeUndefined();
  await expect(page.locator("#pair-preview")).toBeVisible();
  await page.locator("#pair-close").click();
  await page.locator("#gallery").setInputFiles("tests/fixtures/corrected-ticks.png");
  await expect(page.locator("#single-name")).toHaveValue("");
  other.once("dialog", dialog => dialog.accept());
  await other.locator("#forget").click();
  await page.reload();
  await expect(page.locator("#output")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("answer-sheet:review:v1"))).toBeNull();
});

test("live reading shows received rows, discards interrupted output and retries", async ({ page }) => {
  await page.goto("/");
  await page.route("**/api/extract", route => route.fulfill({
    contentType:"application/x-ndjson",
    body:'{"type":"progress","stage":"receive","count":1}\n',
  }), {times:1});
  await page.locator("#gallery").setInputFiles("tests/fixtures/rows-1-5.png");
  await page.locator("#submit").click();
  await expect(page.locator("#feedback")).toContainText("ناتمام");
  await expect(page.locator("#photo")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("answer-sheet:review:v1"))).toBeNull();
  await page.locator("#submit").click();
  await expect(page.locator(".read-progress")).toContainText("۲ ردیف");
  await expect(page.locator("#submit")).toBeDisabled();
  await expect(page.locator("#feedback")).toContainText("پایان");
  await expect(page.locator(".read-progress")).toHaveCount(0);
});

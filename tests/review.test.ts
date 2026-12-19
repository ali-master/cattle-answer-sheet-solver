import { expect, test } from "bun:test";
import { PNG } from "pngjs";
import { normalizeImage } from "../src/image";
import { reviewPanel } from "../src/review-grid";
import { reconcile, reviewSheet } from "../src/review";
import type { Sheet } from "../src/contract";

const full: Sheet = {
  answers: Array.from({ length: 187 }, (_, i) => ({
    question: i + 1,
    status: "answered",
    value: 1,
  })),
  warnings: [],
};

// A generated grid with two ink patches on an arbitrary row. No form photos or
// individual responses are needed for the offline regression suite.
function form(question: number) {
  const page = new PNG({ width: 680, height: 940 });
  page.data.fill(255);
  const rect = (x: number, y: number, w: number, h: number) => {
    for (let i = y; i < y + h; i++)
      for (let j = x; j < x + w; j++) {
        const offset = (i * page.width + j) * 4;
        page.data.fill(0, offset, offset + 3);
      }
  };
  rect(40, 40, 602, 2);
  for (let col = 0; col <= 20; col++)
    rect(40 + col * 30, 40, 2, col < 4 ? 572 : 832);
  for (let row = 0; row <= 40; row++)
    rect(row <= 27 ? 40 : 160, 70 + 20 * row, row <= 27 ? 602 : 482, 2);
  const x = 40 + (4 - Math.floor((question - 1) / 40)) * 120;
  const y = 70 + ((question - 1) % 40) * 20;
  rect(x + 10, y + 6, 5, 7);
  rect(x + 68, y + 6, 12, 8);
  return PNG.sync.write(page);
}

test("locates competing marks independently of a confident first pass in any block", () => {
  for (const q of [1, 40, 58, 102, 158, 187]) {
    const panel = reviewPanel(form(q), full);
    expect(panel?.ids).toEqual([q]);
    expect(panel?.competing.has(q)).toBe(true);
    expect(PNG.sync.read(panel!.image).height).toBeLessThan(80);
  }
  expect(
    reviewPanel(form(1), { answers: full.answers.slice(0, 4), warnings: [] }),
  ).toBeUndefined();
});

test("only explicit cancellation resolves a conflicting choice; incomplete reviews stay safe", () => {
  const panel = {
    ids: [1, 2, 3, 4, 5, 6],
    competing: new Set([1, 2, 3, 4, 5]),
    overflow: new Set<number>(),
  };
  const sheet = reconcile(full, panel, {
    rows: [
      { question: 1, evidence: "cancelled_alternative", value: 3 },
      { question: 2, evidence: "single", value: 2 },
      { question: 3, evidence: "multiple", value: null },
      { question: 4, evidence: "cancelled_alternative", value: 3 },
      { question: 4, evidence: "cancelled_alternative", value: 2 },
      { question: 6, evidence: "cancelled_alternative", value: 3 },
      { question: 7, evidence: "cancelled_alternative", value: 3 },
    ],
  });
  expect(sheet.answers[0].value).toBe(3);
  for (const a of sheet.answers.slice(1, 6))
    expect(a).toMatchObject({ status: "uncertain", value: null });
  expect(sheet.answers.slice(6)).toEqual(full.answers.slice(6));
  expect(sheet.warnings).toHaveLength(1);
});

test("second-pass provider failure preserves unaffected answers and cancellation propagates", async () => {
  const signal = new AbortController();
  const fail = async () => {
    throw Error("provider");
  };
  const sheet = await reviewSheet(form(107), full, signal.signal, fail);
  expect(sheet.answers[106].status).toBe("uncertain");
  expect(sheet.answers.filter((a) => a.value === 1)).toHaveLength(186);
  expect(sheet.warnings).toHaveLength(1);
  signal.abort();
  await expect(
    reviewSheet(form(107), full, signal.signal, fail),
  ).rejects.toThrow();
});

for (const n of [1, 2]) {
  const file = Bun.file(new URL("../assets/" + n + ".jpg", import.meta.url));
  test.skipIf(!(await file.exists()))(
    "full local sheet " +
      n +
      " selects the corrected row without using the first prediction",
    async () => {
      const image = await normalizeImage(Buffer.from(await file.arrayBuffer()));
      const panel = reviewPanel(image, full);
      expect(panel?.competing.has(79)).toBe(true);
      expect(panel?.ids).toContain(79);
      const first = structuredClone(full);
      if (n === 1)
        first.answers[78] = { question: 79, status: "uncertain", value: null };
      const result = await reviewSheet(
        image,
        first,
        new AbortController().signal,
        async () => ({
          rows: panel!.ids.map((question) => ({
            question,
            evidence: question === 79 ? "cancelled_alternative" : "single",
            value: question === 79 ? 3 : 1,
          })),
        }),
      );
      expect(result.answers[78]).toEqual({
        question: 79,
        status: "answered",
        value: 3,
      });
      expect(result.answers.filter((a) => a.question !== 79)).toEqual(
        full.answers.filter((a) => a.question !== 79),
      );
    },
  );
}

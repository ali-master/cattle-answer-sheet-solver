import { expect, test } from "bun:test";
import { createApp } from "../src/index";
import { validateResult } from "../src/contract";
const crop = Bun.file(new URL("./fixtures/rows-1-5.png", import.meta.url));
function request(file: Blob) {
  const form = new FormData();
  form.append("file", file, "image.jpg");
  return new Request("http://localhost/api/extract", {
    method: "POST",
    body: form,
  });
}
const output = {
  answers: [
    { question: 3, value: null, status: "uncertain" },
    { question: 2, value: null, status: "blank" },
  ],
  warnings: [],
};
test("multipart accepts actual PNG, JPEG and WebP, normalizes EXIF and sorts rows", async () => {
  for (const format of ["png", "jpeg", "webp"] as const) {
    const encoded = Bun.file(
      new URL(`./fixtures/oriented.${format}`, import.meta.url),
    );
    const app = createApp(async (data) => {
      const m = await new Bun.Image(data).metadata();
      expect(m).toMatchObject({ width: 282, height: 262, format: "png" });
      return output;
    });
    const res = await app.handle(request(encoded));
    expect(res.status).toBe(200);
    expect((await res.json()).answers.map((a: any) => a.status)).toEqual([
      "blank",
      "uncertain",
    ]);
  }
});
test("rejects unreadable, oversized, unsupported and truncated input before inference", async () => {
  const png = new Uint8Array(await crop.arrayBuffer());
  for (const [data, status] of [
    [new Blob(["fake"]), 422],
    [new Blob([new Uint8Array(13 * 1024 * 1024)]), 413],
    [
      new Blob([
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
      ]),
      415,
    ],
    [new Blob([png.slice(0, -120)]), 422],
  ] as const) {
    expect(
      (
        await createApp(async () => {
          throw Error("unexpected");
        }).handle(request(data))
      ).status,
    ).toBe(status);
  }
});
test("invalid model responses return friendly errors", async () => {
  for (const answers of [
    [output.answers[0], output.answers[0]],
    [{ question: 1, status: "answered", value: null }],
    [{ question: 1, status: "blank", value: 1 }],
    [{ question: 2, status: "answered", value: 4 }],
  ]) {
    const res = await createApp(async () => ({ answers, warnings: [] })).handle(
      request(crop),
    );
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("معتبر");
  }
  expect(
    validateResult({ answers: [], warnings: ["تصویر ناقص است."] }).answers,
  ).toEqual([]);
});
test.skipIf(!Bun.env.OPENAI_API_KEY)(
  "real model reads question 5 on the anonymous crop",
  async () => {
    const res = await createApp().handle(request(crop));
    expect(res.status).toBe(200);
    expect((await res.json()).answers).toContainEqual({
      question: 5,
      value: 3,
      status: "answered",
    });
  },
  100_000,
);

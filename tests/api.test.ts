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

test("limits concurrent extraction and releases the slot after a model error", async () => {
  const previous = Bun.env.MAX_CONCURRENT_EXTRACTIONS;
  Bun.env.MAX_CONCURRENT_EXTRACTIONS = "1";
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  try {
    let first = true;
    const app = createApp(async () => {
      if (first) {
        first = false;
        entered.resolve();
        await release.promise;
        throw Error("model unavailable");
      }
      return output;
    });
    const processing = app.handle(request(crop));
    await entered.promise;
    const overloaded = await app.handle(request(crop));
    expect(overloaded.status).toBe(503);
    expect(overloaded.headers.get("retry-after")).toBe("5");
    release.resolve();
    expect((await processing).status).toBe(502);
    expect((await app.handle(request(crop))).status).toBe(200);
  } finally {
    release.resolve();
    if (previous === undefined) delete Bun.env.MAX_CONCURRENT_EXTRACTIONS;
    else Bun.env.MAX_CONCURRENT_EXTRACTIONS = previous;
  }
});

test("configured one-second model deadline returns HTTP 504", async () => {
  const previous = Bun.env.MODEL_TIMEOUT_SECONDS;
  Bun.env.MODEL_TIMEOUT_SECONDS = "1";
  try {
    const app = createApp(
      async (_image, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );
    expect((await app.handle(request(crop))).status).toBe(504);
  } finally {
    if (previous === undefined) delete Bun.env.MODEL_TIMEOUT_SECONDS;
    else Bun.env.MODEL_TIMEOUT_SECONDS = previous;
  }
});

test.skipIf(!Bun.env.OPENAI_API_KEY)(
  "live extraction distinguishes cancelled alternatives, reinforced ticks and unresolved marks",
  async () => {
    const panel = Bun.file(
      new URL("./fixtures/corrected-ticks.png", import.meta.url),
    );
    const res = await createApp().handle(request(panel));
    expect(res.status).toBe(200);
    const { answers } = await res.json();
    // Original labelled columns plus one blank and one synthetic two-clean-tick control.
    const expected = [
      [6, 1],
      [53, null],
      [79, 3],
      [106, 2],
      [122, 3],
      [134, 2],
      [138, 3],
      [150, 2],
      [162, 1],
      [177, null],
    ];
    expect(answers).toEqual(
      expected.map(([question, value]) => ({
        question,
        value,
        status:
          value !== null ? "answered" : question === 53 ? "blank" : "uncertain",
      })),
    );
  },
  120_000,
);

test("profile extraction requires explicit request and preserves answer validation", async () => {
  const profile = {title:"",name:"نمونه",family:"",age:"۲۵",education:"",occupation:""};
  const app = createApp(async (_, __, include) => include ? {...output,profile} : output);
  const original = await app.handle(request(crop));
  expect((await original.json()).profile).toBeUndefined();
  const input = request(crop);
  input.headers.set("X-Report-Profile","1");
  const result = await app.handle(input);
  expect((await result.json()).profile).toEqual({...profile,age:"25"});
});

test("stream delivers progress before model completion and never exposes partial answers", async () => {
  const gate = Promise.withResolvers<void>();
  const app = createApp(async (_, __, ___, progress) => {
    progress?.("receive", 1);
    await gate.promise;
    return output;
  });
  const input = request(crop);
  input.headers.set("accept", "application/x-ndjson");
  const response = await app.handle(input);
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  try {
    while (!text.includes('"receive"')) {
      const chunk = await reader.read();
      expect(chunk.done).toBeFalse();
      text += chunk.value;
    }
    expect(text).not.toContain("answers");
  } finally { gate.resolve(); }
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    text += chunk.value;
  }
  const events = text.trim().split("\n").map(line => JSON.parse(line));
  expect(events.map(e => e.stage || e.type)).toEqual(["prepare","send","receive","validate","result"]);
  expect(events.at(-1).result).toEqual(validateResult(output));
});

test("stream errors terminate without a result and release the model slot", async () => {
  const app = createApp(async () => ({ answers: ["invalid"] }));
  for (let i=0; i<3; i++) {
    const input = request(crop);
    input.headers.set("accept", "application/x-ndjson");
    const text = await (await app.handle(input)).text();
    expect(JSON.parse(text.trim().split("\n").at(-1)!)).toMatchObject({type:"error",status:502});
    expect(text).not.toContain('"result"');
  }
});

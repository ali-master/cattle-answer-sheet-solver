import { reviewSheet, reviewSchema } from "./review";
import type { Progress } from "./progress";
import { streamText, generateText, Output, NoObjectGeneratedError } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { normalizeImage, UnsupportedImage } from "./image";
import { resultSchema, validateResult } from "./contract";
import { extractionSchema, splitExtraction } from "./profile";
import {
  answersOnly,
  extractionPrompt,
  profilePrompt,
  reviewPrompt,
} from "./prompt";

const limit = 12 * 1024 * 1024;
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function readModel(
  image: Buffer,
  signal: AbortSignal,
  withProfile = false,
  progress?: Progress,
) {
  if ((Bun.env.AI_PROVIDER || "openai") !== "openai" || !Bun.env.OPENAI_API_KEY)
    throw new ApiError(
      503,
      "تنظیمات ارائه‌دهندهٔ مدل کامل نیست. کلید API سرور را بررسی کنید.",
    );
  const modelId = Bun.env.AI_MODEL || "gpt-4.1";
  const model = createOpenAI({
    apiKey: Bun.env.OPENAI_API_KEY,
    baseURL: Bun.env.OPENAI_API_BASE_URL?.trim() || undefined,
  }).responses(modelId);
  const options = {
    model,
    system:
      extractionPrompt + "\n" + (withProfile ? profilePrompt : answersOnly),
    output: Output.object({
      schema: withProfile ? extractionSchema : resultSchema,
    }),
    messages: [
      {
        role: "user" as const,
        content: [
          {
            type: "text" as const,
            text: withProfile
              ? "Extract the visible answers and respondent profile."
              : "Extract the visible answers.",
          },
          {
            type: "file" as const,
            data: new Uint8Array(image),
            mediaType: "image/png",
            providerOptions: { openai: { imageDetail: "high" } },
          },
        ],
      },
    ],
    providerOptions: {
      openai: {
        store: false,
        reasoningEffort: "low",
        // Gateway-qualified model IDs bypass the adapter's native capability lookup.
        ...(/^openai\/(?:gpt-[56](?:[-.]|$)|o[134](?:-|$))/.test(modelId)
          ? { forceReasoning: true }
          : {}),
      },
    },
    abortSignal: signal,
    maxRetries: 0,
  };
  async function firstPass() {
    if (!progress) return (await generateText(options)).output;
    let received = false;
    let count = 0;
    let failure: unknown;
    const stream = streamText({
      ...options,
      onError: ({ error }) => {
        failure = error;
      },
      onChunk: ({ chunk }) => {
        if (!received && chunk.type === "text-delta") {
          received = true;
          progress("receive", 0);
        }
      },
    });
    for await (const partial of stream.partialOutputStream) {
      const rows = partial.answers ?? [];
      // The last object may still be missing its status or value.
      while (
        count < rows.length &&
        resultSchema.shape.answers.element.safeParse(rows[count]).success
      ) {
        count++;
        progress("receive", count);
      }
    }
    if (failure) throw failure;
    return await stream.output;
  }
  const raw = await firstPass();
  let parsed;
  try {
    parsed = splitExtraction(raw);
  } catch {
    throw new ApiError(502, "خروجی مدل معتبر نیست. دوباره تلاش کنید.");
  }
  if (Bun.env.OCR_SECOND_PASS === "false") return raw;
  const sheet = await reviewSheet(
    image,
    parsed.sheet,
    signal,
    async (panel) => {
      const { output } = await generateText({
        ...options,
        system: reviewPrompt,
        output: Output.object({ schema: reviewSchema }),
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Read the marked rows using their own printed numbers.",
              },
              {
                type: "file",
                data: new Uint8Array(panel),
                mediaType: "image/png",
                providerOptions: { openai: { imageDetail: "high" } },
              },
            ],
          },
        ],
      });
      return output;
    },
    progress,
  );
  return parsed.profile ? { ...sheet, profile: parsed.profile } : sheet;
}

export async function extract(
  request: Request,
  model: (
    image: Buffer,
    signal: AbortSignal,
    withProfile?: boolean,
    progress?: Progress,
  ) => Promise<unknown> = readModel,
  timeoutMs = 180_000,
  progress?: Progress,
  cancelled?: AbortSignal,
) {
  if (
    !/^multipart\/form-data\s*;/i.test(
      request.headers.get("content-type") || "",
    )
  )
    throw new ApiError(415, "تصویر را به‌صورت فایل ارسال کنید.");
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "درخواست بارگذاری ناقص است.");
  }
  const file = form.get("file");
  if (!(file instanceof File) || [...form].length !== 1)
    throw new ApiError(400, "یک فایل تصویر انتخاب کنید.");
  if (file.size > limit)
    throw new ApiError(413, "حجم تصویر باید حداکثر ۱۲ مگابایت باشد.");
  progress?.("prepare");
  const data = Buffer.from(await file.arrayBuffer());
  let image: Buffer;
  try {
    image = await normalizeImage(data);
  } catch (e) {
    if (e instanceof UnsupportedImage)
      throw new ApiError(
        415,
        "فقط تصویر ثابت JPEG، PNG یا WebP پذیرفته می‌شود.",
      );
    throw new ApiError(
      422,
      "فایل خواندنی نیست. یک تصویر سالم JPEG، PNG یا WebP انتخاب کنید.",
    );
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const withProfile = request.headers.get("X-Report-Profile") === "1";
    const signal = AbortSignal.any([
      request.signal,
      timeout,
      ...(cancelled ? [cancelled] : []),
    ]);
    signal.throwIfAborted();
    progress?.("send");
    const raw = await model(image, signal, withProfile, progress);
    signal.throwIfAborted();
    progress?.("validate");
    try {
      if (!withProfile) return validateResult(raw);
      const { sheet, profile } = splitExtraction(raw);
      return profile ? { ...sheet, profile } : sheet;
    } catch {
      throw new ApiError(502, "خروجی مدل معتبر نیست. دوباره تلاش کنید.");
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (timeout.aborted)
      throw new ApiError(504, "زمان پردازش پایان یافت. دوباره تلاش کنید.");
    if (NoObjectGeneratedError.isInstance(e))
      throw new ApiError(502, "خروجی مدل معتبر نیست. دوباره تلاش کنید.");
    throw new ApiError(502, "ارتباط با مدل برقرار نشد. دوباره تلاش کنید.");
  }
}

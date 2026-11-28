import { generateText, Output, NoObjectGeneratedError } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { normalizeImage, UnsupportedImage } from "./image";
import { resultSchema, validateResult } from "./contract";
import { extractionPrompt } from "./prompt";

const limit = 12 * 1024 * 1024;
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function readModel(image: Buffer, signal: AbortSignal) {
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
  const { output } = await generateText({
    model,
    system: extractionPrompt,
    output: Output.object({ schema: resultSchema }),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "Extract the visible answers." },
          {
            type: "file",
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
  });
  return output;
}

export async function extract(
  request: Request,
  model: (image: Buffer, signal: AbortSignal) => Promise<unknown> = readModel,
  timeoutMs = 180_000,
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
    const raw = await model(image, AbortSignal.any([request.signal, timeout]));
    try {
      return validateResult(raw);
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

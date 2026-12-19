import { progressResponse, streamType, type Progress } from "./progress";
import { describeIndividual, describePair, makeReport } from "./couple-report";
import { shellFiles } from "./shell-assets";
import { Elysia } from "elysia";
import { ApiError, extract, readModel } from "./api";
import { resolve } from "node:path";

import { createRequestLogger, logStartup } from "./logger";

const extractPath = "/api/extract";
const dist = resolve(import.meta.dir, "../build");
async function reportResponse(request: Request, individual: boolean) {
  const headers = { "cache-control": "no-store" };
  let report;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 128 * 1024) return new Response(null, { status: 413, headers });
    const input = JSON.parse(new TextDecoder().decode(bytes));
    report = individual ? describeIndividual(input) : describePair(input);
  } catch {
    const error = individual
      ? "مشخصات، تاریخ و پاسخ‌های فرم ۱۸۷ سؤالی را بررسی کنید."
      : "نام‌های متمایز، مشخصات و پاسخ‌های فرم ۱۸۷ سؤالی را بررسی کنید.";
    return Response.json({ error }, { status: 400, headers });
  }
  try {
    return Response.json(await makeReport(report), { headers });
  } catch {
    return Response.json({ error: "ساخت گزارش انجام نشد. دوباره تلاش کنید." }, { status: 500, headers });
  }
}

export function createApp(model: Parameters<typeof extract>[1] = readModel) {
  const timeoutSeconds = Number(Bun.env.MODEL_TIMEOUT_SECONDS || 180);
  if (
    !Number.isSafeInteger(timeoutSeconds) ||
    timeoutSeconds < 1 ||
    timeoutSeconds > 2_147_483
  )
    throw Error(
      "MODEL_TIMEOUT_SECONDS must be an integer between 1 and 2147483",
    );
  const logRequest = createRequestLogger(Bun.env.TRUSTED_PROXY_IPS);
  let active = 0;
  const concurrency = Number(Bun.env.MAX_CONCURRENT_EXTRACTIONS || 2);
  if (!Number.isSafeInteger(concurrency) || concurrency < 1)
    throw Error("Invalid MAX_CONCURRENT_EXTRACTIONS");
  return new Elysia({
    serve: { maxRequestBodySize: 13 * 1024 * 1024, idleTimeout: 120 },
  })
    .post(
      extractPath,
      async ({ request, set, server }) => {
        const finish = logRequest(
          request.method,
          extractPath,
          server?.requestIP(request)?.address,
          request.headers,
        );
        set.headers["cache-control"] = "no-store";
        if (active >= concurrency) {
          finish(503);
          set.status = 503;
          set.headers["retry-after"] = "5";
          return { error: "سرور در حال پردازش است. کمی بعد دوباره تلاش کنید." };
        }
        active++;
        const run = (progress?: Progress, cancelled?: AbortSignal) => extract(
          request,
          (image, signal, withProfile) => {
            server?.timeout(request, 0);
            return model(image, signal, withProfile, progress);
          },
          timeoutSeconds * 1000,
          progress,
          cancelled,
        );
        const done = (status: number) => {
          active--;
          finish(status);
        };
        const failure = (e: unknown) => e instanceof ApiError
          ? { status: e.status, error: e.message }
          : { status: 500, error: "پردازش تصویر انجام نشد." };
        if (request.headers.get("accept") === streamType)
          return progressResponse(run, done, failure);
        try {
          return await run();
        } catch (e) {
          const problem = failure(e);
          set.status = problem.status;
          return { error: problem.error };
        } finally {
          done(Number(set.status ?? 200));
        }
      },
      { parse: "none" },
    )
    .post("/api/report", ({ request }) => reportResponse(request, true), { parse: "none" })
    .post("/api/couple-report", ({ request }) => reportResponse(request, false), { parse: "none" })
    .get("/healthz", () => "ok")
    .get("/.well-known/assetlinks.json", () => Bun.file(resolve(dist, "assetlinks.json"), { type: "application/json" }))
    .get("/", ({ set }) => {
      set.headers["cache-control"] = "no-cache";
      return Bun.file(resolve(dist, "index.html"));
    })
    .get("/:asset", ({ params, status, set }) => {
      const file = params.asset;
      if (file !== "sw.js" && !shellFiles.some(name => name === file)) return status(404);
      set.headers["cache-control"] = "no-cache";
      if (file === "manifest.webmanifest")
        return Bun.file(resolve(dist, file), { type: "application/manifest+json" });
      return Bun.file(resolve(dist, file));
    });
}
if (import.meta.main) {
  createApp().listen(
    {
      hostname: Bun.env.HOST || "0.0.0.0",
      port: Number(Bun.env.PORT || 3000),
    },
    (server) => {
      if (server.port !== undefined)
        logStartup(
          { hostname: server.hostname!, port: server.port },
          extractPath,
        );
    },
  );
}

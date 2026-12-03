import { shellFiles } from "./shell-assets";
import { Elysia } from "elysia";
import { ApiError, extract, readModel } from "./api";
import { resolve } from "node:path";

import { createRequestLogger, logStartup } from "./logger";

const extractPath = "/api/extract";
const dist = resolve(import.meta.dir, "../build");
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
        try {
          return await extract(
            request,
            (image, signal) => {
              // Upload has finished. The model deadline now governs this request.
              server?.timeout(request, 0);
              return model(image, signal);
            },
            timeoutSeconds * 1000,
          );
        } catch (e) {
          set.status = e instanceof ApiError ? e.status : 500;
          return {
            error:
              e instanceof ApiError ? e.message : "پردازش تصویر انجام نشد.",
          };
        } finally {
          active--;
          finish(Number(set.status ?? 200));
        }
      },
      { parse: "none" },
    )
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

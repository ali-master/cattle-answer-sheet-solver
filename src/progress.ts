export const streamType = "application/x-ndjson";
export const stages = ["upload", "prepare", "send", "receive", "review", "validate"] as const;
export type Stage = typeof stages[number];
export type Progress = (stage: Stage, count?: number) => void;

export function progressResponse(
  run: (progress: Progress, signal: AbortSignal) => Promise<unknown>,
  finish: (status: number) => void,
  failure: (error: unknown) => { status: number; error: string },
) {
  const abort = new AbortController();
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      function write(event: object) {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      const progress: Progress = (stage, count) => write({ type: "progress", stage, count });
      const heartbeat = setInterval(() => write({ type: "heartbeat" }), 10000);
      let status = 200;
      void run(progress, abort.signal).then(result => {
        write({ type: "result", result });
      }).catch(e => {
        const problem = failure(e);
        status = problem.status;
        write({ type: "error", ...problem });
      }).finally(() => {
        clearInterval(heartbeat);
        finish(abort.signal.aborted ? 499 : status);
        if (!abort.signal.aborted) controller.close();
      });
    },
    cancel() { abort.abort(); },
  });
  return new Response(body, { headers: {
    "Content-Type": streamType + "; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  } });
}

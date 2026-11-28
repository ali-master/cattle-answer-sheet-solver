import { z } from "zod";

export const resultSchema = z
  .object({
    answers: z.array(
      z
        .object({
          question: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
          value: z.union([z.literal(1), z.literal(2), z.literal(3), z.null()]),
          status: z.enum(["answered", "blank", "uncertain"]),
        })
        .strict(),
    ),
    warnings: z.array(z.string()),
  })
  .strict();
export type Sheet = z.infer<typeof resultSchema>;

export function validateResult(raw: unknown): Sheet {
  const result = resultSchema.parse(raw);
  const seen = new Set<number>();
  for (const row of result.answers) {
    if (
      seen.has(row.question) ||
      (row.status === "answered") !== (row.value !== null)
    )
      throw new Error("Invalid row");
    seen.add(row.question);
  }
  result.answers.sort((a, b) => a.question - b.question);
  return result;
}

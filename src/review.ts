import { z } from "zod";
import { resultSchema, validateResult, type Sheet } from "./contract";
import { reviewPanel } from "./review-grid";
import type { Progress } from "./progress";

export const reviewSchema = z
  .object({
    rows: z.array(
      z
        .object({
          question: z.number().int().positive(),
          evidence: z.enum([
            "single",
            "cancelled_alternative",
            "blank",
            "multiple",
            "unclear",
          ]),
          value: resultSchema.shape.answers.element.shape.value,
        })
        .strict(),
    ),
  })
  .strict();

type Panel = NonNullable<ReturnType<typeof reviewPanel>>;
type Review = z.infer<typeof reviewSchema>;

// The second reader must independently identify the printed row. Never insert
// missing numbers, and never resolve two conflicting values by majority of ink.
export function reconcile(
  sheet: Sheet,
  panel: Omit<Panel, "image">,
  review?: Review,
): Sheet {
  const targets = new Set(panel.ids);
  const byId = new Map<number, Review["rows"][number]>();
  const duplicates = new Set<number>();
  for (const row of review?.rows ?? []) {
    if (!targets.has(row.question)) continue;
    if (byId.has(row.question)) duplicates.add(row.question);
    byId.set(row.question, row);
  }
  const warnings = [...sheet.warnings];
  if (panel.overflow.size)
    warnings.push(
      "تعداد ردیف‌های مشکوک زیاد است. ردیف‌های بازخوانی‌نشده برای بررسی دستی مشخص شدند.",
    );
  if (!review || byId.size !== targets.size || duplicates.size)
    warnings.push(
      "بازخوانی بعضی از ردیف‌ها کامل نشد. موارد نیازمند بررسی را با تصویر مطابقت دهید.",
    );
  const answers = sheet.answers.map((first) => {
    const q = first.question;
    const uncertain = {
      question: q,
      status: "uncertain" as const,
      value: null,
    };
    if (panel.overflow.has(q)) return uncertain;
    if (!targets.has(q)) return first;
    const second = byId.get(q);
    if (!second || duplicates.has(q))
      return panel.competing.has(q) ? uncertain : first;
    const { evidence, value } = second;
    if (evidence === "blank" && value === null && first.status !== "answered")
      return { question: q, status: "blank" as const, value: null };
    if (
      value === null ||
      (evidence !== "single" && evidence !== "cancelled_alternative")
    )
      return uncertain;
    const resolved =
      evidence === "cancelled_alternative" && panel.competing.has(q);
    if (first.status !== "uncertain" && first.value !== value && !resolved)
      return uncertain;
    return { question: q, status: "answered" as const, value };
  });
  return validateResult({ answers, warnings });
}

export async function reviewSheet(
  image: Buffer,
  sheet: Sheet,
  signal: AbortSignal,
  read: (panel: Buffer) => Promise<Review>,
  progress?: Progress,
) {
  const panel = reviewPanel(image, sheet);
  if (!panel) return sheet;
  progress?.("review", panel.ids.length);
  signal.throwIfAborted();
  let review: Review | undefined;
  try {
    const enlarged = await new Bun.Image(panel.image)
      .resize(800, 3200, { fit: "inside" })
      .png()
      .toBuffer();
    review = await read(enlarged);
  } catch {
    // A provider error must not discard a valid first pass or reveal raw output.
    signal.throwIfAborted();
  }
  return reconcile(sheet, panel, review);
}

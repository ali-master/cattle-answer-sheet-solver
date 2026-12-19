import { validateResult, type Sheet } from "../src/contract";
import { profileSchema } from "../src/profile";
import type { profileEditor } from "./profile";

export const savedMessage = "✓ پاسخ‌ها و مشخصات در این مرورگر ذخیره شد";
export const saveError = "ذخیره در مرورگر ممکن نشد. پیش از بستن صفحه گزارش را دانلود کنید.";

export function reviewDraft(id: string, result: Sheet, editor: ReturnType<typeof profileEditor>) {
  return { id, result, ...editor.snapshot() };
}

export function parseDraft(value: unknown) {
  if (!value || typeof value !== "object" || !("id" in value) ||
      typeof value.id !== "string" || !value.id || !("result" in value))
    throw Error("Invalid saved review");
  // Older reviews have no profile. Keep their answers even if metadata is absent or invalid.
  const profile = profileSchema.safeParse("profile" in value ? value.profile : undefined);
  return {
    id: value.id,
    result: validateResult(value.result),
    profile: profile.data,
    includeDetails: profile.success && "includeDetails" in value && value.includeDetails === true,
  };
}

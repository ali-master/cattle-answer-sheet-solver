import { z } from "zod";
import { resultSchema, validateResult } from "./contract";

export const profileSchema = z.object({
  title: z.enum(["خانم", "آقای", ""]),
  name: z.string(),
  family: z.string(),
  age: z.string(),
  education: z.string(),
  occupation: z.string(),
}).strict();
export type Profile = z.infer<typeof profileSchema>;
export const extractionSchema = resultSchema.extend({ profile: profileSchema });
export const profileHeaders = { "X-Report-Profile": "1" };

export function cleanProfile(input: unknown): Profile {
  const clean = (s: string, limit: number) => {
    const value = s.trim().replace(/\s+/gu, " ");
    return value.length <= limit && /^[\p{L}\p{M} .‌-]*$/u.test(value) ? value : "";
  };
  const parsed = profileSchema.parse(input);
  const age = parsed.age.trim().replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15));
  return {
    title: parsed.title,
    name: clean(parsed.name, 40),
    family: clean(parsed.family, 60),
    age: /^\d{1,3}$/.test(age) && +age > 0 && +age <= 120 ? age : "",
    education: clean(parsed.education, 60),
    occupation: clean(parsed.occupation, 60),
  };
}

export function splitExtraction(raw: unknown) {
  if (raw && typeof raw === "object" && "profile" in raw) {
    const { profile, ...rest } = raw;
    return { sheet: validateResult(rest), profile: cleanProfile(profile) };
  }
  return { sheet: validateResult(raw), profile: undefined };
}

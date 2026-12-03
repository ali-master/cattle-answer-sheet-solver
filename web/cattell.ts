import type { Sheet } from "../src/contract";
import { factorKeys } from "./cattell-key";

export function scoreCattell(sheet: Sheet) {
  const answers = new Map(sheet.answers.map((row) => [row.question, row]));
  return factorKeys.map(({ code, name, items, max, norms }) => {
    let sum = 0;
    const pending: number[] = [];
    for (const item of items) {
      const row = answers.get(item[0]);
      if (row?.status === "answered" && row.value !== null)
        sum += item[row.value];
      else pending.push(item[0]);
    }
    const raw = pending.length ? null : sum;
    // Empty norm rows denote unattainable bands and have no numeric interval.
    const band =
      raw === null
        ? undefined
        : norms.find(
            ([min, max]) =>
              min !== null && max !== null && raw >= min && raw <= max,
          );
    return {
      code,
      name,
      total: items.length,
      max,
      pending,
      raw,
      balance: band?.[2] ?? null,
      bandMax: band?.[1] ?? null,
    };
  });
}

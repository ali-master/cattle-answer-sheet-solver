import { expect, test } from "bun:test";
import { scoreCattell } from "../web/cattell";
import { factorKeys } from "../web/cattell-key";
import type { Sheet } from "../src/contract";

test("each item is keyed once and every attainable raw score has exactly one numeric norm", () => {
  const ids = factorKeys
    .flatMap((f) => f.items.map(([id]) => id))
    .sort((a, b) => a - b);
  expect(ids).toEqual(Array.from({ length: 187 }, (_, i) => i + 1));
  for (const f of factorKeys) {
    // Construct an actual answer pattern for each reachable total.
    let patterns = new Map<number, Sheet["answers"]>([[0, []]]);
    for (const item of f.items) {
      const next = new Map<number, Sheet["answers"]>();
      for (const [sum, answers] of patterns) {
        for (const value of [1, 2, 3] as const) {
          next.set(sum + item[value], [
            ...answers,
            { question: item[0], value, status: "answered" },
          ]);
        }
      }
      patterns = next;
    }
    expect([...patterns.keys()].sort((a, b) => a - b)).toEqual(
      Array.from({ length: f.max + 1 }, (_, i) => i),
    );
    for (const [raw, answers] of patterns) {
      const matches = f.norms.filter(
        ([lo, hi]) => lo !== null && hi !== null && raw >= lo && raw <= hi,
      );
      expect(matches).toHaveLength(1);
      const scored = scoreCattell({ answers, warnings: [] }).find(
        (s) => s.code === f.code,
      );
      expect(scored).toMatchObject({
        raw,
        balance: matches[0][2],
        bandMax: matches[0][1],
      });
      if (raw === 0) expect(scored?.balance).toBe(1);
    }
  }
});

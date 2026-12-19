import { narrative } from "../src/report-prose";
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


test("report follows the fifteen narrative factors and attributes differences by score", () => {
  const profile = (name: string, balance: number | null) => ({
    name,
    scores: scoreCattell({ answers: [], warnings: [] }).map(score => ({
      ...score, balance, pending: balance === null ? [53, 177] : [],
    })),
  });
  const a = profile("نفر اول", 9);
  const b = profile("نفر دوم", 2);
  const middle = profile("آزمودنی", 5);
  expect(narrative(middle)).toHaveLength(15);
  expect(narrative(middle)[2]).toContain("ابراز وجود");
  expect(narrative(middle).join(" ")).not.toContain("در عامل B ");
  for (const [first, second] of [[a,b], [b,a]]) {
    const report = narrative(first, second);
    expect(report[0]).toContain("نفر اول مایل باشد");
    expect(report[0]).toContain("عدم تمایل نفر دوم");
    expect(report[0]).toContain("نفر دوم ۲ از ۱۰");
    expect(report.at(-1)).toContain("Q4");
  }
  const missing = narrative(a, profile("نفر دوم", null));
  expect(missing[0]).toContain("۵۳، ۱۷۷");
  expect(missing[0]).not.toContain("معاشرت");
});

test("the reference greeting reorders complete profiles without swapping scores", async () => {
  const { describePair, describeIndividual } = await import("../src/couple-report");
  const people = [1, 3].map((value, i) => ({
    name: i ? "مینا" : "امیر", family: i ? "آزمایشی" : "نمونه", title: i ? "خانم" : "آقای",
    sheet: { answers: Array.from({length:187}, (_, n) => ({
      question: n + 1, value, status: "answered",
    })), warnings: [] },
  }));
  const pair = describePair(people);
  expect(pair.names).toBe("خانم مینا آزمایشی و آقای امیر نمونه");
  expect(pair.paragraphs.join(" ")).not.toContain("آزمایشی");
  expect(pair).toEqual(describePair([...people].reverse()));
  const single = describeIndividual({...people[1], date:{year:1405,month:7,day:1}});
  expect(single.names).toBe("خانم مینا آزمایشی");
  expect(single.paragraphs[0]).toContain("مینا");
  expect(single.paragraphs[0]).not.toContain("آزمایشی");
});

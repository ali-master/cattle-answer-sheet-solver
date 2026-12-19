import { expect, test } from "bun:test";
import { describeIndividual, makeReport } from "../src/couple-report";

test("complete 187-answer reports retain all narrative factors and embedded Persian text", async () => {
  for (const value of [1, 2, 3] as const) {
    const sheet = {
      answers: Array.from({length: 187}, (_, i) => ({
        question: i + 1, value, status: "answered" as const,
      })),
      warnings: [],
    };
    const report = describeIndividual({sheet, date: {year: 1405, month: 9, day: 28}});
    expect(report.paragraphs).toHaveLength(15);
    const result = await makeReport(report);
    const pdf = Buffer.from(result.pdf, "base64").toString("latin1");
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(pdf).toContain("EstedadReport-Regular");
    expect(pdf).toContain("EstedadReport-Bold");
  }
});

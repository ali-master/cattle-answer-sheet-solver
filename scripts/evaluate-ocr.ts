// Usage: bun scripts/evaluate-ocr.ts reference.json prediction.json [prediction.json ...]
import { validateResult, type Sheet } from "../src/contract";
import { scoreCattell } from "../web/cattell";

type Answer = Sheet["answers"][number];
const states = ["answered", "blank", "uncertain"] as const;
const same = (a: Answer, b?: Answer) =>
  a.status === b?.status && a.value === b.value;

function compare(reference: Sheet, prediction: Sheet) {
  const expected = new Set(reference.answers.map((a) => a.question));
  const observed = new Map(prediction.answers.map((a) => [a.question, a]));
  const mismatches = reference.answers.flatMap((row) => {
    const actual = observed.get(row.question);
    return same(row, actual)
      ? []
      : [{ question: row.question, expected: row, actual: actual ?? null }];
  });
  const extras = prediction.answers.filter((a) => !expected.has(a.question));
  const exact = reference.answers.length - mismatches.length;
  const byStatus = states.map((status) => {
    const gold = reference.answers.filter((a) => a.status === status);
    const predicted = prediction.answers.filter((a) => a.status === status);
    const correct = gold.filter((a) =>
      same(a, observed.get(a.question)),
    ).length;
    return {
      status,
      reference: gold.length,
      predicted: predicted.length,
      exact: correct,
      precision: predicted.length ? correct / predicted.length : null,
      recall: gold.length ? correct / gold.length : null,
    };
  });
  const scored = scoreCattell(prediction);
  const factorChanges = scoreCattell(reference).flatMap((f, i) => {
    const actual = scored[i];
    if (
      f.raw === actual.raw &&
      f.balance === actual.balance &&
      f.pending.join() === actual.pending.join()
    )
      return [];
    return [
      {
        code: f.code,
        name: f.name,
        reference: { raw: f.raw, balance: f.balance, pending: f.pending },
        prediction: {
          raw: actual.raw,
          balance: actual.balance,
          pending: actual.pending,
        },
      },
    ];
  });
  return {
    total: reference.answers.length,
    returned: prediction.answers.length,
    exact,
    accuracy: exact / reference.answers.length,
    missing: mismatches.filter((r) => !r.actual).map((r) => r.question),
    extras,
    byStatus,
    mismatches,
    factorChanges,
  };
}

const [referencePath, ...files] = Bun.argv.slice(2);
if (!referencePath || !files.length)
  throw Error(
    "Provide a reference JSON file and one or more prediction JSON files",
  );
const read = async (path: string) =>
  validateResult(await Bun.file(path).json());
const reference = await read(referencePath);
if (!reference.answers.length)
  throw Error("An empty reference cannot measure accuracy");
const reports = await Promise.all(
  files.map(async (file) => ({
    file,
    ...compare(reference, await read(file)),
  })),
);
console.log(JSON.stringify(reports, null, 2));

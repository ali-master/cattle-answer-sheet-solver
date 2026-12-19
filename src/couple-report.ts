import { narrative } from "./report-prose";
import { printDate, todayInTehran } from "./report-date";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import { z } from "zod";
import { validateResult, resultSchema } from "./contract";
import { scoreCattell } from "../web/cattell";

const field = (max: number) => z.string().trim().max(max).regex(/^[\p{L}\p{M}\p{N} .‌-]*$/u).default("");
const person = z.object({
  name: field(40),
  family: field(60),
  title: z.enum(["خانم", "آقای", ""]).default(""),
  age: z.string().trim().transform(s => s.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15)))
    .refine(s => !s || (/^\d{1,3}$/.test(s) && +s > 0 && +s <= 120)).default(""),
  education: field(60),
  occupation: field(60),
  sheet: resultSchema,
});

function preparePerson(input: z.infer<typeof person>, fallback: string) {
  const { title, name, family, age, education, occupation } = input;
  const checked = validateResult(input.sheet);
  if (!checked.answers.length || checked.answers.some(row => row.question > 187))
    throw Error("sheet");
  const full = [name, family].filter(Boolean).join(" ") || fallback;
  const heading = [title, full].filter(Boolean).join(" ");
  const details = [
    age && Number(age).toLocaleString("fa-IR") + " ساله",
    education && "تحصیلات " + education,
    occupation && "شغل " + occupation,
  ].filter(Boolean);
  return {
    title, heading, name: name || family || fallback,
    description: heading + (details.length ? " (" + details.join("، ") + ")" : ""),
    scores: scoreCattell(checked),
  };
}
const pair = z.tuple([person, person]);
const dateSchema = z.object({ year: z.int(), month: z.int(), day: z.int() });

export function describeIndividual(input: unknown) {
  const data = person.extend({ date: dateSchema }).parse(input);
  const individual = preparePerson(data, "آزمودنی");
  return {
    individual: true,
    reportDate: printDate(data.date),
    names: individual.description,
    paragraphs: narrative(individual),
  };
}

export function describePair(input: unknown) {
  const { people: sheets, date } = Array.isArray(input)
    ? { people: pair.parse(input), date: todayInTehran() }
    : z.object({
        people: pair,
        date: dateSchema,
      }).parse(input);
  const reportDate = printDate(date);
  const people = sheets.map((data, i) => preparePerson(data, i ? "نفر دوم" : "نفر اول"));
  // Move the entire profile with its scores when following the reference salutation.
  if (people[0].title === "آقای" && people[1].title === "خانم") people.reverse();
  const [first, second] = people;
  if (first.heading === second.heading) throw Error("names");
  if (first.name === second.name) {
    first.name = first.heading;
    second.name = second.heading;
  }
  return {
    reportDate,
    names: first.description + " و " + second.description,
    paragraphs: narrative(first, second),
  };
}

// Keep names and narrative in data inputs, outside executable Typst markup.
const layout = `
// Draw one background for the entire preview: plainSvg stacks page fills at y=0.
#set page(fill: none, paper: "a4", margin: (x: 22mm, y: 23mm),
  footer: context align(center, text(size: 9pt, fill: rgb("56635f"), counter(page).display("1"))))
#let data = json(bytes(sys.inputs.report))
#let individual = data.at("individual", default: false)
// DejaVu regular avoids split-glyph Unicode clusters in individual PDFs.
#set text(font: if individual { "DejaVu Sans" } else { "Estedad" }, ligatures: not individual, features: if individual { ("rlig": 0, "ccmp": 0) } else { (:) }, lang: "fa", dir: rtl, size: 11pt, fill: rgb("202826"))
#set par(justify: true, leading: .65em, spacing: 1.15em)
#show strong: it => text(weight: if individual { "regular" } else { "bold" }, it.body)
#align(left)[#text(size: 10pt, fill: rgb("465953"))[تاریخ: #text(dir: ltr, data.reportDate)]]
#align(center)[#text(size: 15pt, weight: if individual { "regular" } else { "bold" }, fill: rgb("17574f"))[گزارش آزمون شخصیت کتل]]
#line(length: 100%, stroke: .65pt + rgb("63978a"))
#strong[همکار گرامی] \\
با سلام و احترام \\
نتایج آزمون 16PF #data.names به شرح زیر خدمتتان ارائه می‌شود:
#for item in data.paragraphs {
  // Separate non-joining runs to preserve their PDF Unicode mapping.
  block(breakable: false, width: 100%)[#if individual { item.split("‌").map(part => text(part)).join(h(0pt)) } else { item }]
  v(if individual { 4pt } else { 5pt })
}
#align(left, block(breakable: false)[
  #align(center)[#strong[سمیه یوسفی] \\
  کارشناس ارشد روان‌سنجی]
])
`;
export async function makeReport(report: ReturnType<typeof describePair>) {
  const individual = "individual" in report && report.individual;
  // Normalize optional vowel marks before shaping individual report text.
  const data = individual
    ? { ...report, paragraphs: report.paragraphs.map(p => p.replaceAll("هٔ", "ه‌ی").replaceAll("ۀ", "ه‌ی").replaceAll("ً", "")) }
    : report;
  const fonts = await Promise.all(
    ["Estedad-Regular.ttf", "Estedad-Bold.ttf", "DejaVuSans-Regular.ttf"].map(async (name) =>
      Buffer.from(await Bun.file(import.meta.dir + "/fonts/" + name).arrayBuffer()),
    ),
  );
  const compiler = NodeCompiler.create({ fontArgs: [{ fontBlobs: fonts }] });
  const compiled = compiler.compile({
    mainFileContent: layout,
    inputs: { report: JSON.stringify(data) },
  });
  const doc = compiled.result;
  if (!doc) throw Error("compile");
  return {
    pdf: compiler.pdf(doc).toString("base64"),
    preview: compiler.plainSvg(doc),
  };
}

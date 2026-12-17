import { printDate, todayInTehran } from "./report-date";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import { z } from "zod";
import { validateResult, resultSchema } from "./contract";
import { scoreCattell } from "../web/cattell";

const person = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[\p{L}\p{M}\p{N} .‌-]+$/u),
  sheet: resultSchema,
});
const pair = z.tuple([person, person]);
const fa = (n: number) => n.toLocaleString("fa-IR");
const factors: Record<string, [string, string, string, string]> = {
  A: [
    "گرمی و مردم‌آمیزی",
    "حفظ فاصله در شروع آشنایی",
    "برقراری ارتباط گرم و صمیمانه",
    "میزان رفت و آمد با دوستان و بستگان",
  ],
  C: [
    "ثبات هیجانی",
    "تأثیرپذیری بیشتر از فشارهای روزمره",
    "حفظ آرامش در موقعیت‌های دشوار",
    "نحوهٔ برخورد با دلخوری‌ها",
  ],
  E: [
    "سلطه‌گری",
    "گذشت از خواسته‌های خود",
    "پافشاری بر نظر خود",
    "سهم هر یک در تصمیم‌گیری‌های مشترک",
  ],
  F: [
    "سرزندگی و شور",
    "جدیت و تأمل در رفتار",
    "ابراز شور و شوق و شوخ‌طبعی",
    "نحوهٔ گذراندن اوقات فراغت",
  ],
  G: [
    "وجدانی بودن",
    "انعطاف در رعایت مقررات",
    "پایبندی به وظایف و مقررات",
    "تقسیم مسئولیت‌های زندگی مشترک",
  ],
  H: [
    "تهور",
    "احتیاط در جمع‌های ناآشنا",
    "پیشقدم شدن در موقعیت‌های تازه",
    "شرکت در جمع‌های ناآشنا",
  ],
  I: [
    "حساسیت هیجانی",
    "توجه به جنبه‌های عملی مسائل",
    "توجه به ظرایف عاطفی",
    "انتظار هر یک از دیگری به هنگام ناراحتی",
  ],
  L: [
    "شکاک بودن",
    "اعتماد آسان‌تر به دیگران",
    "احتیاط در اعتماد به دیگران",
    "برداشت هر یک از رفتار دیگری",
  ],
  M: [
    "انتزاعی بودن",
    "پرداختن به امور عینی و روزمره",
    "پرداختن به افکار و تصورات ذهنی",
    "تبدیل برنامه‌های آینده به اقدامات عملی",
  ],
  N: [
    "زیرکی یا رک‌گویی",
    "بیان بی‌پردهٔ افکار و احساسات",
    "احتیاط در بازگو کردن مسائل شخصی",
    "حدود بازگو کردن مسائل خصوصی",
  ],
  O: [
    "بیم و نگرانی",
    "اطمینان به خود",
    "نگرانی دربارهٔ عملکرد خود",
    "واکنش هر یک به انتقاد",
  ],
  Q1: [
    "باز بودن نسبت به تجربه",
    "استفاده از روش‌های آشنا",
    "آزمودن روش‌های تازه",
    "پذیرش تغییر در شیوهٔ زندگی",
  ],
  Q2: [
    "خودبسندگی",
    "مشورت و همراهی با دیگران",
    "انجام مستقل کارها",
    "نیاز به خلوت و همراهی با یکدیگر",
  ],
  Q3: [
    "کمال‌گرایی",
    "انعطاف در برنامه‌ریزی",
    "نظم و دقت در انجام کارها",
    "انتظارات زوجین از نظم امور منزل",
  ],
  Q4: [
    "تنش",
    "آرامش و شکیبایی",
    "بی‌قراری و شتاب در انجام امور",
    "نحوهٔ برخورد با تأخیر و انتظار",
  ],
};

const dateSchema = z.object({ year: z.int(), month: z.int(), day: z.int() });

export function describeIndividual(input: unknown) {
  const { sheet, date } = z.object({ sheet: resultSchema, date: dateSchema }).parse(input);
  const checked = validateResult(sheet);
  if (!checked.answers.length || checked.answers.some(row => row.question > 187))
    throw Error("sheet");
  const paragraphs = scoreCattell(checked).map(({ code, name, balance, pending }) => {
    const prefix = code + " (" + name + ")؛ ";
    if (pending.length)
      return prefix + "برای محاسبهٔ تراز، سؤال‌های " + pending.map(fa).join("، ") + " نیازمند بررسی است.";
    if (balance === null) return prefix + "تراز قابل محاسبه نیست.";
    const group = balance <= 3 ? "پایین" : balance >= 8 ? "بالا" : "متوسط";
    const trait = factors[code];
    const detail = trait && group !== "متوسط"
      ? " این نمره می‌تواند نشان‌دهندهٔ گرایش به " + trait[balance <= 3 ? 1 : 2] + " باشد."
      : "";
    return prefix + "تراز " + fa(balance) + " از ۱۰ در محدودهٔ " + group + " است." + detail;
  });
  return { individual: true, reportDate: printDate(date), names: "آزمودنی", paragraphs };
}

export function describePair(input: unknown) {
  const { people: sheets, date } = Array.isArray(input)
    ? { people: pair.parse(input), date: todayInTehran() }
    : z.object({
        people: pair,
        date: dateSchema,
      }).parse(input);
  const reportDate = printDate(date);
  const people = sheets.map(({ name, sheet }) => {
    const checked = validateResult(sheet);
    if (
      !checked.answers.length ||
      checked.answers.some((row) => row.question > 187)
    )
      throw Error("sheet");
    return { name, scores: scoreCattell(checked) };
  });
  const [first, second] = people;
  if (first.name === second.name) throw Error("names");
  const paragraphs: string[] = [];
  for (const [i, a] of first.scores.entries()) {
    if (!Object.hasOwn(factors, a.code)) continue;
    const b = second.scores[i];
    const [label, low, high, topic] = factors[a.code];
    const prefix = "در عامل " + a.code + " (" + label + ") ";
    const score = (name: string, factor: typeof a) =>
      factor.balance === null
        ? "برای " +
          name +
          " سؤال‌های " +
          factor.pending.map(fa).join("، ") +
          " نیازمند بررسی است"
        : "نمرهٔ " + name + " " + fa(factor.balance) + " از ۱۰ است";
    const x = a.balance,
      y = b.balance;
    if (x === null || y === null) {
      paragraphs.push(
        prefix +
          score(first.name, a) +
          " و " +
          score(second.name, b) +
          "؛ مقایسهٔ این عامل پس از تکمیل پاسخ‌ها میسر است.",
      );
      continue;
    }
    const band = (n: number) => (n <= 3 ? "پایین" : n >= 8 ? "بالا" : "متوسط");
    const numbers =
      " (" +
      first.name +
      " " +
      fa(x) +
      " از ۱۰ و " +
      second.name +
      " " +
      fa(y) +
      " از ۱۰). ";
    const same = band(x) === band(y);
    let text = same
      ? "هر دو نفر نمرهٔ " + band(x) + " دریافت نموده‌اند"
      : "نمرهٔ " +
        first.name +
        " " +
        band(x) +
        " و نمرهٔ " +
        second.name +
        " " +
        band(y) +
        " است";
    text += numbers;
    if (Math.abs(x - y) >= 3) {
      text +=
        "در مقایسه با " +
        (x > y ? second.name : first.name) +
        "، گرایش به " +
        high +
        " در " +
        (x > y ? first.name : second.name) +
        " بیشتر است. به نظر می‌رسد بررسی " +
        topic +
        " در مصاحبه با زوجین مفید باشد.";
    } else if (same && band(x) !== "متوسط") {
      text +=
        "نمرات این دو نفر حاکی از گرایش مشترک آنان به " +
        (x <= 3 ? low : high) +
        " است.";
    } else if (a.code === "E" && same) {
      text +=
        "نمره‌های متوسط به احتمال زیاد منعکس‌کنندهٔ توانایی ابراز وجود ضمن رعایت حدود شخصی یکدیگر است.";
    } else if (same && a.code === "Q3") {
      text +=
        "تشابه نمرات زوجین در این عامل می‌تواند یکی از نقاط قوت این پروتکل در زمینهٔ نظم و برنامه‌ریزی باشد.";
    } else if (same && a.code === "A") {
      text +=
        "از نظر تمایل به معاشرت و برقراری روابط صمیمانه، نمرات این دو نفر به هم نزدیک است.";
    } else if (same && a.code === "I") {
      text +=
        "به نظر می‌رسد هر دو نفر در برخورد با مسائل، هم به جنبه‌های عاطفی و هم به جنبه‌های عملی آن توجه دارند.";
    } else if (same && a.code === "Q2") {
      text +=
        "می‌توان گفت هر دو نفر ضمن تمایل به مشورت با دیگران، تا حدودی استقلال عمل خود را نیز حفظ می‌کنند.";
    } else if (same && a.code === "L") {
      text += "از نظر میزان اعتماد بین‌فردی، نمرات زوجین به یکدیگر نزدیک است.";
    } else if (x === y) {
      text +=
        "نمرهٔ یکسان زوجین در این مقیاس حاکی از تشابه آنان در زمینهٔ " +
        topic +
        " است.";
    } else {
      text +=
        "از لحاظ " + topic + " تفاوت زیادی بین نمرات زوجین مشاهده نمی‌شود.";
    }
    paragraphs.push(prefix + text);
  }
  return { reportDate, names: first.name + " و " + second.name, paragraphs };
}

// Keep names and narrative in data inputs, outside executable Typst markup.
const layout = `
// Draw one background for the entire preview: plainSvg stacks page fills at y=0.
#set page(fill: none, paper: "a4", margin: (x: 22mm, y: 23mm),
  footer: context align(center, text(size: 9pt, fill: rgb("56635f"), counter(page).display("1"))))
#set text(font: "Estedad", lang: "fa", dir: rtl, size: 12pt, fill: rgb("202826"))
#set par(justify: true, leading: .85em, spacing: 1.15em)
#let data = json(bytes(sys.inputs.report))
#align(left)[#text(size: 10pt, fill: rgb("465953"))[تاریخ: #text(dir: ltr, data.reportDate)]]
#align(center)[#text(size: 15pt, weight: "bold", fill: rgb("17574f"))[گزارش آزمون شخصیت کتل]]
#line(length: 100%, stroke: .65pt + rgb("63978a"))
#strong[همکار گرامی] \\
با سلام و احترام \\
نتایج آزمون 16PF #data.names به شرح زیر خدمتتان ارائه می‌شود.
#for (index, item) in data.paragraphs.enumerate() {
  if index == 8 and not data.at("individual", default: false) { pagebreak() }
  block(breakable: false, width: 100%)[#item]
  v(8pt)
}
#align(left, block(breakable: false)[
  #align(center)[#strong[سمیه یوسفی] \\
  کارشناس ارشد روان‌سنجی]
])
`;
export async function makeReport(report: ReturnType<typeof describePair>) {
  const fonts = await Promise.all(
    ["Regular", "Bold"].map(async (weight) =>
      Buffer.from(
        await Bun.file(
          import.meta.dir + "/fonts/Estedad-" + weight + ".ttf",
        ).arrayBuffer(),
      ),
    ),
  );
  const compiler = NodeCompiler.create({ fontArgs: [{ fontBlobs: fonts }] });
  const compiled = compiler.compile({
    mainFileContent: layout,
    inputs: { report: JSON.stringify(report) },
  });
  const doc = compiled.result;
  if (!doc) throw Error("compile");
  return {
    pdf: compiler.pdf(doc).toString("base64"),
    preview: compiler.plainSvg(doc),
  };
}

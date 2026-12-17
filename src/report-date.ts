import { isValidJalaaliDate } from "jalaali-js";

export function todayInTehran() {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", {
    timeZone: "Asia/Tehran", year: "numeric", month: "numeric", day: "numeric",
  }).formatToParts(new Date());
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

export function printDate({ year, month, day }: ReturnType<typeof todayInTehran>) {
  if (!isValidJalaaliDate(year, month, day)) throw Error("Invalid Persian date");
  return [year, month, day].map(n => n.toLocaleString("fa-IR", {
    useGrouping: false, minimumIntegerDigits: 2,
  })).join("/");
}

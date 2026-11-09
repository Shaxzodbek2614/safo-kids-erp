// All dates are Tashkent dates, whatever time zone the server runs in.
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" });

export const todayIso = () => fmt.format(new Date());

export const TODAY = todayIso();
export const THIS_YEAR = Number(TODAY.slice(0, 4));
export const THIS_MONTH = Number(TODAY.slice(5, 7));

/** Today plus the previous weekdays, newest first. */
export function recentDays(count: number, today = TODAY): string[] {
  const days = [today];
  for (let t = Date.parse(today) - 86_400_000; days.length < count; t -= 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

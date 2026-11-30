export function validTimeZone(value: string) {
  try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return Boolean(value); } catch { return false; }
}

export function localDate(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function localDayBounds(now: Date, timeZone: string) {
  if (!validTimeZone(timeZone)) throw new Error("Invalid timezone.");
  const date = localDate(now, timeZone);
  const next = new Date(`${date}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  const tomorrow = next.toISOString().slice(0, 10);
  const boundary = (target: string) => {
    let low = now.getTime() - 48 * 3600000, high = now.getTime() + 48 * 3600000;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (localDate(new Date(mid), timeZone) < target) low = mid + 1; else high = mid;
    }
    return new Date(low);
  };
  return { date, start: boundary(date), end: boundary(tomorrow) };
}

export function localTaskDate(date: string, timeZone: string) {
  const target = Date.parse(`${date}T17:00:00Z`);
  let value = target;
  const formatter = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = formatter.formatToParts(new Date(value));
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)!.value;
    const wall = Date.parse(`${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}Z`);
    if (wall === target) return new Date(value).toISOString();
    value += target - wall;
  }
  throw new Error("This time does not exist in your timezone.");
}

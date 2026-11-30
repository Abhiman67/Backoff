import { expect, it } from "vitest";
import { localDayBounds, localTaskDate } from "./time-zone";
it("uses student midnight in Kolkata, including a UTC date rollover", () => {
  const day = localDayBounds(new Date("2026-11-27T20:00:00Z"), "Asia/Kolkata");
  expect(day.date).toBe("2026-11-28");
  expect(day.start.toISOString()).toBe("2026-11-27T18:30:00.000Z");
  expect(day.end.toISOString()).toBe("2026-11-28T18:30:00.000Z");
  expect(localTaskDate(day.date, "Asia/Kolkata")).toBe("2026-11-28T11:30:00.000Z");
});
it.each([["2026-03-08T16:00:00Z", 23], ["2026-11-01T16:00:00Z", 25]])("handles New York DST on %s", (instant, hours) => {
  const day = localDayBounds(new Date(instant), "America/New_York");
  expect((day.end.getTime() - day.start.getTime()) / 3600000).toBe(hours);
});
it("resolves extreme timezones and rejects invalid zones", () => {
  expect(localTaskDate("2026-11-27", "Pacific/Kiritimati")).toBe("2026-11-27T03:00:00.000Z");
  expect(() => localDayBounds(new Date(), "Not/AZone")).toThrow();
});

import { describe, expect, it } from "vitest";
import { customJobEndTime, customJobEndInput, isValidCustomJobDuration } from "./customJobDuration";

// Local dates exercise the same timezone-aware calculations used by the browser.
const local = (date: string) => new Date(date).toISOString();

describe("Custom Job durations in half working days", () => {
  it("accepts positive half days and an unset estimate, but not quarter days, zero or invalid numbers", () => {
    for (const days of [null, undefined, 0.5, 1, 1.5, 2, 100.5]) expect(isValidCustomJobDuration(days)).toBe(true);
    for (const days of [0, -0.5, 0.25, 1.2, NaN, Infinity]) expect(isValidCustomJobDuration(days)).toBe(false);
  });
  it.each([[0.5, "12:00"], [1, "16:00"], [1.5, "12:00"], [2, "16:00"]])(
    "schedules %s days using eight working hours per day",
    (days, clock) => {
      expect(customJobEndTime(local("2026-11-23T08:00:00"), Number(days)))
        .toBe(local(`2026-11-${Number(days) <= 1 ? "23" : "24"}T${clock}:00`));
    },
  );
  it("continues longer jobs on weekdays without moving an explicitly chosen weekend start", () => {
    expect(customJobEndTime(local("2026-11-27T08:00:00"), 1.5)).toBe(local("2026-11-30T12:00:00"));
    expect(customJobEndTime(local("2026-11-28T08:00:00"), 1.5)).toBe(local("2026-11-30T12:00:00"));
    expect(customJobEndTime(local("2026-11-23T08:00:00"), 6)).toBe(local("2026-11-30T16:00:00"));
  });
  it("retains the chosen start clock for explicit Move and the legacy fallback for jobs without estimates", () => {
    expect(customJobEndTime(local("2026-11-23T10:30:00"), 1.5)).toBe(local("2026-11-24T14:30:00"));
    expect(customJobEndTime(local("2026-11-23T08:00:00"), null)).toBe(local("2026-11-23T09:00:00"));
  });
  it("never fabricates dates for undated forms and rejects invalid scheduling values", () => {
    expect(customJobEndInput("", 1.5)).toBeNull();
    expect(customJobEndInput("2026-11-23T08:00", null)).toBeNull();
    expect(customJobEndInput("2026-11-23T08:00", 0.25)).toBeNull();
    expect(customJobEndInput("2026-11-23T08:00", 1.5)).toBe("2026-11-24T12:00");
    expect(() => customJobEndTime("invalid", 1)).toThrow("start");
    expect(() => customJobEndTime(local("2026-11-23T08:00:00"), 0.25)).toThrow("0.5-day");
  });
});

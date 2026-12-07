/** Planned days are independent of dates: one day is eight working hours. */
export function isValidCustomJobDuration(days: number | null | undefined): boolean {
  return days == null || (Number.isFinite(days) && days >= 0.5 && Number.isSafeInteger(days * 2));
}

export function customJobDurationLabel(days: number): string {
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** Keep the chosen start time; continue additional workdays after nights/weekends. */
export function customJobEndTime(start: string, days?: number | null): string {
  const end = new Date(start);
  if (!Number.isFinite(end.getTime())) throw new Error("Enter a valid start time.");
  if (!isValidCustomJobDuration(days)) throw new Error("Duration must be in positive 0.5-day increments.");
  // Preserve existing jobs' one-hour scheduling default when no estimate exists.
  if (days == null) return new Date(end.getTime() + 60 * 60_000).toISOString();
  let remaining = Math.ceil(days) - 1;
  // A weekend start is allowed when explicitly chosen; subsequent days are weekdays.
  while (remaining > 0 && (end.getDay() === 0 || end.getDay() === 6)) {
    end.setDate(end.getDate() + 1);
    if (end.getDay() !== 0 && end.getDay() !== 6) remaining--;
  }
  end.setDate(end.getDate() + Math.floor(remaining / 5) * 7);
  remaining %= 5;
  while (remaining > 0) {
    end.setDate(end.getDate() + 1);
    if (end.getDay() !== 0 && end.getDay() !== 6) remaining--;
  }
  end.setHours(end.getHours() + (days - (Math.ceil(days) - 1)) * 8);
  if (!Number.isFinite(end.getTime())) throw new Error("This duration is too large to schedule.");
  return end.toISOString();
}

/** Used only for the read-only calculated end input, never to fabricate backlog dates. */
export function customJobEndInput(start: string, days?: number | null): string | null {
  if (!start || days == null || !isValidCustomJobDuration(days)) return null;
  try {
    const end = new Date(customJobEndTime(new Date(start).toISOString(), days));
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
  } catch { return null; }
}

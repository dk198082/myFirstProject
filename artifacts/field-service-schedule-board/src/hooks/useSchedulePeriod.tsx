import { createContext, useContext, useState, type ReactNode } from "react";

export type ScheduleView = "week" | "month" | "tech";

export function startOfWeekISO(date: Date): string {
  const monday = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

export function startOfMonthISO(date: Date): string {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), 1)).toISOString().slice(0, 10);
}

export function addDaysISO(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addMonthsISO(iso: string, months: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
    .toISOString().slice(0, 10);
}

const SchedulePeriodContext = createContext<{
  view: ScheduleView;
  start: string;
  setView: (view: ScheduleView) => void;
  setStart: (start: string) => void;
} | null>(null);

export function SchedulePeriodProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<ScheduleView>("week");
  const [start, setStart] = useState(() => startOfWeekISO(new Date()));
  return (
    <SchedulePeriodContext.Provider value={{ view, start, setView, setStart }}>
      {children}
    </SchedulePeriodContext.Provider>
  );
}

export function useSchedulePeriod() {
  const period = useContext(SchedulePeriodContext);
  if (!period) throw new Error("SchedulePeriodProvider is required.");
  return period;
}

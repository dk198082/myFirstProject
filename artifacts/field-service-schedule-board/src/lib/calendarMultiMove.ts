import { isUnassignedKey, containsBooking, BOOKING_INTO_UNASSIGNED_MESSAGE } from "./unassignedLanes";
import { customJobRegionId } from "./unscheduledCustomJobs";
import { customJobEndTime } from "./customJobDuration";

export type CalendarMoveItem = {
  key: string;
  kind: "booking" | "block" | "potential";
  id: string | number;
  technicianId: string;
  label: string;
  start: string | null;
  end: string | null;
  durationDays?: number | null;
};

export type PlannedCalendarMove = CalendarMoveItem & {
  newStart: string;
  newEnd: string;
  newTechnicianId: string;
  changed: boolean;
};

type Booking = {
  booking_id?: string | null;
  work_order_number?: string | null;
  start_time?: string | null;
  end_time?: string | null;
};
type LocalEntry = {
  id: number;
  technician_id: string;
  start_time: string | null;
  end_time: string | null;
};

export function hasMoveDates(item: CalendarMoveItem): item is CalendarMoveItem & { start: string; end: string } {
  return !!item.start && !!item.end && Number.isFinite(Date.parse(item.start)) && Date.parse(item.end) > Date.parse(item.start);
}

export function defaultUnscheduledStart(day: string): string {
  return new Date(`${day}T08:00:00`).toISOString();
}

/** One logical item per booking/block, even when it spans many visible cells. */
export function calendarMoveItems(
  regions: ReadonlyArray<{ technicians: ReadonlyArray<{ technician_id: string; jobs: ReadonlyArray<Booking> }> }>,
  blocks: ReadonlyArray<LocalEntry & { title?: string | null; block_type: string; duration_days?: number | null }>,
  potentials: ReadonlyArray<LocalEntry & { customer_name?: string | null; duration_days?: number | null }>,
): CalendarMoveItem[] {
  const items = new Map<string, CalendarMoveItem>();
  const add = (item: CalendarMoveItem) => {
    if (hasMoveDates(item) || (item.kind !== "booking" && customJobRegionId(item.technicianId))) {
      items.set(item.key, item);
    }
  };
  for (const region of regions) for (const tech of region.technicians) for (const job of tech.jobs) {
    if (job.booking_id && job.start_time && job.end_time) add({
      key: `job:${job.booking_id}`, kind: "booking", id: job.booking_id,
      technicianId: tech.technician_id, label: job.work_order_number ?? "Scheduled job",
      start: job.start_time, end: job.end_time,
    });
  }
  for (const block of blocks) add({
    key: `block:${block.id}`, kind: "block", id: block.id, technicianId: block.technician_id,
    label: block.title || (block.block_type === "pto" ? "PTO" : block.block_type === "drive_time" ? "Travel time" : "Custom block"),
    start: customJobRegionId(block.technician_id) ? null : block.start_time,
    end: customJobRegionId(block.technician_id) ? null : block.end_time,
    ...(block.duration_days != null ? { durationDays: block.duration_days } : {}),
  });
  for (const job of potentials) add({
    key: `ph:${job.id}`, kind: "potential", id: job.id, technicianId: job.technician_id,
    label: job.customer_name || "Potential job", start: job.start_time, end: job.end_time,
    ...(job.duration_days != null ? { durationDays: job.duration_days } : {}),
  });
  return [...items.values()];
}

export function planCalendarMove(
  items: ReadonlyArray<CalendarMoveItem>,
  technicianId: string,
  newEarliestStart: string,
): PlannedCalendarMove[] {
  if (!items.length) throw new Error("Select at least one calendar item.");
  if (!technicianId) throw new Error("Select a destination technician.");
  if (isUnassignedKey(technicianId) && containsBooking(items)) throw new Error(BOOKING_INTO_UNASSIGNED_MESSAGE);
  const target = Date.parse(newEarliestStart);
  if (!Number.isFinite(target)) throw new Error("Enter a valid destination date and time.");
  const unique = [...new Map(items.map(item => [item.key, item])).values()];
  if (unique.some(item => !hasMoveDates(item) && !(item.kind !== "booking" && customJobRegionId(item.technicianId)))) {
    throw new Error("Each selected item needs valid start and end times.");
  }
  const dated = unique.filter(hasMoveDates);
  const delta = dated.length ? target - Math.min(...dated.map(item => Date.parse(item.start))) : 0;
  return unique.map(item => ({
    ...item,
    // Dated items preserve their interval and spacing; undated jobs use their
    // independent planned duration at the chosen destination start.
    newStart: new Date(hasMoveDates(item) ? Date.parse(item.start) + delta : target).toISOString(),
    newEnd: hasMoveDates(item) ? new Date(Date.parse(item.end) + delta).toISOString() : customJobEndTime(new Date(target).toISOString(), item.durationDays),
    newTechnicianId: technicianId,
    changed: !hasMoveDates(item) || delta !== 0 || technicianId !== item.technicianId,
  }));
}

/** Anchor the dragged visible day, not necessarily the first day of its booking. */
export function earliestStartForDrop(
  items: ReadonlyArray<CalendarMoveItem>,
  draggedDay: string,
  targetDay: string,
): string {
  const delta = Date.parse(`${targetDay}T00:00:00Z`) - Date.parse(`${draggedDay}T00:00:00Z`);
  const dated = items.filter(hasMoveDates);
  if (!dated.length) return defaultUnscheduledStart(targetDay);
  const earliest = Math.min(...dated.map(item => Date.parse(item.start)));
  return new Date(earliest + delta).toISOString();
}

export function calendarMoveConflicts(
  plan: ReadonlyArray<PlannedCalendarMove>,
  existing: ReadonlyArray<CalendarMoveItem>,
): string[] {
  const selectedKeys = new Set(plan.map(item => item.key));
  const targets = [
    ...existing.filter(item => !selectedKeys.has(item.key)),
    ...plan.map(item => ({ ...item, start: item.newStart, end: item.newEnd, technicianId: item.newTechnicianId })),
  ];
  // Pending queue entries are not resource utilization: never flag overlaps there.
  return plan.filter(item => !isUnassignedKey(item.newTechnicianId) && targets.some(other =>
    other.key !== item.key &&
    other.technicianId === item.newTechnicianId &&
    !!other.start && !!other.end &&
    Date.parse(other.start) < Date.parse(item.newEnd) &&
    Date.parse(other.end) > Date.parse(item.newStart),
  )).map(item => item.label);
}

/** Never roll back or retry successful CRM writes when a different item fails. */
export async function executeCalendarMove(
  plan: ReadonlyArray<PlannedCalendarMove>,
  write: (item: PlannedCalendarMove) => Promise<{ mirror_synced?: boolean } | void>,
  progress?: (completed: number) => void,
) {
  const succeeded: PlannedCalendarMove[] = [];
  const failed: Array<{ item: PlannedCalendarMove; error: string }> = [];
  const pendingMirror: string[] = [];
  for (const item of plan) {
    try {
      if (item.changed) {
        const result = await write(item);
        if (result?.mirror_synced === false) pendingMirror.push(item.label);
      }
      succeeded.push(item);
    } catch (error) {
      failed.push({ item, error: error instanceof Error ? error.message : "Move failed" });
    }
    progress?.(succeeded.length + failed.length);
  }
  return { succeeded, failed, pendingMirror };
}

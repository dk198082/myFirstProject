import {
  getWbScheduleBoard,
  listWbScheduleBlocks,
  listWbPlaceholderJobs,
  saveWbBooking,
  updateWbScheduleBlock,
  updateWbPlaceholderJob,
} from "@workspace/api-client-react";
import {
  calendarMoveItems, calendarMoveConflicts,
  type PlannedCalendarMove,
} from "./calendarMultiMove";
import { isUnassignedKey } from "./unassignedLanes";

export async function saveCalendarMove(item: PlannedCalendarMove) {
  const data = {
    technician_id: item.newTechnicianId,
    start_time: item.newStart,
    end_time: item.newEnd,
  };
  if (item.kind === "booking") return saveWbBooking(String(item.id), data);
  // Saved chip colours are preserved: color_index is omitted, never reset.
  if (item.kind === "block") await updateWbScheduleBlock(Number(item.id), data);
  else await updateWbPlaceholderJob(Number(item.id), data);
  return undefined;
}

/** Check the actual destination range, including technicians/dates off screen. */
export async function checkCalendarMoveConflicts(plan: PlannedCalendarMove[]) {
  // A queue is unallocated demand, not a technician whose availability must be
  // fetched. Avoid unnecessary off-screen CRM reads for queue-only moves.
  if (plan.every(item => isUnassignedKey(item.newTechnicianId))) return [];
  const min = Math.min(...plan.map(item => Date.parse(item.newStart)));
  const max = Math.max(...plan.map(item => Date.parse(item.newEnd)));
  const start = new Date(min).toISOString().slice(0, 10);
  const end = new Date(max).toISOString().slice(0, 10);
  const [blocks, potentials] = await Promise.all([
    listWbScheduleBlocks({ start_date: start, end_date: end }),
    listWbPlaceholderJobs({ start_date: start, end_date: end }),
  ]);
  const regions = [];
  // The stacked endpoint covers 182 days beginning on Monday. Advance by
  // exactly that interval so longer selections still receive full coverage.
  const cursor = new Date(`${start}T00:00:00Z`);
  cursor.setUTCDate(cursor.getUTCDate() - (cursor.getUTCDay() + 6) % 7);
  do {
    const data = await getWbScheduleBoard({
      start: cursor.toISOString().slice(0, 10), view: "stacked", groupBy: "tech-region",
    });
    regions.push(...data.regions);
    cursor.setUTCDate(cursor.getUTCDate() + 182);
  } while (cursor.getTime() < max);
  return calendarMoveConflicts(plan, calendarMoveItems(regions, blocks, potentials));
}

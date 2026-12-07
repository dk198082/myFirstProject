import { z } from "zod";

// Local scheduling assignments can name either a real resource or a regional
// queue. Queue keys are never passed to Dynamics as resource identifiers.
const UNASSIGNED_PREFIX = "unassigned:";
export const UNSCHEDULED_CUSTOM_PREFIX = `${UNASSIGNED_PREFIX}custom:`;
const TERRITORY_UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const REGIONAL_QUEUE_KEY = new RegExp(`^${UNASSIGNED_PREFIX}(${TERRITORY_UUID})$`);
const UNSCHEDULED_CUSTOM_KEY = new RegExp(`^${UNSCHEDULED_CUSTOM_PREFIX}(${TERRITORY_UUID})$`);

export function isUnassignedKey(key: string): boolean {
  return /^unassigned/i.test(key);
}

export function unassignedRegionId(key: string): string | null {
  return REGIONAL_QUEUE_KEY.exec(key)?.[1] ?? null;
}

export function unscheduledCustomRegionId(key: string): string | null {
  return UNSCHEDULED_CUSTOM_KEY.exec(key)?.[1] ?? null;
}

export const localScheduleAssignmentSchema = z.string().min(1).refine(
  key => !isUnassignedKey(key) || unassignedRegionId(key) !== null,
  { message: `A regional Unassigned lane must use ${UNASSIGNED_PREFIX}<territory UUID>.` },
);

export const scheduleBlockAssignmentSchema = z.union([
  localScheduleAssignmentSchema,
  z.string().regex(UNSCHEDULED_CUSTOM_KEY),
]);

export const bookingResourceSchema = z.string().min(1).refine(
  key => !isUnassignedKey(key),
  { message: "Dynamics bookings require a real technician. Only Potential Jobs and local blocks can be moved to Unassigned." },
);

import type { ScheduleBlock } from "@workspace/api-client-react";
import { regionIdFromUnassignedKey } from "./unassignedLanes";

const PREFIX = "unassigned:custom:";
const REGION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type CustomJobRegion = { id: string; name: string };
export type DatedScheduleBlock = ScheduleBlock & { start_time: string; end_time: string };

export function isDatedScheduleBlock(block: ScheduleBlock): block is DatedScheduleBlock {
  return !!block.start_time && !!block.end_time && !customJobRegionId(block.technician_id);
}

export function customJobRegions(
  regions: ReadonlyArray<{ regionid_id: string; region: string }>,
): CustomJobRegion[] {
  const byId = new Map<string, CustomJobRegion>();
  for (const region of regions) {
    const id = region.regionid_id.toLowerCase();
    if (REGION_UUID.test(id)) byId.set(id, { id, name: region.region });
  }
  return [...byId.values()];
}

export function customJobAssignment(regionId: string): string {
  return `${PREFIX}${regionId}`;
}

export function customJobRegionId(assignment: string): string | null {
  if (!assignment.startsWith(PREFIX)) return null;
  const id = assignment.slice(PREFIX.length);
  return REGION_UUID.test(id) ? id : null;
}

export function visibleCustomJobs(blocks: readonly ScheduleBlock[], selectedRegions: ReadonlySet<string> | null) {
  const selected = selectedRegions === null ? null : new Set([...selectedRegions].map(id => id.toLowerCase()));
  return blocks.flatMap(block => {
    const regionId = customJobRegionId(block.technician_id);
    if (block.block_type !== "custom" || !regionId || (selected && !selected.has(regionId))) return [];
    return [{ block, regionId }];
  });
}

/** Plan the whole drop before saving anything; never convert other entry types. */
export function planUnscheduleCustomBlocks(
  blocks: readonly (ScheduleBlock & { potentialJobId?: number })[],
  regions: ReadonlyArray<{ regionid_id: string; technicians: ReadonlyArray<{ technician_id: string }> }>,
) {
  if (!blocks.length) throw new Error("Drag a Custom block from the calendar.");
  if (blocks.some(block => block.block_type !== "custom")) {
    throw new Error("Only Custom blocks can be moved into Unscheduled Custom Jobs. PTO and travel-time blocks must stay on the calendar.");
  }
  return [...new Map(blocks.map(block => [`${block.potentialJobId !== undefined ? "ph" : "block"}:${block.id}`, block])).values()].map(block => {
    const queuedRegion = customJobRegionId(block.technician_id) ?? regionIdFromUnassignedKey(block.technician_id);
    const matches = queuedRegion ? [queuedRegion] : [...new Set(regions
      .filter(region => region.technicians.some(tech => tech.technician_id === block.technician_id))
      .map(region => region.regionid_id.toLowerCase()))];
    if (matches.length !== 1 || !REGION_UUID.test(matches[0])) {
      throw new Error(`The region for "${block.title || "Custom block"}" could not be determined. Refresh the calendar and try again.`);
    }
    const assignment = customJobAssignment(matches[0]);
    return {
      id: block.id,
      ...(block.potentialJobId !== undefined ? { potentialJobId: block.potentialJobId } : {}),
      changed: assignment !== block.technician_id || block.start_time !== null || block.end_time !== null,
      // Omit all other fields so customer details, colour, notes and the
      // optional technician are retained by the existing PATCH endpoint.
      data: { technician_id: assignment, start_time: null, end_time: null },
    };
  });
}

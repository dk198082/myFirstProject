/**
 * Regional Unassigned lanes.
 *
 * Local entries (schedule blocks, Potential Jobs) use `technician_id` as an
 * ASSIGNMENT KEY: a real resource UUID means assigned, while the reserved
 * `unassigned:<territory UUID>` key parks the entry in that region's queue.
 * Queue keys are never Dynamics resources: keep them out of bookings,
 * write-backs, exports, utilization and reports.
 */
export const UNASSIGNED_PREFIX = "unassigned:";
export const UNASSIGNED_LANE_NAME = "Unassigned";

export function unassignedKey(regionId: string): string {
  return `${UNASSIGNED_PREFIX}${regionId.trim().toLowerCase()}`;
}

export function isUnassignedKey(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(UNASSIGNED_PREFIX) && id.length > UNASSIGNED_PREFIX.length;
}

export function regionIdFromUnassignedKey(id: string | null | undefined): string | null {
  return isUnassignedKey(id) ? (id as string).slice(UNASSIGNED_PREFIX.length) : null;
}

/** Literal region label (R1, R2, ...) used on lane labels and picker options. */
export function regionBadgeLabel(regionName: string | null | undefined): string {
  return (regionName ?? "").trim().toLocaleUpperCase() || "R?";
}

export type UnassignedLaneRow = {
  technician_id: string;
  resource_name: string;
  user_email: null;
  jobs: never[];
};

export function unassignedLaneRow(regionId: string): UnassignedLaneRow {
  return { technician_id: unassignedKey(regionId), resource_name: UNASSIGNED_LANE_NAME, user_email: null, jobs: [] };
}

type RegionLike<T> = { regionid_id: string; region: string; technicians: T[] };

/** Append the region's Unassigned lane after its real technicians (render only). */
export function withUnassignedLanes<T, R extends RegionLike<T>>(regions: ReadonlyArray<R>): Array<R & { technicians: Array<T | UnassignedLaneRow> }> {
  return regions.map(region => ({
    ...region,
    technicians: [...region.technicians.filter(t => !isUnassignedKey((t as { technician_id?: string }).technician_id)), unassignedLaneRow(region.regionid_id)],
  }));
}

/** Combined view: every region, Unassigned lane only. */
export function unassignedOnlyRegions<T, R extends RegionLike<T>>(regions: ReadonlyArray<R>): Array<R & { technicians: UnassignedLaneRow[] }> {
  const seen = new Set<string>();
  return regions.filter(region => {
    if (seen.has(region.regionid_id)) return false;
    seen.add(region.regionid_id);
    return true;
  }).map(region => ({ ...region, technicians: [unassignedLaneRow(region.regionid_id)] }));
}

/** Synthetic display-only parent id for the All Unassigned card. Never an assignment key. */
export const ALL_UNASSIGNED_GROUP_ID = "__all-unassigned__";

export type AggregatedQueueRow = UnassignedLaneRow & { queue_region_id: string; queue_region_name: string };

/**
 * All Unassigned view: ONE synthetic card titled "Unassigned" holding one
 * swimlane per real region. Each row keeps the canonical
 * `unassigned:<territory UUID>` key plus the real region name/ID, so palettes
 * and create/edit defaults use the actual region, never the parent card.
 */
export function aggregatedUnassignedGroup(
  regions: ReadonlyArray<{ regionid_id: string; region: string }>,
): { regionid_id: string; region: string; company: null; technicians: AggregatedQueueRow[] } {
  const seen = new Set<string>();
  const technicians: AggregatedQueueRow[] = [];
  for (const region of regions) {
    const id = region.regionid_id?.trim().toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    technicians.push({
      ...unassignedLaneRow(region.regionid_id),
      resource_name: `${regionBadgeLabel(region.region)} Unassigned`,
      queue_region_id: region.regionid_id,
      queue_region_name: region.region,
    });
  }
  return { regionid_id: ALL_UNASSIGNED_GROUP_ID, region: UNASSIGNED_LANE_NAME, company: null, technicians };
}

/** Real region name for a rendered lane (aggregate rows carry their own). */
export function laneRegionName(row: unknown, fallback: string): string {
  const name = (row as { queue_region_name?: unknown } | null)?.queue_region_name;
  return typeof name === "string" && name ? name : fallback;
}

/** Explicit regional destination options for pickers (never eligible technicians). */
export function unassignedDestinations(
  regions: ReadonlyArray<{ regionid_id: string; region: string }>,
): Array<{ id: string; name: string; region: string }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; name: string; region: string }> = [];
  for (const region of regions) {
    if (!region.regionid_id || seen.has(region.regionid_id)) continue;
    seen.add(region.regionid_id);
    out.push({ id: unassignedKey(region.regionid_id), name: `${UNASSIGNED_LANE_NAME} (${regionBadgeLabel(region.region)})`, region: region.region });
  }
  return out;
}

export function containsBooking(items: ReadonlyArray<{ kind: string }>): boolean {
  return items.some(item => item.kind === "booking");
}

export const BOOKING_INTO_UNASSIGNED_MESSAGE =
  "Scheduled Dynamics jobs cannot be moved into an Unassigned lane. Only Potential Jobs and custom blocks can wait in a regional queue.";

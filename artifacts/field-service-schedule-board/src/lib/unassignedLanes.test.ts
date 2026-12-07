import { describe, expect, it } from "vitest";
import {
  unassignedKey, isUnassignedKey, regionIdFromUnassignedKey, withUnassignedLanes,
  unassignedOnlyRegions, unassignedDestinations, containsBooking, regionBadgeLabel,
  aggregatedUnassignedGroup, laneRegionName, ALL_UNASSIGNED_GROUP_ID,
} from "./unassignedLanes";
import { planCalendarMove, calendarMoveConflicts, type CalendarMoveItem } from "./calendarMultiMove";

const regions = [
  { regionid_id: "t-1", region: "R1", technicians: [{ technician_id: "a", resource_name: "Ann", user_email: "a@x", jobs: [] }] },
  { regionid_id: "t-2", region: "r2", technicians: [] },
];

describe("unassigned lane keys", () => {
  it("round-trips keys", () => {
    expect(unassignedKey("t-1")).toBe("unassigned:t-1");
    expect(isUnassignedKey("unassigned:t-1")).toBe(true);
    expect(isUnassignedKey("unassigned:")).toBe(false);
    expect(isUnassignedKey("a")).toBe(false);
    expect(isUnassignedKey(null)).toBe(false);
    expect(regionIdFromUnassignedKey("unassigned:t-2")).toBe("t-2");
    expect(regionIdFromUnassignedKey("a")).toBeNull();
    expect(regionBadgeLabel(" r2 ")).toBe("R2");
  });

  it("appends a lane at the bottom of each region without touching real rows", () => {
    const out = withUnassignedLanes(regions);
    expect(out[0].technicians.map(t => t.technician_id)).toEqual(["a", "unassigned:t-1"]);
    expect(out[1].technicians).toEqual([{ technician_id: "unassigned:t-2", resource_name: "Unassigned", user_email: null, jobs: [] }]);
    expect(regions[0].technicians).toHaveLength(1);
    expect(withUnassignedLanes(out)[0].technicians).toHaveLength(2);
  });

  it("builds the combined view and destinations", () => {
    expect(unassignedOnlyRegions([...regions, regions[0]]).map(r => r.technicians[0].technician_id)).toEqual(["unassigned:t-1", "unassigned:t-2"]);
    expect(unassignedDestinations(regions)).toEqual([
      { id: "unassigned:t-1", name: "Unassigned (R1)", region: "R1" },
      { id: "unassigned:t-2", name: "Unassigned (R2)", region: "r2" },
    ]);
  });
});

const item = (key: string, kind: CalendarMoveItem["kind"], start: string, end: string, technicianId = "a"): CalendarMoveItem =>
  ({ key, kind, id: key, technicianId, label: key, start, end });

describe("queue moves", () => {
  it("blocks bookings from entering a queue", () => {
    const items = [item("job:1", "booking", "2026-01-05T08:00:00Z", "2026-01-05T10:00:00Z"), item("ph:1", "potential", "2026-01-05T11:00:00Z", "2026-01-05T12:00:00Z")];
    expect(containsBooking(items)).toBe(true);
    expect(() => planCalendarMove(items, "unassigned:t-1", "2026-01-06T08:00:00Z")).toThrow(/Unassigned/);
  });

  it("preserves spacing and skips overlap warnings inside queues", () => {
    const items = [item("ph:1", "potential", "2026-01-05T08:00:00Z", "2026-01-05T10:00:00Z"), item("block:2", "block", "2026-01-05T11:00:00Z", "2026-01-05T12:00:00Z")];
    const plan = planCalendarMove(items, "unassigned:t-1", "2026-01-06T09:00:00Z");
    expect(plan.map(p => [p.newStart, p.newEnd])).toEqual([
      ["2026-01-06T09:00:00.000Z", "2026-01-06T11:00:00.000Z"],
      ["2026-01-06T12:00:00.000Z", "2026-01-06T13:00:00.000Z"],
    ]);
    const existing = [item("ph:9", "potential", "2026-01-06T09:00:00Z", "2026-01-06T17:00:00Z", "unassigned:t-1")];
    expect(calendarMoveConflicts(plan, existing)).toEqual([]);
  });
});

describe("no real roster pollution", () => {
  it("normalizes territory UUIDs to lowercase", () => {
    expect(unassignedKey(" ABC-DEF ")).toBe("unassigned:abc-def");
  });

  it("keeps real technician counts and capacity separate from lanes", () => {
    const lanes = withUnassignedLanes(regions);
    const real = lanes.flatMap(r => r.technicians).filter(t => !isUnassignedKey(t.technician_id));
    expect(real.map(t => t.technician_id)).toEqual(["a"]);
    const capacity = new Map([["a", 2400]]);
    expect(real.reduce((s, t) => s + (capacity.get(t.technician_id) ?? 2400), 0)).toBe(2400);
  });

  it("combined view ignores technician filters and lists every region", () => {
    const all = unassignedOnlyRegions(regions);
    expect(all.flatMap(r => r.technicians).every(t => isUnassignedKey(t.technician_id))).toBe(true);
    expect(all.map(r => r.region)).toEqual(["R1", "r2"]);
  });

  it("allows mixed-kind local groups but rejects any booking in a mixed group", () => {
    const local = [item("block:1", "block", "2026-01-05T08:00:00Z", "2026-01-05T09:00:00Z"), item("ph:2", "potential", "2026-01-07T08:00:00Z", "2026-01-07T09:30:00Z")];
    const plan = planCalendarMove(local, "unassigned:t-2", "2026-01-12T08:00:00Z");
    expect(plan[1].newStart).toBe("2026-01-14T08:00:00.000Z");
    expect(plan[1].newEnd).toBe("2026-01-14T09:30:00.000Z");
    const mixed = [...local, item("job:9", "booking", "2026-01-06T08:00:00Z", "2026-01-06T09:00:00Z")];
    expect(() => planCalendarMove(mixed, "unassigned:t-2", "2026-01-12T08:00:00Z")).toThrow();
    expect(() => planCalendarMove(mixed, "b", "2026-01-12T08:00:00Z")).not.toThrow();
  });
});

describe("All Unassigned aggregate card", () => {
  it("is one synthetic Unassigned parent with one lane per real region", () => {
    const g = aggregatedUnassignedGroup([...regions, { ...regions[0], regionid_id: "T-1" }]);
    expect(g.regionid_id).toBe(ALL_UNASSIGNED_GROUP_ID);
    expect(g.region).toBe("Unassigned");
    expect(g.technicians.map(t => t.technician_id)).toEqual(["unassigned:t-1", "unassigned:t-2"]);
    expect(g.technicians.map(t => [t.queue_region_id, t.queue_region_name, t.resource_name])).toEqual([
      ["t-1", "R1", "R1 Unassigned"], ["t-2", "r2", "R2 Unassigned"],
    ]);
    expect(g.technicians.some(t => t.technician_id.includes(ALL_UNASSIGNED_GROUP_ID))).toBe(false);
  });
  it("resolves the real region for palettes and dialogs, not the parent", () => {
    const g = aggregatedUnassignedGroup(regions);
    expect(g.technicians.map(t => laneRegionName(t, g.region))).toEqual(["R1", "r2"]);
    expect(laneRegionName(regions[0].technicians[0], "R1")).toBe("R1");
  });
});

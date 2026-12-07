import { describe, expect, it } from "vitest";
import type { ScheduleBlock } from "@workspace/api-client-react";
import { customJobAssignment, customJobRegions, visibleCustomJobs, planUnscheduleCustomBlocks } from "./unscheduledCustomJobs";

const r1 = "01aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const r2 = "02bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function block(id: number, assignment: string, type: ScheduleBlock["block_type"] = "custom", date = "2026-11-24"): ScheduleBlock {
  return {
    id, technician_id: assignment, block_type: type,
    start_time: `${date}T08:00:00Z`, end_time: `${date}T17:00:00Z`, created_at: `${date}T07:00:00Z`,
  };
}

describe("Unscheduled Custom Jobs region filtering", () => {
  const jobs = [
    block(1, customJobAssignment(r1)),
    block(2, customJobAssignment(r2), "custom", "2027-03-12"),
    block(3, `unassigned:${r1}`),
    block(4, "technician"),
    block(5, customJobAssignment(r1), "pto"),
  ];
  const ids = (selection: Set<string> | null) => visibleCustomJobs(jobs, selection).map(job => job.block.id);

  it("shows only unscheduled custom entries, across all dates", () => {
    expect(ids(null)).toEqual([1, 2]);
  });

  it("uses the same selected territory IDs as the top filter, including None", () => {
    expect(ids(new Set([r2.toUpperCase()]))).toEqual([2]);
    expect(ids(new Set([r1]))).toEqual([1]);
    expect(ids(new Set())).toEqual([]);
  });

  it("does not offer synthetic or duplicate regions", () => {
    expect(customJobRegions([
      { regionid_id: "__all-unassigned__", region: "Unassigned" },
      { regionid_id: r1, region: "R1" },
      { regionid_id: r1.toUpperCase(), region: "R1" },
      { regionid_id: r2, region: "R2" },
    ])).toEqual([{ id: r1, name: "R1" }, { id: r2, name: "R2" }]);
  });
});

describe("returning Custom blocks to the undated backlog", () => {
  const regions = [
    { regionid_id: r1, technicians: [{ technician_id: "tech-1" }] },
    { regionid_id: r2, technicians: [{ technician_id: "tech-2" }] },
  ];

  it("removes both timestamps and retains the source technician's region", () => {
    const source = { ...block(1, "tech-1"), customer_name: "Keep customer", notes: "Keep notes", color_index: 3 };
    expect(planUnscheduleCustomBlocks([source], regions)).toEqual([{
      id: 1, changed: true,
      data: { technician_id: customJobAssignment(r1), start_time: null, end_time: null },
    }]);
    expect(source.technician_id).toBe("tech-1");
    expect(source.customer_name).toBe("Keep customer");
    expect(source.start_time).not.toBeNull();
  });

  it("uses a dated Unassigned lane's own region, without needing a matching technician", () => {
    expect(planUnscheduleCustomBlocks([block(2, `unassigned:${r2}`)], [])[0].data)
      .toEqual({ technician_id: customJobAssignment(r2), start_time: null, end_time: null });
  });

  it("keeps each region and deduplicates multi-day chips in a group", () => {
    const first = block(1, "tech-1");
    const plan = planUnscheduleCustomBlocks([first, block(2, "tech-2"), first], regions);
    expect(plan.map(item => item.id)).toEqual([1, 2]);
    expect(plan.map(item => item.data.technician_id)).toEqual([customJobAssignment(r1), customJobAssignment(r2)]);
  });

  it("does not fabricate dates or save again when a job is already undated", () => {
    expect(planUnscheduleCustomBlocks([{ ...block(1, customJobAssignment(r1)), start_time: null, end_time: null }], [])[0].changed).toBe(false);
  });

  it("rejects PTO, travel time and unknown or ambiguous regions before saving any block", () => {
    for (const type of ["pto", "drive_time"] as const) {
      expect(() => planUnscheduleCustomBlocks([block(1, "tech-1"), block(2, "tech-2", type)], regions)).toThrow("Only Custom blocks");
    }
    expect(() => planUnscheduleCustomBlocks([block(1, "missing-tech")], regions)).toThrow("region");
    expect(() => planUnscheduleCustomBlocks([block(1, "tech-1")], [...regions, { regionid_id: r2, technicians: [{ technician_id: "tech-1" }] }])).toThrow("region");
  });
});

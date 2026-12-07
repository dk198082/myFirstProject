import { describe, expect, it, vi } from "vitest";
import {
  calendarMoveItems, planCalendarMove, earliestStartForDrop,
  calendarMoveConflicts, executeCalendarMove, type CalendarMoveItem,
} from "./calendarMultiMove";

const one: CalendarMoveItem = {
  key: "job:a", kind: "booking", id: "a", technicianId: "tech-1",
  label: "Scheduled A", start: "2026-11-30T08:00:00Z", end: "2026-11-30T10:00:00Z",
};
const two: CalendarMoveItem = {
  key: "block:1", kind: "block", id: 1, technicianId: "tech-2",
  label: "Training", start: "2026-12-01T09:00:00Z", end: "2026-12-02T12:30:00Z",
};
const potential: CalendarMoveItem = {
  ...one, key: "ph:1", id: 1, kind: "potential", label: "Potential",
};

describe("calendar group-move planning", () => {
  it("schedules undated Potential Jobs as Potential Jobs using their half-day duration", async () => {
    const items = calendarMoveItems([], [], [{
      id: 99, technician_id: "unassigned:custom:11111111-1111-4111-8111-111111111111",
      start_time: null, end_time: null, duration_days: 1.5, customer_name: "New potential",
    }]);
    const start = new Date("2026-11-23T08:00:00").toISOString();
    const plan = planCalendarMove(items, "tech-1", start);
    expect(plan[0]).toMatchObject({ key: "ph:99", kind: "potential", id: 99, newStart: start, newEnd: new Date("2026-11-24T12:00:00").toISOString() });
    const save = vi.fn().mockResolvedValue(undefined);
    const result = await executeCalendarMove(plan, save);
    expect(save).toHaveBeenCalledWith(plan[0]);
    expect(result.succeeded.map(item => item.key)).toEqual(["ph:99"]);
  });
  it("uses each undated job's planned half-day duration for drag and explicit Move", () => {
    const assignment = "unassigned:custom:11111111-1111-4111-8111-111111111111";
    const items = calendarMoveItems([], [
      { id: 11, technician_id: assignment, block_type: "custom", start_time: null, end_time: null, duration_days: 0.5 },
      { id: 12, technician_id: assignment, block_type: "custom", start_time: null, end_time: null, duration_days: 1.5 },
    ], []);
    const dragStart = earliestStartForDrop(items, "2026-11-23", "2026-11-23");
    const dragged = planCalendarMove(items, "tech-3", dragStart);
    expect(dragged.map(item => item.newEnd)).toEqual([
      new Date("2026-11-23T12:00:00").toISOString(), new Date("2026-11-24T12:00:00").toISOString(),
    ]);
    const moved = planCalendarMove(items, "tech-3", new Date("2026-11-23T10:00:00").toISOString());
    expect(moved.map(item => item.newEnd)).toEqual([
      new Date("2026-11-23T14:00:00").toISOString(), new Date("2026-11-24T14:00:00").toISOString(),
    ]);
  });
  it("schedules undated backlog jobs while retaining the spacing of dated calendar items", () => {
    const assignment = "unassigned:custom:11111111-1111-4111-8111-111111111111";
    const blocks = [{
      id: 81, technician_id: assignment, block_type: "custom", title: "Backlog job",
      start_time: null, end_time: null,
    }, {
      id: 82, technician_id: assignment, block_type: "custom", title: "Second backlog job",
      start_time: null, end_time: null,
    }];
    const items = [...calendarMoveItems([], blocks, []), one];
    expect(items.map(item => item.key)).toEqual(["block:81", "block:82", "job:a"]);
    const start = earliestStartForDrop(items, "2026-12-01", "2027-01-04");
    const plan = planCalendarMove(items, "target-tech", start);
    expect(plan.map(item => [item.id, item.newStart, item.newEnd])).toEqual([
      [81, "2027-01-03T08:00:00.000Z", "2027-01-03T09:00:00.000Z"],
      [82, "2027-01-03T08:00:00.000Z", "2027-01-03T09:00:00.000Z"],
      ["a", "2027-01-03T08:00:00.000Z", "2027-01-03T10:00:00.000Z"],
    ]);
    expect(plan.every(item => item.newTechnicianId === "target-tech" && item.changed)).toBe(true);
    const queuedPlan = planCalendarMove(items.filter(item => item.kind === "block"), "unassigned:22222222-2222-4222-8222-222222222222", start);
    expect(queuedPlan).toHaveLength(2);
  });

  it("anchors an entirely undated group on the dropped day, not a fake source date", () => {
    const items = calendarMoveItems([], [31, 32].map(id => ({
      id, technician_id: "unassigned:custom:11111111-1111-4111-8111-111111111111",
      block_type: "custom", start_time: null, end_time: null,
    })), []);
    expect(items).toHaveLength(2);
    expect(items.every(item => item.start === null && item.end === null)).toBe(true);
    const start = earliestStartForDrop(items, "2026-01-01", "2027-04-05");
    expect(start).toBe(new Date("2027-04-05T08:00:00").toISOString());
    const plan = planCalendarMove(items, "tech-9", start);
    expect(plan.every(item => item.newStart === start && Date.parse(item.newEnd) - Date.parse(item.newStart) === 3600000)).toBe(true);
  });
  it("preserves duration and relative spacing across months for mixed item types", () => {
    const plan = planCalendarMove([two, one, potential], "tech-3", "2027-01-04T11:15:00Z");
    const first = plan.find(item => item.key === one.key)!;
    const second = plan.find(item => item.key === two.key)!;
    expect(first.newStart).toBe("2027-01-04T11:15:00.000Z");
    expect(first.newEnd).toBe("2027-01-04T13:15:00.000Z");
    expect(second.newStart).toBe("2027-01-05T12:15:00.000Z");
    expect(second.newEnd).toBe("2027-01-06T15:45:00.000Z");
    expect(plan.every(item => item.newTechnicianId === "tech-3")).toBe(true);
    expect(Date.parse(second.newStart) - Date.parse(first.newStart))
      .toBe(Date.parse(two.start) - Date.parse(one.start));
  });

  it("deduplicates spanning items and keeps identical numeric ids from different types distinct", () => {
    const items = calendarMoveItems([
      { technicians: [{ technician_id: "tech-1", jobs: [
        { booking_id: "a", work_order_number: "A", start_time: one.start, end_time: one.end },
        { booking_id: "a", work_order_number: "A", start_time: one.start, end_time: one.end },
      ] }] },
    ], [{ id: 1, technician_id: "tech-2", block_type: "custom", start_time: two.start, end_time: two.end }],
    [{ id: 1, technician_id: "tech-1", start_time: one.start, end_time: one.end }]);
    expect(items.map(item => item.key)).toEqual(["job:a", "block:1", "ph:1"]);
    expect(planCalendarMove([one, one], "tech-3", one.start)).toHaveLength(1);
  });

  it("anchors a group drop to the dragged visible day, including continuation chips", () => {
    expect(earliestStartForDrop([one, two], "2026-12-02", "2026-12-09"))
      .toBe("2026-12-07T08:00:00.000Z");
    expect(earliestStartForDrop([one, two], "2026-12-02", "2026-11-25"))
      .toBe("2026-11-23T08:00:00.000Z");
  });

  it("recognizes no-ops by exact instant and technician, not date-string spelling", () => {
    expect(planCalendarMove([one], one.technicianId, "2026-11-30T03:00:00-05:00")[0].changed).toBe(false);
    expect(planCalendarMove([one], "other", one.start)[0].changed).toBe(true);
  });

  it("rejects missing destinations, invalid timestamps, and nonpositive durations", () => {
    expect(() => planCalendarMove([], "a", one.start)).toThrow();
    expect(() => planCalendarMove([one], "", one.start)).toThrow();
    expect(() => planCalendarMove([one], "a", "invalid")).toThrow();
    expect(() => planCalendarMove([{ ...one, end: one.start }], "a", one.start)).toThrow();
  });

  it("does not allow selecting entries with missing or invalid booking times", () => {
    expect(calendarMoveItems([{ technicians: [{ technician_id: "a", jobs: [
      { booking_id: "bad", start_time: "bad", end_time: one.end },
      { booking_id: "missing", start_time: null, end_time: null },
    ] }] }], [], [])).toEqual([]);
  });
});

describe("calendar group-move conflicts", () => {
  it("excludes the original positions of the moving items", () => {
    const plan = planCalendarMove([one], one.technicianId, one.start);
    expect(calendarMoveConflicts(plan, [one])).toEqual([]);
  });
  it("detects conflicts between selected items merged onto one technician", () => {
    const plan = planCalendarMove([one, potential], "destination", one.start);
    expect(calendarMoveConflicts(plan, [])).toEqual(["Scheduled A", "Potential"]);
  });
  it("detects existing target work, but not touching endpoints or other technicians", () => {
    const plan = planCalendarMove([one], "destination", one.start);
    const target = { ...two, technicianId: "destination", start: "2026-11-30T09:00:00Z", end: "2026-11-30T11:00:00Z" };
    expect(calendarMoveConflicts(plan, [target])).toEqual(["Scheduled A"]);
    expect(calendarMoveConflicts(plan, [{ ...target, start: one.end }])).toEqual([]);
    expect(calendarMoveConflicts(plan, [{ ...target, technicianId: "other" }])).toEqual([]);
  });
});

describe("calendar group-move execution", () => {
  it("continues after an individual failure and reports exactly which items succeeded", async () => {
    const plan = planCalendarMove([one, two, potential], "target", one.start);
    const write = vi.fn(async (item) => {
      if (item.kind === "block") throw new Error("Permission denied");
      return { mirror_synced: false };
    });
    const progress = vi.fn();
    const result = await executeCalendarMove(plan, write, progress);
    expect(write).toHaveBeenCalledTimes(3);
    expect(result.succeeded.map(item => item.key)).toEqual(["job:a", "ph:1"]);
    expect(result.failed.map(({ item, error }) => [item.key, error])).toEqual([["block:1", "Permission denied"]]);
    expect(result.pendingMirror).toEqual(["Scheduled A", "Potential"]);
    expect(progress.mock.calls.map(call => call[0])).toEqual([1, 2, 3]);
  });
  it("does not resend unchanged records or count pending mirrors as failed saves", async () => {
    const plan = planCalendarMove([one], one.technicianId, one.start);
    const write = vi.fn();
    const result = await executeCalendarMove(plan, write);
    expect(write).not.toHaveBeenCalled();
    expect(result.succeeded).toHaveLength(1);
    expect(result.failed).toEqual([]);
  });
});

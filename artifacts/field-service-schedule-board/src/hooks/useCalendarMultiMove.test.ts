import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarMoveItem } from "@/lib/calendarMultiMove";

// A small hook-state harness tests the controller's event routing without a
// browser, a signed-in session, or writes to any real schedule.
const harness = vi.hoisted(() => ({
  cells: [] as unknown[],
  cursor: 0,
  conflicts: vi.fn(),
  save: vi.fn(),
  toast: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("react", () => ({
  useState: (initial: unknown) => {
    const index = harness.cursor++;
    if (!(index in harness.cells)) harness.cells[index] = initial;
    return [harness.cells[index], (next: unknown) => {
      harness.cells[index] = typeof next === "function" ? next(harness.cells[index]) : next;
    }];
  },
  useRef: (initial: unknown) => {
    const index = harness.cursor++;
    if (!(index in harness.cells)) harness.cells[index] = { current: initial };
    return harness.cells[index];
  },
  useMemo: (factory: () => unknown) => factory(),
  useEffect: () => {},
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: harness.invalidate }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/lib/calendarMultiMoveApi", () => ({
  checkCalendarMoveConflicts: harness.conflicts,
  saveCalendarMove: harness.save,
}));
vi.mock("@workspace/api-client-react", () => ({
  getGetWbScheduleBoardQueryKey: () => ["board"],
  getListWbWorkOrdersQueryKey: () => ["orders"],
  getGetWbResourceUtilizationQueryKey: () => ["utilization"],
  getGetWbUnscheduledJobsQueryKey: () => ["unscheduled"],
  getListWbScheduleBlocksQueryKey: () => ["blocks"],
  getListWbPlaceholderJobsQueryKey: () => ["potential"],
}));

import { useCalendarMultiMove } from "./useCalendarMultiMove";

const items: CalendarMoveItem[] = [
  { key: "block:1", id: 1, kind: "block", label: "First", technicianId: "old",
    start: "2026-11-16T08:00:00Z", end: "2026-11-16T10:00:00Z" },
  { key: "potential:2", id: 2, kind: "potential", label: "Second", technicianId: "old",
    start: "2026-11-17T09:00:00Z", end: "2026-11-17T12:00:00Z" },
];
function render() {
  harness.cursor = 0;
  return useCalendarMultiMove({
    items, isEditor: true, userId: "test", rangeStart: "2026-11-16",
    onBookingSaved: vi.fn(),
  });
}
function selectAndDrag() {
  const click = { ctrlKey: true, metaKey: false, stopPropagation() {}, preventDefault() {} };
  const controller = render().controller;
  for (const item of items) {
    controller.click(item.key, click as Parameters<typeof controller.click>[1]);
  }
  const selected = render();
  selected.controller.beginDrag(items[0].key, "2026-11-16");
  return selected;
}
async function settle() {
  // Each individual asynchronous save adds a microtask; no timers are needed.
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
beforeEach(() => {
  vi.useFakeTimers();
  harness.cells = [];
  harness.cursor = 0;
  vi.clearAllMocks();
  harness.conflicts.mockResolvedValue([]);
  harness.save.mockResolvedValue(undefined);
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe("multi-selection drag versus explicit Move", () => {
  it("saves a group drop directly without opening a dialog and keeps spacing", async () => {
    expect(selectAndDrag().drop("new", "2026-11-18")).toBe(true);
    expect(render().dialog).toBeNull();
    expect(render().busy).toBe(true);
    await settle();
    expect(harness.save).toHaveBeenCalledTimes(2);
    expect(harness.save.mock.calls[0][0]).toMatchObject({
      newTechnicianId: "new", newStart: "2026-11-18T08:00:00.000Z", newEnd: "2026-11-18T10:00:00.000Z",
    });
    expect(harness.save.mock.calls[1][0]).toMatchObject({
      newStart: "2026-11-19T09:00:00.000Z", newEnd: "2026-11-19T12:00:00.000Z",
    });
    expect(render().dialog).toBeNull();
    expect(render().selectedItems).toHaveLength(0);
    expect(render().busy).toBe(false);
    expect(harness.invalidate).toHaveBeenCalled();
  });

  it("opens a dialog only through the explicit Move action", () => {
    selectAndDrag();
    render().open();
    expect(render().dialog).toEqual({ technicianId: "old", start: items[0].start });
    expect(harness.save).not.toHaveBeenCalled();
  });

  it("saves drag moves without looking up overlaps or showing warnings", async () => {
    harness.conflicts.mockResolvedValue(["Existing work"]);
    selectAndDrag().drop("new", "2026-11-18");
    await settle();
    expect(harness.conflicts).not.toHaveBeenCalled();
    expect(harness.save).toHaveBeenCalledTimes(2);
    expect(render().dialog).toBeNull();
    expect(render().selectedItems).toHaveLength(0);
    expect(render().errors).toEqual([]);
  });

  it("keeps only failed entries selected at their intended retry destination", async () => {
    harness.save.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Save failed"));
    selectAndDrag().drop("new", "2026-11-18");
    await settle();
    expect(render().dialog).toBeNull();
    expect(render().selectedItems.map(item => item.key)).toEqual([items[1].key]);
    expect(render().errors.join(" ")).toContain("Save failed");
    render().open();
    expect(render().dialog).toEqual({ technicianId: "new", start: "2026-11-19T09:00:00.000Z" });
  });

  it("saves dialog moves without overlap confirmation, even if availability is unavailable", async () => {
    harness.conflicts.mockRejectedValue(new Error("Unavailable"));
    selectAndDrag();
    render().open();
    expect(render().dialog).not.toBeNull();
    await render().move("new", "2026-11-18T08:00:00Z");
    await settle();
    expect(harness.conflicts).not.toHaveBeenCalled();
    expect(harness.save).toHaveBeenCalledTimes(2);
    expect(render().dialog).toBeNull();
    expect(render().selectedItems).toHaveLength(0);
    expect(render().errors).toEqual([]);
  });
});

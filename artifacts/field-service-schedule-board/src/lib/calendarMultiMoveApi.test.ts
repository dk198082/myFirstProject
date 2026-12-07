import { beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
  getWbScheduleBoard: vi.fn(), listWbScheduleBlocks: vi.fn(), listWbPlaceholderJobs: vi.fn(),
  saveWbBooking: vi.fn(), updateWbScheduleBlock: vi.fn(), updateWbPlaceholderJob: vi.fn(),
}));
vi.mock("@workspace/api-client-react", () => api);
import { saveCalendarMove, checkCalendarMoveConflicts } from "./calendarMultiMoveApi";
import { planCalendarMove, type CalendarMoveItem } from "./calendarMultiMove";
const item: CalendarMoveItem = {
  key: "job:test", kind: "booking", id: "test", technicianId: "old", label: "Test",
  start: "2026-11-13T08:00:00Z", end: "2026-11-13T10:00:00Z",
};
beforeEach(() => {
  vi.resetAllMocks();
  api.getWbScheduleBoard.mockResolvedValue({ regions: [] });
  api.listWbScheduleBlocks.mockResolvedValue([]);
  api.listWbPlaceholderJobs.mockResolvedValue([]);
});
describe("calendar move API wiring", () => {
  it("uses each existing protected write endpoint with only assignment and timestamps, preserving saved colours", async () => {
    for (const kind of ["booking", "block", "potential"] as const) {
      const plan = planCalendarMove([{ ...item, kind, id: kind === "booking" ? "test" : 12 }], "new", "2027-03-01T08:00:00Z");
      await saveCalendarMove(plan[0]);
    }
    const payload = { technician_id: "new", start_time: "2027-03-01T08:00:00.000Z", end_time: "2027-03-01T10:00:00.000Z" };
    expect(api.saveWbBooking).toHaveBeenCalledWith("test", payload);
    // color_index is never sent on moves, so saved chip colours persist.
    expect(api.updateWbScheduleBlock).toHaveBeenCalledWith(12, payload);
    expect(api.updateWbPlaceholderJob).toHaveBeenCalledWith(12, payload);
  });
  it("checks off-screen destination data, not the currently displayed week", async () => {
    const plan = planCalendarMove([item], "new", "2027-03-01T08:00:00Z");
    api.listWbScheduleBlocks.mockResolvedValue([{
      id: 77, technician_id: "new", block_type: "custom", title: "Training",
      start_time: "2027-03-01T09:00:00Z", end_time: "2027-03-01T11:00:00Z",
    }]);
    expect(await checkCalendarMoveConflicts(plan)).toEqual(["Test"]);
    expect(api.getWbScheduleBoard).toHaveBeenCalledWith({ start: "2027-03-01", view: "stacked", groupBy: "tech-region" });
    expect(api.listWbScheduleBlocks).toHaveBeenCalledWith({ start_date: "2027-03-01", end_date: "2027-03-01" });
  });
  it("checks every destination window when the group spans more than 26 weeks", async () => {
    const plan = planCalendarMove([item, { ...item, key: "job:later", id: "later", start: "2027-06-14T08:00:00Z", end: "2027-06-14T10:00:00Z" }], "new", item.start);
    await checkCalendarMoveConflicts(plan);
    expect(api.getWbScheduleBoard.mock.calls.map(call => call[0].start)).toEqual(["2026-11-09", "2027-05-10"]);
  });
  it("does not request technician availability for regional queues", async () => {
    const local = { ...item, key: "block:4", id: 4, kind: "block" as const };
    const plan = planCalendarMove([local], "unassigned:11111111-1111-4111-8111-111111111111", item.start);
    expect(await checkCalendarMoveConflicts(plan)).toEqual([]);
    expect(api.getWbScheduleBoard).not.toHaveBeenCalled();
    expect(api.listWbScheduleBlocks).not.toHaveBeenCalled();
    expect(api.listWbPlaceholderJobs).not.toHaveBeenCalled();
  });
  it("fails closed before writing when destination conflict checks fail", async () => {
    api.getWbScheduleBoard.mockRejectedValue(new Error("Destination unavailable"));
    await expect(checkCalendarMoveConflicts(planCalendarMove([item], "new", item.start))).rejects.toThrow("Destination unavailable");
    expect(api.saveWbBooking).not.toHaveBeenCalled();
    expect(api.updateWbScheduleBlock).not.toHaveBeenCalled();
  });
});

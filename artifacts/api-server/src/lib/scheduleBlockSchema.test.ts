import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn().mockResolvedValue({ rows: [] }) }));
vi.mock("./localDb", () => ({ localPool: { query: mocks.query } }));
import { ensureUndatedScheduleBlocks } from "./scheduleBlockSchema";

describe("undated scheduling storage", () => {
  it("relaxes timestamp columns and clears dates only for backlog custom jobs", async () => {
    await ensureUndatedScheduleBlocks();
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.query.mock.calls[0][0]).toContain("ALTER COLUMN start_time DROP NOT NULL");
    expect(mocks.query.mock.calls[0][0]).toContain("ALTER COLUMN end_time DROP NOT NULL");
    expect(mocks.query.mock.calls[1][0]).toContain("WHERE technician_id LIKE 'unassigned:custom:%'");
    expect(mocks.query.mock.calls[1][0]).toContain("SET start_time = NULL, end_time = NULL");
  });
});

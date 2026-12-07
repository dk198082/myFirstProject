import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), warn: vi.fn() }));
vi.mock("./crmDb.js", () => ({
  getCrmPool: () => ({ query: mocks.query }),
  isCrmConfigured: () => true,
}));

const row = {
  id: 42, technician_id: "unassigned:custom:11111111-1111-4111-8111-111111111111",
  block_type: "custom", title: "Example custom job", start_time: null, end_time: null,
  notes: null, color_index: null, created_at: "2026-11-25T00:00:00Z",
  service_location_id: "location-42", customer_name: "Example Customer", city: "Austin", state: "TX",
  status: "Have Purchase Order", preferred_technician_id: "33333333-3333-4333-8333-333333333333",
  duration_days: 1.5,
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.query.mockResolvedValue({ rows: [] });
});

describe("custom job details in the CRM mirror", () => {
  it("mirrors undated Potential Job details, duration and conversion identity", async () => {
    const { mirrorPlaceholderJobUpsert } = await import("./crmMirror");
    await mirrorPlaceholderJobUpsert({ warn: mocks.warn }, { ...row, title: "Potential job", source_schedule_block_id: 7 });
    expect(mocks.query.mock.calls[0][0]).toContain("ALTER TABLE crm.placeholder_jobs");
    expect(mocks.query.mock.calls[0][0]).toContain("ALTER COLUMN start_time DROP NOT NULL");
    expect(mocks.query.mock.calls[1][0]).toContain("INSERT INTO crm.placeholder_jobs");
    expect(mocks.query.mock.calls[1][1].slice(-3)).toEqual([row.preferred_technician_id, 1.5, 7]);
    expect(mocks.query.mock.calls[1][1].slice(8, 10)).toEqual([null, null]);
    expect(mocks.warn).not.toHaveBeenCalled();
  });
  it("mirrors details and explicit clears, preserving details when scheduling", async () => {
    const { mirrorScheduleBlockUpsert } = await import("./crmMirror");
    await mirrorScheduleBlockUpsert({ warn: mocks.warn }, row);
    expect(mocks.query.mock.calls[0][0]).toContain("ADD COLUMN IF NOT EXISTS preferred_technician_id text");
    expect(mocks.query.mock.calls[1][1].slice(-7)).toEqual([
      "location-42", "Example Customer", "Austin", "TX", "Have Purchase Order", row.preferred_technician_id, 1.5,
    ]);
    await mirrorScheduleBlockUpsert({ warn: mocks.warn }, {
      ...row, technician_id: row.preferred_technician_id, start_time: "2026-11-26T08:00:00Z", end_time: "2026-11-26T09:00:00Z",
    });
    expect(mocks.query.mock.calls[2][1].slice(-7)).toEqual(mocks.query.mock.calls[1][1].slice(-7));
    await mirrorScheduleBlockUpsert({ warn: mocks.warn }, {
      ...row, service_location_id: null, customer_name: null, city: null, state: null, status: null, preferred_technician_id: null, duration_days: null,
    });
    expect(mocks.query.mock.calls[3][1].slice(-7)).toEqual([null, null, null, null, null, null, null]);
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it("logs an optional mirror outage and retries schema preparation on the next write", async () => {
    const { mirrorScheduleBlockUpsert } = await import("./crmMirror");
    mocks.query.mockRejectedValueOnce(new Error("CRM temporarily unavailable"));
    await expect(mirrorScheduleBlockUpsert({ warn: mocks.warn }, row)).resolves.toBeUndefined();
    expect(mocks.warn).toHaveBeenCalledTimes(1);
    await mirrorScheduleBlockUpsert({ warn: mocks.warn }, row);
    expect(mocks.query).toHaveBeenCalledTimes(3);
    expect(mocks.query.mock.calls[1][0]).toContain("ALTER TABLE crm.schedule_blocks");
    expect(mocks.query.mock.calls[2][0]).toContain("INSERT INTO crm.schedule_blocks");
  });
});

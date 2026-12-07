/**
 * Integration tests for role-gated write routes in writeback.ts.
 *
 * Strategy
 * --------
 * • lib/auth.js is *partially* mocked: only the MSAL helpers are stubbed.
 *   requireRole (and requireLogin) come through the spread of the real module,
 *   so removing or miswiring requireRole on a route will cause these tests to
 *   fail immediately.
 * • lib/localDb.js, lib/crmDb.js, lib/crmMirror.js, and lib/dataverse.js are
 *   fully mocked so no real database or Azure connections are needed.
 * • Two session-seed helpers let each test choose a viewer-role or editor-role
 *   session independently of the auth login flow.
 *
 * Covered route (representative write operation):
 *   POST /wb/schedule-blocks — create a schedule block
 *   DELETE /wb/schedule-blocks/:id — delete a schedule block
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express, { type Request, type Response, type NextFunction } from "express";
import session from "express-session";
import request from "supertest";
import type { SessionUser } from "../lib/auth.js";

// ---------------------------------------------------------------------------
// Hoisted mock factories
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  isAuthConfigured: vi.fn(() => true),
  getMsalClient: vi.fn(),
  localQuery: vi.fn(),
  isCrmConfigured: vi.fn(() => false),
  isCrmUnavailableError: vi.fn(() => false),
  isDataverseConfigured: vi.fn(() => false),
  crmQuery: vi.fn(),
  patchBooking: vi.fn(),
  createBooking: vi.fn(),
  mirrorSavedBooking: vi.fn().mockResolvedValue(undefined),
  refreshCrmIngestion: vi.fn().mockResolvedValue(undefined),
}));

/**
 * Partially mock lib/auth.js:
 *   - Keep requireRole and requireLogin as their real implementations.
 *   - Stub isAuthConfigured and getMsalClient (never call Azure in tests).
 *   - Spread the rest (REDIRECT_URI, LOGIN_SCOPES, LOGOUT_URL, …) from the
 *     actual module so the router can still import them.
 */
vi.mock("../lib/auth.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/auth.js")>();
  return {
    ...actual,
    isAuthConfigured: mocks.isAuthConfigured,
    getMsalClient: mocks.getMsalClient,
    // requireRole and requireLogin come through the spread — real code.
  };
});

vi.mock("../lib/localDb.js", () => ({
  localPool: { query: mocks.localQuery },
}));

vi.mock("../lib/crmDb.js", () => ({
  getCrmPool: () => ({ query: mocks.crmQuery }),
  isCrmConfigured: mocks.isCrmConfigured,
  isCrmUnavailableError: mocks.isCrmUnavailableError,
}));

vi.mock("../lib/crmMirror.js", () => ({
  mirrorScheduleBlockUpsert: vi.fn().mockResolvedValue(undefined),
  mirrorScheduleBlockDelete: vi.fn().mockResolvedValue(undefined),
  mirrorPlaceholderJobUpsert: vi.fn().mockResolvedValue(undefined),
  mirrorPlaceholderJobDelete: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/dataverse.js", () => ({
  isDataverseConfigured: mocks.isDataverseConfigured,
  patchBooking: mocks.patchBooking,
  createBooking: mocks.createBooking,
  fetchWorkOrdersByName: vi.fn(),
  fetchBookingsForWorkOrders: vi.fn(),
}));

vi.mock("../lib/crmIngestion.js", () => ({
  mirrorSavedBooking: mocks.mirrorSavedBooking,
  refreshCrmIngestion: mocks.refreshCrmIngestion,
}));

// Import the real writebackRouter AFTER mocks are registered.
// eslint-disable-next-line import/first
import writebackRouter from "./writeback.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Silent req.log stub (pino-http normally attaches this). */
const silentLog = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  trace: () => {},
  fatal: () => {},
  child: () => silentLog,
};

/**
 * Build a minimal Express app with:
 *   - In-memory session store (no DB)
 *   - /__test/seed-viewer  → session.user with role "viewer"
 *   - /__test/seed-editor  → session.user with role "editor"
 *   - The real writebackRouter mounted at /api (where the server mounts it)
 */
function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(
    session({ secret: "test-secret", resave: false, saveUninitialized: false }),
  );
  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as unknown as Record<string, unknown>).log = silentLog;
    next();
  });

  app.get("/__test/seed-viewer", (req: Request, res: Response) => {
    req.session.user = {
      entraOid: "oid-viewer",
      email: "viewer@example.com",
      displayName: "Viewer User",
      role: "viewer",
    } satisfies SessionUser;
    req.session.save(() => res.json({ ok: true }));
  });

  app.get("/__test/seed-editor", (req: Request, res: Response) => {
    req.session.user = {
      entraOid: "oid-editor",
      email: "editor@example.com",
      displayName: "Editor User",
      role: "editor",
    } satisfies SessionUser;
    req.session.save(() => res.json({ ok: true }));
  });

  // The writeback router is mounted at the root in the main router (no /api prefix),
  // but all its routes start with /wb. Mount directly so /wb/* routes are reachable.
  app.use(writebackRouter);
  return app;
}

/** Minimal valid body for POST /wb/schedule-blocks. */
const validScheduleBlockBody = {
  technician_id: "tech-abc",
  block_type: "pto",
  start_time: "2026-07-31T08:00:00.000Z",
  end_time: "2026-07-31T17:00:00.000Z",
};

describe("undated Potential Job lifecycle", () => {
  const region = "11111111-1111-4111-8111-111111111111";
  const key = `unassigned:custom:${region}`;
  const details = { customer_name: "Potential customer", city: "Austin", state: "TX", notes: "Keep these notes", color_index: 3, duration_days: 1.5 };
  const row = { id: 99, technician_id: key, title: "Potential job", ...details, start_time: null, end_time: null, status: "Have Purchase Order", created_at: "2026-11-25T00:00:00Z" };
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.localQuery.mockResolvedValue({ rows: [row] });
    mocks.crmQuery.mockResolvedValue({ rows: [{ territoryid: region }] });
  });

  it("creates a genuine Potential Job without dates and retains its estimate", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor");
    const result = await agent.post("/wb/placeholder-jobs").send({ technician_id: key, title: "Potential job", ...details }).expect(201);
    expect(result.body).toMatchObject(row);
    const [sql, values] = mocks.localQuery.mock.calls[0];
    expect(sql).toContain("INSERT INTO placeholder_jobs");
    expect(sql).toContain("duration_days");
    expect(values[7]).toBeNull();
    expect(values[8]).toBeNull();
    expect(values.at(-1)).toBe(1.5);
  });

  it("returns backlog Potential Jobs independently of the current calendar dates", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer");
    const result = await agent.get("/wb/placeholder-jobs").query({ scope: "unscheduled-custom", start_date: "2099-01-01", end_date: "2099-01-02" }).expect(200);
    expect(result.body[0]).toMatchObject(row);
    expect(mocks.localQuery.mock.calls[0][0]).toContain("technician_id LIKE 'unassigned:custom:%'");
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([]);
  });

  it("keeps the same Potential Job id while scheduling and returning to the backlog", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor");
    await agent.patch("/wb/placeholder-jobs/99").send({ technician_id: "tech-1", start_time: "2026-11-25T08:00:00Z", end_time: "2026-11-26T12:00:00Z" }).expect(200);
    await agent.patch("/wb/placeholder-jobs/99").send({ technician_id: key, start_time: null, end_time: null }).expect(200);
    for (const [sql, values] of mocks.localQuery.mock.calls) {
      expect(sql).toContain("UPDATE placeholder_jobs");
      expect(sql).not.toContain("INSERT");
      expect(sql).toContain("duration_days = CASE");
      expect(sql).toContain("ELSE NULL END");
      expect(values.at(-1)).toBe(99);
    }
  });

  it("clears an estimate explicitly but does not erase it on an unrelated edit", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor");
    await agent.patch("/wb/placeholder-jobs/99").send({ notes: "New notes" }).expect(200);
    expect(mocks.localQuery.mock.calls[0][0]).toContain("ELSE duration_days END");
    await agent.patch("/wb/placeholder-jobs/99").send({ duration_days: null }).expect(200);
    expect(mocks.localQuery.mock.calls[1][0]).toContain("duration_days =");
    expect(mocks.localQuery.mock.calls[1][1]).toEqual([null, 99]);
  });

  it("makes timestamps authoritative when creating a dated Potential Job", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor");
    await agent.post("/wb/placeholder-jobs").send({
      technician_id: "tech-1", title: "Calendar-created job", duration_days: 9,
      start_time: "2026-11-25T08:00:00Z", end_time: "2026-11-25T12:00:00Z",
    }).expect(201);
    expect(mocks.localQuery.mock.calls[0][1].at(-1)).toBeNull();
  });

  it("rejects missing calendar dates and invalid half-day estimates", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor");
    await agent.post("/wb/placeholder-jobs").send({ technician_id: "tech-1", title: "Needs dates" }).expect(400);
    for (const duration_days of [0, -0.5, 0.25, 1.25]) {
      await agent.post("/wb/placeholder-jobs").send({ technician_id: key, title: "Invalid", duration_days }).expect(400);
      await agent.patch("/wb/placeholder-jobs/99").send({ duration_days }).expect(400);
    }
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });

  it("converts legacy Custom Blocks atomically and returns the same converted job on retries", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor");
    const first = await agent.post("/wb/schedule-blocks/42/to-potential-job").send({}).expect(200);
    const again = await agent.post("/wb/schedule-blocks/42/to-potential-job").send({}).expect(200);
    expect(first.body.id).toBe(99);
    expect(again.body.id).toBe(99);
    expect(mocks.localQuery.mock.calls[0][0]).toContain("WITH source AS");
    expect(mocks.localQuery.mock.calls[0][0]).toContain("block_type = 'custom'");
    expect(mocks.localQuery.mock.calls[0][0]).toContain("source_schedule_block_id = $1");
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([42, null]);
  });

  it("never permits viewers to create, edit, or convert Potential Jobs", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer");
    await agent.post("/wb/placeholder-jobs").send({ technician_id: key, title: "No" }).expect(403);
    await agent.patch("/wb/placeholder-jobs/99").send({ notes: "No" }).expect(403);
    await agent.post("/wb/schedule-blocks/42/to-potential-job").send({}).expect(403);
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });
});

describe("regional Unassigned queues", () => {
  const regionId = "11111111-1111-4111-8111-111111111111";
  const queue = `unassigned:${regionId}`;
  const times = {
    start_time: "2026-07-31T08:00:00.000Z",
    end_time: "2026-07-31T17:00:00.000Z",
  };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.crmQuery.mockResolvedValue({ rows: [{ territoryid: regionId }] });
    mocks.localQuery.mockResolvedValue({ rows: [{
      id: 84, technician_id: queue, block_type: "custom", title: "Queued work",
      ...times, created_at: "2026-07-30T00:00:00.000Z",
    }] });
  });

  it.each(["schedule-blocks", "placeholder-jobs"])("persists regional ownership when creating %s", async entity => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    const response = await agent.post(`/wb/${entity}`)
      .send({ technician_id: queue, block_type: "custom", title: "Queued work", ...times }).expect(201);
    expect(response.body.technician_id).toBe(queue);
    expect(mocks.localQuery.mock.calls[0][1][0]).toBe(queue);
    expect(mocks.crmQuery.mock.calls[0][1]).toEqual([regionId]);
    expect(mocks.patchBooking).not.toHaveBeenCalled();
    expect(mocks.createBooking).not.toHaveBeenCalled();
  });

  it.each(["schedule-blocks", "placeholder-jobs"])("moves %s to a regional queue", async entity => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.patch(`/wb/${entity}/84`).send({ technician_id: queue }).expect(200);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([queue, 84]);
  });

  it.each(["schedule-blocks", "placeholder-jobs"])("assigns queued %s to a real technician", async entity => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    const techId = "22222222-2222-4222-8222-222222222222";
    await agent.patch(`/wb/${entity}/84`).send({ technician_id: techId }).expect(200);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([techId, 84]);
    expect(mocks.crmQuery).not.toHaveBeenCalled();
  });

  it.each(["schedule-blocks", "placeholder-jobs"])("rejects a nonexistent region for %s before writing", async entity => {
    mocks.crmQuery.mockResolvedValue({ rows: [] });
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.patch(`/wb/${entity}/84`).send({ technician_id: queue }).expect(400);
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });

  it.each(["schedule-blocks", "placeholder-jobs"])("does not let a viewer create queued %s", async entity => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);
    await agent.post(`/wb/${entity}`)
      .send({ technician_id: queue, block_type: "custom", title: "Queued work", ...times }).expect(403);
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });

  it.each([
    ["patch", "/wb/bookings/booking-123"],
    ["post", "/wb/bookings/booking-123/save"],
    ["post", "/wb/work-orders/wo-123/booking"],
    ["post", "/wb/work-orders/wo-123/booking/save"],
  ] as const)("rejects a queue as a Dynamics resource on %s %s", async (method, path) => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent[method](path).send({ technician_id: queue, ...times }).expect(400);
    expect(mocks.localQuery).not.toHaveBeenCalled();
    expect(mocks.patchBooking).not.toHaveBeenCalled();
    expect(mocks.createBooking).not.toHaveBeenCalled();
  });
});

describe("Unscheduled Custom Jobs", () => {
  const region = "11111111-1111-4111-8111-111111111111";
  const nextRegion = "22222222-2222-4222-8222-222222222222";
  const key = `unassigned:custom:${region}`;
  const nextKey = `unassigned:custom:${nextRegion}`;
  const body = {
    technician_id: key,
    block_type: "custom",
    title: "Awaiting scheduling",
    notes: "Confirm site access",
    color_index: 3,
  };
  const row = {
    id: 88, ...body, start_time: null, end_time: null, created_at: "2026-07-31T00:00:00.000Z",
    service_location_id: null, customer_name: null, city: null, state: null, status: null, preferred_technician_id: null,
    duration_days: null,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.crmQuery.mockResolvedValue({ rows: [{ territoryid: region }] });
    mocks.localQuery.mockResolvedValue({ rows: [row] });
  });

  it("lists undated backlog jobs independently of the calendar date range", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);
    const calendarRange = { start_date: "2026-11-23", end_date: "2026-11-30" };
    const queued = await agent.get("/wb/schedule-blocks")
      .query({ ...calendarRange, scope: "unscheduled-custom" }).expect(200);
    expect(queued.body).toEqual([row]);
    expect(mocks.localQuery).toHaveBeenNthCalledWith(1, expect.stringContaining("WHERE technician_id LIKE $1 AND block_type = 'custom'"), ["unassigned:custom:%"]);

    mocks.localQuery.mockResolvedValueOnce({ rows: [] });
    await agent.get("/wb/schedule-blocks").query(calendarRange).expect(200, []);
    expect(mocks.localQuery).toHaveBeenNthCalledWith(2, expect.stringContaining("WHERE technician_id NOT LIKE $1 AND end_time > $2::date AND start_time < $3::date"),
      ["unassigned:custom:%", "2026-11-23", "2026-11-30"]);
  });

  it("creates, reassigns and deletes a queued custom block as an editor", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.post("/wb/schedule-blocks").send(body).expect(201, row);
    expect(mocks.crmQuery.mock.calls[0][1]).toEqual([region]);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([key, "custom", body.title, null, null, body.notes, 3]);

    mocks.localQuery.mockResolvedValueOnce({ rows: [{ ...row, technician_id: nextKey }] });
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ technician_id: nextKey }).expect(200, { ...row, technician_id: nextKey });
    expect(mocks.crmQuery.mock.calls[1][1]).toEqual([nextRegion]);
    expect(mocks.localQuery).toHaveBeenNthCalledWith(2, expect.stringContaining("WHERE id = $2 AND block_type = 'custom'"), [nextKey, row.id]);

    await agent.delete(`/wb/schedule-blocks/${row.id}`).expect(204);
    expect(mocks.localQuery).toHaveBeenNthCalledWith(3, expect.stringContaining("DELETE FROM schedule_blocks WHERE id = $1"), [row.id]);
  });

  it("rejects invalid regions and prevents other entry types from entering the queue", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.post("/wb/schedule-blocks").send({ ...body, technician_id: "unassigned:custom:" }).expect(400);
    await agent.post("/wb/schedule-blocks").send({ ...body, block_type: "pto" }).expect(400);
    await agent.post("/wb/placeholder-jobs").send({ ...body, technician_id: "unassigned:custom:not-a-region" }).expect(400);
    mocks.crmQuery.mockResolvedValueOnce({ rows: [] });
    await agent.post("/wb/schedule-blocks").send(body).expect(400);
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });

  it("cannot change a queued custom block to PTO without moving it out of the queue", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    mocks.localQuery.mockResolvedValueOnce({ rows: [] });
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ block_type: "pto" }).expect(404);
    expect(mocks.localQuery).toHaveBeenCalledWith(
      expect.stringContaining("AND technician_id NOT LIKE $3"), ["pto", row.id, "unassigned:custom:%"],
    );
  });

  it("does not allow a viewer to create, edit, or delete a queued custom block", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);
    await agent.post("/wb/schedule-blocks").send(body).expect(403);
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ technician_id: nextKey }).expect(403);
    await agent.delete(`/wb/schedule-blocks/${row.id}`).expect(403);
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });

  it("edits an undated job without requiring timestamps", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    mocks.localQuery.mockResolvedValueOnce({ rows: [{ ...row, title: "Updated title" }] });
    const result = await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ title: "Updated title" }).expect(200);
    expect(result.body).toEqual({ ...row, title: "Updated title" });
    expect(mocks.localQuery.mock.calls[0][1]).toEqual(["Updated title", row.id]);
    expect(mocks.localQuery.mock.calls[0][0]).toContain("THEN NULL");
  });

  it("normalizes legacy backlog dates instead of exposing an expected date", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    mocks.localQuery.mockResolvedValue({ rows: [{ ...row, start_time: validScheduleBlockBody.start_time, end_time: validScheduleBlockBody.end_time }] });
    const result = await agent.post("/wb/schedule-blocks").send({ ...body, start_time: validScheduleBlockBody.start_time, end_time: validScheduleBlockBody.end_time }).expect(201);
    expect(result.body.start_time).toBeNull();
    expect(result.body.end_time).toBeNull();
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([key, "custom", body.title, null, null, body.notes, 3]);
  });

  it("still requires dates for calendar blocks and accepts explicit scheduling from the backlog", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.post("/wb/schedule-blocks").send({ ...body, technician_id: "tech-abc" }).expect(400);
    expect(mocks.localQuery).not.toHaveBeenCalled();
    const scheduled = { ...row, ...validScheduleBlockBody, block_type: "custom" };
    mocks.localQuery.mockResolvedValueOnce({ rows: [scheduled] });
    const response = await agent.patch(`/wb/schedule-blocks/${row.id}`).send({
      technician_id: validScheduleBlockBody.technician_id,
      start_time: validScheduleBlockBody.start_time,
      end_time: validScheduleBlockBody.end_time,
    }).expect(200);
    expect(response.body).toEqual(scheduled);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([
      validScheduleBlockBody.technician_id, validScheduleBlockBody.start_time, validScheduleBlockBody.end_time, row.id,
    ]);
  });

  it("saves Potential Job details with a blank technician and stays undated", async () => {
    const details = { service_location_id: "location-42", customer_name: "Example Customer", city: "Austin", state: "TX", status: "Have Purchase Order", preferred_technician_id: null };
    const saved = { ...row, ...details };
    mocks.localQuery.mockResolvedValue({ rows: [saved] });
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.post("/wb/schedule-blocks").send({ ...body, ...details }).expect(201, saved);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([key, "custom", body.title, null, null, body.notes, 3, ...Object.values(details)]);
    const response = await agent.get("/wb/schedule-blocks").query({ scope: "unscheduled-custom" }).expect(200);
    expect(response.body).toEqual([saved]);
  });

  it("allows an eligible optional technician without assigning a date or moving out of the backlog", async () => {
    const technicianId = "33333333-3333-4333-8333-333333333333";
    mocks.localQuery.mockResolvedValue({ rows: [{ ...row, preferred_technician_id: technicianId }] });
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    const result = await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ preferred_technician_id: technicianId }).expect(200);
    expect(result.body.technician_id).toBe(key);
    expect(result.body.start_time).toBeNull();
    expect(mocks.crmQuery).toHaveBeenCalledWith(expect.stringContaining("msdyn_displayonscheduleassistant"), [technicianId]);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([technicianId, row.id]);
  });

  it("clears explicitly blank details and retains omitted fields during scheduling", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({
      service_location_id: null, customer_name: null, city: null, state: null, status: null, preferred_technician_id: null,
    }).expect(200);
    expect(mocks.localQuery.mock.calls[0][1]).toEqual([null, null, null, null, null, null, row.id]);
    expect(mocks.crmQuery).not.toHaveBeenCalled();
    const saved = { ...row, ...validScheduleBlockBody, block_type: "custom", customer_name: "Retained customer", status: "Have Credit Card" };
    mocks.localQuery.mockResolvedValueOnce({ rows: [saved] });
    const result = await agent.patch(`/wb/schedule-blocks/${row.id}`).send({
      technician_id: validScheduleBlockBody.technician_id, start_time: validScheduleBlockBody.start_time, end_time: validScheduleBlockBody.end_time,
    }).expect(200);
    expect(result.body.customer_name).toBe("Retained customer");
    expect(result.body.status).toBe("Have Credit Card");
    const updatePart = mocks.localQuery.mock.calls[1][0].split("WHERE")[0];
    expect(updatePart).not.toContain("customer_name =");
    expect(updatePart).not.toContain("preferred_technician_id =");
  });

  it("rejects unsupported statuses and invalid or ineligible optional technicians", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ status: "Not a job status" }).expect(400);
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ preferred_technician_id: key }).expect(400);
    mocks.crmQuery.mockResolvedValueOnce({ rows: [] });
    await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ preferred_technician_id: "33333333-3333-4333-8333-333333333333" }).expect(400);
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });
  it("creates and reads undated duration estimates, edits half days, and explicitly clears them", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    mocks.localQuery.mockResolvedValue({ rows: [{ ...row, duration_days: 1.5 }] });
    const created = await agent.post("/wb/schedule-blocks").send({ ...body, duration_days: 1.5 }).expect(201);
    expect(created.body.duration_days).toBe(1.5);
    expect(created.body.start_time).toBeNull();
    expect(created.body.end_time).toBeNull();
    expect(mocks.localQuery.mock.calls[0][1].at(-1)).toBe(1.5);
    const listed = await agent.get("/wb/schedule-blocks").query({ scope: "unscheduled-custom" }).expect(200);
    expect(listed.body[0].duration_days).toBe(1.5);
    mocks.localQuery.mockResolvedValueOnce({ rows: [{ ...row, duration_days: 0.5 }] });
    const updated = await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ duration_days: 0.5 }).expect(200);
    expect(updated.body.duration_days).toBe(0.5);
    expect(mocks.localQuery.mock.calls[2][1]).toEqual([0.5, row.id]);
    mocks.localQuery.mockResolvedValueOnce({ rows: [row] });
    const cleared = await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ duration_days: null }).expect(200);
    expect(cleared.body.duration_days).toBeNull();
    expect(mocks.localQuery.mock.calls[3][1]).toEqual([null, row.id]);
  });
  it("rejects zero, negative, quarter-day, and text durations on create and edit", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    for (const duration_days of [0, -0.5, 0.25, 1.25, "1.5"]) {
      await agent.post("/wb/schedule-blocks").send({ ...body, duration_days }).expect(400);
      await agent.patch(`/wb/schedule-blocks/${row.id}`).send({ duration_days }).expect(400);
    }
    expect(mocks.localQuery).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Tests — POST /wb/schedule-blocks
// ---------------------------------------------------------------------------

describe("POST /wb/schedule-blocks — role enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when the session user has the viewer role", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);

    const res = await agent
      .post("/wb/schedule-blocks")
      .send(validScheduleBlockBody)
      .expect(403);

    expect(res.body).toMatchObject({ message: expect.stringMatching(/access denied/i) });
  });

  it("returns 401 when there is no session at all", async () => {
    // Fresh agent — no seed call, so session.user is absent.
    const res = await request(buildApp())
      .post("/wb/schedule-blocks")
      .send(validScheduleBlockBody)
      .expect(401);

    expect(res.body).toMatchObject({ message: expect.stringMatching(/login required/i) });
  });

  it("proceeds past auth and creates the block when the session user has the editor role", async () => {
    // Arrange: mock localPool.query to return a fake inserted row.
    const fakeRow = {
      id: 42,
      technician_id: "tech-abc",
      block_type: "pto",
      title: null,
      start_time: "2026-07-31T08:00:00.000Z",
      end_time: "2026-07-31T17:00:00.000Z",
      notes: null,
      color_index: null,
      created_at: "2026-07-31T00:00:00.000Z",
    };
    mocks.localQuery.mockResolvedValueOnce({ rows: [fakeRow] });

    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);

    const res = await agent
      .post("/wb/schedule-blocks")
      .send(validScheduleBlockBody)
      .expect(201);

    // The route should return the created block (not a 403 or 401).
    expect(res.body).toMatchObject({ id: 42, technician_id: "tech-abc", block_type: "pto" });
  });
});

describe("direct CRM booking saves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isCrmConfigured.mockReturnValue(true);
    mocks.isDataverseConfigured.mockReturnValue(true);
    mocks.crmQuery.mockResolvedValue({ rows: [{ booking_id: "booking-123", work_order_id: "wo-123" }] });
    mocks.patchBooking.mockResolvedValue(undefined);
    mocks.createBooking.mockResolvedValue(undefined);
  });

  it("confirms an edited booking only after Dataverse accepts it", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    const response = await agent.post("/wb/bookings/booking-123/save")
      .send(validBookingUpdateBody).expect(200);
    expect(response.body).toMatchObject({ message: "Booking saved to CRM" });
    expect(mocks.patchBooking).toHaveBeenCalledWith("booking-123", {
      startTime: validBookingUpdateBody.start_time,
      endTime: validBookingUpdateBody.end_time,
      resourceId: undefined,
    });
  });

  it("confirms a new booking only after Dataverse accepts it", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);
    await agent.post("/wb/work-orders/wo-123/booking/save")
      .send(validBookingUpdateBody).expect(200);
    expect(mocks.createBooking).toHaveBeenCalledWith({
      workOrderId: "wo-123",
      startTime: validBookingUpdateBody.start_time,
      endTime: validBookingUpdateBody.end_time,
      resourceId: undefined,
    });
  });
});

describe("calendar ingestion freshness status", () => {
  it("reports lag and failure without exposing the error details", async () => {
    vi.stubEnv("CRM_INGESTION_ENABLED", "true");
    try {
      mocks.crmQuery.mockResolvedValueOnce({
        rows: [
          { entity: "bookableresourcebookings", checkpoint: new Date(Date.now() - 5_000), last_success: new Date(), row_count: 1, last_error: null },
          { entity: "msdyn_workorders", checkpoint: new Date(Date.now() - 35_000), last_success: new Date(), row_count: 0, last_error: "internal database details" },
        ],
      });
      const agent = request.agent(buildApp());
      await agent.get("/__test/seed-viewer").expect(200);
      const response = await agent.get("/wb/ingestion-status").expect(200);
      expect(mocks.crmQuery.mock.calls.some(([sql]) =>
        String(sql).includes("WHERE entity IN ('msdyn_workorders', 'bookableresourcebookings')"))).toBe(true);
      expect(mocks.refreshCrmIngestion).toHaveBeenCalled();
      expect(response.body).toMatchObject({ enabled: true, healthy: false });
      expect(response.body.max_lag_seconds).toBeGreaterThanOrEqual(35);
      expect(response.body.entities[1]).toMatchObject({ entity: "msdyn_workorders", has_error: true });
      expect(JSON.stringify(response.body)).not.toContain("internal database details");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — DELETE /wb/schedule-blocks/:id
// ---------------------------------------------------------------------------

describe("DELETE /wb/schedule-blocks/:id — role enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when the session user has the viewer role", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);

    const res = await agent.delete("/wb/schedule-blocks/1").expect(403);
    expect(res.body).toMatchObject({ message: expect.stringMatching(/access denied/i) });
  });

  it("returns 401 when there is no session at all", async () => {
    const res = await request(buildApp()).delete("/wb/schedule-blocks/1").expect(401);
    expect(res.body).toMatchObject({ message: expect.stringMatching(/login required/i) });
  });

  it("proceeds past auth and deletes when the session user has the editor role", async () => {
    // Mock localPool.query to simulate a found-and-deleted row.
    mocks.localQuery.mockResolvedValueOnce({ rows: [{ id: 1 }] });

    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);

    // 204 No Content means the delete went through — not rejected by auth.
    await agent.delete("/wb/schedule-blocks/1").expect(204);
  });

  it("returns 400 (not 403) for an editor when the block id is not a valid integer", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);

    // Auth passes; the route itself rejects a non-numeric id with 400.
    const res = await agent.delete("/wb/schedule-blocks/not-a-number").expect(400);
    expect(res.body).toMatchObject({ error: expect.stringMatching(/invalid block id/i) });
  });
});

// ---------------------------------------------------------------------------
// Tests — PATCH /wb/bookings/:bookingId  (booking write route)
// ---------------------------------------------------------------------------

/** Minimal valid body for PATCH /wb/bookings/:bookingId. */
const validBookingUpdateBody = {
  start_time: "2026-07-31T08:00:00.000Z",
  end_time: "2026-07-31T17:00:00.000Z",
};

describe("PATCH /wb/bookings/:bookingId — role enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when the session user has the viewer role", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);

    const res = await agent
      .patch("/wb/bookings/booking-123")
      .send(validBookingUpdateBody)
      .expect(403);

    expect(res.body).toMatchObject({ message: expect.stringMatching(/access denied/i) });
  });

  it("returns 401 when there is no session at all", async () => {
    const res = await request(buildApp())
      .patch("/wb/bookings/booking-123")
      .send(validBookingUpdateBody)
      .expect(401);

    expect(res.body).toMatchObject({ message: expect.stringMatching(/login required/i) });
  });

  it("proceeds past auth for an editor (returns non-403 even when CRM is not configured)", async () => {
    // isCrmConfigured() is stubbed to false, so the route returns 503 after
    // passing auth — confirming that requireRole("editor") did not block it.
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);

    const res = await agent
      .patch("/wb/bookings/booking-123")
      .send(validBookingUpdateBody);

    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Tests — POST /wb/placeholder-jobs  (placeholder-job write route)
// ---------------------------------------------------------------------------

/** Minimal valid body for POST /wb/placeholder-jobs. */
const validPlaceholderJobBody = {
  technician_id: "tech-abc",
  title: "Test Job",
  start_time: "2026-07-31T08:00:00.000Z",
  end_time: "2026-07-31T17:00:00.000Z",
};

describe("POST /wb/placeholder-jobs — role enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when the session user has the viewer role", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-viewer").expect(200);

    const res = await agent
      .post("/wb/placeholder-jobs")
      .send(validPlaceholderJobBody)
      .expect(403);

    expect(res.body).toMatchObject({ message: expect.stringMatching(/access denied/i) });
  });

  it("returns 401 when there is no session at all", async () => {
    const res = await request(buildApp())
      .post("/wb/placeholder-jobs")
      .send(validPlaceholderJobBody)
      .expect(401);

    expect(res.body).toMatchObject({ message: expect.stringMatching(/login required/i) });
  });

  it("proceeds past auth and creates the job when the session user has the editor role", async () => {
    // Arrange: mock localPool.query to return a fake inserted row.
    const fakeRow = {
      id: 99,
      technician_id: "tech-abc",
      title: "Test Job",
      customer_name: null,
      city: null,
      state: null,
      service_location_id: null,
      color_index: null,
      start_time: "2026-07-31T08:00:00.000Z",
      end_time: "2026-07-31T17:00:00.000Z",
      notes: null,
      status: null,
      created_at: "2026-07-31T00:00:00.000Z",
    };
    mocks.localQuery.mockResolvedValueOnce({ rows: [fakeRow] });

    const agent = request.agent(buildApp());
    await agent.get("/__test/seed-editor").expect(200);

    const res = await agent
      .post("/wb/placeholder-jobs")
      .send(validPlaceholderJobBody)
      .expect(201);

    // Auth passed and the route returned the created job.
    expect(res.body).toMatchObject({ id: 99, technician_id: "tech-abc", title: "Test Job" });
  });
});

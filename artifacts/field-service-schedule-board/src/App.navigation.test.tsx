import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import App from "./App";

const regionId = "11111111-1111-4111-8111-111111111111";
const auth = vi.hoisted(() => ({ role: "viewer", customJobCount: 1 }));

vi.mock("@/hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    user: { role: auth.role, displayName: "Schedule Viewer" },
    isLoading: false,
    logout: vi.fn(),
  }),
}));

vi.mock("@workspace/api-client-react", async importOriginal => ({
  ...await importOriginal<typeof import("@workspace/api-client-react")>(),
  useGetWbScheduleBoard: () => ({
    isLoading: false,
    data: { range_start: "2026-11-23", day_count: 7, regions: [{ regionid_id: regionId, region: "R1", technicians: [] }] },
  }),
  useListWbScheduleBlocks: () => ({ isLoading: false, isError: false, data: [] }),
  useListWbPlaceholderJobs: (params: { scope?: string }) => ({
    isLoading: false,
    isError: false,
    data: params.scope === "unscheduled-custom" ? Array.from({ length: auth.customJobCount }, (_, index) => ({
      id: 75 + index, technician_id: `unassigned:custom:${regionId}`, title: "Site access check", duration_days: 0.5,
      start_time: null, end_time: null,
    })) : [],
  }),
  useGetWbResourceUtilization: () => ({
    isLoading: false,
    isError: false,
    data: {
      range_start: "2026-11-23",
      range_end: "2026-11-30",
      period_weeks: 1,
      default_weekly_capacity_hours: 40,
      regions: [{
        regionid_id: "region-1",
        region: "R1",
        technicians: [{
          technician_id: "tech-1",
          resource_name: "Test Technician",
          job_count: 2,
          utilized_minutes: 720,
          capacity_minutes: 2400,
          utilization_pct: 30,
        }],
      }],
    },
  }),
}));

const renderRoute = (path: string) =>
  renderToStaticMarkup(<Router ssrPath={path}><App /></Router>);

describe("Resource Utilization navigation", () => {
  it("links to the standalone view without showing the old panel on the calendar", () => {
    const board = renderRoute("/");
    expect(board).toContain('href="/resource-utilization"');
    expect(board).toContain(">Schedule Board</h1>");
    expect(board).not.toContain('data-testid="panel-resource-utilization"');
  });

  it("renders the report, date controls, filters and export on its own route", () => {
    const report = renderRoute("/resource-utilization");
    const utilizationLink = report.match(/<a\b[^>]*\bhref="\/resource-utilization"[^>]*>/)?.[0];
    expect(utilizationLink).toContain('aria-current="page"');
    expect(report).toContain(">Resource Utilization</h1>");
    expect(report).toContain('aria-label="Utilization period"');
    expect(report).toContain('aria-label="Filter regions"');
    expect(report).toContain("Test Technician");
    expect(report).toContain("Export CSV");
    expect(report).not.toContain(">Schedule Board</h1>");
  });
});

describe("Unscheduled sections", () => {
  it("shows the separate Custom Jobs swimlane above CRM Jobs", () => {
    const board = renderRoute("/");
    const customIndex = board.indexOf(">Unscheduled Custom Jobs</h2>");
    expect(customIndex).toBeGreaterThan(-1);
    expect(board.indexOf(">Unscheduled CRM Jobs</h2>")).toBeGreaterThan(customIndex);
    expect(board).toContain("Site access check");
    const customSection = board.slice(board.indexOf('data-testid="card-unscheduled-custom-jobs"'), board.indexOf('data-testid="card-unscheduled-jobs"'));
    expect(customSection).not.toContain("Jan 12");
    expect(customSection).not.toContain("NaN");
    expect(customSection).not.toContain("Invalid Date");
    expect(customSection).not.toContain("all dates");
    expect(board).not.toContain("button-add-unscheduled-custom-job");
  });

  it("offers add and remove actions to editors", () => {
    auth.role = "editor";
    try {
      const board = renderRoute("/");
      expect(board).toContain('data-testid="button-add-unscheduled-custom-job"');
      expect(board).not.toContain(">Add Custom Job");
      expect(board).toContain('data-testid="lane-unscheduled-custom-jobs-space"');
      expect(board).toContain('aria-label="Add unscheduled custom job"');
      expect(board).toContain('aria-label="Remove placeholder job"');
      expect(board).toMatch(/<div\b(?=[^>]*data-testid="chip-potential-75")(?=[^>]*draggable="true")[^>]*>/);
      expect(board).toContain("Potential Job");
      expect(board).toContain("Duration: 0.5 days");
      expect(board).not.toContain("text-unscheduled-custom-drag-help");
      expect(board).not.toContain("Ctrl-click (Cmd-click on Mac)");
    } finally {
      auth.role = "viewer";
    }
  });

  it("does not let viewers drag or multi-select unscheduled custom jobs", () => {
    const board = renderRoute("/");
    expect(board).toMatch(/<div\b(?=[^>]*data-testid="chip-potential-75")(?=[^>]*draggable="false")[^>]*>/);
    expect(board).not.toContain('data-testid="text-unscheduled-custom-drag-help"');
  });

  it.each([0, 30])("keeps an in-lane add control outside the scrolling cards with %i jobs", count => {
    auth.role = "editor";
    auth.customJobCount = count;
    try {
      const board = renderRoute("/");
      const lane = board.slice(board.indexOf('data-testid="lane-unscheduled-custom-jobs"'));
      expect(lane.indexOf('data-testid="button-add-unscheduled-custom-job"')).toBeGreaterThan(lane.indexOf("</ul>"));
      expect(lane).toMatch(/<button\b(?=[^>]*data-testid="button-add-unscheduled-custom-job")(?=[^>]*shrink-0)[^>]*>/);
      if (count === 0) expect(lane).toContain("Click here to add.");
      else expect(lane).toContain('data-testid="unscheduled-custom-job-104"');
    } finally {
      auth.role = "viewer";
      auth.customJobCount = 1;
    }
  });
});

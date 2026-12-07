import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddBlockDialog } from "./AddBlockDialog";
import { EditBlockDialog } from "./EditBlockDialog";
import { EditPlaceholderJobDialog } from "./EditPlaceholderJobDialog";

const mocks = vi.hoisted(() => ({
  create: vi.fn(), createBlock: vi.fn(), update: vi.fn(), updatePotential: vi.fn(), save: undefined as (() => void) | undefined,
}));
vi.mock("@workspace/api-client-react", async original => ({
  ...await original<typeof import("@workspace/api-client-react")>(),
  useCreateWbScheduleBlock: () => ({ mutate: mocks.createBlock, isPending: false }),
  useCreateWbPlaceholderJob: () => ({ mutate: mocks.create, isPending: false }),
  useUpdateWbScheduleBlock: () => ({ mutate: mocks.update, isPending: false }),
  useUpdateWbPlaceholderJob: () => ({ mutate: mocks.updatePotential, isPending: false }),
  useDeleteWbPlaceholderJob: () => ({ mutate: vi.fn(), isPending: false }),
  useListWbServiceLocations: () => ({ data: [], isLoading: false }),
  useGetWbServiceLocation: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/components/ui/dialog", () => {
  const wrapper = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return Object.fromEntries(["Dialog", "DialogContent", "DialogDescription", "DialogFooter", "DialogHeader", "DialogTitle"].map(name => [name, wrapper]));
});
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, "data-testid": testId }: { children: ReactNode; onClick?: () => void; "data-testid"?: string }) => {
    if (testId === "button-save-unscheduled-custom-job") mocks.save = onClick;
    return <button>{children}</button>;
  },
}));

const regionId = "11111111-1111-4111-8111-111111111111";
const regions = [{ id: regionId, name: "R1" }];
beforeEach(() => { vi.clearAllMocks(); mocks.save = undefined; });

describe("undated custom job forms", () => {
  it("uses editable start/end times, without a duration field, for scheduled Potential Jobs", () => {
    const html = renderToStaticMarkup(<EditPlaceholderJobDialog
      job={{ id: 99, technician_id: "tech-1", title: "Potential Job", duration_days: 1.5,
        start_time: "2026-11-25T08:00:00Z", end_time: "2026-11-26T12:00:00Z", created_at: "2026-11-25T00:00:00Z" }}
      technicianName="Technician" technicians={[{ id: "tech-1", name: "Technician", region: "R1" }]} onClose={vi.fn()}
    />);
    expect(html).toContain('id="ph-edit-start"');
    expect(html).toContain('id="ph-edit-end"');
    expect(html).not.toContain("Duration (days)");
    expect(html).not.toContain("custom-job-duration");
    expect(html.match(/<input\b[^>]*id="ph-edit-end"[^>]*>/)?.[0]).not.toContain("readOnly");
  });
  it("creates a custom job with no date inputs and no timestamp payload", () => {
    const html = renderToStaticMarkup(<AddBlockDialog unscheduled={{ regions, initialRegionId: regionId }} onClose={vi.fn()} />);
    expect(html).toContain("Add Potential Job");
    expect(html).not.toContain('id="block-start"');
    expect(html).not.toContain('id="block-end"');
    expect(mocks.save).toBeDefined();
    mocks.save!();
    expect(mocks.create).toHaveBeenCalledWith({ data: {
      technician_id: `unassigned:custom:${regionId}`,
      title: "Potential job", notes: null, color_index: null,
      service_location_id: null, customer_name: null, city: null, state: null, status: null, preferred_technician_id: null,
      duration_days: null,
    } });
    expect(mocks.createBlock).not.toHaveBeenCalled();
  });

  it("edits an undated Potential Job through the Potential Job endpoint", () => {
    const html = renderToStaticMarkup(<EditBlockDialog
      block={{ id: 9, technician_id: `unassigned:custom:${regionId}`, block_type: "custom", title: "No expected date", notes: "Call first", start_time: null, end_time: null, color_index: 3, created_at: "2026-11-25T00:00:00Z" }}
      technicianName="R1" unscheduledRegions={regions} saveAsPotential onClose={vi.fn()}
    />);
    expect(html).toContain("Edit Potential Job");
    expect(html).not.toContain('id="block-start"');
    expect(html).not.toContain('id="block-end"');
    expect(html).not.toContain("Invalid Date");
    mocks.save!();
    expect(mocks.updatePotential).toHaveBeenCalledWith({ id: 9, data: {
      title: "No expected date", notes: "Call first", color_index: 3,
      service_location_id: null, customer_name: null, city: null, state: null, status: null,
      duration_days: null,
    } });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("keeps date inputs for normal calendar additions", () => {
    const html = renderToStaticMarkup(<AddBlockDialog technicianId="tech-1" technicianName="Technician" technicians={[]} date="2026-11-25" onClose={vi.fn()} />);
    expect(html).toContain('id="block-start"');
    expect(html).toContain('id="block-end"');
    expect(html).toContain('id="ph-technician"');
    expect(html).not.toContain('id="custom-job-technician"');
  });
  it("loads and saves an undated duration without creating timestamps", () => {
    const html = renderToStaticMarkup(<EditBlockDialog
      block={{ id: 9, technician_id: `unassigned:custom:${regionId}`, block_type: "custom", start_time: null, end_time: null, duration_days: 1.5, created_at: "2026-11-25T00:00:00Z" }}
      technicianName="R1" unscheduledRegions={regions} onClose={vi.fn()}
    />);
    expect(html).toContain('id="custom-job-duration"');
    expect(html).toContain('step="0.5"');
    expect(html).toContain('value="1.5"');
    expect(html).not.toContain('id="block-start"');
    mocks.save!();
    expect(mocks.update).toHaveBeenCalledWith({ id: 9, data: expect.objectContaining({ duration_days: 1.5 }) });
    expect(mocks.update.mock.calls[0][0].data).not.toHaveProperty("start_time");
    expect(mocks.update.mock.calls[0][0].data).not.toHaveProperty("end_time");
  });
  it("does not save a quarter-day value even though the form uses a button rather than native form validation", () => {
    renderToStaticMarkup(<EditBlockDialog
      block={{ id: 9, technician_id: `unassigned:custom:${regionId}`, block_type: "custom", start_time: null, end_time: null, duration_days: 1.25, created_at: "2026-11-25T00:00:00Z" }}
      technicianName="R1" unscheduledRegions={regions} onClose={vi.fn()}
    />);
    mocks.save!();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows the Potential Job fields in a blank form without requiring a technician", () => {
    const html = renderToStaticMarkup(<AddBlockDialog unscheduled={{ regions, initialRegionId: regionId }} onClose={vi.fn()} />);
    for (const field of ["Service location", "Customer name", "City", "State", "Status", "Technician"]) expect(html).toContain(field);
    const labels = [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)]
      .map(match => match[1].replace(/<[^>]*>/g, "").trim());
    for (const field of ["Service location", "Customer name", "City", "State", "Status", "Technician", "Duration (days)"]) {
      expect(labels.filter(label => label === field || label.startsWith(`${field} `)), `${field} must appear once`).toHaveLength(1);
    }
    expect(html).not.toContain('id="ph-technician"');
    expect(html).not.toContain('id="ph-customer"');
    const technicianInput = html.match(/<button\b[^>]*id="custom-job-technician"[^>]*>/)?.[0];
    expect(technicianInput).toBeDefined();
    expect(technicianInput).not.toContain('aria-required="true"');
    expect(html).toContain('id="custom-job-technician"');
    expect(html).toContain('id="custom-job-status"');
  });

  it("hydrates existing details and preserves a saved technician outside the visible choices", () => {
    const details = {
      service_location_id: "location-42", customer_name: "Example Customer", city: "Austin", state: "TX",
      status: "Have Purchase Order" as const, preferred_technician_id: "33333333-3333-4333-8333-333333333333",
    };
    const block = {
      id: 9, technician_id: `unassigned:custom:${regionId}`, block_type: "custom" as const,
      start_time: null, end_time: null, created_at: "2026-11-25T00:00:00Z", ...details,
    };
    const html = renderToStaticMarkup(<EditBlockDialog block={block} technicianName="R1" unscheduledRegions={regions} technicians={[]} onClose={vi.fn()} />);
    expect(html).toContain('value="Example Customer"');
    expect(html).toContain('value="Austin"');
    expect(html).toContain('value="TX"');
    expect(html).toContain("Saved technician");
    mocks.save!();
    expect(mocks.update).toHaveBeenCalledWith({ id: 9, data: {
      block_type: "custom", title: null, notes: null, color_index: null,
      service_location_id: "location-42", customer_name: "Example Customer", city: "Austin", state: "TX", status: "Have Purchase Order",
      duration_days: null,
    } });
  });
});

import { describe, expect, it } from "vitest";
import { visibleCalendarTechnicians } from "./calendarTechnicians";

const regions = [
  {
    region: "R1",
    technicians: [
      { technician_id: "visible", resource_name: "Visible technician" },
      { technician_id: "hidden", resource_name: "Hidden technician" },
    ],
  },
  {
    region: "R2",
    technicians: [{ technician_id: "other-region", resource_name: "Other region technician" }],
  },
];

describe("Custom Block choices match the visible calendar", () => {
  it("excludes technicians hidden by the technician filter", () => {
    expect(visibleCalendarTechnicians(regions, new Set(["visible"]))).toEqual([
      { id: "visible", name: "Visible technician", region: "R1" },
    ]);
  });

  it("uses only the region-filtered calendar data, even with all technicians selected", () => {
    expect(visibleCalendarTechnicians(regions.slice(0, 1), null).map(t => t.id))
      .toEqual(["visible", "hidden"]);
  });

  it("shows only the focused technician in a single-technician calendar", () => {
    expect(visibleCalendarTechnicians(regions, null, "visible").map(t => t.id))
      .toEqual(["visible"]);
  });

  it("does not fall back to the full roster when all technicians are deselected", () => {
    expect(visibleCalendarTechnicians(regions, new Set())).toEqual([]);
  });

  it("does not fall back when no regions or no matching focused technician are visible", () => {
    expect(visibleCalendarTechnicians([], null)).toEqual([]);
    expect(visibleCalendarTechnicians(regions, null, "absent")).toEqual([]);
  });

  it("deduplicates technicians appearing in multiple location groups", () => {
    const duplicates = [...regions, { region: "R3", technicians: regions[0].technicians }];
    expect(visibleCalendarTechnicians(duplicates, null).map(t => t.id))
      .toEqual(["visible", "hidden", "other-region"]);
  });
});

type CalendarRegion = {
  region: string;
  technicians: ReadonlyArray<{
    technician_id: string;
    resource_name?: string | null;
  }>;
};

export function isCalendarTechnicianVisible(
  technicianId: string,
  selectedTechIds: ReadonlySet<string> | null,
  focusedTechId: string | null = null,
): boolean {
  // The focused calendar renders only its selected technician.
  return focusedTechId !== null
    ? technicianId === focusedTechId
    : selectedTechIds === null || selectedTechIds.has(technicianId);
}

/** Receives the same region-filtered data rendered by the calendar. */
export function visibleCalendarTechnicians(
  regions: ReadonlyArray<CalendarRegion>,
  selectedTechIds: ReadonlySet<string> | null,
  focusedTechId: string | null = null,
): Array<{ id: string; name: string; region: string }> {
  const technicians = new Map<string, { id: string; name: string; region: string }>();
  for (const region of regions) {
    for (const technician of region.technicians) {
      const id = technician.technician_id;
      if (!id || technicians.has(id) || !isCalendarTechnicianVisible(id, selectedTechIds, focusedTechId)) continue;
      technicians.set(id, {
        id,
        name: technician.resource_name ?? "Unassigned",
        region: region.region,
      });
    }
  }
  return [...technicians.values()];
}

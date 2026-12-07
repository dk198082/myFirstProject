import type { PlaceholderJob, ScheduleBlock } from "@workspace/api-client-react";
import { customJobRegionId } from "./unscheduledCustomJobs";

export type DatedPotentialJob = PlaceholderJob & { start_time: string; end_time: string };
export type BacklogDropEntry = ScheduleBlock & { potentialJobId?: number };

export function isDatedPotentialJob(job: PlaceholderJob): job is DatedPotentialJob {
  return !!job.start_time && !!job.end_time && !customJobRegionId(job.technician_id);
}

/** Reuse the region/duration form and drop planner, never the block save endpoint. */
export function potentialJobDetails(job: PlaceholderJob): BacklogDropEntry {
  return { ...job, block_type: "custom", potentialJobId: job.id };
}

export function visibleUnscheduledPotentialJobs(jobs: readonly PlaceholderJob[], selected: ReadonlySet<string> | null) {
  const selectedIds = selected === null ? null : new Set([...selected].map(id => id.toLowerCase()));
  return jobs.flatMap(job => {
    const regionId = customJobRegionId(job.technician_id);
    return regionId && (!selectedIds || selectedIds.has(regionId)) ? [{ job, regionId }] : [];
  });
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListWbScheduleBlocks, useListWbPlaceholderJobs, convertWbScheduleBlockToPotentialJob, getListWbScheduleBlocksQueryKey, getListWbPlaceholderJobsQueryKey, type PlaceholderJob } from "@workspace/api-client-react";
import { Pencil, Plus } from "lucide-react";
import { AddBlockDialog } from "@/components/AddBlockDialog";
import { EditBlockDialog } from "@/components/EditBlockDialog";
import type { CustomJobTechnician } from "@/components/CustomJobDetailsFields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { visibleCustomJobs, type CustomJobRegion } from "@/lib/unscheduledCustomJobs";
import { potentialJobDetails, visibleUnscheduledPotentialJobs } from "@/lib/unscheduledPotentialJobs";

export function UnscheduledCustomJobs({
  regions, selectedRegions, technicians, canEdit, renderJob, onDelete, deletingId,
  canDrop = false, dropBusy = false, onDrop,
}: {
  regions: readonly CustomJobRegion[];
  selectedRegions: ReadonlySet<string> | null;
  technicians: readonly CustomJobTechnician[];
  canEdit: boolean;
  renderJob: (props: { job: PlaceholderJob; regionName: string; onEdit?: () => void; onDelete?: () => void }) => ReactNode;
  onDelete: (id: number) => void;
  deletingId?: number;
  canDrop?: boolean;
  dropBusy?: boolean;
  onDrop?: () => void;
}) {
  const { data, isLoading, isError, refetch } = useListWbPlaceholderJobs({ scope: "unscheduled-custom" });
  const legacy = useListWbScheduleBlocks({ scope: "unscheduled-custom" });
  const queryClient = useQueryClient();
  const attempted = useRef(new Set<number>());
  const [conversionError, setConversionError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!canEdit) return;
    const candidates = (legacy.data ?? []).filter(block => !attempted.current.has(block.id));
    if (!candidates.length) return;
    candidates.forEach(block => attempted.current.add(block.id));
    void Promise.allSettled(candidates.map(block => convertWbScheduleBlockToPotentialJob(block.id, {}))).then(async results => {
      setConversionError(results.some(result => result.status === "rejected"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListWbScheduleBlocksQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListWbPlaceholderJobsQueryKey() }),
      ]);
    });
  }, [canEdit, legacy.data, queryClient, retry]);
  const [adding, setAdding] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [editing, setEditing] = useState<{ job: PlaceholderJob; regionName: string } | null>(null);
  const jobs = visibleUnscheduledPotentialJobs(data ?? [], selectedRegions);
  const legacyJobs = visibleCustomJobs(legacy.data ?? [], selectedRegions);
  const byId = new Map(regions.map(region => [region.id, region.name]));
  const defaultRegion = regions.length === 1 ? regions[0].id : selectedRegions?.size === 1
    ? [...selectedRegions][0].toLowerCase()
    : "";
  const canAdd = canEdit && regions.length > 0;

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="unscheduled-custom-jobs-heading" data-testid="card-unscheduled-custom-jobs">
      <div className="flex flex-wrap items-center gap-2">
        <Pencil className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h2 id="unscheduled-custom-jobs-heading" className="text-sm font-semibold text-foreground">Unscheduled Custom Jobs</h2>
        {!isLoading && !isError && <Badge variant="secondary" className="text-[10px]">{jobs.length + legacyJobs.length}</Badge>}
      </div>
      {isLoading ? (
        <Skeleton className="h-20" aria-label="Loading unscheduled custom jobs" />
      ) : isError || legacy.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4 text-sm">
          Unscheduled custom jobs couldn’t be loaded.
          <Button size="sm" variant="outline" onClick={() => { void refetch(); void legacy.refetch(); }} data-testid="button-retry-unscheduled-custom-jobs">Retry</Button>
        </div>
      ) : (
        <div
          className={`group flex min-w-0 rounded-lg border bg-card transition-colors ${canEdit && canDrop && dragOver ? "border-primary bg-primary/10 ring-2 ring-primary/30" : "border-card-border"}`}
          data-testid="lane-unscheduled-custom-jobs"
          aria-busy={dropBusy}
          onDragOver={event => {
            if (!canEdit || !canDrop || dropBusy) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = "move";
            setDragOver(true);
          }}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragOver(false);
          }}
          onDrop={event => {
            if (!canEdit || !canDrop || dropBusy) return;
            event.preventDefault();
            event.stopPropagation();
            setDragOver(false);
            onDrop?.();
          }}
        >
        <ul
          className={`flex min-h-24 min-w-0 flex-1 gap-3 overflow-x-auto px-3 py-3 ${canAdd ? "cursor-pointer hover:bg-accent/20" : ""}`}
          data-testid="lane-unscheduled-custom-jobs-space"
          onClick={canAdd ? (event) => {
            // Blank space adds; chip clicks, delete buttons and modifier-click
            // selection must continue to act only on the existing job.
            if (!(event.target as HTMLElement).closest("li[data-testid]")) setAdding(true);
          } : undefined}
        >
          {jobs.length === 0 && legacyJobs.length === 0 && (
            <li className="pointer-events-none flex flex-1 items-center justify-center px-1 text-center text-sm italic text-muted-foreground">
              {dropBusy ? "Moving Potential Jobs…" : canDrop ? "Drop here to move Potential Jobs or Custom blocks to Unscheduled." : selectedRegions === null ? "No unscheduled custom jobs yet." : "No unscheduled custom jobs match the current region filters."}
              {canAdd && <span className="ml-1">Click here to add.</span>}
            </li>
          )}
          {legacyJobs.map(({ block, regionId }) => (
            <li key={`legacy-${block.id}`} className="w-56 shrink-0 space-y-1" data-testid={`upgrading-custom-job-${block.id}`}>
              <div className="text-xs text-muted-foreground">{byId.get(regionId) ?? "Unlisted region"}</div>
              <div className="rounded border bg-muted p-2 text-xs">
                <div className="font-medium">Potential Job</div>
                <div>{block.customer_name || block.title}</div>
                <div className="text-muted-foreground">{canEdit ? conversionError ? "Could not update this job." : "Updating job type…" : "An editor can finish updating this job type."}</div>
                {canEdit && conversionError && <Button size="sm" variant="outline" onClick={() => { attempted.current.clear(); setRetry(value => value + 1); }}>Retry</Button>}
              </div>
            </li>
          ))}
          {jobs.map(({ job, regionId }) => {
            const regionName = byId.get(regionId) ?? "Unlisted region";
            return (
              <li key={job.id} className="w-56 shrink-0 space-y-1" data-testid={`unscheduled-custom-job-${job.id}`}>
                <div className="text-xs text-muted-foreground">{regionName}</div>
                {job.preferred_technician_id && (
                  <div className="text-xs text-muted-foreground" data-testid={`text-custom-job-technician-${job.id}`}>
                    {technicians.find(tech => tech.id === job.preferred_technician_id)?.name ?? "Technician selected"}
                  </div>
                )}
                {renderJob({
                  job,
                  regionName,
                  onEdit: canEdit ? () => setEditing({ job, regionName }) : undefined,
                  onDelete: canEdit && deletingId !== job.id ? () => onDelete(job.id) : undefined,
                })}
              </li>
            );
          })}
        </ul>
        {canEdit && (
          <button
            type="button"
            className="flex w-12 shrink-0 items-center justify-center self-stretch rounded-r-lg border-l border-border text-muted-foreground/60 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!canAdd}
            onClick={() => setAdding(true)}
            aria-label="Add unscheduled custom job"
            title="Add Potential Job"
            data-testid="button-add-unscheduled-custom-job"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        </div>
      )}

      {canEdit && adding && (
        <AddBlockDialog
          unscheduled={{ regions, initialRegionId: byId.has(defaultRegion) ? defaultRegion : "", technicians }}
          onClose={() => setAdding(false)}
        />
      )}
      {canEdit && editing && (
        <EditBlockDialog
          key={editing.job.id}
          block={potentialJobDetails(editing.job)}
          saveAsPotential
          technicianName={editing.regionName}
          unscheduledRegions={regions}
          technicians={[...technicians]}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

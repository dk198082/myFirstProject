import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getWbScheduleBoard, convertWbScheduleBlockToPotentialJob, updateWbPlaceholderJob,
  getListWbPlaceholderJobsQueryKey,
  getListWbScheduleBlocksQueryKey, getGetWbResourceUtilizationQueryKey,
  type ScheduleRegion,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { planUnscheduleCustomBlocks } from "@/lib/unscheduledCustomJobs";
import type { BacklogDropEntry } from "@/lib/unscheduledPotentialJobs";

export function useUnscheduleCustomBlocks({ canEdit, disabled, regions, groupBy, rangeStart, getDragged, endDrag, onSaved }: {
  canEdit: boolean;
  disabled: boolean;
  regions: readonly ScheduleRegion[];
  groupBy: string;
  rangeStart: string;
  getDragged: () => BacklogDropEntry[];
  endDrag: () => void;
  onSaved: (keys: string[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const drop = async () => {
    if (!canEdit || disabled || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    let attemptedSave = false;
    try {
      const dragged = getDragged();
      endDrag();
      // Service-location grouping can list the same resource in several
      // territories. Resolve home regions from the authoritative tech roster.
      const sourceRegions = groupBy === "service-location"
        ? (await getWbScheduleBoard({ start: rangeStart, view: "week", groupBy: "tech-region" })).regions
        : regions;
      const plan = planUnscheduleCustomBlocks(dragged, sourceRegions);
      const succeeded: string[] = [];
      const errors: string[] = [];
      for (const item of plan) {
        try {
          if (item.changed || item.potentialJobId === undefined) {
            attemptedSave = true;
            if (item.potentialJobId !== undefined) await updateWbPlaceholderJob(item.id, item.data);
            else await convertWbScheduleBlockToPotentialJob(item.id, { technician_id: item.data.technician_id });
          }
          succeeded.push(`${item.potentialJobId !== undefined ? "ph" : "block"}:${item.id}`);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : "The block could not be saved.");
        }
      }
      onSaved(succeeded);
      toast({
        title: errors.length ? `${succeeded.length} moved; ${errors.length} failed` : "Moved to Unscheduled Custom Jobs",
        description: errors.length
          ? `Failed blocks remain on the calendar; selected failures stay selected for retry. ${errors[0]}`
          : `${succeeded.length === 1 ? "The block is" : `${succeeded.length} blocks are`} now undated. Job details have been kept.`,
        variant: errors.length ? "destructive" : undefined,
      });
    } catch (error) {
      endDrag();
      toast({ title: "Could not unschedule blocks", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      if (attemptedSave) {
        void queryClient.invalidateQueries({ queryKey: getListWbPlaceholderJobsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListWbScheduleBlocksQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetWbResourceUtilizationQueryKey() });
      }
      busyRef.current = false;
      setBusy(false);
    }
  };

  return { drop, busy };
}

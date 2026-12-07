import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetWbScheduleBoardQueryKey, getListWbWorkOrdersQueryKey,
  getGetWbResourceUtilizationQueryKey, getGetWbUnscheduledJobsQueryKey,
  getListWbScheduleBlocksQueryKey, getListWbPlaceholderJobsQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import {
  earliestStartForDrop, planCalendarMove, executeCalendarMove,
  hasMoveDates, defaultUnscheduledStart,
  type CalendarMoveItem,
} from "@/lib/calendarMultiMove";
import { saveCalendarMove } from "@/lib/calendarMultiMoveApi";
import { isUnassignedKey, containsBooking, BOOKING_INTO_UNASSIGNED_MESSAGE } from "@/lib/unassignedLanes";
import { SAVE_RECHECK_MS } from "@/lib/refreshTiming";
import type { CalendarSelectionController } from "@/components/CalendarSelectionContext";

export function useCalendarMultiMove({
  items, isEditor, userId, rangeStart, onBookingSaved,
}: {
  items: CalendarMoveItem[];
  isEditor: boolean;
  userId?: string;
  rangeStart: string;
  onBookingSaved: (id: string) => void;
}) {
  const [selected, setSelected] = useState<Map<string, CalendarMoveItem>>(new Map());
  const [dialog, setDialog] = useState<{ technicianId: string; start: string } | null>(null);
  const retryDestination = useRef<{ technicianId: string; start: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [completed, setCompleted] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [draggingKeys, setDraggingKeys] = useState<Set<string>>(new Set());
  const groupDrag = useRef<{ items: CalendarMoveItem[]; day: string } | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const catalogue = useMemo(() => new Map(items.map(item => [item.key, item])), [items]);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const selectedItems = [...selected.values()].map(item => catalogue.get(item.key) ?? item);
  const selectedKeys = new Set(selected.keys());

  useEffect(() => {
    setSelected(new Map());
    setDialog(null);
    groupDrag.current = null;
    retryDestination.current = null;
    setDraggingKeys(new Set());
  }, [userId, isEditor]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!busy) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [busy]);
  useEffect(() => {
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current && !dialog) setSelected(new Map());
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [dialog]);

  const controller: CalendarSelectionController = {
    selectedKeys, draggingKeys, busy,
    click: (key, event, open) => {
      event.stopPropagation();
      if (busyRef.current || !isEditor) return;
      if (!event.ctrlKey && !event.metaKey) {
        open?.();
        return;
      }
      event.preventDefault();
      retryDestination.current = null;
      const item = catalogue.get(key);
      if (!item) {
        toast({ title: "Cannot select this item", description: "This item needs a valid start and end time.", variant: "destructive" });
        return;
      }
      setSelected(previous => {
        const next = new Map(previous);
        if (next.has(key)) next.delete(key);
        else next.set(key, item);
        return next;
      });
    },
    beginDrag: (key, day, dayIndex) => {
      groupDrag.current = null;
      if (busyRef.current || !selectedKeys.has(key)) return;
      let renderedDay = day;
      if (!renderedDay && dayIndex !== undefined) {
        renderedDay = new Date(Date.parse(`${rangeStart}T00:00:00Z`) + dayIndex * 86400000).toISOString().slice(0, 10);
      }
      groupDrag.current = { items: selectedItems, day: renderedDay ?? catalogue.get(key)?.start?.slice(0, 10) ?? rangeStart };
      setDraggingKeys(new Set(selectedKeys));
    },
  };

  const invalidate = () => {
    [
      getGetWbScheduleBoardQueryKey(), getListWbWorkOrdersQueryKey(),
      getGetWbResourceUtilizationQueryKey(), getGetWbUnscheduledJobsQueryKey(),
      getListWbScheduleBlocksQueryKey(), getListWbPlaceholderJobsQueryKey(),
    ].forEach(queryKey => { void queryClient.invalidateQueries({ queryKey }); });
  };
  const open = (destination?: { technicianId: string; start: string }) => {
    if (!selectedItems.length || busyRef.current || !isEditor) return;
    const earliest = [...selectedItems].filter(hasMoveDates).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
    setErrors([]);
    setDialog(destination ?? retryDestination.current ?? {
      technicianId: earliest?.technicianId ?? selectedItems[0].technicianId,
      start: earliest?.start ?? defaultUnscheduledStart(rangeStart),
    });
  };
  const close = () => { if (!busyRef.current) setDialog(null); };
  const endDrag = () => {
    groupDrag.current = null;
    setDraggingKeys(new Set());
  };
  const drop = (technicianId: string, day: string) => {
    const dragged = groupDrag.current;
    if (!dragged) return false;
    if (isUnassignedKey(technicianId) && containsBooking(dragged.items)) {
      endDrag();
      toast({ title: "Cannot move into Unassigned", description: BOOKING_INTO_UNASSIGNED_MESSAGE, variant: "destructive" });
      return true;
    }
    const start = earliestStartForDrop(dragged.items, dragged.day, day);
    endDrag();
    // Dragging commits directly. The destination dialog is reserved for the
    // explicit toolbar action; retain the drag snapshot across async saves.
    void move(technicianId, start, dragged.items);
    return true;
  };

  const move = async (
    technicianId: string,
    start: string,
    draggedItems?: CalendarMoveItem[],
  ) => {
    if (busyRef.current || !isEditor) return;
    let plan;
    try { plan = planCalendarMove(draggedItems ?? selectedItems, technicianId, start); }
    catch (error) { setErrors([error instanceof Error ? error.message : "Invalid move"]); return; }
    if (!plan.some(item => item.changed)) {
      setErrors(["Choose a different technician or start time; this move would not change anything."]);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setCompleted(0);
    setErrors([]);
    if (draggedItems) retryDestination.current = { technicianId, start };
    let wrote = false;
    try {
      // Overlaps are intentional in coordinator workflows. Group moves save
      // without availability lookups, overlap warnings, or extra confirmation.
      const result = await executeCalendarMove(plan, saveCalendarMove, setCompleted);
      wrote = true;
      const successfulKeys = new Set(result.succeeded.map(item => item.key));
      setSelected(previous => new Map([...previous].filter(([key]) => !successfulKeys.has(key))));
      for (const item of result.succeeded) {
        if (item.changed && item.kind === "booking") onBookingSaved(String(item.id));
      }
      if (result.failed.length) {
        setErrors(result.failed.map(({ item, error }) => `${item.label}: ${error}`));
        // Retry only the failed subset at its intended target positions. Its
        // earliest item may differ from the original group's earliest item.
        retryDestination.current = {
          technicianId,
          start: new Date(Math.min(...result.failed.map(({ item }) => Date.parse(item.newStart)))).toISOString(),
        };
        setDialog(null);
      } else {
        retryDestination.current = null;
        setDialog(null);
      }
      const movedCount = result.succeeded.filter(item => item.changed).length;
      toast({
        title: result.failed.length ? `${movedCount} moved; ${result.failed.length} failed` : `${movedCount} item${movedCount === 1 ? "" : "s"} moved`,
        description: result.failed.length
          ? "Failed items remain selected. Review the errors before trying again."
          : result.pendingMirror.length ? "Dynamics accepted the changes; some calendar updates are still pending." : "The calendar is refreshing.",
        variant: result.failed.length ? "destructive" : undefined,
      });
    } catch (error) {
      const message = wrote
        ? "Some moves have completed, but the display could not finish updating. Refresh the calendar before retrying."
        : "Unable to move selected items. Review the calendar before retrying.";
      setErrors([`${message} ${error instanceof Error ? error.message : ""}`]);
    } finally {
      if (wrote) {
        invalidate();
        SAVE_RECHECK_MS.forEach(ms => timers.current.push(setTimeout(invalidate, ms)));
      }
      busyRef.current = false;
      setBusy(false);
    }
  };

  return {
    controller, selectedItems, dialog, busy, completed, errors, groupDrag,
    open, close, move, drop, endDrag,
    resetFeedback: () => { setErrors([]); },
    removeSelected: (keys: readonly string[]) => {
      const removed = new Set(keys);
      setSelected(previous => new Map([...previous].filter(([key]) => !removed.has(key))));
      retryDestination.current = null;
      setErrors([]);
    },
    clear: () => { if (!busyRef.current) { setSelected(new Map()); setErrors([]); retryDestination.current = null; } },
  };
}

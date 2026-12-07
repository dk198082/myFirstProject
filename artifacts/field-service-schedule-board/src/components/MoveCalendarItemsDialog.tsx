import { useMemo, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { planCalendarMove, type CalendarMoveItem } from "@/lib/calendarMultiMove";
import { isUnassignedKey } from "@/lib/unassignedLanes";

type Technician = { id: string; name: string; region: string };
function localInput(iso: string) {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
const displayTime = (iso: string | null) => iso ? new Date(iso).toLocaleString(undefined, {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
}) : "Unscheduled";

export function MoveCalendarItemsDialog({
  items, technicians, initial, busy, completed, errors,
  onClose, onMove, onTargetChange,
}: {
  items: CalendarMoveItem[];
  technicians: Technician[];
  initial: { technicianId: string; start: string };
  busy: boolean;
  completed: number;
  errors: string[];
  onClose: () => void;
  onTargetChange: () => void;
  onMove: (technicianId: string, start: string) => void;
}) {
  const [technicianId, setTechnicianId] = useState(initial.technicianId);
  const [start, setStart] = useState(localInput(initial.start));
  const plan = useMemo(() => {
    try { return planCalendarMove(items, technicianId, new Date(start).toISOString()); }
    catch { return []; }
  }, [items, technicianId, start]);
  const end = plan.length ? new Date(Math.max(...plan.map(item => Date.parse(item.newEnd)))).toISOString() : "";
  const target = technicians.find(technician => technician.id === technicianId);
  const allowsQueues = technicians.some(technician => isUnassignedKey(technician.id));
  const changed = plan.filter(item => item.changed).length;
  const resetFeedback = onTargetChange;

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent
        className="max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden"
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onInteractOutside={event => { if (busy) event.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>Move {items.length} selected item{items.length === 1 ? "" : "s"}</DialogTitle>
          <DialogDescription>
            All selected items move to one {allowsQueues ? "technician or regional Unassigned lane" : "technician"}. Each item keeps its duration and spacing from the others.
            {" "}Undated custom jobs use their saved duration (1 day = 8 working hours), or one hour if no duration is set.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto space-y-4 pr-1">
          <fieldset disabled={busy} className="space-y-4 min-w-0">
            <div className="space-y-1.5">
              <Label htmlFor="move-selected-technician">Destination</Label>
              <Select value={technicianId} onValueChange={value => { setTechnicianId(value); resetFeedback(); }} disabled={busy}>
                <SelectTrigger id="move-selected-technician"><SelectValue placeholder="Select a destination" /></SelectTrigger>
                <SelectContent>
                  {Array.from(new Set(technicians.map(technician => technician.region))).map(region => (
                    <SelectGroup key={region}>
                      <SelectLabel>{region}</SelectLabel>
                      {technicians.filter(technician => technician.region === region).map(technician => (
                        <SelectItem key={technician.id} value={technician.id}>{technician.name}</SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Includes eligible calendar technicians outside your current screen filters{allowsQueues ? " and regional Unassigned lanes" : ""}.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="move-selected-start">New start of first item</Label>
                <Input id="move-selected-start" type="datetime-local" step="1" value={start} onChange={event => { setStart(event.target.value); resetFeedback(); }} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="move-selected-end">Last item ends</Label>
                <Input id="move-selected-end" type="datetime-local" step="1" readOnly value={end ? localInput(end) : ""} className="bg-muted" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              End time is calculated, not resized. Times are shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}.
            </p>
          </fieldset>
          <section aria-label="Move preview" className="rounded-md border divide-y">
            <div className="px-3 py-2 bg-muted/50 text-sm font-medium">Preview · {target?.name ?? "Choose a destination"}</div>
            {[...plan].sort((a, b) => Date.parse(a.newStart) - Date.parse(b.newStart)).map(item => (
              <div key={item.key} className="px-3 py-2 text-xs space-y-1">
                <div className="font-semibold">{item.label} <span className="font-normal text-muted-foreground">· {item.kind === "booking" ? "Scheduled job" : item.kind === "potential" ? "Potential job" : "Block"}</span></div>
                <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
                  <span>{displayTime(item.start)}</span><ArrowRight className="h-3 w-3" /><span className="text-foreground">{displayTime(item.newStart)} – {displayTime(item.newEnd)}</span>
                </div>
                {!item.changed && <p className="text-muted-foreground">Unchanged; will not be saved again.</p>}
              </div>
            ))}
          </section>
          {!!errors.length && <div role="alert" className="text-sm text-destructive space-y-1">{errors.map((error, index) => <p key={index}>{error}</p>)}</div>}
          <p className="text-xs text-muted-foreground">
            Scheduled jobs are saved to Dynamics. Moves are saved individually; if one fails, completed moves are kept and only failed items remain selected.
          </p>
        </div>
        <DialogFooter className="shrink-0 gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            disabled={busy || !target || !plan.length || !changed}
            onClick={() => onMove(technicianId, new Date(start).toISOString())}
          >
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {busy ? `Moving ${completed} / ${items.length}…` : `Move ${changed} item${changed === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { useState } from "react";
import {
  useCreateWbScheduleBlock,
  useCreateWbPlaceholderJob,
  getListWbScheduleBlocksQueryKey,
  getListWbPlaceholderJobsQueryKey,
  getGetWbResourceUtilizationQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Loader2, Car, Sun, Pencil, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ServiceLocationPicker } from "@/components/ServiceLocationPicker";
import { ChipColorPicker } from "@/components/ChipColorPicker";
import { CustomJobRegionField } from "@/components/CustomJobRegionField";
import { CustomJobDetailsFields, initialCustomJobDetails, type CustomJobTechnician } from "@/components/CustomJobDetailsFields";
import { customJobEndInput, customJobEndTime, isValidCustomJobDuration } from "@/lib/customJobDuration";
import { customJobAssignment, type CustomJobRegion } from "@/lib/unscheduledCustomJobs";

type EntryType = "drive_time" | "pto" | "custom" | "potential_job";

interface ServiceLocationValue {
  id: string;
  service_loc_id: string | null;
  name: string | null;
  city: string | null;
  state: string | null;
}

function fromLocalInput(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

type BlockTarget =
  | { technicianId: string; technicianName: string; technicians: Array<{ id: string; name: string; region: string }>; date: string; unscheduled?: never }
  | { unscheduled: { regions: readonly CustomJobRegion[]; initialRegionId: string; technicians?: readonly CustomJobTechnician[] }; technicianId?: never; technicianName?: never; technicians?: never; date?: never };

export function AddBlockDialog({
  technicianId = "",
  technicianName = "Unscheduled Custom Jobs",
  technicians = [],
  unscheduled,
  date,
  defaultColorIndex = null,
  customDefaultColorIndex = null,
  onClose,
}: BlockTarget & {
  /** Pre-selected palette index — defaults to the technician's region colour. */
  defaultColorIndex?: number | null;
  /** Pre-selected palette index for a new Custom block. */
  customDefaultColorIndex?: number | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [entryType, setEntryType] = useState<EntryType>("potential_job");
  const [regionId, setRegionId] = useState(unscheduled?.initialRegionId ?? "");
  const region = unscheduled?.regions.find(option => option.id === regionId);
  const [selectedTechnicianId, setSelectedTechnicianId] = useState(() =>
    technicians.some((technician) => technician.id === technicianId) ? technicianId : "",
  );
  const [customTitle, setCustomTitle] = useState("");
  const [customDetails, setCustomDetails] = useState(initialCustomJobDetails);
  const [serviceLocation, setServiceLocation] = useState<ServiceLocationValue | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [city, setCity] = useState("");
  const [state, setStateVal] = useState("");
  const [jobStatus, setJobStatus] = useState("");
  const [startTime, setStartTime] = useState(date ? `${date}T08:00` : "");
  const [endTime, setEndTime] = useState(date ? `${date}T17:00` : "");
  const calculatedEnd = entryType === "custom" ? customJobEndInput(startTime, customDetails.duration_days) : null;
  const [notes, setNotes] = useState("");
  const [colorIndex, setColorIndex] = useState<number | null>(defaultColorIndex);
  const [colorWasCustomized, setColorWasCustomized] = useState(false);

  const chooseEntryType = (nextType: EntryType) => {
    setEntryType(nextType);
    if (!colorWasCustomized) {
      setColorIndex(nextType === "custom" ? customDefaultColorIndex : defaultColorIndex);
    }
  };

  const blockLabel =
    entryType === "drive_time"
      ? "Travel time"
      : entryType === "pto"
        ? "PTO"
        : entryType === "potential_job"
          ? "Potential job"
          : customTitle.trim() || "Custom block";

  const invalidateBlocks = () =>
    queryClient.invalidateQueries({ queryKey: getListWbScheduleBlocksQueryKey() });
  const invalidatePlaceholders = () => {
    void queryClient.invalidateQueries({ queryKey: getListWbPlaceholderJobsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetWbResourceUtilizationQueryKey() });
  };

  const createBlockMutation = useCreateWbScheduleBlock({
    mutation: {
      onSuccess: () => {
        toast({
          title: `${blockLabel} added`,
          description: unscheduled ? `Added to Unscheduled Custom Jobs for ${region?.name}.` : `Block added for ${technicianName}.`,
        });
        invalidateBlocks();
        onClose();
      },
      onError: (err) => {
        toast({
          title: "Failed to add block",
          description: err instanceof Error ? err.message : "Unknown error",
          variant: "destructive",
        });
      },
    },
  });

  const createPlaceholderMutation = useCreateWbPlaceholderJob({
    mutation: {
      onSuccess: () => {
        const selectedTechnician =
          technicians.find((technician) => technician.id === selectedTechnicianId)?.name ??
          technicianName;
        toast({
          title: "Potential job added",
          description: unscheduled ? `Added to Unscheduled Custom Jobs for ${region?.name}.` : `Added for ${selectedTechnician}.`,
        });
        invalidatePlaceholders();
        onClose();
      },
      onError: (err) => {
        toast({
          title: "Failed to add potential job",
          description: err instanceof Error ? err.message : "Unknown error",
          variant: "destructive",
        });
      },
    },
  });

  const isPending = createBlockMutation.isPending || createPlaceholderMutation.isPending;

  const handleLocationChange = (loc: ServiceLocationValue | null) => {
    setServiceLocation(loc);
    if (loc) {
      setCustomerName(loc.name ?? "");
      setCity(loc.city ?? "");
      setStateVal(loc.state ?? "");
    }
  };

  const submit = () => {
    if ((unscheduled || entryType === "custom") && !isValidCustomJobDuration(customDetails.duration_days)) {
      toast({ title: "Invalid duration", description: "Enter duration in positive 0.5-day increments.", variant: "destructive" });
      return;
    }
    if (unscheduled && !region) return;
    if (region) {
      createPlaceholderMutation.mutate({
        data: {
          technician_id: customJobAssignment(region.id),
          title: customTitle.trim() || "Potential job",
          notes: notes.trim() || null,
          color_index: colorIndex,
          ...customDetails,
        },
      });
      return;
    }
    const start = fromLocalInput(startTime);
    let end = fromLocalInput(endTime);
    if (entryType === "custom" && start && customDetails.duration_days != null) {
      try { end = customJobEndTime(start, customDetails.duration_days); }
      catch (error) {
        toast({ title: "Invalid duration", description: error instanceof Error ? error.message : "Check the job duration.", variant: "destructive" });
        return;
      }
    }
    if (!start || !end) {
      toast({ title: "Invalid times", description: "Please enter valid start and end times.", variant: "destructive" });
      return;
    }
    if (new Date(end).getTime() <= new Date(start).getTime()) {
      toast({
        title: "Invalid times",
        description: "End time must be after start time.",
        variant: "destructive",
      });
      return;
    }

    if (entryType === "potential_job") {
      if (!selectedTechnicianId) {
        toast({
          title: "Technician required",
          description: "Select a technician before saving this Potential Job.",
          variant: "destructive",
        });
        return;
      }
      createPlaceholderMutation.mutate({
        data: {
          technician_id: selectedTechnicianId,
          title: "Potential job",
          customer_name: customerName.trim() || null,
          city: city.trim() || null,
          state: state.trim() || null,
          service_location_id: serviceLocation?.id ?? null,
          color_index: colorIndex,
          start_time: start,
          end_time: end,
          notes: notes.trim() || null,
          status: (jobStatus || null) as Parameters<typeof createPlaceholderMutation.mutate>[0]["data"]["status"],
        },
      });
      return;
    }

    createBlockMutation.mutate({
      data: {
        technician_id: technicianId,
        block_type: entryType,
        title: entryType === "custom" ? customTitle.trim() || null : null,
        start_time: start,
        end_time: end,
        notes: notes.trim() || null,
        color_index: colorIndex,
        ...(entryType === "custom" ? customDetails : {}),
      },
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !isPending && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-sm flex flex-col max-h-[90vh]">
        <DialogHeader className="shrink-0">
          <DialogTitle>{unscheduled ? "Add Potential Job" : "Add"}</DialogTitle>
          <DialogDescription>{unscheduled ? "Choose a region and enter the job details. Technician is optional; this job stays undated until scheduled." : `${technicianName} · ${date}`}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 min-w-0 overflow-y-auto flex-1 pr-1">
          {unscheduled ? (
            <CustomJobRegionField regions={unscheduled.regions} value={regionId} onChange={setRegionId} disabled={isPending} />
          ) : (
          <div className="space-y-1.5">
            <Label>Type</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                 onClick={() => chooseEntryType("potential_job")}
                className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  entryType === "potential_job"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-background text-muted-foreground border-border hover:bg-accent"
                }`}
              >
                <User className="h-4 w-4" />
                Potential Job
              </button>
              <button
                type="button"
                 onClick={() => chooseEntryType("drive_time")}
                className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  entryType === "drive_time"
                    ? "bg-slate-700 text-white border-slate-700"
                    : "bg-background text-muted-foreground border-border hover:bg-accent"
                }`}
              >
                <Car className="h-4 w-4" />
                Travel Time
              </button>
              <button
                type="button"
                 onClick={() => chooseEntryType("pto")}
                className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  entryType === "pto"
                    ? "bg-green-600 text-white border-green-600"
                    : "bg-background text-muted-foreground border-border hover:bg-accent"
                }`}
              >
                <Sun className="h-4 w-4" />
                PTO
              </button>
              <button
                type="button"
                 onClick={() => chooseEntryType("custom")}
                className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  entryType === "custom"
                    ? "bg-violet-600 text-white border-violet-600"
                    : "bg-background text-muted-foreground border-border hover:bg-accent"
                }`}
              >
                <Pencil className="h-4 w-4" />
                Custom
              </button>
            </div>
          </div>
          )}

          {/* Custom title — only shown for custom blocks */}
          {(unscheduled || entryType === "custom") && (
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="block-title">
                Title <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="block-title"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Training, Meeting, Sick leave"
                className="w-full min-w-0"
                autoFocus
              />
            </div>
          )}

          {(unscheduled || entryType === "custom") && (
            <CustomJobDetailsFields value={customDetails} onChange={setCustomDetails} technicians={unscheduled?.technicians ?? []} allowTechnician={!!unscheduled} />
          )}

          {/* Potential job fields */}
          {!unscheduled && entryType === "potential_job" && (
            <>
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="ph-technician">
                  Technician <span className="text-destructive">*</span>
                </Label>
                <Select value={selectedTechnicianId} onValueChange={setSelectedTechnicianId}>
                  <SelectTrigger id="ph-technician" className="w-full" aria-required="true">
                    <SelectValue placeholder="Select a technician" />
                  </SelectTrigger>
                  <SelectContent>
                  {Array.from(new Set(technicians.map((technician) => technician.region))).map((region) => (
                    <SelectGroup key={region}>
                      <SelectLabel>{region}</SelectLabel>
                      {technicians.filter((technician) => technician.region === region).map((technician) => (
                        <SelectItem key={technician.id} value={technician.id}>
                          {technician.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="relative">
                <ServiceLocationPicker
                  label="Service location"
                  value={serviceLocation}
                  onChange={handleLocationChange}
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="ph-customer">Customer name</Label>
                <Input
                  id="ph-customer"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Jane Smith"
                  className="w-full min-w-0"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="ph-city">City</Label>
                  <Input
                    id="ph-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Austin"
                    className="w-full min-w-0"
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="ph-state">State</Label>
                  <Input
                    id="ph-state"
                    value={state}
                    onChange={(e) => setStateVal(e.target.value)}
                    placeholder="e.g. TX"
                    className="w-full min-w-0"
                  />
                </div>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="ph-status">Status <span className="text-muted-foreground">(optional)</span></Label>
                <Select value={jobStatus} onValueChange={setJobStatus}>
                  <SelectTrigger id="ph-status" className="w-full">
                    <SelectValue placeholder="Select a status…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Reminder Letter Sent">Reminder Letter Sent</SelectItem>
                    <SelectItem value="Quoted – No Purchase Order">Quoted – No Purchase Order</SelectItem>
                    <SelectItem value="Have Purchase Order">Have Purchase Order</SelectItem>
                    <SelectItem value="Have Credit Card">Have Credit Card</SelectItem>
                    <SelectItem value="Cash in Advance">Cash in Advance</SelectItem>
                    <SelectItem value="Credit Hold">Credit Hold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {!unscheduled && <>
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="block-start">Start time</Label>
            <Input
              id="block-start"
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full min-w-0 block"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="block-end">End time</Label>
            <Input
              id="block-end"
              type="datetime-local"
              value={calculatedEnd ?? endTime}
              readOnly={!!calculatedEnd}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full min-w-0 block"
            />
          </div>
          </>}

          <ChipColorPicker
            value={colorIndex}
            onChange={(value) => {
              setColorWasCustomized(true);
              setColorIndex(value);
            }}
          />

          <div className="space-y-1.5">
            <Label htmlFor="block-notes">Notes <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              id="block-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Airport pickup, vacation"
              rows={2}
              className="resize-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 flex-row flex-wrap justify-end sm:space-x-0 shrink-0">
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending || (!!unscheduled && !region)} data-testid={unscheduled ? "button-save-unscheduled-custom-job" : undefined}>
            {isPending && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

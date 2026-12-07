import { PlaceholderJobStatus, type ScheduleBlock } from "@workspace/api-client-react";
import { ServiceLocationPicker } from "@/components/ServiceLocationPicker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isValidCustomJobDuration } from "@/lib/customJobDuration";

export type CustomJobDetails = Required<Pick<ScheduleBlock,
  "service_location_id" | "customer_name" | "city" | "state" | "status" | "preferred_technician_id" | "duration_days"
>>;
export type CustomJobTechnician = { id: string; name: string; region: string };

export function initialCustomJobDetails(block?: ScheduleBlock): CustomJobDetails {
  return {
    service_location_id: block?.service_location_id ?? null,
    customer_name: block?.customer_name ?? null,
    city: block?.city ?? null,
    state: block?.state ?? null,
    status: block?.status ?? null,
    preferred_technician_id: block?.preferred_technician_id ?? null,
    duration_days: block?.duration_days ?? null,
  };
}

export function CustomJobDetailsFields({ value, onChange, technicians, allowTechnician = true }: {
  value: CustomJobDetails;
  onChange: (details: CustomJobDetails) => void;
  technicians: readonly CustomJobTechnician[];
  allowTechnician?: boolean;
}) {
  const savedTechnicianMissing = !!value.preferred_technician_id && !technicians.some(tech => tech.id === value.preferred_technician_id);
  return (
    <div className="space-y-4" data-testid="fields-custom-job-details">
      <CustomJobDurationField value={value.duration_days} onChange={duration_days => onChange({ ...value, duration_days })} />
      {allowTechnician && (
        <div className="space-y-1.5">
          <Label htmlFor="custom-job-technician">Technician <span className="text-muted-foreground">(optional)</span></Label>
          <Select value={value.preferred_technician_id ?? "__none"} onValueChange={id => onChange({ ...value, preferred_technician_id: id === "__none" ? null : id })}>
            <SelectTrigger id="custom-job-technician" data-testid="select-custom-job-technician">
              <SelectValue>{savedTechnicianMissing ? "Saved technician" : undefined}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Unassigned</SelectItem>
              {Array.from(new Set(technicians.map(tech => tech.region))).map(region => (
                <SelectGroup key={region}>
                  <SelectLabel>{region}</SelectLabel>
                  {technicians.filter(tech => tech.region === region).map(tech => <SelectItem key={tech.id} value={tech.id}>{tech.name}</SelectItem>)}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="relative">
        <ServiceLocationPicker
          value={value.service_location_id ? {
            id: value.service_location_id, service_loc_id: null, name: value.customer_name, city: value.city, state: value.state,
          } : null}
          onChange={location => onChange({
            ...value,
            service_location_id: location?.id ?? null,
            ...(location ? { customer_name: location.name, city: location.city, state: location.state } : {}),
          })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="custom-job-customer">Customer name</Label>
        <Input id="custom-job-customer" data-testid="input-custom-job-customer" value={value.customer_name ?? ""} onChange={event => onChange({ ...value, customer_name: event.target.value || null })} placeholder="e.g. Jane Smith" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="custom-job-city">City</Label>
          <Input id="custom-job-city" data-testid="input-custom-job-city" value={value.city ?? ""} onChange={event => onChange({ ...value, city: event.target.value || null })} placeholder="e.g. Austin" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="custom-job-state">State</Label>
          <Input id="custom-job-state" data-testid="input-custom-job-state" value={value.state ?? ""} onChange={event => onChange({ ...value, state: event.target.value || null })} placeholder="e.g. TX" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="custom-job-status">Status <span className="text-muted-foreground">(optional)</span></Label>
        <Select value={value.status ?? "__none"} onValueChange={status => onChange({ ...value, status: status === "__none" ? null : status as PlaceholderJobStatus })}>
          <SelectTrigger id="custom-job-status" data-testid="select-custom-job-status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">No status</SelectItem>
            {Object.values(PlaceholderJobStatus).map(status => <SelectItem key={status} value={status}>{status}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

export function CustomJobDurationField({ value, onChange }: { value: number | null; onChange: (days: number | null) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="custom-job-duration">Duration (days)</Label>
      <Input id="custom-job-duration" data-testid="input-custom-job-duration"
        type="number" min={0.5} step={0.5} value={value ?? ""}
        onChange={event => onChange(event.target.value === "" ? null : Number(event.target.value))}
        aria-describedby="custom-job-duration-help" aria-invalid={!isValidCustomJobDuration(value)} placeholder="e.g. 1.5" />
      <p id="custom-job-duration-help" className="text-xs text-muted-foreground">
        {isValidCustomJobDuration(value) ? "1 day = 8 working hours. Use 0.5-day increments." : "Enter 0.5, 1, 1.5, 2 days, etc."}
      </p>
    </div>
  );
}

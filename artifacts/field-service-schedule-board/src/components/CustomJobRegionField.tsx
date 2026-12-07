import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CustomJobRegion } from "@/lib/unscheduledCustomJobs";

export function CustomJobRegionField({ regions, value, onChange, disabled }: {
  regions: readonly CustomJobRegion[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const isUnlisted = value !== "" && !regions.some(region => region.id === value);
  return (
    <div className="space-y-1.5 min-w-0">
      <Label htmlFor="custom-job-region">Region <span className="text-destructive">*</span></Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id="custom-job-region" data-testid="select-custom-job-region" className="w-full" aria-required="true">
          <SelectValue placeholder="Select a region">{isUnlisted ? "Unlisted region" : undefined}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {regions.map(region => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

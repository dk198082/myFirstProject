import { useState } from "react";
import { useGetWbResourceUtilization } from "@workspace/api-client-react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DateJumpPicker } from "@/components/DateJumpPicker";
import {
  addDaysISO, addMonthsISO, startOfMonthISO, startOfWeekISO, useSchedulePeriod,
} from "@/hooks/useSchedulePeriod";
import { fmtRangeLabel, fmtUtilHours, regionPaletteEntry, RegionCapacityBadge, utilColors } from "@/pages/ScheduleBoard";

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function ResourceUtilization() {
  const { view: scheduleView, setView, start, setStart } = useSchedulePeriod();
  const view = scheduleView === "week" ? "week" : "month";
  const [selectedRegions, setSelectedRegions] = useState<Set<string> | null>(null);
  const { data, isLoading, isError, refetch } = useGetWbResourceUtilization({ start, view });
  const regions = data?.regions ?? [];
  const isSelected = (id: string) => selectedRegions === null || selectedRegions.has(id);
  const visibleRegions = regions
    .filter(region => isSelected(region.regionid_id))
    .map(region => ({
      ...region,
      technicians: (region.technicians ?? []).filter(tech => (tech.job_count ?? 0) > 0),
    }))
    .filter(region => region.technicians.length > 0);
  const weeklyHours = data?.default_weekly_capacity_hours;
  const capacityLabel = weeklyHours === undefined ? null : view === "week"
    ? `${weeklyHours}h/wk`
    : `~${Math.round(weeklyHours * (data?.period_weeks ?? 1))}h/mo`;

  const toggleRegion = (id: string) => {
    setSelectedRegions(previous => {
      const next = new Set(regions.map(region => region.regionid_id)
        .filter(regionId => previous === null || previous.has(regionId)));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next.size === regions.length ? null : next;
    });
  };
  const changeView = (next: "week" | "month") => {
    if (next === view) return;
    const date = new Date(`${start}T00:00:00`);
    setStart(next === "week" ? startOfWeekISO(date) : startOfMonthISO(date));
    setView(next === "week" ? "week" : "tech");
  };
  const shiftPeriod = (direction: -1 | 1) => {
    setStart(view === "week" ? addDaysISO(start, 7 * direction) : addMonthsISO(start, direction));
  };
  const exportCsv = () => {
    if (!data) return;
    const header = ["Region", "Technician", "Job Count", "Utilized Hours", "Capacity Hours", "Utilization %"];
    const rows = visibleRegions.flatMap(region => region.technicians.map(tech => [
      region.region,
      tech.resource_name ?? "—",
      String(tech.job_count ?? 0),
      ((tech.utilized_minutes ?? 0) / 60).toFixed(2),
      ((tech.capacity_minutes ?? 0) / 60).toFixed(2),
      (tech.utilization_pct ?? 0).toFixed(1),
    ]));
    const csv = [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`resource-utilization_${data.range_start}_to_${addDaysISO(data.range_end, -1)}.csv`, csv);
  };

  return (
    <div className="space-y-4" data-testid="panel-resource-utilization">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Resource Utilization</h1>
          {capacityLabel && <span className="text-xs text-muted-foreground">{capacityLabel} capacity</span>}
        </div>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={isError || !visibleRegions.length} data-testid="button-export-utilization-csv">
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2" aria-label="Utilization period" role="group">
        <Button variant="outline" size="icon" onClick={() => shiftPeriod(-1)} aria-label={`Previous ${view}`}><ChevronLeft /></Button>
        <DateJumpPicker value={view === "month" ? addMonthsISO(start, 0) : start} mode={view} onSelect={setStart}>
          <Button variant="outline" className="tabular-nums" aria-label={`Choose ${view}: ${fmtRangeLabel(start, 7, view)}`}>
            {fmtRangeLabel(start, 7, view)}
          </Button>
        </DateJumpPicker>
        <Button variant="outline" size="icon" onClick={() => shiftPeriod(1)} aria-label={`Next ${view}`}><ChevronRight /></Button>
        <Button variant="outline" onClick={() => setStart(view === "week" ? startOfWeekISO(new Date()) : startOfMonthISO(new Date()))}>Today</Button>
        <div className="flex items-center gap-1 sm:ml-2">
          {(["week", "month"] as const).map(mode => (
            <Button key={mode} variant={view === mode ? "default" : "outline"} aria-pressed={view === mode} onClick={() => changeView(mode)}>
              {mode === "week" ? "Week" : "Month"}
            </Button>
          ))}
        </div>
      </div>

      {regions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter regions">
          <span className="text-xs font-semibold text-muted-foreground">Regions:</span>
          <Button size="sm" variant={selectedRegions === null ? "default" : "outline"} onClick={() => setSelectedRegions(null)}>All</Button>
          <Button size="sm" variant={selectedRegions?.size === 0 ? "default" : "outline"} onClick={() => setSelectedRegions(new Set())}>None</Button>
          {regions.map(region => (
            <Button key={region.regionid_id} size="sm" variant={isSelected(region.regionid_id) ? "default" : "outline"}
              aria-pressed={isSelected(region.regionid_id)} onClick={() => toggleRegion(region.regionid_id)}>
              {region.region}
            </Button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-500" /> Healthy (&lt;80%)</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-amber-500" /> High (80–100%)</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-red-500" /> Over (&gt;100%)</span>
      </div>

      {isLoading ? (
        <div className="space-y-2" aria-label="Loading utilization"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      ) : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
          Resource utilization couldn’t be loaded.
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : visibleRegions.length === 0 ? (
        <p className="rounded-lg border px-4 py-6 text-center text-sm text-muted-foreground">
          {selectedRegions?.size === 0 ? "No regions selected." : "No jobs in the selected period and regions."}
        </p>
      ) : (
        <div className="space-y-3">
          {visibleRegions.map(region => {
            const totalUtil = region.technicians.reduce((sum, tech) => sum + (tech.utilized_minutes ?? 0), 0);
            const totalCap = region.technicians.reduce((sum, tech) => sum + (tech.capacity_minutes ?? 0), 0);
            const pct = totalCap ? Math.round((totalUtil / totalCap) * 1000) / 10 : 0;
            return (
              <Card key={region.regionid_id} className="border border-card-border shadow-sm" data-testid={`util-region-${region.regionid_id}`}>
                <CardContent className="p-0">
                  <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5">
                    <h2 className="flex-1 text-sm font-semibold">{region.region}</h2>
                    <RegionCapacityBadge utilizedMinutes={totalUtil} capacityMinutes={totalCap} techCount={region.technicians.length}
                      colorClass={regionPaletteEntry(region.region).chip} />
                    <span className={`text-sm font-bold tabular-nums ${utilColors(pct).text}`}>{pct}% avg</span>
                  </div>
                  <div className="divide-y divide-border">
                    {region.technicians.map(tech => {
                      const pct = tech.utilization_pct ?? 0;
                      const colors = utilColors(pct);
                      const jobs = tech.job_count ?? 0;
                      const capacity = Math.round((tech.capacity_minutes ?? 0) / 60);
                      return (
                        <div key={tech.technician_id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_4rem_7rem]" data-testid={`util-tech-${tech.technician_id}`}>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium">{tech.resource_name ?? "—"}</div>
                            <div className="text-[10px] text-muted-foreground">{jobs} job{jobs !== 1 ? "s" : ""}</div>
                          </div>
                          <div className={`relative col-span-3 row-start-2 h-4 overflow-hidden rounded sm:col-span-1 sm:row-start-auto ${colors.bg}`} aria-hidden="true">
                            <div className={`h-full rounded ${colors.bar} transition-all`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                            {pct > 100 && <div className="absolute inset-y-0 right-0 w-1 bg-red-700" />}
                          </div>
                          <div className={`text-xs font-semibold tabular-nums ${colors.text}`}>{pct.toFixed(1)}%</div>
                          <div className="whitespace-nowrap text-right text-[10px] tabular-nums text-muted-foreground">
                            {fmtUtilHours(tech.utilized_minutes ?? 0)} / {capacity}h
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

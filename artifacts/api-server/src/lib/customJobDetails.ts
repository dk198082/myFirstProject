import { z } from "zod";

export const CUSTOM_JOB_STATUSES = [
  "Reminder Letter Sent", "Quoted \u2013 No Purchase Order", "Have Purchase Order",
  "Have Credit Card", "Cash in Advance", "Credit Hold",
] as const;

export const customJobDetailsSchema = z.object({
  service_location_id: z.string().nullable().optional(),
  customer_name: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  status: z.enum(CUSTOM_JOB_STATUSES).nullable().optional(),
  preferred_technician_id: z.string().uuid().nullable().optional(),
  duration_days: z.number().positive().multipleOf(0.5).nullable().optional(),
});

export const customJobDetailColumns = [
  "service_location_id", "customer_name", "city", "state", "status", "preferred_technician_id", "duration_days",
] as const;

export function customJobDetails(row: z.infer<typeof customJobDetailsSchema>) {
  return {
    service_location_id: row.service_location_id ?? null,
    customer_name: row.customer_name ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    status: row.status ?? null,
    preferred_technician_id: row.preferred_technician_id ?? null,
    duration_days: row.duration_days ?? null,
  };
}

export const scheduleBlockColumns = `id, technician_id, block_type, title, start_time, end_time, notes, color_index, created_at, ${customJobDetailColumns.join(", ")}`;

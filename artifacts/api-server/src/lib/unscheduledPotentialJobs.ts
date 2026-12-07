import { localPool } from "./localDb.js";

export const potentialJobExtraColumns = ["preferred_technician_id", "duration_days"] as const;
export const potentialJobColumns = "id, technician_id, title, customer_name, city, state, service_location_id, color_index, start_time, end_time, notes, status, created_at, preferred_technician_id, duration_days, source_schedule_block_id";

// Inverse of the backlog's eight-hour-day scheduling rule. Each workday's
// window starts at the original start clock; nights and interior weekends
// aren't extra work. Minimum half-day keeps short jobs valid in the backlog.
export const scheduledPotentialDurationSql = `GREATEST(0.5, ROUND(COALESCE((
  SELECT SUM(GREATEST(0, EXTRACT(EPOCH FROM (
    LEAST(end_time, start_time + day_offset * INTERVAL '1 day' + INTERVAL '8 hours')
      - (start_time + day_offset * INTERVAL '1 day')
  ))))
  FROM generate_series(0, GREATEST(0, end_time::date - start_time::date)) AS work_days(day_offset)
  WHERE day_offset = 0
    OR (start_time + day_offset * INTERVAL '1 day')::date = end_time::date
    OR EXTRACT(ISODOW FROM start_time + day_offset * INTERVAL '1 day') < 6
), 0) / 14400.0) / 2.0)`;

/** A single PostgreSQL statement: either the whole conversion commits, or none does. */
export async function convertCustomBlockToPotential(id: number, assignment?: string) {
  const result = await localPool.query(`
    WITH source AS (
      DELETE FROM schedule_blocks
      WHERE id = $1 AND block_type = 'custom'
        AND ($2::text IS NOT NULL OR technician_id LIKE 'unassigned:custom:%')
      RETURNING *
    ), converted AS (
      INSERT INTO placeholder_jobs
        (technician_id, title, customer_name, city, state, service_location_id,
         color_index, start_time, end_time, notes, status, created_at,
         preferred_technician_id, duration_days, source_schedule_block_id)
      SELECT COALESCE($2::text, technician_id), COALESCE(NULLIF(title, ''), 'Potential job'),
        customer_name, city, state, service_location_id, color_index, NULL, NULL,
        notes, status, created_at, preferred_technician_id,
        CASE WHEN start_time IS NOT NULL AND end_time > start_time
          THEN ${scheduledPotentialDurationSql} ELSE duration_days END, id
      FROM source
      ON CONFLICT (source_schedule_block_id) DO NOTHING
      RETURNING *
    )
    SELECT ${potentialJobColumns} FROM converted
    UNION ALL
    SELECT ${potentialJobColumns} FROM placeholder_jobs
    WHERE source_schedule_block_id = $1 AND NOT EXISTS (SELECT 1 FROM converted)
    LIMIT 1
  `, [id, assignment ?? null]);
  return result.rows[0];
}

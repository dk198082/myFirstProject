import { localPool } from "./localDb";

/** Targeted, idempotent migration; never run schema push against legacy tables. */
export async function ensureUndatedScheduleBlocks(): Promise<void> {
  await localPool.query(`
    ALTER TABLE schedule_blocks
      ALTER COLUMN start_time DROP NOT NULL,
      ALTER COLUMN end_time DROP NOT NULL
  `);
  // Only the undated backlog is normalized; dated regional queues and real
  // technician blocks retain their existing schedules.
  await localPool.query(`
    UPDATE schedule_blocks SET start_time = NULL, end_time = NULL
    WHERE technician_id LIKE 'unassigned:custom:%'
      AND (start_time IS NOT NULL OR end_time IS NOT NULL)
  `);
}

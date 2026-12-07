---
name: CRM booking deletion and replacement
description: Operational lifecycle of Dynamics booking corrections and safe treatment of retired mirror records
---

Dynamics scheduling corrections can delete an old booking and create a replacement with a different GUID. Do not assume apparent duplicate chips are frontend duplication, and do not collapse bookings merely because their work order, technician, or dates match.

**Why:** Deleted-and-replaced Dynamics bookings have remained active in the shared mirror, causing both phantom multi-day scheduling and duplicate occurrences. Valid replacement bookings already had the intended dates; changing those bookings would have damaged correct CRM data.

**How to apply:** Compare individual mirror booking GUIDs against live Dynamics before correcting dates or suppressing duplicates. Retire confirmed-obsolete mirror records reversibly while preserving valid source bookings. A modified-record feed alone cannot establish deletion; future synchronization work must explicitly account for the booking lifecycle. Never infer deletion from a failed, throttled, unauthorized, or incompletely paginated collection request. A targeted missing-record response must come from the correctly scoped, authenticated source.

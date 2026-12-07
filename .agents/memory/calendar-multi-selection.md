---
name: Calendar multi-selection and group movement
description: Confirmed selection gestures and timing semantics for moving a group of calendar objects.
---

Use Ctrl-click (Cmd-click on Mac) to toggle individual calendar objects. Do not introduce a rectangle/lasso selection gesture.

**Why:** The user explicitly requested modifier-click selection and explicitly rejected a selection box.

**How to apply:** Preserve normal click-to-edit. Selected objects need both group drag-and-drop and an explicit Move action capable of reaching technicians and dates outside the visible screen.

Group moves preserve each object's duration and relative time spacing, assigning the group to one destination technician. The dialog's start changes the earliest selected item; the final end is derived, not independently resized.

**Why:** The user selected “Keep spacing” after reviewing alternatives to place items back-to-back or give them identical times.

**How to apply:** Apply the same timing rule to drag and dialog moves, deduplicate spanning chips by logical object identity, and retain only failed objects for retry.

Group moves are individual saves, not an atomic transaction spanning Dynamics and local entries.

**Why:** Dynamics writes cannot be rolled back in the local database transaction. Silently retrying or reversing successful writes after an unrelated failure risks changing real bookings twice.

**How to apply:** Show the destination preview and partial-save warning when the user explicitly opens Move selected. Report per-item failures, keep successful moves, and retain failed items with their intended destinations for retry.

Group drag-and-drop saves directly, without opening the Move dialog. Only the bottom toolbar's explicit Move action opens that dialog.

**Why:** The user explicitly removed the multi-select popup from click-and-drag moves.

**How to apply:** Keep the same durations, spacing, valid assignment checks, and per-item failure handling. Do not open a dialog from a drag.

Unscheduled Custom Jobs participate in the same click-to-edit, modifier-click selection, and single/group drag-to-schedule behavior as the regional calendar lanes, including mixed selections.

**Why:** The user explicitly requested the same click/drag and multi-select click/drag abilities for the custom-job backlog.

**How to apply:** Include all-dates backlog entries in selection and move planning without rendering them in dated cells before assignment. Refresh both backlog and calendar views after moves.

Backlog custom jobs have no scheduled dates, but may have a planned duration in 0.5-day increments. Calendar drops start at 8am and use the saved duration; explicit Move uses its chosen start. Jobs with no estimate retain the legacy one-hour fallback. Existing dated selections retain their actual intervals and spacing.

**Why:** The user clarified that unscheduled jobs must have no expected date, then explicitly requested independent half-day durations with eight working hours per day.

**How to apply:** Keep undated jobs selectable with null times. Never persist a placeholder date in the backlog. Use planned duration to set initial dates during group planning; scheduled Potential Jobs then use timestamps only. Derive a fresh rounded estimate from current times when they return to the backlog.

Multi-select moves allow overlapping times without prompts, warnings, or an extra acknowledgement, for both drag-and-drop and the explicit Move dialog.

**Why:** The user stated overlaps occur frequently and coordinators are responsible for them.

**How to apply:** Do not fetch availability or block a group move because of overlaps, and suppress group-drag overlap cues. Preserve real save-error handling, timing validation, and the rule against putting Dynamics bookings in Unassigned. This does not change single-item overlap behavior.

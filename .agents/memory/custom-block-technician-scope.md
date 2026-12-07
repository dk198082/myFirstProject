---
name: Custom Block technician eligibility
description: Product rule for the technician choices in the Custom Block drill-down.
---

Custom Block reassignment choices must match the technicians actually visible on the current calendar, including region filters, technician selection, and single-technician focus. Matching only backend active-resource eligibility is insufficient.

**Why:** The user repeated that the dropdown must match the calendar after a backend-eligibility-only fix still included a technician absent from the calendar. A broader resource list is not an acceptable substitute.

**How to apply:** Reuse the calendar's visible filtered roster, not its full API response or utilization roster. Keep the saved assignment intact when editing other fields, but do not insert an excluded technician back into the available reassignment choices.

Also trace the actual dialog: users may refer to locally-added Potential Jobs as Custom Blocks. Potential Job create/edit choices must share the calendar's base resource eligibility while retaining their cross-region selection behavior.

**Why:** Repeated reports persisted because only the schedule-block editor was corrected while the Potential Job dialogs still used a broader utilization roster. The utilization roster is not an authoritative list of schedulable technicians.

**How to apply:** Check every locally-added-entry picker that could produce the reported list, not just the dialog whose internal name matches the user's wording. Verify exclusions against the actual CRM eligibility fields rather than inferring inactivity from a name.

---
name: Regional Unassigned schedules
description: Product rules for regional queues, the combined Unassigned view, and real technician eligibility.
---

Each region needs an Unassigned swimlane after its technicians for dated local blocks and Potential Jobs awaiting technician assignment. These entries retain regional ownership and may later be assigned to a technician or transferred to another regional queue.

**Why:** Coordinators need to record potential work before deciding which technician or region will perform it.

**How to apply:** The combined All Unassigned view must show every region's queues regardless of prior technician/region filters. Do not include queues in real technician rosters, mailbox lookups, utilization capacity, or Dynamics resource assignments. The original technician-required rule for Potential Jobs now has this explicit regional-queue exception.

All Unassigned is a peer grouping option alongside By Tech Region and By Service Location, not a separate Technician Board/Unassigned toggle. Render one header called Unassigned, with each region's queue as its own labeled swimlane.

**Why:** The user explicitly rejected the two-way Technician Board vs. Unassigned control and requested a single combined header.

**How to apply:** Keep actual regional ownership and palette defaults on each row even though the display parent is synthetic. The region indicator belongs on the swimlane, not inside block chips.

Unassigned custom blocks and Potential Jobs may use the normal saved color choices.

**Why:** The user explicitly requested colors for Unassigned blocks and removal of the small in-block region indicators, since their swimlanes already identify the region.

**How to apply:** Do not hide the color picker, force regional colors over a saved choice, or add redundant region badges inside chips. Use the region palette only as the default when no color is saved.

Unscheduled Custom Jobs is a separate, region-owned backlog above Unscheduled CRM Jobs. It has no expected date: creation, editing and cards must not require or display dates. Technician is optional.

**Why:** The user clarified that the purpose of this backlog is to hold jobs without expected dates, not merely jobs without technician assignments.

**How to apply:** Store no scheduled timestamps for backlog jobs. Filter by the selected territories across calendar date changes. Assign real times only when scheduling, never use fabricated dates to enable selection or dragging. Keep dated regional Unassigned lanes unchanged.

Unscheduled Custom Jobs must be real Potential Jobs from creation, not Custom Blocks with similar fields: Service location, Customer name, City, State, Status, and an optional Technician.

**Why:** The user requested the Potential Job fields with optional Technician, then explicitly clarified that the job itself must be a Potential Job right away so calendar round trips stay uniform.

**How to apply:** Selecting a technician must not create a date or remove the job from Unscheduled. Keep regional ownership separate from the technician preference. Preserve Potential Job identity and details through scheduling and unscheduling; do not revert jobs to Custom Blocks.

Unscheduled jobs have a Duration in positive 0.5-day increments. One day means eight working hours.

**Why:** The user chose eight working hours per day, then clarified that duration is only for Unscheduled; scheduled Potential Jobs must use start/end times instead.

**How to apply:** Use the backlog estimate to set dates when scheduling, then clear the estimate and show editable start/end times only. When returning to Unscheduled, derive a fresh duration from the actual current times, rounded to the nearest half-day (minimum 0.5), including jobs first created on the calendar. Exclude nights and interior weekends consistently with the scheduling rule. Never reuse a stale pre-scheduling estimate.

Custom calendar blocks can be dragged back into Unscheduled Custom Jobs.

**Why:** The user requested dragging calendar blocks into this backlog as the reverse of scheduling.

**How to apply:** Clear timestamps and preserve details. Potential Jobs retain their identity; Custom Blocks explicitly returned to this backlog become Potential Jobs. Upgrade legacy undated Custom entries, but do not broadly reclassify unrelated dated Custom Blocks. Dynamics bookings, PTO and travel remain ineligible.

Create backlog custom jobs by clicking swimlane whitespace or its integrated plus control, not a separate header button. The plus must remain accessible when the row is full.

**Why:** The user explicitly requested the regional swimlane creation pattern and required adding to remain possible with a full row.

**How to apply:** Keep an in-lane add control outside the scrolling cards; card edits, selection, deletion and dragging must not also open the add form.

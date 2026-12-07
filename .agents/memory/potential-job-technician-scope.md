---
name: Potential Job technician scope
description: Confirmed product rule for required technician selection when creating or editing Potential Jobs.
---

Potential Jobs require an assignment: either a real technician or a region's Unassigned queue. On creation, keep the selected schedule row preselected (including an Unassigned row); on edit, keep the saved assignment preselected. Both pickers show the full eligible calendar technician roster, grouped and sorted alphabetically within region, plus explicitly labeled regional Unassigned destinations. Put the coordinator’s assigned region(s) first; when none exist, put the selected/current assignment’s region first. Sort all other regions naturally (R1, R2, R3, …). Do not change board-click assignment defaults.

**Why:** The user explicitly requested cross-region technician selection while keeping the board-row-derived default unchanged. The later regional Unassigned concept intentionally permits Potential Jobs without a technician as long as their region is retained.

**How to apply:** Apply the all-technicians list to Potential Job create/edit dialogs only. Do not change region visibility or other scheduling pickers.
---
name: Invoice mirror completeness
description: An empty proposal-line view can reflect missing mirrored financial records rather than missing CRM charges
---

Do not interpret an empty mirrored proposal-line result as proof that CRM has no charge lines.

**Why:** A reported order had a live CRM fee linked to the correct work order, with its Sync to DB flag enabled, while the mirrored fee table contained no matching record. Work-order headers were current, but fee synchronization had independently fallen behind.

**How to apply:** Compare the live financial records with their mirrored counterparts and inspect each charge source's sync freshness independently. A current work-order header or healthy scheduling sync does not establish invoice-line completeness. Verify the proposal view's joins before changing them, preserve its financial mappings, and do not substitute zero-valued or fabricated lines for missing charge data.

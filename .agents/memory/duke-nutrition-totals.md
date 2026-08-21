---
name: Duke nutrition totals
description: Response shape and UI behavior for meal macro aggregation.
---

The Duke `/meals/compute` response puts aggregate macros under `totalNutrition`, while individual nutrition responses put macros at the top level.

**Why:** Normalizing only generic `total` or `totals` envelopes makes a valid computed meal appear as zero.

**How to apply:** Support `totalNutrition` at the API boundary and use the debounced server result as the source of truth for the review panel. Show a brief updating state rather than calculating a separate client aggregate.
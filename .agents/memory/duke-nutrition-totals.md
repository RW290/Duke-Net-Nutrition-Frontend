---
name: Duke nutrition totals
description: Response shape and UI behavior for meal macro aggregation.
---

The Duke `/meals/compute` response puts aggregate macros under `totalNutrition`, while individual nutrition responses put macros at the top level.

**Why:** Normalizing only generic `total` or `totals` envelopes makes a valid computed meal appear as zero.

**How to apply:** Support `totalNutrition` at the API boundary and calculate a local optimistic aggregate from selected components so the review panel responds immediately before the server result arrives.
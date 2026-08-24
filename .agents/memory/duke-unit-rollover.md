---
name: Duke unit rollover
description: Live unit identity and dated meal-period grouping rules.
---

Never treat a Duke unit ID, hall list, or period envelope shape as stable.

**Why:** Dining-term rollovers can reassign unit IDs, add or rename halls, and make a hall return many days of meal periods in one response.

**How to apply:** Fetch `/units` fresh whenever a builder session starts and use the returned ID, not a saved or hardcoded value. Inspect each `/units/{id}/menus` response: use dated `periods` when present, group them by their date, default to today’s group, and use `directItems` only when that response shape is present.
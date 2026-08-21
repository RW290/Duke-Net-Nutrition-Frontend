---
name: Duke menu envelopes
description: Live response shape differences across Duke dining halls.
---

Some Duke dining halls return `periods: []` and place their current categories under `directItems`; other halls return menu periods with menu OIDs. Both shapes are valid and must be handled as current hall menus.

**Why:** Treating an empty periods list as “no menu” or using a made-up menu OID causes halls such as Ginger + Soy and Gyotaku to load the wrong data or nothing at all.

**How to apply:** Read the selected hall’s menu envelope first, use `directItems` plus the unit dishes endpoint when there are no periods, and request fresh data when the UI switches halls.